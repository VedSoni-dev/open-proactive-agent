import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Pressable, Text, type ColorValue } from 'react-native';
import { usePalette } from '../../lib/theme';

// Plain glyphs keep the app free of an icon dependency. Swap in SF Symbols / Material icons if you like.
const glyph = (g: string) =>
  function Icon({ color }: { color: ColorValue }) {
    return <Text style={{ color, fontSize: 20 }}>{g}</Text>;
  };

export default function TabsLayout() {
  const p = usePalette();
  const settings = () => (
    <Pressable accessibilityLabel="Settings" hitSlop={12} onPress={() => router.push('/settings')} style={{ paddingHorizontal: 16 }}>
      <Text style={{ color: p.accent, fontSize: 16, fontWeight: '600' }}>Settings</Text>
    </Pressable>
  );
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: p.accent,
        tabBarInactiveTintColor: p.muted,
        headerRight: settings,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Feed', tabBarIcon: glyph('◉') }} />
      <Tabs.Screen name="agent" options={{ title: 'Agent', tabBarIcon: glyph('✦') }} />
      <Tabs.Screen name="work" options={{ title: 'Work', tabBarIcon: glyph('◧') }} />
      <Tabs.Screen name="computer" options={{ title: 'Computer', tabBarIcon: glyph('▣') }} />
    </Tabs>
  );
}
