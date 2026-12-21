import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import {
  ActionButton,
  AppShell,
  Card,
  ErrorState,
  LoadingState,
  useUiStyles,
} from '@/components/ui';
import { AdminSelect } from '@/components/admin-ui';
import { useSession } from '@/providers/session-provider';
import { supabase } from '@/lib/supabase';
import { betaCommand } from '@/lib/web-api';

const CATEGORIES = {
  trades: 'Trades',
  waivers: 'Waiver results',
  matchups: 'Matchup results',
  drafts: 'Draft updates',
  games: 'Games and reminders',
  athletes: 'Athlete status',
  messages: 'Direct messages',
  rosters: 'Weekly rosters and captains',
};
const FREQUENCIES = [
  { value: 'off', label: 'Off' },
  { value: 'immediate', label: 'As activity happens' },
  { value: 'daily', label: 'Daily digest' },
  { value: 'weekly', label: 'Weekly digest' },
];
export default function EmailPreferencesScreen() {
  const { token, scope } = useLocalSearchParams<{ token?: string; scope?: string }>();
  const { user, readScope } = useSession();
  const ui = useUiStyles();
  const [preferences, setPreferences] = useState<{
    scope: object;
    values: Record<string, string>;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    if (user && !token)
      void (async () => {
        try {
          const result = await supabase?.rpc('get_activity_email_preferences');
          if (!active) return;
          if (result?.error) throw result.error;
          setPreferences({
            scope: readScope,
            values: (result?.data as Record<string, string>) ?? {},
          });
        } catch {
          if (active) setMessage('Email preferences could not load. Please retry.');
        }
      })();
    return () => {
      active = false;
    };
  }, [user, readScope, token, retry]);
  const save = async () => {
    if (working) return;
    setWorking(true);
    setMessage(null);
    try {
      if (token) {
        const response = await fetch('/api/service-email/preferences', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'omit',
          body: JSON.stringify({ token, scope }),
          signal: AbortSignal.timeout(10000),
        });
        const result = (await response.json()) as { error?: string };
        setMessage(
          response.ok
            ? 'Your email preference has been saved. In-app notifications continue.'
            : (result.error ?? 'Could not save this preference'),
        );
      } else if (preferences?.scope === readScope) {
        const result = await betaCommand('set_activity_email_preferences', {
          p_preferences: preferences.values,
        });
        setMessage(result.error ?? 'Email preferences saved');
      }
    } catch {
      setMessage('The save could not be confirmed. Please retry.');
    } finally {
      setWorking(false);
    }
  };
  return (
    <AppShell title="Email preferences" eyebrow="Your notifications, your choice">
      <Card style={{ gap: 18 }}>
        <Text style={ui.body}>
          Choose when league updates reach your inbox. These settings are separate from marketing
          emails. In-app notifications remain available.
        </Text>
        {token ? (
          <>
            <Text style={ui.body}>
              Confirm to turn off {scope === 'all' ? 'league activity emails' : 'draft emails'}.
              Opening this link does not change your preference.
            </Text>
            <ActionButton
              label={scope === 'all' ? 'Turn off league activity emails' : 'Turn off draft emails'}
              loading={working}
              disabled={working}
              onPress={() => void save()}
            />
          </>
        ) : user ? (
          preferences?.scope === readScope ? (
            <>
              {Object.entries(CATEGORIES).map(([category, label]) => (
                <AdminSelect
                  key={category}
                  label={label}
                  value={preferences.values[category] ?? 'daily'}
                  options={FREQUENCIES}
                  disabled={working}
                  onChange={(value) =>
                    setPreferences((current) =>
                      current
                        ? { ...current, values: { ...current.values, [category]: value } }
                        : current,
                    )
                  }
                />
              ))}
              <Text style={ui.body}>
                Daily digests arrive after 9 a.m. Toronto time. Weekly digests arrive on Monday
                after 9 a.m.
              </Text>
              <ActionButton
                label="Save email preferences"
                loading={working}
                disabled={working}
                onPress={() => void save()}
              />
            </>
          ) : message ? (
            <ErrorState message={message} onRetry={() => setRetry((n) => n + 1)} />
          ) : (
            <LoadingState label="Loading email preferences" rows={3} />
          )
        ) : (
          <ActionButton label="Sign in to manage preferences" href="/auth" />
        )}
        {message ? (
          <View accessibilityLiveRegion="polite">
            <Text style={ui.body}>{message}</Text>
          </View>
        ) : null}
      </Card>
    </AppShell>
  );
}
