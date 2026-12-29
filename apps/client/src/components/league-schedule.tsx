import { useState } from 'react';
import { Text, View } from 'react-native';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import type { LeagueData } from '@/hooks/use-league';
import { AdminSelect } from './admin-ui';
import { Card, useUiStyles } from './ui';
import { useThemeColors } from '@/providers/theme-provider';

export function LeagueSchedule({ data }: { data: LeagueData }) {
  const [selected, setSelected] = useState<string>();
  const ui = useUiStyles();
  const colors = useThemeColors();
  const teamId = data.teams.some((team) => team.id === selected)
    ? selected
    : (data.myTeamId ?? data.teams[0]?.id);
  const names = new Map(data.teams.map((team) => [team.id, team]));
  const rows = data.matchups
    .filter((m) => m.homeTeamId === teamId || m.awayTeamId === teamId)
    .sort((a, b) => a.period - b.period);
  return (
    <View style={{ gap: 12 }}>
      <AdminSelect
        label="Schedule team"
        value={teamId ?? ''}
        options={data.teams.map((team) => ({
          value: team.id,
          label: `${team.name}${team.id === data.myTeamId ? ' · Your team' : ''}`,
        }))}
        onChange={setSelected}
      />
      <Card style={{ padding: 14 }}>
        {rows.length ? (
          rows.map((m) => {
            const home = m.homeTeamId === teamId;
            const own = home ? m.homePoints : m.awayPoints,
              opposing = home ? m.awayPoints : m.homePoints;
            const opponent = names.get(home ? m.awayTeamId : m.homeTeamId);
            const result =
              m.status === 'final'
                ? own === opposing
                  ? 'T'
                  : own > opposing
                    ? 'W'
                    : 'L'
                : m.status === 'active'
                  ? 'In progress'
                  : 'Scheduled';
            return (
              <View
                key={m.id}
                style={{
                  flexDirection: 'row',
                  gap: 12,
                  alignItems: 'center',
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                <Text style={ui.label}>Week {m.period}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={ui.label}>
                    {home ? 'vs' : 'at'} {opponent?.name ?? 'Opponent pending'}
                  </Text>
                  <Text style={ui.body}>{opponent?.ownerName}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={ui.label}>{result}</Text>
                  {m.status !== 'scheduled' ? (
                    <Text style={ui.body}>
                      {formatFantasyPoints(own)} – {formatFantasyPoints(opposing)}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })
        ) : (
          <Text style={ui.body}>Your schedule appears after the draft completes</Text>
        )}
      </Card>
    </View>
  );
}
