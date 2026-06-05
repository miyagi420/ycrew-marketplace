import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader } from '@/components/friendly';
import { ErrorText } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

type Provider = 'stripe' | 'paypal';

export default function PaymentMethods() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const theme = useRoleTheme();
  // Session can be null for a tick on a fresh/deep-linked load before auth
  // hydrates — optional-chain so the screen never crashes to blank.
  const uid = session?.user?.id ?? '';

  const [provider, setProvider] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    supabase
      .from('payment_preferences')
      .select('service_provider')
      .eq('user_id', uid)
      .maybeSingle()
      .then(({ data }) => setProvider((data?.service_provider as Provider) ?? null));
  }, [uid]);

  const choose = async (next: Provider | null) => {
    setError(null);
    setProvider(next);
    const { error: err } = await supabase
      .from('payment_preferences')
      .upsert({ user_id: uid, service_provider: next }, { onConflict: 'user_id' });
    if (err) {
      setError(err.message);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const storeName = Platform.OS === 'ios' ? t('paymentMethods.appStore') : t('paymentMethods.playStore');

  const ProviderRow = ({ id, label }: { id: Provider; label: string }) => {
    const active = provider === id;
    return (
      <Pressable
        onPress={() => choose(active ? null : id)}
        className="mb-3 flex-row items-center justify-between rounded-2xl border bg-[#FFFDF8] px-4 py-4"
        style={{ borderColor: active ? theme.accent : '#E7DED1' }}>
        <Text className="text-lg text-[#162B3A]">{label}</Text>
        <View
          className="rounded-full px-3 py-1"
          style={{ backgroundColor: active ? theme.accentSoft : '#F1ECE3' }}>
          <Text
            className="text-sm font-semibold"
            style={{ color: active ? theme.accent : '#8A7E6C' }}>
            {active ? t('paymentMethods.connected') : t('paymentMethods.connect')}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('paymentMethods.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <Text className="mb-6 text-base text-[#5C6E7A]">{t('paymentMethods.sub')}</Text>

        {/* Real-world services -> external gateway (allowed by store policy) */}
        <Text className="mb-1 text-xl font-semibold text-[#162B3A]">
          {t('paymentMethods.serviceTitle')}
        </Text>
        <Text className="mb-4 text-base leading-relaxed text-[#5C6E7A]">
          {t('paymentMethods.serviceDesc')}
        </Text>
        <Text className="mb-2 text-xs uppercase text-[#9A8E7C]">
          {t('paymentMethods.chooseGateway')}
        </Text>
        <ProviderRow id="stripe" label={t('paymentMethods.stripe')} />
        <ProviderRow id="paypal" label={t('paymentMethods.paypal')} />
        <ErrorText>{error}</ErrorText>
        {saved ? (
          <Text className="mb-2 text-sm" style={{ color: theme.accent }}>
            {t('paymentMethods.saved')}
          </Text>
        ) : null}

        <View className="my-6 h-px bg-[#E7DED1]" />

        {/* Digital goods -> store billing (required by store policy) */}
        <Text className="mb-1 text-xl font-semibold text-[#162B3A]">
          {t('paymentMethods.digitalTitle')}
        </Text>
        <Text className="mb-4 text-base leading-relaxed text-[#5C6E7A]">
          {t('paymentMethods.digitalDesc', { store: storeName })}
        </Text>
        <View className="flex-row items-center justify-between rounded-2xl border border-[#E7DED1] bg-[#FFFDF8] px-4 py-4">
          <Text className="text-lg text-[#162B3A]">{t('paymentMethods.manageBilling')}</Text>
          <View className="rounded-full bg-[#F1ECE3] px-3 py-1">
            <Text className="text-sm font-semibold text-[#8A7E6C]">
              {t('paymentMethods.comingSoon')}
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
