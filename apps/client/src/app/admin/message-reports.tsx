import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { AppShell, ActionButton, Card, EmptyState, ErrorState, useUiStyles } from '@/components/ui';
import { AdminAccess } from '@/components/admin-access';
import { useRequireAdmin } from '@/hooks/use-route-access';
import { supabase } from '@/lib/supabase';
import { betaCommand } from '@/lib/web-api';
import { newCommandKey } from '@/lib/command-key';
interface Report {
  id: string;
  reason: string;
  created_at: string;
  body: string;
  league_name: string;
}
export default function MessageReports() {
  const access = useRequireAdmin();
  const ui = useUiStyles();
  const [reports, setReports] = useState<Report[]>([]);
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (access.allowed && supabase)
        void supabase.rpc('get_direct_message_reports').then((result) => {
          if (!active) return;
          setError(result.error?.message ?? null);
          setReports(result.error ? [] : (result.data as Report[]));
        });
      return () => {
        active = false;
        setReports([]);
      };
    }, [access.allowed]),
  );
  const resolve = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const result = await betaCommand('resolve_direct_message_report', {
        p_report_id: selected,
        p_reason: reason.trim(),
        p_idempotency_key: newCommandKey(),
      });
      if (result.error) setError(result.error);
      else {
        setReports((current) => current.filter((row) => row.id !== selected));
        setSelected(null);
        setReason('');
      }
    } catch {
      setError('Unable to confirm the report resolution. Reload before retrying.');
    } finally {
      setSaving(false);
    }
  };
  if (!access.allowed) return <AdminAccess loading={access.loading} error={access.error} />;
  return (
    <AppShell title="Message reports" eyebrow="Moderation">
      <Text style={ui.body}>
        Only reported messages appear here. Record the outcome after reviewing each report.
      </Text>
      {error ? <ErrorState message={error} /> : null}
      {!reports.length ? (
        <EmptyState title="No open reports" body="New participant reports will appear here" />
      ) : null}
      {reports.map((report) => (
        <Card key={report.id} style={{ gap: 12 }}>
          <Text style={ui.title}>{report.league_name}</Text>
          <Text style={ui.label}>Report: {report.reason}</Text>
          <Text style={ui.body}>{report.body}</Text>
          {selected === report.id ? (
            <View style={{ gap: 12 }}>
              <TextInput
                accessibilityLabel="Resolution reason"
                value={reason}
                onChangeText={setReason}
                multiline
                maxLength={500}
                style={ui.input}
              />
              <ActionButton
                label="Resolve report"
                disabled={reason.trim().length < 3}
                loading={saving}
                onPress={() => void resolve()}
              />
            </View>
          ) : (
            <ActionButton
              label="Review report"
              variant="secondary"
              onPress={() => {
                setSelected(report.id);
                setReason('');
              }}
            />
          )}
        </Card>
      ))}
    </AppShell>
  );
}
