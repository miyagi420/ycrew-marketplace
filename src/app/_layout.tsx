import '@/global.css';
import '@/i18n';

import { type ErrorBoundaryProps, Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/lib/auth';
import {
  configureForegroundNotifications,
  registerForPush,
  saveNotificationSettings,
  useNotificationTaps,
} from '@/lib/notifications';

configureForegroundNotifications();

/** Per-session side effects: push registration, notification language, push taps. */
function SessionEffects() {
  const { session } = useAuth();
  const { i18n } = useTranslation();
  const router = useRouter();
  const me = session?.user?.id;

  useEffect(() => {
    if (me) registerForPush();
  }, [me]);

  // Push and email are written in the user's app language.
  useEffect(() => {
    if (me) saveNotificationSettings(me, { locale: i18n.language });
  }, [me, i18n.language]);

  const open = useCallback((link: string) => router.push(link), [router]);
  useNotificationTaps(open);
  return null;
}

/**
 * Shown instead of a blank page when any screen crashes. It replaces the whole
 * layout, so `retry` starts again at the home page, and nothing here may use the
 * app's providers (auth, theme, safe area).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  useEffect(() => {
    console.error('screen crashed', error);
  }, [error]);
  return (
    <View testID="crash-screen" className="flex-1 items-center justify-center bg-[#F7F4ED] px-8">
      <Text accessibilityRole="header" className="mb-2 text-center text-2xl font-semibold text-[#162B3A]">
        {t('common.crashTitle')}
      </Text>
      <Text className="mb-6 text-center text-base leading-relaxed text-[#5C6E7A]">{t('common.crashBody')}</Text>
      <Pressable
        testID="crash-back"
        accessibilityRole="button"
        onPress={retry}
        className="rounded-2xl bg-[#162B3A] px-8 py-4 active:opacity-80">
        <Text className="text-base font-semibold text-white">{t('common.crashBack')}</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <SessionEffects />
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}
        />
      </SafeAreaProvider>
    </AuthProvider>
  );
}
