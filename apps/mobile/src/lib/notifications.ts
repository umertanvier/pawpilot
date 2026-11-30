import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { appPathFor } from './deep-links';

export { appPathFor };
import { Platform } from 'react-native';
import { healthApi } from './health';

/**
 * Phone notifications (D-055). The server sends through Expo's push service; the app only needs
 * permission and an Expo push token. Getting a token needs an EAS project id (set up once by the
 * owner — see docs/SERVICES_AND_COSTS.md). Without it the app keeps working; reminders still show
 * inside the app.
 */

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

const DOSE_CATEGORY = 'dose';
let lastToken: string | null = null;

export type PushStatus =
  | { state: 'registered'; token: string }
  | { state: 'denied' }
  | { state: 'unavailable'; reason: string };

async function setUpChannels() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('medication', {
      name: 'Medication reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    { identifier: 'given', buttonTitle: 'Given', options: { opensAppToForeground: false } },
    {
      identifier: 'snooze',
      buttonTitle: 'Remind me in 15 min',
      options: { opensAppToForeground: false },
    },
  ]);
}

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/** Ask for permission (only when `ask` is true) and register this phone with PawPilot. */
export async function registerForPush(ask: boolean): Promise<PushStatus> {
  if (Platform.OS === 'web')
    return {
      state: 'unavailable',
      reason: 'Phone notifications work in the iPhone and Android apps.',
    };
  if (!Device.isDevice)
    return {
      state: 'unavailable',
      reason: 'Phone notifications need a real phone, not a simulator.',
    };
  await setUpChannels().catch(() => {});
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && ask && perm.canAskAgain)
    perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return { state: 'denied' };
  const pid = projectId();
  if (!pid)
    return {
      state: 'unavailable',
      reason: 'This build of the app isn’t set up for phone notifications yet.',
    };
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: pid });
    await healthApi.registerPush({
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      deviceName: Device.deviceName ?? null,
      appVersion: Constants.expoConfig?.version ?? null,
    });
    lastToken = token;
    return { state: 'registered', token };
  } catch {
    return {
      state: 'unavailable',
      reason: 'Couldn’t reach the notification service. Try again later.',
    };
  }
}

/** On sign-out: this phone stops getting this person's notifications. */
export async function unregisterPush() {
  if (lastToken) await healthApi.removeDevice({ token: lastToken }).catch(() => {});
  lastToken = null;
}

/** Handles taps and the "Given" / "Remind me" buttons on phone notifications. */
export function listenForResponses(): () => void {
  // Phone notifications don't exist in the browser preview of the app.
  if (Platform.OS === 'web') return () => {};
  const handle = async (r: Notifications.NotificationResponse) => {
    const d = r.notification.request.content.data as {
      url?: string;
      notificationId?: string;
      reminderId?: string;
      scheduledFor?: string;
    };
    if (
      (r.actionIdentifier === 'given' || r.actionIdentifier === 'snooze') &&
      d.reminderId &&
      d.scheduledFor
    ) {
      await healthApi
        .act({
          reminderId: d.reminderId,
          scheduledFor: d.scheduledFor,
          action: r.actionIdentifier === 'given' ? 'complete' : 'snooze',
          snoozeMinutes: 15,
        })
        .catch(() => {});
      return;
    }
    if (d.notificationId)
      void healthApi.mark({ ids: [d.notificationId], action: 'read' }).catch(() => {});
    const to = appPathFor(d.url);
    if (to) router.push(to as Href);
  };
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    void handle(last);
    Notifications.clearLastNotificationResponse();
  }
  return () => sub.remove();
}
