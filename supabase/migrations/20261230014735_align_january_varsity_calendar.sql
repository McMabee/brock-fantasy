set local lock_timeout = '2s';
set local statement_timeout = '60s';

-- - Keep inclusive owner dates as contiguous Toronto-midnight intervals
create or replace function beta_private.january_calendar()
returns table(number integer,starts_at timestamptz,ends_at timestamptz)
language sql immutable set search_path='' as $$
  values
    (1,'2027-01-08T05:00:00Z'::timestamptz,'2027-01-15T05:00:00Z'::timestamptz),
    (2,'2027-01-15T05:00:00Z'::timestamptz,'2027-01-23T05:00:00Z'::timestamptz),
    (3,'2027-01-23T05:00:00Z'::timestamptz,'2027-01-29T05:00:00Z'::timestamptz),
    (4,'2027-01-29T05:00:00Z'::timestamptz,'2027-02-06T05:00:00Z'::timestamptz),
    (5,'2027-02-06T05:00:00Z'::timestamptz,'2027-02-13T05:00:00Z'::timestamptz),
    (6,'2027-02-13T05:00:00Z'::timestamptz,'2027-02-21T05:00:00Z'::timestamptz);
$$;
revoke all on function beta_private.january_calendar() from public,anon,authenticated,service_role;

-- - Refuse to reinterpret completed scoring or locked official rosters
 do $$ begin
  if exists(select 1 from public.january_rosters r join public.leagues l on l.id=r.league_id
    where l.official_january and l.january_rule_version='brock-january-2027.2'
      and (r.locked_at is not null or exists(select 1 from public.january_scores s where s.roster_id=r.id))) then
    raise exception 'Calendar correction requires unlocked, unscored official rosters';
  end if;
end $$;

create or replace function beta_private.ensure_january_competition(p_pool uuid,p_mode text) returns uuid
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
  select target,number,starts_at,ends_at from beta_private.january_calendar();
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

-- - Preserve period IDs, existing selections and every legacy competition
update public.january_periods p set starts_at=c.starts_at,ends_at=c.ends_at
from public.leagues l,beta_private.january_calendar() c
where l.id=p.league_id and l.official_january and l.january_rule_version='brock-january-2027.2' and p.number=c.number;

-- - Refresh saved projections once per period and invalidate stale editor revisions
with periods as materialized (
  select p.id,p.league_id from public.january_periods p join public.leagues l on l.id=p.league_id
  where l.official_january and l.january_rule_version='brock-january-2027.2'
), projections as materialized (
  select p.id period_id,v.* from periods p cross join lateral beta_private.january_projection(p.league_id,p.id) v
)
update public.january_roster_slots s set weekly_projection=p.points
from public.january_rosters r,projections p
where s.roster_id=r.id and r.period_id=p.period_id and s.athlete_id=p.athlete_id and r.locked_at is null;
update public.january_rosters r set captain_id=beta_private.resolve_january_captain(r.id),revision=r.revision+1,updated_at=clock_timestamp()
from public.leagues l where l.id=r.league_id and l.official_january and l.january_rule_version='brock-january-2027.2' and r.locked_at is null;


-- - Return the persisted save time so confirmation survives a reload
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
    'roster',(select jsonb_build_object('id',r.id,'revision',r.revision,'captainId',r.captain_id,'requestedCaptainId',r.requested_captain_id,'lockedAt',r.locked_at,'updatedAt',r.updated_at,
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
