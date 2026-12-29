import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AdminSelect } from './admin-ui';
import { Card, ErrorState, LoadingState, SectionTitle, useUiStyles } from './ui';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';

interface Activity {
  id: string;
  team: string;
  kind: string;
  created_at: string;
  incoming: string | null;
  outgoing: string | null;
}
export function LeagueActivity({ leagueId }: { leagueId: string }) {
  const ui = useUiStyles();
  const { readScope } = useSession();
  const [days, setDays] = useState('7');
  const [kind, setKind] = useState('all');
  const [state, setState] = useState<{
    key: string;
    scope: object;
    rows: Activity[];
    error: string | null;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = `${leagueId}:${days}:${kind}`;
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await supabase?.rpc('get_league_activity', {
          p_league_id: leagueId,
          p_days: Number(days),
          p_kind: kind,
        });
        if (active)
          setState({
            key,
            scope: readScope,
            rows: (result?.data as Activity[]) ?? [],
            error: result?.error?.message ?? null,
          });
      } catch {
        if (active) setState({ key, scope: readScope, rows: [], error: 'Activity could not load' });
      }
    })();
    return () => {
      active = false;
    };
  }, [leagueId, days, kind, key, readScope, retry]);
  const current = state?.key === key && state.scope === readScope ? state : null;
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle title="League transactions" />
      <AdminSelect
        label="Activity timeline"
        value={days}
        options={[
          { value: '7', label: 'Past week' },
          { value: '30', label: 'Past month' },
          { value: '90', label: 'Past 3 months' },
          { value: '365', label: 'Full year' },
        ]}
        onChange={setDays}
      />
      <AdminSelect
        label="Transaction type"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'All transactions' },
          { value: 'add_drop', label: 'Add/drop' },
          { value: 'trade', label: 'Trade' },
        ]}
      />
      {!current ? (
        <LoadingState label="Loading activity" rows={2} />
      ) : current.error ? (
        <ErrorState message={current.error} onRetry={() => setRetry((n) => n + 1)} />
      ) : (
        <Card>
          {current.rows.length ? (
            current.rows.map((row) => (
              <View key={`${row.kind}:${row.id}`} style={{ paddingVertical: 10, gap: 4 }}>
                <Text style={ui.label}>
                  {row.team} · {row.kind.replaceAll('_', ' ')}
                </Text>
                <Text style={ui.body}>
                  {row.incoming ? `Added ${row.incoming}` : ''}
                  {row.outgoing ? ` · Dropped ${row.outgoing}` : ''}
                </Text>
                <Text style={ui.body}>
                  {new Date(row.created_at).toLocaleString('en-CA', {
                    timeZone: 'America/Toronto',
                  })}
                </Text>
              </View>
            ))
          ) : (
            <Text style={ui.body}>No transactions in this period</Text>
          )}
        </Card>
      )}
    </View>
  );
}
