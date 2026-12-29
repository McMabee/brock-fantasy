import { describe, expect, it } from 'vitest';
import { simulateLeagueProbabilities, type ProbabilityInputs } from './probabilities';
const fixture = (): ProbabilityInputs => ({
  version: '1',
  teams: Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    seed: i,
    actual: {},
    athletes: [
      { id: `a${i}`, mean: 20 - i * 3, samples: [10, 11, 12, 13, 14], remaining: { '1': 1 } },
    ],
  })),
  matchups: Array.from({ length: 3 }, (_, i) => ({
    id: `m${i}`,
    period: 1,
    homeTeamId: String(i),
    awayTeamId: String(5 - i),
    homePoints: 0,
    awayPoints: 0,
    status: 'scheduled',
    stage: 'regular',
  })),
});
describe('competition estimates', () => {
  it('is deterministic, bounded and assigns four playoff places', () => {
    const input = fixture();
    const first = simulateLeagueProbabilities(input, 100);
    expect(first).toEqual(simulateLeagueProbabilities(input, 100));
    expect(first.available).toBe(true);
    expect(Object.values(first.playoff).reduce((a, b) => a + b, 0)).toBeCloseTo(4);
    expect(first.matchups.m0!.home).toBe(1);
  });
  it('does not fabricate probabilities from missing history', () => {
    const input = fixture();
    input.teams[0]!.athletes[0]!.samples = [10];
    const result = simulateLeagueProbabilities(input);
    expect(result.available).toBe(false);
    expect(result.matchups.m0?.home).toBeNull();
    expect(result.matchups.m0?.homeProjection).toBe(20);
  });
  it('keeps finalized results fixed', () => {
    const input = fixture();
    input.matchups[0] = { ...input.matchups[0]!, status: 'final', homePoints: 0, awayPoints: 99 };
    expect(simulateLeagueProbabilities(input, 100).matchups.m0!.home).toBe(0);
  });
});
