set local lock_timeout='2s';
set local statement_timeout='30s';

create function rpc_private.get_league_workspace(p_league_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501';end if;
  return jsonb_build_object('league',(select to_jsonb(l) from public.leagues l where l.id=p_league_id),
    'teams',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('owner',jsonb_build_object('display_name',p.display_name,'is_varsity',p.is_varsity)) order by t.draft_position,t.id),'[]')
      from public.fantasy_teams t left join public.profiles p on p.id=t.owner_id where t.league_id=p_league_id),
    'draft',(select jsonb_build_object('id',d.id,'status',d.status) from public.drafts d where d.league_id=p_league_id and d.voided_at is null));
end $$;
create function public.get_league_workspace(p_league_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_league_workspace(p_league_id);$$;
revoke all on function rpc_private.get_league_workspace(uuid),public.get_league_workspace(uuid) from public,anon,authenticated,service_role;
grant execute on function rpc_private.get_league_workspace(uuid),public.get_league_workspace(uuid) to authenticated;

create function rpc_private.get_player_period_metrics(p_pool_id uuid,p_week integer) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if p_week is null or p_week not between 1 and 10 then raise exception 'Choose a fantasy week from 1 to 10';end if;
  return(with target as materialized(select fp.*,fs.label from public.player_pools pool join public.fantasy_seasons fs on fs.id=pool.season_id
      join public.fantasy_periods fp on fp.season_id=fs.id and fp.number=p_week where pool.id=p_pool_id and pool.is_active),
    catalog as materialized(select a.athlete_id,a.competition_id,a.team_id from public.player_pools p join public.athlete_seasons a on a.season_id=p.season_id and a.directory_visible
      join public.pool_competitions pc on pc.pool_id=p.id and pc.competition_id=a.competition_id where p.id=p_pool_id and p.is_active),
    supplied as materialized(select s.athlete_id,case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 and min(s.games_played)>0 then min(s.fantasy_points)/min(s.games_played) end mean
      from public.athlete_season_summaries s join target t on s.season_label=t.label where s.kind='supplied_projection' group by s.athlete_id),
    actual as materialized(select n.athlete_id,sum(n.fantasy_points) points from public.normalized_player_game_stats n join public.games g on g.id=n.game_id
      cross join target t where n.complete and g.starts_at>=t.starts_at and g.starts_at<t.ends_at group by n.athlete_id),
    games as materialized(select g.competition_id,team.id team_id,count(*) n from public.games g cross join target t
      join public.teams team on team.id in(g.home_team_id,g.away_team_id) where g.starts_at>=t.starts_at and g.starts_at<t.ends_at
      and g.status in('scheduled','in_progress','final') and g.schedule_kind in('regular','playoff') group by g.competition_id,team.id)
    select coalesce(jsonb_object_agg(c.athlete_id,jsonb_build_object('points',a.points,'projection',case when coalesce(g.n,0)=0 then 0 when s.mean is not null then round(s.mean*g.n,2) end)),'{}')
    from catalog c left join supplied s on s.athlete_id=c.athlete_id left join actual a on a.athlete_id=c.athlete_id left join games g on g.competition_id=c.competition_id and g.team_id=c.team_id);
end $$;
create function public.get_player_period_metrics(p_pool_id uuid,p_week integer) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_player_period_metrics(p_pool_id,p_week);$$;
revoke all on function rpc_private.get_player_period_metrics(uuid,integer),public.get_player_period_metrics(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function rpc_private.get_player_period_metrics(uuid,integer),public.get_player_period_metrics(uuid,integer) to authenticated;

create function rpc_private.get_roster_week(p_fantasy_team_id uuid,p_week integer default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare league public.leagues%rowtype; target public.fantasy_periods%rowtype;
begin
  perform rpc_private.require_app_access();
  select l.* into league from public.leagues l join public.fantasy_teams t on t.league_id=l.id where t.id=p_fantasy_team_id;
  if league.id is null or not public.is_league_member(league.id) then raise exception 'League membership required' using errcode='42501';end if;
  select fp.* into target from public.fantasy_periods fp join public.player_pools p on p.season_id=fp.season_id and p.id=league.pool_id
    where p_week is null or fp.number=p_week order by case when fp.ends_at>clock_timestamp() then 0 else 1 end,
      case when fp.ends_at>clock_timestamp() then extract(epoch from fp.starts_at) else -extract(epoch from fp.starts_at) end limit 1;
  return jsonb_build_object('period',to_jsonb(target),'periods',(select coalesce(jsonb_agg(jsonb_build_object('number',fp.number,'startsAt',fp.starts_at,'endsAt',fp.ends_at) order by fp.number),'[]')
    from public.fantasy_periods fp join public.player_pools p on p.season_id=fp.season_id where p.id=league.pool_id),
    'rows',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.display_name,'slot',r.slot_code,'positions',membership.positions,'points',coalesce(actual.points,0),
      'weekProjection',case when fixtures.n=0 then 0 when supplied.mean is not null then round(supplied.mean*fixtures.n,2) end,'gameProjection',supplied.mean,'nextOpponent',next_game.opponent) order by r.status,r.slot_code,a.display_name),'[]')
      from public.roster_entries r join public.athletes a on a.id=r.athlete_id and a.fantasy_withdrawn_at is null
      join public.player_pools pool on pool.id=league.pool_id join public.fantasy_seasons season on season.id=pool.season_id
      join public.athlete_seasons membership on membership.athlete_id=a.id and membership.season_id=pool.season_id
      left join lateral(select sum(e.points) points from public.fantasy_point_events e join public.games g on g.id=e.game_id
        where e.fantasy_team_id=p_fantasy_team_id and e.athlete_id=a.id and g.starts_at>=target.starts_at and g.starts_at<target.ends_at)actual on true
      left join lateral(select case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 and min(s.games_played)>0 then min(s.fantasy_points)/min(s.games_played) end mean
        from public.athlete_season_summaries s where s.athlete_id=a.id and s.kind='supplied_projection' and s.season_label=season.label)supplied on true
      left join lateral(select count(*) n from public.games g where g.competition_id=a.competition_id and a.team_id in(g.home_team_id,g.away_team_id)
        and g.starts_at>=target.starts_at and g.starts_at<target.ends_at and g.status in('scheduled','in_progress','final') and g.schedule_kind in('regular','playoff'))fixtures on true
      left join lateral(select opponent.name opponent from public.games g join public.teams opponent on opponent.id=case when a.team_id=g.home_team_id then g.away_team_id else g.home_team_id end
        where a.team_id in(g.home_team_id,g.away_team_id) and g.starts_at>=greatest(target.starts_at,clock_timestamp()) and g.starts_at<target.ends_at and g.status='scheduled' order by g.starts_at limit 1)next_game on true
      where r.fantasy_team_id=p_fantasy_team_id and r.acquired_at<target.ends_at and(r.released_at is null or r.released_at>=target.starts_at)));
