import { Redirect, useLocalSearchParams } from 'expo-router';
import { WorkspaceFrame } from '@/components/workspace-frame';
import { LeaguePlayers } from '@/components/league-players';
import { LeagueDataContext, useLeague } from '@/hooks/use-league';
import { useRequireUser } from '@/hooks/use-route-access';
export default function TransactionsScreen() {
  useRequireUser();
  const { leagueId, id, q } = useLocalSearchParams<{
    leagueId?: string;
    id?: string;
    q?: string;
  }>();
  const data = useLeague(leagueId ?? id, undefined, 'players');
  if (data.league?.leagueMode && data.league.leagueMode !== 'classic')
    return <Redirect href={`/league/${leagueId ?? id}?tab=players`} />;
  return (
    <WorkspaceFrame title="Players" eyebrow="Your next roster move">
      <LeagueDataContext.Provider value={data}>
        <LeaguePlayers
          key={leagueId ?? id}
          leagueId={leagueId ?? id ?? ''}
          initialSearch={q ?? ''}
        />
      </LeagueDataContext.Provider>
    </WorkspaceFrame>
  );
}
