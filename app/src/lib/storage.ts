import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small key/value store. Native: Keychain / Android Keystore via expo-secure-store.
 * Web (PWA): localStorage, which is NOT encrypted; the session token there is as safe as the browser profile.
 */
export async function getItem<T>(key: string): Promise<T | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) ?? null : await SecureStore.getItemAsync(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function setItem(key: string, value: unknown): Promise<void> {
  const raw = JSON.stringify(value);
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, raw);
  else await SecureStore.setItemAsync(key, raw);
}

export async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') globalThis.localStorage?.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}

export const keys = {
  deployment: 'outpost.deployment',
  session: 'outpost.session',
  biometric: 'outpost.biometricLock',
};
