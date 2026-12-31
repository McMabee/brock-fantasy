import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ActionButton,
  AppShell,
  Card,
  EmptyState,
  LoadingState,
  Pill,
  useUiStyles,
} from '@/components/ui';

import { useNotifications } from '@/hooks/use-notifications';
import { useRequireUser } from '@/hooks/use-route-access';
import { notificationTarget } from '@/lib/notification-target';

type Category =
  | 'all'
  | 'trade'
  | 'waiver'
  | 'matchup'
  | 'game'
  | 'draft'
  | 'athlete'
  | 'direct_message'
  | 'roster';
export default function NotificationsScreen() {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  useRequireUser();
  const router = useRouter();
  const { notifications, unreadCount, loading, error, markRead } = useNotifications();
  const [category, setCategory] = useState<Category>('all');
  const filtered = notifications.filter((n) => category === 'all' || n.kind.startsWith(category));
  return (
    <AppShell
      eyebrow="Updates"
      title="Notification center"
      action={<Pill label={unreadCount + ' UNREAD'} tone="info" />}
    >
      <View style={styles.controls}>
        <View style={styles.preferences}>
          <ActionButton label="Email preferences" href="/email-preferences" variant="secondary" />
        </View>
        <View role="group" accessibilityLabel="Notification filters" style={styles.filters}>
          {(
            [
              'all',
              'trade',
              'waiver',
              'matchup',
              'game',
              'draft',
              'athlete',
              'direct_message',
              'roster',
            ] as Category[]
          ).map((c) => (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityState={Platform.OS === 'web' ? undefined : { selected: category === c }}
              aria-pressed={category === c}
              onPress={() => setCategory(c)}
              style={[styles.filter, category === c ? styles.active : null]}
            >
              <Text style={styles.title}>
                {c === 'all'
                  ? 'All updates'
                  : c === 'trade'
                    ? 'Trades'
                    : c === 'waiver'
                      ? 'Waivers'
                      : c === 'matchup'
                        ? 'Matchups'
                        : c === 'game'
                          ? 'Games'
                          : c === 'athlete'
                            ? 'Athlete updates'
                            : c === 'direct_message'
                              ? 'Messages'
                              : c === 'roster'
                                ? 'Rosters'
                                : 'Drafts'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {loading && !notifications.length ? (
        <LoadingState label="Loading notifications" />
      ) : !loading && !filtered.length ? (
        <EmptyState
          title="No notifications"
          body="Athlete status changes, trade requests, roster game reminders, and draft updates will appear here."
        />
      ) : null}
      {filtered.length ? (
        <Card>
          {filtered.map((n, index) => (
            <View
              key={n.id}
              style={[styles.row, index === filtered.length - 1 && uiStyles.lastRow]}
            >
              <View style={[styles.dot, n.readAt ? styles.read : null]} />
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={'Open ' + n.title}
                onPress={() => {
                  void markRead(n.id);
                  router.push(notificationTarget(n.kind, n.data));
                }}
                style={{ flex: 1, gap: 5 }}
              >
                <Text style={styles.title}>{n.title}</Text>
                <Text style={styles.body}>{n.body}</Text>
                {n.data.obsolete !== true &&
                typeof (n.data.starts_at ?? n.data.scheduled_for) === 'string' ? (
                  <Text style={styles.body}>
                    {new Date(String(n.data.starts_at ?? n.data.scheduled_for)).toLocaleString(
                      'en-CA',
                      { timeZone: 'America/Toronto' },
                    )}
                    , Toronto time
                  </Text>
                ) : null}
                <Text style={styles.time}>
                  {new Date(n.createdAt).toLocaleString('en-CA', { timeZone: 'America/Toronto' })}
                </Text>
              </Pressable>
              {!n.readAt ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Mark ' + n.title + ' as read'}
                  onPress={() => void markRead(n.id)}
                >
                  <Text style={styles.mark}>Mark read</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
    </AppShell>
  );
}
const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    controls: { gap: 16, marginBottom: 24 },
    preferences: { alignSelf: 'flex-start', maxWidth: '100%' },
    filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    filter: {
      minHeight: 44,
      paddingHorizontal: 16,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: 2,
      borderColor: colors.border,
    },
    active: { borderColor: colors.link, backgroundColor: colors.canvasSoft },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.red },
    read: { backgroundColor: colors.border },
    title: { fontFamily: 'Inter', color: colors.text, fontWeight: '800', fontSize: 14 },
    body: { fontFamily: 'Inter', color: colors.muted, fontSize: 12, lineHeight: 18 },
    time: { fontFamily: 'Inter', color: colors.muted, fontSize: 11 },
    mark: { color: colors.link, fontWeight: '700' },
    error: { color: colors.danger },
  });
