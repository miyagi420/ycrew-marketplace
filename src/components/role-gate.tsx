import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { isEmployerRole, useAuth } from '@/lib/auth';

/**
 * Layout guard for a role area. Waits for the server-side role (S8) and
 * redirects anyone in the wrong area, so a stale redirect made before the
 * role loaded corrects itself. This is UX routing only — data access is
 * enforced by RLS.
 */
export function RoleGate({ area }: { area: 'crew' | 'owner' }) {
  const { session, role, loading } = useAuth();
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
