import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { BackHeader } from '@/components/friendly';
import { useAuth } from '@/lib/auth';
import {
  type AppNotification,
  loadNotifications,
  markAllNotificationsRead,
  notificationText,
} from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

export default function NotificationsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useRoleTheme();
  const { session } = useAuth();
  const me = session?.user?.id ?? '';

  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    setItems(await loadNotifications());
    setLoading(false);
  }, [me]);

  // Opening the list marks everything as seen (rows stay highlighted until next visit).
  useFocusEffect(
    useCallback(() => {
      load().then(() => {
        if (me) markAllNotificationsRead(me);
      });
    }, [load, me]),
  );

  useEffect(() => {
    if (!me) return;
    const channel = supabase
      .channel(`notifications:${me}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [me, load]);

  const when = (iso: string) => {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return sameDay
      ? d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
  };

  return (
    <View className="flex-1 bg-white">
      <BackHeader onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} title={t('notifications.title')} />
      <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        {items.length === 0 && !loading ? (
          <View className="px-8 pt-16">
            <Text className="mb-3 text-3xl text-slate-950">{t('notifications.empty')}</Text>
            <Text className="text-lg leading-relaxed text-slate-600">{t('notifications.emptyBody')}</Text>
          </View>
        ) : null}
        {items.map((n) => {
          const text = notificationText(n.kind, n.params, i18n.language);
          if (!text) return null;
          return (
            <Pressable
              accessibilityRole="button"
              key={n.id}
              testID="notification"
              onPress={() => n.link && router.push(n.link)}
              className="flex-row border-b border-slate-100 px-5 py-4 active:bg-slate-50"
              style={!n.read_at ? { backgroundColor: theme.accentSoft + '55' } : undefined}>
              <View className="mr-3 mt-2 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: n.read_at ? 'transparent' : theme.accent }} />
              <View className="flex-1">
                <View className="flex-row items-baseline justify-between">
                  <Text className="flex-1 text-base font-semibold text-slate-950">{text.title}</Text>
                  <Text className="ml-2 text-xs text-[#5C6E7A]">{when(n.created_at)}</Text>
                </View>
                <Text className="mt-0.5 text-base text-slate-600">{text.body}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
