import { describe, expect, it } from 'vitest';
import {
  eligibleJanuaryCaptains,
  januaryPeriods,
  januaryWeekLabel,
  resolveJanuaryCaptain,
  scoreJanuaryGame,
  validateJanuaryRoster,
  type JanuaryAthlete,
  type JanuarySelection,
} from './january';

const athlete = (
  id: string,
  position: JanuaryAthlete['positions'][number],
  season = 100,
  week = 10,
  division: JanuaryAthlete['division'] = 'mens',
): JanuaryAthlete => ({
  id,
  name: id,
  positions: [position],
  sport: ['F', 'D', 'G'].includes(position)
    ? 'hockey'
    : ['BC', 'FC'].includes(position)
      ? 'basketball'
      : 'volleyball',
  division,
  program: `${division}_${position}`,
  price: 200,
  seasonProjection: season,
  weeklyProjection: week,
});
const catalog = [
  athlete('a', 'HT'),
  athlete('b', 'S'),
  athlete('c', 'F'),
  athlete('d', 'G'),
  athlete('e', 'BC'),
  athlete('f', 'FC'),
  athlete('g', 'HT', 50, 5),
  athlete('h', 'F', 40, 4),
  athlete('i', 'S', 30, 3, 'womens'),
  athlete('j', 'FC', 20, 2, 'womens'),
];
const entries: JanuarySelection[] = [
  'VB_HT',
  'VB_LS',
  'HK_F',
  'HK_DG',
  'BB_BC',
  'BB_FC',
  'FLEX_M1',
  'FLEX_M2',
  'FLEX_W1',
  'FLEX_W2',
].map((slot, i) => ({ slot, athleteId: catalog[i]!.id }));

