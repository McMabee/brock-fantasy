import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import {
  eligibleJanuaryCaptains,
  formatFantasyPoints,
  JANUARY_SLOT_POSITIONS,
  januarySlotLimits,
  januaryWeekLabel,
  validateJanuaryRoster,
  type JanuaryMode,
  type JanuarySelection,
} from '@brock-fantasy/domain';
import {
  ActionButton,
  Card,
  Disclosure,
  EmptyState,
  ErrorState,
  LoadingState,
  useUiStyles,
} from './ui';
import { AdminSelect } from './admin-ui';
import { useJanuaryLeague } from '@/hooks/use-january-league';
import { betaCommand } from '@/lib/web-api';
import { newCommandKey } from '@/lib/command-key';
import { rosterSlotLabel } from '@/lib/roster-guide';
import { useThemeColors } from '@/providers/theme-provider';
import { useSession } from '@/providers/session-provider';
import { JanuaryLeaderboard } from './january-leaderboard';
import { ActionDock } from './action-dock';
import { JanuaryPlayers } from './january-players';

const slotName = (slot: string) =>
  slot.startsWith('FLEX_')
    ? `${slot.includes('_M') ? 'Men’s' : 'Women’s'} FLEX ${slot.at(-1)}`
    : rosterSlotLabel(slot);

