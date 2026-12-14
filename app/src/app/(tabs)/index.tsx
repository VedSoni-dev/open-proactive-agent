import type { Approval, FeedItem, FeedKind } from '@open-proactive-agent/protocol';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { ApprovalCard } from '../../components/ApprovalCard';
import { Card, Chip, Empty, ErrorText, T } from '../../components/ui';
import { useServerEvents } from '../../lib/events';
import { useApi } from '../../lib/session';
import { ago, usePalette } from '../../lib/theme';

const kindLabel: Record<FeedKind, string> = {
  update: 'Update',
  finding: 'Found',
  completed: 'Done',
  reminder: 'Reminder',
  approval: 'Needs you',
  error: 'Problem',
};
const kindTone = { update: 'muted', finding: 'accent', completed: 'success', reminder: 'warning', approval: 'warning', error: 'danger' } as const;

/** What your agent did, found, or needs, newest first. */
export default function Feed() {
  const api = useApi();
  const p = usePalette();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [approvals, setApprovals] = useState<Record<string, Approval>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [feed, pending] = await Promise.all([api.feed(), api.approvals('pending')]);
      setItems(feed);
      setApprovals(Object.fromEntries(pending.map((a) => [a.id, a])));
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
    if (e.type === 'feed') setItems((cur) => [e.item, ...cur.filter((i) => i.id !== e.item.id)]);
    else if (e.type === 'approval') setApprovals((cur) => ({ ...cur, [e.approval.id]: e.approval }));
    else if (e.type === 'tick') load();
  });

  const loadMore = async () => {
    const last = items[items.length - 1];
    if (!last) return;
    try {
      const older = await api.feed(last.createdAt);
      if (older.length) setItems((cur) => [...cur, ...older.filter((o) => !cur.some((c) => c.id === o.id))]);
    } catch {
      /* ignore; pull to refresh retries */
    }
  };

  const open = (item: FeedItem) => {
    if (!item.read) {
      api.markRead(item.id).catch(() => {});
      setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, read: true } : i)));
    }
    if (item.threadId) router.push(`/thread/${item.threadId}`);
  };

  return (
    <FlatList
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={items}
      keyExtractor={(i) => i.id}
      onEndReached={loadMore}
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
      ListHeaderComponent={<ErrorText error={error} />}
      ListEmptyComponent={
        <Empty title="Nothing yet" body="When your agent finishes work, finds something, or needs your OK, it shows up here." />
      }
      renderItem={({ item }) => {
        const approval = item.approvalId ? approvals[item.approvalId] : undefined;
        if (item.kind === 'approval' && approval) {
          return <ApprovalCard approval={approval} onDecided={(a) => setApprovals((cur) => ({ ...cur, [a.id]: a }))} />;
        }
        return (
          <Pressable onPress={() => open(item)}>
            {({ pressed }) => (
              <Card style={{ opacity: pressed ? 0.8 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Chip label={kindLabel[item.kind]} tone={kindTone[item.kind]} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {!item.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.accent }} /> : null}
                    <T muted size={13}>{ago(item.createdAt)}</T>
                  </View>
                </View>
                <T weight="600">{item.title}</T>
                {item.body ? <T muted size={15} numberOfLines={6}>{item.body}</T> : null}
              </Card>
            )}
          </Pressable>
        );
      }}
    />
  );
}
