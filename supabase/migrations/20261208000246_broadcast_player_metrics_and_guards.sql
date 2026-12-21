set local lock_timeout='2s';
set local statement_timeout='30s';

-- - Reject draft-only commands at the database boundary for independent roster competitions
create function beta_private.guard_january_draft_tables() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.leagues where id=new.league_id and league_mode<>'classic') then
    raise exception 'This league uses weekly shared selections without drafts, trades or waivers' using errcode='22023';end if;
  return new;
end $$;
create trigger independent_roster_guard before insert or update on public.drafts for each row execute function beta_private.guard_january_draft_tables();
create trigger independent_ownership_guard before insert or update on public.roster_entries for each row execute function beta_private.guard_january_draft_tables();
create trigger independent_matchup_guard before insert or update on public.matchups for each row execute function beta_private.guard_january_draft_tables();
create function beta_private.guard_january_registration() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.leagues l where l.id=new.league_id and l.league_mode<>'classic' and clock_timestamp()>=
    case when l.league_mode='brock_budget' then '2027-01-03T05:00:00Z'::timestamptz else '2027-01-17T05:00:00Z'::timestamptz end) then
    raise exception 'Registration for this competition has closed' using errcode='22023';end if;
  return new;
end $$;
create trigger january_registration_guard before insert on public.league_members for each row execute function beta_private.guard_january_registration();

create function beta_private.january_stat_score(p_ruleset_id uuid,p_sport public.sport_code,p_positions text[],p_stats jsonb)
returns table(points numeric,complete boolean) language sql stable security definer set search_path='' as $$
  select sum(s.points),coalesce(bool_and(s.complete),false) from beta_private.score_beta_stat_line_v2(p_ruleset_id,p_sport,p_positions,
    case when p_sport='volleyball' then (p_stats-'errors')||jsonb_build_object('setting_errors',0)
      when p_sport='basketball' and p_stats?'fouls' then p_stats||jsonb_build_object('foul_out',case when(p_stats->>'fouls')::numeric>=5 then 1 else 0 end) else p_stats end)s;
$$;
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
  insert into public.january_scores(roster_id,athlete_id,game_id,base_points,bonus_points)
  select r.id,e.athlete_id,g.id,score.points,case when r.captain_id=e.athlete_id then round(score.points*0.1,2) else 0 end
  from public.january_rosters r join public.january_periods p on p.id=r.period_id join public.leagues l on l.id=r.league_id
    join public.january_roster_slots e on e.roster_id=r.id join public.january_catalog c on c.league_id=r.league_id and c.athlete_id=e.athlete_id
    join public.normalized_player_game_stats n on n.athlete_id=e.athlete_id
    join public.games g on g.id=n.game_id and g.starts_at>=p.starts_at and g.starts_at<p.ends_at and g.status in('in_progress','final') and g.schedule_kind in('regular','playoff')
    cross join lateral beta_private.january_stat_score(l.ruleset_id,c.sport,c.positions,n.stats)score
  where r.locked_at is not null and(p_game_id is null or g.id=p_game_id) and score.complete and beta_private.can_field_athlete(r.fantasy_team_id,e.athlete_id,g.starts_at)
  on conflict(roster_id,athlete_id,game_id) do update set base_points=excluded.base_points,bonus_points=excluded.bonus_points,updated_at=clock_timestamp()
    where(january_scores.base_points,january_scores.bonus_points) is distinct from(excluded.base_points,excluded.bonus_points);
  get diagnostics affected=row_count;return affected;
end $$;
create function beta_private.january_game_changed() returns trigger language plpgsql security definer set search_path='' as $$begin perform beta_private.refresh_january_scores(new.id);return new;end $$;
create trigger january_game_update after update of starts_at,status,schedule_kind on public.games for each row execute function beta_private.january_game_changed();

create table beta_private.january_score_history(
  id bigint generated always as identity primary key,roster_id uuid not null,athlete_id uuid not null,game_id uuid not null,
  previous_points numeric,corrected_points numeric,rule_version text not null,changed_at timestamptz not null default now()
);
create index january_score_history_lookup on beta_private.january_score_history(roster_id,game_id);
create function beta_private.audit_january_score() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into beta_private.january_score_history(roster_id,athlete_id,game_id,previous_points,corrected_points,rule_version)
  values(coalesce(new.roster_id,old.roster_id),coalesce(new.athlete_id,old.athlete_id),coalesce(new.game_id,old.game_id),
    case when tg_op<>'INSERT' then old.base_points+old.bonus_points end,case when tg_op<>'DELETE' then new.base_points+new.bonus_points end,'brock-january-2027.1');
  return coalesce(new,old);
end $$;
create trigger january_score_audit after insert or update or delete on public.january_scores for each row execute function beta_private.audit_january_score();

