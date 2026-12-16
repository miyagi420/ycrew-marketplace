import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Reveal, SkeletonList } from '@/components/motion';
import { FriendlyPage, PageHeader } from '@/components/friendly';
import { isEmployerRole, useAuth } from '@/lib/auth';
import { type Conversation, loadConversations } from '@/lib/conversations';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

export default function Messages() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useRoleTheme();
  const { session, role } = useAuth();
  const me = session?.user?.id ?? '';
  const employer = isEmployerRole(role);

  const [items, setItems] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    setItems(await loadConversations(me, employer));
    setLoading(false);
  }, [me, employer]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // New messages to me refresh the list live.
  useEffect(() => {
    if (!me) return;
    // Unique per mounted screen: adding a listener to a channel that is already
    // open throws, and an earlier copy of this screen may still be mounted.
    const channel = supabase
      .channel(`inbox:${me}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${me}` },
        load,
      )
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
    <FriendlyPage activeTab="messages">
      <PageHeader title={t('inbox.title')} />
      <ScrollView
        className="flex-1 bg-white"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        {items.length === 0 && loading ? (
          <View className="px-5 pt-4">
            <SkeletonList />
          </View>
        ) : null}
        {items.length === 0 && !loading ? (
          <View className="px-8 pt-20">
            <Text className="mb-5 text-4xl font-normal text-slate-950">{t('inbox.empty')}</Text>
            <Text className="max-w-xl text-2xl leading-relaxed text-slate-900">{t('inbox.emptyBody')}</Text>
          </View>
        ) : null}

        {items.length > 0 ? (
          <Reveal>
            {items.map((c) => {
          const title = c.name ?? (employer ? t('inbox.crewMember') : t('inbox.employer'));
          return (
            <Pressable
              accessibilityRole="button"
              key={c.otherId}
              testID="conversation"
              onPress={() => router.push(`/chat/${c.otherId}`)}
              className="flex-row items-center border-b border-slate-100 px-5 py-4 active:bg-slate-50">
              <View
                className="mr-4 h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: theme.accentSoft }}>
                <Text className="text-lg font-semibold" style={{ color: theme.accent }}>
                  {(title[0] ?? '?').toUpperCase()}
                </Text>
              </View>
              <View className="flex-1 pr-3">
                <View className="flex-row items-baseline justify-between">
                  <Text className="flex-1 text-lg font-semibold text-slate-950" numberOfLines={1}>
                    {title}
                  </Text>
                  <Text className="ml-2 text-xs text-[#5C6E7A]">{when(c.lastAt)}</Text>
                </View>
                {c.about ? (
                  <Text className="text-sm text-slate-500" numberOfLines={1}>
                    {c.about}
                  </Text>
                ) : null}
                <Text
                  className={`mt-0.5 text-base ${c.unread ? 'font-semibold text-slate-900' : 'text-slate-500'}`}
                  numberOfLines={1}>
                  {c.lastFromMe ? `${t('inbox.you')}: ` : ''}
                  {c.lastBody}
                </Text>
              </View>
              {c.unread ? (
                <View
                  className="h-6 min-w-6 items-center justify-center rounded-full px-1.5"
                  style={{ backgroundColor: theme.accent }}>
                  <Text className="text-xs font-bold text-white">{c.unread}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
          </Reveal>
        ) : null}
      </ScrollView>
    </FriendlyPage>
  );
}