export function JanuaryLeague({
  leagueId,
  mode,
  view = 'roster',
}: {
  leagueId: string;
  mode: JanuaryMode;
  view?: 'roster' | 'players' | 'standings' | 'timeline';
}) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  const { readScope } = useSession();
  const [periodId, setPeriodId] = useState<string>();
  const query = useJanuaryLeague(leagueId, periodId);
  const data = query.data;
  const [entries, setEntries] = useState<JanuarySelection[]>([]);
  const [captainId, setCaptainId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const pending = useRef(false);
  const dirty = useRef(false);
  const expectedRevision = useRef(0);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const loadedRoster = useRef<{ scope: object; key: string } | null>(null);
  const [initialized, setInitialized] = useState<{ scope: object; key: string } | null>(null);
  const rosterKey = `${leagueId}:${data?.periodId}:${data?.roster?.id}:${data?.roster?.revision}`;
  useEffect(() => {
    const key = rosterKey;
    if (!data || (loadedRoster.current?.key === key && loadedRoster.current.scope === readScope))
      return;
    if (
      dirty.current &&
      loadedRoster.current?.scope === readScope &&
      loadedRoster.current?.key.split(':').slice(0, 2).join(':') ===
        key.split(':').slice(0, 2).join(':')
    ) {
      setMessage(
        'Your roster changed elsewhere. Your unsaved selections are preserved. Reload the saved roster before trying again.',
      );
      return;
    }
    dirty.current = false;
    setHasUnsavedChanges(false);
    setSavedAt(data.roster?.updatedAt ?? null);
    expectedRevision.current = data.roster?.revision ?? 0;
    loadedRoster.current = { scope: readScope, key };
    setInitialized({ scope: readScope, key: `${leagueId}:${data.periodId}` });
    setEntries(data.roster?.entries ?? data.carryover?.entries ?? []);
    setCaptainId(
      data.roster?.requestedCaptainId ?? data.roster?.captainId ?? data.carryover?.captainId ?? '',
    );
    attempt.current = null;
  }, [data, rosterKey, readScope, leagueId]);
  useEffect(() => setMessage(null), [leagueId, periodId]);
  const catalog = useMemo(
    () => new Map(data?.catalog.map((a) => [a.id, a]) ?? []),
    [data?.catalog],
  );
  const slots = Object.entries(januarySlotLimits(mode)).flatMap(([slot, count]) =>
    Array.from({ length: count }, (_, index) => ({ slot, index })),
  );
  const validation = validateJanuaryRoster(
    mode,
    entries,
    data?.catalog.filter((a) => a.eligible) ?? [],
  );
  const captainChoices = eligibleJanuaryCaptains(entries, data?.catalog ?? []);
  const periodIndex = data?.periods.findIndex((p) => p.id === data.periodId) ?? -1;
  const period = data?.periods[periodIndex];
  const previousPeriod = data?.periods[periodIndex - 1];
  const nextPeriod = data?.periods[periodIndex + 1];
  const locked = Boolean(period && Date.parse(period.startsAt) <= Date.now());
  const next = data?.periods.find((p) => Date.parse(p.startsAt) > Date.now());
  const editable = Boolean(period && next && !locked && period.id === next.id);
  const markDirty = () => {
    dirty.current = true;
    setHasUnsavedChanges(true);
    setMessage(null);
  };
  const save = async () => {
    if (!data || pending.current || !editable) return;
    pending.current = true;
    setSaving(true);
    const payload = {
      p_league_id: leagueId,
      p_period_id: data.periodId,
      p_entries: entries.map((e) => ({ athlete_id: e.athleteId, slot_code: e.slot })),
      p_captain_id: captainId || null,
      p_expected_revision: expectedRevision.current,
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newCommandKey() };
    try {
      const result = await betaCommand<{ rosterId: string; revision: number }>(
        'save_january_roster',
        {
          ...payload,
          p_idempotency_key: attempt.current.key,
        },
      );
      if (result.error) setMessage(result.error);
      else if (!result.data?.rosterId || !Number.isSafeInteger(result.data.revision))
        setMessage('Save could not be confirmed. Retry to safely confirm the same submission.');
      else {
        dirty.current = false;
        setHasUnsavedChanges(false);
        expectedRevision.current = result.data.revision;
        loadedRoster.current = {
          scope: readScope,
          key: `${leagueId}:${data.periodId}:${result.data.rosterId}:${result.data.revision}`,
        };
        setSavedAt(new Date().toISOString());
        setMessage('Roster saved for the selected week. You can edit it until the weekly lock.');
        // - Confirm the server receipt immediately while refreshing the saved roster in the background
        void query.reload(true);
      }
    } catch {
      setMessage('Save could not be confirmed. Retry to safely confirm the same submission.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };
  const changePeriod = (id?: string) => {
    const change = () => {
      dirty.current = false;
      setPeriodId(id);
    };
    if (!dirty.current) return change();
    if (Platform.OS === 'web') {
      if (window.confirm('Discard unsaved roster changes and change weeks?')) change();
    } else
      Alert.alert('Unsaved roster', 'Discard changes and change weeks?', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard changes', style: 'destructive', onPress: change },
      ]);
  };
  if (
    query.loading ||
    (data &&
      (initialized?.scope !== readScope || initialized.key !== `${leagueId}:${data.periodId}`))
  )
    return <LoadingState label="Loading weekly competition" rows={4} />;
  if (!data)
    return (
      <ErrorState
        message={query.error ?? 'Weekly competition is unavailable'}
        onRetry={() => void query.reload()}
      />
    );
  if (data.periods.length === 0)
    return (
      <View style={{ gap: 12 }}>
        <EmptyState
          title="No competition weeks available"
          body="The competition calendar is unavailable. Try loading it again."
        />
        <ActionButton
          label="Reload calendar"
          variant="secondary"
          onPress={() => void query.reload(true)}
        />
      </View>
    );
  if (!period && view !== 'timeline')
    return (
      <ErrorState
        message="The selected week is unavailable. Try again to load the current competition calendar."
        onRetry={() => {
          if (periodId) changePeriod();
          else void query.reload(true);
        }}
      />
    );
  if (view === 'standings')
    return (
      <View style={{ gap: 14 }}>
        <AdminSelect
          label="Leaderboard week"
          value={data.periodId}
          options={data.periods.map((p) => ({
            value: p.id,
            label: januaryWeekLabel(p.number, data.ruleVersion),
          }))}
          onChange={changePeriod}
        />
        <JanuaryLeaderboard key={data.periodId} leagueId={leagueId} periodId={data.periodId} />
      </View>
    );
  if (view === 'timeline')
    return (
      <Card style={{ gap: 14 }}>
        {data.periods.map((p) => (
          <View
            key={p.id}
            style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}
          >
            <Text style={ui.label}>{januaryWeekLabel(p.number, data.ruleVersion)}</Text>
            <Text style={[ui.body, { flex: 1 }]}>
              {new Date(p.startsAt).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })} –{' '}
              {new Date(Date.parse(p.endsAt) - 1).toLocaleDateString('en-CA', {
                timeZone: 'America/Toronto',
              })}
            </Text>
            <Text style={ui.label}>
              {Date.parse(p.endsAt) <= Date.now()
                ? 'Completed'
                : Date.parse(p.startsAt) <= Date.now()
                  ? 'Locked'
                  : 'Upcoming'}
              {Date.parse(p.startsAt) <= Date.now()
                ? ` · ${formatFantasyPoints(p.points ?? 0)} FP`
                : ''}
            </Text>
          </View>
        ))}
      </Card>
    );
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <ActionButton
          label="Previous"
          accessibilityLabel="Previous week"
          size="compact"
          variant="secondary"
          disabled={saving || !previousPeriod}
          onPress={() => {
            if (previousPeriod) changePeriod(previousPeriod.id);
          }}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AdminSelect
            label="Roster week"
            compact
            value={data.periodId}
            disabled={saving}
            options={data.periods.map((p) => ({ value: p.id, label: `Week ${p.number}` }))}
            onChange={changePeriod}
          />
        </View>
        <ActionButton
          label="Next"
          accessibilityLabel="Next week"
          size="compact"
          variant="secondary"
          disabled={saving || !nextPeriod}
          onPress={() => {
            if (nextPeriod) changePeriod(nextPeriod.id);
          }}
        />
      </View>
      <Card
        style={{
          gap: 8,
          backgroundColor: colors.canvasSoft,
        }}
      >
        <Text style={[ui.title, { color: colors.text, fontSize: 20, lineHeight: 26 }]}>
          {mode === 'brock_budget' ? 'Brock Budget' : 'Brock Select'} · Week {period?.number}
        </Text>
        {!editable ? (
          <Text style={ui.body}>
            {locked ? 'Roster locked for this week' : 'Opens after the previous week locks'}
          </Text>
        ) : null}
        {period ? (
          <Text style={[ui.label, { color: colors.muted }]}>
            {januaryWeekLabel(period.number, data.ruleVersion)} ·{' '}
            {new Date(period.startsAt).toLocaleDateString('en-CA', {
              timeZone: 'America/Toronto',
            })}{' '}
            –{' '}
            {new Date(Date.parse(period.endsAt) - 1).toLocaleDateString('en-CA', {
              timeZone: 'America/Toronto',
            })}
          </Text>
        ) : null}
        {period ? (
          <Text style={[ui.label, { color: colors.muted }]}>
            Locks{' '}
            {new Date(period.startsAt).toLocaleString('en-CA', { timeZone: 'America/Toronto' })} ·
            Toronto time
          </Text>
        ) : null}
        {mode === 'brock_budget' ? (
          <Text style={[ui.title, { color: colors.text }]}>
            {validation.spent.toLocaleString()} / 2,000 Badger Coins · {entries.length}/8 athletes
          </Text>
        ) : (
          <Text style={[ui.body, { color: colors.text }]}>
            Six core athletes + two men and two women FLEX · Captain earns{' '}
            {data.ruleVersion === 'brock-january-2027.1' ? '10' : '15'}% extra
          </Text>
        )}
        {mode === 'brock_budget' ? (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Badger Coins used"
            accessibilityValue={{ min: 0, max: 2000, now: validation.spent }}
            style={{ height: 4, borderRadius: 2, backgroundColor: '#51628D', overflow: 'hidden' }}
          >
            <View
              style={{
                height: 4,
                width: `${Math.min(100, validation.spent / 20)}%`,
                backgroundColor: colors.red,
              }}
            />
          </View>
        ) : null}
        <Disclosure label="Roster rules">
          <Text style={[ui.body, { color: colors.text }]}>
            {locked
              ? 'This week is locked. These athletes earn your weekly points.'
              : editable
                ? 'Build your roster before the weekly lock. Athletes can also appear on other managers’ teams.'
                : 'Rosters for this week open after the previous week locks.'}
          </Text>
          {mode === 'brock_select' && editable ? (
            <Text style={[ui.body, { color: colors.text }]}>
              Fill all ten positions to enable Save. Choose any eligible athletes for FLEX. A
              captain must have a lower current-week projection than another rostered athlete in the
              same position group.
            </Text>
          ) : null}
          <ActionButton
            label="January league rules"
            href="/rules?section=january"
            variant="ghost"
            size="compact"
          />
        </Disclosure>
        {locked && next ? (
          <ActionButton
            label={`Prepare Week ${next.number}`}
            onPress={() => changePeriod(next.id)}
          />
        ) : null}
      </Card>
      {view === 'players' ? (
        <JanuaryPlayers
          leagueId={leagueId}
          mode={mode}
          data={data}
          entries={entries}
          editable={editable && !saving}
          onChange={(nextEntries) => {
            markDirty();
            setEntries(nextEntries);
          }}
        />
      ) : null}
      {view === 'roster' || view === 'players' ? (
        <View style={{ gap: 12 }}>
          {view === 'roster' ? (
            <Card style={{ gap: 8 }}>
              {slots.map(({ slot, index }) => {
                const assigned = entries.filter((e) => e.slot === slot)[index];
                const athlete = assigned ? catalog.get(assigned.athleteId) : undefined;
                const selected = new Set(
                  entries.filter((e) => e !== assigned).map((e) => e.athleteId),
                );
                return (
                  <View
                    key={`${slot}:${index}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                      paddingVertical: 6,
                      borderBottomWidth: 1,
                      borderBottomColor: 'rgba(128,128,128,0.16)',
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 180 }}>
                      <AdminSelect
                        label={`${slotName(slot)}${januarySlotLimits(mode)[slot]! > 1 ? ` ${index + 1}` : ''}`}
                        value={assigned?.athleteId ?? ''}
                        disabled={!editable || saving}
                        options={[
                          { value: '', label: locked ? 'Empty position' : 'Choose athlete' },
                          ...data.catalog
                            .filter(
                              (a) =>
                                a.eligible &&
                                (!selected.has(a.id) || a.id === assigned?.athleteId) &&
                                JANUARY_SLOT_POSITIONS[slot]?.some((p) =>
                                  a.positions.includes(p),
                                ) &&
                                (!slot.startsWith('FLEX_M') || a.division === 'mens') &&
                                (!slot.startsWith('FLEX_W') || a.division === 'womens') &&
                                (mode !== 'brock_budget' || a.price != null),
                            )
                            .map((a) => ({
                              value: a.id,
                              label: `${a.name} · ${a.positions.join('/')} · ${mode === 'brock_budget' ? `${a.price ?? '?'} coins` : `${formatFantasyPoints(a.seasonProjection)} season FP`}`,
                            })),
                        ]}
                        onChange={(id) => {
                          markDirty();
                          setEntries((current) => {
                            let occurrence = 0;
                            const target = current.findIndex(
                              (entry) => entry.slot === slot && occurrence++ === index,
                            );
                            if (
                              id &&
                              current.some(
                                (entry, entryIndex) =>
                                  entryIndex !== target && entry.athleteId === id,
                              )
                            )
                              return current;
                            const nextEntries = [...current];
                            if (!id && target >= 0) nextEntries.splice(target, 1);
                            else if (id && target >= 0)
                              nextEntries[target] = { athleteId: id, slot };
                            else if (id) nextEntries.push({ athleteId: id, slot });
                            return nextEntries;
                          });
                        }}
                      />
                      {athlete ? (
                        <ActionButton
                          label={`View ${athlete.name}`}
                          href={`/players/${athlete.id}?leagueId=${leagueId}`}
                          variant="ghost"
                        />
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end', minWidth: 88 }}>
                      <Text style={ui.title}>{formatFantasyPoints(athlete?.points ?? 0)}</Text>
                      <Text style={ui.body}>
                        Proj{' '}
                        {athlete?.weeklyProjection == null
                          ? '—'
                          : formatFantasyPoints(athlete.weeklyProjection)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : null}
          {mode === 'brock_select' ? (
            <Card style={{ gap: 12 }}>
              <AdminSelect
                label="Team captain · 7th Man"
                value={captainId}
                disabled={!editable || saving || entries.length !== 10}
                options={[
                  { value: '', label: 'Automatic eligible captain' },
                  ...captainChoices.map((a) => ({
                    value: a.id,
                    label: `${a.name} · ${formatFantasyPoints(a.weeklyProjection)} weekly FP`,
                  })),
                ]}
                onChange={(value) => {
                  markDirty();
                  setCaptainId(value);
                }}
              />
              {captainId && !captainChoices.some((athlete) => athlete.id === captainId) ? (
                <Text style={ui.body}>
                  Your selected captain no longer qualifies. An eligible captain will be chosen
                  automatically when you save.
                </Text>
              ) : null}
            </Card>
          ) : null}
        </View>
      ) : null}
      {view === 'roster' || view === 'players' ? (
        <ActionDock>
          <Card surface="flat" style={{ gap: 8 }}>
            <View
              accessibilityLiveRegion="polite"
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <Text style={ui.label}>
                {saving
                  ? 'Saving weekly roster…'
                  : hasUnsavedChanges
                    ? 'Unsaved changes'
                    : savedAt || data.roster
                      ? `Saved${savedAt ? ` · ${new Date(savedAt).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' })} Toronto time` : ' roster'}`
                      : 'No saved roster yet'}
              </Text>
              <Text style={ui.label}>
                {entries.length}/{mode === 'brock_select' ? 10 : 8} athletes selected
              </Text>
              {editable
                ? validation.errors.map((error) => (
                    <Text key={error} style={ui.body}>
                      {error}
                    </Text>
                  ))
                : null}
            </View>
            {editable ? (
              <ActionButton
                label="Save weekly roster"
                onPress={() => void save()}
                disabled={!validation.valid || saving}
                loading={saving}
              />
            ) : null}
            {message ? (
              <Text accessibilityRole="alert" style={ui.body}>
                {message}
              </Text>
            ) : null}
            {message?.includes('changed') ? (
              <ActionButton
                label="Reload saved roster"
                variant="secondary"
                onPress={() => {
                  dirty.current = false;
                  setHasUnsavedChanges(false);
                  loadedRoster.current = null;
                  void query.reload(true);
                }}
              />
            ) : null}
            {query.error ? (
              <ErrorState message={query.error} onRetry={() => void query.reload()} />
            ) : null}
          </Card>
        </ActionDock>
      ) : null}
    </View>
  );
}