describe('January roster contracts', () => {
  it('preserves the original calendar for legacy leagues', () => {
    expect(januaryPeriods('brock_select', 'brock-january-2027.1')).toHaveLength(4);
    expect(januaryPeriods('brock_budget', 'brock-january-2027.1')[0]?.startsAt).toBe(
      '2027-01-03T05:00:00.000Z',
    );
  });
  it('matches the database captain rounding for fractional negative scores', () => {
    expect(
      scoreJanuaryGame(
        'hockey',
        ['F'],
        { goals: 0, assists: 0, power_play_goals: 0, short_handed_goals: 0, penalty_minutes: 0.5 },
        true,
      ).total,
    ).toBe(-0.58);
  });
  it('uses the inclusive varsity schedule with variable-length Toronto weeks', () => {
    for (const mode of ['brock_budget', 'brock_select'] as const) {
      const periods = januaryPeriods(mode);
      expect(periods).toHaveLength(6);
      expect(periods[0]?.startsAt).toBe('2027-01-08T05:00:00.000Z');
      expect(periods.map((period) => period.startsAt)).toEqual([
        '2027-01-08T05:00:00.000Z',
        '2027-01-15T05:00:00.000Z',
        '2027-01-23T05:00:00.000Z',
        '2027-01-29T05:00:00.000Z',
        '2027-02-06T05:00:00.000Z',
        '2027-02-13T05:00:00.000Z',
      ]);
      expect(periods.at(-1)?.endsAt).toBe('2027-02-21T05:00:00.000Z');
      for (let index = 1; index < periods.length; index++) {
        expect(periods[index]?.startsAt).toBe(periods[index - 1]?.endsAt);
        expect(Date.parse(periods[index]!.endsAt) - Date.parse(periods[index]!.startsAt)).toBe(
          [7, 8, 6, 8, 7, 8][index]! * 86400000,
        );
      }
    }
  });
  it('labels fantasy weeks against varsity weeks without relabeling legacy leagues', () => {
    expect(januaryWeekLabel(1)).toBe('Week 1 (Varsity 5)');
    expect(januaryWeekLabel(6)).toBe('Week 6 (Varsity 10)');
    expect(januaryWeekLabel(1, 'brock-january-2027.1')).toBe('Week 1');
  });
  it('accepts a partial Budget roster and applies prices and positional caps', () => {
    expect(validateJanuaryRoster('brock_budget', entries.slice(0, 3), catalog).valid).toBe(true);
    expect(
      validateJanuaryRoster(
        'brock_budget',
        entries.slice(0, 3),
        catalog.map((a) => ({ ...a, price: 1000 })),
      ).valid,
    ).toBe(false);
    expect(
      validateJanuaryRoster(
        'brock_budget',
        [entries[1]!, { athleteId: 'i', slot: 'VB_LS' }],
        catalog,
      ).valid,
    ).toBe(false);
  });
  it('rejects duplicated core or FLEX athletes and direct program affiliations', () => {
    expect(validateJanuaryRoster('brock_select', entries, catalog).valid).toBe(true);
    expect(
      validateJanuaryRoster(
        'brock_select',
        entries.map((e, i) => (i === 6 ? { ...e, athleteId: 'a' } : e)),
        catalog,
      ).valid,
    ).toBe(false);
    expect(
      validateJanuaryRoster('brock_select', entries, catalog, [catalog[0]!.program]).valid,
    ).toBe(false);
  });
  it('accepts FLEX athletes above the core season projections', () => {
    expect(
      validateJanuaryRoster(
        'brock_select',
        entries,
        catalog.map((a) => (a.id >= 'g' ? { ...a, seasonProjection: 200 } : a)),
      ).valid,
    ).toBe(true);
  });
  it('keeps the two men and two women FLEX quota', () => {
    expect(
      validateJanuaryRoster(
        'brock_select',
        entries,
        catalog.map((a) => (a.id === 'i' ? { ...a, division: 'mens' } : a)),
      ).valid,
    ).toBe(false);
  });
  it('uses weekly rather than season projections for captain eligibility and replacement', () => {
    expect(resolveJanuaryCaptain(entries, catalog, 'h')).toBe('h');
    const changed = catalog.map((a) => (a.id === 'h' ? { ...a, weeklyProjection: 200 } : a));
    expect(eligibleJanuaryCaptains(entries, changed).map((a) => a.id)).not.toContain('h');
    expect(resolveJanuaryCaptain(entries, changed, 'h')).toBe('g');
    expect(
      resolveJanuaryCaptain(
        entries,
        catalog.map((a) => ({ ...a, weeklyProjection: 0 })),
        'g',
      ),
    ).toBeNull();
  });
  it('keeps the lower weekly projection captain rule when FLEX season projections are higher', () => {
    const higherFlex = catalog.map((a) => (a.id >= 'g' ? { ...a, seasonProjection: 200 } : a));
    expect(validateJanuaryRoster('brock_select', entries, higherFlex).valid).toBe(true);
    expect(eligibleJanuaryCaptains(entries, higherFlex).map((a) => a.id)).toEqual([
      'g',
      'h',
      'i',
      'j',
    ]);
    expect(resolveJanuaryCaptain(entries, higherFlex, 'h')).toBe('h');
    const higherCaptain = higherFlex.map((a) =>
      a.id === 'h' ? { ...a, weeklyProjection: 200 } : a,
    );
    expect(eligibleJanuaryCaptains(entries, higherCaptain).map((a) => a.id)).not.toContain('h');
  });
  it('does not treat unknown weekly projections as zero', () => {
    expect(
      eligibleJanuaryCaptains(
        entries,
        catalog.map((a) => ({ ...a, weeklyProjection: null })),
      ),
    ).toEqual([]);
  });
  it('declares a foul out at five fouls and applies the captain multiplier once', () => {
    const stats = {
      points: 20,
      offensive_rebounds: 0,
      defensive_rebounds: 0,
      assists: 0,
      blocks: 0,
      steals: 0,
      turnovers: 0,
      fouls: 5,
      foul_out: 0,
    };
    expect(scoreJanuaryGame('basketball', ['BC'], stats).total).toBe(12);
    expect(scoreJanuaryGame('basketball', ['BC'], stats, true).total).toBe(13.8);
    expect(scoreJanuaryGame('basketball', ['BC'], stats, true, 0.1).total).toBe(13.2);
  });
  it('removes setting errors only from the January scoring version', () => {
    const stats = {
      kills: 0,
      aces: 0,
      solo_blocks: 0,
      assisted_blocks: 0,
      assists: 0,
      digs: 0,
      attack_errors: 1,
      service_errors: 1,
      reception_errors: 1,
      blocking_errors: 1,
      ball_handling_errors: 1,
      setting_errors: 10,
    };
    expect(scoreJanuaryGame('volleyball', ['HT'], stats).total).toBe(-5);
  });
});
