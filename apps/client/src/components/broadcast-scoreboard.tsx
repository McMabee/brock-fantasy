import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { heading } from '@/theme';

export function BroadcastScoreboard({
  home,
  away,
  homePoints,
  awayPoints,
  label,
  href,
  probability,
  compact = false,
}: {
  home: string;
  away: string;
  homePoints: number;
  awayPoints: number;
  label: string;
  href?: string;
  probability?: number | null;
  compact?: boolean;
}) {
  const s = useThemedStyles(createStyles);
  const content = (
    <View style={[s.frame, compact && { padding: 14, gap: 8 }]}>
      <View style={s.top}>
        <View style={s.marker} />
        <Text style={s.eyebrow}>{label}</Text>
        {href ? <Text style={s.link}>Full matchup ↗</Text> : null}
      </View>
      <View style={s.teams}>
        <View style={[s.team, compact && { gap: 4 }]}>
          <Text numberOfLines={2} style={s.name}>
            {home}
          </Text>
          <Text style={[s.score, compact && { fontSize: 30, lineHeight: 34 }]}>
            {formatFantasyPoints(homePoints)}
          </Text>
        </View>
        <View style={s.middle}>
          <Text style={s.versus}>VS</Text>
          {probability != null ? (
            <Text style={s.percent}>
              {Math.round(probability * 100)}% / {Math.round((1 - probability) * 100)}%
            </Text>
          ) : null}
        </View>
        <View style={[s.team, { alignItems: 'flex-end' }, compact && { gap: 4 }]}>
          <Text numberOfLines={2} style={[s.name, { textAlign: 'right' }]}>
            {away}
          </Text>
          <Text style={[s.score, compact && { fontSize: 30, lineHeight: 34 }]}>
            {formatFantasyPoints(awayPoints)}
          </Text>
        </View>
      </View>
      <View style={s.track}>
        <View style={[s.fill, { width: `${probability == null ? 50 : probability * 100}%` }]} />
      </View>
    </View>
  );
  return href ? (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${home} ${homePoints}, ${away} ${awayPoints}. Open full matchup`}
      onPress={() => router.push(href)}
    >
      {content}
    </Pressable>
  ) : (
    content
  );
}
const createStyles = (c: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    frame: { backgroundColor: c.navy, borderRadius: 16, padding: 20, overflow: 'hidden', gap: 18 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    marker: { width: 7, height: 7, backgroundColor: c.red, borderRadius: 4 },
    eyebrow: {
      color: c.white,
      fontFamily: 'Inter',
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 1.2,
      flex: 1,
      textTransform: 'uppercase',
    },
    link: { color: '#C8D6FF', fontFamily: 'Inter', fontSize: 11 },
    teams: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    team: { flex: 1, minWidth: 0, gap: 8 },
    name: { color: c.white, fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
    score: {
      ...heading,
      color: c.white,
      fontSize: 42,
      lineHeight: 48,
      fontVariant: ['tabular-nums'],
    },
    middle: { alignItems: 'center', gap: 8 },
    versus: { ...heading, color: '#C8D6FF', fontSize: 16 },
    percent: { color: c.white, fontFamily: 'Inter', fontSize: 10 },
    track: { height: 3, backgroundColor: '#51628D', borderRadius: 2 },
    fill: { height: 3, backgroundColor: c.red },
  });
