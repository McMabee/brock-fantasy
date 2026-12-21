/* global document, window */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomUUID, randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { newCommandKey } from '../apps/client/src/lib/command-key.ts';

const { values } = parseArgs({
  options: { 'allow-live': { type: 'boolean' }, 'keys-file': { type: 'string' } },
});
assert.ok(
  values['allow-live'] && values['keys-file'],
  'Explicit live verification and a private key file are required',
);
const origin = 'https://beta.brockfantasy.ca';
const backend = 'https://fdovowiihxowzatewxgv.supabase.co';
const keys = JSON.parse(await readFile(values['keys-file'], 'utf8'));
const key = keys.find((entry) => entry.name === 'service_role')?.api_key;
assert.ok(key, 'The existing live service credential is required');
const admin = async (path, method, body) => {
  const response = await fetch(`${backend}/auth/v1/admin/${path}`, {
    method,
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  assert.equal(response.status, 200, `Fixture Auth operation failed with HTTP ${response.status}`);
  return response.json();
};
const browser = await chromium.launch({ headless: true });
const users = [];
const leagues = [];
const contexts = [];
const report = {
  origin,
  checkedAt: new Date().toISOString(),
  checks: [],
  runtimeErrors: [],
  accessibility: [],
  cleanup: false,
};
const call = async (context, name, data = {}, read = false) => {
  const csrf = (await context.cookies(origin)).find((cookie) => cookie.name === 'bf_csrf')?.value;
  const path = read
    ? `/api/data/supabase?path=${encodeURIComponent(`/rest/v1/rpc/${name}`)}`
    : `/api/command/${name}`;
  const response = await context.request.post(origin + path, {
    headers: { origin, 'x-csrf-token': csrf ?? '' },
    data,
    timeout: 20000,
  });
  return { status: response.status(), data: await response.json() };
};
const ok = async (context, name, data, read = false) => {
  const result = await call(context, name, data, read);
  assert.equal(result.status, 200, `${name}: HTTP ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
};
try {
  for (let index = 0; index < 3; index++) {
    const email = `january-release-${randomUUID()}@example.test`;
    const password = randomBytes(24).toString('base64url');
    const created = await admin('users', 'POST', {
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: `January release fixture ${index}`,
        varsity_role: 'none',
        varsity_programs: [],
        beta_age_eligible: true,
        beta_eligibility_year: 2026,
        beta_eligibility_policy_version: 'brock-beta-eligibility-2026-10-06.1',
      },
    });
    const user = created.user ?? created;
    assert.equal(user.email, email);
    users.push(user);
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    contexts.push(context);
    const signedIn = await context.request.post(`${origin}/api/auth/sign-in`, {
      headers: { origin },
      data: { email, password, eligibilityAttested: true },
    });
    assert.equal(signedIn.status(), 200, `Real beta sign-in: HTTP ${signedIn.status()}`);
    await ok(context, 'set_activity_email_preferences', {
      p_preferences: Object.fromEntries(
        ['trades', 'waivers', 'matchups', 'drafts', 'games', 'athletes', 'messages', 'rosters'].map(
          (category) => [category, 'off'],
        ),
      ),
    });
  }
  report.checks.push(
    'Three disposable accounts signed in through hosted Auth with real sessions and activity email disabled',
  );
  const [manager, other, outsider] = contexts;
  const config = await ok(manager, 'get_january_context', {}, true);
  assert.equal(config.enabled, true);
  const create = async (mode) => {
    const name = `January release ${mode === 'brock_budget' ? 'Budget' : 'Select'} ${randomUUID().slice(0, 8)}`;
    const receipt = await ok(manager, 'create_january_league', {
      p_name: name,
      p_team_name: 'Release first team',
      p_pool_id: config.poolId,
      p_max_members: 4,
      p_mode: mode,
      p_idempotency_key: newCommandKey(),
    });
    leagues.push({ id: receipt.league_id, name });
    return receipt.league_id;
  };
  const budget = await create('brock_budget');
  const snapshot = await ok(manager, 'get_january_league', { p_league_id: budget }, true);
  assert.equal(snapshot.periods.length, 6);
  assert.ok(
    snapshot.catalog.length > 100 && snapshot.catalog.every((athlete) => athlete.price > 0),
  );
  report.catalog = {
    publishedAthletes: snapshot.catalog.length,
    missingPrices: snapshot.catalog.filter((athlete) => athlete.price == null).length,
    missingWeeklyProjection: snapshot.catalog.filter((athlete) => athlete.weeklyProjection == null)
      .length,
  };
  const player = snapshot.catalog.find(
    (athlete) =>
      athlete.eligible && athlete.sport === 'volleyball' && athlete.positions.includes('HT'),
  );
  assert.ok(player);
  const entries = [{ athlete_id: player.id, slot_code: 'VB_HT' }];
  const payload = {
    p_league_id: budget,
    p_period_id: snapshot.periodId,
    p_entries: entries,
    p_captain_id: null,
    p_expected_revision: 0,
    p_idempotency_key: newCommandKey(),
  };
  const saved = await ok(manager, 'save_january_roster', payload);
  assert.deepEqual(await ok(manager, 'save_january_roster', payload), saved);
  assert.equal(
    (await call(manager, 'save_january_roster', { ...payload, p_idempotency_key: newCommandKey() }))
      .status,
    409,
  );
  const workspace = await ok(manager, 'get_league_workspace', { p_league_id: budget }, true);
  await ok(other, 'join_league', {
    p_invite_code: workspace.league.invite_code,
    p_team_name: 'Release shared team',
    p_idempotency_key: newCommandKey(),
  });
  await ok(other, 'save_january_roster', { ...payload, p_idempotency_key: newCommandKey() });
  assert.equal(
    (await call(outsider, 'get_january_league', { p_league_id: budget }, true)).status,
    403,
  );
  report.checks.push(
    'Budget prices, six Toronto weeks, shared athlete ownership, idempotency, stale revision conflict and outsider denial passed',
  );
  await ok(manager, 'post_direct_message', {
    p_league_id: budget,
    p_recipient_id: users[1].id,
    p_body: 'Disposable January release verification message',
    p_idempotency_key: newCommandKey(),
  });
  const conversation = await ok(
    other,
    'get_direct_conversation',
    { p_league_id: budget, p_other_id: users[0].id },
    true,
  );
  assert.equal(conversation.messages[0].body, 'Disposable January release verification message');
  report.checks.push('Hosted private member messaging and category preferences passed');
  const select = await create('brock_select');
  const selectData = await ok(manager, 'get_january_league', { p_league_id: select }, true);
  assert.equal(selectData.periods.length, 4);
  const groups = [
    ['VB_HT', 'volleyball', ['HT']],
    ['VB_LS', 'volleyball', ['L', 'S']],
    ['HK_F', 'hockey', ['F']],
    ['HK_DG', 'hockey', ['D', 'G']],
    ['BB_BC', 'basketball', ['BC']],
    ['BB_FC', 'basketball', ['FC']],
  ];
  const catalog = selectData.catalog.filter(
    (athlete) => athlete.eligible && athlete.seasonProjection != null,
  );
  const selected = new Set();
  const selectedEntries = [];
  for (const [slot, sport, positions] of groups) {
    const athlete = catalog
      .filter(
        (row) =>
          !selected.has(row.id) &&
          row.sport === sport &&
          row.positions.some((position) => positions.includes(position)),
      )
      .sort((a, b) => b.seasonProjection - a.seasonProjection)[0];
    assert.ok(athlete, `Published athlete needed for ${slot}`);
    selected.add(athlete.id);
    selectedEntries.push({ athlete_id: athlete.id, slot_code: slot });
  }
  const minimumCore = Math.min(
    ...selectedEntries.map(
      (entry) => catalog.find((athlete) => athlete.id === entry.athlete_id).seasonProjection,
    ),
  );
  for (const [division, prefix] of [
    ['mens', 'M'],
    ['womens', 'W'],
  ]) {
    const flex = catalog
      .filter(
        (row) =>
          row.division === division && !selected.has(row.id) && row.seasonProjection <= minimumCore,
      )
      .sort((a, b) => a.seasonProjection - b.seasonProjection)
      .slice(0, 2);
    assert.equal(flex.length, 2);
    flex.forEach((athlete, index) => {
      selected.add(athlete.id);
      selectedEntries.push({ athlete_id: athlete.id, slot_code: `FLEX_${prefix}${index + 1}` });
    });
  }
  await ok(manager, 'save_january_roster', {
    p_league_id: select,
    p_period_id: selectData.periodId,
    p_entries: selectedEntries,
    p_captain_id: null,
    p_expected_revision: 0,
    p_idempotency_key: newCommandKey(),
  });
  const duplicate = selectedEntries.map((entry, index) =>
    index === 6 ? { ...entry, athlete_id: selectedEntries[0].athlete_id } : entry,
  );
  assert.notEqual(
    (
      await call(manager, 'save_january_roster', {
        p_league_id: select,
        p_period_id: selectData.periodId,
        p_entries: duplicate,
        p_captain_id: null,
        p_expected_revision: 1,
        p_idempotency_key: newCommandKey(),
      })
    ).status,
    200,
  );
  report.checks.push(
    'Complete ten-player Select save, four Toronto weeks, lowest-projection FLEX and duplicate-athlete rejection passed',
  );
  const page = await manager.newPage();
  page.on('pageerror', (error) => report.runtimeErrors.push(error.message));
  await page.goto(`${origin}/league/${select}`, { waitUntil: 'networkidle' });
  const necessary = page.getByRole('button', { name: 'Necessary only', exact: true });
  if (await necessary.count()) await necessary.click();
  await expect(page.getByRole('button', { name: 'Save weekly roster', exact: true })).toBeVisible();
  const desktopAccessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  report.accessibility.push({
    page: 'select-desktop',
    violations: desktopAccessibility.violations,
  });
  await mkdir('test-results/january-hosted', { recursive: true });
  await page.screenshot({ path: 'test-results/january-hosted/select-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/league/${budget}?tab=standings`, { waitUntil: 'networkidle' });
  await expect(page.getByText('Release shared team', { exact: true })).toBeVisible();
  const mobileAccessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  report.accessibility.push({ page: 'budget-mobile', violations: mobileAccessibility.violations });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: 'test-results/january-hosted/budget-mobile.png', fullPage: true });
  assert.deepEqual(report.runtimeErrors, []);
  assert.ok(report.accessibility.every((entry) => entry.violations.length === 0));
  report.checks.push(
    'Real signed-in desktop Select and mobile Budget screens rendered without runtime errors or page overflow',
  );
} finally {
  const failures = [];
  for (const league of leagues.reverse()) {
    try {
      const workspace = await ok(
        contexts[0],
        'get_league_workspace',
        { p_league_id: league.id },
        true,
      );
      await ok(contexts[0], 'delete_league', {
        p_league_id: league.id,
        p_confirmation_name: league.name,
        p_expected_version: workspace.league.state_version,
        p_idempotency_key: newCommandKey(),
      });
    } catch {
      failures.push(`league:${league.id}`);
    }
  }
  for (const user of users) {
    try {
      await admin(`users/${user.id}`, 'DELETE');
    } catch {
      failures.push(`user:${user.id}`);
    }
  }
  report.cleanup = failures.length === 0;
  report.cleanupFailures = failures;
  await browser.close();
  await mkdir('test-results/january-hosted', { recursive: true });
  await writeFile(
    'test-results/january-hosted/report.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  assert.deepEqual(failures, [], 'Every disposable fixture must be removed');
}
console.log(JSON.stringify(report));
