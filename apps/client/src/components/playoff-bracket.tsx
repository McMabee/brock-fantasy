import { Text, View } from 'react-native';
import type { FantasyTeam, MatchupResult, StandingsRow } from '@brock-fantasy/domain';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { Card, SectionTitle, useUiStyles } from './ui';

export function PlayoffBracket({
  leagueId,
  matchups,
  teams,
  standings = [],
}: {
  leagueId: string;
  matchups: readonly MatchupResult[];
  teams: readonly FantasyTeam[];
  standings?: readonly StandingsRow[];
}) {
  const ui = useUiStyles();
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const seeds = new Map(standings.map((row) => [row.fantasyTeamId, row.rank]));
  const projected = !matchups.some((matchup) => matchup.stage && matchup.stage !== 'regular');
  const pairings =
    projected && standings.length >= 4
      ? [
          {
            homeTeamId: standings[0]!.fantasyTeamId,
            awayTeamId: standings[3]!.fantasyTeamId,
            stage: 'semifinal',
          },
          {
            homeTeamId: standings[1]!.fantasyTeamId,
            awayTeamId: standings[2]!.fantasyTeamId,
            stage: 'semifinal',
          },
          ...standings
            .slice(4)
            .filter((_, index) => index % 2 === 0)
            .flatMap((row, index) =>
              standings[5 + index * 2]
                ? [
                    {
                      homeTeamId: row.fantasyTeamId,
                      awayTeamId: standings[5 + index * 2]!.fantasyTeamId,
                      stage: 'placement',
                    },
                  ]
                : [],
            ),
        ].map((pair, index) => ({
          ...pair,
          id: `projected-${index}`,
          homePoints: 0,
          awayPoints: 0,
          status: 'Projected',
        }))
      : matchups;
  const rounds = [
    { title: 'Week 9 · Championship semifinals', stages: ['semifinal'] },
    { title: 'Week 9 · Consolation', stages: ['placement'] },
    { title: 'Week 10 · Final and third place', stages: ['championship', 'third'] },
  ];
  return (
    <View style={{ gap: 16 }} nativeID={`playoffs-${leagueId}`}>
      <SectionTitle title="Playoff bracket" detail="Championship and consolation paths" />
      {projected ? (
        <Text style={ui.body}>
          Projected pairings based on current standings. Official matchups appear after
          regular-season results are finalized.
        </Text>
      ) : null}
      {rounds.map((round) => (
        <Card key={round.title} style={{ gap: 12 }}>
          <Text style={ui.title}>{round.title}</Text>
          {pairings
            .filter((m) => round.stages.includes(m.stage ?? ''))
            .map((m) => (
              <View key={m.id} style={{ gap: 5 }}>
                <Text style={ui.label}>
                  {seeds.get(m.homeTeamId)} {names.get(m.homeTeamId)}
                  {projected ? '' : ` · ${formatFantasyPoints(m.homePoints)}`}
                </Text>
                <Text style={ui.label}>
                  {seeds.get(m.awayTeamId)} {names.get(m.awayTeamId)}
                  {projected ? '' : ` · ${formatFantasyPoints(m.awayPoints)}`}
                </Text>
                <Text style={ui.body}>{m.status}</Text>
              </View>
            ))}
          {!pairings.some((m) => round.stages.includes(m.stage ?? '')) ? (
            <Text style={ui.body}>
              Pairings appear when regular-season results establish the seeds
            </Text>
          ) : null}
        </Card>
      ))}
    </View>
  );
}
