import { Redirect, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { isEmployerRole, useAuth } from '@/lib/auth';

/**
 * Layout guard for a role area. Waits for the server-side role (S8) and
 * redirects anyone in the wrong area, so a stale redirect made before the
 * role loaded corrects itself. This is UX routing only — data access is
 * enforced by RLS.
 */
export function RoleGate({ area }: { area: 'crew' | 'owner' }) {
  const { session, role, loading, roleFailed } = useAuth();
  if (session && !role && roleFailed) return <RoleUnavailable />;
  if (loading || (session && !role)) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator color="#1E3A8A" />
      </View>
    );
  }
  if (!session) return <Redirect href="/(auth)/sign-in" />;
  if (role === 'ADMIN') return <Redirect href="/admin" />;
  const employer = isEmployerRole(role);
  if (area === 'owner' && !employer) return <Redirect href="/(crew)" />;
  if (area === 'crew' && employer) return <Redirect href="/(owner)" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

/**
 * Signed in, but the account could not be read (usually no signal). The app
 * keeps retrying in the background; the user can also retry or sign out.
 */
export function RoleUnavailable() {
  const { t } = useTranslation();
  const { retryRole, signOut } = useAuth();
  return (
    <View testID="role-failed" className="flex-1 items-center justify-center bg-[#F7F4ED] px-8">
      <Text accessibilityRole="alert" className="mb-6 text-center text-base leading-relaxed text-[#5C6E7A]">
        {t('common.loadFailed')}
      </Text>
      <Pressable
        testID="role-retry"
        accessibilityRole="button"
        onPress={retryRole}
        className="mb-3 rounded-2xl bg-[#162B3A] px-8 py-4 active:opacity-80">
        <Text className="text-base font-semibold text-white">{t('common.tryAgain')}</Text>
      </Pressable>
      <Pressable testID="role-sign-out" accessibilityRole="button" onPress={signOut} className="px-8 py-3">
        <Text className="text-base text-[#5C6E7A]">{t('common.signOut')}</Text>
      </Pressable>
    </View>
  );
}
