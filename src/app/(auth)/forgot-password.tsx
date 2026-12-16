import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View } from 'react-native';

import { Button, ErrorText, Field, H1, Screen, Subtle } from '@/components/ui';
import { supabase } from '@/lib/supabase';

/** Where the emailed link sends people back to (must be allowed in Supabase Auth → URL Configuration). */
function resetRedirectUrl(): string {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const origin = (globalThis as any).location?.origin ?? '';
    return `${origin}/reset-password`;
  }
  return Linking.createURL('/reset-password');
}

export default function ForgotPassword() {
  const { t } = useTranslation();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError(t('auth.badEmail'));
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(value, { redirectTo: resetRedirectUrl() });
    setBusy(false);
    // Same answer whether or not the address has an account, so this page
    // can't be used to find out who is registered. Only rate limits surface.
    if (err && /rate|too many|security purposes/i.test(err.message)) {
      setError(t('auth.resetRateLimited'));
      return;
    }
    if (err) console.warn('reset request failed', err.message);
    setSent(true);
  };

  return (
    <Screen>
      <View className="mt-10">
        <H1>{t('auth.forgotTitle')}</H1>
        <Subtle>{t('auth.forgotSub')}</Subtle>
        {sent ? (
          <View testID="reset-sent" className="mb-6 rounded-2xl bg-emerald-50 px-4 py-4">
            <Text className="text-base leading-relaxed text-emerald-800">{t('auth.resetSent', { email: email.trim() })}</Text>
          </View>
        ) : (
          <>
            <Field
              label={t('auth.email')}
              testID="forgot-email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="send"
              onSubmitEditing={submit}
            />
            <ErrorText>{error}</ErrorText>
            <Button testID="forgot-submit" title={t('auth.sendResetLink')} onPress={submit} loading={busy} />
          </>
        )}
        <Pressable accessibilityRole="button" onPress={() => router.replace('/(auth)/sign-in')} className="mt-2 items-center py-2">
          <Text className="text-sm text-blue-800">{t('auth.backToSignIn')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
