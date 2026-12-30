import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import type { JanuaryMode } from '@brock-fantasy/domain';
import { ActionButton, Card, ErrorState, LoadingState, useUiStyles } from './ui';
import { supabase } from '@/lib/supabase';
import { betaCommand } from '@/lib/web-api';
import { newCommandKey } from '@/lib/command-key';
import { useSession } from '@/providers/session-provider';
import { useThemeColors } from '@/providers/theme-provider';

interface CompetitionEntry {
  mode: JanuaryMode;
  leagueId: string | null;
  teamId: string | null;
  registrationOpen: boolean;
}
export function JanuaryEntry({ mode }: { mode: JanuaryMode }) {
  const ui = useUiStyles();
  const colors = useThemeColors();
  const router = useRouter();
  const { readScope } = useSession();
  const latest = useRef({ readScope, mode });
  latest.current = { readScope, mode };
  const [entry, setEntry] = useState<{ scope: object; value: CompetitionEntry | null } | null>(
    null,
  );
  const [teamName, setTeamName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const reload = useCallback(async () => {
    try {
      const result = await supabase?.rpc('get_january_context');
      if (latest.current.readScope !== readScope || latest.current.mode !== mode) return;
      if (result?.error) throw result.error;
      const rows =
        (result?.data as { competitions?: CompetitionEntry[] } | null)?.competitions ?? [];
      setEntry({ scope: readScope, value: rows.find((row) => row.mode === mode) ?? null });
      setError(null);
    } catch {
      if (latest.current.readScope === readScope && latest.current.mode === mode)
        setError('January competitions could not load');
    }
  }, [mode, readScope]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const current = entry?.scope === readScope ? entry.value : null;
  const join = async () => {
    if (pending.current) return;
    const name = teamName.trim();
    if (name.length < 3 || name.length > 60) {
      setError('Enter a team name between 3 and 60 characters');
      return;
    }
    const signature = `${mode}:${name}`;
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newCommandKey() };
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await betaCommand<{ league_id: string }>('join_january_competition', {
        p_mode: mode,
        p_team_name: name,
        p_idempotency_key: attempt.current.key,
      });
      if (result.error) setError(result.error);
      else if (result.data?.league_id) router.push(`/league/${result.data.league_id}`);
      else setError('Entry could not be confirmed. Retry to check the same request.');
    } catch {
      setError('Entry could not be confirmed. Retry to check the same request.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 16 }}>
      <Text style={ui.title}>{mode === 'brock_budget' ? 'Brock Budget' : 'Brock Select'}</Text>
      <Text style={ui.body}>
        January 8–February 20, 2027 · Six scoring weeks · One competition for everyone
      </Text>
      <Text style={ui.body}>
        {mode === 'brock_budget'
          ? 'Build a roster of up to eight athletes using 2,000 Badger Coins.'
          : 'Choose six core athletes and four FLEX athletes. An eligible captain earns 15% extra.'}
      </Text>
      <Text style={ui.body}>
        Registration closes January 8 at 12:00 a.m. Toronto time. Fantasy weeks 1–6 match varsity
        weeks 5–10: January 8–14, January 15–22, January 23–28, January 29–February 5, February
        6–12, and February 13–20.
      </Text>
      {!current && !error ? (
        <LoadingState label="Loading competition entry" rows={1} />
      ) : current?.teamId && current.leagueId ? (
        <ActionButton label="Open your competition" href={`/league/${current.leagueId}`} />
      ) : current?.registrationOpen ? (
        <>
          <Text style={ui.label}>Your fantasy team name</Text>
          <TextInput
            accessibilityLabel="January fantasy team name"
            value={teamName}
            onChangeText={setTeamName}
            maxLength={60}
            editable={!busy}
            style={ui.input}
            placeholder="Power Playmakers"
            placeholderTextColor={colors.muted}
          />
          <ActionButton
            label={`Enter ${mode === 'brock_budget' ? 'Brock Budget' : 'Brock Select'}`}
            loading={busy}
            disabled={busy}
            onPress={() => void join()}
          />
        </>
      ) : current ? (
        <Text style={ui.body}>
          Registration is closed. Existing entrants can still open their competition from Your
          leagues.
        </Text>
      ) : null}
      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
    </Card>
  );
}
