import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { JanuaryAthlete, JanuarySelection } from '@brock-fantasy/domain';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { useActivePoll, useScreenActive } from './use-active-poll';

export interface JanuaryLeagueData {
  ruleVersion?: string;
  periodId: string;
  myTeamId: string | null;
  periods: { id: string; number: number; startsAt: string; endsAt: string; points?: number }[];
  catalog: (JanuaryAthlete & { eligible: boolean; points: number; periodPoints?: number })[];
  roster: {
    id: string;
    revision: number;
    captainId: string | null;
    requestedCaptainId: string | null;
    lockedAt: string | null;
    updatedAt?: string;
    entries: JanuarySelection[];
  } | null;
  carryover: { entries: JanuarySelection[]; captainId: string | null } | null;
  standings: { id: string; name: string; points: number; week_points: number }[];
}

export function useJanuaryLeague(leagueId: string, periodId?: string) {
  const { user, readScope } = useSession();
  const active = useScreenActive();
  const identity = useMemo(
    () => ({ leagueId, periodId, readScope }),
    [leagueId, periodId, readScope],
  );
  const [state, setState] = useState<{
    identity: object;
    data: JanuaryLeagueData | null;
    error: string | null;
  } | null>(null);
  const latestIdentity = useRef(identity);
  latestIdentity.current = identity;
  const unloading = useRef(false);
  const inFlight = useRef<{
    identity: object;
    controller: AbortController;
    promise: Promise<void>;
  } | null>(null);
  const reload = useCallback(
    (force = false): Promise<void> => {
      if (!supabase || !user || unloading.current) return Promise.resolve();
      if (!force && inFlight.current?.identity === identity) return inFlight.current.promise;
      inFlight.current?.controller.abort();
      const controller = new AbortController();
      const client = supabase;
      const promise = (async () => {
        try {
          const result = await client
            .rpc('get_january_league', {
              p_league_id: leagueId,
              p_period_id: periodId ?? null,
            })
            .abortSignal(controller.signal);
          if (controller.signal.aborted || latestIdentity.current !== identity) return;
          setState((current) => ({
            identity,
            data: result.error
              ? result.status >= 500 && current?.identity === identity
                ? current.data
                : null
              : (result.data as JanuaryLeagueData),
            error: result.error?.message ?? null,
          }));
        } catch {
          if (controller.signal.aborted || latestIdentity.current !== identity) return;
          setState((current) => ({
            identity,
            data: current?.identity === identity ? current.data : null,
            error: 'Weekly roster is reconnecting. Please retry.',
          }));
        } finally {
          if (inFlight.current?.controller === controller) inFlight.current = null;
        }
      })();
      inFlight.current = { identity, controller, promise };
      return promise;
    },
    [identity, leagueId, periodId, user],
  );
  useEffect(() => {
    unloading.current = false;
    // - Cancel obsolete reads before a browser navigation tears down its document
    const stop = () => {
      unloading.current = true;
      inFlight.current?.controller.abort();
    };
    const resume = () => {
      unloading.current = false;
      void reload();
    };
    if (Platform.OS === 'web') {
      window.addEventListener('pagehide', stop);
      window.addEventListener('pageshow', resume);
    }
    void reload();
    return () => {
      stop();
      if (Platform.OS === 'web') {
        window.removeEventListener('pagehide', stop);
        window.removeEventListener('pageshow', resume);
      }
    };
  }, [reload]);
  useActivePoll(reload, active, 30000);
  const current = state?.identity === identity ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: !current, reload };
}
