import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { ActionButton, Card, ErrorState, SectionTitle, useUiStyles } from './ui';
import { AdminSelect } from './admin-ui';
import { useLeague } from '@/hooks/use-league';
import { useSession } from '@/providers/session-provider';
import { useActivePoll, useScreenActive } from '@/hooks/use-active-poll';
import { betaCommand } from '@/lib/web-api';
import { supabase } from '@/lib/supabase';
import { newCommandKey } from '@/lib/command-key';
import { useThemeColors } from '@/providers/theme-provider';
import { MessageActions } from './message-actions';

interface Conversation {
  members: { id: string; name: string; unread: number }[];
  messages: { id: string; sender_id: string; body: string; created_at: string }[];
}
export function LeagueChat({
  leagueId,
  initialRecipient,
}: {
  leagueId: string;
  initialRecipient?: string | undefined;
}) {
  const league = useLeague(leagueId, undefined, 'chat');
  const ui = useUiStyles();
  const colors = useThemeColors();
  const { user, readScope } = useSession();
  const active = useScreenActive();
  const [recipient, setRecipient] = useState(initialRecipient ?? '');
  const requestScope = useMemo(
    () => ({ leagueId, recipient, readScope }),
    [leagueId, recipient, readScope],
  );
  const identity = useRef(requestScope);
  identity.current = requestScope;
  const [conversation, setConversation] = useState<{
    scope: object;
    leagueId: string;
    recipient: string;
    data: Conversation;
  } | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const load = useCallback(async () => {
    // - Keep late moderation refreshes scoped to the conversation that requested them
    const requestIdentity = requestScope;
    if (!supabase || requestIdentity !== identity.current) return;
    const result = await supabase.rpc('get_direct_conversation', {
      p_league_id: leagueId,
      p_other_id: recipient || null,
    });
    if (requestIdentity !== identity.current) return;
    if (result.error) setError(result.error.message);
    else {
      const data = result.data as Conversation;
      setConversation({ scope: readScope, leagueId, recipient, data });
      const last = data.messages.at(-1);
      if (recipient && last)
        await betaCommand('mark_direct_read', {
          p_league_id: leagueId,
          p_other_id: recipient,
          p_through_at: last.created_at,
        });
    }
  }, [leagueId, recipient, readScope, requestScope]);
  useEffect(() => setRecipient(initialRecipient ?? ''), [initialRecipient, leagueId, readScope]);
  useEffect(() => {
    void load().catch(() => setError('Chat is reconnecting'));
    setBody('');
  }, [load]);
  useActivePoll(load, active, 5000);
  const current =
    conversation?.scope === readScope &&
    conversation.leagueId === leagueId &&
    conversation.recipient === recipient
      ? conversation.data
      : null;
  const messages = recipient
    ? (current?.messages ?? []).map((m) => ({
        id: m.id,
        authorId: m.sender_id,
        author:
          m.sender_id === user?.id
            ? 'You'
            : (current?.members.find((p) => p.id === m.sender_id)?.name ?? 'League member'),
        body: m.body,
        createdAt: m.created_at,
      }))
    : league.messages;
  const send = async () => {
    if (pending.current || !body.trim()) return;
    pending.current = true;
    setSending(true);
    setError(null);
    const signature = JSON.stringify([leagueId, recipient, body.trim()]);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: newCommandKey() };
    try {
      const result = await betaCommand(recipient ? 'post_direct_message' : 'post_chat_message', {
        p_league_id: leagueId,
        ...(recipient ? { p_recipient_id: recipient } : {}),
        p_body: body.trim(),
        p_idempotency_key: attempt.current.key,
      });
      if (result.error) setError(result.error);
      else {
        setBody('');
        attempt.current = null;
        await Promise.all([load(), league.reload()]);
      }
    } catch {
      setError('Message confirmation is unavailable. Retry to confirm the same message safely.');
    } finally {
      pending.current = false;
      setSending(false);
    }
  };
  const moderate = async (id: string, authorId: string | null, action: 'report' | 'mute') => {
    const result =
      action === 'mute'
        ? await betaCommand('mute_chat_user', { p_league_id: leagueId, p_muted_user_id: authorId })
        : await betaCommand(recipient ? 'report_direct_message' : 'report_chat_message', {
            p_message_id: id,
            p_reason: 'Reported by a conversation participant for moderator review',
          });
    setError(result.error ?? (action === 'mute' ? 'Manager muted' : 'Message reported'));
    await Promise.all([load(), league.reload()]);
  };
  return (
    <View style={{ gap: 16 }}>
      <SectionTitle title="Chat" detail="League conversation and private messages" />
      <AdminSelect
        label="Conversation"
        value={recipient}
        options={[
          { value: '', label: 'League chat' },
          ...(
            current?.members ??
            (conversation?.scope === readScope && conversation.leagueId === leagueId
              ? conversation.data.members
              : [])
          ).map((p) => ({
            value: p.id,
            label: `${p.name}${p.unread ? ` · ${p.unread} unread` : ''}`,
          })),
        ]}
        onChange={setRecipient}
      />
      <Card style={{ gap: 12 }}>
        {messages.length ? (
          messages.map((message) => (
            <View
              key={message.id}
              style={{
                gap: 7,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: 'rgba(128,128,128,.18)',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[ui.label, { flex: 1, minWidth: 0 }]}>{message.author}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {message.authorId !== user?.id ? (
                    <MessageActions
                      label={`Message actions for ${message.author}`}
                      onAction={(action) => void moderate(message.id, message.authorId, action)}
                    />
                  ) : null}
                  <Text style={ui.body}>
                    {new Date(message.createdAt).toLocaleTimeString('en-CA', {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              </View>
              <Text style={ui.body}>{message.body}</Text>
            </View>
          ))
        ) : (
          <Text style={ui.body}>Start the conversation</Text>
        )}
        <TextInput
          accessibilityLabel={recipient ? 'Direct message' : 'League message'}
          multiline
          numberOfLines={1}
          maxLength={500}
          value={body}
          onChangeText={setBody}
          placeholder="Write a message…"
          placeholderTextColor={colors.muted}
          textAlignVertical="center"
          style={[ui.input, { paddingVertical: 12, lineHeight: 24 }]}
        />
        <ActionButton
          label="Send message"
          loading={sending}
          disabled={sending || !body.trim()}
          onPress={() => void send()}
        />
      </Card>
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}
    </View>
  );
}
