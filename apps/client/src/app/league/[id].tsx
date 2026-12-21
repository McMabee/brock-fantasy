import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatFantasyPoints } from '@brock-fantasy/domain';
import {
  ActionButton,
  AppShell,
  Card,
  ErrorState,
  LoadingState,
  SectionTitle,
  useUiStyles,
} from '@/components/ui';
import { WorkspacePanel } from '@/components/workspace-frame';
import { LeagueSettings } from '@/components/league-settings';
import { LeagueActivity } from '@/components/league-activity';
import { LeagueChat } from '@/components/league-chat';
import { JanuaryLeague } from '@/components/january-league';
import { LeagueRoster } from '@/components/league-roster';
import { PlayoffBracket } from '@/components/playoff-bracket';
import { useLeague, LeagueDataContext } from '@/hooks/use-league';
import { useLeagueProbabilities } from '@/hooks/use-league-probabilities';
import { useRequireUser } from '@/hooks/use-route-access';
import { useSession } from '@/providers/session-provider';
import { useThemeColors } from '@/providers/theme-provider';

const Lineup = lazy(() => import('../lineup-multisport/[leagueId]'));
const Players = lazy(() => import('../transactions/[leagueId]'));
const Matchup = lazy(() => import('../matchups/[leagueId]'));
const TABS = ['roster', 'matchup', 'players', 'standings', 'chat', 'league'] as const;
type Tab = (typeof TABS)[number];
const tabFor = (value?: string): Tab =>
  value === 'overview'
    ? 'matchup'
    : value === 'settings'
      ? 'league'
      : (TABS.find((tab) => tab === value) ?? 'roster');

