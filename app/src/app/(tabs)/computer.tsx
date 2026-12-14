import type { ComputerFile, ComputerLogEntry, ComputerStatus } from '@open-proactive-agent/protocol';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Card, Chip, Empty, ErrorText, SectionTitle, T } from '../../components/ui';
import { useServerEvents } from '../../lib/events';
import { useApi } from '../../lib/session';
import { ago, usePalette } from '../../lib/theme';

/** Look inside the agent's isolated cloud computer: its browser, files, and commands. */
export default function Computer() {
  const api = useApi();
  const p = usePalette();
  const [status, setStatus] = useState<ComputerStatus | null>(null);
  const [path, setPath] = useState('');
  const [files, setFiles] = useState<ComputerFile[]>([]);
  const [log, setLog] = useState<ComputerLogEntry[]>([]);
  const [shotKey, setShotKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (dir = path) => {
      try {
        const s = await api.computer();
        setStatus(s);
        if (s.enabled && s.state === 'running') {
          const [f, l] = await Promise.all([api.files(dir), api.computerLog()]);
          setFiles(f);
          setLog(l);
        }
        setShotKey((k) => k + 1);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [api, path],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useServerEvents((e) => {
    if (e.type === 'computer') {
      setStatus(e.status);
      setShotKey((k) => k + 1);
    }
  });

  const openDir = (dir: string) => {
    setPath(dir);
    load(dir);
  };

  if (status && !status.enabled) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg }}>
        <Empty title="No cloud computer" body="This deployment hasn't turned on the agent's cloud computer. Your admin can enable it (docs/06-cloud-computer.md)." />
      </View>
    );
  }

  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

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
      <Card style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T weight="600">Status</T>
        <Chip
          label={status?.state ?? '…'}
          tone={status?.state === 'running' ? 'success' : status?.state === 'error' ? 'danger' : status?.state === 'starting' ? 'warning' : 'muted'}
        />
      </Card>

      {status?.lastScreenshotPath ? (
        <>
          <SectionTitle>Browser</SectionTitle>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <Image
              key={shotKey}
              source={{ uri: api.rawUrl(status.lastScreenshotPath), headers: api.authHeaders }}
              style={{ width: '100%', aspectRatio: 16 / 10, backgroundColor: p.border }}
              contentFit="contain"
              cachePolicy="none"
            />
            {status.lastUrl ? (
              <T muted size={13} numberOfLines={1} style={{ padding: 10 }}>
                {status.lastUrl}
              </T>
            ) : null}
          </Card>
        </>
      ) : null}

      <SectionTitle>Files {path ? `· /${path}` : ''}</SectionTitle>
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {path ? (
          <Row label="↩︎ .." onPress={() => openDir(parent)} />
        ) : null}
        {files.length === 0 ? <T muted style={{ paddingVertical: 10 }}>Empty</T> : null}
        {files.map((f) => (
          <Row
            key={f.path}
            label={`${f.isDir ? '▸ ' : ''}${f.name}`}
            detail={f.isDir ? '' : `${formatSize(f.size)} · ${ago(f.modifiedAt)}`}
            onPress={f.isDir ? () => openDir(f.path) : undefined}
          />
        ))}
      </Card>

      <SectionTitle>Commands</SectionTitle>
      {log.length === 0 ? <T muted>No commands yet.</T> : null}
      {log.slice(0, 20).map((entry, i) => (
        <Card key={`${entry.at}-${i}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={13} style={{ fontFamily: mono, flex: 1 }} numberOfLines={2}>$ {entry.command}</T>
            <T muted size={12}>{entry.exitCode === 0 ? ago(entry.at) : `exit ${entry.exitCode}`}</T>
          </View>
          {entry.output ? (
            <T muted size={12} style={{ fontFamily: mono }} numberOfLines={8}>
              {entry.output}
            </T>
          ) : null}
        </Card>
      ))}
    </ScrollView>
  );
}

function Row({ label, detail, onPress }: { label: string; detail?: string; onPress?: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: p.border, flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <T size={15} numberOfLines={1} style={{ flex: 1, color: onPress ? p.accent : p.text }}>{label}</T>
      {detail ? <T muted size={13}>{detail}</T> : null}
    </Pressable>
  );
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
