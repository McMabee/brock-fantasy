import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichmentFixture } from './enrichment-fixture.mjs';
import { rosterPlan } from './roster-materialization.mjs';
import { rosterMetricsPlan, rosterMetricsSql } from './roster-metrics.mjs';
const { manifest: published, heights } = enrichmentFixture();
const current = structuredClone(published);
current.imports[0].rows[0].rowNumber = 17;
const removed = current.imports.filter((source) => source.kind === 'roster').at(-1);
const removedId = rosterPlan(published, '11111111-1111-4111-8111-111111111111').players.at(-1).id;
removed.rows = [];
const suppressions = { athletes: [{ athleteId: removedId, reason: 'Fixture withdrawal' }] };
const operator = '11111111-1111-4111-8111-111111111111';
const build = (value = current, exclusions = suppressions) =>
  rosterMetricsPlan(value, published, heights, operator, exclusions);
test('new supplied stats retain canonical IDs across row shifts and exclude the explicit withdrawal', () => {
  const plan = build();
  assert.equal(plan.players.length, 5);
  assert.equal(plan.exclusions.length, 1);
  assert.equal(plan.players.filter((player) => player.suppliedAdp !== null).length, 5);
  assert.equal(plan.players.find((player) => player.name === 'Fixture Athlete 1').previousRow, 20);
  assert.equal(
    plan.players.find((player) => player.name === 'Fixture Athlete 1').provenance.rowNumber,
    17,
  );
  assert.equal(
    plan.players.find((player) => player.name === 'Fixture Athlete 1').suppliedAdp,
    40.6,
  );
  assert.equal(plan.players.filter((player) => player.height !== null).length, 2);
  assert.match(rosterMetricsSql(plan), /fantasy_withdrawn_at/u);
});
test('changed identity, unapproved missing athlete, duplicate row and invalid ADP fail before publication', () => {
  for (const mutate of [
    (m) => {
      m.imports.find((source) => source.kind === 'roster').rows[0].normalized.bio.hometown =
        'Different town';
    },
    (m) => {
      const source = m.imports.find((item) => item.kind === 'roster');
      source.rows.push(source.rows[0]);
    },
    (m) => {
      m.imports.find((source) => source.kind === 'roster').rows[0].normalized.suppliedAdp = {
        kind: 'number',
        value: -1,
      };
    },
  ]) {
    const copy = structuredClone(current);
    mutate(copy);
    assert.throws(() => build(copy), /identity changed|Invalid supplied ADP/u);
  }
  assert.throws(
    () => build(current, { athletes: [] }),
    /Missing athlete requires an explicit decision/u,
  );
});
