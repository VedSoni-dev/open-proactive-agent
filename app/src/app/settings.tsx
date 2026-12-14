import type { MemoryItem } from '@open-proactive-agent/protocol';
import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, Switch, View } from 'react-native';
import { Button, Card, SectionTitle, T } from '../components/ui';
import { appConfig } from '../lib/config';
import { useApi, useSession } from '../lib/session';
import { getItem, keys, setItem } from '../lib/storage';
import { usePalette } from '../lib/theme';

export default function Settings() {
  const api = useApi();
  const { session, deployment, signOut, setDeployment } = useSession();
  const p = usePalette();
  const [memory, setMemory] = useState<MemoryItem[]>([]);
  const [lock, setLock] = useState(false);
  const [lockAvailable, setLockAvailable] = useState(false);

  useEffect(() => {
    api.memory().then(setMemory).catch(() => {});
    getItem<boolean>(keys.biometric).then((v) => setLock(!!v));
    if (Platform.OS !== 'web') {
      Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]).then(([h, e]) => setLockAvailable(h && e));
    }
  }, [api]);

  const toggleLock = async (on: boolean) => {
    if (on) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on app lock' });
      if (!r.success) return;
    }
    setLock(on);
    await setItem(keys.biometric, on);
  };

  const forget = (m: MemoryItem) => {
    Alert.alert('Forget this?', m.text, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget',
        style: 'destructive',
        onPress: async () => {
          await api.forget(m.id).catch(() => {});
          setMemory((cur) => cur.filter((x) => x.id !== m.id));
        },
      },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}>
      <SectionTitle>Account</SectionTitle>
      <Card>
        <T weight="600">{session?.user.name}</T>
        <T muted>{session?.user.email}</T>
      </Card>

      <SectionTitle>Organization</SectionTitle>
      <Card>
        <T weight="600">{deployment?.discovery.name}</T>
        <T muted size={14}>{deployment?.discovery.apiBase}</T>
      </Card>

      {lockAvailable ? (
        <>
          <SectionTitle>Privacy</SectionTitle>
          <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T>Require Face ID / fingerprint</T>
              <T muted size={13}>Locks the app when you leave it.</T>
            </View>
            <Switch value={lock} onValueChange={toggleLock} trackColor={{ true: p.accent }} />
          </Card>
        </>
      ) : null}

      <SectionTitle>What your agent remembers</SectionTitle>
      {memory.length === 0 ? <T muted>Nothing saved yet. Your agent saves things you tell it to remember.</T> : null}
      {memory.map((m) => (
        <Card key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={15} style={{ flex: 1 }}>{m.text}</T>
          <Button small kind="plain" title="Forget" onPress={() => forget(m)} />
        </Card>
      ))}

      <SectionTitle>Session</SectionTitle>
      <Button title="Sign out" kind="secondary" onPress={signOut} />
      {!appConfig.lockToUrl ? (
        <Button
          title="Switch organization"
          kind="plain"
          onPress={async () => {
            await signOut();
            await setDeployment(null);
          }}
        />
      ) : null}
    </ScrollView>
  );
}