export default function LeagueScreen() {
  useRequireUser();
  const {
    id = '',
    teamId,
    tab: requested,
    recipient,
  } = useLocalSearchParams<{ id: string; teamId?: string; tab?: string; recipient?: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(teamId ? 'roster' : tabFor(requested));
  const [viewedTeamId, setViewedTeamId] = useState(teamId);
  const data = useLeague(id, viewedTeamId, tab);
  const { league, teams } = data;
  const probabilities = useLeagueProbabilities(tab === 'standings' ? id : '', league?.stateVersion);
  const { user } = useSession();
  const ui = useUiStyles();
  const colors = useThemeColors();
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    setTab(teamId ? 'roster' : tabFor(requested));
    setViewedTeamId(teamId);
  }, [requested, teamId]);
  const teamNames = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams]);
  const january =
    league?.leagueMode === 'brock_budget' || league?.leagueMode === 'brock_select'
      ? league.leagueMode
      : null;
  const choose = (value: Tab) => {
    setTab(value);
    router.setParams({ tab: value });
  };
  const invite = async () => {
    const url = `${process.env.EXPO_PUBLIC_APP_ORIGIN ?? 'https://play.brockfantasy.ca'}/leagues/join?code=${encodeURIComponent(league?.inviteCode ?? '')}`;
    try {
      if (Platform.OS === 'web') await navigator.clipboard.writeText(url);
      else await Share.share({ message: url });
      setMessage('Invite link ready to share');
    } catch {
      setMessage('Could not copy the link. You can share the invitation code.');
    }
  };
  return (
    <AppShell
      eyebrow={january ? 'January competition' : 'Your league headquarters'}
      title={league?.name ?? 'Your league'}
    >
      {data.loading && !league ? (
        <LoadingState label="Loading league" />
      ) : !league ? (
        <ErrorState message={data.error ?? 'League not found'} onRetry={() => void data.reload()} />
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 12,
              marginBottom: 18,
            }}
          >
            <Text style={[ui.body, { flex: 1 }]}>
              {teams.length}/{league.maxMembers} managers ·{' '}
              {january ? 'Shared selections · Weekly locks' : 'Head-to-head'} · {league.status}
            </Text>
            {league.status === 'setup' ? (
              <>
                <Text selectable style={ui.label}>
                  {league.inviteCode}
                </Text>
                {league.commissionerId === user?.id ? (
                  <ActionButton
                    label="Copy invite link"
                    variant="secondary"
                    onPress={() => void invite()}
                  />
                ) : null}
              </>
            ) : null}
            {data.draftId && data.draftStatus !== 'complete' ? (
              <ActionButton label="Enter draft" href={`/draft/${data.draftId}`} />
            ) : null}
          </View>
          {message ? (
            <Text accessibilityLiveRegion="polite" style={ui.body}>
              {message}
            </Text>
          ) : null}
          <View
            accessibilityRole="tablist"
            accessibilityLabel="League sections"
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              marginBottom: 20,
            }}
          >
            {TABS.map((value) => (
              <View
                key={value}
                style={{
                  borderBottomWidth: 3,
                  borderBottomColor: value === tab ? colors.action : 'transparent',
                }}
              >
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: value === tab }}
                  aria-selected={value === tab}
                  style={{ minHeight: 48, paddingHorizontal: 18, justifyContent: 'center' }}
                  onPress={() => choose(value)}
                >
                  <Text
                    style={[
                      ui.label,
                      { color: colors.text, fontWeight: value === tab ? '800' : '500' },
                    ]}
                  >
                    {value === 'matchup' && january
                      ? 'Scores'
                      : value[0]!.toUpperCase() + value.slice(1)}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
          <Suspense fallback={<LoadingState label={`Opening ${tab}`} rows={3} />}>
            <LeagueDataContext.Provider value={data}>
              <WorkspacePanel>
                {tab === 'roster' ? (
                  january ? (
                    <JanuaryLeague leagueId={id} mode={january} />
                  ) : (
                    <View style={{ gap: 16 }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {teams.map((team) => (
                          <ActionButton
                            key={team.id}
                            label={team.name}
                            variant={
                              (viewedTeamId ?? data.myTeamId) === team.id ? 'primary' : 'secondary'
                            }
                            onPress={() => setViewedTeamId(team.id)}
                          />
                        ))}
                      </View>
                      {(!viewedTeamId || viewedTeamId === data.myTeamId) &&
                      league.playerPoolId &&
                      data.draftStatus === 'complete' ? (
                        <Lineup />
                      ) : (
                        <LeagueRoster
                          entries={data.roster}
                          poolId={league.playerPoolId}
                          editable={!viewedTeamId || viewedTeamId === data.myTeamId}
                          leagueId={id}
                          betaLeague={Boolean(league.playerPoolId)}
                          varsity={league.rosterFormat === 'varsity'}
                          teamName={
                            teamNames.get(viewedTeamId ?? data.myTeamId ?? '') ?? 'Your roster'
                          }
                        />
                      )}
                    </View>
                  )
                ) : null}
                {tab === 'matchup' ? (
                  january ? (
                    <JanuaryLeague leagueId={id} mode={january} view="standings" />
                  ) : (
                    <Matchup />
                  )
                ) : null}
                {tab === 'players' ? (
                  january ? (
                    <JanuaryLeague leagueId={id} mode={january} />
                  ) : (
                    <Players />
                  )
                ) : null}
                {tab === 'standings' ? (
                  january ? (
                    <JanuaryLeague leagueId={id} mode={january} view="standings" />
                  ) : (
                    <View style={{ gap: 18 }}>
                      <SectionTitle
                        title="League standings"
                        detail="Win percentage · Head-to-head · Points for"
                      />
                      <Card>
                        {data.standings.map((row) => (
                          <View
                            key={row.fantasyTeamId}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 12,
                              paddingVertical: 12,
                            }}
                          >
                            <Text style={ui.title}>{row.rank}</Text>
                            <View style={{ flex: 1 }}>
                              <ActionButton
                                label={teamNames.get(row.fantasyTeamId) ?? 'Team'}
                                variant="ghost"
                                href={`/league/${id}/teams/${row.fantasyTeamId}`}
                              />
                            </View>
                            <Text style={ui.body}>
                              {row.wins}–{row.losses}–{row.ties}
                            </Text>
                            <Text style={ui.title}>{formatFantasyPoints(row.pointsFor)}</Text>
                            <Text style={ui.label}>
                              {probabilities?.available
                                ? `${Math.round((probabilities.playoff[row.fantasyTeamId] ?? 0) * 100)}%`
                                : '—'}
                            </Text>
                          </View>
                        ))}
                      </Card>
                      <Text style={ui.body}>
                        Playoff chance ·{' '}
                        {probabilities?.available
                          ? 'Estimated from 10,000 outcomes using current projections and remaining matchups'
                          : (probabilities?.reason ?? 'Estimates are loading')}
                      </Text>
                      <PlayoffBracket leagueId={id} matchups={data.matchups} teams={teams} />
                    </View>
                  )
                ) : null}
                {tab === 'chat' ? <LeagueChat leagueId={id} initialRecipient={recipient} /> : null}
                {tab === 'league' ? (
                  <View style={{ gap: 24 }}>
                    <SectionTitle title="Season timeline" />
                    {january ? (
                      <JanuaryLeague leagueId={id} mode={january} view="timeline" />
                    ) : (
                      <Card>
                        {data.matchups.length ? (
                          [...data.matchups]
                            .sort((a, b) => a.period - b.period)
                            .map((m) => (
                              <View
                                key={m.id}
                                style={{
                                  flexDirection: 'row',
                                  flexWrap: 'wrap',
                                  gap: 8,
                                  paddingVertical: 10,
                                }}
                              >
                                <Text style={ui.label}>Week {m.period}</Text>
                                <Text style={[ui.body, { flex: 1 }]}>
                                  {teamNames.get(m.homeTeamId)} vs {teamNames.get(m.awayTeamId)}
                                </Text>
                                <Text style={ui.label}>
                                  {formatFantasyPoints(m.homePoints)} –{' '}
                                  {formatFantasyPoints(m.awayPoints)}
                                </Text>
                              </View>
                            ))
                        ) : (
                          <Text style={ui.body}>
                            {january
                              ? 'Weekly results appear in Scores and Standings'
                              : 'Your schedule appears after the draft completes'}
                          </Text>
                        )}
                      </Card>
                    )}
                    <LeagueActivity leagueId={id} />
                    <LeagueSettings data={data} />
                  </View>
                ) : null}
              </WorkspacePanel>
            </LeagueDataContext.Provider>
          </Suspense>
        </>
      )}
    </AppShell>
  );
}
