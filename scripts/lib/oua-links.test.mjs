import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchOuaGameLinks, parseOuaGameLinks } from './oua-links.mjs';
const link = (
  path = '/sports/mbkb/2026-27/boxscores/20270108_test.xml',
  teams = 'Brock at Queen&#39;s',
) =>
  `<a aria-label="Men's Basketball event: January 8 08:00 PM: ${teams}: Live stats" href="${path}">Live stats</a>`;
const game = {
  id: 'fixture',
  program: 'mens_basketball',
  starts_at: '2027-01-09T01:00:00Z',
  home: "Queen's",
  away: "Brock Badgers Men's Basketball",
};
test('OUA game links require the official program, full event identity and Toronto time', () => {
  const links = parseOuaGameLinks(
    link() +
      link() +
      link('https://other.test/sports/mbkb/2026-27/boxscores/20270108_bad.xml') +
      link('/sports/wbkb/2026-27/boxscores/20270108_bad.xml'),
    'mens_basketball',
  );
  assert.equal(links.length, 1);
  assert.equal(matchOuaGameLinks([game], links).matches.length, 1);
  assert.equal(
    matchOuaGameLinks([{ ...game, program: 'womens_basketball' }], links).unresolved.length,
    1,
  );
  assert.equal(
    matchOuaGameLinks([{ ...game, starts_at: '2027-01-09T02:00:00Z' }], links).unresolved[0].reason,
    'Official start time differs',
  );
  assert.equal(matchOuaGameLinks([{ ...game, home: 'York' }], links).unresolved.length, 1);
});
test('conflicting official game identities require review', () => {
  const links = parseOuaGameLinks(
    link() + link('/sports/mbkb/2026-27/boxscores/20270108_other.xml'),
    'mens_basketball',
  );
  assert.equal(matchOuaGameLinks([game], links).unresolved[0].reason, 'Ambiguous official event');
});
