import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { StyleSheet, Text, View } from 'react-native';

import {
  ActionButton,
  AppShell,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Pill,
  SectionTitle,
  useUiStyles,
} from '@/components/ui';
import { useCompetitions } from '@/hooks/use-competitions';
import { useProgramGames } from '@/hooks/use-program-games';
import { useMyLeagues } from '@/hooks/use-my-leagues';
import { useRequireUser } from '@/hooks/use-route-access';
import { heading } from '@/theme';
import { RulesLink } from '@/components/rules-link';
import { UpcomingGames } from '@/components/upcoming-games';
import { BroadcastScoreboard } from '@/components/broadcast-scoreboard';
import { useDashboardScores } from '@/hooks/use-dashboard-scores';

export default function DashboardScreen() {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  const access = useRequireUser();
  const leagueQuery = useMyLeagues();
  const leagues = leagueQuery.data;
  const scores = useDashboardScores();
  const competitionQuery = useCompetitions(access.allowed);
  const competitions = competitionQuery.data;
  const programGames = useProgramGames(competitions.map((competition) => competition.id));

  return (
    <AppShell
      eyebrow="Your season"
      title="Your season. Your leagues."
      action={
        <View style={styles.actions}>
          <ActionButton label="Join league" href="/leagues/join" variant="secondary" />
          <ActionButton label="Create league" href="/leagues/new" />
        </View>
      }
    >
      <Text style={uiStyles.body}>
        Pick up where you left off. Draft your team, get your lineup ready, and follow the
        competition.
      </Text>
      <RulesLink label="New to fantasy? Start here" />
      <SectionTitle
        title="Your leagues"
        detail={leagueQuery.loading ? 'Updating…' : `${leagues.length} total`}
      />
      {leagueQuery.error ? (
        <ErrorState message={leagueQuery.error} onRetry={leagueQuery.reload} />
      ) : null}
      {access.loading || (leagueQuery.loading && leagues.length === 0) ? (
        <LoadingState label="Loading your leagues" />
      ) : leagues.length === 0 && !leagueQuery.error ? (
        <EmptyState
          title="No leagues yet"
          body="Create a private league or enter an invitation code to join your friends."
        />
      ) : (
        <View style={styles.list}>
          {leagues.map((league) => {
            const score = scores.get(league.id);
            const drafting =
              league.draft && ['active', 'scheduled', 'paused'].includes(league.draft.status);
            const playing = league.status === 'active';
            const primaryHref = drafting
              ? `/draft/${league.draft!.id}`
              : playing
                ? `/${league.playerPoolId ? 'lineup-multisport' : 'lineup'}/${league.id}`
                : `/league/${league.id}`;
            return (
              <Card key={league.id} style={styles.leagueCard}>
                <View style={styles.leagueCopy}>
                  <Pill
                    label={
                      drafting
                        ? league.draft!.status === 'active'
                          ? 'LIVE DRAFT'
                          : 'DRAFT READY'
                        : league.status.toUpperCase()
                    }
                    tone="info"
                  />
                  <Text style={styles.leagueName}>{league.name}</Text>
                  <Text style={styles.leagueMeta}>
                    {league.leagueMode === 'brock_budget'
                      ? 'Brock Budget'
                      : league.leagueMode === 'brock_select'
                        ? 'Brock Select'
                        : 'Head-to-head'}
                    , {league.maxMembers} managers, {league.status}
                  </Text>
                </View>
                {score ? (
                  <View style={{ flex: 1, minWidth: 260 }}>
                    <BroadcastScoreboard
                      home={score.home}
                      away={score.away}
                      homePoints={score.homePoints}
                      awayPoints={score.awayPoints}
                      label={`Week ${score.period} · ${score.status}`}
                      href={`/league/${league.id}?tab=matchup`}
                    />
                  </View>
                ) : null}
                <View style={styles.actions}>
                  <ActionButton
                    label={drafting ? 'Enter draft' : 'Roster'}
                    href={drafting ? primaryHref : `/league/${league.id}?tab=roster`}
                  />
                  <ActionButton
                    label="League"
                    href={`/league/${league.id}?tab=league`}
                    variant="secondary"
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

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

const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, maxWidth: '100%', flexShrink: 1 },
    list: { gap: 12 },
    leagueCard: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 20,
      padding: 24,
    },
    leagueCopy: { flex: 1, minWidth: 160, gap: 8 },
    leagueName: { ...heading, fontSize: 28, color: colors.text },
    leagueMeta: {
      fontFamily: 'Inter',
      color: colors.muted,
      fontSize: 12,
      marginTop: 4,
      textTransform: 'capitalize',
    },
  });
