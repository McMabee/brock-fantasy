begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
create function pg_temp.jid(text) returns uuid language sql immutable as $$select md5('january-fixture:'||$1)::uuid;$$;
create function pg_temp.jactor(text) returns void language plpgsql as $$begin
  perform set_config('request.jwt.claim.sub',pg_temp.jid($1)::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.jid($1),'session_id',pg_temp.jid($1),'role','authenticated','aal','aal1')::text,true);
end $$;
insert into auth.users(id,email,email_confirmed_at,created_at,raw_user_meta_data)
select pg_temp.jid(name),name||'@january.test',now(),now(),jsonb_build_object('display_name',name,'varsity_role','none','varsity_programs','[]'::jsonb,
  'beta_age_eligible',true,'beta_eligibility_year',extract(year from timezone('America/Toronto',now()))::int,'beta_eligibility_policy_version','brock-beta-eligibility-2026-10-06.1')
from unnest(array['manager','other','third','outsider'])name;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users where email like '%@january.test';
insert into public.sports(code,name)values('hockey','Hockey'),('basketball','Basketball'),('volleyball','Volleyball')on conflict(code)do nothing;
insert into public.competitions(id,sport_id,division,name,season_label,ruleset_id,is_active)
select pg_temp.jid(division||'_'||sport.code::text),sport.id,division::public.division_code,'January '||division||' '||sport.code,'2026-27','b0000000-0000-4000-8000-000000000004',true
from public.sports sport cross join unnest(array['mens','womens'])division;
insert into public.teams(id,competition_id,name,short_name,is_brock)
select pg_temp.jid(c.id::text||'_home'),c.id,c.name||' Badgers','BRO',true from public.competitions c where c.name like 'January %';
insert into public.teams(id,competition_id,name,short_name)
select pg_temp.jid(c.id::text||'_away'),c.id,c.name||' Visitors','VIS' from public.competitions c where c.name like 'January %';
insert into public.pool_competitions(pool_id,competition_id) select 'b0000000-0000-4000-8000-000000000003',id from public.competitions where name like 'January %';
create temp table jan_athletes(name text,program text,position text,projection integer,slot text);
insert into jan_athletes values('a','mens_volleyball','HT',100,'VB_HT'),('b','mens_volleyball','S',100,'VB_LS'),('c','mens_hockey','F',100,'HK_F'),
  ('d','mens_hockey','G',100,'HK_DG'),('e','mens_basketball','BC',100,'BB_BC'),('f','mens_basketball','FC',100,'BB_FC'),
  ('g','mens_volleyball','HT',50,'FLEX_M1'),('h','mens_hockey','F',40,'FLEX_M2'),('i','womens_volleyball','S',30,'FLEX_W1'),('j','womens_basketball','FC',20,'FLEX_W2');
insert into public.athletes(id,competition_id,team_id,display_name,position,bio)
select pg_temp.jid(a.name),pg_temp.jid(a.program),pg_temp.jid(pg_temp.jid(a.program)::text||'_home'),a.name,a.position,'{"eligibility":"2nd"}' from jan_athletes a;
insert into public.athlete_seasons(athlete_id,season_id,competition_id,team_id,positions,directory_visible,draft_eligible)
select pg_temp.jid(name),'b0000000-0000-4000-8000-000000000002',pg_temp.jid(program),pg_temp.jid(pg_temp.jid(program)::text||'_home'),array[position],true,true from jan_athletes;
insert into public.athlete_season_summaries(athlete_id,season_label,source,kind,fantasy_points,games_played)
select pg_temp.jid(name),'2026-27','january-fixture','supplied_projection',projection,10 from jan_athletes;
update public.player_pools set is_active=true,rankings_approved_at=now() where id='b0000000-0000-4000-8000-000000000003';
update beta_private.january_release set enabled=true;
grant select on jan_athletes to authenticated;
select pg_temp.jactor('manager'); set local role authenticated;
select set_config('test.public_budget',public.join_january_competition('brock_budget','Manager Budget','public-budget')->>'league_id',true);
select set_config('test.public_select',public.join_january_competition('brock_select','Manager Select','public-select')->>'league_id',true);

