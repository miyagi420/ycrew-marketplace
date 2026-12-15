import { Redirect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AdminInbox } from '@/components/admin-inbox';
import { Card, ErrorText, Pill } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type QueueItem = {
  user_id: string;
  email: string;
  account_role: string;
  display_name: string;
  doc_path: string;
  kyc_status: string;
  notes: string | null;
  submitted_at: string;
};

type Tab = 'ids' | 'reports' | 'support';

/**
 * Platform admin: review uploaded ID documents, user reports and Contact Us
 * messages. Access is enforced in the
 * database (admin_verification_queue / review_verification / storage policy
 * all check the ADMIN role); this screen only hides itself from others.
 */
export default function AdminHome() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, role, loading: authLoading, signOut } = useAuth();

  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('ids');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.rpc('admin_verification_queue');
    if (err) console.warn('queue failed', err.message);
    setItems((data ?? []) as QueueItem[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (role === 'ADMIN') load();
  }, [role, load]);

  if (authLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator />
      </View>
    );
  }
  if (!session) return <Redirect href="/(auth)/sign-in" />;
  if (role !== 'ADMIN') return <Redirect href="/" />;

  const view = async (item: QueueItem) => {
    setError(null);
    const { data, error: err } = await supabase.storage.from('id-docs').createSignedUrl(item.doc_path, 300);
    if (err || !data) {
      setError(t('admin.openFailed'));
      return;
    }
    await WebBrowser.openBrowserAsync(data.signedUrl);
  };

  const decide = async (item: QueueItem, approve: boolean) => {
    setError(null);
    const note = (notes[item.user_id] ?? '').trim();
    if (!approve && !note) {
      setError(t('admin.noteRequired'));
      return;
    }
    const { error: err } = await supabase.rpc('review_verification', {
      p_user: item.user_id,
      p_approve: approve,
      p_note: note || undefined,
    });
    if (err) {
      console.warn('review failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    setNotes((n) => ({ ...n, [item.user_id]: '' }));
    load();
  };

  const visible = items.filter((i) => showDone || i.kyc_status === 'pending');
  const pendingCount = items.filter((i) => i.kyc_status === 'pending').length;

  return (
    <View className="flex-1 bg-[#F7F4ED]" style={{ paddingTop: insets.top + 16 }}>
      <View className="flex-row items-center justify-between px-5 pb-3">
        <View>
          <Text className="text-3xl font-semibold text-[#0A1A2F]">{t('admin.title')}</Text>
          {tab === 'ids' ? (
            <Text className="text-base text-[#5C6E7A]">{t('admin.pendingCount', { count: pendingCount })}</Text>
          ) : null}
        </View>
        <Pressable
          onPress={async () => {
            await signOut();
            router.replace('/');
          }}>
          <Text className="text-base text-[#5C6E7A]">{t('common.signOut')}</Text>
        </Pressable>
      </View>
      <View accessibilityRole="tablist" className="mb-3 flex-row gap-2 px-5">
        {(['ids', 'reports', 'support'] as const).map((k) => (
          <Pressable
            key={k}
            testID={`admin-tab-${k}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === k }}
            aria-selected={tab === k}
            onPress={() => setTab(k)}
            className={`min-h-[44px] justify-center rounded-full border px-4 ${
              tab === k ? 'border-[#162B3A] bg-[#162B3A]' : 'border-[#D9CFC0] bg-[#FFFDF8]'
            }`}>
            <Text className={tab === k ? 'font-semibold text-white' : 'text-[#162B3A]'}>{t(`admin.tabs.${k}`)}</Text>
          </Pressable>
        ))}
      </View>
      {tab !== 'ids' ? (
        <AdminInbox kind={tab === 'reports' ? 'report' : 'support'} bottomInset={insets.bottom} />
      ) : (
        <>
          <Pressable onPress={() => setShowDone((v) => !v)} className="mb-2 self-start px-5">
            <Text className="text-sm font-semibold text-blue-800">{showDone ? t('admin.hideReviewed') : t('admin.showReviewed')}</Text>
          </Pressable>
          <ErrorText>{error}</ErrorText>
          <ScrollView
            refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 32 }}>
            {visible.length === 0 && !loading ? <Text className="pt-8 text-lg text-[#5C6E7A]">{t('admin.empty')}</Text> : null}
            {visible.map((item) => (
              <Card key={item.user_id} testID="review-item">
                <View className="mb-1 flex-row items-start justify-between">
                  <View className="flex-1 pr-2">
                    <Text className="text-lg font-semibold text-[#0A1A2F]">{item.display_name || item.email}</Text>
                    <Text className="text-sm text-[#5C6E7A]">
                      {item.email} · {item.account_role}
                    </Text>
                    <Text className="text-xs text-slate-400">
                      {t('admin.submitted', { date: new Date(item.submitted_at).toLocaleString(i18n.language) })}
                    </Text>
                  </View>
                  <Pill tone={item.kyc_status === 'verified' ? 'green' : item.kyc_status === 'pending' ? 'gold' : 'muted'}>
                    {t(`admin.status.${item.kyc_status}`, { defaultValue: item.kyc_status })}
                  </Pill>
                </View>
                {item.notes ? <Text className="mb-2 text-sm italic text-[#5C6E7A]">“{item.notes}”</Text> : null}
                <Pressable testID="view-document" onPress={() => view(item)} className="mb-3 mt-2 self-start">
                  <Text className="text-base font-semibold text-blue-800">{t('admin.viewDocument')} ›</Text>
                </Pressable>
                {item.kyc_status === 'pending' ? (
                  <>
                    <TextInput
                      testID="review-note"
                      value={notes[item.user_id] ?? ''}
                      onChangeText={(v) => setNotes((n) => ({ ...n, [item.user_id]: v }))}
                      placeholder={t('admin.notePlaceholder')}
                      placeholderTextColor="#94A3B8"
                      className="mb-3 rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8] px-4 py-3 text-base text-[#162B3A]"
                    />
                    <View className="flex-row gap-3">
                      <Pressable
                        testID="approve"
                        onPress={() => decide(item, true)}
                        className="flex-1 items-center rounded-2xl bg-emerald-700 py-3">
                        <Text className="font-semibold text-white">{t('admin.approve')}</Text>
                      </Pressable>
                      <Pressable
                        testID="reject"
                        onPress={() => decide(item, false)}
                        className="flex-1 items-center rounded-2xl border border-red-300 py-3">
                        <Text className="font-semibold text-red-700">{t('admin.reject')}</Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </Card>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}
