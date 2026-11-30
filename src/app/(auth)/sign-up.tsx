import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorText, Field } from '@/components/ui';
import { BackHeader, FriendlyButton, ProgressBars } from '@/components/friendly';
import type { AppRole } from '@/lib/auth';
import { useAuth } from '@/lib/auth';

/**
 * Two-step professional sign-up: (1) hiring or looking for work, (2) account.
 *
 * Deliberately collects nothing else. Gender, date of birth, lifestyle and
 * religion-adjacent preferences were removed (GDPR Art. 9 / anti-discrimination,
 * audit 2026-11 §14.2); professional details live in the crew profile.
 */
const STEPS = 2;

export default function SignUp() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ role?: string }>();
  const { signUp } = useAuth();

  const [step, setStep] = useState(0);
  const [role, setRole] = useState<AppRole>(params.role === 'OWNER' ? 'OWNER' : 'CREW');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageOk, setAgeOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!ageOk) {
      setError(t('auth.needAge'));
      return;
    }
    if (!name.trim() || !email.trim() || !password) {
      setError(t('auth.requiredFields'));
      return;
    }

    setBusy(true);
    const { error, needsConfirmation } = await signUp(email.trim(), password, role, name.trim());
    setBusy(false);
    if (error) {
      setError(error);
      return;
    }
    if (needsConfirmation) {
      setCheckEmail(true);
      return;
    }
    router.replace('/');
  };

  const last = step === STEPS - 1;

  if (checkEmail) {
    return (
      <View className="flex-1 bg-white">
        <BackHeader onBack={() => router.replace('/(auth)/sign-in')} />
        <View className="px-8 pt-16" testID="check-email">
          <Text className="mb-6 text-4xl font-normal leading-tight text-slate-950">{t('auth.checkEmailTitle')}</Text>
          <Text className="mb-10 text-lg leading-relaxed text-slate-600">
            {t('auth.checkEmailBody', { email: email.trim() })}
          </Text>
          <FriendlyButton title={t('auth.doSignIn')} onPress={() => router.replace('/(auth)/sign-in')} />
        </View>
      </View>
    );
  }
  const next = () => {
    setError(null);
    if (!last) setStep((s) => s + 1);
    else onSubmit();
  };

  return (
    <View className="flex-1 bg-white">
      <BackHeader
        onBack={() => (step === 0 ? router.back() : setStep((s) => s - 1))}
        right={
          <Pressable onPress={() => router.push('/(auth)/sign-in')} className="h-10 w-10 items-center justify-center">
            <Text className="text-3xl text-slate-700">⇥</Text>
          </Pressable>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 32, paddingTop: 40, paddingBottom: 180 }}
        keyboardShouldPersistTaps="handled">
        {step === 0 ? (
          <View>
            <Text className="mb-6 text-5xl font-normal leading-tight text-slate-950">
              {t('onboarding.whatFor')}
            </Text>

            <RoleRow
              testID="role-OWNER"
              title={t('onboarding.findCrew')}
              selected={role === 'OWNER'}
              onPress={() => setRole('OWNER')}
            />
            <RoleRow
              testID="role-CREW"
              title={t('onboarding.joinTrip')}
              selected={role === 'CREW'}
              onPress={() => setRole('CREW')}
            />
          </View>
        ) : null}

        {step === 1 ? (
          <View>
            <Text className="mb-8 text-5xl font-normal leading-tight text-slate-950">
              {t('onboarding.aboutYou')}
            </Text>

            <Field label={t('auth.name')} testID="name" value={name} onChangeText={setName} autoCapitalize="words" />
            <Field
              label={t('auth.email')}
              testID="email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Field
              label={t('auth.password')}
              testID="password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />

            <Pressable testID="age" onPress={() => setAgeOk((v) => !v)} className="mb-5 flex-row items-center gap-3">
              <View
                className={`h-6 w-6 items-center justify-center rounded-md border ${
                  ageOk ? 'border-blue-800 bg-blue-800' : 'border-slate-400'
                }`}>
                {ageOk ? <Text className="text-white">✓</Text> : null}
              </View>
              <Text className="flex-1 text-sm text-slate-600">{t('auth.ageConfirm')}</Text>
            </Pressable>

            <View className="mb-4 flex-row gap-4">
              <Link href="/legal/terms" className="text-xs text-blue-800">
                {t('legal.terms')}
              </Link>
              <Link href="/legal/privacy" className="text-xs text-blue-800">
                {t('legal.privacy')}
              </Link>
            </View>
            <ErrorText>{error}</ErrorText>
            <Link href="/(auth)/sign-in" className="mt-2 text-center text-sm text-blue-800">
              {t('auth.haveAccountShort')}
            </Link>
          </View>
        ) : null}
      </ScrollView>

      <View className="bg-white px-8 pt-3" style={{ paddingBottom: insets.bottom + 18 }}>
        <ProgressBars step={step} total={STEPS} />
        <View className="h-8" />
        <FriendlyButton
          testID={last ? 'submit' : 'onboarding-next'}
          title={last ? (busy ? t('auth.creating') : t('auth.createAccount')) : t('common.next')}
          onPress={next}
          disabled={busy}
        />
      </View>
    </View>
  );
}

function RoleRow({
  testID,
  title,
  selected,
  onPress,
}: {
  testID: string;
  title: string;
  selected: boolean;
  onPress: () => void;
}): ReactNode {
  return (
    <Pressable testID={testID} onPress={onPress} className="mb-5 flex-row items-center justify-between">
      <Text className="text-3xl text-slate-950">{title}</Text>
      <View
        className={`h-8 w-8 items-center justify-center rounded border-2 ${
          selected ? 'border-blue-800 bg-blue-800' : 'border-slate-700'
        }`}>
        {selected ? <Text className="text-2xl leading-none text-white">✓</Text> : null}
      </View>
    </Pressable>
  );
}
