import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  BETA_PERIODS,
  formatFantasyPoints,
  januaryPeriods,
  normalizePositions,
  scoreBetaGame,
  scoreJanuaryGame,
  type JanuaryMode,
  type SportCode,
} from '@brock-fantasy/domain';
import { Card, SectionTitle, useUiStyles } from './ui';
import { gameTime } from '@/lib/player-format';

interface GameLog {
  game_id: string;
  game: { starts_at: string; status: string };
  scored: number | null;
  complete: boolean;
  stats: Record<string, number | null>;
}
export function AthleteWeeklyLog({
  logs,
  baseline,
  positions,
  sport,
  januaryMode,
  januaryRuleVersion,
}: {
  logs: readonly GameLog[];
  baseline: number | null;
  positions: readonly string[];
  sport: SportCode;
  januaryMode?: JanuaryMode | undefined;
  januaryRuleVersion?: string | undefined;
}) {
  const ui = useUiStyles();
  const [openWeeks, setOpenWeeks] = useState<Set<string>>(new Set());
  const [openGame, setOpenGame] = useState<string | null>(null);
  const periods = useMemo(
    () => (januaryMode ? januaryPeriods(januaryMode, januaryRuleVersion) : BETA_PERIODS),
    [januaryMode, januaryRuleVersion],
  );
  const normalPositions = useMemo(
    () => normalizePositions(sport, positions.join('/')),
    [sport, positions],
  );
  const scoredLogs = useMemo(
    () =>
      januaryMode
        ? logs.map((line) => {
            const score = scoreJanuaryGame(sport, normalPositions, line.stats);
            return {
              ...line,
              scored: score.complete ? score.total : null,
              complete: score.complete,
            };
          })
        : logs,
    [logs, januaryMode, sport, normalPositions],
  );
  const groups = useMemo(() => {
    const grouped = new Map<string, { label: string; games: GameLog[] }>();
    for (const line of scoredLogs) {
      const date = Date.parse(line.game.starts_at);
      const period = periods.find(
        (p) => date >= Date.parse(p.startsAt) && date < Date.parse(p.endsAt),
      );
      const before = date < Date.parse(periods[0]!.startsAt);
      const key = period ? String(period.number) : before ? 'first-half' : 'after';
      if (!grouped.has(key))
        grouped.set(key, {
          label: period
            ? `Week ${period.number}`
            : januaryMode && before
              ? '1st Half'
              : januaryMode
                ? 'After competition'
                : 'Outside fantasy scoring weeks',
          games: [],
        });
      grouped.get(key)!.games.push(line);
    }
    return grouped;
  }, [scoredLogs, periods]);
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle
        title="Weekly game log"
        detail="Expand a week, then select a game for its scoring breakdown"
      />
      {[...groups].map(([key, group]) => {
        const activeGames = group.games.filter(
          (g) => !['cancelled', 'postponed'].includes(g.game.status),
        );
        const points = activeGames.reduce((sum, g) => sum + (g.scored ?? 0), 0);
        const projection = baseline == null ? null : baseline * activeGames.length;
        const expanded = openWeeks.has(key);
        return (
          <Card key={key} style={{ padding: 14, gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() =>
                setOpenWeeks((current) => {
                  const next = new Set(current);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                })
              }
              style={{
                minHeight: 44,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <Text style={[ui.title, { flex: 1 }]}>
                {expanded ? '−' : '+'} {group.label}
              </Text>
              <Text style={ui.label}>Score {formatFantasyPoints(points)}</Text>
              <Text style={ui.body}>
                Projected {projection == null ? '—' : formatFantasyPoints(projection)}
              </Text>
            </Pressable>
            {expanded
              ? [...group.games]
                  .sort((a, b) => a.game.starts_at.localeCompare(b.game.starts_at))
                  .map((line) => {
                    const selected = openGame === line.game_id;
                    const stats: Record<string, number | null> = { ...line.stats };
                    if (sport === 'volleyball') {
                      const errorKeys = [
                        'attack_errors',
                        'service_errors',
                        'reception_errors',
                        ...(januaryMode ? [] : ['setting_errors']),
                        'blocking_errors',
                        'ball_handling_errors',
                      ];
                      const recorded = errorKeys.filter((k) => stats[k] != null);
                      if (recorded.length)
                        stats.errors = recorded.reduce((sum, k) => sum + (stats[k] ?? 0), 0);
                      for (const error of errorKeys) delete stats[error];
                    }
                    const breakdown = januaryMode
                      ? scoreJanuaryGame(sport, normalPositions, line.stats)
                      : scoreBetaGame(sport, normalPositions, line.stats);
                    return (
                      <View key={line.game_id} style={{ gap: 12, paddingVertical: 8 }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded: selected }}
                          onPress={() => setOpenGame(selected ? null : line.game_id)}
                          style={{
                            minHeight: 44,
                            flexDirection: 'row',
                            gap: 12,
                            alignItems: 'center',
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={ui.label}>{gameTime(line.game.starts_at)}</Text>
                            <Text style={ui.body}>
                              {line.game.status} · {selected ? 'Hide' : 'View'} game details
                            </Text>
                          </View>
                          <Text style={ui.title}>
                            {line.complete && line.scored != null
                              ? formatFantasyPoints(line.scored)
                              : line.game.status === 'cancelled' || line.game.status === 'postponed'
                                ? line.game.status
                                : baseline == null
                                  ? 'Pending'
                                  : `${formatFantasyPoints(baseline)} proj`}
                          </Text>
                        </Pressable>
                        {selected ? (
                          <>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                              {Object.entries(stats)
                                .filter(([, value]) => value != null)
                                .map(([stat, value]) => (
                                  <View key={stat} style={{ minWidth: 85, gap: 4 }}>
                                    <Text
                                      style={[
                                        ui.body,
                                        { fontSize: 10, textTransform: 'capitalize' },
                                      ]}
                                    >
                                      {stat.replaceAll('_', ' ')}
                                    </Text>
                                    <Text style={ui.title}>{value}</Text>
                                  </View>
                                ))}
                            </View>
                            <Text style={ui.label}>
                              Scoring breakdown ·{' '}
                              {januaryMode ? 'January rules' : 'Current scoring rules'}
                            </Text>
                            {breakdown.breakdown.map((item) => (
                              <View
                                key={item.key}
                                style={{
                                  flexDirection: 'row',
                                  justifyContent: 'space-between',
                                  gap: 12,
                                }}
                              >
                                <Text style={ui.body}>
                                  {item.key.replaceAll('_', ' ')} · {item.value} × {item.weight}
                                </Text>
                                <Text style={ui.label}>{formatFantasyPoints(item.points)}</Text>
                              </View>
                            ))}
                            {!breakdown.complete ? (
                              <Text style={ui.body}>Some statistics are pending verification</Text>
                            ) : null}
                          </>
                        ) : null}
                      </View>
                    );
                  })
              : null}
          </Card>
        );
      })}
    </View>
  );
}
