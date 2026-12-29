import { useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import {
  JANUARY_SLOT_POSITIONS,
  januarySlotLimits,
  type JanuaryMode,
  type JanuarySelection,
} from '@brock-fantasy/domain';
import { ActionButton, Card, SectionTitle, useUiStyles } from './ui';
import { AdminSelect, AdminPanel } from './admin-ui';
import { PlayerListRow } from './player-list-row';
import { usePlayerInsights } from '@/hooks/use-player-insights';
import { useLeague } from '@/hooks/use-league';
import type { JanuaryLeagueData } from '@/hooks/use-january-league';
import { useThemeColors } from '@/providers/theme-provider';
import { programNames } from '@/lib/player-program';
import { rosterSlotLabel } from '@/lib/roster-guide';

export function JanuaryPlayers({
  leagueId,
  mode,
  data,
  entries,
  editable,
  onChange,
}: {
  leagueId: string;
  mode: JanuaryMode;
  data: JanuaryLeagueData;
  entries: JanuarySelection[];
  editable: boolean;
  onChange: (entries: JanuarySelection[]) => void;
}) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  const league = useLeague(leagueId);
  const insights = usePlayerInsights(league.league?.playerPoolId);
  const [search, setSearch] = useState('');
  const [program, setProgram] = useState('all');
  const [position, setPosition] = useState('all');
  const [sort, setSort] = useState('name');
  const [period, setPeriod] = useState('week');
  const [selected, setSelected] = useState<string | null>(null);
  const selectedIds = useMemo(() => new Set(entries.map((entry) => entry.athleteId)), [entries]);
  const needle = search.trim().toLocaleLowerCase();
  const metric = (athlete: JanuaryLeagueData['catalog'][number]) => ({
    points:
      period === 'season'
        ? (insights.byId.get(athlete.id)?.seasonPoints ?? null)
        : (athlete.periodPoints ?? null),
    projection: period === 'season' ? athlete.seasonProjection : athlete.weeklyProjection,
    adp: insights.byId.get(athlete.id)?.adp ?? null,
  });
  const rows = data.catalog
    .filter(
      (a) =>
        a.name.toLocaleLowerCase().includes(needle) &&
        (program === 'all' || a.program === program) &&
        (position === 'all' || a.positions.includes(position as (typeof a.positions)[number])),
    )
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      const key = sort as 'points' | 'projection' | 'adp';
      const left = metric(a)[key],
        right = metric(b)[key];
      return left == null
        ? right == null
          ? a.name.localeCompare(b.name)
          : 1
        : right == null
          ? -1
          : (sort === 'adp' ? left - right : right - left) || a.name.localeCompare(b.name);
    });
  const incoming = data.catalog.find((a) => a.id === selected);
  const slots = Object.entries(januarySlotLimits(mode))
    .flatMap(([slot, count]) =>
      Array.from({ length: count }, (_, index) => {
        const current = entries.filter((entry) => entry.slot === slot)[index];
        return { slot, index, current };
      }),
    )
    .filter(
      ({ slot }) =>
        incoming &&
        JANUARY_SLOT_POSITIONS[slot]?.some((p) => incoming.positions.includes(p)) &&
        (!slot.startsWith('FLEX_M') || incoming.division === 'mens') &&
        (!slot.startsWith('FLEX_W') || incoming.division === 'womens'),
    );
  return (
    <View style={{ gap: 14 }}>
      <SectionTitle
        title="Players"
        detail="Shared selections · Choose a position, then save your weekly roster"
      />
      <TextInput
        accessibilityLabel="Search January players"
        placeholder="Search athletes"
        placeholderTextColor={colors.muted}
        value={search}
        onChangeText={setSearch}
        style={ui.input}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {[
          {
            label: 'Programs',
            value: program,
            options: [
              { value: 'all', label: 'All programs' },
              ...Object.entries(programNames).map(([value, label]) => ({ value, label })),
            ],
            onChange: setProgram,
          },
          {
            label: 'Position',
            value: position,
            options: [
              { value: 'all', label: 'All positions' },
              ...['F', 'D', 'G', 'BC', 'FC', 'HT', 'L', 'S'].map((value) => ({
                value,
                label: value,
              })),
            ],
            onChange: setPosition,
          },
          {
            label: 'Sort players',
            value: sort,
            options: [
              { value: 'name', label: 'Name' },
              { value: 'points', label: 'Stats' },
              { value: 'projection', label: 'Projections' },
              { value: 'adp', label: 'ADP' },
            ],
            onChange: setSort,
          },
          {
            label: 'Stats / projection period',
            value: period,
            options: [
              { value: 'week', label: 'Selected week' },
              { value: 'season', label: 'Season' },
            ],
            onChange: setPeriod,
          },
        ].map((control) => (
          <View key={control.label} style={{ flex: 1, minWidth: 140 }}>
            <AdminSelect {...control} compact />
          </View>
        ))}
      </View>
      <Card style={{ padding: 12 }}>
        <View style={{ flexDirection: 'row', gap: 12, paddingBottom: 10 }}>
          <Text style={[ui.label, { flex: 1 }]}>Athlete · {rows.length} shown</Text>
          <Text style={[ui.label, { width: 65 }]}>Stats</Text>
          <Text style={[ui.label, { width: 65 }]}>Proj</Text>
          <Text style={[ui.label, { width: 45 }]}>ADP</Text>
        </View>
        {rows.map((a) => (
          <PlayerListRow
            key={a.id}
            id={a.id}
            name={a.name}
            bio={insights.byId.get(a.id)?.bio ?? { program: a.program }}
            leagueId={leagueId}
            detail={`${a.positions.join('/')} · ${programNames[a.program] ?? a.program}`}
            {...metric(a)}
            extra={mode === 'brock_budget' ? `${a.price ?? 'Unavailable'} coins` : undefined}
          >
            <ActionButton
              label={selectedIds.has(a.id) ? 'Remove' : 'Select'}
              variant="secondary"
              disabled={!editable || !a.eligible || (mode === 'brock_budget' && a.price == null)}
              onPress={() =>
                selectedIds.has(a.id)
                  ? onChange(entries.filter((entry) => entry.athleteId !== a.id))
                  : setSelected(a.id)
              }
            />
          </PlayerListRow>
        ))}
      </Card>
      <AdminPanel
        title={`Select ${incoming?.name ?? 'athlete'}`}
        open={Boolean(incoming)}
        onClose={() => setSelected(null)}
      >
        <Text style={ui.body}>
          Choose an eligible roster position. Replacing an athlete updates your draft; save the
          weekly roster to confirm.
        </Text>
        {slots.map(({ slot, index, current }) => (
          <ActionButton
            key={`${slot}:${index}`}
            label={`${slot.startsWith('FLEX_') ? slot.replaceAll('_', ' ') : rosterSlotLabel(slot)} ${index + 1}${current ? ` · Replace ${data.catalog.find((a) => a.id === current.athleteId)?.name}` : ' · Empty'}`}
            variant="secondary"
            onPress={() => {
              if (!incoming || !editable) return;
              onChange([
                ...entries.filter((entry) => entry !== current),
                { athleteId: incoming.id, slot },
              ]);
              setSelected(null);
            }}
          />
        ))}
      </AdminPanel>
    </View>
  );
}
