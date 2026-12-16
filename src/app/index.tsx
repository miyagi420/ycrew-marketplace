import { Link, Redirect, useRouter } from 'expo-router';
import { MotiView } from 'moti';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoleUnavailable } from '@/components/role-gate';
import { isEmployerRole, useAuth } from '@/lib/auth';

const NAVY = '#122B49';

/**
 * Welcome screen for signed-out visitors: what Yachtly is, then two equal
 * choices — create an account or sign in. Hiring vs. looking for work is the
 * first step of sign-up, not a decision forced on the first screen.
 */
export default function Index() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, role, loading, roleFailed } = useAuth();

  if (session && !role && roleFailed) return <RoleUnavailable />;
  if (loading || (session && !role)) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F7F4ED]">
        <ActivityIndicator color={NAVY} />
      </View>
    );
  }

  if (session) {
    return <Redirect href={role === 'ADMIN' ? '/admin' : isEmployerRole(role) ? '/(owner)' : '/(crew)'} />;
  }

  return (
    <ScrollView
      className="flex-1 bg-[#F7F4ED]"
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
      <View className="w-full max-w-[440px] flex-1 self-center px-6">
        <View className="flex-row items-center gap-3" testID="brand">
          <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: NAVY }}>
            <Text className="text-xl font-bold text-white">Y</Text>
          </View>
          <Text className="text-2xl font-semibold tracking-tight" style={{ color: NAVY }}>
            {t('landing.brand')}
          </Text>
        </View>

        <MotiView
          from={{ opacity: 0, translateY: 14 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 600 }}
          style={{ flex: 1, justifyContent: 'center', paddingVertical: 20 }}>
          <Hero />

          <Text className="mb-5 mt-7 text-[34px] font-semibold leading-tight tracking-tight" style={{ color: NAVY }}>
            {t('landing.tagline')}
          </Text>

          <View className="gap-3">
            <Point text={t('landing.point1')} />
            <Point text={t('landing.point2')} />
            <Point text={t('landing.point3')} />
          </View>
        </MotiView>

        <View className="gap-3">
          <Pressable
            testID="cta-signup"
            accessibilityRole="button"
            onPress={() => router.push('/(auth)/sign-up')}
            style={{ backgroundColor: NAVY }}
            className="items-center rounded-2xl py-4 active:opacity-80">
            <Text className="text-base font-semibold text-white">{t('landing.createAccount')}</Text>
          </Pressable>
          <Pressable
            testID="cta-signin"
            accessibilityRole="button"
            onPress={() => router.push('/(auth)/sign-in')}
            style={{ borderColor: NAVY }}
            className="items-center rounded-2xl border-2 bg-white py-4 active:opacity-70">
            <Text className="text-base font-semibold" style={{ color: NAVY }}>
              {t('landing.signIn')}
            </Text>
          </Pressable>
        </View>

        <View className="mt-5 flex-row justify-center gap-5">
          <Link href="/legal/terms" className="text-xs text-[#5C6E7A]">
            {t('legal.terms')}
          </Link>
          <Link href="/legal/privacy" className="text-xs text-[#5C6E7A]">
            {t('legal.privacy')}
          </Link>
          <Link href="/legal/notice" className="text-xs text-[#5C6E7A]">
            {t('legal.notice')}
          </Link>
        </View>
      </View>
    </ScrollView>
  );
}

function Point({ text }: { text: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-6 w-6 items-center justify-center rounded-full bg-[#DDF1EE]">
        <Text className="text-xs font-bold text-[#0F766E]">✓</Text>
      </View>
      <Text className="flex-1 text-base text-[#162B3A]">{text}</Text>
    </View>
  );
}

/** Calm sea-and-sun picture with two sample cards showing what the app does. */
function Hero() {
  const { t } = useTranslation();
  return (
    <View className="h-48 overflow-hidden rounded-[28px]" style={{ backgroundColor: NAVY }}>
      <View className="absolute right-10 top-7 h-14 w-14 rounded-full bg-[#F2A65A]" />
      <View
        className="absolute bg-[#1D4370]"
        style={{ left: '-15%', bottom: -80, width: '85%', height: 150, borderRadius: 999 }}
      />
      <View
        className="absolute bg-[#0F766E]"
        style={{ right: '-20%', bottom: -100, width: '95%', height: 160, borderRadius: 999 }}
      />

      <MotiView
        from={{ opacity: 0, translateY: 8 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', duration: 600, delay: 250 }}
        style={{ position: 'absolute', left: 20, top: 22 }}>
        <View className="rounded-2xl bg-white px-4 py-3 shadow">
          <View className="mb-1 flex-row items-center gap-2">
            <View className="h-2 w-2 rounded-full bg-[#E66E3A]" />
            <Text className="text-xs text-[#5C6E7A]">{t('landing.heroJobLabel')}</Text>
          </View>
          <Text className="text-sm font-semibold text-[#162B3A]">{t('landing.heroJob')}</Text>
        </View>
      </MotiView>

      <MotiView
        from={{ opacity: 0, translateY: 8 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', duration: 600, delay: 450 }}
        style={{ position: 'absolute', right: 20, bottom: 20 }}>
        <View className="flex-row items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow">
          <View className="h-6 w-6 items-center justify-center rounded-full bg-[#0F766E]">
            <Text className="text-xs font-bold text-white">✓</Text>
          </View>
          <Text className="text-sm font-semibold text-[#162B3A]">{t('landing.heroProfile')}</Text>
        </View>
      </MotiView>
    </View>
  );
}
