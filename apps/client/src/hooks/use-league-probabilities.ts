import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  simulateLeagueProbabilities,
  type ProbabilityInputs,
  type ProbabilityResult,
} from '@brock-fantasy/domain';
import { useSession } from '@/providers/session-provider';
import { supabase } from '@/lib/supabase';
import { webRequest } from '@/lib/web-request';

export function useLeagueProbabilities(leagueId: string, revision?: number | string) {
  const { readScope } = useSession();
  const [state, setState] = useState<{
    scope: object;
    leagueId: string;
    result: ProbabilityResult;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (!leagueId) return;
        const result =
          Platform.OS === 'web'
            ? (await webRequest<ProbabilityResult>(`/api/league/${leagueId}/forecast`)).data
            : await (async () => {
                const response = await supabase?.rpc('get_league_probability_inputs', {
                  p_league_id: leagueId,
                });
                return !response?.error && response?.data
                  ? simulateLeagueProbabilities(response.data as ProbabilityInputs)
                  : null;
              })();
        if (active && result) setState({ scope: readScope, leagueId, result });
      } catch {
        if (active) setState(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [leagueId, readScope, revision]);
  return state?.scope === readScope && state.leagueId === leagueId ? state.result : null;
}
