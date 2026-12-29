import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ActionButton, Card, ErrorState, LoadingState, SectionTitle, useUiStyles } from './ui';
import { AdminSelect, AdminPanel } from './admin-ui';
import { PlayerListRow } from './player-list-row';
import { useLeague } from '@/hooks/use-league';
import { useTransactions, type RosterAsset } from '@/hooks/use-transactions';
import { usePlayerInsights } from '@/hooks/use-player-insights';
import { useSession } from '@/providers/session-provider';
import { betaCommand } from '@/lib/web-api';
import { newCommandKey } from '@/lib/command-key';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/providers/theme-provider';
import { programNames } from '@/lib/player-program';
import { useParticipation } from '@/hooks/use-participation';

const GROUPS = [
  { value: 'all', label: 'All position groups' },
  { value: 'F', label: 'Hockey forwards' },
  { value: 'DG', label: 'Defence / goalie' },
  { value: 'BC', label: 'Backcourt' },
  { value: 'FC', label: 'Frontcourt' },
  { value: 'HT', label: 'Hitters' },
  { value: 'LS', label: 'Libero / setter' },
];
type Flow =
  | {
      kind: 'trade';
      teamId: string;
      requested: string[];
      offered: string[];
      step: number;
      expiresAt: string;
    }
  | { kind: 'pickup'; incoming: string; outgoing: string; waiver: boolean; step: number };
