import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { Button, ErrorText, Field, H1, Screen, Subtle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

/** key=value pairs from the part of a URL after # (where Supabase puts tokens). */
function fragmentParams(url: string | null): Record<string, string> {
  const hash = url?.split('#')[1] ?? '';
  return Object.fromEntries(
    hash
      .split('&')
      .filter(Boolean)
      .map((kv) => {
        const [k, v = ''] = kv.split('=');
        return [decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, ' '))];
      }),
  );
}

/**
 * Set a new password. Reached from the emailed reset link (which signs the
 * user in for this purpose) or from Account → Change password.
 */
export default function ResetPassword() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session, loading } = useAuth();
  const url = Linking.useURL();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [done, setDone] = useState(false);

  // Web: supabase-js reads the tokens from the URL itself (detectSessionInUrl).
  // Native: the app is opened with yachtly://reset-password#access_token=…
  useEffect(() => {
    const source = Platform.OS === 'web' ? ((globalThis as { location?: { href: string } }).location?.href ?? null) : url;
    const params = fragmentParams(source);
    if (params.error || params.error_description) {
      setLinkError(true);
      return;
    }
    if (Platform.OS !== 'web' && params.access_token && params.refresh_token) {
      supabase.auth
        .setSession({ access_token: params.access_token, refresh_token: params.refresh_token })
        .then(({ error: err }) => err && setLinkError(true));
    }
  }, [url]);

  const submit = async () => {
    setError(null);
    if (password.length < 8) {
      setError(t('auth.passwordTooShort'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      console.warn('password update failed', err.message);
      setError(/different|same/i.test(err.message) ? t('auth.passwordSame') : t('auth.passwordUpdateFailed'));
      return;
    }
    setDone(true);
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F7F4ED]">
        <ActivityIndicator color="#0F766E" />
      </View>
    );
  }

  return (
    <Screen>
      <View className="mt-10">
        <H1>{t('auth.newPasswordTitle')}</H1>
        {done ? (
          <>
            <View testID="password-updated" className="mb-6 mt-4 rounded-2xl bg-emerald-50 px-4 py-4">
              <Text className="text-base text-emerald-800">{t('auth.passwordUpdated')}</Text>
            </View>
            <Button title={t('auth.continue')} onPress={() => router.replace('/')} />
          </>
        ) : !session || linkError ? (
          <>
            <Subtle>{t('auth.resetLinkInvalid')}</Subtle>
            <Button title={t('auth.requestNewLink')} onPress={() => router.replace('/(auth)/forgot-password')} />
          </>
        ) : (
          <>
            <Subtle>{t('auth.newPasswordSub', { email: session.user.email ?? '' })}</Subtle>
            <Field
              label={t('auth.newPassword')}
              testID="new-password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
            />
            <Field
              label={t('auth.confirmPassword')}
              testID="confirm-password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
              autoComplete="new-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            <ErrorText>{error}</ErrorText>
            <Button testID="save-password" title={t('auth.savePassword')} onPress={submit} loading={busy} />
            <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} className="items-center py-2">
              <Text className="text-sm text-slate-500">{t('account.cancel')}</Text>
            </Pressable>
          </>
        )}
      </View>
    </Screen>
  );
}
