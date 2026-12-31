set local lock_timeout = '2s';
set local statement_timeout = '30s';

-- - Isolate shared weekly rosters from the existing exclusive draft ownership model
alter table public.leagues add column league_mode text not null default 'classic'
  check (league_mode in ('classic','brock_budget','brock_select'));
alter table public.leagues drop constraint beta_league_size;
alter table public.leagues add constraint beta_league_size check (pool_id is null or
  (max_members in (4,6,8,10) and ((league_mode='classic' and format='head_to_head') or
    (league_mode<>'classic' and format='points_leaderboard'))));

create table beta_private.january_release (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into beta_private.january_release default values;

create table public.january_periods (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  number integer not null check(number between 1 and 6),
  starts_at timestamptz not null, ends_at timestamptz not null,
  unique(league_id,number), unique(id,league_id), check(ends_at=starts_at+interval '7 days')
);
create index january_periods_due on public.january_periods(starts_at,league_id);
create table public.january_catalog (
  league_id uuid not null references public.leagues(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id),
  price integer check(price>0 and price%100=0),
  season_projection numeric, projected_games numeric,
  positions text[] not null, sport public.sport_code not null,
  division public.division_code not null, program text not null,
  captured_at timestamptz not null default now(),
  primary key(league_id,athlete_id)
);
create index january_catalog_athlete on public.january_catalog(athlete_id,league_id);
create table public.january_rosters (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  period_id uuid not null,
  fantasy_team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  revision bigint not null default 1 check(revision>0),
  requested_captain_id uuid references public.athletes(id),
  captain_id uuid references public.athletes(id),
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key(period_id,league_id) references public.january_periods(id,league_id) on delete cascade,
  unique(fantasy_team_id,period_id)
);
create index january_rosters_period on public.january_rosters(period_id,fantasy_team_id);
create index january_rosters_league on public.january_rosters(league_id,fantasy_team_id);
create table public.january_roster_slots (
  roster_id uuid not null references public.january_rosters(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id), slot_code text not null,
  weekly_projection numeric,
  primary key(roster_id,athlete_id),
  check(slot_code in('VB_HT','VB_LS','HK_F','HK_DG','BB_BC','BB_FC','FLEX_M1','FLEX_M2','FLEX_W1','FLEX_W2'))
);
create index january_slots_athlete on public.january_roster_slots(athlete_id,roster_id);
create table public.january_scores (
  roster_id uuid not null references public.january_rosters(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id),
  game_id uuid not null references public.games(id) on delete cascade,
  base_points numeric not null, bonus_points numeric not null,
  rule_version text not null default 'brock-january-2027.1',
  updated_at timestamptz not null default now(),
  primary key(roster_id,athlete_id,game_id)
);
create index january_scores_game on public.january_scores(game_id,athlete_id);

do $$ declare name text; begin
  foreach name in array array['january_periods','january_catalog','january_rosters'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from anon,authenticated',name);
    execute format('grant select on public.%I to authenticated',name);
    execute format('create policy member_read on public.%I for select to authenticated using(public.is_league_member(league_id))',name);
  end loop;
  foreach name in array array['january_roster_slots','january_scores'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from anon,authenticated',name);
    execute format('grant select on public.%I to authenticated',name);
    execute format('create policy member_read on public.%I for select to authenticated using(exists(select 1 from public.january_rosters r where r.id=roster_id and public.is_league_member(r.league_id)))',name);
  end loop;
end $$;

create function rpc_private.get_january_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  return jsonb_build_object('enabled',(select enabled from beta_private.january_release),
    'budgetStartsAt','2027-01-03T05:00:00Z','selectStartsAt','2027-01-17T05:00:00Z','endsAt','2027-02-14T05:00:00Z',
    'poolId',(select pool_id from beta_private.current_league_pool()));
end $$;

create function rpc_private.create_january_league(p_name text,p_team_name text,p_pool_id uuid,p_max_members integer,p_mode text,p_idempotency_key text)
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
  select target,a.id,case when coalesce(a.bio->'eligibility'->>'value',a.bio->>'eligibility')~'^[1-9][0-9]?$'
      then coalesce(a.bio->'eligibility'->>'value',a.bio->>'eligibility')::integer*100 end,
    s.fp,s.gp,m.positions,sp.code,c.division,c.division::text||'_'||sp.code::text
  from public.athlete_seasons m join public.athletes a on a.id=m.athlete_id
  join public.pool_competitions pc on pc.competition_id=m.competition_id and pc.pool_id=pool.id
  join public.competitions c on c.id=m.competition_id join public.sports sp on sp.id=c.sport_id
  left join supplied s on s.athlete_id=a.id
  where m.season_id=pool.season_id and m.directory_visible and a.status='active' and a.fantasy_withdrawn_at is null;
  perform beta_private.audit('january.league_created','league',target::text,null,jsonb_build_object('mode',p_mode),p_idempotency_key);
  return beta_private.finish_command('create_january_league',p_idempotency_key,jsonb_build_object('league_id',target));
end $$;

create function beta_private.january_projection(p_league_id uuid,p_period_id uuid)
returns table(athlete_id uuid,points numeric) language sql stable security definer set search_path='' as $$
  with supplied as materialized (
    select s.athlete_id,case when count(*)=count(s.fantasy_points) and count(distinct s.fantasy_points)=1 then min(s.fantasy_points) end fp,
      case when count(*)=count(s.games_played) and count(distinct s.games_played)=1 then min(s.games_played) end gp
    from public.leagues l join public.player_pools p on p.id=l.pool_id join public.fantasy_seasons f on f.id=p.season_id
    join public.athlete_season_summaries s on s.season_label=f.label and s.kind='supplied_projection'
    where l.id=p_league_id group by s.athlete_id
  ), fixtures as materialized (
    select g.competition_id,team.id team_id,count(*) n from public.games g
    join public.january_periods p on p.id=p_period_id and p.league_id=p_league_id and g.starts_at>=p.starts_at and g.starts_at<p.ends_at
    join public.teams team on team.id in(g.home_team_id,g.away_team_id)
    where g.status in('scheduled','in_progress','final') and g.schedule_kind in('regular','playoff') group by g.competition_id,team.id
  )
  select c.athlete_id,case when not exists(select 1 from public.games g where g.competition_id=a.competition_id and g.schedule_kind in('regular','playoff')) then null
    when coalesce(f.n,0)=0 then 0 when s.gp>0 and s.fp is not null then round(s.fp/s.gp*f.n,2) end
  from public.january_catalog c join public.athletes a on a.id=c.athlete_id left join supplied s on s.athlete_id=c.athlete_id
  left join fixtures f on f.competition_id=a.competition_id and f.team_id=a.team_id where c.league_id=p_league_id;
$$;

create function beta_private.validate_january_roster(p_league_id uuid,p_team_id uuid,p_entries jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare mode text; n integer; spent integer;
begin
  select league_mode into mode from public.leagues where id=p_league_id;
  if p_entries is null or jsonb_typeof(p_entries)<>'array' then raise exception 'Select your roster' using errcode='22023'; end if;
  n:=jsonb_array_length(p_entries);
  if n<1 or n>(case when mode='brock_budget' then 8 else 10 end) or
    n<>(select count(distinct e->>'athlete_id') from jsonb_array_elements(p_entries)e) then
    raise exception 'Each athlete can fill only one roster position' using errcode='22023'; end if;
  if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text)
    left join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id
    left join public.athletes a on a.id=c.athlete_id
    where c.athlete_id is null or a.status<>'active' or a.fantasy_withdrawn_at is not null or not beta_private.can_acquire_athlete(p_team_id,e.athlete_id)
      or not coalesce(case e.slot_code when 'VB_HT' then c.positions&&array['HT'] when 'VB_LS' then c.positions&&array['L','S']
        when 'HK_F' then c.positions&&array['F'] when 'HK_DG' then c.positions&&array['D','G'] when 'BB_BC' then c.positions&&array['BC']
        when 'BB_FC' then c.positions&&array['FC'] when 'FLEX_M1' then mode='brock_select' and c.division='mens'
        when 'FLEX_M2' then mode='brock_select' and c.division='mens' when 'FLEX_W1' then mode='brock_select' and c.division='womens'
        when 'FLEX_W2' then mode='brock_select' and c.division='womens' else false end,false)) then
    raise exception 'An athlete is unavailable, from your own program, or in an invalid position' using errcode='22023'; end if;
  if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text) group by e.slot_code
    having count(*)>case when mode='brock_budget' and e.slot_code in('VB_HT','HK_F') then 2 else 1 end) then
    raise exception 'A roster position exceeds its capacity' using errcode='22023'; end if;
  if mode='brock_budget' then
    select sum(c.price) into spent from jsonb_to_recordset(p_entries)e(athlete_id uuid) join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id;
    if spent is null or spent>2000 or exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid)
      join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id where c.price is null) then
      raise exception 'Every athlete needs a verified price and your total cannot exceed 2,000 Badger Coins' using errcode='22023'; end if;
  else
    if n<>10 or (select count(distinct e->>'slot_code') from jsonb_array_elements(p_entries)e)<>10 then
      raise exception 'Fill six core positions and two men and two women FLEX positions' using errcode='22023'; end if;
    if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid) join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id where c.season_projection is null) then
      raise exception 'Every athlete needs a published season projection' using errcode='22023'; end if;
    if (select max(c.season_projection) filter(where e.slot_code like 'FLEX_%')>min(c.season_projection) filter(where e.slot_code not like 'FLEX_%')
      from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text) join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id) then
      raise exception 'The four FLEX athletes must have the lowest season projections across all ten athletes' using errcode='22023'; end if;
  end if;
