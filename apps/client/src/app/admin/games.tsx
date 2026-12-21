import { newCommandKey } from '../../lib/command-key';
import { useThemedStyles, useThemeColors } from '@/providers/theme-provider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  ActionButton,
  AppShell,
  Card,
  EmptyState,
  Pill,
  SectionTitle,
  useUiStyles,
} from '@/components/ui';
import { useRequireAdmin } from '@/hooks/use-route-access';
import { betaCommand } from '@/lib/web-api';
import { webRequest } from '@/lib/web-request';
import { programNames } from '@/lib/player-program';

import { AdminAccess } from '@/components/admin-access';

interface AdminGame {
  id: string;
  starts_at: string;
  status: 'scheduled' | 'in_progress' | 'final' | 'postponed' | 'cancelled';
  home_score: number | null;
  away_score: number | null;
  state_version: number;
  stats_complete: boolean;
  manual_override: boolean;
  home: { name: string } | null;
  away: { name: string } | null;
  program?: string | null;
  source_url?: string | null;
  oua_url?: string | null;
}

interface GameDetail {
  game: AdminGame;
  stats: readonly { athlete_id: string; stats: Record<string, unknown> }[];
  athletes: readonly { id: string; display_name: string; position: string }[];
  sport: 'hockey' | 'basketball' | 'volleyball' | null;
}

interface EditableStatLine {
  athleteId: string;
  stats: Readonly<Record<string, number>>;
}

interface PublishedRevision {
  game_id: string;
  state_version: number;
  replay: { events_inserted: number; incomplete: boolean };
  players: readonly {
    athlete_id: string;
    fantasy_points: number | null;
    complete: boolean;
    missing_stats: readonly string[];
  }[];
}

interface ScorePreview {
  players: readonly {
    athlete_id: string;
    previous_points: number;
    projected_points: number | null;
    point_difference: number | null;
    missing_stats: readonly string[];
  }[];
}

const STAT_KEYS: Readonly<Record<'hockey' | 'basketball' | 'volleyball', readonly string[]>> = {
  hockey: ['goals', 'assists', 'power_play_goals', 'short_handed_goals', 'penalty_minutes'],
  basketball: [
    'points',
    'offensive_rebounds',
    'defensive_rebounds',
    'assists',
    'steals',
    'blocks',
    'turnovers',
    'fouls',
    'foul_out',
  ],
  volleyball: [
    'kills',
    'assists',
    'aces',
    'digs',
    'solo_blocks',
    'assisted_blocks',
    'attack_errors',
    'service_errors',
    'reception_errors',
    'blocking_errors',
    'ball_handling_errors',
  ],
};

const GOALIE_STAT_KEYS = [
  'wins',
  'losses',
  'goals_allowed',
  'saves',
  'full_game_solo',
  'shutouts',
] as const;

function displayStat(key: string): string {
  if (key === 'wins') return 'individual win (0 or 1)';
  if (key === 'losses') return 'individual loss (0 or 1)';
  if (key === 'full_game_solo') return 'only goalie used, allowing empty-net time (0 or 1)';
  if (key === 'shutouts') return 'shutout — no goals allowed (0 or 1)';
  if (key === 'foul_out') return 'foul out at 5 fouls · legacy scorekeeper declaration (0 or 1)';
  return key.replace(/_/gu, ' ');
}

function statisticKeys(
  sport: NonNullable<GameDetail['sport']>,
  position: string,
): readonly string[] {
  return sport === 'hockey' && position.toUpperCase() === 'G' ? GOALIE_STAT_KEYS : STAT_KEYS[sport];
}

