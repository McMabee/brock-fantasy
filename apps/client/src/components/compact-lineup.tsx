import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { AdminSelect } from './admin-ui';
import { ActionButton, Card, ErrorState, useUiStyles } from './ui';
import { DraftPlayerPhoto } from './player-photo';
import type { PlayerInsight } from '@/hooks/use-player-insights';
import { useSession } from '@/providers/session-provider';
import { useThemeColors } from '@/providers/theme-provider';
import { supabase } from '@/lib/supabase';
import { rosterSlotLabel } from '@/lib/roster-guide';
import { PressableLink } from './pressable-link';
import { useResponsiveDimensions } from '@/hooks/use-responsive-dimensions';

interface Entry {
  athlete_id: string;
  display_name: string;
  positions: readonly string[];
  slot_code: string;
  locked: boolean;
}
interface Slot {
  slot_code: string;
  label: string;
  allowed_positions: readonly string[];
}
interface WeekRow {
  id: string;
  name: string;
  slot: string;
  points: number;
  weekProjection: number | null;
  gameProjection: number | null;
  nextOpponent: string | null;
}
interface Week {
  period: { number: number } | null;
  periods: { number: number }[];
  rows: WeekRow[];
}
export function CompactLineup({
  teamId,
  entries,
  slots,
  assignment,
  activeWeek,
  players,
  saving,
  dirty,
  message,
  onMove,
  onSave,
  onReload,
}: {
  teamId: string;
  entries: readonly Entry[];
  slots: readonly Slot[];
  assignment: Record<string, string>;
  activeWeek: number | undefined;
  players: Map<string, PlayerInsight>;
  saving: boolean;
  dirty: boolean;
  message: string | null;
  onMove: (athlete: string, slot: string) => void;
  onSave: () => void;
  onReload: () => void;
}) {
  const ui = useUiStyles(),
    colors = useThemeColors();
  const { readScope } = useSession();
  const { width } = useResponsiveDimensions();
  const [week, setWeek] = useState<number>();
  const [state, setState] = useState<{
    scope: object;
    key: string;
    data: Week | null;
    error: string | null;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = `${teamId}:${week ?? ''}`;
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await supabase?.rpc('get_roster_week', {
          p_fantasy_team_id: teamId,
          p_week: week ?? null,
        });
        if (active)
          setState({
            scope: readScope,
            key,
            data: result?.error ? null : (result?.data as Week),
            error: result?.error?.message ?? null,
          });
      } catch {
        if (active)
          setState({ scope: readScope, key, data: null, error: 'Weekly scores could not load' });
      }
    })();
    return () => {
      active = false;
    };
  }, [teamId, week, key, readScope, retry]);
  const data = state?.scope === readScope && state.key === key ? state.data : null;
  const editable = week == null || week === activeWeek;
  const rows = editable
    ? entries.map((entry) => ({
        id: entry.athlete_id,
        name: entry.display_name,
        slot: assignment[entry.athlete_id] ?? entry.slot_code,
      }))
    : (data?.rows ?? []);
  const metrics = new Map(data?.rows.map((row) => [row.id, row]));
  const entriesById = new Map(entries.map((entry) => [entry.athlete_id, entry]));
  const columns =
    width >= 1300
      ? [
          rows.filter((row) => !['BN', 'BENCH'].includes(row.slot)),
          rows.filter((row) => ['BN', 'BENCH'].includes(row.slot)),
        ].filter((column) => column.length)
      : [rows];
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        {(data?.periods ?? []).map((period) => (
          <ActionButton
            key={period.number}
            label={`Week ${period.number}`}
            variant={(week ?? data?.period?.number) === period.number ? 'primary' : 'secondary'}
            onPress={() => setWeek(period.number)}
          />
        ))}
      </View>
      <Text style={ui.body}>
        {editable
          ? 'Move athletes between eligible positions. Save changes to apply them to future games.'
          : 'Published weekly contributions · Lineup editing is available in the current period'}
      </Text>
      <View style={{ flexDirection: width >= 1300 ? 'row' : 'column', gap: 12 }}>
        {columns.map((column, index) => (
          <Card key={index} style={{ flex: 1, minWidth: 0, padding: 12, gap: 2 }}>
            {columns.length > 1 ? (
              <Text style={ui.label}>{index ? 'Bench' : 'Starting lineup'}</Text>
            ) : null}
            {column.map((row) => {
              const metric = metrics.get(row.id),
                player = players.get(row.id),
                entry = entriesById.get(row.id);
              return (
                <View
                  key={row.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    paddingVertical: 4,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  }}
                >
                  <DraftPlayerPhoto
                    player={{ displayName: row.name, bio: player?.bio ?? {} }}
                    size={32}
                  />
                  <View style={{ flex: 1, minWidth: 110 }}>
                    <PressableLink
                      href={`/players/${row.id}`}
                      style={{ minHeight: 24, justifyContent: 'center' }}
                    >
                      <Text style={ui.label}>{row.name}</Text>
                    </PressableLink>
                    <Text style={[ui.body, { fontSize: 11, lineHeight: 16 }]}>
                      {metric?.nextOpponent
                        ? `Next ${metric.nextOpponent} · Game ${formatFantasyPoints(metric.gameProjection)} projected`
                        : 'No remaining game this week'}
                    </Text>
                  </View>
                  <View style={{ width: 120 }}>
                    {editable && entry ? (
                      <AdminSelect
                        compact
                        hideLabel
                        label={`${row.name} position`}
                        value={row.slot}
                        options={slots
                          .filter((slot) =>
                            entry.positions.some((position) =>
                              slot.allowed_positions.includes(position),
                            ),
                          )
                          .map((slot) => ({ value: slot.slot_code, label: slot.label }))}
                        disabled={saving || entry.locked}
                        onChange={(slot) => onMove(row.id, slot)}
                      />
                    ) : (
                      <Text style={ui.label}>{rosterSlotLabel(row.slot)}</Text>
                    )}
                  </View>
                  <View style={{ minWidth: 72, alignItems: 'flex-end' }}>
                    <Text style={[ui.title, { fontSize: 18, lineHeight: 22 }]}>
                      {formatFantasyPoints(metric?.points ?? 0)}
                    </Text>
                    <Text style={[ui.body, { fontSize: 10, lineHeight: 14 }]}>
                      Proj{' '}
                      {metric?.weekProjection == null
                        ? '—'
                        : formatFantasyPoints(metric.weekProjection)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Card>
        ))}
      </View>
      {message ? (
        <Text accessibilityRole="alert" style={ui.body}>
          {message}
        </Text>
      ) : null}
      {state?.scope === readScope && state.key === key && state.error ? (
        <ErrorState message={state.error} onRetry={() => setRetry((n) => n + 1)} />
      ) : null}
      {editable ? (
        <View
          nativeID="lineup-actions"
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
            gap: 8,
            padding: 10,
            backgroundColor: colors.panel,
            borderRadius: 12,
          }}
        >
          <ActionButton
            label="Reload saved lineup"
            variant="secondary"
            disabled={saving}
            onPress={onReload}
          />
          <ActionButton
            label="Save lineup"
            loading={saving}
            disabled={saving || !dirty || entries.length !== 10}
            onPress={onSave}
          />
        </View>
      ) : (
        <ActionButton label="Return to current lineup" onPress={() => setWeek(undefined)} />
      )}
    </View>
  );
}
