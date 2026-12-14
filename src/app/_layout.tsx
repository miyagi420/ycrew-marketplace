import '@/global.css';
import '@/i18n';

import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorScreen } from '@/components/error-screen';
import { AuthProvider, useAuth } from '@/lib/auth';
import {
  configureForegroundNotifications,
  registerForPush,
  saveNotificationSettings,
  useNotificationTaps,
} from '@/lib/notifications';

configureForegroundNotifications();

/** Expo Router shows this when any screen throws while rendering. */
export { ErrorScreen as ErrorBoundary };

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
