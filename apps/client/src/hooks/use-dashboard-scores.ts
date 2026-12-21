import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
interface Score {
  leagueId: string;
  matchupId: string;
  period: number;
  home: string;
  away: string;
  homePoints: number;
  awayPoints: number;
  status: string;
}
export function useDashboardScores() {
  const { user, readScope } = useSession();
  const [state, setState] = useState<{ scope: object; rows: Score[] } | null>(null);
  useEffect(() => {
    let active = true;
    if (user && supabase)
      void supabase.rpc('get_dashboard_scores').then((result) => {
        if (active && !result.error) setState({ scope: readScope, rows: result.data as Score[] });
      });
    return () => {
      active = false;
    };
  }, [user, readScope]);
  return new Map((state?.scope === readScope ? state.rows : []).map((row) => [row.leagueId, row]));
}
