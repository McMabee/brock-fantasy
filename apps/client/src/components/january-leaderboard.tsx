import { useState } from 'react';
import { Text, View } from 'react-native';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { ActionButton, Card, ErrorState, LoadingState, SectionTitle, useUiStyles } from './ui';
import { useJanuaryLeaderboard, type JanuaryStanding } from '@/hooks/use-january-leaderboard';
import { useThemeColors } from '@/providers/theme-provider';

export function JanuaryTopFive({ rows }: { rows: readonly JanuaryStanding[] }) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  return (
    <Card style={{ backgroundColor: colors.navy, gap: 12 }}>
      <Text style={[ui.label, { color: colors.white }]}>TOP 5 RANKINGS</Text>
      {rows.length ? (
        rows.map((row) => (
          <View key={row.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Text style={[ui.label, { color: colors.white, minWidth: 24 }]}>{row.rank}</Text>
            <Text numberOfLines={1} style={[ui.body, { color: colors.white, flex: 1 }]}>
              {row.name}
            </Text>
            <Text style={[ui.label, { color: colors.white }]}>
              {formatFantasyPoints(row.points)}
            </Text>
          </View>
        ))
      ) : (
        <Text style={[ui.body, { color: colors.white }]}>Rankings appear when managers enter</Text>
      )}
    </Card>
  );
}

export function JanuaryLeaderboard({
  leagueId,
  periodId,
}: {
  leagueId: string;
  periodId?: string | undefined;
}) {
  const [page, setPage] = useState(0);
  const query = useJanuaryLeaderboard(leagueId, periodId, page);
  const ui = useUiStyles();
  const colors = useThemeColors();
  if (query.loading) return <LoadingState label="Loading leaderboard" />;
  if (!query.data)
    return (
      <ErrorState
        message={query.error ?? 'Leaderboard unavailable'}
        onRetry={() => void query.reload()}
      />
    );
  const data = query.data;
  return (
    <View style={{ gap: 16 }}>
      <SectionTitle
        title="Leaderboard"
        detail={`${data.total.toLocaleString()} entrants · Cumulative fantasy points`}
      />
      <JanuaryTopFive rows={data.topFive} />
      {data.mine ? (
        <Card accent style={{ gap: 6 }}>
          <Text style={ui.label}>Your entry · {data.mine.name}</Text>
          <Text style={ui.title}>
            {formatFantasyPoints(data.mine.points)} points · {ordinal(data.mine.rank)}
          </Text>
          <Text style={ui.body}>
            Selected week: {formatFantasyPoints(data.mine.week_points)} points
          </Text>
        </Card>
      ) : null}
      <Card style={{ padding: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8 }}>
          <Text style={[ui.label, { width: 42 }]}>Rank</Text>
          <Text style={[ui.label, { flex: 1 }]}>Entry</Text>
          <Text style={ui.label}>Week / Total</Text>
        </View>
        {data.items.map((row) => (
          <View
            key={row.id}
            style={{
              flexDirection: 'row',
              gap: 8,
              alignItems: 'center',
              paddingVertical: 12,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <Text style={[ui.label, { width: 42 }]}>{row.rank}</Text>
            <Text style={[ui.body, { flex: 1 }]}>
              {row.name}
              {row.id === data.mine?.id ? ' · You' : ''}
            </Text>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={ui.label}>{formatFantasyPoints(row.points)}</Text>
              <Text style={ui.body}>{formatFantasyPoints(row.week_points)} week</Text>
            </View>
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ActionButton
          label="Previous page"
          variant="secondary"
          disabled={page === 0}
          onPress={() => setPage((n) => n - 1)}
        />
        <Text style={ui.body}>Page {page + 1}</Text>
        <ActionButton
          label="Next page"
          variant="secondary"
          disabled={!data.hasMore}
          onPress={() => setPage((n) => n + 1)}
        />
      </View>
      <Text style={ui.body}>
        Results remain provisional until statistics are verified. Equal totals share a rank.
      </Text>
    </View>
  );
}

export function ordinal(value: number) {
  const remainder = value % 100;
  return `${value}${remainder >= 11 && remainder <= 13 ? 'th' : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[value % 10] ?? 'th')}`;
}
