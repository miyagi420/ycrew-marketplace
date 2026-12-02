/**
 * In-app notifications + push registration.
 *
 * Rows are created by database triggers (new applicant, status change, new
 * message, ID review); users can only read their own and set read_at. Push and
 * email delivery happen server-side in the `notify` Edge Function.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import {
  asLocale,
  isDigestKind,
  notificationText,
  type NotificationParams,
} from '../../supabase/functions/_shared/notification-text';
import { addSignOutHook, useAuth } from './auth';
import { supabase } from './supabase';

export type AppNotification = {
  id: string;
  kind: string;
  params: NotificationParams;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

export { notificationText };

export async function loadNotifications(): Promise<AppNotification[]> {
  const { data } = await supabase
    .from('notifications')
    .select('id, kind, params, link, created_at, read_at')
    .neq('kind', 'message')
    .order('created_at', { ascending: false })
    .limit(100);
  return ((data ?? []) as unknown as AppNotification[]).filter((n) => isDigestKind(n.kind));
}

export async function countUnreadNotifications(me: string): Promise<number> {
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', me)
    .neq('kind', 'message')
    .is('read_at', null);
  return count ?? 0;
}

export async function markAllNotificationsRead(me: string): Promise<void> {
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', me)
    .neq('kind', 'message')
    .is('read_at', null);
}

/** Message notifications are cleared when the chat is opened. */
export async function markMessageNotificationsRead(me: string, otherId: string): Promise<void> {
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', me)
    .eq('kind', 'message')
    .eq('link', `/chat/${otherId}`)
    .is('read_at', null);
}

/** Unread in-app notifications for the signed-in user, kept live via Realtime. */
export function useUnreadNotifications(): number {
  const { session } = useAuth();
  const me = session?.user?.id;
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!me) return;
    const refresh = () => countUnreadNotifications(me).then(setCount);
    refresh();
    const channel = supabase
      .channel(`notif-count:${me}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [me]);
  return count;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type NotificationSettings = { push_enabled: boolean; email_enabled: boolean; locale: string };

export async function loadNotificationSettings(me: string): Promise<NotificationSettings> {
  const { data } = await supabase
    .from('notification_settings')
    .select('push_enabled, email_enabled, locale')
    .eq('user_id', me)
    .maybeSingle();
  return data ?? { push_enabled: true, email_enabled: true, locale: 'en' };
}

export async function saveNotificationSettings(me: string, patch: Partial<NotificationSettings>) {
  const current = await loadNotificationSettings(me);
  const next = { ...current, ...patch, locale: asLocale(patch.locale ?? current.locale) };
  return supabase.from('notification_settings').upsert({ user_id: me, ...next });
}

// ---------------------------------------------------------------------------
// Push (native only)
// ---------------------------------------------------------------------------

let lastToken: string | null = null;

/**
 * Ask for permission and register this device's Expo push token. Quietly does
 * nothing on web, simulators, or when the user declines.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Yachtly',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted ? 'granted' : (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    lastToken = token;
    await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  } catch (e) {
    console.warn('push registration skipped', e);
  }
}

/** Stop pushes to this device for the account that is signing out. */
export async function unregisterPush(): Promise<void> {
  if (!lastToken) return;
  await supabase.from('push_tokens').delete().eq('token', lastToken);
  lastToken = null;
}

addSignOutHook(unregisterPush);

/** Show pushes while the app is open (banner + list). */
export function configureForegroundNotifications() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/** Calls `open(link)` when the user taps a push. */
export function useNotificationTaps(open: (link: string) => void) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const link = response.notification.request.content.data?.link;
      if (typeof link === 'string' && link.startsWith('/')) open(link);
    });
    return () => sub.remove();
  }, [open]);
}
