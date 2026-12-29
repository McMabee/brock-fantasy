import type { RequestHandler } from 'expo-router/server';

import { actor, apiConfig, json } from '@/server/session';
import { AppAccessUnavailable, withAvailability } from '@/server/app-access';

const tables = new Set([
  'athlete_rankings',
  'athlete_season_summaries',
  'athlete_seasons',
  'athletes',
  'audit_log',
  'chat_messages',
  'competitions',
  'draft_picks',
  'draft_queues',
  'drafts',
  'fantasy_teams',
  'games',
  'leagues',
  'lineup_entries',
  'matchups',
  'normalized_player_game_stats',
  'notifications',
  'pool_rankings',
  'roster_entries',
  'roster_slot_rules',
  'scoring_rulesets',
  'fantasy_point_events',
  'sync_errors',
  'sync_runs',
  'trade_items',
  'trades',
  'weekly_projections',
  'waiver_claims',
]);
const readRpc = new Set([
  'get_january_leaderboard',
  'get_direct_message_reports',
  'get_league_workspace',
  'get_player_period_metrics',
  'get_roster_week',
  'get_matchup_player_metrics',
  'get_week_rankings',
  'get_dashboard_scores',
  'get_league_probability_inputs',
  'get_activity_email_preferences',
  'get_direct_conversation',
  'get_league_activity',
  'get_january_context',
  'get_january_league',
  'admin_get_operations',
  'admin_get_operations_summary',
  'admin_list_leagues_filtered',
  'admin_get_ranking_seasons',
  'admin_get_ranking_review',
  'admin_list_participant_requests',
  'get_my_participant_request',
  'admin_get_league_summary',
  'admin_list_leagues',
  'admin_get_league_section',
  'admin_get_league_roster',
  'admin_get_league_chat',
  'admin_list_varsity_participants',
  'admin_get_participant',
  'admin_get_participant_scan',
  'get_notification_snapshot',
  'get_athlete_adp',
  'get_pool_adp',
  'get_draft_results',
  'get_beta_lineup',
  'get_player_insights',
  'get_player_trade_options',
  'get_matchup_preview',
  'get_matchup_detail',
  'get_player_forecast',
  'get_historical_game_logs',
  'get_preseason_rankings',
  'get_published_preseason_ranking_seasons',
  'get_published_preseason_rankings',
  'get_upcoming_program_games',
  'preview_preseason_rankings',
  'get_my_participation',
  'admin_find_participants',
  'get_league_standings',
  'get_league_creation_context',
]);

function forwardedHeaders(request: Request, key: string, token: string): Headers {
  const headers = new Headers({ apikey: key, authorization: `Bearer ${token}` });
  for (const name of [
    'accept',
    'accept-profile',
    'content-type',
    'prefer',
    'range',
    'range-unit',
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

const handle: RequestHandler = async (request) => {
  const current = await actor(request);
  const config = apiConfig();
  if (!current || !config) return json({ error: 'Authentication is required.' }, 401);
  const raw = new URL(request.url).searchParams.get('path');
  if (!raw || !raw.startsWith('/rest/v1/')) return json({ error: 'Invalid data path.' }, 400);
  const path = new URL(raw, 'http://same-origin.invalid');
  const parts = path.pathname.split('/').filter(Boolean);
  const resource = parts[2];
  const rpcName = resource === 'rpc' ? parts[3] : null;
  const isReadTable = Boolean(resource && tables.has(resource));
  const isReadRpc = Boolean(rpcName && readRpc.has(rpcName));
  const method = request.method.toUpperCase();
  if ((!isReadTable || !['GET', 'HEAD'].includes(method)) && (!isReadRpc || method !== 'POST')) {
    return json({ error: 'Data operation is not allowlisted.' }, 403);
  }
  const upstream = await fetch(`${config.url}${path.pathname}${path.search}`, {
    method,
    headers: forwardedHeaders(request, config.key, current.accessToken),
    ...(method === 'POST' ? { body: await request.text() } : {}),
    signal: AbortSignal.timeout(8000),
  }).catch(() => {
    throw new AppAccessUnavailable('Data service unavailable.');
  });
  if (upstream.status >= 500) throw new AppAccessUnavailable('Data service unavailable.');
  const headers = new Headers({
    'cache-control': 'no-store, private',
    pragma: 'no-cache',
    vary: 'Cookie',
    'content-type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
  });
  const count = upstream.headers.get('content-range');
  if (count) headers.set('content-range', count);
  return new Response(method === 'HEAD' ? null : await upstream.text(), {
    status: upstream.status,
    headers,
  });
};

export const GET = withAvailability(handle);
export const HEAD = GET;
export const POST = GET;
