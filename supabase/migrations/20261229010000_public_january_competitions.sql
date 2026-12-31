set local lock_timeout = '2s';
set local statement_timeout = '60s';

-- - Distinguish official open-entry competitions from preserved private leagues
alter table public.leagues add column official_january boolean not null default false;
alter table public.leagues add column january_season_id uuid references public.fantasy_seasons(id);
create index january_competition_season on public.leagues(january_season_id) where official_january;
alter table public.leagues add column january_rule_version text not null default 'brock-january-2027.1';
alter table public.leagues alter column max_members drop not null;
alter table public.leagues drop constraint leagues_max_members_check;
alter table public.leagues drop constraint beta_league_size;
alter table public.leagues add constraint leagues_member_limit check (
  (official_january and league_mode in ('brock_budget','brock_select') and pool_id is not null and january_season_id is not null and max_members is null and commissioner_id is null)
  or (not official_january and max_members between 2 and 20 and max_members is not null));
alter table public.leagues add constraint beta_league_size check (pool_id is null or
  (league_mode='classic' and format='head_to_head' and max_members in (4,6,8,10) and not official_january) or
  (league_mode<>'classic' and format='points_leaderboard' and (official_january or max_members in (4,6,8,10))));
create unique index official_january_season_mode on public.leagues(january_season_id,league_mode) where official_january;
alter table public.january_periods drop constraint january_periods_check;
alter table public.january_periods add constraint january_period_duration check (ends_at>starts_at and ends_at<=starts_at+interval '9 days');

-- - Maintain score summaries incrementally rather than rescanning every athlete for each viewer
create table beta_private.january_week_totals (
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  period_id uuid not null references public.january_periods(id) on delete cascade,
  points numeric not null default 0, primary key(team_id,period_id));
create table beta_private.january_team_totals (
  team_id uuid primary key references public.fantasy_teams(id) on delete cascade,
  league_id uuid not null references public.leagues(id) on delete cascade,
  points numeric not null default 0);
create index january_team_totals_rank on beta_private.january_team_totals(league_id,points desc,team_id);
create index january_week_totals_period on beta_private.january_week_totals(period_id,team_id);
alter table beta_private.january_week_totals enable row level security;
alter table beta_private.january_team_totals enable row level security;
revoke all on beta_private.january_week_totals,beta_private.january_team_totals from public,anon,authenticated,service_role;
insert into beta_private.january_week_totals
select r.fantasy_team_id,r.period_id,sum(s.base_points+s.bonus_points) from public.january_scores s join public.january_rosters r on r.id=s.roster_id group by r.fantasy_team_id,r.period_id;
insert into beta_private.january_team_totals
select t.id,t.league_id,coalesce(sum(w.points),0) from public.fantasy_teams t join public.leagues l on l.id=t.league_id and l.league_mode<>'classic'
left join beta_private.january_week_totals w on w.team_id=t.id group by t.id,t.league_id;

create function beta_private.apply_january_total(p_roster uuid,p_delta numeric) returns void
language plpgsql security definer set search_path='' as $$
declare r public.january_rosters%rowtype;
begin
  select * into r from public.january_rosters where id=p_roster;
  if r.id is null or p_delta=0 then return; end if;
  insert into beta_private.january_week_totals(team_id,period_id,points) values(r.fantasy_team_id,r.period_id,p_delta)
    on conflict(team_id,period_id) do update set points=january_week_totals.points+excluded.points;
  insert into beta_private.january_team_totals(team_id,league_id,points) values(r.fantasy_team_id,r.league_id,p_delta)
    on conflict(team_id) do update set points=january_team_totals.points+excluded.points;
end $$;
create function beta_private.update_january_total() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.roster_id=new.roster_id then
    perform beta_private.apply_january_total(new.roster_id,new.base_points+new.bonus_points-old.base_points-old.bonus_points);
  else
    if tg_op<>'DELETE' then perform beta_private.apply_january_total(new.roster_id,new.base_points+new.bonus_points); end if;
    if tg_op<>'INSERT' then perform beta_private.apply_january_total(old.roster_id,-old.base_points-old.bonus_points); end if;
  end if;
  return coalesce(new,old);
end $$;
create trigger january_total_changed after insert or update or delete on public.january_scores for each row execute function beta_private.update_january_total();

