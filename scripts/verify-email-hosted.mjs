import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    'allow-live': { type: 'boolean' },
    recipient: { type: 'string' },
    'test-id': { type: 'string' },
  },
});
assert.ok(values['allow-live'], 'Explicit live verification is required');
assert.equal(
  (await readFile(new URL('../supabase/.temp/project-ref', import.meta.url), 'utf8')).trim(),
  'fdovowiihxowzatewxgv',
  'Link the approved live Brock project before running email diagnostics',
);
assert.match(values.recipient ?? '', /^[^\s'@]+@[^\s'@]+\.[^\s'@]+$/u);
assert.match(values['test-id'] ?? '', /^[a-z0-9-]{8,80}$/u);
const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;
const query = (source) => {
  const output = execFileSync(
    process.execPath,
    ['node_modules/supabase/dist/supabase.js', 'db', 'query', '--linked', source],
    { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  );
  return JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)).rows;
};
const origin = 'https://beta.brockfantasy.ca';
const secret = query(
  "select decrypted_secret as value from vault.decrypted_secrets where name='brock_service_email_worker_secret'",
)[0].value;
assert.ok(secret?.length >= 32);
const user =
  query(`select u.id from auth.users u where lower(u.email)=${quote(values.recipient.toLowerCase())} and u.email_confirmed_at is not null
  and not exists(select 1 from beta_private.service_email_preferences p where p.user_id=u.id and p.suppressed)
  and not exists(select 1 from beta_private.activity_email_preferences p where p.user_id=u.id and p.category='rosters' and p.frequency='off')`)[0];
assert.ok(user, 'Use an existing verified recipient with roster email enabled');
const dedupe = `${values['test-id']}:${user.id}`;
const payload = {
  category: 'rosters',
  items: [
    {
      title: 'January beta email delivery test',
      body: 'This is the development test you authorized for Brock Fantasy. The updated beta is available at https://beta.brockfantasy.ca. This test does not change your roster or email preferences.',
      data: {},
    },
  ],
};
query(
  `insert into beta_private.service_email_jobs(dedupe_key,kind,user_id,payload) values(${quote(dedupe)},'activity',${quote(user.id)}::uuid,${quote(JSON.stringify(payload))}::jsonb) on conflict(dedupe_key) do nothing`,
);
const job = query(
  `select id,status,provider_id from beta_private.service_email_jobs where dedupe_key=${quote(dedupe)}`,
)[0];
const send = async () => {
  const response = await fetch(`${origin}/api/service-email/worker?jobId=${job.id}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  });
  assert.equal(response.status, 200, `Hosted worker returned HTTP ${response.status}`);
  return response.json();
};
const first = await send();
assert.equal(first.failed, 0);
const retry = await send();
assert.equal(retry.claimed, 0, 'An immediate retry must not deliver another email');
const final = query(
  `select id,status,provider_id,attempts,failure_code from beta_private.service_email_jobs where id=${quote(job.id)}::uuid`,
)[0];
assert.ok(
  ['accepted', 'delivered'].includes(final.status),
  `Expected accepted delivery, received ${final.status}`,
);
const report = {
  checkedAt: new Date().toISOString(),
  origin,
  recipient: values.recipient,
  job: final,
  first,
  retry,
};
await mkdir('test-results/january-hosted', { recursive: true });
await writeFile(
  'test-results/january-hosted/email-report.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(JSON.stringify(report));
