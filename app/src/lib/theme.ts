import { useColorScheme } from 'react-native';
import { useSession } from './session';

export interface Palette {
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  onAccent: string;
  danger: string;
  success: string;
  warning: string;
}

const DEFAULT_ACCENT = '#3B5BDB';

export function usePalette(): Palette {
  const dark = useColorScheme() === 'dark';
  const accent = useSession().deployment?.discovery.accentColor || DEFAULT_ACCENT;
  return dark
    ? {
        bg: '#0B0C0E',
        card: '#17181C',
        text: '#F2F3F5',
        muted: '#9A9CA5',
        border: '#2A2C33',
        accent,
        onAccent: '#FFFFFF',
        danger: '#FF6B6B',
        success: '#51CF66',
        warning: '#FCC419',
      }
    : {
        bg: '#F5F6F8',
        card: '#FFFFFF',
        text: '#14151A',
        muted: '#6B6E78',
        border: '#E3E5EA',
        accent,
        onAccent: '#FFFFFF',
        danger: '#E03131',
        success: '#2B8A3E',
        warning: '#E67700',
      };
}

/** "3m", "2h", "Mon" — compact relative time for lists. */
export function ago(iso: string): string {
  const d = new Date(iso).getTime();
  const s = Math.max(0, (Date.now() - d) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
