import type { RequestHandler } from 'expo-router/server';
import { actor } from '../../../server/session';
import { AppAccessUnavailable, withAvailability } from '../../../server/app-access';

const ACCESS_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-bf-access' : 'bf_access';
const commands: Readonly<Record<string, readonly string[]>> = {
  join_january_competition: ['p_mode', 'p_team_name', 'p_idempotency_key'],
  resolve_direct_message_report: ['p_report_id', 'p_reason', 'p_idempotency_key'],
  set_game_oua_url: ['p_game_id', 'p_url', 'p_expected_version', 'p_reason', 'p_idempotency_key'],
  set_activity_email_preferences: ['p_preferences'],
  post_direct_message: ['p_league_id', 'p_recipient_id', 'p_body', 'p_idempotency_key'],
  mark_direct_read: ['p_league_id', 'p_other_id', 'p_through_at'],
  report_direct_message: ['p_message_id', 'p_reason'],
  create_january_league: [
    'p_name',
    'p_team_name',
    'p_pool_id',
    'p_max_members',
    'p_mode',
    'p_idempotency_key',
  ],
  save_january_roster: [
    'p_league_id',
    'p_period_id',
    'p_entries',
    'p_captain_id',
    'p_expected_revision',
    'p_idempotency_key',
  ],
  admin_set_athlete_availability: [
    'p_athlete_id',
    'p_availability_status',
    'p_expected_revision',
    'p_reason',
    'p_idempotency_key',
  ],
  admin_request_participant_confirmation: ['p_match_id', 'p_idempotency_key'],
  submit_participant_confirmation: [
    'p_request_id',
    'p_role',
    'p_programs',
    'p_explanation',
    'p_idempotency_key',
  ],
  admin_review_participant_confirmation: [
    'p_request_id',
    'p_approve',
    'p_reason',
    'p_expected_updated_at',
    'p_idempotency_key',
  ],
  admin_publish_preseason_review: ['p_pool_id', 'p_expected_hash', 'p_reason', 'p_idempotency_key'],
  admin_run_participant_scan: ['p_idempotency_key'],
  admin_review_participant_match: [
    'p_match_id',
    'p_dismissed',
    'p_reason',
    'p_expected_review_id',
    'p_idempotency_key',
  ],
  configure_league_draft: [
    'p_league_id',
    'p_mode',
    'p_scheduled_for',
    'p_expected_version',
    'p_idempotency_key',
  ],
  get_league_draft_setup: ['p_league_id'],
  save_draft_preferences: [
    'p_league_id',
    'p_athlete_ids',
    'p_expected_version',
    'p_idempotency_key',
  ],
  get_service_email_preferences: [],
  set_service_email_preferences: ['p_draft_updates'],
  admin_get_draft_preferences: ['p_draft_id', 'p_fantasy_team_id', 'p_reason'],
  admin_set_participation: [
    'p_user_id',
    'p_role',
    'p_programs',
    'p_expected_revision',
    'p_reason',
    'p_idempotency_key',
  ],
  admin_accept_invitation: ['p_invitation_id'],
  admin_set_account_role: ['p_user_id', 'p_enabled', 'p_reason', 'p_idempotency_key'],
  create_beta_league: ['p_name', 'p_team_name', 'p_pool_id', 'p_max_members', 'p_idempotency_key'],
  rename_my_fantasy_team: ['p_league_id', 'p_name', 'p_idempotency_key'],
  delete_league: ['p_league_id', 'p_confirmation_name', 'p_expected_version', 'p_idempotency_key'],
  start_draft: ['p_league_id', 'p_rounds', 'p_pick_seconds', 'p_idempotency_key'],
  set_league_pick_duration: [
    'p_league_id',
    'p_pick_seconds',
    'p_expected_version',
    'p_idempotency_key',
  ],
  schedule_league_draft: [
    'p_league_id',
    'p_scheduled_for',
    'p_expected_version',
    'p_idempotency_key',
  ],
  make_draft_pick: [
    'p_draft_id',
    'p_athlete_id',
    'p_idempotency_key',
    'p_source',
    'p_expected_version',
  ],
  set_draft_queue: ['p_draft_id', 'p_athlete_ids', 'p_idempotency_key'],
  set_draft_status: ['p_draft_id', 'p_status', 'p_idempotency_key'],
  set_period_lineup: ['p_fantasy_team_id', 'p_entries', 'p_expected_version', 'p_idempotency_key'],
  add_free_agent: ['p_fantasy_team_id', 'p_athlete_in_id', 'p_athlete_out_id', 'p_idempotency_key'],
  request_waiver: ['p_fantasy_team_id', 'p_athlete_in_id', 'p_athlete_out_id', 'p_idempotency_key'],
  stage_historical_game_logs: ['p_records'],
  publish_historical_game_logs: ['p_batch_id', 'p_expected_hash', 'p_reason', 'p_idempotency_key'],
  publish_preseason_rankings: ['p_pool_id', 'p_expected_hash', 'p_reason', 'p_idempotency_key'],
  confirm_matchup_schedule: ['p_league_id', 'p_expected_signature', 'p_idempotency_key'],
  generate_matchup_schedule: ['p_league_id', 'p_starts_at', 'p_cycles', 'p_idempotency_key'],
  get_beta_lineup: ['p_fantasy_team_id'],
  get_schedule_review: [],
  review_game_schedule: [
    'p_game_id',
    'p_expected_revision',
    'p_action',
    'p_changes',
    'p_reason',
    'p_idempotency_key',
  ],
  get_athlete_adp: ['p_athlete_id', 'p_pool_id', 'p_league_size'],
  publish_game_revision: [
    'p_game_id',
    'p_expected_version',
    'p_status',
    'p_home_score',
    'p_away_score',
    'p_stats',
    'p_reason',
    'p_source_identity',
    'p_idempotency_key',
  ],
  preview_game_revision: ['p_game_id', 'p_expected_version', 'p_stats'],
  propose_trade: [
    'p_proposing_team_id',
    'p_receiving_team_id',
    'p_offered_athlete_ids',
    'p_requested_athlete_ids',
    'p_expires_at',
    'p_idempotency_key',
  ],
  respond_to_trade: ['p_trade_id', 'p_accept', 'p_idempotency_key'],
  cancel_trade: ['p_trade_id', 'p_idempotency_key'],
  vote_trade: ['p_trade_id', 'p_idempotency_key'],
  mark_notification_read: ['p_notification_id', 'p_idempotency_key'],
  join_league: ['p_invite_code', 'p_team_name', 'p_idempotency_key'],
  post_chat_message: ['p_league_id', 'p_body', 'p_idempotency_key'],
  report_chat_message: ['p_message_id', 'p_reason'],
  mute_chat_user: ['p_league_id', 'p_muted_user_id'],
  set_lineup: ['p_fantasy_team_id', 'p_game_id', 'p_entries', 'p_idempotency_key'],
};

