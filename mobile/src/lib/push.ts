/**
 * Notifications on the phone.
 *  - With Firebase in the build and on the server: real pushes, at once.
 *  - Without: Android runs a check now and then (about every 15 minutes at best) and shows
 *    what is new. Nothing is shown twice: the server's time of the last check is remembered.
 */
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { api, type Rec } from './api';
import { refreshAll } from './query';

const TASK = 'crm-check-notifications';
const SEEN = 'crm.push.seen';
const hasFirebase = !!Constants.expoConfig?.extra?.pushConfigured;

// Same keys as PUSH_CATEGORIES in the CRM (lib/mobile/categories.js).
const CHANNELS: [string, string, Notifications.AndroidImportance][] = [
  ['work', 'Tasks & projects', Notifications.AndroidImportance.HIGH],
  ['chat', 'Discussions', Notifications.AndroidImportance.HIGH],
  ['sales', 'Leads & quotations', Notifications.AndroidImportance.HIGH],
  ['money', 'Payments & expenses', Notifications.AndroidImportance.HIGH],
  ['people', 'Leave & HR', Notifications.AndroidImportance.DEFAULT],
  ['assets', 'Equipment', Notifications.AndroidImportance.DEFAULT],
  ['mail', 'New mail', Notifications.AndroidImportance.DEFAULT],
  ['calendar', 'Calendar & brief', Notifications.AndroidImportance.HIGH],
  ['announcements', 'Announcements', Notifications.AndroidImportance.HIGH],
  ['other', 'Everything else', Notifications.AndroidImportance.DEFAULT],
  ['quiet', 'Quiet hours', Notifications.AndroidImportance.LOW],
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

async function showNew() {
  const seen = await AsyncStorage.getItem(SEEN);
  const { data, now } = await api.get(`/api/mobile/push/new${seen ? `?after=${encodeURIComponent(seen)}` : ''}`) as { data: Rec[]; now: string };
  await AsyncStorage.setItem(SEEN, now);
  for (const n of data) {
    await Notifications.scheduleNotificationAsync({
      content: { title: n.title, body: n.message, data: { link: n.link, type: n.type, notificationId: n.id } },
      trigger: { channelId: n.channel },
    });
  }
}

TaskManager.defineTask(TASK, async () => {
  try { await showNew(); return BackgroundTask.BackgroundTaskResult.Success; } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
});

export const pushPermission = async () => (await Notifications.getPermissionsAsync()).granted;
export const askPushPermission = async () => (await Notifications.requestPermissionsAsync()).granted;

async function sendToken(value: string) {
  await api.put('/api/mobile/push/token', { token: value });
}

export async function startPush(me: { modules: { push: boolean } }) {
  try {
    for (const [id, name, importance] of CHANNELS) await Notifications.setNotificationChannelAsync(id, { name, importance, lightColor: '#2157E0' });
    if (!(await pushPermission())) return;
    if (hasFirebase && me.modules.push) {
      await BackgroundTask.unregisterTaskAsync(TASK).catch(() => {});
      await sendToken((await Notifications.getDevicePushTokenAsync()).data as string);
    } else {
      await showNew().catch(() => {});
      await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 });
    }
  } catch (err) { console.warn('[push]', err); }
}

export function forgetPush() {
  BackgroundTask.unregisterTaskAsync(TASK).catch(() => {});
  Notifications.dismissAllNotificationsAsync().catch(() => {});
  AsyncStorage.removeItem(SEEN).catch(() => {});
}

/** Listen while the app runs. `open` gets the CRM link of a tapped notification. */
export function listen(open: (link: string | null, id: string | null) => void) {
  const handle = (r: Notifications.NotificationResponse) => {
    const d = (r.notification.request.content.data ?? {}) as Rec;
    open(d.link || null, d.notificationId || null);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) { Notifications.clearLastNotificationResponse(); handle(last); }
  const subs = [
    Notifications.addNotificationResponseReceivedListener((r) => { Notifications.clearLastNotificationResponse(); handle(r); }),
    Notifications.addNotificationReceivedListener(() => refreshAll('/api/notifications', '/api/mobile/home', '/api/mobile/approvals')),
    ...(hasFirebase ? [Notifications.addPushTokenListener((t) => { sendToken(t.data as string).catch(() => {}); })] : []),
  ];
  return () => subs.forEach((s) => s.remove());
}
