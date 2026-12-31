import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { StyleSheet, View } from 'react-native';

import {
  ActionButton,
  AppShell,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionTitle,
} from '@/components/ui';
import { useCompetitions } from '@/hooks/use-competitions';
import { useProgramGames } from '@/hooks/use-program-games';
import { useMyLeagues } from '@/hooks/use-my-leagues';
import { useRequireUser } from '@/hooks/use-route-access';
import { useState } from 'react';
import type { LeagueMode } from '@brock-fantasy/domain';
import { TabList, TabPanel } from '@/components/tabs';
import { JanuaryEntry } from '@/components/january-entry';
import { DashboardLeagueCard } from '@/components/dashboard-league-card';
import { RulesLink } from '@/components/rules-link';
import { UpcomingGames } from '@/components/upcoming-games';
import { useDashboardScores } from '@/hooks/use-dashboard-scores';

export default function DashboardScreen() {
  const styles = useThemedStyles(createStyles);
  const access = useRequireUser();
  const leagueQuery = useMyLeagues();
  const [section, setSection] = useState<LeagueMode>('classic');
  const leagues = leagueQuery.data.filter((league) => (league.leagueMode ?? 'classic') === section);
  const scores = useDashboardScores();
  const competitionQuery = useCompetitions(access.allowed);
  const competitions = competitionQuery.data;
  const programGames = useProgramGames(competitions.map((competition) => competition.id));

  return (
    <AppShell
      title="Your leagues"
      action={
        <View style={styles.actions}>
          <ActionButton label="Join league" href="/leagues/join" variant="secondary" />
          <ActionButton label="Create league" href="/leagues/new" />
        </View>
      }
    >
      <TabList
        id="competition-formats"
        label="Competition formats"
        selected={section}
        onChange={setSection}
        options={[
          { value: 'classic', label: 'Head-to-head' },
          { value: 'brock_budget', label: 'Brock Budget' },
          { value: 'brock_select', label: 'Brock Select' },
        ]}
      />
      <TabPanel id="competition-formats" selected={section}>
        {section !== 'classic' ? <JanuaryEntry key={section} mode={section} /> : null}
        <RulesLink label="New to fantasy? Start here" />
        <SectionTitle title={section === 'classic' ? 'Your teams' : 'Your entry'} />
        {leagueQuery.error ? (
          <ErrorState message={leagueQuery.error} onRetry={leagueQuery.reload} />
        ) : null}
        {access.loading || (leagueQuery.loading && leagues.length === 0) ? (
          <LoadingState label="Loading your leagues" />
        ) : leagues.length === 0 && !leagueQuery.error ? (
          <EmptyState
            title="No leagues yet"
            body={
              section === 'classic'
                ? 'Create a private league or enter an invitation code to join your friends.'
                : 'Enter the shared competition above to start building your roster.'
            }
          />
        ) : (
          <View style={styles.list}>
            {leagues.map((league) => (
              <DashboardLeagueCard key={league.id} league={league} score={scores.get(league.id)} />
            ))}
          </View>
        )}
      </TabPanel>
      <SectionTitle title="Scores" detail="Official results and upcoming Brock games" />
      {competitionQuery.loading || programGames.loading ? (
        <LoadingState label="Loading upcoming games" rows={2} />
      ) : competitionQuery.error || programGames.error ? (
        <ErrorState
          message={competitionQuery.error ?? programGames.error!}
          onRetry={programGames.reload}
        />
      ) : competitions.length === 0 ? (
        <EmptyState
          title="Season data is not active"
          body="Official roster and schedule information will be provided shortly."
        />
      ) : (
        <UpcomingGames competitions={competitions} games={programGames.games} />
      )}
    </AppShell>
  );
}

const createStyles = (_colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, maxWidth: '100%', flexShrink: 1 },
    list: { gap: 12 },
  });
