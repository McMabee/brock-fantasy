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
select pg_temp.jid(a.name),pg_temp.jid(a.program),pg_temp.jid(pg_temp.jid(a.program)::text||'_home'),a.name,a.position,'{"eligibility":{"kind":"number","value":2}}' from jan_athletes a;
insert into public.athlete_seasons(athlete_id,season_id,competition_id,team_id,positions,directory_visible,draft_eligible)
select pg_temp.jid(name),'b0000000-0000-4000-8000-000000000002',pg_temp.jid(program),pg_temp.jid(pg_temp.jid(program)::text||'_home'),array[position],true,true from jan_athletes;
insert into public.athlete_season_summaries(athlete_id,season_label,source,kind,fantasy_points,games_played)
select pg_temp.jid(name),'2026-27','january-fixture','supplied_projection',projection,10 from jan_athletes;
update public.player_pools set is_active=true,rankings_approved_at=now() where id='b0000000-0000-4000-8000-000000000003';
update beta_private.january_release set enabled=true;
select pg_temp.jactor('manager');set local role authenticated;
select set_config('test.january_budget',(public.create_january_league('January Budget','Manager Budget','b0000000-0000-4000-8000-000000000003',4,'brock_budget','create-budget-test')->>'league_id'),true);
select set_config('test.january_select',(public.create_january_league('January Select','Manager Select','b0000000-0000-4000-8000-000000000003',4,'brock_select','create-select-test')->>'league_id'),true);
select is((select count(*) from public.january_periods where league_id=current_setting('test.january_budget')::uuid),6::bigint,'Budget has six independent weeks');
select is((select count(*) from public.january_periods where league_id=current_setting('test.january_select')::uuid),4::bigint,'Select has four independent weeks');
select is((select max(ends_at) from public.january_periods where league_id=current_setting('test.january_select')::uuid),'2027-02-14T05:00:00Z'::timestamptz,'Both formats finish before February 14 games');
select is((select min(price) from public.january_catalog where league_id=current_setting('test.january_budget')::uuid),200,'Eligibility year determines integer coin price');
reset role;
create function pg_temp.select_entries() returns jsonb language sql security definer as $$select jsonb_agg(jsonb_build_object('athlete_id',pg_temp.jid(name),'slot_code',slot)) from jan_athletes;$$;
insert into public.games(id,competition_id,home_team_id,away_team_id,starts_at,status,schedule_kind,schedule_confirmed)
select pg_temp.jid('game_'||c.id),c.id,pg_temp.jid(c.id::text||'_home'),pg_temp.jid(c.id::text||'_away'),'2027-01-18T20:00:00Z','scheduled','regular',true
from public.competitions c where c.name like 'January %';
select pg_temp.jactor('manager');set local role authenticated;
select set_config('test.select_period',(select id::text from public.january_periods where league_id=current_setting('test.january_select')::uuid and number=1),true);
select lives_ok($$select public.save_january_roster(current_setting('test.january_select')::uuid,current_setting('test.select_period')::uuid,pg_temp.select_entries(),pg_temp.jid('g'),0,'select-first-save')$$,'Select accepts the complete six core and four FLEX roster');
select is((public.get_january_league(current_setting('test.january_select')::uuid)->'roster'->>'captainId'),pg_temp.jid('g')::text,'Captain compares weekly projection with the same position group');
select throws_ok($$select public.save_january_roster(current_setting('test.january_select')::uuid,current_setting('test.select_period')::uuid,
  pg_temp.select_entries()||jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','FLEX_M1')),null,1,'select-duplicate')$$,'22023',null,'Core and FLEX cannot reuse an athlete');
select set_config('test.budget_period',(select id::text from public.january_periods where league_id=current_setting('test.january_budget')::uuid and number=1),true);
select lives_ok($$select public.save_january_roster(current_setting('test.january_budget')::uuid,current_setting('test.budget_period')::uuid,
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'budget-first-save')$$,'Budget accepts a partial roster');
select throws_ok($$select public.save_january_roster(current_setting('test.january_budget')::uuid,current_setting('test.budget_period')::uuid,
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'budget-stale-save')$$,'PT409',null,'Concurrent stale revision is rejected');
select lives_ok($$select public.save_january_roster(current_setting('test.january_budget')::uuid,current_setting('test.budget_period')::uuid,
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'budget-first-save')$$,'Identical command retry is idempotent');
select is(jsonb_array_length(public.get_january_league(current_setting('test.january_budget')::uuid,(select id from public.january_periods where league_id=current_setting('test.january_budget')::uuid and number=2))->'carryover'->'entries'),1,'Next week editor receives the previous roster as an editable carryover');
select set_config('test.invite',(select invite_code::text from public.leagues where id=current_setting('test.january_budget')::uuid),true);
reset role;select pg_temp.jactor('other');set local role authenticated;
select lives_ok($$select public.join_league(current_setting('test.invite'),'Other Budget','join-budget-test')$$,'Existing invite flow joins independent competitions');
select lives_ok($$select public.save_january_roster(current_setting('test.january_budget')::uuid,current_setting('test.budget_period')::uuid,
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,0,'other-budget-save')$$,'Two managers may select the same athlete');
reset role;
select is((select count(*) from public.january_roster_slots e join public.january_rosters r on r.id=e.roster_id where e.athlete_id=pg_temp.jid('a') and r.league_id=current_setting('test.january_budget')::uuid),2::bigint,'Shared ownership creates separate team selections in one league');
select is((select count(*) from public.roster_entries where athlete_id=pg_temp.jid('a')),0::bigint,'Shared selections never alter classic ownership');
select throws_ok($$insert into public.drafts(league_id,status,rounds,pick_seconds)values(current_setting('test.january_budget')::uuid,'scheduled',10,120)$$,'22023',null,'Database prevents starting a draft in a January league');
update public.january_periods set starts_at=starts_at-interval '100 days',ends_at=ends_at-interval '100 days' where league_id=current_setting('test.january_budget')::uuid;
select is(beta_private.advance_january_weeks(1),1,'Rollover respects its processing limit');
select ok((select status<>'complete' from public.leagues where id=current_setting('test.january_budget')::uuid),'An exhausted batch does not prematurely complete the league');
select lives_ok($$select beta_private.advance_january_weeks(200)$$,'Rollover carries complete saved rosters through missed worker ticks');
select is((select count(*) from public.january_rosters where league_id=current_setting('test.january_budget')::uuid and locked_at is not null),12::bigint,'Both managers have six locked weekly snapshots');
select pg_temp.jactor('manager');set local role authenticated;
select throws_ok($$select public.save_january_roster(current_setting('test.january_budget')::uuid,current_setting('test.budget_period')::uuid,
  jsonb_build_array(jsonb_build_object('athlete_id',pg_temp.jid('a'),'slot_code','VB_HT')),null,1,'locked-roster-edit')$$,'PT409',null,'Locked weeks cannot be edited');
select set_config('test.dm',(public.post_direct_message(current_setting('test.january_budget')::uuid,pg_temp.jid('other'),'Private fixture message','dm-first-message')->>'id'),true);
select is((public.get_direct_conversation(current_setting('test.january_budget')::uuid,pg_temp.jid('other'))->'messages'->0->>'body'),'Private fixture message','Participant can read the conversation');
select throws_ok($$select public.post_direct_message(current_setting('test.january_budget')::uuid,pg_temp.jid('outsider'),'Not permitted','dm-outside-league')$$,'42501',null,'Only current league members can receive DMs');
select lives_ok($$select public.set_activity_email_preferences('{"messages":"weekly","trades":"off"}')$$,'Category frequency preferences save');
select is(public.get_activity_email_preferences()->>'messages','weekly','Weekly digest choice reads back');
reset role;select pg_temp.jactor('outsider');set local role authenticated;
select is((select count(*) from public.direct_messages),0::bigint,'Outsiders cannot read private message rows');
select is((select count(*) from public.january_rosters),0::bigint,'Outsiders cannot read league rosters');
select throws_ok($$select public.get_direct_conversation(current_setting('test.january_budget')::uuid,pg_temp.jid('manager'))$$,'42501',null,'RPC also denies nonmembers');
select throws_ok($$select public.get_january_league(current_setting('test.january_budget')::uuid)$$,'42501',null,'Roster RPC denies nonmembers');
reset role;
update public.athlete_season_summaries set fantasy_points=200 where athlete_id=pg_temp.jid('g');
update public.january_periods set starts_at=starts_at-interval '100 days',ends_at=ends_at-interval '100 days' where league_id=current_setting('test.january_select')::uuid;
update public.games set starts_at=starts_at-interval '100 days' where id in(select pg_temp.jid('game_'||id) from public.competitions where name like 'January %');
select lives_ok($$select beta_private.advance_january_weeks(200)$$,'Select locks and carries the roster with weekly captain validation');
select is((select captain_id from public.january_rosters where period_id=current_setting('test.select_period')::uuid),pg_temp.jid('h'),'Weekly projection changes automatically replace an ineligible captain');
update public.games set status='final' where id in(select pg_temp.jid('game_'||id) from public.competitions where name like 'January %');
insert into public.normalized_player_game_stats(game_id,athlete_id,source_identity,stats)
values(pg_temp.jid('game_'||pg_temp.jid('mens_hockey')),pg_temp.jid('h'),'january-hockey',
  '{"goals":1,"assists":0,"power_play_goals":0,"short_handed_goals":0,"penalty_minutes":0}');
select is((select base_points+bonus_points from public.january_scores where athlete_id=pg_temp.jid('h')),22::numeric,'Selected captain receives the bonus exactly once');
insert into public.normalized_player_game_stats(game_id,athlete_id,source_identity,stats)
values(pg_temp.jid('game_'||pg_temp.jid('mens_volleyball')),pg_temp.jid('a'),'january-volleyball',
  '{"kills":0,"aces":0,"solo_blocks":0,"assisted_blocks":0,"assists":0,"digs":0,"attack_errors":1,"service_errors":1,"reception_errors":1,"blocking_errors":1,"ball_handling_errors":1}');
select is((select count(*) from public.january_scores where athlete_id=pg_temp.jid('a')),3::bigint,'One verified athlete score fans out to every eligible locked roster');
select is((select min(base_points) from public.january_scores where athlete_id=pg_temp.jid('a')),-5::numeric,'January volleyball scoring does not require setting errors');
update public.normalized_player_game_stats set stats=jsonb_set(stats,'{kills}','1') where athlete_id=pg_temp.jid('a');
select is((select min(base_points) from public.january_scores where athlete_id=pg_temp.jid('a')),-3::numeric,'Stat corrections update every shared owner score');
create temp table audit_count as select count(*) n from beta_private.january_score_history;
update public.normalized_player_game_stats set stats=stats where athlete_id=pg_temp.jid('a');
select is((select count(*) from beta_private.january_score_history),(select n from audit_count),'Identical score replay creates no duplicate history or bonus');
update public.normalized_player_game_stats set stats=stats-'service_errors' where athlete_id=pg_temp.jid('a');
select is((select count(*) from public.january_scores where athlete_id=pg_temp.jid('a')),0::bigint,'Incomplete corrected data removes stale published points');
select ok(not has_function_privilege('anon','public.save_january_roster(uuid,uuid,jsonb,uuid,bigint,text)','execute'),'Anonymous roster mutation denied');
select ok(not has_function_privilege('authenticated','beta_private.advance_january_weeks(integer)','execute'),'Managers cannot advance the worker');
select ok(not has_function_privilege('authenticated','beta_private.queue_activity_digests()','execute'),'Managers cannot run email dispatch');
-- - Verify digest privacy, rechecks, and replay before the provider worker can send
select is((select count(*) from beta_private.activity_email_pending p join public.notifications n on n.id=p.notification_id where n.dedupe_key='dm:'||current_setting('test.dm')),1::bigint,'New message defaults to one daily digest item');
update beta_private.activity_email_pending set deliver_at=now()-interval '1 minute';
select beta_private.queue_activity_digests();
select ok(not exists(select 1 from beta_private.service_email_jobs where kind='activity' and payload::text like '%Private fixture message%'),'Email outbox never includes private message text');
create temp table jobs_count as select count(*) n from beta_private.service_email_jobs where kind='activity';
select beta_private.queue_activity_digests();
select is((select count(*) from beta_private.service_email_jobs where kind='activity'),(select n from jobs_count),'Digest replay does not duplicate jobs');
select pg_temp.jactor('other');set local role authenticated;
select public.set_activity_email_preferences('{"messages":"off"}');
reset role;
update beta_private.service_email_jobs set status='leased',lease_token=pg_temp.jid('lease'),lease_until=now()+interval '10 minutes' where kind='activity' and user_id=pg_temp.jid('other');
select ok(not beta_private.service_email_sendable((select id from beta_private.service_email_jobs where kind='activity' and user_id=pg_temp.jid('other') limit 1),pg_temp.jid('lease')),'Opt out after digest creation prevents delivery');
select throws_ok($$select public.get_direct_message_reports()$$,'42501',null,'Normal manager cannot review reported private messages');
-- - Isolate a six-manager classic bracket from January ownership and scoring
insert into public.leagues(id,commissioner_id,ruleset_id,pool_id,name,format,max_members,invite_code,status)
select pg_temp.jid('classic-playoff'),commissioner_id,ruleset_id,pool_id,'Classic bracket fixture','head_to_head',6,'JANPLAYOFF','active'
from public.leagues where id=current_setting('test.january_budget')::uuid;
insert into public.fantasy_teams(id,league_id,name,preseason_order)
select pg_temp.jid('classic-team-'||n),pg_temp.jid('classic-playoff'),'Team '||n,n from generate_series(1,6)n;
insert into public.matchups(league_id,period,starts_at,ends_at,home_team_id,away_team_id,home_points,away_points,status)
select pg_temp.jid('classic-playoff'),1,now()-interval '2 days',now()-interval '1 day',pg_temp.jid('classic-team-'||n),pg_temp.jid('classic-team-'||(n+1)),10,0,'final' from generate_series(1,5,2)n;
select lives_ok($$select beta_private.advance_playoff_brackets(100)$$,'Final regular results seed the bracket');
select is((select count(*) from public.matchups where league_id=pg_temp.jid('classic-playoff') and stage='semifinal'),2::bigint,'Top four teams receive two semifinal pairings');
select is((select count(*) from public.matchups where league_id=pg_temp.jid('classic-playoff') and stage='placement' and period=9),1::bigint,'Remaining teams receive a Week 9 consolation matchup');
update public.matchups set status='final',home_points=10,away_points=10 where league_id=pg_temp.jid('classic-playoff') and stage='semifinal';
select beta_private.advance_playoff_brackets(100);
select is((select count(*) from public.matchups where league_id=pg_temp.jid('classic-playoff') and stage in('championship','third')),2::bigint,'Semifinal results advance winners and losers to final and third place');
select ok(exists(select 1 from public.matchups m join beta_private.playoff_seeds h on h.league_id=m.league_id and h.fantasy_team_id=m.home_team_id join beta_private.playoff_seeds a on a.league_id=m.league_id and a.fantasy_team_id=m.away_team_id where m.league_id=pg_temp.jid('classic-playoff') and m.stage='championship' and h.seed=1 and a.seed=2),'Higher frozen seeds advance through tied semifinals');
select is(beta_private.advance_playoff_brackets(100),0,'Bracket replay preserves published pairings');
insert into beta_private.service_email_jobs(dedupe_key,kind,user_id,payload,created_at) values('january-expired-digest','activity',pg_temp.jid('manager'),'{}',now()-interval '91 days');
update beta_private.release_controls set retention_enabled=true;
select beta_private.process_retention(100);
select is((select count(*) from beta_private.service_email_jobs where dedupe_key='january-expired-digest'),0::bigint,'Activity digest jobs inherit the existing 90-day retention limit');
select pg_temp.jactor('manager');set local role authenticated;
select is((public.get_january_league(current_setting('test.january_select')::uuid)->'periods'->0->>'points')::numeric,22::numeric,'Season timeline returns the manager weekly result including the captain bonus');
reset role;
delete from public.normalized_player_game_stats where athlete_id=pg_temp.jid('h');
select is((select count(*) from public.january_scores where athlete_id=pg_temp.jid('h')),0::bigint,'Deleting a published source line removes every affected shared score');
select ok(exists(select 1 from beta_private.january_score_history where athlete_id=pg_temp.jid('h') and previous_points=22 and corrected_points is null),'Deleted source scores retain a correction history record');
select * from finish();
rollback;
