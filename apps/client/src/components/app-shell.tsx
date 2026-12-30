import { useResponsiveDimensions as useWindowDimensions } from '@/hooks/use-responsive-dimensions';
import { Link, usePathname } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import darkLogo from '../../assets/brock-fantasy-logo.png';
import lightLogo from '../../assets/brock-fantasy-logo-light.png';
import { ASSOCIATION_INSTAGRAM_URL } from '@/lib/association';
import { useSession } from '@/providers/session-provider';
import { useTheme, useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { heading, radii, spacing } from '@/theme';
import { useNotifications } from '@/hooks/use-notifications';
import { DeveloperWatermark } from './developer-watermark';
import { HelpMenu } from './help-menu';
import { CookieNotice, CookieSettings } from './cookie-notice';
import { PressableLink } from './pressable-link';
import { Icon } from './icon';
import { ActionDockHost, ActionDockProvider } from './action-dock';

export function AppShell({
  children,
  title,
  eyebrow,
  action,
  workspace = false,
}: {
  children: ReactNode;
  title?: string;
  eyebrow?: string;
  action?: ReactNode;
  workspace?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const { user, error: sessionError } = useSession();
  const { unreadCount } = useNotifications();
  const { mode, toggleMode, palette } = useTheme();
  useEffect(() => {
    if (typeof document !== 'undefined')
      document.title = title ? `${title} | Brock Fantasy` : 'Brock Fantasy';
  }, [title]);
  const wide = width >= 1024;
  const navigation = [
    {
      label: 'Home',
      href: '/dashboard',
      icon: 'home',
      active:
        pathname === '/dashboard' ||
        pathname === '/' ||
        /^\/(league|matchups|draft|draft-results|lineup|lineup-multisport|transactions|commissioner|leagues)\//u.test(
          pathname,
        ),
    },
    {
      label: 'Player Rankings',
      href: '/players',
      icon: 'players',
      active: pathname.startsWith('/players'),
    },
    {
      label: 'Notifications',
      href: '/notifications',
      icon: 'notifications',
      active: pathname === '/notifications',
    },
    {
      label: 'Account',
      href: user ? '/account' : '/auth',
      icon: 'account',
      active: ['/account', '/auth', '/mfa'].includes(pathname),
    },
  ] as const;
  const navItems = navigation.map((item) => (
    <PressableLink
      key={item.label}
      href={item.href}
      accessibilityRole="link"
      aria-current={item.active ? 'page' : undefined}
      accessibilityLabel={
        item.label +
        (item.label === 'Notifications' && unreadCount ? `, ${unreadCount} unread` : '')
      }
      style={({ pressed }) => [
        styles.navItem,
        wide ? styles.navItemWide : styles.navItemMobile,
        item.active && styles.navActive,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Icon name={item.icon} color={item.active ? colors.white : colors.muted} />
      <Text
        numberOfLines={2}
        style={[styles.navLabel, !wide && styles.navLabelMobile, item.active && styles.navSelected]}
      >
        {item.label}
      </Text>
      {wide && item.label === 'Notifications' && unreadCount > 0 ? (
        <Text style={styles.unread}>{unreadCount}</Text>
      ) : null}
    </PressableLink>
  ));
  const brand = (
    <PressableLink
      href={user ? '/dashboard' : '/'}
      accessibilityRole="link"
      accessibilityLabel="Brock Fantasy home"
      style={styles.brandRow}
    >
      <Image
        accessibilityLabel="Brock Fantasy logo"
        resizeMode="contain"
        source={mode === 'dark' ? darkLogo : lightLogo}
        style={styles.logo}
      />
      <View>
        <Text style={styles.brandTitle}>BROCK</Text>
        <Text style={styles.brandSubtitle}>FANTASY</Text>
      </View>
    </PressableLink>
  );

  return (
    <ActionDockProvider>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.appFrame}>
          {wide ? (
            <View style={styles.sidebar}>
              {brand}
              <View
                role="navigation"
                accessibilityLabel="Main navigation"
                style={styles.sidebarLinks}
              >
                {navItems}
              </View>
              <View style={styles.sidebarFoot}>
                <Text style={styles.sidebarNote}>Brock varsity athletics</Text>
              </View>
            </View>
          ) : null}
          <View style={styles.mainFrame}>
            <View style={styles.topbar}>
              {wide ? <Text style={styles.topbarTitle}>2026–27 season</Text> : brand}
              <View style={styles.topbarActions}>
                <HelpMenu />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
                  onPress={toggleMode}
                  style={[
                    styles.themeToggle,
                    { borderColor: palette.border, backgroundColor: palette.canvasSoft },
                  ]}
                >
                  <Text style={[styles.themeToggleText, { color: palette.text }]}>
                    {mode === 'dark' ? 'Light' : 'Dark'}
                  </Text>
                </Pressable>
                {wide ? (
                  <PressableLink
                    href={user ? '/account' : '/auth'}
                    accessibilityRole="link"
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <Text style={styles.navLink}>{user ? 'Account' : 'Sign in'}</Text>
                  </PressableLink>
                ) : null}
              </View>
            </View>
            <ScrollView dataSet={{ bfScroll: 'true' }} contentContainerStyle={styles.scrollContent}>
              <View
                key={pathname}
                dataSet={{ bfPage: 'true' }}
                style={[styles.page, wide && styles.pageWide, workspace && styles.workspacePage]}
              >
                {sessionError ? (
                  <Text accessibilityRole="alert" style={{ color: colors.danger }}>
                    {sessionError}
                  </Text>
                ) : null}
                <CookieNotice />
                {title ? (
                  <View style={styles.pageHeading}>
                    <View style={styles.pageHeadingCopy}>
                      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
                      <Text accessibilityRole="header" aria-level={1} style={styles.pageTitle}>
                        {title}
                      </Text>
                    </View>
                    {action}
                  </View>
                ) : null}
                {children}
                <View role="contentinfo" style={styles.footer}>
                  <Text style={styles.footerBrand}>BROCK FANTASY</Text>
                  <View style={styles.footerLinks}>
                    <CookieSettings />
                    <Link href="/accessibility" style={styles.footerLink}>
                      Accessibility
                    </Link>
                    <PressableLink
                      href="/rules"
                      accessibilityRole="link"
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <Text style={styles.footerLink}>Rules</Text>
                    </PressableLink>
                    <PressableLink
                      href="/privacy"
                      accessibilityRole="link"
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <Text style={styles.footerLink}>Privacy</Text>
                    </PressableLink>
                    <PressableLink
                      href="/terms"
                      accessibilityRole="link"
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <Text style={styles.footerLink}>Terms</Text>
                    </PressableLink>
                    <PressableLink
                      href="/account-deletion"
                      accessibilityRole="link"
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <Text style={styles.footerLink}>Delete account</Text>
                    </PressableLink>
                    <Link
                      href={ASSOCIATION_INSTAGRAM_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      accessibilityRole="link"
                      accessibilityLabel="Brock Fantasy Association on Instagram: @therealbrockfantasy"
                      style={styles.footerLink}
                    >
                      Association Instagram
                    </Link>
                    <DeveloperWatermark />
                  </View>
                </View>
              </View>
            </ScrollView>
            <ActionDockHost />
          </View>
        </View>
        {!wide ? (
          <View role="navigation" accessibilityLabel="Main navigation" style={styles.bottomNav}>
            {navItems}
          </View>
        ) : null}
      </SafeAreaView>
    </ActionDockProvider>
  );
}

const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.canvas },
    appFrame: { flex: 1, flexDirection: 'row', minHeight: 0 },
    mainFrame: { flex: 1, minWidth: 0, minHeight: 0 },
    sidebar: {
      width: 208,
      padding: spacing.lg,
      backgroundColor: colors.canvasSoft,
      borderRightColor: colors.border,
      borderRightWidth: 1,
      gap: spacing.xxl,
    },
    sidebarLinks: { gap: spacing.xs },
    sidebarFoot: { marginTop: 'auto', paddingTop: spacing.xl },
    sidebarNote: { fontFamily: 'Inter', color: colors.muted, fontSize: 12, lineHeight: 18 },
    navItem: { minHeight: 48, alignItems: 'center', gap: spacing.md, borderRadius: radii.sm },
    navItemWide: { flexDirection: 'row', paddingHorizontal: spacing.md },
    navItemMobile: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
    },
    navActive: { backgroundColor: colors.navy },
    navSelected: { color: colors.white },
    navLabel: {
      fontFamily: 'Inter',
      color: colors.muted,
      fontSize: 13,
      fontWeight: '600',
      flexShrink: 1,
    },
    navLabelMobile: { fontSize: 11, textAlign: 'center' },
    unread: {
      fontFamily: 'Inter',
      color: colors.white,
      backgroundColor: colors.action,
      borderRadius: radii.sm,
      fontSize: 12,
      fontWeight: '700',
      minWidth: 22,
      textAlign: 'center',
      padding: 3,
      marginLeft: 'auto',
      fontVariant: ['tabular-nums'],
    },
    bottomNav: {
      flexDirection: 'row',
      backgroundColor: colors.topbar,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      padding: spacing.sm,
    },
    brandTitle: { ...heading, fontSize: 24, lineHeight: 26, color: colors.text },
    brandSubtitle: {
      fontFamily: 'Inter',
      color: colors.muted,
      fontWeight: '700',
      fontSize: 9,
      letterSpacing: 2.3,
    },
    topbarTitle: { fontFamily: 'Inter', fontSize: 14, color: colors.muted },
    workspacePage: { maxWidth: 1800 },
    topbar: {
      minHeight: 72,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.topbar,
      zIndex: 2,
    },
    brandRow: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 },
    logo: { width: 38, height: 44 },
    topbarActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    themeToggle: {
      borderWidth: 1,
      borderRadius: radii.sm,
      paddingHorizontal: 10,
      minHeight: 44,
      minWidth: 60,
      alignItems: 'center',
      justifyContent: 'center',
    },
    themeToggleText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600' },
    navLink: { fontFamily: 'Inter', color: colors.text, fontSize: 14, fontWeight: '600' },
    scrollContent: { flexGrow: 1 },
    page: {
      width: '100%',
      maxWidth: 1180,
      alignSelf: 'center',
      padding: spacing.lg,
      paddingBottom: spacing.xxl,
    },
    pageWide: { padding: spacing.xxl },
    pageHeading: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.lg,
      marginBottom: spacing.xl,
    },
    pageHeadingCopy: { flexShrink: 1 },
    eyebrow: {
      fontFamily: 'Inter',
      color: colors.muted,
      fontSize: 13,
      lineHeight: 20,
      marginBottom: spacing.xs,
    },
    pageTitle: { ...heading, fontSize: 32, lineHeight: 38, color: colors.text },
    footer: {
      borderTopColor: colors.border,
      borderTopWidth: 1,
      marginTop: spacing.xxl,
      paddingTop: spacing.lg,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.lg,
    },
    footerBrand: { fontFamily: 'Inter', color: colors.muted, fontSize: 11, fontWeight: '700' },
    footerLinks: {
      maxWidth: '100%',
      flexShrink: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.md,
    },
    footerLink: {
      fontFamily: 'Inter',
      color: colors.link,
      fontSize: 12,
      textDecorationLine: 'underline',
      minHeight: 44,
      lineHeight: 44,
    },
  });
