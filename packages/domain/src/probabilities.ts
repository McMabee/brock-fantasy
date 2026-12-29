export interface ProbabilityAthlete {
  id: string;
  mean: number | null;
  samples: number[];
  remaining: Record<string, number>;
}
export interface ProbabilityTeam {
  id: string;
  seed: number;
  actual: Record<string, number>;
  athletes: ProbabilityAthlete[];
}
export interface ProbabilityMatchup {
  id: string;
  period: number;
  homeTeamId: string;
  awayTeamId: string;
  homePoints: number;
  awayPoints: number;
  status: string;
  stage: string;
}
export interface ProbabilityInputs {
  version: string;
  teams: ProbabilityTeam[];
  matchups: ProbabilityMatchup[];
}
export interface ProbabilityResult {
  available: boolean;
  reason: string | null;
  model: string;
  simulations: number;
  playoff: Record<string, number>;
  matchups: Record<
    string,
    { home: number | null; homeProjection: number | null; awayProjection: number | null }
  >;
}

// - Seed identical published inputs deterministically so refreshed estimates do not jitter
function randomFor(seed: string) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateLeagueProbabilities(
  input: ProbabilityInputs,
  simulations = 10000,
): ProbabilityResult {
  const result: ProbabilityResult = {
    available: false,
    reason: null,
    model: 'brock-probability-1',
    simulations: 0,
    playoff: {},
    matchups: {},
  };
  if (
    !Number.isInteger(simulations) ||
    simulations < 100 ||
    simulations > 10000 ||
    input.teams.length > 20 ||
    input.matchups.length > 200
  )
    return { ...result, reason: 'Unsupported simulation size' };
  if (input.teams.length < 4 || !input.matchups.length)
    return { ...result, reason: 'Complete your draft and matchup schedule to see estimates' };
  const pending = input.matchups.filter((m) => m.status !== 'final');
  const periods = [...new Set(pending.map((m) => String(m.period)))];
  const prepared = input.teams.map((team) => ({
    ...team,
    athletes: team.athletes.map((athlete) => ({
      ...athlete,
      sampleMean:
        athlete.samples.reduce((sum, n) => sum + n, 0) / Math.max(athlete.samples.length, 1),
    })),
  }));
  const teamIndex = new Map(prepared.map((team, index) => [team.id, index]));
  if (input.matchups.some((m) => !teamIndex.has(m.homeTeamId) || !teamIndex.has(m.awayTeamId)))
    return { ...result, reason: 'Matchup participants are unavailable' };
  const expected = new Map<string, (number | null)[]>();
  for (const period of periods)
    expected.set(
      period,
      prepared.map((team) => {
        if (
          !team.athletes.length ||
          team.athletes.some(
            (a) => (a.remaining[period] ?? 0) > 0 && (a.mean == null || !Number.isFinite(a.mean)),
          )
        )
          return null;
        return (
          (team.actual[period] ?? 0) +
          team.athletes.reduce((sum, a) => sum + (a.mean ?? 0) * (a.remaining[period] ?? 0), 0)
        );
      }),
    );
  for (const matchup of input.matchups)
    result.matchups[matchup.id] = {
      home:
        matchup.status === 'final'
          ? matchup.homePoints === matchup.awayPoints
            ? 0.5
            : matchup.homePoints > matchup.awayPoints
              ? 1
              : 0
          : null,
      homeProjection:
        matchup.status === 'final'
          ? matchup.homePoints
          : expected.get(String(matchup.period))![teamIndex.get(matchup.homeTeamId)!]!,
      awayProjection:
        matchup.status === 'final'
          ? matchup.awayPoints
          : expected.get(String(matchup.period))![teamIndex.get(matchup.awayTeamId)!]!,
    };
  if (
    prepared.some(
      (team) =>
        team.athletes.length > 40 ||
        (!team.athletes.length && pending.length > 0) ||
        team.athletes.some(
          (athlete) =>
            periods.some((period) => (athlete.remaining[period] ?? 0) > 0) &&
            (athlete.mean == null ||
              !Number.isFinite(athlete.mean) ||
              athlete.samples.length < 5 ||
              athlete.samples.some((n) => !Number.isFinite(n))),
        ),
    )
  )
    return {
      ...result,
      reason:
        'At least five verified games and published projections are required for every remaining starter',
    };
  for (const matchup of input.matchups) result.matchups[matchup.id]!.home = 0;
  const random = randomFor(JSON.stringify(input));
  const playoff = new Array<number>(prepared.length).fill(0);
  for (let run = 0; run < simulations; run++) {
    const scores = new Map<string, number[]>();
    for (const period of periods)
      scores.set(
        period,
        prepared.map((team) => {
          let total = team.actual[period] ?? 0;
          for (const athlete of team.athletes)
            for (let game = 0; game < (athlete.remaining[period] ?? 0); game++)
              total +=
                athlete.mean! +
                athlete.samples[Math.floor(random() * athlete.samples.length)]! -
                athlete.sampleMean;
          return total;
        }),
      );
    const records = prepared.map((_, index) => ({
      index,
      wins: 0,
      ties: 0,
      played: 0,
      points: 0,
      percentage: 0,
      h2h: 0,
    }));
    const outcomes: { home: number; away: number; homeWin: number }[] = [];
    for (const matchup of input.matchups) {
      const home = teamIndex.get(matchup.homeTeamId)!,
        away = teamIndex.get(matchup.awayTeamId)!;
      const homePoints =
        matchup.status === 'final'
          ? matchup.homePoints
          : scores.get(String(matchup.period))![home]!;
      const awayPoints =
        matchup.status === 'final'
          ? matchup.awayPoints
          : scores.get(String(matchup.period))![away]!;
      const homeWin = homePoints === awayPoints ? 0.5 : homePoints > awayPoints ? 1 : 0;
      result.matchups[matchup.id]!.home! += homeWin;
      if (matchup.stage !== 'regular') continue;
      records[home]!.played++;
      records[away]!.played++;
      records[home]!.wins += homeWin === 1 ? 1 : 0;
      records[away]!.wins += homeWin === 0 ? 1 : 0;
      records[home]!.ties += homeWin === 0.5 ? 1 : 0;
      records[away]!.ties += homeWin === 0.5 ? 1 : 0;
      records[home]!.points += homePoints;
      records[away]!.points += awayPoints;
      outcomes.push({ home, away, homeWin });
    }
    for (const record of records)
      record.percentage = record.played ? (record.wins + record.ties / 2) / record.played : 0;
    const tiedGames = new Array<number>(records.length).fill(0);
    for (const outcome of outcomes)
      if (records[outcome.home]!.percentage === records[outcome.away]!.percentage) {
        records[outcome.home]!.h2h += outcome.homeWin;
        records[outcome.away]!.h2h += 1 - outcome.homeWin;
        tiedGames[outcome.home]!++;
        tiedGames[outcome.away]!++;
      }
    for (const record of records) record.h2h /= tiedGames[record.index] || 1;
    records.sort(
      (a, b) =>
        b.percentage - a.percentage ||
        b.h2h - a.h2h ||
        b.points - a.points ||
        prepared[a.index]!.seed - prepared[b.index]!.seed ||
        prepared[a.index]!.id.localeCompare(prepared[b.index]!.id),
    );
    for (const record of records.slice(0, 4)) playoff[record.index]!++;
  }
  for (const [id, matchup] of Object.entries(result.matchups))
    result.matchups[id] = { ...matchup, home: matchup.home! / simulations };
  prepared.forEach((team, index) => {
    result.playoff[team.id] = playoff[index]! / simulations;
  });
  return { ...result, available: true, simulations };
}