create function beta_private.ensure_january_competition(p_pool uuid,p_mode text) returns uuid
language plpgsql security definer set search_path='' as $$
declare target uuid; pool public.player_pools%rowtype;
begin
  if p_mode is null or p_mode not in('brock_budget','brock_select') then raise exception 'Choose Budget or Select' using errcode='22023'; end if;
  select * into pool from public.player_pools where id=p_pool;
  if pool.id is null then raise exception 'Published player pool required' using errcode='22023'; end if;
  select id into target from public.leagues where january_season_id=pool.season_id and league_mode=p_mode and official_january;
  if target is not null then return target; end if;
  -- - Serialize first-time initialization only while ordinary entries remain independent
  perform pg_advisory_xact_lock(hashtextextended('january-init:'||pool.season_id||':'||p_mode,0));
  select id into target from public.leagues where january_season_id=pool.season_id and league_mode=p_mode and official_january;
  if target is not null then return target; end if;
  insert into public.leagues(pool_id,commissioner_id,ruleset_id,name,format,max_members,invite_code,league_mode,official_january,january_rule_version,january_season_id)
  values(pool.id,null,pool.ruleset_id,case when p_mode='brock_budget' then 'Brock Budget' else 'Brock Select' end,
    'points_leaderboard',null,upper(encode(extensions.gen_random_bytes(6),'hex')),p_mode,true,'brock-january-2027.2',pool.season_id) returning id into target;
  insert into public.january_periods(league_id,number,starts_at,ends_at)
  select target,i+1,case when i=0 then '2027-01-08T05:00:00Z'::timestamptz else '2027-01-17T05:00:00Z'::timestamptz+(i-1)*interval '7 days' end,
    '2027-01-17T05:00:00Z'::timestamptz+i*interval '7 days' from generate_series(0,5)i;
  with supplied as (
    select s.athlete_id,case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 then min(s.fantasy_points) end fp,
      case when count(*)=count(s.games_played) and count(distinct s.games_played)=1 then min(s.games_played) end gp
    from public.athlete_season_summaries s join public.fantasy_seasons f on f.label=s.season_label and f.id=pool.season_id
    where s.kind='supplied_projection' group by s.athlete_id)
  insert into public.january_catalog(league_id,athlete_id,price,season_projection,projected_games,positions,sport,division,program)
  select target,a.id,beta_private.january_eligibility_price(a.bio),s.fp,s.gp,m.positions,sp.code,c.division,c.division::text||'_'||sp.code::text
  from public.athlete_seasons m join public.athletes a on a.id=m.athlete_id
  join public.pool_competitions pc on pc.competition_id=m.competition_id and pc.pool_id=pool.id
  join public.competitions c on c.id=m.competition_id join public.sports sp on sp.id=c.sport_id left join supplied s on s.athlete_id=a.id
  where m.season_id=pool.season_id and m.directory_visible and a.status='active' and a.fantasy_withdrawn_at is null;
  return target;
end $$;

