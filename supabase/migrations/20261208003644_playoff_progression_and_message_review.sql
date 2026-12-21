set local lock_timeout='2s';
set local statement_timeout='30s';

-- - Freeze seeds when final regular results establish the championship and consolation brackets
create table beta_private.playoff_seeds (
  league_id uuid not null references public.leagues(id) on delete cascade,
  fantasy_team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  seed integer not null,created_at timestamptz not null default now(),
  primary key(league_id,fantasy_team_id),unique(league_id,seed)
);
alter table beta_private.playoff_seeds enable row level security;
revoke all on beta_private.playoff_seeds from public,anon,authenticated,service_role;

create function beta_private.advance_playoff_brackets(p_limit integer default 100) returns integer
language plpgsql security definer set search_path='' as $$
declare item record; calendar public.fantasy_periods%rowtype; seeds uuid[]; winners uuid[]; losers uuid[]; affected uuid[]:='{}'; i integer; added integer:=0; count_added integer;
begin
  perform beta_private.require_worker();
  if p_limit is null or p_limit not between 1 and 500 then raise exception 'Invalid processing limit';end if;
  for item in select l.id,p.season_id from public.leagues l join public.player_pools p on p.id=l.pool_id
    where l.league_mode='classic' and l.status='active' and exists(select 1 from public.matchups m where m.league_id=l.id and m.stage='regular')
      and not exists(select 1 from public.matchups m where m.league_id=l.id and m.stage='regular' and (m.status<>'final' or m.ends_at>clock_timestamp()))
      and not exists(select 1 from public.matchups m where m.league_id=l.id and m.stage='championship')
    order by l.id limit p_limit loop
    perform beta_private.league_lock(item.id);
    perform 1 from public.leagues where id=item.id for update;
    if not exists(select 1 from public.matchups where league_id=item.id and stage='semifinal') then
      select * into calendar from public.fantasy_periods where season_id=item.season_id and phase='semifinal' order by number limit 1;
      if calendar.id is null then continue;end if;
      insert into beta_private.playoff_seeds(league_id,fantasy_team_id,seed)
      select item.id,s.fantasy_team_id,s.rank from beta_private.standings(item.id)s on conflict do nothing;
      select array_agg(fantasy_team_id order by seed) into seeds from beta_private.playoff_seeds where league_id=item.id;
      if cardinality(seeds)<4 then continue;end if;
      insert into public.matchups(league_id,period,starts_at,ends_at,home_team_id,away_team_id,stage)
      values(item.id,calendar.number,calendar.starts_at,calendar.ends_at,seeds[1],seeds[4],'semifinal'),
        (item.id,calendar.number,calendar.starts_at,calendar.ends_at,seeds[2],seeds[3],'semifinal');
      added:=added+2;
      affected:=array_append(affected,item.id);
      i:=5;
      while i<cardinality(seeds) loop
        insert into public.matchups(league_id,period,starts_at,ends_at,home_team_id,away_team_id,stage)
        values(item.id,calendar.number,calendar.starts_at,calendar.ends_at,seeds[i],seeds[i+1],'placement');
        i:=i+2;added:=added+1;
      end loop;
      perform beta_private.audit('playoffs.seeded','league',item.id::text,null,jsonb_build_object('seeds',seeds),null);
      update public.leagues set state_version=state_version+1 where id=item.id;
    end if;
    if (select count(*) from public.matchups where league_id=item.id and stage='semifinal' and status='final')=2 then
      select * into calendar from public.fantasy_periods where season_id=item.season_id and phase='final' order by number limit 1;
      if calendar.id is null then continue;end if;
      select array_agg(case when m.home_points>m.away_points or (m.home_points=m.away_points and h.seed<a.seed) then m.home_team_id else m.away_team_id end order by h.seed),
        array_agg(case when m.home_points>m.away_points or (m.home_points=m.away_points and h.seed<a.seed) then m.away_team_id else m.home_team_id end order by h.seed)
        into winners,losers from public.matchups m join beta_private.playoff_seeds h on h.league_id=m.league_id and h.fantasy_team_id=m.home_team_id
        join beta_private.playoff_seeds a on a.league_id=m.league_id and a.fantasy_team_id=m.away_team_id where m.league_id=item.id and m.stage='semifinal';
      insert into public.matchups(league_id,period,starts_at,ends_at,home_team_id,away_team_id,stage)
      values(item.id,calendar.number,calendar.starts_at,calendar.ends_at,winners[1],winners[2],'championship'),
        (item.id,calendar.number,calendar.starts_at,calendar.ends_at,losers[1],losers[2],'third');
      get diagnostics count_added=row_count;added:=added+count_added;
      affected:=array_append(affected,item.id);
      perform beta_private.audit('playoffs.advanced','league',item.id::text,null,jsonb_build_object('finalists',winners,'third_place',losers),null);
      update public.leagues set state_version=state_version+1 where id=item.id;
    end if;
  end loop;
  -- - Recover published event totals for brackets established after a delayed result verification
  update public.matchups m set home_points=coalesce((select sum(e.points) from public.fantasy_point_events e join public.games g on g.id=e.game_id where e.league_id=m.league_id and e.fantasy_team_id=m.home_team_id and g.starts_at>=m.starts_at and g.starts_at<m.ends_at),0),
    away_points=coalesce((select sum(e.points) from public.fantasy_point_events e join public.games g on g.id=e.game_id where e.league_id=m.league_id and e.fantasy_team_id=m.away_team_id and g.starts_at>=m.starts_at and g.starts_at<m.ends_at),0)
    where m.league_id=any(affected) and m.stage<>'regular' and m.status<>'final';
  return added;
