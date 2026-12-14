import type { Thread } from '@open-proactive-agent/protocol';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from 'react-native';
import { RunChip } from '../../components/RunChip';
import { Button, Card, Empty, ErrorText, Field, T } from '../../components/ui';
import { useServerEvents } from '../../lib/events';
import { useApi } from '../../lib/session';
import { ago, usePalette } from '../../lib/theme';

/** Delegate a new task, or pick up an earlier conversation. */
export default function Agent() {
  const api = useApi();
  const p = usePalette();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setThreads(await api.threads());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useServerEvents((e) => {
    if (e.type === 'run' || e.type === 'tick') load();
  });

  const start = async () => {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      const { thread } = await api.createThread(t);
      setText('');
      router.push(`/thread/${thread.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <FlatList
        contentContainerStyle={{ padding: 16, gap: 10 }}
        data={threads}
        keyExtractor={(t) => t.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <Card style={{ gap: 10, marginBottom: 8 }}>
            <T weight="600">What should your agent do?</T>
            <Field
              placeholder="e.g. Find this week's papers on protein folding and summarize the top 3"
              multiline
              value={text}
              onChangeText={setText}
              style={{ minHeight: 80, textAlignVertical: 'top' }}
            />
            <ErrorText error={error} />
            <Button title="Start" busy={busy} disabled={!text.trim()} onPress={start} />
          </Card>
        }
        ListEmptyComponent={<Empty title="No conversations yet" body="Give your agent a task above. It keeps working after you close the app." />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/thread/${item.id}`)}>
            {({ pressed }) => (
              <Card style={{ opacity: pressed ? 0.8 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <T weight="600" numberOfLines={1} style={{ flex: 1 }}>{item.title}</T>
                  <T muted size={13}>{ago(item.updatedAt)}</T>
                </View>
                <RunChip status={item.status} />
              </Card>
            )}
          </Pressable>
        )}
      />
    </KeyboardAvoidingView>
  );
}
