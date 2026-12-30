import { scoreBetaGame, type BetaPosition } from './beta';
import type { DivisionCode, SportCode } from './types';

export type JanuaryMode = 'brock_budget' | 'brock_select';
export type LeagueMode = 'classic' | JanuaryMode;
export const JANUARY_RULE_VERSION = 'brock-january-2027.2';
export const JANUARY_CAPTAIN_BONUS = 0.15;
export const JANUARY_BUDGET = 2000;
export const CORE_SLOTS = ['VB_HT', 'VB_LS', 'HK_F', 'HK_DG', 'BB_BC', 'BB_FC'] as const;
export const SELECT_FLEX_SLOTS = ['FLEX_M1', 'FLEX_M2', 'FLEX_W1', 'FLEX_W2'] as const;
export const JANUARY_SLOT_POSITIONS: Readonly<Record<string, readonly BetaPosition[]>> = {
  VB_HT: ['HT'],
  VB_LS: ['L', 'S'],
  HK_F: ['F'],
  HK_DG: ['D', 'G'],
  BB_BC: ['BC'],
  BB_FC: ['FC'],
  FLEX_M1: ['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S'],
  FLEX_M2: ['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S'],
  FLEX_W1: ['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S'],
  FLEX_W2: ['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S'],
};
export interface JanuaryAthlete {
  id: string;
  name: string;
  sport: SportCode;
  division: DivisionCode;
  positions: readonly BetaPosition[];
  program: string;
  price: number | null;
  seasonProjection: number | null;
  weeklyProjection: number | null;
}
export interface JanuarySelection {
  athleteId: string;
  slot: string;
}
export interface JanuaryPeriod {
  number: number;
  startsAt: string;
  endsAt: string;
}

export function januaryPeriods(
  mode: JanuaryMode,
  ruleVersion = JANUARY_RULE_VERSION,
): JanuaryPeriod[] {
  if (ruleVersion === 'brock-january-2027.1') {
    const legacyStart = Date.parse(
      mode === 'brock_budget' ? '2027-01-03T05:00:00Z' : '2027-01-17T05:00:00Z',
    );
    return Array.from({ length: mode === 'brock_budget' ? 6 : 4 }, (_, index) => ({
      number: index + 1,
      startsAt: new Date(legacyStart + index * 7 * 86400000).toISOString(),
      endsAt: new Date(legacyStart + (index + 1) * 7 * 86400000).toISOString(),
    }));
  }
  const boundaries = [
    '2027-01-08T05:00:00.000Z',
    '2027-01-15T05:00:00.000Z',
    '2027-01-23T05:00:00.000Z',
    '2027-01-29T05:00:00.000Z',
    '2027-02-06T05:00:00.000Z',
    '2027-02-13T05:00:00.000Z',
    '2027-02-21T05:00:00.000Z',
  ];
  return Array.from({ length: 6 }, (_, i) => ({
    number: i + 1,
    startsAt: boundaries[i]!,
    endsAt: boundaries[i + 1]!,
  }));
}

export function januaryWeekLabel(number: number, ruleVersion = JANUARY_RULE_VERSION): string {
  return ruleVersion === 'brock-january-2027.1'
    ? `Week ${number}`
    : `Week ${number} (Varsity ${number + 4})`;
}

export function januarySlotLimits(mode: JanuaryMode): Readonly<Record<string, number>> {
  return mode === 'brock_budget'
    ? { VB_HT: 2, VB_LS: 1, HK_F: 2, HK_DG: 1, BB_BC: 1, BB_FC: 1 }
    : Object.fromEntries([...CORE_SLOTS, ...SELECT_FLEX_SLOTS].map((slot) => [slot, 1]));
}

export function positionGroup(position: BetaPosition): string {
  return position === 'D' || position === 'G'
    ? 'DG'
    : position === 'L' || position === 'S'
      ? 'LS'
      : position;
}

