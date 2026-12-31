import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { useActivePoll, useScreenActive } from './use-active-poll';
import type { JanuaryLeaderboardData } from './use-january-leaderboard';
export interface DashboardScore {
  leagueId: string;
  matchupId: string | null;
  period: number;
  home: string;
  away: string;
  homePoints: number;
  awayPoints: number;
  status: string;
  record?: { rank: number; wins: number; losses: number; ties: number } | null;
  january?: Omit<JanuaryLeaderboardData, 'items'> | null;
}
export function useDashboardScores() {
  const { user, readScope } = useSession();
  const [state, setState] = useState<{ scope: object; rows: DashboardScore[] } | null>(null);
  const active = useScreenActive();
  const latestScope = useRef(readScope);
  latestScope.current = readScope;
  const reload = useCallback(async () => {
    if (!user || !supabase) return;
    try {
      const result = await supabase.rpc('get_dashboard_scores');
      if (latestScope.current === readScope && !result.error)
        setState({ scope: readScope, rows: result.data as DashboardScore[] });
    } catch {
      // - Keep the previous score until a later refresh succeeds
    }
  }, [user, readScope]);
  useActivePoll(reload, active && Boolean(user), 30000);
  return new Map((state?.scope === readScope ? state.rows : []).map((row) => [row.leagueId, row]));
}
