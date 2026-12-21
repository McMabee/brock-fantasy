set local lock_timeout='2s';
set local statement_timeout='30s';

alter table public.games add column oua_url text check(oua_url ~ '^https://(www[.])?oua[.]ca/[^[:space:]]+$');

create function rpc_private.set_game_oua_url(p_game_id uuid,p_url text,p_expected_version bigint,p_reason text,p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; old public.games%rowtype;
begin
  perform beta_private.require_league_view_admin();
  result:=beta_private.begin_command('set_game_oua_url',p_idempotency_key);if result is not null then return result;end if;
  if p_url is null or p_url !~ '^https://(www[.])?oua[.]ca/[^[:space:]]+$' or length(p_url)>1000 or p_reason is null or length(btrim(p_reason)) not between 8 and 500 then raise exception 'Enter the corresponding official OUA game URL and a verification reason' using errcode='22023'; end if;
  select * into old from public.games where id=p_game_id for update;
  if old.id is null or p_expected_version is distinct from old.state_version then raise exception 'Game changed; reload and verify the link again' using errcode='PT409';end if;
  update public.games set oua_url=p_url,state_version=state_version+1 where id=p_game_id;
  perform beta_private.audit('game.oua_link_verified','game',p_game_id::text,jsonb_build_object('url',old.oua_url),jsonb_build_object('url',p_url,'reason',p_reason),p_idempotency_key);
  return beta_private.finish_command('set_game_oua_url',p_idempotency_key,jsonb_build_object('saved',true));
end $$;

create or replace function rpc_private.get_upcoming_program_games(p_competition_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if p_competition_ids is null or cardinality(p_competition_ids)>32 then raise exception 'Select up to 32 programs' using errcode='22023';end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('competition_id',c.id,'live',fixtures.live,'next',fixtures.next,'recent',fixtures.recent) order by c.id),'[]')
    from public.competitions c left join lateral(
      select jsonb_agg(f.game)filter(where f.kind='live')->0 live,jsonb_agg(f.game)filter(where f.kind='next')->0 next,jsonb_agg(f.game)filter(where f.kind='recent')->0 recent
      from(select kind,(select jsonb_build_object('id',g.id,'starts_at',g.starts_at,'status',g.status,'schedule_confirmed',g.schedule_confirmed,
        'opponent',case when home.is_brock then away.name else home.name end,'home',home.is_brock,'neutral',g.neutral_site,
        'home_score',g.home_score,'away_score',g.away_score,'official_url',g.oua_url,'source_url',g.source_url)
        from public.games g join public.teams home on home.id=g.home_team_id join public.teams away on away.id=g.away_team_id
        where g.competition_id=c.id and(home.is_brock or away.is_brock) and((kind='live' and g.status='in_progress') or(kind='next' and g.status='scheduled' and g.starts_at>now()) or(kind='recent' and g.status='final' and g.starts_at<=now()))
        order by case when kind='recent' then -extract(epoch from g.starts_at) else extract(epoch from g.starts_at) end,g.id limit 1)game
        from(values('live'),('next'),('recent'))kinds(kind))f
    )fixtures on true where c.is_active and c.id=any(p_competition_ids));
end $$;

