/**
 * Push notifications. The phone does no work: the agent runs here and taps the phone when it needs you.
 *
 * Provider "expo" relays through Expo's push service (exp.host), which forwards to APNs/FCM.
 * That means the notification text passes through Expo. With PUSH_PRIVACY=minimal (the default),
 * the text is generic ("Your agent needs your approval") and the details stay on your server.
 * To skip the relay entirely, implement `send` with APNs/FCM directly (docs/07-mobile-app.md).
 */
import { config } from './config.ts';
import { deleteDevice, userDevices } from './db.ts';

export interface PushMessage {
  title: string;
  body: string;
  /** Generic text used when PUSH_PRIVACY=minimal. */
  minimal: string;
  data?: Record<string, string>;
}

export async function notifyUser(userId: string, msg: PushMessage) {
  if (config.push.provider === 'none') return;
  const devices = userDevices(userId).filter((d) => d.provider === 'expo');
  if (!devices.length) return;
  const full = config.push.privacy === 'full';
  const payload = devices.map((d) => ({
    to: d.push_token,
    title: full ? msg.title : config.org.name,
    body: full ? msg.body.slice(0, 180) : msg.minimal,
    data: msg.data ?? {},
    sound: 'default',
  }));
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(config.push.expoAccessToken ? { authorization: `Bearer ${config.push.expoAccessToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
    json.data?.forEach((ticket, i) => {
      if (ticket.details?.error === 'DeviceNotRegistered') deleteDevice(devices[i].push_token);
    });
  } catch (err) {
    console.warn('[push] send failed:', (err as Error).message);
  }
}
