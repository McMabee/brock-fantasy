const analyticsOrigins = new Set(['https://beta.brockfantasy.ca', 'https://play.brockfantasy.ca']);
const pagePaths = new Set([
  '/',
  '/auth',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/mfa',
  '/dashboard',
  '/players',
  '/rules',
  '/terms',
  '/account',
  '/cookies',
  '/privacy',
  '/feedback',
  '/accessibility',
  '/account-deletion',
  '/email-preferences',
  '/leagues/new',
  '/leagues/join',
  '/admin',
  '/admin/accounts',
  '/admin/athletes',
  '/admin/games',
  '/admin/history',
  '/admin/import',
  '/admin/leagues',
  '/admin/message-reports',
  '/admin/participants',
  '/admin/rankings',
  '/admin/schedules',
  '/admin/alerts',
  '/admin/syncs',
  '/admin/audit',
]);
const policyPages = new Set([
  'accessibility-statement',
  'account-deletion-notice',
  'athlete-abuse-harassment-policy',
  'availability-notice',
  'community-moderation-guidelines',
  'cookie-policy',
  'data-minimization',
  'data-retention-schedule',
  'data-rights-statement',
  'delayed-data-notice',
  'gambling-policy',
  'privacy-notice',
  'support-policy',
  'terms-of-use',
]);
const leagueTabs = new Set([
  'roster',
  'matchup',
  'scores',
  'players',
  'standings',
  'chat',
  'league',
]);
const dynamicPaths = [
  [/^\/league\/[^/]+\/teams\/[^/]+$/u, '/league/[id]/teams/[teamId]'],
  [/^\/league\/[^/]+$/u, '/league/[id]'],
  [/^\/players\/[^/]+$/u, '/players/[id]'],
  [/^\/draft\/[^/]+$/u, '/draft/[id]'],
  [/^\/draft-results\/[^/]+$/u, '/draft-results/[id]'],
  [/^\/admin\/leagues\/[^/]+$/u, '/admin/leagues/[id]'],
  [/^\/participation\/confirm\/[^/]+$/u, '/participation/confirm/[id]'],
  [
    /^\/(lineup|lineup-beta|lineup-multisport|matchups|commissioner|transactions|draft-preferences)\/[^/]+$/u,
    '',
  ],
];

/** @param {string} origin */
export function isAnalyticsOrigin(origin) {
  return analyticsOrigins.has(origin);
}

/**
 * - Group records by screen and retain only known league tabs
 * @param {string} pathname
 * @param {string | undefined} [tab]
 * @returns {string | null}
 */
export function analyticsPagePath(pathname, tab) {
  const path = pathname.replace(/\/$/u, '') || '/';
  if (pagePaths.has(path)) return path;
  const policy = /^\/policies\/([a-z-]+)\.html$/u.exec(path)?.[1];
  if (policy && policyPages.has(policy)) return path;
  for (const [pattern, template] of dynamicPaths) {
    if (!pattern.test(path)) continue;
    if (template === '/league/[id]')
      return `${template}/${leagueTabs.has(tab ?? '') ? tab : 'roster'}`;
    return template || `/${path.split('/')[1]}/[leagueId]`;
  }
  // - Accept our already-grouped league screen without retaining arbitrary path values
  const grouped = /^\/league\/\[id\]\/([a-z]+)$/u.exec(path)?.[1];
  return grouped && leagueTabs.has(grouped) ? path : null;
}

/**
 * - Send page views only and discard query strings, fragments and record identifiers
 * @param {{ type: 'pageview' | 'event', url: string }} event
 * @returns {{ type: 'pageview', url: string } | null}
 */
export function sanitizeAnalyticsEvent(event) {
  if (event.type !== 'pageview') return null;
  try {
    const url = new URL(event.url);
    if (!isAnalyticsOrigin(url.origin) || url.username || url.password) return null;
    const path = analyticsPagePath(url.pathname, url.searchParams.get('tab') ?? undefined);
    return path ? { type: 'pageview', url: `${url.origin}${path}` } : null;
  } catch {
    return null;
  }
}
