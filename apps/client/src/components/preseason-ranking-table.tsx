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

function RankingAthletes({
  athletes,
  supporting = false,
}: {
  athletes: readonly AdminRankingRow[];
  supporting?: boolean;
}) {
  const ui = useUiStyles();
  return (
    <View style={{ gap: 8 }}>
      {athletes.map((row) => (
        <View key={row.athlete_id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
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
          {supporting ? (
            <View style={{ gap: 4 }}>
              <Text style={ui.label}>
                Supporting source statistics ·{' '}
                {row.display_data.supporting_statistics?.season_label ?? '—'}
              </Text>
              <Text style={ui.body}>
                Games: {row.display_data.supporting_statistics?.games_played ?? '—'} · Fantasy
                points: {row.display_data.supporting_statistics?.fantasy_points ?? '—'}
              </Text>
              {Object.entries(row.display_data.supporting_statistics?.stats ?? {}).map(
                ([name, value]) => (
                  <Text key={name} style={ui.body}>
                    {name.replaceAll('_', ' ')}: {value}
                  </Text>
                ),
              )}
            </View>
          ) : null}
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
  supporting = false,
}: {
  rows: readonly AdminRankingRow[];
  sport?: string;
  position?: string;
  query?: string;
  availabilityFilter?: AvailabilityFilter;
  supporting?: boolean;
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
          <Text accessibilityRole="header" aria-level={2} style={ui.title}>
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
                <Text accessibilityRole="header" aria-level={2} style={ui.title}>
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
                        <RankingAthletes
                          supporting={supporting}
                          key="women"
                          athletes={pair.women}
                        />,
                        pair.rank == null ? '—' : `#${pair.rank}`,
                        <RankingAthletes supporting={supporting} key="men" athletes={pair.men} />,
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
