import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

// - Guard every fixture mutation with a loopback provider and a local Docker database
const exec = promisify(execFile);
const config = JSON.parse(
  execFileSync(
    process.execPath,
    ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'json'],
    { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  ),
);
const provider = new URL(config.API_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(provider.hostname));
assert.equal(provider.protocol, 'http:');
const sql = async (source) => {
  const task = exec(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_brock-fantasy',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  );
  task.child.stdin.end(source);
  return (await task).stdout.trim();
};
const jid = (value) => {
  const h = createHash('md5').update(`january-fixture:${value}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
const token = (who) => {
  const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(
    JSON.stringify({
      sub: jid(who),
      session_id: jid(who),
      aud: 'authenticated',
      role: 'authenticated',
      aal: 'aal1',
      iss: `${provider.origin}/auth/v1`,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url');
  return `${head}.${claims}.${createHmac('sha256', config.JWT_SECRET).update(`${head}.${claims}`).digest('base64url')}`;
};
let handler;
const server = createServer((request, response) =>
  Promise.resolve(handler(request, response)).catch(() =>
    response.writeHead(500).end('Local adapter failed'),
  ),
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, {
  VERCEL: '',
  VERCEL_ENV: '',
  EXPO_PUBLIC_APP_ENV: 'local',
  EXPO_PUBLIC_APP_ORIGIN: origin,
  EXPO_PUBLIC_SUPABASE_URL: provider.origin,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.ANON_KEY,
  SUPABASE_SECRET_KEY: config.SERVICE_ROLE_KEY,
});
handler = (await import('../api/index.js')).default;
const request = async (who, name, args, read = false) => {
  const url = read
    ? `/api/data/supabase?path=${encodeURIComponent(`/rest/v1/rpc/${name}`)}`
    : `/api/command/${name}`;
  const response = await fetch(origin + url, {
    method: 'POST',
    headers: {
      cookie: `__Host-bf-access=${token(who)}; bf_access=${token(who)}; bf_csrf=fixture`,
      origin,
      'x-csrf-token': 'fixture',
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000),
  });
  return { status: response.status, data: await response.json() };
};
let seeded = false;
const oldSports = JSON.parse(await sql("select coalesce(jsonb_agg(id),'[]') from public.sports;"));
const oldRelease = await sql('select enabled from beta_private.january_release;');
const oldPool = JSON.parse(
  await sql(
    "select row_to_json(p) from public.player_pools p where id='b0000000-0000-4000-8000-000000000003';",
  ),
);
try {
  assert.equal(
    await sql(`select count(*) from auth.users where id='${jid('manager')}';`),
    '0',
    'Use an empty local fixture namespace',
  );
  const calendarFixture = await readFile('scripts/fixtures/january-calendar-rehearsal.sql', 'utf8');
  const calendarMigration = await readFile(
    'supabase/migrations/20261230014735_align_january_varsity_calendar.sql',
    'utf8',
  );
  const rehearsal = await sql(
    calendarFixture.replace('-- - Apply reviewed calendar migration here', () => calendarMigration),
  );
  assert.ok(!/^not ok/m.test(rehearsal), rehearsal);
  assert.match(rehearsal, /1\.\.8/);
  const source = await readFile('supabase/tests/330-january-and-messages.test.sql', 'utf8');
  const prefix = source.slice(0, source.indexOf("select pg_temp.jactor('manager');"));
  await sql(
    prefix.replace('select no_plan();', '') +
      "\nupdate auth.users set updated_at=now(),instance_id='00000000-0000-0000-0000-000000000000',aud='authenticated',role='authenticated',confirmation_token='',recovery_token='',email_change_token_new='',email_change_token_current='',email_change='',phone_change='',phone_change_token='',reauthentication_token='' where email like '%@january.test';update auth.sessions set created_at=now(),updated_at=now() where user_id in(select id from auth.users where email like '%@january.test');commit;",
  );
  seeded = true;
  assert.equal(
    await sql(`select count(*) from auth.users where id='${jid('manager')}';`),
    '1',
    'Seeded manager exists in the local database',
  );
  const auth = await fetch(`${provider.origin}/auth/v1/user`, {
    headers: { apikey: config.ANON_KEY, authorization: `Bearer ${token('manager')}` },
  });
  assert.equal(
    auth.status,
    200,
    `Local Auth verifies the session token before API commands: ${auth.ok ? '' : JSON.stringify(await auth.json())}`,
  );
  const created = await request('manager', 'join_january_competition', {
    p_team_name: 'First Manager',
    p_mode: 'brock_budget',
    p_idempotency_key: 'http-create-budget',
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const league = created.data.league_id;
  const snapshot = await request('manager', 'get_january_league', { p_league_id: league }, true);
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.data.periods.length, 6);
  const payload = {
    p_league_id: league,
    p_period_id: snapshot.data.periodId,
    p_entries: [{ athlete_id: jid('a'), slot_code: 'VB_HT' }],
    p_captain_id: null,
    p_expected_revision: 0,
    p_idempotency_key: 'http-save-roster',
  };
  const saved = await request('manager', 'save_january_roster', payload);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(
    (await request('manager', 'save_january_roster', payload)).data,
    saved.data,
    'Retry returns the original receipt',
  );
  const conflict = await request('manager', 'save_january_roster', {
    ...payload,
    p_idempotency_key: 'http-stale-save',
  });
  assert.equal(conflict.status, 409);
  const workspace = await request('manager', 'get_league_workspace', { p_league_id: league }, true);
  assert.equal(workspace.status, 200);
  const joined = await request('other', 'join_january_competition', {
    p_mode: 'brock_budget',
    p_team_name: 'Second Manager',
    p_idempotency_key: 'http-join',
  });
  assert.equal(joined.status, 200, JSON.stringify(joined.data));
  assert.equal(
    (
      await request('other', 'save_january_roster', {
        ...payload,
        p_idempotency_key: 'http-shared-player',
      })
    ).status,
    200,
  );
  assert.equal(
    await sql(
      `select count(*) from public.january_roster_slots e join public.january_rosters r on r.id=e.roster_id where r.league_id='${league}' and e.athlete_id='${jid('a')}';`,
    ),
    '2',
  );
  const duplicate = await request('other', 'save_january_roster', {
    ...payload,
    p_expected_revision: 1,
    p_entries: [...payload.p_entries, ...payload.p_entries],
    p_idempotency_key: 'http-duplicate',
  });
  assert.notEqual(duplicate.status, 200);
  assert.equal(
    (await request('outsider', 'get_january_league', { p_league_id: league }, true)).status,
    403,
  );
  const sent = await request('manager', 'post_direct_message', {
    p_league_id: league,
    p_recipient_id: jid('other'),
    p_body: 'Not available',
    p_idempotency_key: 'http-official-chat',
  });
  assert.equal(sent.status, 403, 'Official January competitions do not expose chat');
  const selectEntry = await request('manager', 'join_january_competition', {
    p_mode: 'brock_select',
    p_team_name: 'Select Manager',
    p_idempotency_key: 'http-select-entry',
  });
  assert.equal(selectEntry.status, 200, JSON.stringify(selectEntry.data));
  const selectLeague = selectEntry.data.league_id;
  const selectData = await request(
    'manager',
    'get_january_league',
    { p_league_id: selectLeague },
    true,
  );
  const definitions = [
    ['a', 'VB_HT'],
    ['b', 'VB_LS'],
    ['c', 'HK_F'],
    ['d', 'HK_DG'],
    ['e', 'BB_BC'],
    ['f', 'BB_FC'],
    ['g', 'FLEX_M1'],
    ['h', 'FLEX_M2'],
    ['i', 'FLEX_W1'],
    ['j', 'FLEX_W2'],
  ];
  await sql(`
    update public.january_catalog set season_projection=1000 where league_id='${selectLeague}' and athlete_id='${jid('j')}';
    insert into public.games(id,competition_id,home_team_id,away_team_id,starts_at,status,schedule_kind,schedule_confirmed)
    select md5('january-http-captain:'||c.id)::uuid,c.id,
      md5('january-fixture:'||c.id||'_home')::uuid,md5('january-fixture:'||c.id||'_away')::uuid,
      (select starts_at from public.january_periods where id='${selectData.data.periodId}')+interval '2 days 12 hours',
      'scheduled','regular',true from public.competitions c where c.name like 'January %';
  `);
  const selectSaved = await request('manager', 'save_january_roster', {
    p_league_id: selectLeague,
    p_period_id: selectData.data.periodId,
    p_entries: definitions.map(([name, slot]) => ({ athlete_id: jid(name), slot_code: slot })),
    p_captain_id: jid('g'),
    p_expected_revision: 0,
    p_idempotency_key: 'http-complete-select',
  });
  assert.equal(selectSaved.status, 200, JSON.stringify(selectSaved.data));
  const flexibleRoster = await request(
    'manager',
    'get_january_league',
    { p_league_id: selectLeague },
    true,
  );
  assert.equal(flexibleRoster.data.roster.entries.length, 10);
  assert.equal(
    flexibleRoster.data.roster.captainId,
    jid('g'),
    'A higher-projection FLEX athlete preserves an eligible captain in another position group',
  );
  const parallelActors = Array.from({ length: 50 }, (_, i) => `parallel-${i}`);
  await sql(
    `insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,instance_id,aud,role,confirmation_token,recovery_token,email_change_token_new,email_change_token_current,email_change,phone_change,phone_change_token,reauthentication_token,raw_user_meta_data) select md5('january-fixture:'||name)::uuid,name||'@january.test',now(),now(),now(),'00000000-0000-0000-0000-000000000000','authenticated','authenticated','','','','','','','','',jsonb_build_object('display_name',name,'varsity_role','none','varsity_programs','[]'::jsonb,'beta_age_eligible',true,'beta_eligibility_year',extract(year from timezone('America/Toronto',now()))::int,'beta_eligibility_policy_version','brock-beta-eligibility-2026-10-06.1') from unnest(array[${parallelActors.map((name) => `'${name}'`).join(',')}])name;insert into auth.sessions(id,user_id,aal,created_at,updated_at) select id,id,'aal1',now(),now() from auth.users where email like 'parallel-%@january.test';`,
  );
  const parallelJoins = await Promise.all(
    parallelActors.map((who) =>
      request(who, 'join_january_competition', {
        p_mode: 'brock_budget',
        p_team_name: who,
        p_idempotency_key: 'parallel-entry',
      }),
    ),
  );
  for (const joined of parallelJoins) assert.equal(joined.status, 200, JSON.stringify(joined.data));
  const parallelSaves = await Promise.all(
    parallelActors.map((who) =>
      request(who, 'save_january_roster', { ...payload, p_idempotency_key: 'parallel-save' }),
    ),
  );
  for (const saved of parallelSaves) assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const leaderboard = await request(
    'manager',
    'get_january_leaderboard',
    { p_league_id: league },
    true,
  );
  assert.equal(leaderboard.data.total, 52);
  assert.equal(leaderboard.data.items.length, 50);
  const off = await request('other', 'set_activity_email_preferences', {
    p_preferences: { messages: 'off' },
  });
  assert.equal(off.status, 200);
  assert.equal(off.data.messages, 'off');
  const denied = await fetch(`${origin}/api/command/save_january_roster`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.ok([401, 403].includes(denied.status));
  const currentWorkspace = await request(
    'manager',
    'get_league_workspace',
    { p_league_id: league },
    true,
  );
  const removed = await request('manager', 'delete_league', {
    p_league_id: league,
    p_confirmation_name: 'January HTTP fixture',
    p_expected_version: currentWorkspace.data.league.state_version,
    p_idempotency_key: 'http-delete-january',
  });
  assert.notEqual(removed.status, 200, 'A manager cannot delete the official competition');
  console.log(
    'January HTTP checks passed: real local Auth, API guards, shared selections, idempotency, conflict, complete Select save, 50 concurrent joins and saves, bounded leaderboard, member privacy, chat denial and email preferences',
  );
} catch (error) {
  console.error(error);
  throw error;
} finally {
  if (seeded) {
    await sql(
      `begin;delete from public.leagues where id in(select league_id from public.fantasy_teams where owner_id='${jid('manager')}');delete from auth.users where email like '%@january.test';delete from public.athlete_season_summaries where athlete_id in(select id from public.athletes where competition_id in(select id from public.competitions where name like 'January %'));delete from public.athlete_seasons where competition_id in(select id from public.competitions where name like 'January %');delete from public.athletes where competition_id in(select id from public.competitions where name like 'January %');delete from public.pool_competitions where competition_id in(select id from public.competitions where name like 'January %');delete from public.competitions where name like 'January %';update beta_private.january_release set enabled=${oldRelease === 't' ? 'true' : 'false'};update public.player_pools set is_active=${oldPool.is_active},rankings_approved_at=${oldPool.rankings_approved_at ? `'${oldPool.rankings_approved_at}'` : 'null'} where id='${oldPool.id}';commit;`,
    );
  }
  if (seeded)
    await sql(
      `delete from public.sports where code in('hockey','basketball','volleyball') and not(id=any(array[${oldSports.map((id) => `'${id}'`).join(',')}]::uuid[]));`,
    );
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
