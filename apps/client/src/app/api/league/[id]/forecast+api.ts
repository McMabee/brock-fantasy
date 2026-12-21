import { simulateLeagueProbabilities, type ProbabilityInputs } from '@brock-fantasy/domain';
import type { RequestHandler } from 'expo-router/server';
import { actor, apiConfig, json } from '@/server/session';
import { withAvailability } from '@/server/app-access';

export const GET: RequestHandler = withAvailability(async (request, params) => {
  const current = await actor(request),
    config = apiConfig();
  if (!current || !config) return json({ error: 'Authentication required' }, 401);
  if (typeof params.id !== 'string' || !/^[0-9a-f-]{36}$/iu.test(params.id))
    return json({ error: 'Invalid league' }, 400);
  const response = await fetch(`${config.url}/rest/v1/rpc/get_league_probability_inputs`, {
    method: 'POST',
    headers: {
      apikey: config.key,
      authorization: `Bearer ${current.accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_league_id: params.id }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    return json(
      { error: 'League estimates are unavailable' },
      response.status === 401 || response.status === 403 ? 403 : 503,
    );
  const input = (await response.json()) as ProbabilityInputs | null;
  return json(
    input
      ? { ...simulateLeagueProbabilities(input), calculatedAt: new Date().toISOString() }
      : {
          available: false,
          reason: 'This competition uses a points leaderboard',
          playoff: {},
          matchups: {},
        },
  );
});
