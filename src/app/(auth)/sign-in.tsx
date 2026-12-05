import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Button, ErrorText, Field, H1, Screen, Subtle } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function SignIn() {
  const { t } = useTranslation();
  const router = useRouter();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async () => {
    setError(null);
    setBusy(true);
    const { error } = await signIn(email.trim(), password);
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    router.replace('/');
  };

  return (
    <Screen>
      <View className="w-full max-w-[440px] self-center">
        <Pressable
          testID="signin-back"
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="h-10 w-10 items-center justify-center">
          <Text className="text-4xl text-[#122B49]">‹</Text>
        </Pressable>
      </View>
      <View className="mt-6 w-full max-w-[440px] self-center">
        <H1>{t('auth.signInTitle')}</H1>
        <Subtle>{t('landing.brand')}</Subtle>

        <Field
          label={t('auth.email')}
          testID="signin-email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Field
          label={t('auth.password')}
          testID="signin-password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={onSubmit}
        />

        <Link href="/(auth)/forgot-password" testID="forgot-link" className="-mt-1 mb-4 self-end text-sm text-blue-800">
          {t('auth.forgotLink')}
        </Link>

        <ErrorText>{error}</ErrorText>
        <Button testID="signin-submit" title={t('auth.doSignIn')} onPress={onSubmit} loading={busy} />

        <Link href="/(auth)/sign-up" className="mt-2 text-center text-sm text-blue-800">
          {t('auth.noAccount')}
        </Link>
      </View>
    </Screen>
  );
}
