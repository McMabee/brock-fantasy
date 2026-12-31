import { useResponsiveDimensions as useWindowDimensions } from '@/hooks/use-responsive-dimensions';
import type { Href } from 'expo-router';
import { useId, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { controls, fonts, heading, radii, spacing } from '@/theme';
import { PressableLink } from './pressable-link';
export { AppShell } from './app-shell';

export function Card({
  children,
  style,
  accent = false,
  surface = 'panel',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  accent?: boolean;
  surface?: 'panel' | 'flat';
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={[styles.card, surface === 'flat' && styles.flat, accent && styles.cardAccent, style]}
    >
      {children}
    </View>
  );
}

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ui = useUiStyles();
  const colors = useThemeColors();
  if (Platform.OS === 'web')
    return (
      <details style={{ color: colors.text, fontFamily: fonts.body, fontSize: 14 }}>
        <summary style={{ minHeight: 44, lineHeight: '44px', cursor: 'pointer', fontWeight: 600 }}>
          {label}
        </summary>
        <View style={{ gap: 8 }}>{children}</View>
      </details>
    );
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-controls={id}
        onPress={() => setOpen((value) => !value)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Text style={ui.label}>{label}</Text>
      </Pressable>
      <View nativeID={id} style={{ display: open ? 'flex' : 'none', gap: 8 }}>
        {children}
      </View>
    </View>
  );
}

export function LoadingState({ label = 'Loading', rows = 3 }: { label?: string; rows?: number }) {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={{ gap: 12 }}
    >
      <Text style={uiStyles.body}>{label}…</Text>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} dataSet={{ bfSkeleton: 'true' }} style={styles.skeletonRow}>
          <View style={styles.skeletonPhoto} />
          <View style={{ flex: 1, gap: 10 }}>
            <View style={styles.skeletonLine} />
            <View style={[styles.skeletonLine, { width: '55%', height: 8 }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const uiStyles = useUiStyles();
  return (
    <Card style={{ gap: 12 }}>
      <Text accessibilityRole="alert" style={uiStyles.body}>
        {message}
      </Text>
      {onRetry ? <ActionButton label="Try again" onPress={onRetry} variant="secondary" /> : null}
    </Card>
  );
}

export function Pill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'info';
}) {
  const styles = useThemedStyles(createStyles);
  const colors = useThemeColors();
  return (
    <View
      style={[
        styles.pill,
        tone === 'positive' && styles.pillPositive,
        tone === 'warning' && styles.pillWarning,
        tone === 'info' && styles.pillInfo,
      ]}
    >
      <Text
        style={[
          styles.pillText,
          tone === 'positive' && { color: colors.success },
          tone === 'warning' && { color: colors.warning },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function ActionButton({
  label,
  href,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  size = 'default',
  accessibilityLabel,
}: {
  label: string;
  href?: Href;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  size?: keyof typeof controls;
  accessibilityLabel?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const colors = useThemeColors();
  const unavailable = disabled || loading;
  const buttonProps: PressableProps = {
    accessibilityLabel,
    accessibilityState: { disabled: unavailable, busy: loading },
    disabled: unavailable,
    style: ({ pressed }) => [
      styles.button,
      { minHeight: controls[size].minHeight, paddingHorizontal: controls[size].paddingHorizontal },
      variant === 'secondary' && styles.buttonSecondary,
      variant === 'danger' && styles.buttonDanger,
      variant === 'ghost' && styles.buttonGhost,
      pressed && styles.buttonPressed,
      unavailable && styles.buttonDisabled,
    ],
  };
  const content = (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        maxWidth: '100%',
        flexShrink: 1,
      }}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' || variant === 'danger' ? colors.white : colors.text}
        />
      ) : null}
      <Text
        style={[
          styles.buttonText,
          { fontSize: controls[size].fontSize },
          (variant === 'secondary' || variant === 'ghost') && { color: colors.text },
        ]}
      >
        {label}
      </Text>
    </View>
  );
  return href ? (
    <PressableLink href={href} {...buttonProps}>
      {content}
    </PressableLink>
  ) : (
    <Pressable {...buttonProps} accessibilityRole="button" onPress={onPress}>
      {content}
    </Pressable>
  );
}

export function SectionTitle({
  title,
  detail,
  accessory,
}: {
  title: string;
  detail?: string;
  accessory?: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  return (
    <View
      style={[
        styles.sectionTitleRow,
        width < 600 && { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
      ]}
    >
      {accessory ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          <Text
            accessibilityRole="header"
            aria-level={2}
            style={[styles.sectionTitle, { flexShrink: 1 }]}
          >
            {title}
          </Text>
          {accessory}
        </View>
      ) : (
        <Text accessibilityRole="header" aria-level={2} style={styles.sectionTitle}>
          {title}
        </Text>
      )}
      {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Card style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </Card>
  );
}

export const createUiStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    body: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 23 },
    link: { color: colors.link, textDecorationLine: 'underline' },
    title: { fontFamily: fonts.body, fontWeight: '700', fontSize: 20, color: colors.text },
    label: { fontFamily: 'Inter', color: colors.text, fontSize: 13, fontWeight: '700' },
    input: {
      backgroundColor: colors.canvasSoft,
      borderColor: colors.controlBorder,
      borderRadius: radii.sm,
      borderWidth: 1,
      color: colors.text,
      fontFamily: fonts.body,
      fontSize: 16,
      minHeight: 48,
      paddingHorizontal: 14,
    },
    row: { flexDirection: 'row', alignItems: 'center' },
    wrap: { flexDirection: 'row', flexWrap: 'wrap' },
    divider: { backgroundColor: colors.border, height: 1 },
    lastRow: { borderBottomWidth: 0 },
    listRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  });
