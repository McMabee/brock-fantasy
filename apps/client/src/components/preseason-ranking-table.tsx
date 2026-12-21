import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { Card, useUiStyles } from './ui';
import { AdminTable } from './admin-ui';
import { PressableLink } from './pressable-link';
import { DraftPlayerPhoto } from './player-photo';
import { useAthleteAvailability } from '@/providers/athlete-availability-provider';
import { matchesAvailability, type AvailabilityFilter } from '@/lib/athlete-availability';
import { ROSTER_GUIDE, positionLabel } from '@/lib/roster-guide';
import { RANKING_SPORTS } from '@/lib/player-program';
import { pairRankingRows, type AdminRankingRow } from '@/lib/admin-rankings';

function RankingAthletes({ athletes }: { athletes: readonly AdminRankingRow[] }) {
  const ui = useUiStyles();
  return (
    <View style={{ gap: 8 }}>
      {athletes.map((row) => (
        <View key={row.athlete_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <DraftPlayerPhoto
            player={{ displayName: row.name, bio: row.display_data.bio ?? {} }}
            size={32}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <PressableLink
              href={`/players/${row.athlete_id}`}
              accessibilityRole="link"
              style={{ minHeight: 32, justifyContent: 'center' }}
            >
              <Text style={ui.label}>{row.name}</Text>
            </PressableLink>
            <Text style={[ui.body, { fontSize: 11 }]}>
              {row.display_data.position ? positionLabel(row.display_data.position) : '—'}
            </Text>
          </View>
          <Text style={[ui.label, { textAlign: 'right' }]}>
            {row.projected_points?.toLocaleString('en-CA', { maximumFractionDigits: 1 }) ?? '—'}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function RankingTables({
  rows,
  sport = 'all',
  position = 'all',
  query = '',
  availabilityFilter = 'all',
}: {
  rows: readonly AdminRankingRow[];
  sport?: string;
  position?: string;
  query?: string;
  availabilityFilter?: AvailabilityFilter;
}) {
  const ui = useUiStyles();
  const availability = useAthleteAvailability(rows.map((row) => row.athlete_id));
  // - Pair the complete snapshot before filtering so searches never renumber athletes
  const paired = useMemo(() => pairRankingRows(rows), [rows]);
  const normalized = query.trim().toLocaleLowerCase();
  return (
    <View style={{ gap: 20 }}>
      {RANKING_SPORTS.filter(
        (item) =>
          (sport === 'all' || item.value === sport) &&
          (position === 'all' || position.startsWith(item.prefix)),
      ).map((item) => (
        <View key={item.value} style={{ gap: 16 }}>
          <Text accessibilityRole="header" style={ui.title}>
            {item.label}
          </Text>
          {ROSTER_GUIDE.filter(
            (slot) =>
              slot.code.startsWith(item.prefix) && (position === 'all' || slot.code === position),
          ).map((slot) => {
            const pairs = (paired.get(slot.code) ?? [])
              .map((pair) => ({
                ...pair,
                women: pair.women.filter(
                  (row) =>
                    row.name.toLocaleLowerCase().includes(normalized) &&
                    matchesAvailability(row.athlete_id, availability.rows, availabilityFilter),
                ),
                men: pair.men.filter(
                  (row) =>
                    row.name.toLocaleLowerCase().includes(normalized) &&
                    matchesAvailability(row.athlete_id, availability.rows, availabilityFilter),
                ),
              }))
              .filter((pair) => pair.women.length || pair.men.length);
            return (
              <Card key={slot.code} style={{ gap: 12, minWidth: 0, maxWidth: '100%' }}>
                <Text accessibilityRole="header" style={ui.title}>
                  {slot.label}
                </Text>
                {pairs.length ? (
                  <AdminTable
                    label={`${item.label} ${slot.label} preseason rankings`}
                    columns={[
                      { label: 'Women’s athlete', width: 300 },
                      { label: 'Rank', width: 90 },
                      { label: 'Men’s athlete', width: 300 },
                    ]}
                    rows={pairs.map((pair) => ({
                      id: pair.id,
                      cells: [
                        <RankingAthletes key="women" athletes={pair.women} />,
                        pair.rank == null ? '—' : `#${pair.rank}`,
                        <RankingAthletes key="men" athletes={pair.men} />,
                      ],
                    }))}
                  />
                ) : (
                  <Text style={ui.body}>{normalized ? 'No matching athletes' : '—'}</Text>
                )}
              </Card>
            );
          })}
        </View>
      ))}
    </View>
  );
}