reset role;
-- - Rehearse the additive correction against the previously published calendar
update public.january_periods p set
  starts_at=case when p.number=1 then '2027-01-08T05:00:00Z'::timestamptz else '2027-01-17T05:00:00Z'::timestamptz+(p.number-2)*interval '7 days' end,
  ends_at='2027-01-17T05:00:00Z'::timestamptz+(p.number-1)*interval '7 days'
from public.leagues l where l.id=p.league_id and l.official_january;
insert into public.leagues(id,pool_id,commissioner_id,ruleset_id,name,format,max_members,invite_code,league_mode)
values(pg_temp.jid('calendar-legacy'),'b0000000-0000-4000-8000-000000000003',pg_temp.jid('manager'),
  'b0000000-0000-4000-8000-000000000004','Preserved legacy Select','points_leaderboard',4,'CALLEGACY','brock_select');
insert into public.january_periods(league_id,number,starts_at,ends_at)
select pg_temp.jid('calendar-legacy'),n,'2027-01-17T05:00:00Z'::timestamptz+(n-1)*interval '7 days',
  '2027-01-17T05:00:00Z'::timestamptz+n*interval '7 days' from generate_series(1,4)n;
insert into public.games(id,competition_id,home_team_id,away_team_id,starts_at,status,schedule_kind,schedule_confirmed)
select pg_temp.jid('calendar-game'),c.id,pg_temp.jid(c.id::text||'_home'),pg_temp.jid(c.id::text||'_away'),
  '2027-01-15T20:00:00Z','scheduled','regular',true from public.competitions c where c.id=pg_temp.jid('mens_volleyball');
select pg_temp.jactor('manager'); set local role authenticated;
select public.save_january_roster(current_setting('test.public_budget')::uuid,
  (select id from public.january_periods where league_id=current_setting('test.public_budget')::uuid and number=1),
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'calendar-save');
reset role;
create temp table calendar_periods_before as select * from public.january_periods;
create temp table calendar_rosters_before as select * from public.january_rosters;
create temp table calendar_slots_before as select * from public.january_roster_slots;
select is((select weekly_projection from calendar_slots_before),10::numeric,'Old first week includes the January 15 fixture');

-- - Apply reviewed calendar migration here

select is((select count(*) from calendar_periods_before old left join public.january_periods p using(id) where p.id is null),0::bigint,'All existing period IDs survive the migration');
select is((select count(*) from public.january_periods p join public.leagues l on l.id=p.league_id
  join beta_private.january_calendar() c on c.number=p.number
  where l.official_january and (p.starts_at<>c.starts_at or p.ends_at<>c.ends_at)),0::bigint,'Both existing official calendars receive every corrected boundary');
select results_eq($$select id,starts_at,ends_at from public.january_periods where league_id=pg_temp.jid('calendar-legacy') order by number$$,
  $$select id,starts_at,ends_at from calendar_periods_before where league_id=pg_temp.jid('calendar-legacy') order by number$$,'Overlapping legacy weeks are unchanged');
select results_eq($$select roster_id,athlete_id,slot_code from public.january_roster_slots order by roster_id,athlete_id$$,
  $$select roster_id,athlete_id,slot_code from calendar_slots_before order by roster_id,athlete_id$$,'Saved athlete selections and slot identities are unchanged');
select is((select weekly_projection from public.january_roster_slots),0::numeric,'Saved weekly projections use the corrected fixture boundary');
select is((select r.revision-old.revision from public.january_rosters r join calendar_rosters_before old using(id)),1::bigint,'Stale editors must reload after a calendar correction');
select pg_temp.jactor('manager'); set local role authenticated;
select ok((public.get_january_league(current_setting('test.public_budget')::uuid)->'roster'->>'updatedAt') is not null,'The editor receives a persisted save timestamp');
reset role;
select * from finish();
rollback;