export function useUiStyles() {
  return useThemedStyles(createUiStyles);
}

const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.panel,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radii.md,
      padding: spacing.lg,
    },
    flat: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, padding: 0 },
    cardAccent: { borderColor: colors.accent },
    pill: {
      borderRadius: radii.sm,
      backgroundColor: colors.canvasSoft,
      borderColor: colors.border,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      alignSelf: 'flex-start',
    },
    pillPositive: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
    pillWarning: { backgroundColor: colors.warningSoft, borderColor: colors.warningSoft },
    pillInfo: { backgroundColor: colors.canvasSoft },
    pillText: { fontFamily: fonts.body, color: colors.text, fontSize: 12, fontWeight: '600' },
    button: {
      maxWidth: '100%',
      flexShrink: 1,
      minWidth: 0,
      borderRadius: radii.sm,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.action,
      borderWidth: 1,
      borderColor: colors.action,
    },
    buttonSecondary: { backgroundColor: colors.panel, borderColor: colors.controlBorder },
    buttonDanger: { backgroundColor: colors.action, borderColor: colors.action },
    buttonGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
    buttonPressed: { opacity: 0.8 },
    buttonDisabled: { opacity: 0.5 },
    buttonText: {
      fontFamily: fonts.body,
      color: colors.white,
      fontWeight: '600',
      flexShrink: 1,
      textAlign: 'center',
    },
    sectionTitleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: spacing.md,
      marginTop: spacing.xl,
      marginBottom: spacing.md,
    },
    sectionTitle: { ...heading, fontSize: 24, color: colors.text },
    sectionDetail: { fontFamily: fonts.body, color: colors.muted, fontSize: 13 },
    emptyState: { gap: spacing.sm, paddingVertical: spacing.xl },
    emptyTitle: { fontFamily: fonts.body, fontWeight: '700', fontSize: 18, color: colors.text },
    emptyBody: {
      fontFamily: fonts.body,
      color: colors.muted,
      fontSize: 15,
      lineHeight: 23,
      maxWidth: 520,
    },
    skeletonRow: {
      flexDirection: 'row',
      gap: spacing.lg,
      alignItems: 'center',
      borderRadius: radii.md,
      backgroundColor: colors.canvasSoft,
      padding: spacing.lg,
      minHeight: 80,
    },
    skeletonPhoto: {
      width: 44,
      height: 44,
      backgroundColor: colors.border,
      borderRadius: radii.sm,
    },
    skeletonLine: { height: 12, width: '75%', borderRadius: 4, backgroundColor: colors.border },
  });
