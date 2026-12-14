import type { Approval } from '@open-proactive-agent/protocol';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useApi } from '../lib/session';
import { Button, Card, Chip, T } from './ui';

/** The agent wants to do something with side effects. Approve or deny it. */
export function ApprovalCard({ approval, onDecided }: { approval: Approval; onDecided?: (a: Approval) => void }) {
  const api = useApi();
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);

  const decide = async (approve: boolean) => {
    setBusy(approve ? 'approve' : 'deny');
    try {
      onDecided?.(await api.decide(approval.id, approve));
    } catch (e) {
      Alert.alert("Couldn't send your decision", String((e as Error).message));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <Chip label={`Approve · ${approval.toolName}`} tone="warning" />
      <T weight="600">{approval.summary}</T>
      {approval.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <View style={{ flex: 1 }}>
            <Button title="Deny" kind="secondary" busy={busy === 'deny'} disabled={busy !== null} onPress={() => decide(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Approve" busy={busy === 'approve'} disabled={busy !== null} onPress={() => decide(true)} />
          </View>
        </View>
      ) : (
        <T muted size={14}>{approval.status === 'approved' ? 'Approved' : 'Denied'}</T>
      )}
    </Card>
  );
}
