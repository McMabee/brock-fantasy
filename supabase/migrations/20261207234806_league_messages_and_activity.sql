set local lock_timeout='2s';
set local statement_timeout='30s';

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(), league_id uuid not null references public.leagues(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null, recipient_id uuid references public.profiles(id) on delete set null,
  body text not null check(char_length(btrim(body)) between 1 and 500), created_at timestamptz not null default now(),
  check(sender_id is distinct from recipient_id)
);
create index direct_messages_inbox on public.direct_messages(league_id,recipient_id,created_at desc,id);
create index direct_messages_sent on public.direct_messages(league_id,sender_id,created_at desc,id);
alter table public.direct_messages enable row level security;
revoke all on public.direct_messages from anon,authenticated;
grant select on public.direct_messages to authenticated;
create policy participant_read on public.direct_messages for select to authenticated using(
  (sender_id=(select auth.uid()) or recipient_id=(select auth.uid())) and public.is_league_member(league_id));
create table beta_private.direct_message_reads (
  league_id uuid not null references public.leagues(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,
  other_id uuid not null references public.profiles(id) on delete cascade,read_at timestamptz not null default now(),
  primary key(league_id,user_id,other_id)
);
create index direct_reads_other on beta_private.direct_message_reads(other_id);
create table beta_private.direct_message_reports (
  id uuid primary key default gen_random_uuid(),message_id uuid not null references public.direct_messages(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete set null,reason text not null,created_at timestamptz not null default now(),
  resolved_at timestamptz,unique(message_id,reporter_id)
);
create index direct_reports_reporter on beta_private.direct_message_reports(reporter_id);

create function rpc_private.post_direct_message(p_league_id uuid,p_recipient_id uuid,p_body text,p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; target uuid;
begin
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

create function rpc_private.get_direct_conversation(p_league_id uuid,p_other_id uuid default null,p_before_at timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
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

create function rpc_private.mark_direct_read(p_league_id uuid,p_other_id uuid,p_through_at timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) or p_through_at is null or p_through_at>clock_timestamp() then raise exception 'Invalid conversation read marker' using errcode='42501'; end if;
  insert into beta_private.direct_message_reads(league_id,user_id,other_id,read_at) values(p_league_id,auth.uid(),p_other_id,p_through_at)
  on conflict(league_id,user_id,other_id) do update set read_at=greatest(direct_message_reads.read_at,excluded.read_at);
  return '{}';
end $$;

create function rpc_private.report_direct_message(p_message_id uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.direct_messages%rowtype;
begin
  perform rpc_private.require_app_access();
  select * into target from public.direct_messages where id=p_message_id and auth.uid() in(sender_id,recipient_id);
  if target.id is null or not public.is_league_member(target.league_id) then raise exception 'Conversation participant required' using errcode='42501'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then raise exception 'Enter a report reason' using errcode='22023'; end if;
  insert into beta_private.direct_message_reports(message_id,reporter_id,reason) values(target.id,auth.uid(),btrim(p_reason)) on conflict do nothing;
  return '{}';
end $$;

-- - Return only member-visible gameplay activity rather than exposing the private audit trail
create function rpc_private.get_league_activity(p_league_id uuid,p_days integer default 7) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform rpc_private.require_app_access();
  if not public.is_league_member(p_league_id) then raise exception 'League membership required' using errcode='42501'; end if;
  if p_days is null or p_days not in(7,30,90,365) then raise exception 'Choose a valid timeline'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc,x.id),'[]') from(
    select r.id::text,t.name team,r.transaction_type::text kind,r.created_at,
      incoming.display_name incoming,outgoing.display_name outgoing
    from public.roster_transactions r join public.fantasy_teams t on t.id=r.fantasy_team_id
    left join public.athletes incoming on incoming.id=r.athlete_in_id left join public.athletes outgoing on outgoing.id=r.athlete_out_id
    where r.league_id=p_league_id and r.created_at>=clock_timestamp()-p_days*interval '1 day'
    union all
    select r.id::text,t.name,'weekly_roster',r.updated_at,null,null from public.january_rosters r join public.fantasy_teams t on t.id=r.fantasy_team_id
    where r.league_id=p_league_id and r.updated_at>=clock_timestamp()-p_days*interval '1 day'
    order by created_at desc limit 100)x);
end $$;

create function public.post_direct_message(p_league_id uuid,p_recipient_id uuid,p_body text,p_idempotency_key text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.post_direct_message(p_league_id,p_recipient_id,p_body,p_idempotency_key);$$;
create function public.get_direct_conversation(p_league_id uuid,p_other_id uuid default null,p_before_at timestamptz default null,p_before_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_direct_conversation(p_league_id,p_other_id,p_before_at,p_before_id);$$;
create function public.mark_direct_read(p_league_id uuid,p_other_id uuid,p_through_at timestamptz) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.mark_direct_read(p_league_id,p_other_id,p_through_at);$$;
create function public.report_direct_message(p_message_id uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select rpc_private.report_direct_message(p_message_id,p_reason);$$;
create function public.get_league_activity(p_league_id uuid,p_days integer default 7) returns jsonb language sql stable security invoker set search_path='' as $$select rpc_private.get_league_activity(p_league_id,p_days);$$;
do $$ declare f record;begin
  for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','rpc_private')
    and p.proname in('post_direct_message','get_direct_conversation','mark_direct_read','report_direct_message','get_league_activity') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    execute format('grant execute on function %s to authenticated',f.signature);
  end loop;
end $$;
notify pgrst,'reload schema';