function cookie(request: Request, name: string): string | null {
  const row = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${name}=`));
  try {
    return row ? decodeURIComponent(row.slice(name.length + 1)) : null;
  } catch {
    return null;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'cache-control': 'no-store, private',
      'content-type': 'application/json; charset=utf-8',
      pragma: 'no-cache',
      vary: 'Cookie',
    },
  });
}

function validRequest(request: Request): string | null {
  const expectedOrigin = process.env.EXPO_PUBLIC_APP_ORIGIN || new URL(request.url).origin;
  if (request.headers.get('origin') !== expectedOrigin) return 'Invalid request origin.';
  const csrf = cookie(request, 'bf_csrf');
  if (!csrf || csrf !== request.headers.get('x-csrf-token')) return 'Invalid CSRF token.';
  return null;
}

const handle: RequestHandler = async (request, params) => {
  const name = params.name;
  const allowed = typeof name === 'string' ? commands[name] : undefined;
  if (!allowed) return json({ error: 'Unknown command.' }, 404);
  const requestError = validRequest(request);
  if (requestError) return json({ error: requestError }, 403);
  const accessToken = cookie(request, ACCESS_COOKIE);
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/u, '');
  const key =
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!accessToken || !url || !key) return json({ error: 'Authentication is required.' }, 401);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return json({ error: 'Invalid request.' }, 400);
  const payload = raw as Record<string, unknown>;
  if (Object.keys(payload).some((field) => !allowed.includes(field)))
    return json({ error: 'Unexpected command input.' }, 400);
  const current = await actor(request);
  if (!current) return json({ error: 'Sign in with a verified, eligible account.' }, 401);
  const result = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: key,
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  }).catch(() => {
    throw new AppAccessUnavailable('Command confirmation unavailable.');
  });
  if (result.status >= 500) throw new AppAccessUnavailable('Command confirmation unavailable.');
  const response: unknown = await result.json().catch((): null => null);
  if (!result.ok) {
    const errorResponse =
      response && typeof response === 'object' && !Array.isArray(response)
        ? (response as Record<string, unknown>)
        : null;
    const message =
      typeof errorResponse?.message === 'string'
        ? errorResponse.message
        : 'The command could not be completed.';
    const code = typeof errorResponse?.code === 'string' ? errorResponse.code : undefined;
    const status =
      result.status === 409 || code === 'PT409'
        ? 409
        : result.status === 401 || result.status === 403
          ? 403
          : 400;
    return json({ error: message, code }, status);
  }
  const confirmed = json(response);
  if (name === 'join_league')
    confirmed.headers.append(
      'set-cookie',
      `bf_auth_next=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
    );
  return confirmed;
};

export const POST = withAvailability(handle);