// - Index athletes and slot counts once so roster validation stays linear
export function validateJanuaryRoster(
  mode: JanuaryMode,
  selections: readonly JanuarySelection[],
  athletes: readonly JanuaryAthlete[],
  excludedPrograms: readonly string[] = [],
): { valid: boolean; errors: string[]; spent: number } {
  const errors: string[] = [];
  const catalog = new Map(athletes.map((athlete) => [athlete.id, athlete]));
  const seen = new Set<string>(),
    excluded = new Set(excludedPrograms);
  const counts = new Map<string, number>(),
    limits = januarySlotLimits(mode);
  let spent = 0,
    minimumCore = Infinity,
    maximumFlex = -Infinity;
  if (!selections.length || selections.length > (mode === 'brock_budget' ? 8 : 10))
    errors.push('Select a valid number of athletes');
  for (const selection of selections) {
    const athlete = catalog.get(selection.athleteId);
    if (seen.has(selection.athleteId))
      errors.push('Each athlete can fill only one roster position');
    seen.add(selection.athleteId);
    counts.set(selection.slot, (counts.get(selection.slot) ?? 0) + 1);
    const positions = JANUARY_SLOT_POSITIONS[selection.slot];
    if (
      !athlete ||
      !limits[selection.slot] ||
      !positions?.some((position) => athlete.positions.includes(position))
    ) {
      errors.push('An athlete is unavailable or does not qualify for the selected position');
      continue;
    }
    if (excluded.has(athlete.program))
      errors.push('You cannot select an athlete from your own varsity program');
    if (
      (selection.slot.startsWith('FLEX_M') && athlete.division !== 'mens') ||
      (selection.slot.startsWith('FLEX_W') && athlete.division !== 'womens')
    )
      errors.push('FLEX selections must include two men and two women');
    if (mode === 'brock_budget') {
      if (athlete.price == null || !Number.isSafeInteger(athlete.price) || athlete.price <= 0)
        errors.push('An athlete does not have a verified eligibility price');
      else spent += athlete.price;
    } else if (athlete.seasonProjection == null || !Number.isFinite(athlete.seasonProjection))
      errors.push('A published season projection is required for every athlete');
    else if (selection.slot.startsWith('FLEX_'))
      maximumFlex = Math.max(maximumFlex, athlete.seasonProjection);
    else minimumCore = Math.min(minimumCore, athlete.seasonProjection);
  }
  for (const [slot, count] of counts)
    if (count > (limits[slot] ?? 0)) errors.push('A roster position exceeds its capacity');
  if (mode === 'brock_budget' && spent > JANUARY_BUDGET)
    errors.push('Your roster exceeds 2,000 Badger Coins');
  if (mode === 'brock_select') {
    if (Object.keys(limits).some((slot) => counts.get(slot) !== 1))
      errors.push('Fill all six core and four FLEX positions');
    if (maximumFlex > minimumCore)
      errors.push('The four FLEX athletes must have the lowest season projections on your roster');
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)], spent };
}

// - Compare grouped weekly maxima instead of scanning the roster for every captain
export function eligibleJanuaryCaptains(
  selections: readonly JanuarySelection[],
  athletes: readonly JanuaryAthlete[],
): JanuaryAthlete[] {
  const catalog = new Map(athletes.map((athlete) => [athlete.id, athlete]));
  const maxima = new Map<string, number>();
  for (const selection of selections) {
    const athlete = catalog.get(selection.athleteId);
    if (athlete?.weeklyProjection == null || !Number.isFinite(athlete.weeklyProjection)) continue;
    for (const position of athlete.positions) {
      const group = `${athlete.sport}:${positionGroup(position)}`;
      maxima.set(group, Math.max(maxima.get(group) ?? -Infinity, athlete.weeklyProjection));
    }
  }
  return selections.flatMap((selection) => {
    const athlete = catalog.get(selection.athleteId);
    return selection.slot.startsWith('FLEX_') &&
      athlete?.weeklyProjection != null &&
      Number.isFinite(athlete.weeklyProjection) &&
      athlete.positions.some(
        (position) =>
          (maxima.get(`${athlete.sport}:${positionGroup(position)}`) ?? -Infinity) >
          athlete.weeklyProjection!,
      )
      ? [athlete]
      : [];
  });
}

export function resolveJanuaryCaptain(
  selections: readonly JanuarySelection[],
  athletes: readonly JanuaryAthlete[],
  preferredId: string | null,
): string | null {
  const eligible = eligibleJanuaryCaptains(selections, athletes);
  if (eligible.some((athlete) => athlete.id === preferredId)) return preferredId;
  let best: JanuaryAthlete | undefined;
  for (const athlete of eligible)
    if (
      !best ||
      athlete.weeklyProjection! > best.weeklyProjection! ||
      (athlete.weeklyProjection === best.weeklyProjection && athlete.id < best.id)
    )
      best = athlete;
  return best?.id ?? null;
}

export function scoreJanuaryGame(
  sport: SportCode,
  positions: readonly BetaPosition[],
  stats: Readonly<Record<string, number | null | undefined>>,
  captain = false,
  captainBonus = JANUARY_CAPTAIN_BONUS,
) {
  const input = { ...stats };
  if (sport === 'volleyball') {
    input.setting_errors = 0;
    delete input.errors;
  }
  if (sport === 'basketball' && input.fouls != null) input.foul_out = input.fouls >= 5 ? 1 : 0;
  const result = scoreBetaGame(sport, positions, input);
  // - Match PostgreSQL rounding for negative captain penalties as well as positive points
  const round = (value: number) =>
    (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
  return {
    ...result,
    total:
      result.total == null
        ? null
        : round(result.total + (captain ? round(result.total * captainBonus) : 0)),
  };
}
