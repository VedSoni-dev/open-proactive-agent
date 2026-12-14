import type { Approval, Routine, Run } from '@open-proactive-agent/protocol';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native';
import { ApprovalCard } from '../../components/ApprovalCard';
import { RunChip } from '../../components/RunChip';
import { Button, Card, ErrorText, SectionTitle, T } from '../../components/ui';
import { useServerEvents } from '../../lib/events';
import { useApi } from '../../lib/session';
import { ago, usePalette } from '../../lib/theme';

/** Background work: what's running now, what's waiting on you, and what runs on a schedule. */
export default function Work() {
  const api = useApi();
  const p = usePalette();
  const [runs, setRuns] = useState<Run[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, a, ro] = await Promise.all([api.runs(true), api.approvals('pending'), api.routines()]);
      setRuns(r);
      setApprovals(a);
      setRoutines(ro);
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
    if (e.type === 'run' || e.type === 'approval' || e.type === 'tick') load();
  });

  const act = async (run: Run, action: 'pause' | 'resume' | 'cancel') => {
    try {
      const updated = await api.runAction(run.id, action);
      setRuns((cur) => cur.map((r) => (r.id === updated.id ? updated : r)));
    } catch (e) {
      Alert.alert("Couldn't update the run", (e as Error).message);
    }
  };

  const toggle = async (r: Routine, enabled: boolean) => {
    setRoutines((cur) => cur.map((x) => (x.id === r.id ? { ...x, enabled } : x)));
    try {
      const updated = await api.updateRoutine(r.id, { enabled });
      setRoutines((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
    } catch (e) {
      setRoutines((cur) => cur.map((x) => (x.id === r.id ? r : x)));
      Alert.alert("Couldn't update the routine", (e as Error).message);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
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
    >
      <ErrorText error={error} />

      {approvals.length ? <SectionTitle>Waiting on you</SectionTitle> : null}
      {approvals.map((a) => (
        <ApprovalCard key={a.id} approval={a} onDecided={() => setApprovals((cur) => cur.filter((x) => x.id !== a.id))} />
      ))}

      <SectionTitle>Running now</SectionTitle>
      {runs.length === 0 ? <T muted>Nothing running. Your agent is idle.</T> : null}
      {runs.map((run) => (
        <Pressable key={run.id} onPress={() => router.push(`/thread/${run.threadId}`)}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <RunChip status={run.status} />
              <T muted size={13}>
                {run.trigger === 'routine' ? 'Routine · ' : ''}started {ago(run.startedAt)} · {run.steps} steps
              </T>
            </View>
            {run.activity ? <T size={15} numberOfLines={2}>{run.activity}</T> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {run.status === 'paused' ? (
                <Button small title="Resume" onPress={() => act(run, 'resume')} />
              ) : (
                <Button small kind="secondary" title="Pause" onPress={() => act(run, 'pause')} />
              )}
              <Button small kind="plain" title="Cancel" onPress={() => act(run, 'cancel')} />
            </View>
          </Card>
        </Pressable>
      ))}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <SectionTitle>Routines</SectionTitle>
        <Button small kind="plain" title="New routine" onPress={() => router.push('/routine/new')} />
      </View>
      {routines.length === 0 ? (
        <T muted>Routines let your agent work on a schedule, e.g. "Every weekday at 8am, summarize new papers in my field."</T>
      ) : null}
      {routines.map((r) => (
        <Pressable key={r.id} onPress={() => router.push(`/routine/${r.id}`)}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{r.name}</T>
              <Switch value={r.enabled} onValueChange={(v) => toggle(r, v)} trackColor={{ true: p.accent }} />
            </View>
            <T muted size={14} numberOfLines={2}>{r.instruction}</T>
            <T muted size={13}>
              {r.schedule} ({r.timezone}){r.nextRunAt && r.enabled ? ` · next ${new Date(r.nextRunAt).toLocaleString()}` : ''}
            </T>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}