export function LeaguePlayers({
  leagueId,
  initialSearch = '',
}: {
  leagueId: string;
  initialSearch?: string;
}) {
  const ui = useUiStyles(),
    colors = useThemeColors();
  const { readScope } = useSession();
  const participation = useParticipation();
  const excludedPrograms = new Set<string>(participation.participation?.programs ?? []);
  const league = useLeague(leagueId, undefined, 'players');
  const insights = usePlayerInsights(league.league?.playerPoolId);
  const transactions = useTransactions({
    leagueId,
    myTeamId: league.myTeamId,
    competitionId: league.league?.competitionId,
    ...(league.league?.playerPoolId ? { playerPoolId: league.league.playerPoolId } : {}),
    rulesetId: league.league?.rulesetId,
  });
  const [search, setSearch] = useState(initialSearch),
    [position, setPosition] = useState('all'),
    [program, setProgram] = useState('all'),
    [status, setStatus] = useState('all');
  const [sort, setSort] = useState('name'),
    [period, setPeriod] = useState('season');
  const [view, setView] = useState('players');
  const [weekData, setWeekData] = useState<{
    scope: object;
    period: string;
    values: Record<string, { points: number | null; projection: number | null }>;
  } | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null),
    [message, setMessage] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const pending = useRef(false),
    attempt = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (period !== 'season' && league.league?.playerPoolId && supabase)
      void supabase
        .rpc('get_player_period_metrics', {
          p_pool_id: league.league.playerPoolId,
          p_week: Number(period),
        })
        .then((result) => {
          if (active) {
            if (result.error) setMessage(result.error.message);
            else
              setWeekData({
                scope: readScope,
                period,
                values: result.data as Record<
                  string,
                  { points: number | null; projection: number | null }
                >,
              });
          }
        });
    return () => {
      active = false;
    };
  }, [period, league.league?.playerPoolId, readScope]);
  const assets = useMemo(
    () => new Map(transactions.rosterAssets.map((a) => [a.id, a])),
    [transactions.rosterAssets],
  );
  const mine = transactions.rosterAssets.filter((a) => a.fantasyTeamId === league.myTeamId);
  const teamNames = useMemo(() => new Map(league.teams.map((t) => [t.id, t.name])), [league.teams]);
  const catalog = useMemo(
    () => new Map([...transactions.freeAgents, ...transactions.rosterAssets].map((a) => [a.id, a])),
    [transactions.freeAgents, transactions.rosterAssets],
  );
  const metrics = (id: string) => {
    const player = insights.byId.get(id);
    if (period === 'season')
      return {
        points: player?.seasonPoints ?? null,
        projection: player?.seasonProjection ?? null,
        adp: player?.adp ?? null,
      };
    const metric =
      weekData?.scope === readScope && weekData.period === period ? weekData.values[id] : null;
    return {
      points: metric?.points ?? null,
      projection: metric?.projection ?? null,
      adp: player?.adp ?? null,
    };
  };
  const rows = [...catalog.values()]
    .filter((a) => {
      const owner = assets.get(a.id),
        player = insights.byId.get(a.id),
        positions = player?.positions ?? [a.position];
      return (
        !excludedPrograms.has(
          player?.programCode ?? (typeof a.bio.program === 'string' ? a.bio.program : ''),
        ) &&
        a.displayName.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
        (program === 'all' || player?.programCode === program || a.bio.program === program) &&
        (status === 'all' ||
          (status === 'free' && !owner) ||
          (status === 'tradeable' && owner && owner.fantasyTeamId !== league.myTeamId)) &&
        (position === 'all' ||
          positions.some((p) =>
            position === 'DG'
              ? ['D', 'G'].includes(p)
              : position === 'LS'
                ? ['L', 'S'].includes(p)
                : p === position,
          ))
      );
    })
    .sort((a, b) => {
      if (sort === 'name') return a.displayName.localeCompare(b.displayName);
      const left = metrics(a.id)[
          sort === 'stats' ? 'points' : sort === 'projections' ? 'projection' : 'adp'
        ],
        right = metrics(b.id)[
          sort === 'stats' ? 'points' : sort === 'projections' ? 'projection' : 'adp'
        ];
      return left == null
        ? right == null
          ? a.displayName.localeCompare(b.displayName)
          : 1
        : right == null
          ? -1
          : sort === 'adp'
            ? left - right
            : right - left;
    });
  const invoke = async (command: string, payload: Record<string, unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage(null);
    const signature = JSON.stringify([command, payload]);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newCommandKey() };
    try {
      const result = await betaCommand(command, {
        ...payload,
        p_idempotency_key: attempt.current.key,
      });
      if (result.error) setMessage(result.error);
      else {
        setMessage('Your request was confirmed');
        setFlow(null);
        attempt.current = null;
        await Promise.all([transactions.reload(), league.reload()]);
      }
    } catch {
      setMessage('Confirmation is unavailable. Retry to safely confirm the same request.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const start = (athleteId: string) => {
    if (!participation.participation) return;
    const owner = assets.get(athleteId);
    setMessage(null);
    setFlow(
      owner
        ? {
            kind: 'trade',
            teamId: owner.fantasyTeamId,
            requested: [athleteId],
            offered: [],
            step: 1,
            expiresAt: new Date(Date.now() + 2 * 86400000).toISOString(),
          }
        : {
            kind: 'pickup',
            incoming: athleteId,
            outgoing: '',
            waiver: !transactions.freeAgentsEnabled,
            step: 2,
          },
    );
  };
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
  const choices = (
    list: readonly RosterAsset[],
    selected: string[],
    change: (id: string) => void,
  ) => (
    <View style={{ gap: 4 }}>
      {list.map((a) => (
        <Pressable
          key={a.id}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected.includes(a.id) }}
          aria-checked={selected.includes(a.id)}
          onPress={() => change(a.id)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <Text style={ui.label}>{selected.includes(a.id) ? '☑' : '☐'}</Text>
          <Text style={ui.body}>
            {a.displayName} · {a.position}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  if (league.loading || participation.loading || (transactions.loading && !catalog.size))
    return <LoadingState label="Loading league players" rows={4} />;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[
          ['players', 'Players'],
          [
            'claims',
            `My Claims (${transactions.claims.filter((c) => c.status === 'pending').length})`,
          ],
          [
            'trades',
            `My Trades (${transactions.trades.filter((t) => t.status === 'proposed' && [t.proposingTeamId, t.receivingTeamId].includes(league.myTeamId ?? '')).length})`,
          ],
        ].map(([value, label]) => (
          <ActionButton
            key={value}
            label={label!}
            variant={view === value ? 'primary' : 'secondary'}
            onPress={() => setView(value!)}
          />
        ))}
      </View>
      {participation.error ? (
        <ErrorState message={participation.error} onRetry={() => void participation.reload()} />
      ) : null}
      {view === 'players' ? (
        <>
          <TextInput
            accessibilityLabel="Search league players"
            placeholder="Search athletes"
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={setSearch}
            style={ui.input}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[
              { label: 'Position groups', value: position, options: GROUPS, change: setPosition },
              {
                label: 'Programs',
                value: program,
                options: [
                  { value: 'all', label: 'All programs' },
                  ...Object.entries(programNames).map(([value, label]) => ({ value, label })),
                ],
                change: setProgram,
              },
              {
                label: 'Player status',
                value: status,
                options: [
                  { value: 'all', label: 'All' },
                  { value: 'free', label: 'Free Agent' },
                  { value: 'tradeable', label: 'Tradeable' },
                ],
                change: setStatus,
              },
              {
                label: 'Sort by',
                value: sort,
                options: [
                  { value: 'name', label: 'Name' },
                  { value: 'stats', label: 'Stats' },
                  { value: 'projections', label: 'Projections' },
                  { value: 'adp', label: 'ADP' },
                ],
                change: setSort,
              },
              {
                label: 'Stats / projection period',
                value: period,
                options: [
                  { value: 'season', label: 'Season' },
                  ...Array.from({ length: 10 }, (_, i) => ({
                    value: String(i + 1),
                    label: `Week ${i + 1}`,
                  })),
                ],
                change: setPeriod,
              },
            ].map((control) => (
              <View key={control.label} style={{ flex: 1, minWidth: 150 }}>
                <AdminSelect
                  compact
                  label={control.label}
                  value={control.value}
                  options={control.options}
                  onChange={control.change}
                />
              </View>
            ))}
          </View>
          <Card style={{ padding: 12 }}>
            <View style={{ flexDirection: 'row', gap: 12, paddingBottom: 10 }}>
              <Text style={[ui.label, { flex: 1 }]}>Athlete · {rows.length} shown</Text>
              <Text style={[ui.label, { width: 65, textAlign: 'right' }]}>Stats</Text>
              <Text style={[ui.label, { width: 65, textAlign: 'right' }]}>Proj</Text>
              <Text style={[ui.label, { width: 45, textAlign: 'right' }]}>ADP</Text>
            </View>
            {rows.map((a) => {
              const player = insights.byId.get(a.id),
                owner = assets.get(a.id),
                values = metrics(a.id);
              return (
                <PlayerListRow
                  key={a.id}
                  id={a.id}
                  name={a.displayName}
                  bio={a.bio}
                  leagueId={leagueId}
                  detail={`${(player?.positions ?? [a.position]).join('/')} · ${owner ? teamNames.get(owner.fantasyTeamId) : 'Free Agent'}`}
                  points={values.points}
                  projection={values.projection}
                  adp={values.adp}
                >
                  {owner?.fantasyTeamId !== league.myTeamId ? (
                    <ActionButton
                      label={owner ? 'Trade' : 'Select'}
                      variant="secondary"
                      disabled={
                        !participation.participation ||
                        (owner
                          ? !transactions.tradesEnabled
                          : !transactions.freeAgentsEnabled && !transactions.waiversEnabled)
                      }
                      onPress={() => start(a.id)}
                    />
                  ) : null}
                </PlayerListRow>
              );
            })}
          </Card>
        </>
      ) : null}
      {flow ? (
        <AdminPanel
          title={flow.kind === 'trade' ? 'Trade proposal' : 'Add player'}
          open
          onClose={() => {
            if (!busy) setFlow(null);
          }}
          footer={
            <View style={{ gap: 10 }}>
              {flow.step === 1 && flow.kind === 'trade' ? (
                <ActionButton
                  label="Continue to your roster"
                  disabled={!flow.requested.length}
                  onPress={() => setFlow({ ...flow, step: 2 })}
                />
              ) : null}
              {flow.step === 2 ? (
                flow.kind === 'trade' ? (
                  <ActionButton
                    label="Review trade"
                    disabled={!flow.offered.length}
                    onPress={() => setFlow({ ...flow, step: 3 })}
                  />
                ) : (
                  <ActionButton
                    label="Review pickup"
                    disabled={mine.length >= 10 && !flow.outgoing}
                    onPress={() => setFlow({ ...flow, step: 3 })}
                  />
                )
              ) : null}
              {flow.step === 3 ? (
                flow.kind === 'trade' ? (
                  <ActionButton
                    label="Confirm trade request"
                    loading={busy}
                    disabled={busy}
                    onPress={() =>
                      void invoke('propose_trade', {
                        p_proposing_team_id: league.myTeamId,
                        p_receiving_team_id: flow.teamId,
                        p_offered_athlete_ids: flow.offered,
                        p_requested_athlete_ids: flow.requested,
                        p_expires_at: flow.expiresAt,
                      })
                    }
                  />
                ) : (
                  <ActionButton
                    label={flow.waiver ? 'Confirm waiver request' : 'Confirm pickup'}
                    loading={busy}
                    disabled={busy}
                    onPress={() =>
                      void invoke(flow.waiver ? 'request_waiver' : 'add_free_agent', {
                        p_fantasy_team_id: league.myTeamId,
                        p_athlete_in_id: flow.incoming,
                        p_athlete_out_id: flow.outgoing || null,
                      })
                    }
                  />
                )
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {flow.step > 1 ? (
                  <ActionButton
                    label="Back"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => setFlow({ ...flow, step: flow.step - 1 })}
                  />
                ) : null}
                <ActionButton
                  label="Cancel request"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => setFlow(null)}
                />
              </View>
            </View>
          }
        >
          <SectionTitle
            title={`${flow.kind === 'trade' ? 'Trade proposal' : 'Free agent pickup'} · Step ${flow.step} of 3`}
          />
          {flow.kind === 'trade' && flow.step === 1 ? (
            <>
              <Text style={ui.body}>
                Choose the athletes you want from {teamNames.get(flow.teamId)}
              </Text>
              {choices(
                transactions.rosterAssets.filter(
                  (a) =>
                    a.fantasyTeamId === flow.teamId &&
                    !excludedPrograms.has(
                      insights.byId.get(a.id)?.programCode ??
                        (typeof a.bio.program === 'string' ? a.bio.program : ''),
                    ),
                ),
                flow.requested,
                (id) =>
                  setFlow((current) =>
                    current?.kind === 'trade'
                      ? { ...current, requested: toggle(current.requested, id) }
                      : current,
                  ),
              )}
            </>
          ) : null}
          {flow.step === 2 ? (
            flow.kind === 'trade' ? (
              <>
                <Text style={ui.body}>Choose athletes to offer from your roster</Text>
                {choices(mine, flow.offered, (id) =>
                  setFlow((current) =>
                    current?.kind === 'trade'
                      ? { ...current, offered: toggle(current.offered, id) }
                      : current,
                  ),
                )}
              </>
            ) : (
              <>
                <Text style={ui.body}>
                  Add {catalog.get(flow.incoming)?.displayName}.{' '}
                  {mine.length >= 10
                    ? 'Choose the athlete to drop.'
                    : 'Choose an optional athlete to drop.'}
                </Text>
                <AdminSelect
                  label="Your roster · outgoing athlete"
                  value={flow.outgoing}
                  options={[
                    { value: '', label: 'No drop' },
                    ...mine.map((a) => ({
                      value: a.id,
                      label: `${a.displayName} · ${a.position}`,
                    })),
                  ]}
                  onChange={(outgoing) => setFlow({ ...flow, outgoing })}
                />
                <AdminSelect
                  label="Acquisition"
                  value={flow.waiver ? 'waiver' : 'add'}
                  options={[
                    ...(transactions.freeAgentsEnabled
                      ? [{ value: 'add', label: 'Immediate pickup' }]
                      : []),
                    ...(transactions.waiversEnabled
                      ? [{ value: 'waiver', label: 'Waiver claim' }]
                      : []),
                  ]}
                  onChange={(value) => setFlow({ ...flow, waiver: value === 'waiver' })}
                />
              </>
            )
          ) : null}
          {flow.step === 3 ? (
            <>
              <Text style={ui.title}>Confirm your request</Text>
              {flow.kind === 'trade' ? (
                <>
                  <Text style={ui.body}>
                    You offer: {flow.offered.map((id) => catalog.get(id)?.displayName).join(', ')}
                  </Text>
                  <Text style={ui.body}>
                    You receive:{' '}
                    {flow.requested.map((id) => catalog.get(id)?.displayName).join(', ')}
                  </Text>
                  <Text style={ui.body}>
                    Your roster after acceptance:{' '}
                    {mine
                      .filter((a) => !flow.offered.includes(a.id))
                      .map((a) => a.displayName)
                      .concat(flow.requested.map((id) => catalog.get(id)?.displayName ?? ''))
                      .join(', ')}
                  </Text>
                  <Text style={ui.body}>
                    {teamNames.get(flow.teamId)} receives your offered athletes and retains their
                    other selections. Both rosters are checked again before execution.
                  </Text>
                </>
              ) : (
                <>
                  <Text style={ui.body}>
                    Add {catalog.get(flow.incoming)?.displayName}
                    {flow.outgoing ? ` · Drop ${catalog.get(flow.outgoing)?.displayName}` : ''}
                  </Text>
                  <Text style={ui.body}>
                    {flow.waiver
                      ? 'The claim does not change your roster until it succeeds.'
                      : 'This pickup applies immediately if the athlete is available and your roster remains legal.'}
                  </Text>
                </>
              )}
            </>
          ) : null}
        </AdminPanel>
      ) : null}
      {view === 'claims' ? (
        <Card>
          <SectionTitle title="My Claims" />
          {transactions.claims.map((claim) => (
            <View key={claim.id} style={{ gap: 6, paddingVertical: 12 }}>
              <Text style={ui.label}>
                {catalog.get(claim.athlete_in_id)?.displayName ?? 'Athlete'} · {claim.status}
              </Text>
              <Text style={ui.body}>
                {claim.athlete_out_id
                  ? `Conditional drop: ${catalog.get(claim.athlete_out_id)?.displayName}`
                  : ''}{' '}
                · Processes{' '}
                {new Date(claim.process_after).toLocaleString('en-CA', {
                  timeZone: 'America/Toronto',
                })}
              </Text>
              {claim.outcome_reason ? <Text style={ui.body}>{claim.outcome_reason}</Text> : null}
            </View>
          ))}
          {!transactions.claims.length ? (
            <Text style={ui.body}>No waiver claims submitted</Text>
          ) : null}
        </Card>
      ) : null}
      {view === 'trades' ? (
        <View style={{ gap: 14 }}>
          {['Incoming proposals', 'Outgoing proposals', 'League trade review'].map(
            (title, index) => (
              <Card key={title}>
                <SectionTitle title={title} />
                {transactions.trades
                  .filter((t) =>
                    index === 0
                      ? t.receivingTeamId === league.myTeamId
                      : index === 1
                        ? t.proposingTeamId === league.myTeamId
                        : t.executionStatus === 'review',
                  )
                  .map((trade) => (
                    <View key={trade.id} style={{ gap: 8, paddingVertical: 12 }}>
                      <Text style={ui.label}>
                        {teamNames.get(trade.proposingTeamId)} →{' '}
                        {teamNames.get(trade.receivingTeamId)} · {trade.status} ·{' '}
                        {trade.executionStatus}
                      </Text>
                      <Text style={ui.body}>
                        {trade.items
                          .map((item) => catalog.get(item.athleteId)?.displayName ?? 'Athlete')
                          .join(' · ')}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {trade.status === 'proposed' &&
                        trade.receivingTeamId === league.myTeamId ? (
                          <>
                            <ActionButton
                              label="Accept trade"
                              disabled={busy}
                              onPress={() =>
                                void invoke('respond_to_trade', {
                                  p_trade_id: trade.id,
                                  p_accept: true,
                                })
                              }
                            />
                            <ActionButton
                              label="Reject trade"
                              variant="secondary"
                              disabled={busy}
                              onPress={() =>
                                void invoke('respond_to_trade', {
                                  p_trade_id: trade.id,
                                  p_accept: false,
                                })
                              }
                            />
                          </>
                        ) : null}
                        {trade.status === 'proposed' &&
                        trade.proposingTeamId === league.myTeamId ? (
                          <ActionButton
                            label="Cancel trade"
                            variant="secondary"
                            disabled={busy}
                            onPress={() => void invoke('cancel_trade', { p_trade_id: trade.id })}
                          />
                        ) : null}
                        {trade.executionStatus === 'review' ? (
                          <ActionButton
                            label="Vote to veto"
                            variant="secondary"
                            disabled={busy}
                            onPress={() => void invoke('vote_trade', { p_trade_id: trade.id })}
                          />
                        ) : null}
                      </View>
                    </View>
                  ))}
              </Card>
            ),
          )}
        </View>
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={ui.body}>
          {message}
        </Text>
      ) : null}
      {transactions.error || league.error ? (
        <ErrorState
          message={transactions.error ?? league.error!}
          onRetry={() => void transactions.reload()}
        />
      ) : null}
    </View>
  );
}