end $$;
revoke all on function beta_private.advance_playoff_brackets(integer) from public,anon,authenticated,service_role;
select cron.schedule('brock-playoff-brackets','* * * * *','select beta_private.advance_playoff_brackets(100);');

-- - Review only reported private messages with the established administrator MFA boundary
create function rpc_private.get_direct_message_reports() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform beta_private.require_league_view_admin();
  return(select coalesce(jsonb_agg(row_to_json(x) order by x.created_at),'[]') from(
    select r.id,r.reason,r.created_at,d.body,d.league_id,l.name league_name from beta_private.direct_message_reports r
    join public.direct_messages d on d.id=r.message_id join public.leagues l on l.id=d.league_id where r.resolved_at is null order by r.created_at limit 100)x);
end $$;
create function rpc_private.resolve_direct_message_report(p_report_id uuid,p_reason text,p_idempotency_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform beta_private.require_league_view_admin();
  result:=beta_private.begin_command('resolve_direct_message_report',p_idempotency_key);if result is not null then return result;end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then raise exception 'Enter the resolution reason';end if;
  update beta_private.direct_message_reports set resolved_at=clock_timestamp() where id=p_report_id and resolved_at is null;
  if not found then raise exception 'Open report not found' using errcode='PT409';end if;
  perform beta_private.audit('direct_message.report_resolved','direct_message_report',p_report_id::text,null,jsonb_build_object('reason',btrim(p_reason)),p_idempotency_key);
  return beta_private.finish_command('resolve_direct_message_report',p_idempotency_key,'{}');
end $$;
create function public.get_direct_message_reports() returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_direct_message_reports();$$;
create function public.resolve_direct_message_report(p_report_id uuid,p_reason text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.resolve_direct_message_report(p_report_id,p_reason,p_idempotency_key);$$;
do $$declare f record;definition text;anchor text:='(''public.chat_reports'',''t.resolved_at';begin
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','rpc_private') and p.proname in('get_direct_message_reports','resolve_direct_message_report') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    execute format('grant execute on function %s to authenticated',f.signature);
  end loop;
  select pg_get_functiondef('beta_private.process_retention(integer)'::regprocedure) into definition;
  definition:=replace(definition,$needle$t.kind in(''draft'',''account'')$needle$,$replacement$t.kind in(''draft'',''account'',''activity'')$replacement$);
  if position(anchor in definition)=0 then raise exception 'Retention contract changed';end if;
  execute replace(definition,anchor,
    '(''public.direct_messages'',''t.created_at<clock_timestamp()-interval ''''12 months''''and not exists(select 1 from beta_private.direct_message_reports r where r.message_id=t.id and(r.resolved_at is null or r.resolved_at>clock_timestamp()-interval ''''24 months''''))''),
    (''beta_private.direct_message_reports'',''t.resolved_at<clock_timestamp()-interval ''''24 months''''''),
    '||anchor);
end $$;
alter table beta_private.direct_message_reads enable row level security;
alter table beta_private.direct_message_reports enable row level security;
alter table beta_private.january_score_history enable row level security;
notify pgrst,'reload schema';
