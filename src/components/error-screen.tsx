import { type ErrorBoundaryProps, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

/**
 * Shown when a screen breaks while drawing, instead of a blank page. It
 * replaces the whole app, providers included, so it must not use auth, role
 * theme or safe-area hooks.
 */
export function ErrorScreen({ retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const goHome = () => {
    router.replace('/');
    retry();
  };
  return (
    <View testID="error-screen" className="flex-1 items-center justify-center bg-[#F7F4ED] px-8">
      <View className="w-full max-w-md">
        <Text accessibilityRole="alert" className="mb-2 text-3xl font-semibold text-[#162B3A]">
          {t('error.title')}
        </Text>
        <Text className="mb-8 text-base leading-relaxed text-[#5C6E7A]">{t('error.body')}</Text>
        <Pressable
          testID="error-home"
          accessibilityRole="button"
          onPress={goHome}
          className="items-center rounded-2xl bg-[#122B49] py-4 active:opacity-80">
          <Text className="text-base font-semibold text-white">{t('error.home')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
