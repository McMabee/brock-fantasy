set local lock_timeout='2s';
set local statement_timeout='30s';

create table beta_private.activity_email_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check(category in('trades','waivers','matchups','drafts','games','athletes','messages','rosters')),
  frequency text not null check(frequency in('off','immediate','daily','weekly')),
  updated_at timestamptz not null default now(),primary key(user_id,category)
);
create table beta_private.activity_email_pending (
  notification_id uuid primary key references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,category text not null,deliver_at timestamptz not null
);
create index activity_email_due on beta_private.activity_email_pending(deliver_at,user_id,category);
create index activity_email_user on beta_private.activity_email_pending(user_id);
alter table beta_private.activity_email_preferences enable row level security;
alter table beta_private.activity_email_pending enable row level security;
revoke all on beta_private.activity_email_preferences,beta_private.activity_email_pending from public,anon,authenticated,service_role;
alter table beta_private.service_email_jobs drop constraint service_email_jobs_kind_check;
alter table beta_private.service_email_jobs drop constraint service_email_jobs_check;
alter table beta_private.service_email_jobs add constraint service_email_jobs_kind_check check(kind in('contact','draft','account','participation','activity'));
alter table beta_private.service_email_jobs add constraint service_email_jobs_check check(
  (kind in('draft','account') and user_id is not null and notification_id is not null and participation_request_id is null)
  or(kind='contact' and participation_request_id is null)
  or(kind='participation' and user_id is not null and participation_request_id is not null)
  or(kind='activity' and user_id is not null and participation_request_id is null));

create function beta_private.email_category(p_kind text) returns text language sql immutable set search_path='' as $$
  select case when p_kind like 'trade%' then 'trades' when p_kind like 'waiver%' then 'waivers' when p_kind like 'matchup%' then 'matchups'
    when p_kind like 'draft%' then 'drafts' when p_kind like 'game%' or p_kind like 'roster_game%' then 'games'
    when p_kind like 'athlete%' then 'athletes' when p_kind='direct_message' then 'messages'
    when p_kind like 'roster%' or p_kind like 'captain%' then 'rosters' end;
$$;

create function rpc_private.get_activity_email_preferences() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  return (select jsonb_object_agg(cats.category,coalesce(p.frequency,case when cats.category='drafts' then
    case when coalesce((select draft_updates from beta_private.service_email_preferences where user_id=auth.uid()),true) then 'immediate' else 'off' end else 'daily' end))
    from unnest(array['trades','waivers','matchups','drafts','games','athletes','messages','rosters'])cats(category)
    left join beta_private.activity_email_preferences p on p.user_id=auth.uid() and p.category=cats.category);