end $$;
create function public.get_roster_week(p_fantasy_team_id uuid,p_week integer default null) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_roster_week(p_fantasy_team_id,p_week);$$;
revoke all on function rpc_private.get_roster_week(uuid,integer),public.get_roster_week(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function rpc_private.get_roster_week(uuid,integer),public.get_roster_week(uuid,integer) to authenticated;

create function beta_private.january_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare total integer;games integer;
begin
  insert into public.notifications(user_id,kind,title,body,data,dedupe_key)
  select t.owner_id,'roster_lock','Your weekly roster locks soon','Review your selections before the next Sunday roster lock.',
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
revoke all on function beta_private.january_reminders() from public,anon,authenticated,service_role;
select cron.schedule('brock-january-reminders','* * * * *','select beta_private.january_reminders();');

-- - Preserve the confirmed shared-owner notification count on idempotent command retries
do $$declare definition text;begin
  definition:=pg_get_functiondef('rpc_private.admin_set_athlete_availability(uuid,text,bigint,text,text)'::regprocedure);
  definition:=replace(definition,'return result||jsonb_build_object(''notificationCount'',coalesce((result->>''notificationCount'')::integer,0)+notices);',
    'result:=result||jsonb_build_object(''notificationCount'',coalesce((result->>''notificationCount'')::integer,0)+notices); update public.idempotency_keys set response=result where user_id=auth.uid() and command=''admin_set_athlete_availability'' and idempotency_key=p_idempotency_key; return result;');
  execute definition;
end $$;
notify pgrst,'reload schema';