create or replace function rpc_private.create_january_league(p_name text,p_team_name text,p_pool_id uuid,p_max_members integer,p_mode text,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  raise exception 'Join the shared Brock Budget or Brock Select competition from your dashboard' using errcode='22023';
end $$;
create function rpc_private.join_january_competition(p_mode text,p_team_name text,p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; pool uuid; target uuid; team uuid;
begin
  perform rpc_private.require_app_access();
  result:=beta_private.begin_command('join_january_competition',p_idempotency_key); if result is not null then return result; end if;
  if p_mode is null or p_mode not in('brock_budget','brock_select') or p_team_name is null or char_length(btrim(p_team_name)) not between 3 and 60 then
    raise exception 'Choose a competition and a team name between 3 and 60 characters' using errcode='22023'; end if;
  select l.id,t.id into target,team from public.leagues l join public.fantasy_teams t on t.league_id=l.id and t.owner_id=auth.uid()
    where l.official_january and l.league_mode=p_mode and l.january_season_id=(select p.season_id from public.player_pools p join beta_private.current_league_pool() c on c.pool_id=p.id);
  if team is not null then return beta_private.finish_command('join_january_competition',p_idempotency_key,jsonb_build_object('league_id',target,'fantasy_team_id',team)); end if;
  if not(select enabled from beta_private.january_release) or clock_timestamp()>='2027-01-08T05:00:00Z'::timestamptz then
    raise exception 'Registration for this competition is closed' using errcode='22023'; end if;
  select pool_id into pool from beta_private.current_league_pool();
  if pool is null then raise exception 'The published season is unavailable' using errcode='55000'; end if;
  target:=beta_private.ensure_january_competition(pool,p_mode);
  perform pg_advisory_xact_lock(hashtextextended('january-entry:'||target||':'||auth.uid(),0));
  insert into public.league_members(league_id,user_id,role) values(target,auth.uid(),'member') on conflict do nothing;
  insert into public.fantasy_teams(league_id,owner_id,name) values(target,auth.uid(),btrim(p_team_name))
    on conflict(league_id,owner_id) do update set owner_id=excluded.owner_id returning id into team;
  insert into beta_private.january_team_totals(team_id,league_id) values(team,target) on conflict do nothing;
  perform beta_private.audit('january.entered','league',target::text,null,jsonb_build_object('mode',p_mode),p_idempotency_key);
  return beta_private.finish_command('join_january_competition',p_idempotency_key,jsonb_build_object('league_id',target,'fantasy_team_id',team));
end $$;
create function public.join_january_competition(p_mode text,p_team_name text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.join_january_competition(p_mode,p_team_name,p_idempotency_key);$$;

create or replace function beta_private.guard_january_registration() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.leagues l where l.id=new.league_id and l.league_mode<>'classic' and clock_timestamp()>=(select min(starts_at) from public.january_periods where league_id=l.id)) then
    raise exception 'Registration for this competition has closed' using errcode='22023'; end if;
  return new;
end $$;
create or replace function rpc_private.get_january_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare pool uuid;
begin
  perform rpc_private.require_app_access();
  select pool_id into pool from beta_private.current_league_pool();
  return jsonb_build_object('enabled',(select enabled from beta_private.january_release),'poolId',pool,
    'budgetStartsAt','2027-01-08T05:00:00Z','selectStartsAt','2027-01-08T05:00:00Z','endsAt','2027-02-21T05:00:00Z',
    'competitions',(select jsonb_agg(jsonb_build_object('mode',mode,'leagueId',l.id,'teamId',t.id,'teamName',t.name,
      'registrationOpen',pool is not null and (select enabled from beta_private.january_release) and clock_timestamp()<'2027-01-08T05:00:00Z'::timestamptz))
      from unnest(array['brock_budget','brock_select'])mode left join public.leagues l on l.january_season_id=(select season_id from public.player_pools where id=pool) and l.league_mode=mode and l.official_january
      left join public.fantasy_teams t on t.league_id=l.id and t.owner_id=auth.uid()));
end $$;

create function rpc_private.get_january_leaderboard(p_league_id uuid,p_period_id uuid default null,p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare target uuid; result jsonb;
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  if p_page is null or p_page<0 or p_page>100000 then raise exception 'Invalid leaderboard page' using errcode='22023'; end if;
  target:=coalesce(p_period_id,(select id from public.january_periods where league_id=p_league_id order by case when ends_at>clock_timestamp() then 0 else 1 end,case when ends_at>clock_timestamp() then number else -number end limit 1));
  if not exists(select 1 from public.january_periods where id=target and league_id=p_league_id) then raise exception 'Week not found' using errcode='22023'; end if;
  with ranked as materialized (
    select t.id,t.name,t.owner_id,coalesce(s.points,0) points,coalesce(w.points,0) week_points,
      rank() over(order by coalesce(s.points,0) desc) rank
    from public.fantasy_teams t left join beta_private.january_team_totals s on s.team_id=t.id
    left join beta_private.january_week_totals w on w.team_id=t.id and w.period_id=target where t.league_id=p_league_id),
  page as (select id,name,points,week_points,rank from ranked order by points desc,id limit 50 offset p_page*50),
  top_five as (select id,name,points,week_points,rank from ranked order by points desc,id limit 5)
  select jsonb_build_object('periodId',target,'page',p_page,'total',(select count(*) from ranked),
    'hasMore',(select count(*) from ranked)>(p_page+1)*50,
    'items',coalesce((select jsonb_agg(row_to_json(page) order by points desc,id) from page),'[]'),
    'topFive',coalesce((select jsonb_agg(row_to_json(top_five) order by points desc,id) from top_five),'[]'),
    'mine',(select jsonb_build_object('id',id,'name',name,'points',points,'week_points',week_points,'rank',rank) from ranked where owner_id=auth.uid())) into result;
  return result;
end $$;
create function public.get_january_leaderboard(p_league_id uuid,p_period_id uuid default null,p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_january_leaderboard(p_league_id,p_period_id,p_page);$$;

create or replace function rpc_private.save_january_roster(p_league_id uuid,p_period_id uuid,p_entries jsonb,p_captain_id uuid,p_expected_revision bigint,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; team uuid; target public.january_rosters%rowtype; period public.january_periods%rowtype;
begin
  perform rpc_private.require_app_access();
  result:=beta_private.begin_command('save_january_roster',p_idempotency_key); if result is not null then return result; end if;
  select id into team from public.fantasy_teams where league_id=p_league_id and owner_id=auth.uid();
  if team is null or not public.is_league_member(p_league_id) then raise exception 'Your league team is required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('january-roster:'||team||':'||p_period_id,0));
  select * into period from public.january_periods where id=p_period_id and league_id=p_league_id;
  if period.id is null or period.id is distinct from(select id from public.january_periods where league_id=p_league_id and starts_at>clock_timestamp() order by starts_at limit 1) then
    raise exception 'This week is locked; prepare the next available week' using errcode='PT409'; end if;
  perform beta_private.validate_january_roster(p_league_id,team,p_entries);
  select * into target from public.january_rosters where fantasy_team_id=team and period_id=p_period_id for update;
  if p_expected_revision is null or coalesce(target.revision,0)<>p_expected_revision then raise exception 'Your roster changed; reload before saving' using errcode='PT409'; end if;
  if target.id is null then
    insert into public.january_rosters(league_id,period_id,fantasy_team_id,requested_captain_id) values(p_league_id,p_period_id,team,p_captain_id) returning * into target;
  else
    update public.january_rosters set revision=revision+1,requested_captain_id=p_captain_id,updated_at=clock_timestamp() where id=target.id returning * into target;
    delete from public.january_roster_slots where roster_id=target.id;
  end if;
  insert into public.january_roster_slots(roster_id,athlete_id,slot_code,weekly_projection)
  select target.id,e.athlete_id,e.slot_code,p.points from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text)
    left join beta_private.january_projection(p_league_id,p_period_id)p on p.athlete_id=e.athlete_id;
  update public.january_rosters set captain_id=beta_private.resolve_january_captain(target.id) where id=target.id;
  perform beta_private.audit('january.roster_saved','fantasy_team',team::text,null,jsonb_build_object('period_id',p_period_id,'revision',target.revision),p_idempotency_key);
  return beta_private.finish_command('save_january_roster',p_idempotency_key,jsonb_build_object('rosterId',target.id,'revision',target.revision));
end $$;

create or replace function beta_private.advance_january_weeks(p_limit integer default 200) returns integer language plpgsql security definer set search_path='' as $$
declare item record; previous public.january_rosters%rowtype; target uuid; captain uuid; entries jsonb; done integer:=0; projection_period uuid; projection_values jsonb;
begin
  perform beta_private.require_worker();
  if p_limit is null or p_limit not between 1 and 1000 then raise exception 'Invalid batch limit'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('january-rollover',0)) then return 0; end if;
  for item in select p.*,t.id team_id,t.owner_id,l.league_mode from public.january_periods p join public.leagues l on l.id=p.league_id
    join public.fantasy_teams t on t.league_id=p.league_id
    left join public.january_rosters r on r.fantasy_team_id=t.id and r.period_id=p.id
    where p.starts_at<=clock_timestamp() and l.status not in('complete','archived') and (r.id is null or r.locked_at is null)
      and (r.id is not null or exists(select 1 from public.january_rosters prior join public.january_periods pp on pp.id=prior.period_id
        where prior.fantasy_team_id=t.id and pp.number<p.number))
    order by p.starts_at,t.id limit p_limit loop
    perform pg_advisory_xact_lock(hashtextextended('january-roster:'||item.team_id||':'||item.id,0));
    if projection_period is distinct from item.id then
      select coalesce(jsonb_object_agg(athlete_id,points),'{}') into projection_values from beta_private.january_projection(item.league_id,item.id);
      projection_period:=item.id;
    end if;
    select id into target from public.january_rosters where fantasy_team_id=item.team_id and period_id=item.id;
    if target is null then
      select r.* into previous from public.january_rosters r join public.january_periods p on p.id=r.period_id
        where r.fantasy_team_id=item.team_id and p.number=item.number-1 and r.locked_at is not null;
      if previous.id is null then continue; end if;
      insert into public.january_rosters(league_id,period_id,fantasy_team_id,requested_captain_id)
        values(item.league_id,item.id,item.team_id,previous.captain_id) returning id into target;
      insert into public.january_roster_slots(roster_id,athlete_id,slot_code) select target,athlete_id,slot_code from public.january_roster_slots where roster_id=previous.id;
    end if;
    select jsonb_agg(jsonb_build_object('athlete_id',athlete_id,'slot_code',slot_code)) into entries from public.january_roster_slots where roster_id=target;
    begin
      perform beta_private.validate_january_roster(item.league_id,item.team_id,entries);
    exception when sqlstate '22023' then
      delete from public.january_roster_slots where roster_id=target;
      update public.january_rosters set locked_at=item.starts_at,captain_id=null where id=target;
      insert into public.notifications(user_id,kind,title,body,data,dedupe_key) values(item.owner_id,'roster_invalid','Your weekly roster needs attention',
        'Your roster no longer met eligibility rules at lock and will not score this week. Prepare a valid roster for next week.',jsonb_build_object('league_id',item.league_id),'january-invalid:'||target) on conflict do nothing;
      done:=done+1; continue;
    end;
    update public.january_roster_slots e set weekly_projection=(projection_values->>e.athlete_id::text)::numeric where e.roster_id=target;
    captain:=beta_private.resolve_january_captain(target);
    update public.january_rosters set captain_id=captain,locked_at=item.starts_at where id=target;
    if item.league_mode='brock_select' and captain is distinct from(select requested_captain_id from public.january_rosters where id=target) then
      insert into public.notifications(user_id,kind,title,body,data,dedupe_key) values(item.owner_id,'captain_changed','Your weekly captain was reviewed',
        case when captain is null then 'No FLEX athlete qualifies this week. Your roster earns base points without a captain bonus.' else 'Your previous captain no longer qualifies. Your highest projected eligible FLEX athlete is this week''s captain.' end,
        jsonb_build_object('league_id',item.league_id,'captain_id',captain),'january-captain:'||target) on conflict do nothing;
    end if;
    update public.leagues set status='active' where id=item.league_id and status='setup';
    done:=done+1;
  end loop;
  perform beta_private.refresh_january_scores();
  update public.leagues l set status='complete' where l.league_mode<>'classic' and l.status in('setup','active')
    and not exists(select 1 from public.january_periods p where p.league_id=l.id and p.ends_at>clock_timestamp())
    and not exists(select 1 from public.january_periods p join public.fantasy_teams t on t.league_id=p.league_id
      left join public.january_rosters r on r.fantasy_team_id=t.id and r.period_id=p.id
      where p.league_id=l.id and (r.id is null or r.locked_at is null)
      and (r.id is not null or exists(select 1 from public.january_rosters prior join public.january_periods pp on pp.id=prior.period_id where prior.fantasy_team_id=t.id and pp.number<p.number)));
  return done;
end $$;

create or replace function rpc_private.get_january_league(p_league_id uuid,p_period_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target uuid; mine uuid; result jsonb;
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  select id into mine from public.fantasy_teams where league_id=p_league_id and owner_id=auth.uid();
  target:=coalesce(p_period_id,(select id from public.january_periods where league_id=p_league_id and ends_at>clock_timestamp() order by starts_at limit 1),
    (select id from public.january_periods where league_id=p_league_id order by number desc limit 1));
  if not exists(select 1 from public.january_periods where id=target and league_id=p_league_id) then raise exception 'Week not found'; end if;
  with projections as materialized(select * from beta_private.january_projection(p_league_id,target)),
  weekly_totals as materialized(select r.period_id,sum(s.base_points+s.bonus_points) points from public.january_rosters r join public.january_scores s on s.roster_id=r.id where r.fantasy_team_id=mine group by r.period_id),
  scores as materialized(select s.athlete_id,sum(s.base_points+s.bonus_points) points from public.january_scores s join public.january_rosters r on r.id=s.roster_id where r.period_id=target and r.fantasy_team_id=mine group by s.athlete_id), athlete_points as materialized(select c.athlete_id,sum(score.points) points from public.january_catalog c join public.leagues l on l.id=c.league_id join public.normalized_player_game_stats n on n.athlete_id=c.athlete_id join public.games g on g.id=n.game_id join public.january_periods p on p.id=target and g.starts_at>=p.starts_at and g.starts_at<p.ends_at cross join lateral beta_private.january_stat_score(l.ruleset_id,c.sport,c.positions,n.stats)score where c.league_id=p_league_id and score.complete and g.status in('in_progress','final') and g.schedule_kind in('regular','playoff') group by c.athlete_id)
  select jsonb_build_object('periodId',target,'myTeamId',mine,
    'periods',(select jsonb_agg(jsonb_build_object('id',p.id,'number',p.number,'startsAt',p.starts_at,'endsAt',p.ends_at,'points',coalesce(t.points,0)) order by p.number) from public.january_periods p left join weekly_totals t on t.period_id=p.id where p.league_id=p_league_id),
    'catalog',coalesce((select jsonb_agg(jsonb_build_object('id',c.athlete_id,'name',a.display_name,'sport',c.sport,'division',c.division,'positions',c.positions,'program',c.program,
      'price',c.price,'seasonProjection',c.season_projection,'weeklyProjection',p.points,'eligible',beta_private.can_acquire_athlete(mine,c.athlete_id),'periodPoints',coalesce(ap.points,0),'points',coalesce(s.points,0)) order by a.display_name)
      from public.january_catalog c join public.athletes a on a.id=c.athlete_id left join projections p on p.athlete_id=c.athlete_id left join scores s on s.athlete_id=c.athlete_id left join athlete_points ap on ap.athlete_id=c.athlete_id where c.league_id=p_league_id),'[]'),
    'roster',(select jsonb_build_object('id',r.id,'revision',r.revision,'captainId',r.captain_id,'requestedCaptainId',r.requested_captain_id,'lockedAt',r.locked_at,
      'entries',coalesce((select jsonb_agg(jsonb_build_object('athleteId',e.athlete_id,'slot',e.slot_code,'weeklyProjection',e.weekly_projection)) from public.january_roster_slots e where e.roster_id=r.id),'[]'))
      from public.january_rosters r where r.fantasy_team_id=mine and r.period_id=target),
    'carryover',(select jsonb_build_object('captainId',coalesce(r.requested_captain_id,r.captain_id),
      'entries',coalesce((select jsonb_agg(jsonb_build_object('athleteId',e.athlete_id,'slot',e.slot_code)) from public.january_roster_slots e where e.roster_id=r.id),'[]'))
      from public.january_rosters r join public.january_periods p on p.id=r.period_id
      where r.fantasy_team_id=mine and p.starts_at<(select starts_at from public.january_periods where id=target)
      order by p.starts_at desc limit 1),
    'standings','[]'::jsonb,'ruleVersion',(select january_rule_version from public.leagues where id=p_league_id)) into result;
  return result;
end $$;

create or replace function beta_private.refresh_january_scores(p_game_id uuid default null) returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  delete from public.january_scores s where(p_game_id is null or s.game_id=p_game_id) and not exists(
    select 1 from public.january_rosters r join public.january_periods p on p.id=r.period_id join public.leagues l on l.id=r.league_id
    join public.january_roster_slots e on e.roster_id=r.id and e.athlete_id=s.athlete_id
    join public.january_catalog c on c.league_id=r.league_id and c.athlete_id=e.athlete_id
    join public.normalized_player_game_stats n on n.game_id=s.game_id and n.athlete_id=s.athlete_id
    join public.games g on g.id=n.game_id and g.starts_at>=p.starts_at and g.starts_at<p.ends_at and g.status in('in_progress','final') and g.schedule_kind in('regular','playoff')
    cross join lateral beta_private.january_stat_score(l.ruleset_id,c.sport,c.positions,n.stats)score
    where r.id=s.roster_id and r.locked_at is not null and score.complete and beta_private.can_field_athlete(r.fantasy_team_id,e.athlete_id,g.starts_at));
  insert into public.january_scores(roster_id,athlete_id,game_id,base_points,bonus_points,rule_version)
  select r.id,e.athlete_id,g.id,score.points,case when r.captain_id=e.athlete_id then round(score.points*case when l.january_rule_version='brock-january-2027.2' then 0.15 else 0.1 end,2) else 0 end,l.january_rule_version
  from public.january_rosters r join public.january_periods p on p.id=r.period_id join public.leagues l on l.id=r.league_id
    join public.january_roster_slots e on e.roster_id=r.id join public.january_catalog c on c.league_id=r.league_id and c.athlete_id=e.athlete_id
    join public.normalized_player_game_stats n on n.athlete_id=e.athlete_id
    join public.games g on g.id=n.game_id and g.starts_at>=p.starts_at and g.starts_at<p.ends_at and g.status in('in_progress','final') and g.schedule_kind in('regular','playoff')
    cross join lateral beta_private.january_stat_score(l.ruleset_id,c.sport,c.positions,n.stats)score
  where r.locked_at is not null and(p_game_id is null or g.id=p_game_id) and score.complete and beta_private.can_field_athlete(r.fantasy_team_id,e.athlete_id,g.starts_at)
  on conflict(roster_id,athlete_id,game_id) do update set base_points=excluded.base_points,bonus_points=excluded.bonus_points,rule_version=excluded.rule_version,updated_at=clock_timestamp()
    where(january_scores.base_points,january_scores.bonus_points) is distinct from(excluded.base_points,excluded.bonus_points);
  get diagnostics affected=row_count;return affected;
end $$;

create or replace function beta_private.audit_january_score() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into beta_private.january_score_history(roster_id,athlete_id,game_id,previous_points,corrected_points,rule_version)
  values(coalesce(new.roster_id,old.roster_id),coalesce(new.athlete_id,old.athlete_id),coalesce(new.game_id,old.game_id),
    case when tg_op<>'INSERT' then old.base_points+old.bonus_points end,case when tg_op<>'DELETE' then new.base_points+new.bonus_points end,coalesce(new.rule_version,old.rule_version));
  return coalesce(new,old);
end $$;

create or replace function rpc_private.get_league_workspace(p_league_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501';end if;
  return jsonb_build_object('league',(select to_jsonb(l)||jsonb_build_object('member_count',(select count(*) from public.league_members where league_id=l.id)) from public.leagues l where l.id=p_league_id),
    'teams',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('owner',jsonb_build_object('display_name',p.display_name,'is_varsity',p.is_varsity)) order by t.draft_position,t.id),'[]')
      from public.fantasy_teams t left join public.profiles p on p.id=t.owner_id where t.league_id=p_league_id and (t.owner_id=auth.uid() or not exists(select 1 from public.leagues where id=p_league_id and official_january))),
    'draft',(select jsonb_build_object('id',d.id,'status',d.status) from public.drafts d where d.league_id=p_league_id and d.voided_at is null));
end $$;

create or replace function beta_private.january_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare total integer;games integer;
begin
  insert into public.notifications(user_id,kind,title,body,data,dedupe_key)
  select t.owner_id,'roster_lock','Your weekly roster locks soon','Review your selections before the next weekly roster lock.',
    jsonb_build_object('league_id',p.league_id,'period_id',p.id),'january-lock:'||p.id||':'||t.owner_id
  from public.january_periods p join public.fantasy_teams t on t.league_id=p.league_id
  join public.league_members m on m.league_id=p.league_id and m.user_id=t.owner_id
  where p.starts_at>clock_timestamp() and p.starts_at<=clock_timestamp()+interval '24 hours' on conflict do nothing;
  get diagnostics total=row_count;
  insert into public.notifications(user_id,kind,title,body,data,dedupe_key)
  select distinct t.owner_id,'roster_game_reminder','A selected athlete plays soon','An athlete on your locked weekly roster has a game in the next hour.',
    jsonb_build_object('league_id',r.league_id,'game_id',g.id),'january-game:'||r.league_id||':'||t.owner_id||':'||g.id
  from public.january_rosters r join public.january_periods p on p.id=r.period_id join public.fantasy_teams t on t.id=r.fantasy_team_id
  join public.league_members m on m.league_id=r.league_id and m.user_id=t.owner_id
  join public.january_roster_slots e on e.roster_id=r.id join public.athletes a on a.id=e.athlete_id
  join public.games g on a.team_id in(g.home_team_id,g.away_team_id) and g.starts_at>=p.starts_at and g.starts_at<p.ends_at
  where r.locked_at is not null and g.status='scheduled' and g.starts_at>clock_timestamp() and g.starts_at<=clock_timestamp()+interval '1 hour' on conflict do nothing;
  get diagnostics games=row_count; return total+games;
end $$;

create or replace function rpc_private.post_direct_message(p_league_id uuid,p_recipient_id uuid,p_body text,p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; target uuid;
begin
  if exists(select 1 from public.leagues where id=p_league_id and official_january) then raise exception 'January competitions do not include chat' using errcode='42501'; end if;
  perform rpc_private.require_app_access();
  result:=beta_private.begin_command('post_direct_message',p_idempotency_key); if result is not null then return result; end if;
  if not public.is_league_member(p_league_id) or p_recipient_id is null or p_recipient_id=auth.uid() or not exists(select 1 from public.league_members m
    join public.profiles p on p.id=m.user_id and p.deleted_at is null where m.league_id=p_league_id and m.user_id=p_recipient_id) then
    raise exception 'Choose another current league member' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 500 then raise exception 'Messages must contain 1 to 500 characters' using errcode='22023'; end if;
  if exists(select 1 from public.chat_mutes where league_id=p_league_id and user_id in(auth.uid(),p_recipient_id) and muted_user_id in(auth.uid(),p_recipient_id)) then
    raise exception 'Messaging is unavailable for this conversation' using errcode='42501'; end if;
  if (select count(*) from public.direct_messages where sender_id=auth.uid() and created_at>clock_timestamp()-interval '1 minute')>=20 then
    raise exception 'Please wait before sending more messages' using errcode='22023'; end if;
  insert into public.direct_messages(league_id,sender_id,recipient_id,body) values(p_league_id,auth.uid(),p_recipient_id,btrim(p_body)) returning id into target;
  insert into public.notifications(user_id,kind,title,body,data,dedupe_key) values(p_recipient_id,'direct_message','You have a new direct message',
    'Open your league chat to read and reply.',jsonb_build_object('league_id',p_league_id,'sender_id',auth.uid(),'direct_message_id',target),'dm:'||target);
  return beta_private.finish_command('post_direct_message',p_idempotency_key,jsonb_build_object('id',target));
end $$;

create or replace function rpc_private.get_direct_conversation(p_league_id uuid,p_other_id uuid default null,p_before_at timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if exists(select 1 from public.leagues where id=p_league_id and official_january) then raise exception 'January competitions do not include chat' using errcode='42501'; end if;
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  if p_other_id is not null and not exists(select 1 from public.league_members where league_id=p_league_id and user_id=p_other_id) then raise exception 'Recipient is not a current league member' using errcode='42501'; end if;
  return jsonb_build_object('members',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'unread',(
      select count(*) from public.direct_messages d where d.league_id=p_league_id and d.sender_id=p.id and d.recipient_id=auth.uid()
        and d.created_at>coalesce(r.read_at,'-infinity'::timestamptz))) order by p.display_name),'[]')
    from public.league_members m join public.profiles p on p.id=m.user_id and p.deleted_at is null
    left join beta_private.direct_message_reads r on r.league_id=m.league_id and r.user_id=auth.uid() and r.other_id=m.user_id
    where m.league_id=p_league_id and m.user_id<>auth.uid()),
    'messages',(select coalesce(jsonb_agg(row_to_json(x) order by x.created_at,x.id),'[]') from(
      select d.id,d.sender_id,d.body,d.created_at from public.direct_messages d where d.league_id=p_league_id
        and ((d.sender_id=auth.uid() and d.recipient_id=p_other_id) or(d.recipient_id=auth.uid() and d.sender_id=p_other_id))
        and (p_before_at is null or(d.created_at,d.id)<(p_before_at,coalesce(p_before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
        and not exists(select 1 from public.chat_mutes m where m.league_id=d.league_id and m.user_id=auth.uid() and m.muted_user_id=d.sender_id)
      order by d.created_at desc,d.id desc limit 50)x));
end $$;

-- - Keep private implementations outside exposed schemas and grant only authenticated wrappers
revoke all on function beta_private.apply_january_total(uuid,numeric),beta_private.update_january_total(),beta_private.ensure_january_competition(uuid,text) from public,anon,authenticated,service_role;
revoke all on function rpc_private.join_january_competition(text,text,text),public.join_january_competition(text,text,text),rpc_private.get_january_leaderboard(uuid,uuid,integer),public.get_january_leaderboard(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function rpc_private.join_january_competition(text,text,text),public.join_january_competition(text,text,text),rpc_private.get_january_leaderboard(uuid,uuid,integer),public.get_january_leaderboard(uuid,uuid,integer) to authenticated;

create or replace function rpc_private.get_dashboard_scores() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  return(select coalesce(jsonb_agg(jsonb_build_object('leagueId',t.league_id,'matchupId',m.id,'period',m.period,'home',home.name,'away',away.name,
    'homePoints',m.home_points,'awayPoints',m.away_points,'status',m.status,'record',record.row,'january',
    case when l.league_mode<>'classic' then rpc_private.get_january_leaderboard(l.id,null,0)-'items' else null end)),'[]')
    from public.fantasy_teams t join public.leagues l on l.id=t.league_id
    join public.league_members member on member.league_id=t.league_id and member.user_id=auth.uid()
    left join lateral(select x.* from public.matchups x where x.league_id=t.league_id and t.id in(x.home_team_id,x.away_team_id)
      order by case when x.starts_at<=clock_timestamp() and x.ends_at>clock_timestamp() then 0 when x.starts_at>clock_timestamp() then 1 else 2 end,
      case when x.starts_at>clock_timestamp() then extract(epoch from x.starts_at) else -extract(epoch from x.starts_at) end limit 1)m on true
    left join public.fantasy_teams home on home.id=m.home_team_id left join public.fantasy_teams away on away.id=m.away_team_id
    left join lateral(select to_jsonb(s) row from beta_private.standings(l.id)s where l.league_mode='classic' and s.fantasy_team_id=t.id)record on true
    where t.owner_id=auth.uid());
end $$;

-- - Apply the kind predicate before the existing bounded activity window
 drop function public.get_league_activity(uuid,integer);
 drop function rpc_private.get_league_activity(uuid,integer);
create function rpc_private.get_league_activity(p_league_id uuid,p_days integer default 7,p_kind text default 'all') returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  if p_days is null or p_days not in(7,30,90,365) or p_kind is null or p_kind not in('all','add_drop','trade') then raise exception 'Choose a valid activity filter' using errcode='22023'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc,x.id),'[]') from(
    select r.id::text,t.name team,r.transaction_type::text kind,r.created_at,incoming.display_name incoming,outgoing.display_name outgoing
    from public.roster_transactions r join public.fantasy_teams t on t.id=r.fantasy_team_id
    left join public.athletes incoming on incoming.id=r.athlete_in_id left join public.athletes outgoing on outgoing.id=r.athlete_out_id
    where r.league_id=p_league_id and r.created_at>=clock_timestamp()-p_days*interval '1 day'
      and (p_kind='all' or (p_kind='add_drop' and r.transaction_type in('add','drop','waiver')) or (p_kind='trade' and r.transaction_type='trade'))
    union all
    select r.id::text,t.name,'weekly_roster',r.updated_at,null,null from public.january_rosters r join public.fantasy_teams t on t.id=r.fantasy_team_id
    where p_kind='all' and r.league_id=p_league_id and r.updated_at>=clock_timestamp()-p_days*interval '1 day'
    order by created_at desc limit 100)x);
end $$;
create function public.get_league_activity(p_league_id uuid,p_days integer default 7,p_kind text default 'all') returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_league_activity(p_league_id,p_days,p_kind);$$;
revoke all on function public.get_league_activity(uuid,integer,text),rpc_private.get_league_activity(uuid,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.get_league_activity(uuid,integer,text),rpc_private.get_league_activity(uuid,integer,text) to authenticated;

-- - January entrants never adopt draft-only slot templates or lock the entire league
create or replace function beta_private.adopt_varsity_format(league uuid) returns void
language plpgsql security definer set search_path='' as $$
declare l public.leagues%rowtype; varsity uuid;
begin
  if exists(select 1 from public.leagues where id=league and league_mode<>'classic') then return; end if;
  perform beta_private.league_lock(league);
  select * into l from public.leagues where id=league for update;
  if l.pool_id is null or l.roster_format='varsity' or not exists(
    select 1 from public.league_members m join beta_private.account_participation a on a.user_id=m.user_id
    where m.league_id=league and a.role<>'none'
  ) then return; end if;
  -- - Serialize template creation when different leagues share a scoring ruleset
  perform pg_advisory_xact_lock(hashtextextended('varsity-ruleset:'||l.ruleset_id::text,0));
  select varsity_id into varsity from beta_private.varsity_rulesets where standard_id=l.ruleset_id;
  if varsity is null then
    varsity:=gen_random_uuid();
    insert into public.scoring_rulesets(id,sport,name,version,status,draft_config,transaction_config,matchup_config,approved_by,approved_at)
    select varsity,sport,name||' (varsity '||id::text||')',version,status,draft_config,transaction_config,matchup_config,approved_by,approved_at
    from public.scoring_rulesets where id=l.ruleset_id;
    insert into public.scoring_rules(ruleset_id,stat_key,label,points,sort_order)
    select varsity,stat_key,label,points,sort_order from public.scoring_rules where ruleset_id=l.ruleset_id;
    insert into public.roster_slot_rules(ruleset_id,slot_code,label,allowed_positions,slot_count,is_starter)
    select varsity,slot_code,
      case when slot_code in ('HK_F','HK_DG') then 'Hockey - any position'
        when slot_code in ('BB_BC','BB_FC') then 'Basketball - any position'
        when slot_code in ('VB_HT','VB_LS') then 'Volleyball - any position' else label end,
      case when slot_code in ('HK_F','HK_DG') then array['F','D','G']
        when slot_code in ('BB_BC','BB_FC') then array['BC','FC']
        when slot_code in ('VB_HT','VB_LS') then array['HT','L','S'] else allowed_positions end,
      slot_count,is_starter from public.roster_slot_rules where ruleset_id=l.ruleset_id;
    insert into beta_private.varsity_rulesets values(l.ruleset_id,varsity);
  end if;
  -- - Keep existing assignments and earned points because every standard slot remains eligible
  update public.leagues set ruleset_id=varsity,roster_format='varsity',state_version=state_version+1 where id=league;
  perform beta_private.audit('league.varsity_format','league',league::text,null,jsonb_build_object('ruleset_id',varsity));
end;
$$;

-- - Shared leaderboard membership must not reveal other managers' unpublished roster selections
drop policy member_read on public.january_rosters;
create policy member_read on public.january_rosters for select to authenticated using (
  public.is_league_member(league_id) and (
    not exists(select 1 from public.leagues l where l.id=league_id and l.official_january)
    or exists(select 1 from public.fantasy_teams t where t.id=fantasy_team_id and t.owner_id=(select auth.uid()))));

-- - Close both messaging paths for official competitions without deleting legacy conversations
create function beta_private.guard_official_january_chat() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.leagues where id=new.league_id and official_january) then
    raise exception 'January competitions do not include chat' using errcode='42501'; end if;
  return new;
end $$;
revoke all on function beta_private.guard_official_january_chat() from public,anon,authenticated,service_role;
create trigger official_january_chat_guard before insert on public.chat_messages for each row execute function beta_private.guard_official_january_chat();
create trigger official_january_direct_guard before insert on public.direct_messages for each row execute function beta_private.guard_official_january_chat();
