begin;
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
select is(public.join_january_competition('brock_budget','Manager Budget','public-budget')->>'league_id',current_setting('test.public_budget'),'Entry retry returns the same official competition');
select is(public.join_january_competition('brock_budget','Another name','public-budget-again')->>'league_id',current_setting('test.public_budget'),'A new request cannot create a second entry');
select throws_ok($$select public.create_january_league('Private January','Private Team','b0000000-0000-4000-8000-000000000003',4,'brock_budget','private-disabled')$$,'22023',null,'Private January creation is disabled at the database boundary');
select is((public.get_january_context()->'competitions'->0->>'registrationOpen')::boolean,true,'Public context advertises registration before lock');
reset role;
select is((select count(*) from public.leagues where official_january),2::bigint,'Exactly one official competition exists per format');
insert into public.player_pools(id,season_id,name,ruleset_id) select pg_temp.jid('replacement-pool'),season_id,'Replacement pool',ruleset_id from public.player_pools where id='b0000000-0000-4000-8000-000000000003';
select is(beta_private.ensure_january_competition(pg_temp.jid('replacement-pool'),'brock_budget'),current_setting('test.public_budget')::uuid,'A replacement pool cannot create a second official competition in the same season');

select ok((select bool_and(max_members is null and commissioner_id is null) from public.leagues where official_january),'Official competitions have no member cap or player commissioner');
select is((select count(*) from public.january_periods where league_id=current_setting('test.public_select')::uuid),6::bigint,'Select now has six periods');
select is((select min(starts_at) from public.january_periods where league_id=current_setting('test.public_budget')::uuid),'2027-01-08T05:00:00Z'::timestamptz,'Opening lock uses Toronto midnight on January 8');
select is((select ends_at-starts_at from public.january_periods where league_id=current_setting('test.public_budget')::uuid and number=1),interval '7 days','Opening week includes January 8 through January 14');
select results_eq(
  $$select number,starts_at,ends_at from public.january_periods where league_id=current_setting('test.public_select')::uuid order by number$$,
  $$values (1,'2027-01-08T05:00:00Z'::timestamptz,'2027-01-15T05:00:00Z'::timestamptz),
    (2,'2027-01-15T05:00:00Z'::timestamptz,'2027-01-23T05:00:00Z'::timestamptz),
    (3,'2027-01-23T05:00:00Z'::timestamptz,'2027-01-29T05:00:00Z'::timestamptz),
    (4,'2027-01-29T05:00:00Z'::timestamptz,'2027-02-06T05:00:00Z'::timestamptz),
    (5,'2027-02-06T05:00:00Z'::timestamptz,'2027-02-13T05:00:00Z'::timestamptz),
    (6,'2027-02-13T05:00:00Z'::timestamptz,'2027-02-21T05:00:00Z'::timestamptz)$$,
  'Official fantasy weeks match varsity weeks 5 through 10 with inclusive owner dates');
select is((select max(ends_at) from public.january_periods where league_id=current_setting('test.public_budget')::uuid),'2027-02-21T05:00:00Z'::timestamptz,'February 20 is included and February 21 excluded');
insert into public.games(id,competition_id,home_team_id,away_team_id,starts_at,status,schedule_kind,schedule_confirmed)
select pg_temp.jid('public_game_'||c.id),c.id,pg_temp.jid(c.id::text||'_home'),pg_temp.jid(c.id::text||'_away'),'2027-01-10T20:00:00Z','scheduled','regular',true from public.competitions c where c.name like 'January %';
select pg_temp.jactor('manager'); set local role authenticated;
select set_config('test.public_period',(public.get_january_league(current_setting('test.public_budget')::uuid)->>'periodId'),true);
select lives_ok($$select public.save_january_roster(current_setting('test.public_budget')::uuid,current_setting('test.public_period')::uuid,jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'public-save')$$,'Public entry saves a valid partial Budget roster');
select lives_ok($$select public.save_january_roster(current_setting('test.public_select')::uuid,(public.get_january_league(current_setting('test.public_select')::uuid)->>'periodId')::uuid,(select jsonb_agg(jsonb_build_object('athlete_id',pg_temp.jid(name),'slot_code',slot)) from jan_athletes),pg_temp.jid('g'),0,'public-save-select')$$,'Public Select saves all ten unique athletes');
select throws_ok($$select public.post_direct_message(current_setting('test.public_budget')::uuid,pg_temp.jid('manager'),'Unavailable','public-chat')$$,'42501',null,'Official competitions reject direct chat access');
select throws_ok($$select public.post_chat_message(current_setting('test.public_budget')::uuid,'Unavailable','public-group-chat')$$,'42501',null,'The legacy group chat command cannot bypass official competition chat removal');
select is(public.get_january_league(current_setting('test.public_budget')::uuid)->>'ruleVersion','brock-january-2027.2','Current scoring version is returned to the editor');
reset role;
-- - Exercise bounded reads and rollover beyond both the former cap and one worker batch
insert into auth.users(id,email,email_confirmed_at,created_at,raw_user_meta_data)
select pg_temp.jid('bulk-'||n),'bulk-'||n||'@public-january.test',now(),now(),jsonb_build_object('display_name','Bulk '||n,'varsity_role','none','varsity_programs','[]'::jsonb,'beta_age_eligible',true,'beta_eligibility_year',extract(year from timezone('America/Toronto',now()))::int,'beta_eligibility_policy_version','brock-beta-eligibility-2026-10-06.1') from generate_series(1,1999)n;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users where email like '%@public-january.test';
insert into public.league_members(league_id,user_id)
select l.id,u.id from public.leagues l cross join auth.users u where l.official_january and u.email like '%@public-january.test';
insert into public.fantasy_teams(id,league_id,owner_id,name)
select pg_temp.jid(l.id::text||u.id::text),l.id,u.id,'Entry '||split_part(u.email,'@',1) from public.leagues l cross join auth.users u where l.official_january and u.email like '%@public-january.test';
select pg_temp.jactor('manager'); set local role authenticated;
select is((public.get_january_leaderboard(current_setting('test.public_budget')::uuid)->>'total')::int,2000,'Budget supports two thousand entrants');
select is((public.get_january_leaderboard(current_setting('test.public_select')::uuid)->>'total')::int,2000,'Select supports two thousand entrants');
select is(jsonb_array_length(public.get_january_leaderboard(current_setting('test.public_budget')::uuid)->'items'),50,'Leaderboard returns fifty rows per page');
select is(jsonb_array_length(public.get_january_leaderboard(current_setting('test.public_budget')::uuid)->'topFive'),5,'Dashboard summary returns five entries');
select is((public.get_january_leaderboard(current_setting('test.public_budget')::uuid)->'mine'->>'rank')::int,1,'Equal scores share the same rank');
select isnt(public.get_january_leaderboard(current_setting('test.public_budget')::uuid,null,0)->'items'->0->>'id',public.get_january_leaderboard(current_setting('test.public_budget')::uuid,null,1)->'items'->0->>'id','Stable paging advances to different entries');
select is(jsonb_array_length(public.get_league_workspace(current_setting('test.public_budget')::uuid)->'teams'),1,'Public workspace downloads only the current manager team');
select is(jsonb_array_length(public.get_january_league(current_setting('test.public_budget')::uuid)->'standings'),0,'Roster polling does not download the full leaderboard');
reset role; select pg_temp.jactor('bulk-1'); set local role authenticated;
select is((select count(*) from public.january_rosters where league_id=current_setting('test.public_budget')::uuid),0::bigint,'Another entrant cannot inspect a manager unpublished roster through direct RLS reads');
reset role; select pg_temp.jactor('manager'); set local role authenticated;

