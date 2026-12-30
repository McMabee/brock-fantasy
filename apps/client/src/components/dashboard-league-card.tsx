import { Text, View } from 'react-native';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import { ActionButton, Card, Pill, useUiStyles } from './ui';
import { BroadcastScoreboard } from './broadcast-scoreboard';
import { JanuaryTopFive, ordinal } from './january-leaderboard';
import { useLeagueProbabilities } from '@/hooks/use-league-probabilities';
import type { useMyLeagues } from '@/hooks/use-my-leagues';
import type { DashboardScore } from '@/hooks/use-dashboard-scores';
import { useThemeColors } from '@/providers/theme-provider';
import { heading } from '@/theme';

export function DashboardLeagueCard({
  league,
  score,
}: {
  league: ReturnType<typeof useMyLeagues>['data'][number];
  score?: DashboardScore | undefined;
}) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  const january = league.leagueMode === 'brock_budget' || league.leagueMode === 'brock_select';
  const forecast = useLeagueProbabilities(
    !january && score?.matchupId ? league.id : '',
    `${league.stateVersion}:${score?.period}:${score?.homePoints}:${score?.awayPoints}`,
  );
  const estimate = score?.matchupId ? forecast?.matchups[score.matchupId] : null;
  const drafting = league.draft && ['active', 'scheduled', 'paused'].includes(league.draft.status);
  const record = score?.record;
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ gap: 8 }}>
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
        <Text style={{ ...heading, fontSize: 24, color: colors.text }}>{league.name}</Text>
        <Text style={ui.body}>
          {january
            ? league.leagueMode === 'brock_budget'
              ? 'Brock Budget'
              : 'Brock Select'
            : 'Head-to-head'}
          , {score?.january?.total ?? league.maxMembers ?? league.memberCount ?? 0} managers,{' '}
          {league.status}
        </Text>
        {record ? (
          <Text style={ui.label}>
            {record.wins}–{record.losses}
            {record.ties ? `–${record.ties}` : ''} · {ordinal(record.rank)}
          </Text>
        ) : null}
        {score?.january?.mine ? (
          <Text style={ui.title}>
            {formatFantasyPoints(score.january.mine.points)} points ·{' '}
            {ordinal(score.january.mine.rank)}
          </Text>
        ) : null}
      </View>
      {january ? (
        <JanuaryTopFive rows={score?.january?.topFive ?? []} />
      ) : score?.matchupId ? (
        <>
          <BroadcastScoreboard
            home={score.home}
            away={score.away}
            homePoints={score.homePoints}
            awayPoints={score.awayPoints}
            homeProjection={estimate?.homeProjection}
            awayProjection={estimate?.awayProjection}
            probability={estimate?.home ?? null}
            status={score.status}
            compact
            label={`Week ${score.period} · ${score.status}`}
            href={`/league/${league.id}?tab=matchup`}
          />
          {forecast && !forecast.available ? <Text style={ui.body}>{forecast.reason}</Text> : null}
        </>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <ActionButton
          size="compact"
          label={drafting ? 'Enter draft' : 'Roster'}
          href={drafting ? `/draft/${league.draft!.id}` : `/league/${league.id}?tab=roster`}
        />
        <ActionButton
          size="compact"
          label={january ? 'Leaderboard' : 'League'}
          href={`/league/${league.id}?tab=${january ? 'leaderboard' : 'league'}`}
          variant="secondary"
        />
      </View>
    </Card>
  );
}
