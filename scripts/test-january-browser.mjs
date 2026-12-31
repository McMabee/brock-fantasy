/* global document, innerWidth, getComputedStyle */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, firefox, webkit, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import handler from '../api/index.js';

// - Keep browser fixtures synthetic and intercept every data request before it reaches a backend
const root = path.resolve('apps/client/dist/client');
const engine = process.env.BROCK_BROWSER ?? 'chromium';
const browserType = { chromium, firefox, webkit }[engine];
assert.ok(browserType, 'Choose chromium, firefox or webkit');
const output = `test-results/january-browser${engine === 'chromium' ? '' : `/${engine}`}`;
await mkdir(output, { recursive: true });
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://local');
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    const mime = {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.ttf': 'font/ttf',
      '.woff2': 'font/woff2',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
    }[path.extname(file)];
    if (file.startsWith(root + path.sep) && mime) {
      response.setHeader('content-type', mime);
      response.end(await readFile(file));
    } else await handler(request, response);
  } catch {
    response.writeHead(500);
    response.end('Fixture unavailable');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await browserType.launch();
const id = (n) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const now = Date.now(),
  stamp = new Date(now).toISOString();
const pool = 'b0000000-0000-4000-8000-000000000003';
const players = [
  ['Alex Hitter', 'volleyball', 'HT', 'mens', 'VB_HT'],
  ['Blair Hitter', 'volleyball', 'HT', 'womens', 'VB_HT'],
  ['Casey Setter', 'volleyball', 'S', 'womens', 'VB_LS'],
  ['Devon Forward', 'hockey', 'F', 'mens', 'HK_F'],
  ['Emery Forward', 'hockey', 'F', 'womens', 'HK_F'],
  ['Finley Defender', 'hockey', 'D', 'mens', 'HK_DG'],
  ['Gray Backcourt', 'basketball', 'BC', 'womens', 'BB_BC'],
  ['Harper Frontcourt', 'basketball', 'FC', 'mens', 'BB_FC'],
  ['Indigo Forward', 'hockey', 'F', 'mens', 'FLEX_M1'],
  ['Jules Forward', 'hockey', 'F', 'womens', 'FLEX_W1'],
  ['Kai Defender', 'hockey', 'D', 'mens', 'FLEX_M2'],
  ['Lane Setter', 'volleyball', 'S', 'womens', 'FLEX_W2'],
].map(([name, sport, position, division, slot], i) => ({
  id: id(20 + i),
  name,
  sport,
  positions: [position],
  division,
  slot,
  program: `${division}_${sport}`,
  eligible: true,
  price: 200,
  seasonProjection: i < 8 ? 100 : 30,
  weeklyProjection: i < 8 ? 20 : 6,
  points: 12,
}));
const athletes = players.map((p) => ({
  id: p.id,
  display_name: p.name,
  position: p.positions[0],
  status: 'active',
  bio: { program: p.program },
  competition: { name: p.program },
  team: { name: 'Brock Badgers' },
}));
const teams = [0, 1, 2, 3].map((i) => ({
  id: id(10 + i),
  league_id: id(2),
  owner_id: id(i + 1),
  name: ['North Court', 'South Court', 'Redline', 'The Badgers'][i],
  draft_position: i + 1,
  owner: { display_name: `Manager ${i + 1}`, is_varsity: false },
}));
const periods = Array.from({ length: 6 }, (_, i) => ({
  id: id(100 + i),
  number: i + 1,
  startsAt: new Date(now + (i + 1) * 604800000).toISOString(),
  endsAt: new Date(now + (i + 2) * 604800000).toISOString(),
}));
const lineup = players.slice(0, 10).map((p, i) => ({
  athlete_id: p.id,
  display_name: p.name,
  positions: p.positions,
  slot_code: ['VB_HT', 'BN', 'VB_LS', 'HK_F', 'BN', 'HK_DG', 'BB_BC', 'BB_FC', 'FLEX', 'BN'][i],
  status: [1, 4, 9].includes(i) ? 'bench' : 'starter',
  locked: false,
  locks_at: null,
}));
const slots = [...new Set(lineup.map((e) => e.slot_code))].map((slot) => ({
  slot_code: slot,
  label: slot,
  slot_count: slot === 'BN' ? 3 : 1,
  allowed_positions:
    slot === 'BN' || slot === 'FLEX'
      ? ['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S']
      : lineup.filter((e) => e.slot_code === slot).flatMap((e) => e.positions),
  is_starter: slot !== 'BN',
}));
const report = {
  hosted: false,
  browser: engine,
  checks: [],
  accessibility: [],
  errors: [],
  screenshots: [],
};
let pageForFailure;
try {
  for (const theme of ['light', 'dark'])
    for (const width of [320, 390, 768, 1440]) {
      if (process.env.BROCK_BROWSER_CASE && process.env.BROCK_BROWSER_CASE !== `${theme}-${width}`)
        continue;
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        colorScheme: theme,
        reducedMotion: 'reduce',
      });
      await context.addCookies([
        { name: 'bf_theme', value: theme, url: origin },
        { name: 'bf_consent', value: 'v1.preferences', url: origin },
        { name: 'bf_csrf', value: 'fixture', url: origin },
      ]);
      let mode = 'brock_budget',
        saved = null,
        commands = [],
        requests = [],
        messages = [],
        notificationRows = [],
        publicJoined = false,
        forecastAvailable = false,
        saveConflict = false,
        calendarState = 'ready';
      let savedReadGate = null;
      const preferences = Object.fromEntries(
        ['trades', 'waivers', 'matchups', 'drafts', 'games', 'athletes', 'messages', 'rosters'].map(
          (c) => [c, 'daily'],
        ),
      );
      await context.route('**/api/**', async (route) => {
        const url = new URL(route.request().url());
        const reply = (data) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(data),
          });
        if (url.pathname === '/api/auth/session')
          return reply({
            user: { id: id(1), email: 'manager@example.test', emailConfirmedAt: stamp },
            expiresAt: now + 3600000,
          });
        if (url.pathname === '/api/admin/status')
          return reply({ authenticated: true, hasAdminRole: false, isAdmin: false, aal: 'aal1' });
        if (url.pathname === '/api/auth/csrf') return reply({});
        if (url.pathname.includes('/forecast'))
          return reply({
            available: forecastAvailable,
            reason: forecastAvailable ? null : 'At least five verified games are needed',
            matchups: forecastAvailable
              ? { [id(80)]: { home: 0.5, homeProjection: 150, awayProjection: 145 } }
              : {},
            playoff: forecastAvailable
              ? Object.fromEntries(teams.map((team) => [team.id, 0.75]))
              : {},
          });
        if (url.pathname.startsWith('/api/command/')) {
          const name = url.pathname.split('/').at(-1),
            args = route.request().postDataJSON();
          commands.push({ name, args });
          if (name === 'join_january_competition') {
            publicJoined = true;
            return reply({ league_id: id(2) });
          }
          if (name === 'save_january_roster' && saveConflict)
            return route.fulfill({
              status: 409,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'Your roster changed; reload before saving' }),
            });
          if (name === 'save_january_roster') {
            saved = {
              id: id(50),
              revision: 1,
              captainId: args.p_captain_id,
              requestedCaptainId: args.p_captain_id,
              lockedAt: null,
              updatedAt: stamp,
              entries: args.p_entries.map((e) => ({ athleteId: e.athlete_id, slot: e.slot_code })),
            };
            return reply({ rosterId: saved.id, revision: saved.revision });
          }
          if (name === 'post_direct_message')
            messages.push({
              id: id(70 + messages.length),
              sender_id: id(1),
              body: args.p_body,
              created_at: stamp,
            });
          if (name === 'set_activity_email_preferences')
            Object.assign(preferences, args.p_preferences);
          return reply({ id: id(70), revision: 1 });
        }
        if (url.pathname === '/api/data/supabase') {
          const data = new URL(url.searchParams.get('path'), 'http://fixture'),
            resource = data.pathname.split('/').at(-1);
          requests.push(resource);
          const args = route.request().method() === 'POST' ? route.request().postDataJSON() : {};
          const league = {
            id: id(2),
            league_mode: mode,
            pool_id: pool,
            commissioner_id: id(1),
            ruleset_id: id(9),
            name:
              mode === 'classic'
                ? 'Brock Classic'
                : mode === 'brock_select'
                  ? 'Brock Select'
                  : 'Brock Budget',
            format: mode === 'classic' ? 'head_to_head' : 'points_leaderboard',
            status: 'active',
            max_members: 4,
            invite_code: 'BADGERS',
            state_version: 1,
            roster_format: 'standard',
            draft_setup_state: 'configured',
          };
          if (resource === 'get_league_workspace')
            return reply({
              league,
              teams,
              draft: mode === 'classic' ? { id: id(60), status: 'complete' } : null,
            });
          if (resource === 'get_january_league') {
            if (savedReadGate) await savedReadGate;
            return reply({
              periodId: calendarState === 'missing' ? id(700) : (args.p_period_id ?? periods[0].id),
              myTeamId: id(10),
              periods: calendarState === 'empty' ? [] : periods,
              catalog: [
                ...players,
                { ...players[0], id: id(999), name: 'Unavailable teammate', eligible: false },
              ],
              ruleVersion: 'brock-january-2027.2',
              roster:
                calendarState === 'empty'
                  ? {
                      id: id(50),
                      revision: 1,
                      captainId: null,
                      requestedCaptainId: null,
                      lockedAt: null,
                      entries: [{ athleteId: players[0].id, slot: 'VB_HT' }],
                    }
                  : saved,
              carryover: null,
              standings: teams.map((t, i) => ({ ...t, points: 120 - i * 10, week_points: 20 - i })),
            });
          }
          if (resource === 'get_january_leaderboard') {
            const items = teams.map((t, i) => ({
              id: t.id,
              name: t.name,
              points: 120 - i * 10,
              week_points: 20 - i,
              rank: i + 1,
            }));
            return reply({
              periodId: periods[0].id,
              page: args.p_page ?? 0,
              total: 2000,
              hasMore: !args.p_page,
              items,
              topFive: items,
              mine: items[0],
            });
          }
          if (resource === 'get_direct_conversation')
            return reply({ members: [{ id: id(2), name: 'Manager Two', unread: 1 }], messages });
          if (resource === 'chat_messages')
            return reply([
              {
                id: id(73),
                author_id: id(2),
                body: 'See you in the stands',
                created_at: stamp,
                author: { display_name: 'Manager Two' },
              },
              {
                id: id(72),
                author_id: id(1),
                body: 'Welcome to the league',
                created_at: stamp,
                author: { display_name: 'Manager One' },
              },
            ]);
          if (resource === 'get_notification_snapshot')
            return reply({ notifications: notificationRows, unreadCount: notificationRows.length });
          if (resource === 'get_my_participation')
            return reply({ role: 'none', programs: [], revision: 1, displayName: 'Manager One' });
          if (resource === 'get_activity_email_preferences') return reply(preferences);
          if (resource === 'leagues') return reply([league]);
          if (resource === 'get_league_creation_context')
            return reply({
              poolId: pool,
              seasonLabel: '2026-27',
              windows: Object.fromEntries(
                [4, 6, 8, 10].map((n) => [n, { eligible: true, available: true, canCreate: true }]),
              ),
            });
          if (resource === 'get_january_context')
            return reply({
              enabled: true,
              poolId: pool,
              competitions: ['brock_budget', 'brock_select'].map((mode) => ({
                mode,
                leagueId: id(2),
                teamId: publicJoined ? id(10) : null,
                registrationOpen: true,
              })),
            });
          if (resource === 'scoring_rulesets')
            return reply({
              transaction_config: {
                freeAgentsEnabled: true,
                tradesEnabled: true,
                waiversEnabled: true,
              },
              draft_config: { pickSeconds: 120 },
            });
          if (resource === 'roster_slot_rules') return reply(slots);
          if (resource === 'roster_entries')
            return reply(
              athletes.slice(0, 4).map((athlete, i) => ({
                fantasy_team_id: teams[i < 2 ? 0 : 1].id,
                athlete_id: athlete.id,
                athlete,
              })),
            );
          if (resource === 'matchups')
            return reply([
              {
                id: id(80),
                league_id: id(2),
                period: 1,
                home_team_id: teams[0].id,
                away_team_id: teams[1].id,
                home_points: 128,
                away_points: 112,
                status: 'active',
                stage: 'regular',
                starts_at: new Date(now - 1000).toISOString(),
                ends_at: periods[0].endsAt,
              },
            ]);
          if (resource === 'get_matchup_detail')
            return reply({
              teams: teams.slice(0, 2).map((t, team) => ({
                ...t,
                roster: lineup.map((e, index) => ({
                  athlete_id: team ? id(300 + index) : e.athlete_id,
                  name: team ? `Visitor ${e.display_name}` : e.display_name,
                  slot: e.slot_code,
                  status: e.status,
                })),
                contributors: [],
              })),
            });
          if (resource === 'get_matchup_player_metrics')
            return reply(
              Object.fromEntries(
                [...lineup.map((e) => e.athlete_id), ...lineup.map((_, i) => id(300 + i))].map(
                  (key) => [
                    key,
                    {
                      gameProjection: 12,
                      weekProjection: 24,
                      nextOpponent: 'Guelph',
                      nextAt: periods[0].startsAt,
                    },
                  ],
                ),
              ),
            );
          if (resource === 'athlete_seasons' || resource === 'pool_rankings')
            return reply(athletes.map((athlete) => ({ athlete })));
          if (resource === 'athletes')
            return reply(
              athletes.map((p) => ({
                ...p,
                availability_status: 'active',
                availability_revision: 0,
              })),
            );
          if (resource === 'get_player_insights')
            return reply(
              players.map((p) => ({
                id: p.id,
                displayName: p.name,
                position: p.positions[0],
                positions: p.positions,
                bio: {},
                programCode: p.program,
                seasonPoints: 12,
                seasonProjection: p.seasonProjection,
                adp: 4,
                nextGame: null,
              })),
            );
          if (resource === 'get_beta_lineup')
            return reply({
              state_version: 1,
              period: { number: 1, ends_at: periods[0].endsAt },
              entries: lineup,
            });
          if (resource === 'get_roster_week')
            return reply({
              period: { number: 1 },
              periods: [{ number: 1 }, { number: 2 }],
              rows: lineup.map((e) => ({
                id: e.athlete_id,
                name: e.display_name,
                slot: e.slot_code,
                points: 12,
                weekProjection: 24,
                gameProjection: 12,
                nextOpponent: 'Guelph',
              })),
            });
          if (resource === 'get_published_preseason_ranking_seasons')
            return reply({ seasons: ['2026-27'] });
          if (resource === 'get_published_preseason_rankings' || resource === 'get_week_rankings')
            return reply({ season: '2026-27', publication: { version: 1 }, rows: [] });
          if (resource === 'get_league_standings')
            return reply(
              teams.map((t, i) => ({
                fantasy_team_id: t.id,
                rank: i + 1,
                wins: 2,
                losses: 1,
                ties: 0,
                points_for: 100,
                points_against: 80,
              })),
            );
          if (
            resource === 'get_pool_adp' ||
            resource === 'get_player_period_metrics' ||
            resource === 'get_dashboard_scores'
          )
            return reply(
              resource === 'get_dashboard_scores'
                ? [
                    {
                      leagueId: id(2),
                      matchupId: mode === 'classic' ? id(80) : null,
                      period: 1,
                      home: 'North Court',
                      away: 'South Court',
                      homePoints: 128,
                      awayPoints: 112,
                      status: 'active',
                      record: mode === 'classic' ? { rank: 2, wins: 3, losses: 1, ties: 0 } : null,
                      january:
                        mode !== 'classic'
                          ? {
                              total: 2000,
                              mine: {
                                id: id(10),
                                name: 'North Court',
                                points: 550.5,
                                week_points: 80,
                                rank: 16,
                              },
                              topFive: teams.map((team, i) => ({
                                id: team.id,
                                name: team.name,
                                points: 600 - i,
                                week_points: 20,
                                rank: i + 1,
                              })),
                            }
                          : null,
                    },
                  ]
                : {},
            );
          return reply([]);
        }
        return reply({});
      });
      const page = await context.newPage();
      pageForFailure = page;
      let phase = 'initial';
      const go = async (url) => {
        await page.waitForLoadState('networkidle');
        phase = 'navigation';
        await page.goto(url);
        phase = 'loaded';
      };
      page.on('pageerror', (e) =>
        report.errors.push({ message: e.message, stack: e.stack, phase, url: page.url() }),
      );
      await go(`${origin}/league/${id(2)}`);
      await expect(page.getByText('Brock Budget · Week 1', { exact: true })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Chat', exact: true })).toHaveCount(0);
      await expect(page.getByRole('tab', { name: 'Scores', exact: true })).toHaveCount(0);
      await expect(page.getByRole('tab', { name: 'Leaderboard', exact: true })).toBeVisible();
      assert.equal(
        requests.filter((r) => r === 'get_league_workspace').length,
        1,
        'one metadata request per workspace load',
      );
      if (width === 390) {
        const savesBeforeCalendarFailure = commands.filter(
          (command) => command.name === 'save_january_roster',
        ).length;
        calendarState = 'empty';
        await go(`${origin}/league/${id(2)}`);
        await expect(
          page.getByText('No competition weeks available', { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: 'Save weekly roster', exact: true }),
        ).toHaveCount(0);
        await expect(page.getByRole('combobox', { name: 'Roster week', exact: true })).toHaveCount(
          0,
        );
        await expect(page.getByRole('region', { name: 'Roster actions', exact: true })).toHaveCount(
          0,
        );
        const emptyCalendarShot = `${output}/${theme}-${width}-empty-calendar.png`;
        await page.screenshot({ path: emptyCalendarShot, fullPage: true });
        report.screenshots.push(emptyCalendarShot);
        calendarState = 'ready';
        await page.getByRole('button', { name: 'Reload calendar', exact: true }).click();
        await expect(page.getByText('Brock Budget · Week 1', { exact: true })).toBeVisible();
        calendarState = 'missing';
        await page
          .getByRole('combobox', { name: 'Roster week', exact: true })
          .selectOption(periods[1].id);
        await expect(page.getByRole('alert')).toContainText('The selected week is unavailable');
        const missingWeekShot = `${output}/${theme}-${width}-missing-week.png`;
        await page.screenshot({ path: missingWeekShot, fullPage: true });
        report.screenshots.push(missingWeekShot);
        await expect(
          page.getByRole('button', { name: 'Save weekly roster', exact: true }),
        ).toHaveCount(0);
        assert.equal(
          commands.filter((command) => command.name === 'save_january_roster').length,
          savesBeforeCalendarFailure,
          'Unavailable calendar states never submit a roster',
        );
        calendarState = 'ready';
        await page.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(page.getByText('Brock Budget · Week 1', { exact: true })).toBeVisible();
      }
      const weekControl = page.getByRole('combobox', { name: 'Roster week', exact: true });
      assert.ok(
        (await weekControl.boundingBox()).width >= 96,
        'The selected week remains readable on narrow phones',
      );
      const rosterRules = page.locator('summary').filter({ hasText: /^Roster rules$/ });
      await rosterRules.focus();
      await rosterRules.press('Enter');
      await expect(
        page.getByRole('link', { name: 'January league rules', exact: true }),
      ).toBeVisible();
      await rosterRules.press('Enter');
      await expect(
        page.getByRole('link', { name: 'January league rules', exact: true }),
      ).toHaveCount(0);
      const selectors = page
        .locator('select')
        .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) });
      await selectors.first().selectOption(players[0].id);
      await expect(selectors.nth(1).locator(`option[value="${players[0].id}"]`)).toHaveCount(0);
      await page.getByRole('button', { name: 'Save weekly roster', exact: true }).click();
      await expect(
        page.getByText('Roster saved for the selected week.', { exact: false }),
      ).toBeVisible();
      assert.equal(commands.find((c) => c.name === 'save_january_roster').args.p_entries.length, 1);
      await page.getByRole('tab', { name: 'Players', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Search January players' })).toBeVisible();
      await page.getByRole('textbox', { name: 'Search January players' }).fill(players[0].name);
      await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Roster', exact: true }).click();
      await expect(
        page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .first(),
      ).toHaveValue(players[0].id);
      await page.getByRole('tab', { name: 'Leaderboard', exact: true }).click();
      await expect(page.getByText('TOP 5 RANKINGS', { exact: true })).toBeVisible();
      await expect(page.getByText('2,000 entrants', { exact: false })).toBeVisible();
      await page.getByRole('button', { name: 'Next page', exact: true }).click();
      await expect(page.getByText('Page 2', { exact: true })).toBeVisible();
      await page.getByLabel('Leaderboard week', { exact: true }).selectOption(periods[1].id);
      await expect(page.getByText('Page 1', { exact: true })).toBeVisible();
      await page.getByRole('tab', { name: 'Roster', exact: true }).click();
      await page
        .getByRole('combobox', { name: 'Roster week', exact: true })
        .selectOption(periods[0].id);

      const dock = page.getByRole('region', { name: 'Roster actions', exact: true });
      const dockBox = await dock.boundingBox();
      const mainBox = await page.locator('[data-bf-scroll]').boundingBox();
      assert.ok(
        dockBox && mainBox && mainBox.y + mainBox.height <= dockBox.y + 1,
        'Roster action row reserves space outside scrolling content',
      );
      const selectedTab = page.getByRole('tab', { name: 'Roster', exact: true });
      assert.equal(await selectedTab.getAttribute('tabindex'), '0');
      const panelId = await selectedTab.getAttribute('aria-controls');
      await expect(page.locator(`[id="${panelId}"]`)).toBeVisible();
      const shot = `${output}/${theme}-${width}-roster.png`;
      await page.getByRole('tab', { name: 'Roster', exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: shot, fullPage: true });
      report.screenshots.push(shot);
      await page.getByRole('tab', { name: 'League', exact: true }).click();
      await expect(page.getByText('Season timeline', { exact: true })).toBeVisible();
      await expect(page.getByText('Upcoming', { exact: true }).first()).toBeVisible();
      mode = 'brock_select';
      saved = null;
      await go(`${origin}/league/${id(2)}`);
      await expect(page.getByText('Brock Select · Week 1', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Team captain · 7th Man')).toBeDisabled();
      await expect(
        page.getByRole('button', { name: 'Save weekly roster', exact: true }),
      ).toBeDisabled();
      await expect(
        page.getByRole('button', { name: 'Save weekly roster', exact: true }),
      ).toBeInViewport();
      await expect(page.getByText('No saved roster yet', { exact: true })).toBeVisible();
      for (const [slot, athlete] of [0, 2, 3, 5, 6, 7, 8, 10, 9, 11].entries()) {
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(slot)
          .selectOption(players[athlete].id);
        await expect(
          page.getByRole('link', { name: `View ${players[athlete].name}`, exact: true }),
        ).toBeVisible();
      }
      await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
      if (width === 390) {
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(8)
          .selectOption('');
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(2)
          .selectOption(players[9].id);
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(8)
          .selectOption(players[4].id);
        await expect(
          page.getByRole('button', { name: 'Save weekly roster', exact: true }),
        ).toBeEnabled();
        await expect(
          page.getByText(
            'The four FLEX athletes must have the lowest season projections on your roster',
            { exact: true },
          ),
        ).toHaveCount(0);
        await page.getByRole('button', { name: 'Save weekly roster', exact: true }).click();
        await expect(page.getByText(/^Saved · .* Toronto time$/)).toBeInViewport();
        const flexibleSave = commands.filter((c) => c.name === 'save_january_roster').at(-1).args;
        assert.ok(
          flexibleSave.p_entries.some(
            (entry) => entry.slot_code === 'FLEX_W1' && entry.athlete_id === players[4].id,
          ),
          'A higher season projection FLEX athlete saves without a ranking restriction',
        );
        await page.reload({ waitUntil: 'networkidle' });
        await expect(
          page
            .locator('select')
            .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
            .nth(8),
        ).toHaveValue(players[4].id);
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(8)
          .selectOption('');
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(2)
          .selectOption(players[3].id);
        await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .nth(8)
          .selectOption(players[9].id);
      }
      await page.getByLabel('Team captain · 7th Man').selectOption(players[8].id);
      let releaseSavedRead;
      if (width === 390)
        savedReadGate = new Promise((resolve) => {
          releaseSavedRead = resolve;
        });
      try {
        await page.getByRole('button', { name: 'Save weekly roster', exact: true }).click();
        await expect(
          page.getByText('Roster saved for the selected week.', { exact: false }),
        ).toBeVisible();
        await expect(page.getByText(/^Saved · .* Toronto time$/)).toBeInViewport();
        await expect(page.getByText('Saving weekly roster…', { exact: true })).toHaveCount(0);
      } finally {
        savedReadGate = null;
        releaseSavedRead?.();
      }
      const selectSave = commands.filter((c) => c.name === 'save_january_roster').at(-1).args;
      assert.equal(selectSave.p_entries.length, 10);
      assert.equal(new Set(selectSave.p_entries.map((e) => e.athlete_id)).size, 10);
      assert.equal(selectSave.p_captain_id, players[8].id);
      if (width === 390) {
        await page.getByLabel('Team captain · 7th Man').selectOption(players[10].id);
        await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
        await expect(
          page.getByText('Roster saved for the selected week.', { exact: false }),
        ).toHaveCount(0);
        saveConflict = true;
        await page.getByRole('button', { name: 'Save weekly roster', exact: true }).click();
        await expect(
          page.getByText('Your roster changed; reload before saving', { exact: true }),
        ).toBeVisible();
        await expect(page.getByLabel('Team captain · 7th Man')).toHaveValue(players[10].id);
        saveConflict = false;
        await page.getByRole('button', { name: 'Reload saved roster', exact: true }).click();
        await expect(page.getByLabel('Team captain · 7th Man')).toHaveValue(players[8].id);
      }
      await go(`${origin}/league/${id(2)}`);
      await expect(page.getByText(/^Saved · .* Toronto time$/)).toBeVisible();
      await expect(page.getByLabel('Team captain · 7th Man')).toHaveValue(players[8].id);
      mode = 'brock_budget';
      await go(`${origin}/dashboard`);
      await page.getByRole('tab', { name: 'Brock Budget', exact: true }).click();
      await expect(page.getByText('550.5 points · 16th', { exact: true })).toBeVisible();
      const budgetShot = `${output}/${theme}-${width}-budget-dashboard.png`;
      await page.screenshot({ path: budgetShot, fullPage: true });
      report.screenshots.push(budgetShot);
      await page.getByRole('tab', { name: 'Brock Select', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Enter Brock Select', exact: true }),
      ).toBeVisible();
      const selectShot = `${output}/${theme}-${width}-select-dashboard.png`;
      await page.screenshot({ path: selectShot, fullPage: true });
      report.screenshots.push(selectShot);
      await page.getByRole('tab', { name: 'Brock Budget', exact: true }).click();
      await page.getByLabel('January fantasy team name', { exact: true }).fill('Public entry');
      await page.getByRole('button', { name: 'Enter Brock Budget', exact: true }).click();
      await expect(page.getByText('Brock Budget · Week 1', { exact: true })).toBeVisible();
      assert.ok(
        commands.some(
          (command) =>
            command.name === 'join_january_competition' && command.args.p_mode === 'brock_budget',
        ),
      );
      mode = 'classic';
      forecastAvailable = true;
      await go(`${origin}/dashboard`);
      await expect(page.getByText('3–1 · 2nd', { exact: true })).toBeVisible();
      await expect(page.getByText('50% / 50%', { exact: true })).toBeVisible();
      await expect(page.getByText('Projected 150.0', { exact: true })).toBeVisible();
      await go(`${origin}/league/${id(2)}?tab=league`);
      await expect(page.getByLabel('Schedule team', { exact: true })).toHaveValue(teams[0].id);
      await page.getByLabel('Schedule team', { exact: true }).selectOption(teams[1].id);
      await expect(page.getByLabel('Schedule team', { exact: true })).toHaveValue(teams[1].id);
      await page.getByLabel('Transaction type', { exact: true }).selectOption('trade');
      await page.getByLabel('Transaction type', { exact: true }).selectOption('add_drop');
      await go(`${origin}/league/${id(2)}?tab=roster`);
      await page.getByRole('tab', { name: 'Chat', exact: true }).click();
      await expect(page.getByRole('button', { name: /^Message actions for/ })).toHaveCount(1);
      await expect(page.getByRole('menuitem')).toHaveCount(0);
      const leagueMessageActions = page.getByRole('button', {
        name: 'Message actions for Manager Two',
        exact: true,
      });
      await leagueMessageActions.click();
      const leagueTriggerBox = await leagueMessageActions.boundingBox();
      const leagueMenuBox = await page
        .getByRole('menu', { name: 'Message actions for Manager Two', exact: true })
        .boundingBox();
      assert.ok(
        leagueTriggerBox &&
          leagueMenuBox &&
          Math.abs(
            leagueMenuBox.x + leagueMenuBox.width - leagueTriggerBox.x - leagueTriggerBox.width,
          ) <= 1,
        'Message menu opens beside its timestamp',
      );
      const leagueChatShot = `${output}/${theme}-${width}-league-chat-menu.png`;
      await page.screenshot({ path: leagueChatShot, fullPage: true });
      report.screenshots.push(leagueChatShot);
      await page.getByRole('menuitem', { name: 'Report', exact: true }).click();
      await expect
        .poll(() => commands.filter((c) => c.name === 'report_chat_message').length)
        .toBe(1);
      assert.equal(
        commands.find((c) => c.name === 'report_chat_message').args.p_message_id,
        id(73),
      );
      messages.push({
        id: id(74),
        sender_id: id(2),
        body: 'Are you coming to the game?',
        created_at: stamp,
      });
      await page.getByLabel('Conversation', { exact: true }).selectOption(id(2));
      const messageField = page.getByRole('textbox', { name: 'Direct message', exact: true });
      const messageActions = page.getByRole('button', {
        name: 'Message actions for Manager Two',
        exact: true,
      });
      const messageMenu = page.getByRole('menu', {
        name: 'Message actions for Manager Two',
        exact: true,
      });
      const reportMessage = page.getByRole('menuitem', { name: 'Report', exact: true });
      const muteManager = page.getByRole('menuitem', { name: 'Mute', exact: true });
      await expect(messageActions).toHaveCount(1);
      await expect(messageMenu).toBeHidden();
      await messageActions.focus();
      await messageActions.press('ArrowDown');
      await expect(reportMessage).toBeFocused();
      await reportMessage.press('ArrowDown');
      await expect(muteManager).toBeFocused();
      await muteManager.press('Home');
      await expect(reportMessage).toBeFocused();
      await reportMessage.press('End');
      await expect(muteManager).toBeFocused();
      await muteManager.press('Escape');
      await expect(messageMenu).toBeHidden();
      await expect(messageActions).toBeFocused();
      await messageActions.click();
      await expect(messageMenu).toBeVisible();
      const menuBox = await messageMenu.boundingBox();
      assert.ok(
        menuBox &&
          menuBox.x >= 0 &&
          menuBox.x + menuBox.width <= width &&
          menuBox.y >= 0 &&
          menuBox.y + menuBox.height <= 1000,
        'Message options stay inside the viewport',
      );
      const chatShot = `${output}/${theme}-${width}-chat-menu.png`;
      await page.screenshot({ path: chatShot, fullPage: true });
      report.screenshots.push(chatShot);
      const chatAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      report.accessibility.push({
        theme,
        width,
        screen: 'chat-menu',
        violations: chatAxe.violations,
      });
      assert.deepEqual(
        chatAxe.violations.map((v) => v.id),
        [],
      );
      await messageActions.click();
      await expect(messageMenu).toBeHidden();
      await messageActions.click();
      await page.getByRole('heading', { name: 'Chat', exact: true }).click();
      await expect(messageMenu).toBeHidden();
      await messageField.click();
      await expect(messageField).toBeFocused();
      await messageActions.focus();
      await messageActions.press('ArrowUp');
      await expect(muteManager).toBeFocused();
      await muteManager.press('Tab');
      await expect(messageMenu).toBeHidden();
      await expect(messageField).toBeFocused();
      await messageActions.click();
      await reportMessage.click();
      await expect
        .poll(() => commands.filter((c) => c.name === 'report_direct_message').length)
        .toBe(1);
      assert.equal(
        commands.find((c) => c.name === 'report_direct_message').args.p_message_id,
        id(74),
      );
      await expect(messageMenu).toBeHidden();
      await expect(messageActions).toBeFocused();
      await messageActions.click();
      await muteManager.click();
      await expect.poll(() => commands.filter((c) => c.name === 'mute_chat_user').length).toBe(1);
      assert.equal(commands.find((c) => c.name === 'mute_chat_user').args.p_muted_user_id, id(2));
      const fieldLayout = await messageField.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          top: parseFloat(style.paddingTop),
          bottom: parseFloat(style.paddingBottom),
          height: element.clientHeight,
          line: parseFloat(style.lineHeight),
        };
      });
      assert.equal(fieldLayout.top, fieldLayout.bottom, 'Composer has balanced vertical padding');
      assert.ok(
        fieldLayout.top >= 12 &&
          fieldLayout.height >= fieldLayout.line + fieldLayout.top + fieldLayout.bottom,
        'Composer text clears its borders',
      );
      await page.getByRole('textbox', { name: /message/i }).fill('Meet you at the game');
      await page.getByRole('button', { name: /^Send/ }).click();
      await expect(page.getByText('Meet you at the game', { exact: true })).toBeVisible();
      assert.ok(
        commands.some((c) => c.name === 'post_direct_message' && c.args.p_recipient_id === id(2)),
      );
      await expect(page.getByRole('button', { name: /^Message actions for/ })).toHaveCount(1);
      await page.getByRole('tab', { name: 'Roster', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Save lineup', exact: true })).toBeVisible();
      if (width === 1440) {
        await page.getByRole('tab', { name: 'Roster', exact: true }).scrollIntoViewIfNeeded();
        const positions = await page
          .locator('select')
          .filter({ hasNot: page.locator('option', { hasText: /^Week \d+$/ }) })
          .all();
        assert.equal(positions.length, 10);
        for (const control of positions) {
          const box = await control.boundingBox();
          assert.ok(
            box && box.y + box.height <= 1000,
            'ten lineup controls fit in the desktop viewport',
          );
        }
      }
      await page.getByRole('tab', { name: 'Matchup', exact: true }).click();
      await expect(
        page.getByRole('link', { name: `Visitor ${players[9].name}`, exact: true }),
      ).toBeVisible();
      if (width === 1440) {
        await page.getByRole('tab', { name: 'Matchup', exact: true }).scrollIntoViewIfNeeded();
        const box = await page
          .getByRole('link', { name: `Visitor ${players[9].name}`, exact: true })
          .boundingBox();
        await page.screenshot({ path: `${output}/${theme}-${width}-matchup.png` });
        assert.ok(
          box && box.y + box.height <= 1000,
          `both ten-player matchup rosters fit in the desktop viewport: ${JSON.stringify(box)}`,
        );
      }
      await go(`${origin}/league/${id(2)}?tab=players`);
      await expect(page.getByLabel('Search league players', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Trade', exact: true }).first().click();
      await expect(page.getByRole('checkbox')).toHaveCount(2);
      for (const choice of await page.getByRole('checkbox').all()) {
        if ((await choice.getAttribute('aria-checked')) !== 'true') await choice.click();
        await expect(choice).toBeChecked();
      }
      await page.getByRole('button', { name: 'Continue to your roster', exact: true }).click();
      await expect(
        page.getByText('Choose athletes to offer from your roster', { exact: true }),
      ).toBeVisible();
      for (const choice of await page.getByRole('checkbox').all()) {
        await choice.click();
        await expect(choice).toBeChecked();
      }
      await page.getByRole('button', { name: 'Review trade', exact: true }).click();
      const confirmBox = await page
        .getByRole('button', { name: 'Confirm trade request', exact: true })
        .boundingBox();
      assert.ok(
        confirmBox && confirmBox.y >= 0 && confirmBox.y + confirmBox.height <= 1000,
        'Trade confirmation remains visible in the panel footer',
      );
      await page.getByRole('button', { name: 'Confirm trade request', exact: true }).click();
      await expect(page.getByText('Your request was confirmed', { exact: true })).toBeVisible();
      const trade = commands.find((c) => c.name === 'propose_trade');
      assert.equal(trade.args.p_offered_athlete_ids.length, 2);
      assert.equal(trade.args.p_requested_athlete_ids.length, 2);
      await page.getByRole('button', { name: 'Select', exact: true }).first().click();
      await page
        .getByLabel('Your roster · outgoing athlete', { exact: true })
        .selectOption(players[0].id);
      await page.getByRole('button', { name: 'Review pickup', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm pickup', exact: true }).click();
      await expect(page.getByText('Your request was confirmed', { exact: true })).toBeVisible();
      assert.ok(
        commands.some(
          (c) => c.name === 'add_free_agent' && c.args.p_athlete_out_id === players[0].id,
        ),
      );
      await go(`${origin}/signup`);
      const varsity = page.getByRole('checkbox', {
        name: 'I am a Brock varsity athlete or coach',
        exact: true,
      });
      await expect(varsity).toBeVisible();
      const programs = page.getByLabel('Your Brock varsity programs', { exact: true });
      await expect(programs).toBeHidden();
      await varsity.check();
      await expect(programs).toBeVisible();
      await page.locator('input[name="varsityPrograms"][value="mens_hockey"]').check();
      await expect(
        page.locator('input[name="varsityPrograms"][value="mens_hockey"]'),
      ).toBeChecked();
      await varsity.uncheck();
      await expect(programs).toBeHidden();
      await expect(
        page.getByRole('checkbox', { name: 'I am 18 or turn 18 this calendar year.', exact: true }),
      ).toBeVisible();
      await go(`${origin}/league/${id(2)}?tab=standings`);
      await expect(page.getByText('Playoff bracket', { exact: true })).toBeVisible();
      await expect(page.getByText('Week 9 · Consolation', { exact: true })).toBeVisible();
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      report.accessibility.push({ theme, width, violations: axe.violations });
      assert.deepEqual(
        axe.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        [],
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        'no page-level horizontal overflow',
      );
      notificationRows = [
        'trade',
        'waiver',
        'matchup',
        'game',
        'draft',
        'athlete',
        'direct_message',
        'roster',
      ].map((kind, i) => ({
        id: id(800 + i),
        kind: `${kind}_fixture`,
        title: `Fixture update ${i + 1}`,
        body: 'Synthetic notification for layout review',
        data: {},
        read_at: null,
        created_at: stamp,
      }));
      await go(`${origin}/notifications`);
      const notificationFilters = page.getByRole('group', {
        name: 'Notification filters',
        exact: true,
      });
      const emailPreferences = page.getByRole('link', { name: 'Email preferences', exact: true });
      await expect(notificationFilters.getByRole('button')).toHaveCount(9);
      const emailBox = await emailPreferences.boundingBox();
      const filterBox = await notificationFilters.boundingBox();
      assert.ok(
        emailBox && filterBox && filterBox.y - emailBox.y - emailBox.height >= 16,
        'Preferences and filters have separate spacing',
      );
      const notificationShot = `${output}/${theme}-${width}-notifications.png`;
      await page.screenshot({ path: notificationShot, fullPage: true });
      report.screenshots.push(notificationShot);
      for (const [i, label] of [
        'Trades',
        'Waivers',
        'Matchups',
        'Games',
        'Drafts',
        'Athlete updates',
        'Messages',
        'Rosters',
      ].entries()) {
        const filter = notificationFilters.getByRole('button', { name: label, exact: true });
        await filter.click();
        await expect(filter).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByRole('link', { name: /^Open Fixture update/ })).toHaveCount(1);
        await expect(
          page.getByRole('link', { name: `Open Fixture update ${i + 1}`, exact: true }),
        ).toBeVisible();
      }
      await notificationFilters.getByRole('button', { name: 'All updates', exact: true }).click();
      await expect(page.getByRole('link', { name: /^Open Fixture update/ })).toHaveCount(8);
      const notificationAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      report.accessibility.push({
        theme,
        width,
        screen: 'notifications',
        violations: notificationAxe.violations,
      });
      assert.deepEqual(
        notificationAxe.violations.map((v) => v.id),
        [],
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        'Notification filters wrap without page overflow',
      );
      await go(`${origin}/rules?section=january`);
      await expect(page.getByRole('tab', { name: 'January leagues', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(
        page.getByText('their season projections do not restrict your selections.', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        page.getByText('Choose a FLEX athlete whose current weekly projection is strictly lower', {
          exact: false,
        }),
      ).toBeVisible();
      await page.getByRole('tab', { name: 'Getting started', exact: true }).click();
      await expect(page.getByRole('tab', { name: 'Getting started', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await go(`${origin}/rules?section=scoring`);
      await expect(page.getByRole('tab', { name: 'Scoring', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await go(`${origin}/rules?section=unknown`);
      await expect(page.getByRole('tab', { name: 'Getting started', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await go(`${origin}/email-preferences`);
      await expect(page.getByText('Email preferences', { exact: true }).first()).toBeVisible();
      await page.getByLabel('Direct messages', { exact: true }).selectOption('off');
      await page.getByRole('button', { name: 'Save email preferences', exact: true }).click();
      assert.ok(
        commands.some(
          (c) =>
            c.name === 'set_activity_email_preferences' && c.args.p_preferences.messages === 'off',
        ),
      );
      report.checks.push(
        `${theme}-${width}: public entry, dashboard totals and estimates, paged leaderboard, Budget and Select saves, conflict recovery, personal schedule, transaction filters, persistent trade confirmation, classic messaging, accessibility and responsive layout`,
      );
      await page.waitForLoadState('networkidle');
      phase = 'closing';
      await context.close();
    }
  assert.ok(report.checks.length > 0, 'Choose an existing browser theme and viewport case');
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
  assert.deepEqual(report.errors, []);
  console.log(
    `January browser checks passed in ${report.checks.length} theme/viewport combinations`,
  );
} catch (error) {
  if (pageForFailure && !pageForFailure.isClosed()) {
    await pageForFailure.screenshot({ path: `${output}/failure.png`, fullPage: true });
    await writeFile(`${output}/failure.txt`, await pageForFailure.locator('body').innerText());
    await writeFile(`${output}/failure-report.json`, JSON.stringify(report, null, 2));
  }
  throw error;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
