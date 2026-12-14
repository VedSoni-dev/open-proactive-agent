import type { Routine } from '@open-proactive-agent/protocol';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button, ErrorText, Field, T } from '../../components/ui';
import { useApi } from '../../lib/session';
import { usePalette } from '../../lib/theme';

const presets: { label: string; cron: string }[] = [
  { label: 'Every weekday 8am', cron: '0 8 * * 1-5' },
  { label: 'Every day 7am', cron: '0 7 * * *' },
  { label: 'Every hour', cron: '0 * * * *' },
  { label: 'Mondays 9am', cron: '0 9 * * 1' },
];

/** Create or edit a routine: an instruction your agent runs on a schedule. `id` is "new" to create. */
export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const api = useApi();
  const p = usePalette();
  const [name, setName] = useState('');
  const [instruction, setInstruction] = useState('');
  const [schedule, setSchedule] = useState('0 8 * * 1-5');
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    api
      .routines()
      .then((all) => {
        const r = all.find((x: Routine) => x.id === id);
        if (!r) return;
        setName(r.name);
        setInstruction(r.instruction);
        setSchedule(r.schedule);
        setTimezone(r.timezone);
      })
      .catch((e) => setError((e as Error).message));
  }, [api, id, isNew]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { name: name.trim(), instruction: instruction.trim(), schedule: schedule.trim(), timezone: timezone.trim() };
      if (isNew) await api.createRoutine(body);
      else await api.updateRoutine(id, body);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    Alert.alert('Delete routine?', `"${name}" will stop running.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteRoutine(id);
            router.back();
          } catch (e) {
            setError((e as Error).message);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'New routine' : 'Edit routine' }} />
      <Field label="Name" placeholder="Morning research digest" value={name} onChangeText={setName} />
      <Field
        label="What should the agent do each time?"
        placeholder="Find new papers on retrieval-augmented generation from the last day and summarize the 3 most relevant."
        multiline
        value={instruction}
        onChangeText={setInstruction}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />
      <Field label="Schedule (cron: minute hour day month weekday)" autoCapitalize="none" value={schedule} onChangeText={setSchedule} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map((pr) => (
          <Button key={pr.cron} small kind={schedule === pr.cron ? 'primary' : 'secondary'} title={pr.label} onPress={() => setSchedule(pr.cron)} />
        ))}
      </View>
      <Field label="Time zone" autoCapitalize="none" value={timezone} onChangeText={setTimezone} />
      <T muted size={13}>Results land in your Feed, with a notification. Anything with side effects still asks for your approval.</T>
      <ErrorText error={error} />
      <Button title={isNew ? 'Create routine' : 'Save'} busy={busy} disabled={!name.trim() || !instruction.trim() || !schedule.trim()} onPress={save} />
      {!isNew ? (
        <Button
          title="Run now"
          kind="secondary"
          onPress={async () => {
            try {
              await api.runRoutineNow(id);
              router.back();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        />
      ) : null}
      {!isNew ? <Button title="Delete routine" kind="plain" onPress={remove} /> : null}
    </ScrollView>
  );
}
