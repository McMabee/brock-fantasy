import { Text, View } from 'react-native';
import type { FantasyTeam, MatchupResult } from '@brock-fantasy/domain';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { Card, SectionTitle, useUiStyles } from './ui';

export function PlayoffBracket({
  leagueId,
  matchups,
  teams,
}: {
  leagueId: string;
  matchups: readonly MatchupResult[];
  teams: readonly FantasyTeam[];
}) {
  const ui = useUiStyles();
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const rounds = [
    { title: 'Week 9 · Championship semifinals', stages: ['semifinal'] },
    { title: 'Week 9 · Consolation', stages: ['placement'] },
    { title: 'Week 10 · Final and third place', stages: ['championship', 'third'] },
  ];
  return (
    <View style={{ gap: 16 }} nativeID={`playoffs-${leagueId}`}>
      <SectionTitle title="Playoff bracket" detail="Championship and consolation paths" />
      {rounds.map((round) => (
        <Card key={round.title} style={{ gap: 12 }}>
          <Text style={ui.title}>{round.title}</Text>
          {matchups
            .filter((m) => round.stages.includes(m.stage ?? ''))
            .map((m) => (
              <View key={m.id} style={{ gap: 5 }}>
                <Text style={ui.label}>
                  {names.get(m.homeTeamId)} · {formatFantasyPoints(m.homePoints)}
                </Text>
                <Text style={ui.label}>
                  {names.get(m.awayTeamId)} · {formatFantasyPoints(m.awayPoints)}
                </Text>
                <Text style={ui.body}>{m.status}</Text>
              </View>
            ))}
          {!matchups.some((m) => round.stages.includes(m.stage ?? '')) ? (
            <Text style={ui.body}>
              Pairings appear when regular-season results establish the seeds
            </Text>
          ) : null}
        </Card>
      ))}
    </View>
  );
}
