import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { useActivePoll, useScreenActive } from './use-active-poll';

export interface JanuaryStanding {
  id: string;
  name: string;
  points: number;
  week_points: number;
  rank: number;
}
export interface JanuaryLeaderboardData {
  periodId: string;
  page: number;
  total: number;
  hasMore: boolean;
  items: JanuaryStanding[];
  topFive: JanuaryStanding[];
  mine: JanuaryStanding | null;
}
export function useJanuaryLeaderboard(leagueId: string, periodId?: string, page = 0) {
  const { readScope } = useSession();
  const active = useScreenActive();
  const identity = useMemo(
    () => ({ leagueId, periodId, page, readScope }),
    [leagueId, periodId, page, readScope],
  );
  const latest = useRef(identity);
  const inFlight = useRef<object | null>(null);
  latest.current = identity;
  const [state, setState] = useState<{
    identity: object;
    data: JanuaryLeaderboardData | null;
    error: string | null;
  } | null>(null);
  const reload = useCallback(async () => {
    if (!leagueId || !supabase || inFlight.current === identity) return;
    inFlight.current = identity;
    try {
      const result = await supabase.rpc('get_january_leaderboard', {
        p_league_id: leagueId,
        p_period_id: periodId ?? null,
        p_page: page,
      });
      if (latest.current === identity)
        setState({
          identity,
          data: result.error ? null : (result.data as JanuaryLeaderboardData),
          error: result.error?.message ?? null,
        });
    } catch {
      if (latest.current === identity)
        setState({ identity, data: null, error: 'The leaderboard could not load' });
    } finally {
      if (inFlight.current === identity) inFlight.current = null;
    }
  }, [identity, leagueId, page, periodId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useActivePoll(reload, active && Boolean(leagueId), 30000);
  const current = state?.identity === identity ? state : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: Boolean(leagueId) && !current,
    reload,
  };
}