create function rpc_private.get_matchup_player_metrics(p_league_id uuid,p_matchup_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target public.matchups%rowtype;
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501';end if;
  select * into target from public.matchups where id=p_matchup_id and league_id=p_league_id;
  if target.id is null then raise exception 'Matchup not found';end if;
  return(select coalesce(jsonb_object_agg(r.athlete_id,jsonb_build_object('gameProjection',s.mean,'weekProjection',case when s.mean is not null then s.mean*f.n end,
    'nextOpponent',next_game.opponent,'nextAt',next_game.starts_at)),'{}')
    from public.roster_entries r join public.athletes a on a.id=r.athlete_id
    join public.leagues l on l.id=r.league_id join public.player_pools pool on pool.id=l.pool_id join public.fantasy_seasons season on season.id=pool.season_id
    left join lateral(select case when count(*)=count(x.fantasy_points) and count(distinct x.fantasy_points)=1 and min(x.games_played)>0 then min(x.fantasy_points)/min(x.games_played) end mean
      from public.athlete_season_summaries x where x.athlete_id=a.id and x.kind='supplied_projection' and x.season_label=season.label)s on true
    left join lateral(select count(*) n from public.games g where g.competition_id=a.competition_id and a.team_id in(g.home_team_id,g.away_team_id)
      and g.starts_at>=target.starts_at and g.starts_at<target.ends_at and g.status in('scheduled','in_progress','final') and g.schedule_kind in('regular','playoff'))f on true
    left join lateral(select g.starts_at,opponent.name opponent from public.games g join public.teams opponent on opponent.id=case when a.team_id=g.home_team_id then g.away_team_id else g.home_team_id end
      where g.competition_id=a.competition_id and a.team_id in(g.home_team_id,g.away_team_id) and g.starts_at>=greatest(target.starts_at,clock_timestamp()) and g.starts_at<target.ends_at and g.status='scheduled'
      order by g.starts_at limit 1)next_game on true
    where r.league_id=p_league_id and r.fantasy_team_id in(target.home_team_id,target.away_team_id) and r.released_at is null);
end $$;
create function public.get_matchup_player_metrics(p_league_id uuid,p_matchup_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_matchup_player_metrics(p_league_id,p_matchup_id);$$;

-- - Fan advisory athlete alerts out to every shared roster owner as well as classic owners
alter function rpc_private.admin_set_athlete_availability(uuid,text,bigint,text,text) rename to admin_set_athlete_availability_before_january;
create function rpc_private.admin_set_athlete_availability(p_athlete_id uuid,p_availability_status text,p_expected_revision bigint,p_reason text,p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; athlete public.athletes%rowtype; notices integer;
begin
  result:=rpc_private.admin_set_athlete_availability_before_january(p_athlete_id,p_availability_status,p_expected_revision,p_reason,p_idempotency_key);
  if not coalesce((result->>'changed')::boolean,false) then return result;end if;
  select * into athlete from public.athletes where id=p_athlete_id;
  insert into public.notifications(user_id,kind,title,body,data,dedupe_key)
  select distinct t.owner_id,'athlete_'||p_availability_status,athlete.display_name||case when p_availability_status='injured' then ' is injured' else ' is active again' end,
    'Review your weekly selections before the next roster lock.',jsonb_build_object('athlete_id',athlete.id,'league_id',r.league_id,'availability_revision',athlete.availability_revision,'weekly_roster',true),
    'availability:'||athlete.id||':'||athlete.availability_revision||':'||r.league_id||':'||t.owner_id
  from public.january_roster_slots e join public.january_rosters r on r.id=e.roster_id join public.january_periods p on p.id=r.period_id and p.ends_at>clock_timestamp()
  join public.fantasy_teams t on t.id=r.fantasy_team_id join public.league_members m on m.league_id=r.league_id and m.user_id=t.owner_id where e.athlete_id=athlete.id on conflict do nothing;
  get diagnostics notices=row_count;
  return result||jsonb_build_object('notificationCount',coalesce((result->>'notificationCount')::integer,0)+notices);
end $$;
create or replace function public.admin_set_athlete_availability(p_athlete_id uuid,p_availability_status text,p_expected_revision bigint,p_reason text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.admin_set_athlete_availability(p_athlete_id,p_availability_status,p_expected_revision,p_reason,p_idempotency_key);$$;

do $$declare f record;begin
  for f in select p.oid::regprocedure signature,n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','rpc_private','beta_private')
    and p.proname in('guard_january_draft_tables','guard_january_registration','january_stat_score','january_game_changed','audit_january_score','get_matchup_player_metrics','admin_set_athlete_availability_before_january','admin_set_athlete_availability') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    if f.nspname<>'beta_private' and f.proname not like '%before_january' then execute format('grant execute on function %s to authenticated',f.signature);end if;
  end loop;
end $$;
notify pgrst,'reload schema';
