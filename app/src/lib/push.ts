import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { Api } from './api';
import { appConfig } from './config';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

/**
 * Asks for notification permission and registers this device's Expo push token with the server.
 * Push goes through Expo's push service to APNs/FCM; see docs/ for sending direct to APNs/FCM instead.
 */
export async function registerForPush(api: Api): Promise<void> {
  if (Platform.OS === 'web') return; // Web push is not wired up yet; the PWA uses live events while open.
  if (!Device.isDevice) {
    console.log('[push] Skipping: push needs a physical device.');
    return;
  }
  if (!appConfig.easProjectId) {
    console.log('[push] Skipping: set EAS_PROJECT_ID (see app.config.ts) to enable push notifications.');
    return;
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Agent updates',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: appConfig.easProjectId });
  await api.registerDevice({ pushToken: data, platform: Platform.OS === 'ios' ? 'ios' : 'android', provider: 'expo' });
}

function route(data: Record<string, unknown> | undefined) {
  if (!data) return;
  if (typeof data.threadId === 'string') router.push(`/thread/${data.threadId}`);
  else if (typeof data.approvalId === 'string') router.push('/work');
}

/** Opens the right screen when the user taps a notification (including the one that launched the app). */
export function useNotificationRouting(enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const last = Notifications.getLastNotificationResponse();
    if (last) route(last.notification.request.content.data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => route(r.notification.request.content.data));
    return () => sub.remove();
  }, [enabled]);
}
