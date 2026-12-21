set local lock_timeout='2s';
set local statement_timeout='30s';

-- - Parse the ordinal eligibility values retained from official Brock biographies
-- - Preserve unknown values as missing prices instead of guessing an eligibility year
create function beta_private.january_eligibility_price(p_bio jsonb) returns integer
language plpgsql immutable set search_path='' as $$
declare raw text:=lower(btrim(coalesce(p_bio->'eligibility'->>'value',p_bio->>'eligibility'))); matched text[]; year integer; suffix text;
begin
  if raw ~ '^[1-9][0-9]?$' then return raw::integer*100; end if;
  matched:=regexp_match(raw,'^([1-9][0-9]?)(st|nd|rd|th)$');
  if matched is null then return null; end if;
  year:=matched[1]::integer;
  suffix:=case when year%100 between 11 and 13 then 'th' else case year%10 when 1 then 'st' when 2 then 'nd' when 3 then 'rd' else 'th' end end;
  if matched[2]<>suffix then return null; end if;
  return year*100;
end $$;
revoke all on function beta_private.january_eligibility_price(jsonb) from public,anon,authenticated,service_role;

create or replace function rpc_private.create_january_league(p_name text,p_team_name text,p_pool_id uuid,p_max_members integer,p_mode text,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; pool public.player_pools%rowtype; target uuid; first_at timestamptz;
begin
  perform rpc_private.require_app_access();
  result:=beta_private.begin_command('create_january_league',p_idempotency_key); if result is not null then return result; end if;
  if not(select enabled from beta_private.january_release) then raise exception 'January formats are not open yet' using errcode='55000'; end if;
  if p_mode is null or p_mode not in('brock_budget','brock_select') or p_max_members is null or p_max_members not in(4,6,8,10)
    or p_name is null or char_length(btrim(p_name)) not between 3 and 60 or p_team_name is null or char_length(btrim(p_team_name)) not between 3 and 60 then
    raise exception 'Choose a format, manager count, league name and team name' using errcode='22023'; end if;
  first_at:=case when p_mode='brock_budget' then '2027-01-03T05:00:00Z'::timestamptz else '2027-01-17T05:00:00Z'::timestamptz end;
  if clock_timestamp()>=first_at then raise exception 'Registration for this format has closed' using errcode='22023'; end if;
  select p.* into pool from public.player_pools p join beta_private.current_league_pool() c on c.pool_id=p.id where p.id=p_pool_id;
  if pool.id is null then raise exception 'Choose the current published player pool' using errcode='22023'; end if;
  insert into public.leagues(pool_id,commissioner_id,ruleset_id,name,format,max_members,invite_code,league_mode)
  values(pool.id,auth.uid(),pool.ruleset_id,btrim(p_name),'points_leaderboard',p_max_members,upper(encode(extensions.gen_random_bytes(6),'hex')),p_mode) returning id into target;
  insert into public.league_members(league_id,user_id,role) values(target,auth.uid(),'commissioner');
  insert into public.fantasy_teams(league_id,owner_id,name,draft_position,waiver_priority) values(target,auth.uid(),btrim(p_team_name),1,1);
  insert into public.january_periods(league_id,number,starts_at,ends_at)
  select target,i+1,first_at+i*interval '7 days',first_at+(i+1)*interval '7 days' from generate_series(0,case when p_mode='brock_budget' then 5 else 3 end)i;
  with supplied as (
    select s.athlete_id,case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 then min(s.fantasy_points) end fp,
      case when count(*)=count(s.games_played) and count(distinct s.games_played)=1 then min(s.games_played) end gp
    from public.athlete_season_summaries s join public.fantasy_seasons f on f.label=s.season_label and f.id=pool.season_id
    where s.kind='supplied_projection' group by s.athlete_id
  )
  insert into public.january_catalog(league_id,athlete_id,price,season_projection,projected_games,positions,sport,division,program)
  select target,a.id,beta_private.january_eligibility_price(a.bio),
    s.fp,s.gp,m.positions,sp.code,c.division,c.division::text||'_'||sp.code::text
  from public.athlete_seasons m join public.athletes a on a.id=m.athlete_id
  join public.pool_competitions pc on pc.competition_id=m.competition_id and pc.pool_id=pool.id
  join public.competitions c on c.id=m.competition_id join public.sports sp on sp.id=c.sport_id
  left join supplied s on s.athlete_id=a.id
  where m.season_id=pool.season_id and m.directory_visible and a.status='active' and a.fantasy_withdrawn_at is null;
  perform beta_private.audit('january.league_created','league',target::text,null,jsonb_build_object('mode',p_mode),p_idempotency_key);
  return beta_private.finish_command('create_january_league',p_idempotency_key,jsonb_build_object('league_id',target));
end $$;

