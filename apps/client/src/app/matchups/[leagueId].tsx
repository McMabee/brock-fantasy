import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { WorkspaceFrame as AppShell, useWorkspaceEmbedded } from '@/components/workspace-frame';
import { ActionButton, Card, ErrorState, LoadingState, useUiStyles } from '@/components/ui';
import { BroadcastScoreboard } from '@/components/broadcast-scoreboard';
import { useLeague } from '@/hooks/use-league';
import { useLeagueProbabilities } from '@/hooks/use-league-probabilities';
import { useMatchupClock } from '@/hooks/use-matchup-clock';
import { useRequireUser } from '@/hooks/use-route-access';
import { useResponsiveDimensions } from '@/hooks/use-responsive-dimensions';
import { useSession } from '@/providers/session-provider';
import { supabase } from '@/lib/supabase';
import { selectMyMatchup } from '@/lib/matchup-selection';
import { rosterSlotLabel } from '@/lib/roster-guide';
import { PressableLink } from '@/components/pressable-link';
import { AdminSelect } from '@/components/admin-ui';

interface Detail {
  teams: {
    id: string;
    name: string;
    roster: { athlete_id: string; name: string; slot: string; status: string }[];
    contributors: { athlete_id: string; name: string; points: number; games: number }[];
  }[];
}
interface Metric {
  gameProjection: number | null;
  weekProjection: number | null;
  nextOpponent: string | null;
  nextAt: string | null;
}
export default function MatchupsScreen() {
  useRequireUser();
  const {
    leagueId: routedId,
    id,
    matchupId,
  } = useLocalSearchParams<{ leagueId?: string; id?: string; matchupId?: string }>();
  const leagueId = routedId ?? id ?? '';
  const data = useLeague(leagueId, undefined, 'matchup');
  const { readScope } = useSession();
  const now = useMatchupClock(data.matchups);
  const [selected, setSelected] = useState(matchupId ?? '');
  const [week, setWeek] = useState<number>();
  const [retry, setRetry] = useState(0);
  const defaultMatchup = selectMyMatchup(data.matchups, data.myTeamId, now);
  const current =
    data.matchups.find((m) => m.id === selected && (week == null || m.period === week)) ??
    data.matchups.find(
      (m) =>
        m.period === week && (m.homeTeamId === data.myTeamId || m.awayTeamId === data.myTeamId),
    ) ??
    data.matchups.find((m) => m.period === week) ??
    defaultMatchup;
  const [state, setState] = useState<{
    scope: object;
    id: string;
    detail: Detail | null;
    metrics: Record<string, Metric>;
    error: string | null;
  } | null>(null);
  const forecast = useLeagueProbabilities(leagueId, data.league?.stateVersion);
  const { width } = useResponsiveDimensions();
  const embedded = useWorkspaceEmbedded();
  const ui = useUiStyles();
  useEffect(() => {
    let active = true;
    if (current && supabase)
      void (async () => {
        try {
          const [detail, metrics] = await Promise.all([
            supabase.rpc('get_matchup_detail', { p_league_id: leagueId, p_matchup_id: current.id }),
            supabase.rpc('get_matchup_player_metrics', {
              p_league_id: leagueId,
              p_matchup_id: current.id,
            }),
          ]);
          if (active)
            setState({
              scope: readScope,
              id: current.id,
              detail: detail.error ? null : (detail.data as Detail),
              metrics: metrics.error ? {} : (metrics.data as Record<string, Metric>),
              error: detail.error?.message ?? metrics.error?.message ?? null,
            });
        } catch {
          if (active)
            setState({
              scope: readScope,
              id: current.id,
              detail: null,
              metrics: {},
              error: 'Matchup details could not load',
            });
        }
      })();
    return () => {
      active = false;
    };
  }, [current?.id, current?.homePoints, current?.awayPoints, leagueId, readScope, retry]);
  const names = useMemo(
    () => new Map(data.teams.map((team) => [team.id, team.name])),
    [data.teams],
  );
  const weeks = [...new Set(data.matchups.map((m) => m.period))].sort((a, b) => a - b);
  const visible = state?.scope === readScope && state.id === current?.id ? state : null;
  const estimate = current ? forecast?.matchups[current.id] : null;
  return (
    <AppShell title="Matchup">
      <View style={{ gap: 10 }}>
        {!embedded ? (
          <ActionButton
            label="Back to league"
            href={`/league/${leagueId}?tab=matchup`}
            variant="secondary"
          />
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <View style={{ width: 150 }}>
            <AdminSelect
              compact
              hideLabel
              label="Matchup week"
              value={String(current?.period ?? week ?? '')}
              options={weeks.map((number) => ({ value: String(number), label: `Week ${number}` }))}
              onChange={(number) => {
                setWeek(Number(number));
                setSelected('');
              }}
            />
          </View>
          {current
            ? data.matchups
                .filter((m) => m.period === current.period)
                .map((m) => (
                  <View key={m.id} style={{ flex: 1, minWidth: 160 }}>
                    <ActionButton
                      label={`${names.get(m.homeTeamId)} ${formatFantasyPoints(m.homePoints)} · ${names.get(m.awayTeamId)} ${formatFantasyPoints(m.awayPoints)}`}
                      variant={m.id === current.id ? 'primary' : 'secondary'}
                      onPress={() => setSelected(m.id)}
                    />
                  </View>
                ))
            : null}
        </View>
        {current ? (
          <>
            <BroadcastScoreboard
              compact={embedded}
              status={current.status}
              home={names.get(current.homeTeamId) ?? 'Home'}
              away={names.get(current.awayTeamId) ?? 'Away'}
              homePoints={current.homePoints}
              awayPoints={current.awayPoints}
              label={`Week ${current.period} · ${current.status}`}
              probability={estimate?.home ?? null}
              homeProjection={estimate?.homeProjection}
              awayProjection={estimate?.awayProjection}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text style={ui.label}>
                Week projection {estimate ? formatFantasyPoints(estimate.homeProjection) : '—'}
              </Text>
              <Text style={[ui.body, { fontSize: 11, flex: 1, textAlign: 'center' }]}>
                {forecast?.available
                  ? 'Estimated win chance · Published projections and historical game variability'
                  : (forecast?.reason ?? 'Calculating estimates…')}
              </Text>
              <Text style={ui.label}>
                {estimate ? formatFantasyPoints(estimate.awayProjection) : '—'} projected
              </Text>
            </View>
            {!visible ? (
              <LoadingState label="Loading matchup rosters" rows={3} />
            ) : visible.error ? (
              <ErrorState message={visible.error} onRetry={() => setRetry((n) => n + 1)} />
            ) : (
              <View style={{ flexDirection: width >= 900 ? 'row' : 'column', gap: 14 }}>
                {[...(visible.detail?.teams ?? [])]
                  .sort((a, b) =>
                    a.id === current.homeTeamId ? -1 : b.id === current.homeTeamId ? 1 : 0,
                  )
                  .map((team) => {
                    const contributions = new Map(
                      team.contributors.map((row) => [row.athlete_id, row]),
                    );
                    const rosterIds = new Set(team.roster.map((row) => row.athlete_id));
                    return (
                      <Card key={team.id} style={{ flex: 1, minWidth: 0, padding: 12, gap: 2 }}>
                        <Text style={ui.title}>{team.name}</Text>
                        {[...team.roster]
                          .sort(
                            (a, b) => Number(a.status === 'bench') - Number(b.status === 'bench'),
                          )
                          .map((row) => {
                            const metric = visible.metrics[row.athlete_id];
                            return (
                              <View
                                key={row.athlete_id}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 8,
                                  paddingVertical: 3,
                                  borderBottomWidth: 1,
                                  borderBottomColor: 'rgba(128,128,128,.16)',
                                }}
                              >
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <PressableLink
                                    href={{
                                      pathname: '/players/[id]',
                                      params: { id: row.athlete_id, leagueId },
                                    }}
                                    style={{ minHeight: 24, justifyContent: 'center' }}
                                  >
                                    <Text style={ui.label}>{row.name}</Text>
                                  </PressableLink>
                                  {row.status !== 'bench' ? (
                                    <Text style={[ui.body, { fontSize: 10, lineHeight: 15 }]}>
                                      {rosterSlotLabel(
                                        row.slot,
                                        data.league?.rosterFormat === 'varsity',
                                      )}{' '}
                                      ·{' '}
                                      {metric?.nextOpponent
                                        ? `Next ${metric.nextOpponent} · Game ${formatFantasyPoints(metric.gameProjection)} projected`
                                        : row.status === 'bench'
                                          ? 'Bench · Games do not score'
                                          : 'No remaining game this week'}
                                    </Text>
                                  ) : null}
                                </View>
                                <View
                                  style={{
                                    alignItems: row.status === 'bench' ? 'center' : 'flex-end',
                                    flexDirection: row.status === 'bench' ? 'row' : 'column',
                                    gap: row.status === 'bench' ? 8 : 0,
                                  }}
                                >
                                  <Text style={[ui.title, { fontSize: 18, lineHeight: 22 }]}>
                                    {formatFantasyPoints(
                                      contributions.get(row.athlete_id)?.points ?? 0,
                                    )}
                                  </Text>
                                  {row.status !== 'bench' ? (
                                    <Text style={[ui.body, { fontSize: 10, lineHeight: 14 }]}>
                                      Proj{' '}
                                      {metric?.weekProjection == null
                                        ? '—'
                                        : formatFantasyPoints(metric.weekProjection)}
                                    </Text>
                                  ) : (
                                    <Text style={[ui.body, { fontSize: 10, lineHeight: 14 }]}>
                                      Bench
                                    </Text>
                                  )}
                                </View>
                              </View>
                            );
                          })}
                        {team.contributors
                          .filter((row) => !rosterIds.has(row.athlete_id))
                          .map((row) => (
                            <Text key={row.athlete_id} style={ui.body}>
                              {row.name} · Earlier contribution {formatFantasyPoints(row.points)}
                            </Text>
                          ))}
                      </Card>
                    );
                  })}
              </View>
            )}
          </>
        ) : (
          <Text style={ui.body}>
            Your matchups appear when the draft and season setup are complete
          </Text>
        )}
      </View>
    </AppShell>
  );
}
