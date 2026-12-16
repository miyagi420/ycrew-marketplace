import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';

import { HoldToConfirm } from '@/components/motion';
import { FriendlyPage, InfoRow, PageHeader } from '@/components/friendly';
import { ToggleRow } from '@/components/inputs';
import { ErrorText } from '@/components/ui';
import { LANGUAGES, setLanguage } from '@/i18n';
import { useAuth } from '@/lib/auth';
import {
  loadNotificationSettings,
  type NotificationSettings,
  saveNotificationSettings,
  useUnreadNotifications,
} from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

export default function Account() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { session, signOut, role } = useAuth();
  const theme = useRoleTheme();
  const isOwner = role === 'OWNER' || role === 'AGENCY';

  const name =
    (session?.user?.user_metadata?.name as string) ||
    session?.user?.email?.split('@')[0] ||
    '';
  const email = session?.user?.email ?? '';
  const roleLabel = isOwner ? t('account.roleOwner') : t('account.roleCrew');

  const [busy, setBusy] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState(false);
  const [prefs, setPrefs] = useState<NotificationSettings | null>(null);
  const unreadNotifications = useUnreadNotifications();
  const uid = session?.user?.id ?? '';

  useEffect(() => {
    if (uid) loadNotificationSettings(uid).then(setPrefs);
  }, [uid]);

  const setPref = async (patch: Partial<NotificationSettings>) => {
    if (!prefs || !uid) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    const { error: err } = await saveNotificationSettings(uid, { ...patch, locale: i18n.language });
    if (err) {
      setPrefs(prefs);
      setError(t('common.saveFailed'));
    }
  };

  const exportData = async () => {
    setError(null);
    setBusy(true);
    const { data, error: err } = await supabase.functions.invoke('account', {
      body: { action: 'export' },
    });
    setBusy(false);
    if (err) {
      console.warn('export failed', err.message);
      setError(t('account.exportFailed'));
      return;
    }
    const text = JSON.stringify(data, null, 2);
    if (Platform.OS !== 'web') {
      // Native: hand the JSON to the system share sheet (save to Files, email, …).
      await Share.share({ title: 'my-yachtly-data.json', message: text });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = globalThis as any;
    const blob = new g.Blob([text], { type: 'application/json' });
    const href = g.URL.createObjectURL(blob);
    const a = g.document.createElement('a');
    a.href = href;
    a.download = 'my-yachtly-data.json';
    a.click();
    g.URL.revokeObjectURL(href);
    setExported(true);
  };

  const logout = async () => {
    setBusy(true);
    await signOut();
    router.replace('/');
  };

  const doDelete = async () => {
    setBusy(true);
    const { error: err } = await supabase.functions.invoke('account', { body: { action: 'delete' } });
    if (err) {
      setBusy(false);
      setShowDelete(false);
      console.warn('delete failed', err.message);
      setError(t('account.deleteFailed'));
      return;
    }
    await signOut();
    router.replace('/');
  };

  return (
    <FriendlyPage activeTab="account">
      <PageHeader title={t('account.title')} />
      <ScrollView className="flex-1 bg-white" contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Profile summary */}
        <View className="flex-row items-center px-6 pb-5 pt-6">
          <View
            className="mr-4 h-16 w-16 items-center justify-center rounded-full"
            style={{ backgroundColor: theme.accentSoft }}>
            <Text className="text-2xl font-semibold" style={{ color: theme.accent }}>
              {(name[0] || '?').toUpperCase()}
            </Text>
          </View>
          <View className="flex-1">
            <Text className="text-2xl font-semibold text-slate-950">{name}</Text>
            {email ? <Text className="text-base text-slate-500">{email}</Text> : null}
            <View
              className="mt-1 self-start rounded-full px-2.5 py-0.5"
              style={{ backgroundColor: theme.accentSoft }}>
              <Text className="text-xs font-semibold uppercase" style={{ color: theme.accent }}>
                {roleLabel}
              </Text>
            </View>
          </View>
        </View>

        <View className="h-px bg-slate-100" />

        <InfoRow
          icon="♙"
          title={t('account.myProfile')}
          subtitle={t('account.myProfileSub')}
          onPress={() => router.push(isOwner ? '/company' : '/(crew)/profile')}
        />
        <InfoRow
          icon="🔔"
          title={t('notifications.title')}
          subtitle={unreadNotifications ? t('notifications.unread', { count: unreadNotifications }) : t('notifications.allCaughtUp')}
          badge={unreadNotifications > 0}
          onPress={() => router.push('/notifications')}
        />
        <InfoRow
          icon="♙"
          title={t('account.idVerification')}
          subtitle={t('account.idVerificationSub')}
          onPress={() => router.push('/id-verification')}
        />
        {isOwner ? (
          <InfoRow
            icon="⛵"
            title={t('account.myBoats')}
            subtitle={t('account.myBoatsSub')}
            onPress={() => router.push('/boats')}
          />
        ) : null}
        <InfoRow
          icon="✉"
          title={t('account.contact')}
          subtitle={t('account.contactSub')}
          onPress={() => router.push('/contact')}
        />
        <InfoRow
          icon="🔑"
          title={t('account.changePassword')}
          onPress={() => router.push('/reset-password')}
        />
        <InfoRow icon="i" title={t('account.terms')} onPress={() => router.push('/legal/terms')} />
        <InfoRow icon="i" title={t('account.privacy')} onPress={() => router.push('/legal/privacy')} />
        <InfoRow icon="i" title={t('legal.noticeTitle')} onPress={() => router.push('/legal/notice')} />
        <InfoRow
          icon="⇩"
          title={t('account.dataExport')}
          subtitle={t('account.dataExportSub')}
          onPress={exportData}
        />

        {exported ? <Text className="px-6 text-sm text-emerald-700">{t('account.exported')}</Text> : null}

        {prefs ? (
          <View className="px-6 pt-5">
            <Text className="pb-3 text-sm uppercase text-[#5C6E7A]">{t('notifications.settings')}</Text>
            <ToggleRow
              testID="pref-push"
              label={t('notifications.push')}
              hint={t('notifications.pushHint')}
              value={prefs.push_enabled}
              onChange={(push_enabled) => setPref({ push_enabled })}
            />
            <ToggleRow
              testID="pref-email"
              label={t('notifications.email')}
              hint={t('notifications.emailHint')}
              value={prefs.email_enabled}
              onChange={(email_enabled) => setPref({ email_enabled })}
            />
          </View>
        ) : null}

        <Text className="px-6 pb-2 pt-5 text-sm uppercase text-[#5C6E7A]">
          {t('common.language')}
        </Text>
        <View className="flex-row flex-wrap gap-2 px-6">
          {LANGUAGES.map((l) => {
            const selected = i18n.language === l.code;
            return (
              <Pressable
                accessibilityRole="button"
                key={l.code}
                onPress={() => setLanguage(l.code)}
                className="rounded-xl border px-4 py-2"
                style={
                  selected
                    ? { borderColor: theme.accent, backgroundColor: theme.accentSoft }
                    : { borderColor: '#CBD5E1' }
                }>
                <Text style={selected ? { color: theme.accent, fontWeight: '600' } : { color: '#334155' }}>
                  {l.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="mt-8 px-6">
          <ErrorText>{error}</ErrorText>
          <Pressable
            accessibilityRole="button"
            testID="logout"
            disabled={busy}
            onPress={logout}
            className="items-center rounded-2xl border border-slate-200 bg-slate-50 py-4 active:opacity-80">
            <Text className="text-lg font-semibold text-slate-800">{t('account.logOut')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="delete-account"
            disabled={busy}
            onPress={() => setShowDelete(true)}
            className="mt-4 items-center py-3">
            <Text className="text-base font-medium text-red-700">{t('account.deleteAccount')}</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal
        visible={showDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDelete(false)}>
        <View className="flex-1 items-center justify-center bg-black/40 px-8">
          <View className="w-full max-w-md rounded-3xl bg-white p-6">
            <Text className="mb-2 text-2xl font-semibold text-slate-950">
              {t('account.deleteTitle')}
            </Text>
            <Text className="mb-6 text-base leading-relaxed text-slate-600">
              {t('account.deleteWarn')}
            </Text>
            <HoldToConfirm
              testID="delete-confirm"
              solid
              label={t('account.deleteConfirm')}
              armedLabel={t('account.deleteAgain')}
              busy={busy}
              busyLabel={t('account.deleting')}
              onConfirm={doDelete}
            />
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setShowDelete(false)} className="items-center py-3">
              <Text className="text-base text-slate-600">{t('account.cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </FriendlyPage>
  );
}
