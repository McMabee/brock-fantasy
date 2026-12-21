import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyticsPagePath,
  isAnalyticsOrigin,
  sanitizeAnalyticsEvent,
} from '../../apps/client/public/ui/analytics-policy.js';

const origin = 'https://beta.brockfantasy.ca';
const view = (path) => sanitizeAnalyticsEvent({ type: 'pageview', url: origin + path });
test('analytics removes credentials and record IDs while grouping known screens', () => {
  assert.deepEqual(view('/email-preferences?token=secret&scope=all#private'), {
    type: 'pageview',
    url: origin + '/email-preferences',
  });
  assert.equal(
    view('/league/private-league?tab=players&email=person@example.test')?.url,
    origin + '/league/[id]/players',
  );
  assert.equal(
    view('/league/private-league/teams/private-team')?.url,
    origin + '/league/[id]/teams/[teamId]',
  );
  assert.equal(view('/players/private-athlete?token=secret')?.url, origin + '/players/[id]');
  assert.equal(view('/draft/private-draft')?.url, origin + '/draft/[id]');
  assert.equal(
    view('/lineup-multisport/private-league')?.url,
    origin + '/lineup-multisport/[leagueId]',
  );
  assert.equal(
    view('/participation/confirm/private-request')?.url,
    origin + '/participation/confirm/[id]',
  );
});
test('analytics counts only known routes and never sends custom identity events', () => {
  for (const path of [
    '/api/auth/callback?code=secret',
    '/staff-activate?invitation=private',
    '/unknown/private-email@example.test',
    '/policies/private-name.html',
  ])
    assert.equal(view(path), null);
  assert.equal(sanitizeAnalyticsEvent({ type: 'event', url: origin + '/dashboard' }), null);
  assert.equal(sanitizeAnalyticsEvent({ type: 'pageview', url: 'invalid' }), null);
  assert.equal(
    sanitizeAnalyticsEvent({
      type: 'pageview',
      url: 'https://user:password@beta.brockfantasy.ca/auth',
    }),
    null,
  );
  assert.equal(isAnalyticsOrigin('http://localhost:8081'), false);
  assert.equal(isAnalyticsOrigin('https://www.brockfantasy.ca'), false);
  assert.equal(isAnalyticsOrigin('https://play.brockfantasy.ca'), true);
});
test('analytics route normalization is stable across SPA tabs and repeated SDK processing', () => {
  for (const tab of ['roster', 'matchup', 'scores', 'players', 'standings', 'chat', 'league']) {
    const path = analyticsPagePath('/league/private-league', tab);
    assert.equal(path, '/league/[id]/' + tab);
    assert.equal(view(path)?.url, origin + path);
  }
  assert.equal(analyticsPagePath('/league/private-league', 'secret-token'), '/league/[id]/roster');
  assert.equal(
    view('/policies/privacy-notice.html?email=private')?.url,
    origin + '/policies/privacy-notice.html',
  );
  assert.equal(analyticsPagePath('/privacy/'), '/privacy');
});
