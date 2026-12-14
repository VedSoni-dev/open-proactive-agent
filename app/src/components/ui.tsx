import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { usePalette } from '../lib/theme';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[styles.card, { backgroundColor: p.card, borderColor: p.border }, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.accent : kind === 'danger' ? p.danger : kind === 'secondary' ? p.border : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? p.onAccent : kind === 'plain' ? p.accent : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Chip({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'accent' | 'success' | 'warning' | 'danger' }) {
  const p = usePalette();
  const c = tone === 'muted' ? p.muted : p[tone];
  return (
    <View style={[styles.chip, { borderColor: c }]}>
      <Text style={[styles.chipText, { color: c }]}>{label}</Text>
    </View>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const p = usePalette();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={[styles.label, { color: p.muted }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={p.muted}
        {...rest}
        style={[styles.input, { color: p.text, backgroundColor: p.card, borderColor: p.border }, style]}
      />
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const p = usePalette();
  return <Text style={[styles.section, { color: p.muted }]}>{children}</Text>;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  const p = usePalette();
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: p.text }]}>{title}</Text>
      {body ? <Text style={[styles.emptyBody, { color: p.muted }]}>{body}</Text> : null}
    </View>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  const p = usePalette();
  if (!error) return null;
  return <Text style={{ color: p.danger, fontSize: 14 }}>{error}</Text>;
}

export function T({ children, muted, size = 16, weight, style, numberOfLines }: {
  children: ReactNode;
  muted?: boolean;
  size?: number;
  weight?: '400' | '500' | '600' | '700';
  style?: StyleProp<any>;
  numberOfLines?: number;
}) {
  const p = usePalette();
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: muted ? p.muted : p.text, fontSize: size, fontWeight: weight }, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  button: { borderRadius: 12, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  buttonSmall: { paddingVertical: 7, paddingHorizontal: 12, minHeight: 34, borderRadius: 9 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  chipText: { fontSize: 12, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '500' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  section: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 18, marginBottom: 8 },
  empty: { alignItems: 'center', padding: 40, gap: 6 },
  emptyTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  emptyBody: { fontSize: 15, textAlign: 'center', lineHeight: 21 },
});