select ok(jsonb_array_length(public.get_dashboard_scores())=2,'Dashboard summary includes both official entries');
reset role;
insert into public.january_rosters(league_id,period_id,fantasy_team_id)
select t.league_id,current_setting('test.public_period')::uuid,t.id from public.fantasy_teams t where t.league_id=current_setting('test.public_budget')::uuid on conflict do nothing;
insert into public.january_roster_slots(roster_id,athlete_id,slot_code)
select r.id,pg_temp.jid('a'),'VB_HT' from public.january_rosters r where r.period_id=current_setting('test.public_period')::uuid on conflict do nothing;
update public.january_periods set starts_at=starts_at-interval '100 days',ends_at=ends_at-interval '100 days' where league_id in(current_setting('test.public_budget')::uuid,current_setting('test.public_select')::uuid);
select pg_temp.jactor('outsider'); set local role authenticated;
select throws_ok($$select public.join_january_competition('brock_budget','Late Entry','public-late-entry')$$,'22023',null,'The registration trigger rejects entries after the first actual lock');
select throws_ok($$select public.get_january_leaderboard(current_setting('test.public_budget')::uuid)$$,'42501',null,'Nonmembers cannot read private competition data');
reset role;
update public.games set starts_at=starts_at-interval '100 days' where id in(select pg_temp.jid('public_game_'||id) from public.competitions where name like 'January %');
select is(beta_private.advance_january_weeks(200),200,'Large rollover respects the configured batch size');
select ok((select status<>'complete' from public.leagues where id=current_setting('test.public_budget')::uuid),'Partial rollover cannot complete a competition');
do $$begin for i in 1..65 loop perform beta_private.advance_january_weeks(200); end loop; end $$;
select is((select count(*) from public.january_rosters where league_id=current_setting('test.public_budget')::uuid and locked_at is not null),12000::bigint,'Two thousand Budget entries carry across all six weeks');
update public.games set status='final' where id=pg_temp.jid('public_game_'||pg_temp.jid('mens_volleyball'));
insert into public.normalized_player_game_stats(game_id,athlete_id,source_identity,stats)
values(pg_temp.jid('public_game_'||pg_temp.jid('mens_volleyball')),pg_temp.jid('g'),'public-captain','{"kills":1,"aces":0,"solo_blocks":0,"assisted_blocks":0,"assists":0,"digs":0,"attack_errors":0,"service_errors":0,"reception_errors":0,"blocking_errors":0,"ball_handling_errors":0}');
select is((select base_points+bonus_points from public.january_scores where athlete_id=pg_temp.jid('g')),2.30::numeric,'The new captain receives fifteen percent exactly once');
select is((select points from beta_private.january_team_totals where team_id=(select id from public.fantasy_teams where league_id=current_setting('test.public_select')::uuid and owner_id=pg_temp.jid('manager'))),2.30::numeric,'Incremental totals include the captain bonus');
update public.normalized_player_game_stats set stats=jsonb_set(stats,'{kills}','2') where athlete_id=pg_temp.jid('g');
select is((select points from beta_private.january_team_totals where league_id=current_setting('test.public_select')::uuid and points<>0),4.60::numeric,'Scoring corrections update the cached total by delta');
delete from public.normalized_player_game_stats where athlete_id=pg_temp.jid('g');
select is((select points from beta_private.january_team_totals where team_id=(select id from public.fantasy_teams where league_id=current_setting('test.public_select')::uuid and owner_id=pg_temp.jid('manager'))),0::numeric,'Source deletion removes cached points');
select ok(not has_function_privilege('anon','public.join_january_competition(text,text,text)','execute'),'Anonymous entry is denied');
select ok(not has_function_privilege('authenticated','beta_private.ensure_january_competition(uuid,text)','execute'),'Managers cannot initialize competitions directly');
select * from finish();
rollback;
