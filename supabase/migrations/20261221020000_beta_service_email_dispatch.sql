set local lock_timeout='2s';
set local statement_timeout='30s';

-- - Allow the explicitly approved beta worker while preserving the private worker boundary
-- - Keep destinations fixed so vault configuration cannot redirect credentials off site
create or replace function beta_private.dispatch_service_email_tick() returns boolean
language plpgsql security definer set search_path='' as $$
declare worker_url text; worker_secret text; request_id bigint;
begin
  perform beta_private.require_worker();
  if not(select service_email_enabled from beta_private.release_controls) then return false; end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise exception 'Private email dispatcher is not configured' using errcode='55000';
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into worker_url using 'brock_service_email_worker_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into worker_secret using 'brock_service_email_worker_secret';
  if worker_url is null or worker_url not in('https://play.brockfantasy.ca/api/service-email/worker','https://beta.brockfantasy.ca/api/service-email/worker')
    or length(coalesce(worker_secret,''))<32 then
    raise exception 'Private email dispatcher is not configured' using errcode='55000';
  end if;
  execute 'select net.http_post(url:=$1,body:=$2,headers:=$3,timeout_milliseconds:=90000)' into request_id
    using worker_url,'{}'::jsonb,jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||worker_secret);
  return request_id is not null;
end $$;