create function rpc_private.get_week_rankings(p_season text,p_week integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare published jsonb; result jsonb;
begin
  perform rpc_private.require_app_access();
  if p_week is null or p_week not between 1 and 10 then raise exception 'Choose a week from 1 to 10';end if;
  published:=rpc_private.get_published_preseason_rankings(p_season);
  with period as(select fp.* from public.fantasy_periods fp join public.fantasy_seasons s on s.id=fp.season_id where s.label=published->>'season' and fp.number=p_week),
  totals as(select n.athlete_id,sum(n.fantasy_points) points,count(*) games from public.normalized_player_game_stats n join public.games g on g.id=n.game_id
    join period p on g.starts_at>=p.starts_at and g.starts_at<p.ends_at where n.complete and g.status in('final','in_progress') group by n.athlete_id),
  rows as(select e,t.points,t.games,rank()over(partition by e->>'position_group',e->'display_data'->>'division' order by t.points desc nulls last) ranking
    from jsonb_array_elements(published->'rows')e left join totals t on t.athlete_id=(e->>'athlete_id')::uuid)
  select coalesce(jsonb_agg(e||jsonb_build_object('projected_points',points,'position_rank',case when points is not null then ranking end,
    'display_data',(e->'display_data')||jsonb_build_object('games_played',games,'season_label',(published->>'season')||' · Week '||p_week))),'[]') into result from rows;
  return published||jsonb_build_object('rows',result,'week',p_week);
end $$;

create function rpc_private.get_dashboard_scores() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  return(select coalesce(jsonb_agg(jsonb_build_object('leagueId',t.league_id,'matchupId',m.id,'period',m.period,'home',home.name,'away',away.name,
    'homePoints',m.home_points,'awayPoints',m.away_points,'status',m.status))filter(where m.id is not null),'[]')
    from public.fantasy_teams t join public.league_members member on member.league_id=t.league_id and member.user_id=auth.uid()
    left join lateral(select x.* from public.matchups x where x.league_id=t.league_id and t.id in(x.home_team_id,x.away_team_id)
      order by case when x.starts_at<=clock_timestamp() and x.ends_at>clock_timestamp() then 0 when x.starts_at>clock_timestamp() then 1 else 2 end,
      case when x.starts_at>clock_timestamp() then extract(epoch from x.starts_at) else -extract(epoch from x.starts_at) end limit 1)m on true
    left join public.fantasy_teams home on home.id=m.home_team_id left join public.fantasy_teams away on away.id=m.away_team_id where t.owner_id=auth.uid());
end $$;

create function rpc_private.get_league_probability_inputs(p_league_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  if not exists(select 1 from public.leagues where id=p_league_id and league_mode='classic') then return null;end if;
  with league as materialized(select l.*,p.season_id,s.label from public.leagues l join public.player_pools p on p.id=l.pool_id join public.fantasy_seasons s on s.id=p.season_id where l.id=p_league_id),
  periods as materialized(select p.* from public.fantasy_periods p join league l on l.season_id=p.season_id),
  supplied as materialized(select s.athlete_id,case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 and min(s.games_played)>0 then min(s.fantasy_points)/min(s.games_played) end mean
    from public.athlete_season_summaries s join league l on l.label=s.season_label where s.kind='supplied_projection' group by s.athlete_id),
  roster as materialized(select r.* from public.roster_entries r where r.league_id=p_league_id and r.released_at is null and r.status='starter'),
  samples as materialized(select n.athlete_id,array_agg(n.fantasy_points order by g.starts_at) points from public.normalized_player_game_stats n
    join public.games g on g.id=n.game_id join roster r on r.athlete_id=n.athlete_id where n.complete and g.status='final' and g.starts_at<clock_timestamp() group by n.athlete_id),
  schedule as materialized(select r.athlete_id,p.number,count(g.id) games from roster r join public.athletes a on a.id=r.athlete_id cross join periods p
    left join public.games g on g.competition_id=a.competition_id and a.team_id in(g.home_team_id,g.away_team_id) and g.starts_at>=p.starts_at and g.starts_at<p.ends_at
      and p.ends_at>clock_timestamp() and g.status in('scheduled','in_progress','final') and g.schedule_kind in('regular','playoff')
      and not exists(select 1 from public.normalized_player_game_stats done where done.game_id=g.id and done.athlete_id=a.id and done.complete)
    group by r.athlete_id,p.number),
  actual as materialized(select e.fantasy_team_id,p.number,sum(e.points) points from public.fantasy_point_events e join public.games g on g.id=e.game_id join periods p on g.starts_at>=p.starts_at and g.starts_at<p.ends_at where e.league_id=p_league_id group by e.fantasy_team_id,p.number)
  select jsonb_build_object('version','brock-probability-1','teams',(select jsonb_agg(jsonb_build_object('id',t.id,'seed',coalesce(t.preseason_order,t.draft_position,2147483647),
    'actual',coalesce((select jsonb_object_agg(number,points) from actual where fantasy_team_id=t.id),'{}'),
    'athletes',coalesce((select jsonb_agg(jsonb_build_object('id',r.athlete_id,'mean',s.mean,'samples',coalesce(to_jsonb(h.points),'[]'),
      'remaining',coalesce((select jsonb_object_agg(number,games) from schedule where athlete_id=r.athlete_id),'{}')))
      from roster r left join supplied s on s.athlete_id=r.athlete_id left join samples h on h.athlete_id=r.athlete_id where r.fantasy_team_id=t.id),'[]')))
      from public.fantasy_teams t where t.league_id=p_league_id),
    'matchups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'period',period,'homeTeamId',home_team_id,'awayTeamId',away_team_id,'homePoints',home_points,'awayPoints',away_points,'status',status,'stage',stage)) from public.matchups where league_id=p_league_id),'[]')) into result;
  return result;
end $$;

create function public.set_game_oua_url(p_game_id uuid,p_url text,p_expected_version bigint,p_reason text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.set_game_oua_url(p_game_id,p_url,p_expected_version,p_reason,p_idempotency_key);$$;
create function public.get_week_rankings(p_season text,p_week integer) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_week_rankings(p_season,p_week);$$;
create function public.get_dashboard_scores() returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_dashboard_scores();$$;
create function public.get_league_probability_inputs(p_league_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_league_probability_inputs(p_league_id);$$;
do $$declare f record;begin
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','rpc_private')
    and p.proname in('set_game_oua_url','get_week_rankings','get_dashboard_scores','get_league_probability_inputs') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    execute format('grant execute on function %s to authenticated',f.signature);
  end loop;
end $$;
notify pgrst,'reload schema';
