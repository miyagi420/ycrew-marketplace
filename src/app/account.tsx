import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View } from 'react-native';

import { FriendlyPage, InfoRow, PageHeader } from '@/components/friendly';
import { ErrorText } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { LANGUAGES, setLanguage } from '@/i18n';
import { supabase } from '@/lib/supabase';

export default function Account() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { signOut, role } = useAuth();

  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportData = async () => {
    setError(null);
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('account', { body: { action: 'export' } });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (Platform.OS === 'web') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = globalThis as any;
      const blob = new g.Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const href = g.URL.createObjectURL(blob);
      const a = g.document.createElement('a');
      a.href = href;
      a.download = 'my-yachtly-data.json';
      a.click();
      g.URL.revokeObjectURL(href);
    }
  };

  const deleteAccount = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    const { error } = await supabase.functions.invoke('account', { body: { action: 'delete' } });
    if (error) {
      setBusy(false);
      setError(error.message);
      return;
    }
    await signOut();
    router.replace('/');
  };

  return (
    <FriendlyPage activeTab="account">
      <PageHeader title={t('account.title')} />
      <View className="flex-1 bg-white pt-10">
        <InfoRow
          icon="♙"
          title={t('account.myProfile')}
          subtitle={t('account.myProfileSub')}
          onPress={() => router.push(role === 'CREW' ? '/(crew)/profile' : '/(owner)')}
        />
        <InfoRow icon="♙" title={t('account.idVerification')} subtitle={t('account.idVerificationSub')} badge />
        <InfoRow icon="⛵" title={t('account.myBoats')} subtitle={t('account.myBoatsSub')} onPress={() => router.push('/(owner)/post-job')} />
        <InfoRow
          icon="▭"
          title={t('account.paymentMethods')}
          subtitle={t('account.paymentMethodsSub')}
          onPress={() => router.push('/payment-success')}
        />
        <InfoRow icon="i" title={t('account.terms')} onPress={() => router.push('/legal/terms')} />
        <InfoRow icon="i" title={t('account.privacy')} onPress={() => router.push('/legal/privacy')} />
        <InfoRow icon="✉" title={t('account.contact')} subtitle="hello@yachtly.test" />
        <InfoRow icon="⇩" title={t('account.dataExport')} subtitle={t('account.dataExportSub')} onPress={exportData} />

        <Text className="px-6 pb-2 pt-5 text-sm uppercase text-slate-400">{t('common.language')}</Text>
        <View className="flex-row flex-wrap gap-2 px-6">
          {LANGUAGES.map((l) => {
            const selected = i18n.language === l.code;
            return (
              <Pressable
                key={l.code}
                onPress={() => setLanguage(l.code)}
                className={`rounded-xl border px-4 py-2 ${
                  selected ? 'border-[#0F766E] bg-[#0F766E]/10' : 'border-slate-300'
                }`}>
                <Text className={selected ? 'font-semibold text-[#0F766E]' : 'text-slate-700'}>
                  {l.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="mt-6 items-center px-8">
          <ErrorText>{error}</ErrorText>
          <Pressable
            disabled={busy}
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
            className="rounded-xl bg-indigo-100 px-14 py-4">
            <Text className="text-xl text-slate-950">{t('account.logOut')}</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={deleteAccount} className="mt-10">
            <Text className="text-xl text-red-200">
              {confirming ? t('account.confirmDelete') : t('account.deleteAccount')}
            </Text>
          </Pressable>
        </View>
      </View>
    </FriendlyPage>
  );
}