export default function AdminGamesScreen() {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  const colors = useThemeColors();
  const access = useRequireAdmin();
  const [games, setGames] = useState<readonly AdminGame[]>([]);
  const [selected, setSelected] = useState<GameDetail | null>(null);
  const [showLegacyErrors, setShowLegacyErrors] = useState(false);
  const [ouaUrl, setOuaUrl] = useState('');
  const [query, setQuery] = useState('');
  const [gameDate, setGameDate] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [status, setStatus] = useState<AdminGame['status']>('final');
  const [homeScore, setHomeScore] = useState('0');
  const [awayScore, setAwayScore] = useState('0');
  const [statLines, setStatLines] = useState<readonly EditableStatLine[]>([]);
  const [includedAthleteIds, setIncludedAthleteIds] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('');
  const [preview, setPreview] = useState<ScorePreview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [published, setPublished] = useState<PublishedRevision | null>(null);
  const confirmationDialog = useRef<HTMLDialogElement>(null);
  const publicationKey = useRef<string | null>(null);
  const publishing = useRef(false);
  const feedback = useRef<View>(null);

  useEffect(() => {
    if (Platform.OS === 'web' && (message || published)) {
      // - Bring publication feedback into view at the end of long team stat forms
      const element = feedback.current as unknown as HTMLElement | null;
      element?.scrollIntoView({ block: 'nearest' });
    }
  }, [message, published]);

  useEffect(() => {
    if (confirming) confirmationDialog.current?.showModal();
    else confirmationDialog.current?.close();
  }, [confirming]);

  const resetPublication = () => {
    publicationKey.current = null;
    setPublished(null);
    setMessage(null);
    setConfirming(false);
  };
  const [loadingGames, setLoadingGames] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const selectionRequest = useRef(0);

  const loadGames = async () => {
    setLoadingGames(true);
    const result =
      Platform.OS === 'web'
        ? await webRequest<{ games: AdminGame[] }>('/api/admin/games')
        : { data: null, error: 'Scorekeeping is available through the web app.' };
    if (result.error) setMessage(result.error);
    else setGames(result.data?.games ?? []);
    setLoadingGames(false);
  };

  useEffect(() => {
    if (access.allowed) void loadGames();
  }, [access.allowed]);

  const filteredGames = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return games.filter(
      (game) =>
        (!gameDate ||
          new Date(game.starts_at).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }) ===
            gameDate) &&
        (!programFilter || game.program === programFilter) &&
        [game.home?.name, game.away?.name, game.program, game.status]
          .join(' ')
          .toLowerCase()
          .includes(needle),
    );
  }, [gameDate, games, programFilter, query]);

  const selectGame = async (game: AdminGame) => {
    resetPublication();
    const requestId = ++selectionRequest.current;
    setLoadingDetail(true);
    setSelected(null);
    setMessage(null);
    setPreview(null);
    setReason('');
    setSource('');
    const result = await webRequest<GameDetail>(
      `/api/admin/games?gameId=${encodeURIComponent(game.id)}`,
    );
    if (selectionRequest.current !== requestId) return;
    setLoadingDetail(false);
    if (result.error || !result.data) {
      setMessage(result.error ?? 'Unable to load game details.');
      return;
    }
    const currentByAthlete = new Map(
      result.data.stats.map((line) => [line.athlete_id, line.stats]),
    );
    setSelected(result.data);
    setOuaUrl(result.data.game.oua_url ?? '');
    setSource(result.data.game.source_url ?? '');
    setStatus(result.data.game.status);
    setHomeScore(String(result.data.game.home_score ?? 0));
    setAwayScore(String(result.data.game.away_score ?? 0));
    setIncludedAthleteIds(new Set(currentByAthlete.keys()));
    setStatLines(
      result.data.athletes.map((athlete) => ({
        athleteId: athlete.id,
        stats: Object.fromEntries(
          Object.entries(currentByAthlete.get(athlete.id) ?? {}).flatMap(([key, value]) =>
            typeof value === 'number' && Number.isFinite(value) ? [[key, value]] : [],
          ),
        ),
      })),
    );
  };

  const buildStats = (): Record<string, unknown>[] => {
    return statLines
      .filter((line) => includedAthleteIds.has(line.athleteId))
      .map((line) => ({ athlete_id: line.athleteId, stats: line.stats }));
  };

  const updateStat = (athleteId: string, key: string, rawValue: string) => {
    resetPublication();
    setPreview(null);
    setStatLines((current) =>
      current.map((line) => {
        if (line.athleteId !== athleteId) return line;
        const next = { ...line.stats } as Record<string, number>;
        if (rawValue.trim() === '') delete next[key];
        else {
          const number = Number(rawValue);
          if (!Number.isFinite(number)) return line;
          next[key] = number;
        }
        return { ...line, stats: next };
      }),
    );
  };

  const toggleAthlete = (athleteId: string) => {
    resetPublication();
    setPreview(null);
    setIncludedAthleteIds((current) => {
      const next = new Set(current);
      if (next.has(athleteId)) next.delete(athleteId);
      else next.add(athleteId);
      return next;
    });
  };

  const previewRevision = async () => {
    if (!selected) return;
    const stats = buildStats();
    if (!stats.length) {
      setMessage('Include at least one player stat line.');
      return;
    }
    setWorking(true);
    setMessage(null);
    setPreview(null);
    const result = await betaCommand<ScorePreview>('preview_game_revision', {
      p_game_id: selected.game.id,
      p_expected_version: selected.game.state_version,
      p_stats: stats,
    });
    setWorking(false);
    if (result.error) setMessage(result.error);
    else if (!result.data?.players?.length)
      setMessage('No scoring preview was returned. Try again.');
    else {
      setPreview(result.data);
      publicationKey.current = newCommandKey();
    }
  };

  const publishRevision = async (confirmed = false) => {
    if (!selected || publishing.current) return;
    if (!preview) {
      setMessage('Preview the current stat lines before publishing.');
      return;
    }
    const stats = buildStats();
    const home = Number(homeScore);
    const away = Number(awayScore);
    if (
      !stats.length ||
      !homeScore.trim() ||
      !Number.isInteger(home) ||
      home < 0 ||
      !awayScore.trim() ||
      !Number.isInteger(away) ||
      away < 0 ||
      reason.trim().length < 8 ||
      source.trim().length < 3 ||
      source.trim().length > 2048
    ) {
      setMessage(
        'Include at least one player, provide non-negative whole-number scores, a reason of at least 8 characters, and a source reference of 3-2048 characters.',
      );
      return;
    }
    if (!confirmed) {
      setMessage(null);
      setConfirming(true);
      return;
    }
    setWorking(true);
    setMessage(null);
    publishing.current = true;
    // - Retain the same receipt key when a response is lost after the server commits
    publicationKey.current ??= newCommandKey();
    try {
      const result = await betaCommand<PublishedRevision>('publish_game_revision', {
        p_game_id: selected.game.id,
        p_expected_version: selected.game.state_version,
        p_status: status,
        p_home_score: home,
        p_away_score: away,
        p_stats: stats,
        p_reason: reason.trim(),
        p_source_identity: source.trim(),
        p_idempotency_key: publicationKey.current,
      });
      if (result.error) {
        setMessage(result.error);
        return;
      }
      if (!result.data || !Array.isArray(result.data.players)) {
        setMessage(
          'Publication could not be confirmed. Retry to retrieve the saved result safely.',
        );
        return;
      }
      setPublished(result.data);
      setPreview(null);
      setSelected({
        ...selected,
        game: {
          ...selected.game,
          status,
          home_score: home,
          away_score: away,
          state_version: result.data.state_version,
          manual_override: true,
          stats_complete: !result.data.replay.incomplete,
        },
        stats: stats.map((line) => ({
          athlete_id: line.athlete_id as string,
          stats: line.stats as Record<string, unknown>,
        })),
      });
      await loadGames();
    } catch {
      setMessage('Publication could not be confirmed. Retry to retrieve the saved result safely.');
    } finally {
      publishing.current = false;
      setWorking(false);
      setConfirming(false);
    }
  };

  const statsByAthlete = useMemo(
    () => new Map(statLines.map((line) => [line.athleteId, line.stats])),
    [statLines],
  );

  const athleteNames = useMemo(
    () => new Map(selected?.athletes.map((athlete) => [athlete.id, athlete.display_name]) ?? []),
    [selected],
  );
  const previouslyCreditedIds = useMemo(
    () => new Set(selected?.stats.map((line) => line.athlete_id) ?? []),
    [selected],
  );

  if (!access.allowed) return <AdminAccess loading={access.loading} error={access.error} />;
  return (
    <AppShell
      eyebrow="Administrator scorekeeping"
      title="Update game scores and stats"
      action={<Pill label="AAL2 VERIFIED" tone="warning" />}
    >
      <Text style={uiStyles.body}>
        Choose a game, add the players credited in it, and enter their individual statistics.
        Preview fantasy points before saving.
      </Text>
      {!selected && message ? (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      ) : null}
      {Platform.OS === 'web' ? (
        <dialog
          ref={confirmationDialog}
          aria-label="Confirm score publication"
          onCancel={() => setConfirming(false)}
          onClose={() => setConfirming(false)}
          style={{
            background: colors.panel,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: 16,
            padding: 24,
            width: 'min(520px, calc(100vw - 48px))',
            maxHeight: '80vh',
            overflow: 'auto',
          }}
        >
          <View style={{ gap: 16 }}>
            <SectionTitle title="Publish these scores?" />
            <Text style={uiStyles.body}>
              {selected?.game.home?.name ?? 'Home'} {homeScore} - {awayScore}{' '}
              {selected?.game.away?.name ?? 'Away'}
              {'\n'}Status: {status.replace('_', ' ')} - {includedAthleteIds.size} player stat lines
            </Text>
            <Text style={uiStyles.body}>
              Player Current Points and eligible fantasy-team scores will be recalculated
              immediately.
              {preview?.players.some((player) => player.missing_stats.length)
                ? '\nIncomplete player lines will be saved with points pending until the missing statistics are supplied.'
                : ''}
            </Text>
            <View style={styles.actions}>
              <ActionButton
                label="Cancel publication"
                variant="secondary"
                disabled={working}
                onPress={() => setConfirming(false)}
              />
              <ActionButton
                label="Confirm publication"
                loading={working}
                onPress={() => void publishRevision(true)}
              />
            </View>
          </View>
        </dialog>
      ) : null}
      <View style={styles.layout}>
        <Card style={styles.searchPane}>
          {Platform.OS === 'web' ? (
            <label
              style={{
                color: colors.text,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontFamily: 'Inter',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Game date (Toronto)
              <input
                aria-label="Filter game date"
                type="date"
                style={{
                  width: '100%',
                  maxWidth: 320,
                  minWidth: 0,
                  minHeight: 44,
                  padding: '10px 12px',
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10,
                  background: colors.canvasSoft,
                  color: colors.text,
                  font: 'inherit',
                }}
                value={gameDate}
                onChange={(e) => setGameDate(e.currentTarget.value)}
              />
            </label>
          ) : (
            <Field label="Game date YYYY-MM-DD" value={gameDate} onChange={setGameDate} />
          )}
          <Choice
            label="Sport / program"
            value={programFilter}
            onChange={setProgramFilter}
            disabled={working}
            options={[
              { value: '', label: 'All programs' },
              ...[...new Set(games.flatMap((g) => (g.program ? [g.program] : [])))]
                .sort()
                .map((p) => ({ value: p, label: programNames[p] ?? p })),
            ]}
          />
          <TextInput
            accessibilityLabel="Search games"
            onChangeText={setQuery}
            placeholder="Search team or game status"
            placeholderTextColor={colors.muted}
            style={uiStyles.input}
            value={query}
          />
          <ActionButton
            label="Refresh games"
            onPress={() => void loadGames()}
            loading={loadingGames}
            disabled={working}
            variant="secondary"
          />
          <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={styles.gameList}>
            {filteredGames.map((game) => (
              <Pressable
                key={game.id}
                accessibilityRole="button"
                disabled={working}
                onPress={() => void selectGame(game)}
                style={[styles.gameRow, selected?.game.id === game.id && styles.gameRowActive]}
              >
                <Text style={styles.gameName}>
                  {game.home?.name ?? 'Unknown'} vs {game.away?.name ?? 'Unknown'}
                </Text>
                <Text style={styles.gameMeta}>
                  {new Date(game.starts_at).toLocaleString('en-CA', {
                    timeZone: 'America/Toronto',
                  })}{' '}
                  Toronto, {game.status}, v{game.state_version}
                </Text>
              </Pressable>
            ))}
            {!loadingGames && !filteredGames.length ? (
              <EmptyState
                title="No games found"
                body="Import or reconcile schedules before scorekeeping."
              />
            ) : null}
          </ScrollView>
        </Card>
        <Card style={styles.editor}>
          {!selected ? (
            <EmptyState
              title={loadingDetail ? 'Loading game' : 'Select a game'}
              body={
                loadingDetail
                  ? 'Loading the latest game revision and player lines…'
                  : 'The editor shows the game’s normalized player lines and revision controls.'
              }
            />
          ) : (
            <>
              <SectionTitle
                title={`${selected.game.home?.name ?? 'Home'} vs ${selected.game.away?.name ?? 'Away'}`}
                detail={`Revision ${selected.game.state_version}`}
              />
              <Field
                label="Verified OUA game URL"
                value={ouaUrl}
                onChange={setOuaUrl}
                disabled={working}
              />
              <ActionButton
                label="Save official game link"
                variant="secondary"
                disabled={working || !ouaUrl.trim()}
                onPress={() =>
                  void (async () => {
                    setWorking(true);
                    try {
                      const result = await betaCommand('set_game_oua_url', {
                        p_game_id: selected.game.id,
                        p_url: ouaUrl.trim(),
                        p_expected_version: selected.game.state_version,
                        p_reason: 'Verified corresponding program, opponent and game date',
                        p_idempotency_key: newCommandKey(),
                      });
                      setMessage(result.error ?? 'Official OUA game link saved');
                      if (!result.error) await selectGame(selected.game);
                    } catch {
                      setMessage(
                        'Unable to confirm the official game link. Reload before retrying.',
                      );
                    } finally {
                      setWorking(false);
                    }
                  })()
                }
              />
              {selected.sport === 'volleyball' ? (
                <>
                  <Text style={uiStyles.body}>
                    January scoring combines attack, service, reception, blocking and ball-handling
                    errors.
                  </Text>
                  <ActionButton
                    label={
                      showLegacyErrors
                        ? 'Hide legacy correction fields'
                        : 'Legacy scoring corrections'
                    }
                    variant="ghost"
                    onPress={() => setShowLegacyErrors((value) => !value)}
                  />
                </>
              ) : null}
              <View style={styles.scores}>
                <Choice
                  label="Status"
                  value={status}
                  disabled={working}
                  options={['scheduled', 'in_progress', 'final', 'postponed', 'cancelled'].map(
                    (v) => ({
                      value: v,
                      label: v === 'in_progress' ? 'In progress' : v[0]!.toUpperCase() + v.slice(1),
                    }),
                  )}
                  onChange={(value) => {
                    if (
                      ['scheduled', 'in_progress', 'final', 'postponed', 'cancelled'].includes(
                        value,
                      )
                    ) {
                      resetPublication();
                      setStatus(value as AdminGame['status']);
                    }
                  }}
                />
                <Field
                  label="Home score"
                  value={homeScore}
                  onChange={(value) => {
                    resetPublication();
                    setHomeScore(value);
                  }}
                  numeric
                  disabled={working}
                />
                <Field
                  label="Away score"
                  value={awayScore}
                  onChange={(value) => {
                    resetPublication();
                    setAwayScore(value);
                  }}
                  numeric
                  disabled={working}
                />
              </View>
              <Text style={uiStyles.body}>
                Set Status to Final when the game has ended. Saving scores alone does not release
                players from their game lock.
              </Text>
              {selected.sport ? (
                <>
                  <Text style={uiStyles.label}>
                    {selected.sport.toUpperCase()} player stat lines
                  </Text>
                  <Text style={styles.hint}>
                    Include only athletes credited in this game. Leave a field blank only when the
                    official source does not provide it; enter 0 for a recorded zero. Existing
                    credited lines are retained; correct their values in place.
                  </Text>
                  <View style={styles.statLines}>
                    {selected.athletes.map((athlete) => {
                      const included = includedAthleteIds.has(athlete.id);
                      const previouslyCredited = previouslyCreditedIds.has(athlete.id);
                      const values = statsByAthlete.get(athlete.id) ?? {};
                      return (
                        <View key={athlete.id} style={styles.statLine}>
                          <View style={styles.statHeader}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.assetName}>{athlete.display_name}</Text>
                              <Text style={styles.assetMeta}>{athlete.position}</Text>
                            </View>
                            <Pressable
                              accessibilityRole="switch"
                              aria-checked={included}
                              accessibilityLabel={`Include ${athlete.display_name}`}
                              accessibilityState={{ checked: included }}
                              disabled={working || previouslyCredited}
                              onPress={() => toggleAthlete(athlete.id)}
                              style={[styles.include, included && styles.includeActive]}
                            >
                              <Text
                                style={[styles.includeText, included && styles.includeTextActive]}
                              >
                                {included ? 'INCLUDED' : 'ADD PLAYER'}
                              </Text>
                            </Pressable>
                          </View>
                          {included ? (
                            <View style={styles.statInputs}>
                              {showLegacyErrors && selected.sport === 'volleyball' ? (
                                <Field
                                  label="Legacy setting errors"
                                  value={
                                    values.setting_errors === undefined
                                      ? ''
                                      : String(values.setting_errors)
                                  }
                                  onChange={(value) =>
                                    updateStat(athlete.id, 'setting_errors', value)
                                  }
                                  numeric
                                  disabled={working}
                                />
                              ) : null}
                              {statisticKeys(selected.sport ?? 'hockey', athlete.position).map(
                                (key) =>
                                  [
                                    'wins',
                                    'losses',
                                    'full_game_solo',
                                    'shutouts',
                                    'foul_out',
                                  ].includes(key) ? (
                                    <Choice
                                      key={key}
                                      label={displayStat(key).replace(' (0 or 1)', '')}
                                      value={values[key] === undefined ? '' : String(values[key])}
                                      onChange={(value) => updateStat(athlete.id, key, value)}
                                      disabled={working}
                                      options={[
                                        { value: '', label: 'Not recorded' },
                                        { value: '0', label: 'No' },
                                        { value: '1', label: 'Yes' },
                                      ]}
                                    />
                                  ) : (
                                    <Field
                                      key={key}
                                      label={displayStat(key)}
                                      value={values[key] === undefined ? '' : String(values[key])}
                                      onChange={(value) => updateStat(athlete.id, key, value)}
                                      numeric
                                      disabled={working}
                                    />
                                  ),
                              )}
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </>
              ) : (
                <EmptyState
                  title="Competition sport is unavailable"
                  body="Resolve the competition-to-sport mapping before entering player statistics."
                />
              )}
              <Field
                label="Reason for revision (at least 8 characters)"
                value={reason}
                onChange={(value) => {
                  resetPublication();
                  setReason(value);
                }}
                disabled={working}
              />
              <Field
                label="Official source or manual reference (3-2048 characters)"
                value={source}
                onChange={(value) => {
                  resetPublication();
                  setSource(value);
                }}
                disabled={working}
              />
              <View style={styles.actions}>
                <ActionButton
                  label="Preview scoring differences"
                  onPress={() => void previewRevision()}
                  loading={working}
                  variant="secondary"
                  disabled={loadingDetail || !selected.sport}
                />
                <ActionButton
                  label="Publish scores"
                  onPress={() => void publishRevision(false)}
                  loading={working}
                  disabled={!selected.sport}
                />
              </View>
              <View ref={feedback}>
                {message ? (
                  <Text
                    accessibilityRole="alert"
                    accessibilityLiveRegion="assertive"
                    style={styles.message}
                  >
                    {message}
                  </Text>
                ) : null}
                {published ? (
                  <View style={styles.preview}>
                    <Text
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={uiStyles.body}
                    >
                      Scores published. Revision {published.state_version} saved.{' '}
                      {published.players.filter((player) => player.complete).length} player lines
                      scored; {published.players.filter((player) => !player.complete).length}{' '}
                      pending. Eligible fantasy-team scores recalculated.
                    </Text>
                    {published.players.map((player) => (
                      <Text key={player.athlete_id} style={styles.previewLine}>
                        {athleteNames.get(player.athlete_id) ?? player.athlete_id}:{' '}
                        {player.complete
                          ? `${player.fantasy_points} FP for this game`
                          : `Pending - missing ${player.missing_stats.join(', ')}`}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
              {preview ? (
                <View style={styles.preview}>
                  {preview.players.map((player) => (
                    <Text key={player.athlete_id} style={styles.previewLine}>
                      {athleteNames.get(player.athlete_id) ?? player.athlete_id},{' '}
                      {player.missing_stats.length
                        ? `incomplete: ${player.missing_stats.join(', ')}`
                        : `${player.previous_points} → ${player.projected_points} (${player.point_difference! >= 0 ? '+' : ''}${player.point_difference})`}
                    </Text>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </Card>
      </View>
      <View style={{ paddingTop: 24, paddingBottom: 12 }}>
        <ActionButton label="Back to operations" href="/admin" variant="secondary" />
      </View>
    </AppShell>
  );
}

function Choice({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  const colors = useThemeColors();
  return (
    <View style={styles.field}>
      <Text style={uiStyles.label}>{label}</Text>
      {Platform.OS === 'web' ? (
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          disabled={disabled}
          style={{
            minHeight: 44,
            padding: 12,
            borderRadius: 8,
            color: colors.text,
            background: colors.panel,
            border: '1px solid ' + colors.border,
          }}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {options.map((o) => (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: value === o.value }}
              onPress={() => onChange(o.value)}
              disabled={disabled}
            >
              <Text style={uiStyles.body}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  numeric = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  numeric?: boolean;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const uiStyles = useUiStyles();
  const colors = useThemeColors();
  return (
    <View style={styles.field}>
      <Text style={uiStyles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        onChangeText={onChange}
        keyboardType={numeric ? 'numeric' : 'default'}
        placeholderTextColor={colors.muted}
        style={uiStyles.input}
        value={value}
        editable={!disabled}
      />
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    message: { fontFamily: 'Inter', color: colors.text, fontSize: 13, marginTop: 12 },
    layout: { gap: 16, marginTop: 16 },
    searchPane: { gap: 16, padding: 24 },
    editor: { gap: 16, padding: 24 },
    gameList: { gap: 6 },
    gameRow: { borderColor: colors.border, borderWidth: 1, borderRadius: 10, padding: 11 },
    gameRowActive: { borderColor: colors.red },
    gameName: { fontFamily: 'Inter', color: colors.text, fontWeight: '800', fontSize: 13 },
    gameMeta: { fontFamily: 'Inter', color: colors.muted, fontSize: 10, marginTop: 4 },
    assetName: { fontFamily: 'Inter', color: colors.text, fontSize: 12, fontWeight: '800' },
    assetMeta: { fontFamily: 'Inter', color: colors.muted, fontSize: 10, marginTop: 3 },
    scores: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    field: { flexGrow: 1, minWidth: 150, gap: 6 },
    hint: { fontFamily: 'Inter', color: colors.muted, fontSize: 11, lineHeight: 16 },
    statLines: { gap: 8 },
    statLine: {
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 10,
      gap: 10,
    },
    statHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    statInputs: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
    include: {
      minHeight: 44,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
      minWidth: 100,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    includeActive: { borderColor: colors.red, backgroundColor: colors.canvasSoft },
    includeText: { fontFamily: 'Inter', color: colors.muted, fontSize: 11, fontWeight: '700' },
    includeTextActive: { color: colors.text },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: 12,
      paddingTop: 18,
    },
    preview: { borderColor: colors.border, borderWidth: 1, borderRadius: 10, padding: 10, gap: 5 },
    previewLine: { fontFamily: 'Inter', color: colors.text, fontSize: 11 },
  });
