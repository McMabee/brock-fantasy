import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { useUiStyles } from './ui';
import { PressableLink } from './pressable-link';
import { DraftPlayerPhoto } from './player-photo';
import { AthleteStatus } from './athlete-availability';
import { useThemeColors } from '@/providers/theme-provider';

export function PlayerListRow({
  id,
  name,
  bio,
  leagueId,
  detail,
  points,
  projection,
  adp,
  extra,
  children,
}: {
  id: string;
  name: string;
  bio: Record<string, unknown>;
  leagueId: string;
  detail: string;
  points: number | null;
  projection: number | null;
  adp: number | null;
  extra?: string | undefined;
  children?: ReactNode;
}) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <DraftPlayerPhoto player={{ displayName: name, bio }} size={32} />
      <View style={{ flex: 1, minWidth: 130 }}>
        <PressableLink
          href={{ pathname: '/players/[id]', params: { id, leagueId } }}
          style={{ minHeight: 26, justifyContent: 'center' }}
        >
          <Text style={ui.label}>{name}</Text>
        </PressableLink>
        <Text style={[ui.body, { fontSize: 11, lineHeight: 16 }]}>{detail}</Text>
        {extra ? <Text style={ui.body}>{extra}</Text> : null}
        <AthleteStatus athleteId={id} />
      </View>
      <Text style={[ui.label, { width: 65, textAlign: 'right' }]}>
        {points == null ? '—' : formatFantasyPoints(points)}
      </Text>
      <Text style={[ui.label, { width: 65, textAlign: 'right' }]}>
        {projection == null ? '—' : formatFantasyPoints(projection)}
      </Text>
      <Text style={[ui.body, { width: 45, textAlign: 'right' }]}>{adp?.toFixed(1) ?? '—'}</Text>
      {children}
    </View>
  );
}
