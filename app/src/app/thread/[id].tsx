import type { Approval, Message, Run } from '@open-proactive-agent/protocol';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApprovalCard } from '../../components/ApprovalCard';
import { RunChip } from '../../components/RunChip';
import { Button, ErrorText, Field, T } from '../../components/ui';
import { useServerEvents } from '../../lib/events';
import { useApi } from '../../lib/session';
import { usePalette } from '../../lib/theme';

/** One conversation with your agent, with its current run and any approvals it is waiting on. */
export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Message[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [title, setTitle] = useState('Agent');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    try {
      const [msgs, runs, pending, threads] = await Promise.all([api.messages(id), api.runs(false), api.approvals('pending'), api.threads()]);
      setMessages(msgs);
      setRun(runs.filter((r) => r.threadId === id).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null);
      setApprovals(pending.filter((a) => a.threadId === id));
      const t = threads.find((x) => x.id === id);
      if (t) setTitle(t.title);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, id]);

  useEffect(() => {
    load();
  }, [load]);

  useServerEvents((e) => {
    if (e.type === 'message' && e.message.threadId === id) {
      setMessages((cur) => (cur.some((m) => m.id === e.message.id) ? cur : [...cur, e.message]));
    } else if (e.type === 'run' && e.run.threadId === id) {
      setRun(e.run);
    } else if (e.type === 'approval' && e.approval.threadId === id) {
      setApprovals((cur) => [...cur.filter((a) => a.id !== e.approval.id), e.approval].filter((a) => a.status === 'pending'));
    } else if (e.type === 'tick') {
      load();
    }
  });

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setSending(true);
    try {
      const { run: r } = await api.send(id, t);
      setText('');
      setRun(r);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const working = run && (run.status === 'running' || run.status === 'queued');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title }} />
      <FlatList
        ref={list}
        data={messages.filter((m) => m.role !== 'tool' || m.text)}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => <Bubble message={item} />}
        ListFooterComponent={
          <View style={{ gap: 10, marginTop: 6 }}>
            {approvals.map((a) => (
              <ApprovalCard key={a.id} approval={a} onDecided={() => setApprovals((cur) => cur.filter((x) => x.id !== a.id))} />
            ))}
            {run && run.status !== 'done' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <RunChip status={run.status} />
                {run.activity && working ? <T muted size={13} numberOfLines={1} style={{ flex: 1 }}>{run.activity}</T> : null}
                {run.error ? <T size={13} style={{ color: p.danger, flex: 1 }} numberOfLines={3}>{run.error}</T> : null}
              </View>
            ) : null}
            <ErrorText error={error} />
          </View>
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 12 + insets.bottom, borderTopWidth: 0.5, borderTopColor: p.border, backgroundColor: p.card, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field placeholder="Message your agent" multiline value={text} onChangeText={setText} style={{ maxHeight: 120 }} />
        </View>
        <Button title="Send" busy={sending} disabled={!text.trim()} onPress={send} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message }: { message: Message }) {
  const p = usePalette();
  const [open, setOpen] = useState(false);
  if (message.role === 'tool') {
    return (
      <Pressable onPress={() => setOpen((o) => !o)} style={{ paddingHorizontal: 6 }}>
        <T muted size={13} numberOfLines={open ? undefined : 1}>
          ↳ {message.toolName}: {message.text}
        </T>
      </Pressable>
    );
  }
  const mine = message.role === 'user';
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
      {message.text ? (
        <View
          style={{
            maxWidth: '88%',
            backgroundColor: mine ? p.accent : p.card,
            borderColor: p.border,
            borderWidth: mine ? 0 : 0.5,
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <T style={{ color: mine ? p.onAccent : p.text, lineHeight: 22 }}>{message.text}</T>
        </View>
      ) : null}
      {message.toolCalls?.map((c) => (
        <T key={c.id} muted size={13} style={{ paddingHorizontal: 6 }} numberOfLines={1}>
          ⚙︎ {c.name} {summarizeArgs(c.arguments)}
        </T>
      ))}
    </View>
  );
}

function summarizeArgs(args: Record<string, unknown>): string {
  const first = Object.values(args).find((v) => typeof v === 'string') as string | undefined;
  return first ? `· ${first.slice(0, 60)}` : '';
}