end $$;

create function beta_private.resolve_january_captain(p_roster_id uuid) returns uuid language sql stable security definer set search_path='' as $$
  select flex.athlete_id from public.january_roster_slots flex join public.january_rosters r on r.id=flex.roster_id
  join public.leagues l on l.id=r.league_id and l.league_mode='brock_select'
  join public.january_catalog c on c.league_id=r.league_id and c.athlete_id=flex.athlete_id
  where flex.roster_id=p_roster_id and flex.slot_code like 'FLEX_%' and flex.weekly_projection is not null
    and exists(select 1 from public.january_roster_slots other join public.january_catalog oc on oc.league_id=r.league_id and oc.athlete_id=other.athlete_id
      where other.roster_id=r.id and other.weekly_projection>flex.weekly_projection and c.sport=oc.sport
      and exists(select 1 from unnest(c.positions)cp cross join unnest(oc.positions)op
        where case when cp in('D','G') then 'DG' when cp in('L','S') then 'LS' else cp end=
          case when op in('D','G') then 'DG' when op in('L','S') then 'LS' else op end))
  order by (flex.athlete_id=r.requested_captain_id) desc,flex.weekly_projection desc,flex.athlete_id limit 1;
$$;

create function rpc_private.save_january_roster(p_league_id uuid,p_period_id uuid,p_entries jsonb,p_captain_id uuid,p_expected_revision bigint,p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; team uuid; target public.january_rosters%rowtype; period public.january_periods%rowtype;
begin
  perform rpc_private.require_app_access();
  result:=beta_private.begin_command('save_january_roster',p_idempotency_key); if result is not null then return result; end if;
  select id into team from public.fantasy_teams where league_id=p_league_id and owner_id=auth.uid();
  if team is null or not public.is_league_member(p_league_id) then raise exception 'Your league team is required' using errcode='42501'; end if;
  perform beta_private.league_lock(p_league_id);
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

create function beta_private.refresh_january_scores(p_game_id uuid default null) returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  delete from public.january_scores s using public.games g where g.id=s.game_id and (p_game_id is null or g.id=p_game_id)
    and (g.status in('cancelled','postponed') or not exists(select 1 from public.normalized_player_game_stats n where n.game_id=g.id and n.athlete_id=s.athlete_id and n.complete));
  with candidates as (
    select r.id roster_id,e.athlete_id,g.id game_id,r.captain_id,l.ruleset_id,c.sport,c.positions,
      case when c.sport='volleyball' then (n.stats-'errors')||jsonb_build_object('setting_errors',0)
        when c.sport='basketball' and n.stats?'fouls' then n.stats||jsonb_build_object('foul_out',case when (n.stats->>'fouls')::numeric>=5 then 1 else 0 end) else n.stats end stats
    from public.january_rosters r join public.january_periods p on p.id=r.period_id join public.leagues l on l.id=r.league_id
    join public.january_roster_slots e on e.roster_id=r.id join public.january_catalog c on c.league_id=r.league_id and c.athlete_id=e.athlete_id
    join public.normalized_player_game_stats n on n.athlete_id=e.athlete_id and n.complete
    join public.games g on g.id=n.game_id and g.starts_at>=p.starts_at and g.starts_at<p.ends_at and g.status in('in_progress','final') and g.schedule_kind in('regular','playoff')
    where r.locked_at is not null and (p_game_id is null or g.id=p_game_id) and beta_private.can_field_athlete(r.fantasy_team_id,e.athlete_id,g.starts_at)
  ), scored as (
    select t.roster_id,t.athlete_id,t.game_id,t.captain_id,sum(s.points) base,bool_and(s.complete) complete
    from candidates t cross join lateral beta_private.score_beta_stat_line_v2(t.ruleset_id,t.sport,t.positions,t.stats)s
    group by t.roster_id,t.athlete_id,t.game_id,t.captain_id
  )
  insert into public.january_scores(roster_id,athlete_id,game_id,base_points,bonus_points)
  select roster_id,athlete_id,game_id,base,case when captain_id=athlete_id then round(base*0.1,2) else 0 end from scored where complete
  on conflict(roster_id,athlete_id,game_id) do update set base_points=excluded.base_points,bonus_points=excluded.bonus_points,updated_at=clock_timestamp()
    where (january_scores.base_points,january_scores.bonus_points) is distinct from (excluded.base_points,excluded.bonus_points);
  get diagnostics affected=row_count; return affected;
end $$;

create function beta_private.advance_january_weeks(p_limit integer default 200) returns integer language plpgsql security definer set search_path='' as $$
declare item record; previous public.january_rosters%rowtype; target uuid; captain uuid; entries jsonb; done integer:=0;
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
    perform beta_private.league_lock(item.league_id);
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
    update public.january_roster_slots e set weekly_projection=p.points from beta_private.january_projection(item.league_id,item.id)p where e.roster_id=target and e.athlete_id=p.athlete_id;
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

create function beta_private.january_stat_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin perform beta_private.refresh_january_scores(new.game_id); return new; end $$;
create trigger january_score_update after insert or update on public.normalized_player_game_stats for each row execute function beta_private.january_stat_changed();

create function rpc_private.get_january_league(p_league_id uuid,p_period_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
  scores as materialized(select s.athlete_id,sum(s.base_points+s.bonus_points) points from public.january_scores s join public.january_rosters r on r.id=s.roster_id where r.period_id=target and r.fantasy_team_id=mine group by s.athlete_id)
  select jsonb_build_object('periodId',target,'myTeamId',mine,
    'periods',(select jsonb_agg(jsonb_build_object('id',p.id,'number',p.number,'startsAt',p.starts_at,'endsAt',p.ends_at,'points',coalesce(t.points,0)) order by p.number) from public.january_periods p left join weekly_totals t on t.period_id=p.id where p.league_id=p_league_id),
    'catalog',coalesce((select jsonb_agg(jsonb_build_object('id',c.athlete_id,'name',a.display_name,'sport',c.sport,'division',c.division,'positions',c.positions,'program',c.program,
      'price',c.price,'seasonProjection',c.season_projection,'weeklyProjection',p.points,'eligible',beta_private.can_acquire_athlete(mine,c.athlete_id),'points',coalesce(s.points,0)) order by a.display_name)
      from public.january_catalog c join public.athletes a on a.id=c.athlete_id left join projections p on p.athlete_id=c.athlete_id left join scores s on s.athlete_id=c.athlete_id where c.league_id=p_league_id),'[]'),
    'roster',(select jsonb_build_object('id',r.id,'revision',r.revision,'captainId',r.captain_id,'requestedCaptainId',r.requested_captain_id,'lockedAt',r.locked_at,
      'entries',coalesce((select jsonb_agg(jsonb_build_object('athleteId',e.athlete_id,'slot',e.slot_code,'weeklyProjection',e.weekly_projection)) from public.january_roster_slots e where e.roster_id=r.id),'[]'))
      from public.january_rosters r where r.fantasy_team_id=mine and r.period_id=target),
    'carryover',(select jsonb_build_object('captainId',coalesce(r.requested_captain_id,r.captain_id),
      'entries',coalesce((select jsonb_agg(jsonb_build_object('athleteId',e.athlete_id,'slot',e.slot_code)) from public.january_roster_slots e where e.roster_id=r.id),'[]'))
      from public.january_rosters r join public.january_periods p on p.id=r.period_id
      where r.fantasy_team_id=mine and p.starts_at<(select starts_at from public.january_periods where id=target)
      order by p.starts_at desc limit 1),
    'standings',(select jsonb_agg(row_to_json(x) order by x.points desc,x.id) from(
      select t.id,t.name,coalesce(sum(s.base_points+s.bonus_points),0) points,coalesce(sum(s.base_points+s.bonus_points) filter(where r.period_id=target),0) week_points
      from public.fantasy_teams t left join public.january_rosters r on r.fantasy_team_id=t.id left join public.january_scores s on s.roster_id=r.id where t.league_id=p_league_id group by t.id,t.name)x)) into result;
  return result;
end $$;

create function public.get_january_context() returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_january_context();$$;
create function public.create_january_league(p_name text,p_team_name text,p_pool_id uuid,p_max_members integer,p_mode text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.create_january_league(p_name,p_team_name,p_pool_id,p_max_members,p_mode,p_idempotency_key);$$;
create function public.save_january_roster(p_league_id uuid,p_period_id uuid,p_entries jsonb,p_captain_id uuid,p_expected_revision bigint,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.save_january_roster(p_league_id,p_period_id,p_entries,p_captain_id,p_expected_revision,p_idempotency_key);$$;
create function public.get_january_league(p_league_id uuid,p_period_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_january_league(p_league_id,p_period_id);$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure signature,n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in('public','rpc_private','beta_private') and (p.proname like '%january%' or p.proname='advance_january_weeks') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    if f.nspname<>'beta_private' then execute format('grant execute on function %s to authenticated',f.signature); end if;
  end loop;
end $$;
select cron.schedule('brock-january-rollover','* * * * *','select beta_private.advance_january_weeks(200);');
notify pgrst,'reload schema';
