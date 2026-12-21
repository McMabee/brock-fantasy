import { useLocalSearchParams } from 'expo-router';
import { WorkspaceFrame } from '@/components/workspace-frame';
import { LeaguePlayers } from '@/components/league-players';
import { useRequireUser } from '@/hooks/use-route-access';
export default function TransactionsScreen() {
  useRequireUser();
  const { leagueId, id, q } = useLocalSearchParams<{
    leagueId?: string;
    id?: string;
    q?: string;
  }>();
  return (
    <WorkspaceFrame title="Players" eyebrow="Your next roster move">
      <LeaguePlayers key={leagueId ?? id} leagueId={leagueId ?? id ?? ''} initialSearch={q ?? ''} />
    </WorkspaceFrame>
  );
}