end $$;
create function rpc_private.set_activity_email_preferences(p_preferences jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if p_preferences is null or jsonb_typeof(p_preferences)<>'object' or exists(select 1 from jsonb_each_text(p_preferences)e
    where e.key not in('trades','waivers','matchups','drafts','games','athletes','messages','rosters') or e.value not in('off','immediate','daily','weekly') or e.value is null) then raise exception 'Choose valid email categories and frequencies' using errcode='22023'; end if;
  insert into beta_private.activity_email_preferences(user_id,category,frequency)
  select auth.uid(),key,value from jsonb_each_text(p_preferences)
  on conflict(user_id,category) do update set frequency=excluded.frequency,updated_at=clock_timestamp();
  delete from beta_private.activity_email_pending p where p.user_id=auth.uid() and p.category in(select key from jsonb_each_text(p_preferences) where value='off');
  return rpc_private.get_activity_email_preferences();
end $$;

-- - Preserve established draft defaults while new categories default to a daily digest
create or replace function beta_private.queue_draft_email() returns trigger language plpgsql security definer set search_path='' as $$
declare v_category text; v_frequency text; local_now timestamp; due_at timestamptz;
begin
  if new.kind='account_inactivity' then
    insert into beta_private.service_email_jobs(dedupe_key,kind,user_id,notification_id) values('notification:'||new.id,'account',new.user_id,new.id) on conflict do nothing;return new;
  end if;
  v_category:=beta_private.email_category(new.kind); if v_category is null then return new; end if;
  select p.frequency into v_frequency from beta_private.activity_email_preferences p where p.user_id=new.user_id and p.category=v_category;
  if v_category='drafts' and v_frequency is null then
    if new.kind in('draft_schedule_changed','draft_reminder','draft_completed','draft_blocked','draft_automatic_paused') then
      insert into beta_private.service_email_jobs(dedupe_key,kind,user_id,notification_id) values('notification:'||new.id,'draft',new.user_id,new.id) on conflict do nothing;
    end if;
    return new;
  end if;
  v_frequency:=coalesce(v_frequency,'daily'); if v_frequency='off' then return new; end if;
  local_now:=timezone('America/Toronto',clock_timestamp());
  due_at:=case v_frequency when 'immediate' then clock_timestamp() when 'daily' then
    (date_trunc('day',local_now)+interval '1 day 9 hours') at time zone 'America/Toronto'
    else(date_trunc('week',local_now)+interval '7 days 9 hours') at time zone 'America/Toronto' end;
  insert into beta_private.activity_email_pending(notification_id,user_id,category,deliver_at) values(new.id,new.user_id,v_category,due_at) on conflict do nothing;
  return new;
end $$;

create function beta_private.queue_activity_digests() returns integer language plpgsql security definer set search_path='' as $$
declare batch record; count_jobs integer:=0;
begin
  perform beta_private.require_worker();
  if not pg_try_advisory_xact_lock(hashtextextended('activity-email-digests',0)) then return 0; end if;
  delete from beta_private.activity_email_pending p where exists(select 1 from beta_private.activity_email_preferences f where f.user_id=p.user_id and f.category=p.category and f.frequency='off');
  for batch in with due as materialized(
    select p.*,row_number()over(partition by p.user_id,p.category order by p.deliver_at,p.notification_id) rn from beta_private.activity_email_pending p
    where p.deliver_at<=clock_timestamp() order by p.deliver_at limit 500
  ) select d.user_id,d.category,(d.rn-1)/100 chunk,array_agg(d.notification_id order by n.created_at) ids,
    jsonb_agg(jsonb_build_object('title',n.title,'body',case when n.kind='direct_message' then 'Open your league chat to read and reply.' else n.body end,
      'data',n.data) order by n.created_at) items
    from due d join public.notifications n on n.id=d.notification_id group by d.user_id,d.category,(d.rn-1)/100 loop
    insert into beta_private.service_email_jobs(dedupe_key,kind,user_id,payload)
    values('activity:'||batch.user_id||':'||md5(batch.ids::text),'activity',batch.user_id,jsonb_build_object('category',batch.category,'items',batch.items)) on conflict do nothing;
    delete from beta_private.activity_email_pending where notification_id=any(batch.ids);
    count_jobs:=count_jobs+1;
  end loop;
  return count_jobs;
end $$;

alter function beta_private.claim_service_email_jobs(integer,uuid) rename to claim_service_email_jobs_before_activity;
create function beta_private.claim_service_email_jobs(p_limit integer default 20,p_job_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare jobs jsonb;
begin
  perform beta_private.require_worker();
  if(select service_email_enabled from beta_private.release_controls) then perform beta_private.queue_activity_digests(); end if;
  jobs:=beta_private.claim_service_email_jobs_before_activity(p_limit,p_job_id);
  return(select coalesce(jsonb_agg(case when j.kind='activity' then e||jsonb_build_object('payload',j.payload) else e end),'[]')
    from jsonb_array_elements(jobs)e join beta_private.service_email_jobs j on j.id=(e->>'id')::uuid);
end $$;
alter function beta_private.service_email_sendable(uuid,uuid) rename to service_email_sendable_before_activity;
create function beta_private.service_email_sendable(p_job_id uuid,p_lease_token uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  perform beta_private.require_worker();
  if exists(select 1 from beta_private.service_email_jobs where id=p_job_id and kind='activity') then
    return exists(select 1 from beta_private.service_email_jobs j join auth.users u on u.id=j.user_id and u.email_confirmed_at is not null
      where j.id=p_job_id and j.status='leased' and j.lease_token=p_lease_token and j.lease_until>clock_timestamp()
        and not exists(select 1 from beta_private.service_email_preferences p where p.user_id=j.user_id and p.suppressed)
        and not exists(select 1 from beta_private.activity_email_preferences p where p.user_id=j.user_id and p.category=j.payload->>'category' and p.frequency='off')
        and not exists(select 1 from jsonb_array_elements(j.payload->'items')i where i->'data'?'league_id' and not exists(
          select 1 from public.league_members m where m.user_id=j.user_id and m.league_id::text=i->'data'->>'league_id')));
  end if;
  return beta_private.service_email_sendable_before_activity(p_job_id,p_lease_token);
end $$;

create function beta_private.suppress_activity_email(p_user_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform beta_private.require_worker();
  insert into beta_private.activity_email_preferences(user_id,category,frequency)
  select p_user_id,category,'off' from unnest(array['trades','waivers','matchups','drafts','games','athletes','messages','rosters'])category
  on conflict(user_id,category) do update set frequency='off',updated_at=clock_timestamp();
  delete from beta_private.activity_email_pending where user_id=p_user_id;
  return beta_private.suppress_draft_email(p_user_id);
end $$;
create function public.suppress_activity_email(p_user_id uuid) returns jsonb language sql security invoker set search_path='' as $$select beta_private.suppress_activity_email(p_user_id);$$;
create function public.get_activity_email_preferences() returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_activity_email_preferences();$$;
create function public.set_activity_email_preferences(p_preferences jsonb) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.set_activity_email_preferences(p_preferences);$$;
do $$declare f record;begin
  for f in select p.oid::regprocedure signature,n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in('public','rpc_private','beta_private') and p.proname in('email_category','queue_activity_digests','claim_service_email_jobs_before_activity','service_email_sendable_before_activity','claim_service_email_jobs','service_email_sendable','suppress_activity_email','get_activity_email_preferences','set_activity_email_preferences') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    if f.proname in('get_activity_email_preferences','set_activity_email_preferences') then execute format('grant execute on function %s to authenticated',f.signature);
    elsif f.proname in('claim_service_email_jobs','service_email_sendable','suppress_activity_email') then execute format('grant execute on function %s to service_role',f.signature); end if;
  end loop;
end $$;
notify pgrst,'reload schema';
