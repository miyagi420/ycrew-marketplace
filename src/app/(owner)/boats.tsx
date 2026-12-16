import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Reveal, SkeletonList } from '@/components/motion';
import { BackHeader, FriendlyButton } from '@/components/friendly';
import { Card, Pill } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { operationLabel, vesselTypeLabel } from '@/lib/labels';
import { crewSummary, formatLength } from '@/lib/positions';
import { useRoleTheme } from '@/lib/theme';
import { type Fleet, loadFleet } from '@/lib/vessels';

/** The employer's vessels, each with its crew numbers and live vacancies. */
export default function MyVessels() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const theme = useRoleTheme();
  const uid = session?.user?.id ?? '';
  const [fleet, setFleet] = useState<Fleet | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (uid) loadFleet(uid).then(setFleet);
    }, [uid]),
  );

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('vessels.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('vessels.sub')}</Text>
        <FriendlyButton testID="add-vessel" title={t('vessels.add')} onPress={() => router.push('/vessel-edit')} />
        <View className="h-5" />

        {!fleet ? <SkeletonList count={2} /> : null}
        {fleet && fleet.vessels.length === 0 ? (
          <Card>
            <Text className="text-xl font-semibold text-[#162B3A]">{t('vessels.emptyTitle')}</Text>
            <Text className="mt-2 text-base leading-relaxed text-[#5C6E7A]">{t('vessels.empty')}</Text>
          </Card>
        ) : null}

        {fleet && fleet.vessels.length > 0 ? (
          <Reveal>
            {fleet?.vessels.map((v) => {
          const slots = fleet.slots.filter((s) => s.vessel_id === v.id);
          const sum = crewSummary(slots, v.max_crew);
          const live = fleet.jobs.filter((j) => j.vessel_id === v.id && j.status === 'OPEN');
          const applicants = live.reduce((n, j) => n + j.applicants, 0);
          return (
            <Pressable accessibilityRole="button" key={v.id} testID="vessel-card" onPress={() => router.push(`/vessel/${v.id}`)}>
              <Card>
                <Text className="text-2xl font-semibold text-[#162B3A]">{v.name}</Text>
                <Text className="mt-1 text-base text-[#5C6E7A]">
                  {[
                    vesselTypeLabel(t, v.type),
                    operationLabel(t, v.operation),
                    v.length_m ? formatLength(v.length_m) : null,
                    v.homeport,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View className="mt-3 flex-row flex-wrap gap-2">
                  {slots.length ? (
                    <Pill tone={sum.open ? 'gold' : 'green'}>{t('vessels.openCount', { count: sum.open })}</Pill>
                  ) : (
                    <Pill tone="muted">{t('vessels.noRequirements')}</Pill>
                  )}
                  <Pill tone="muted">
                    {v.max_crew != null
                      ? t('vessels.crewOfMax', { onboard: sum.onboard, max: v.max_crew })
                      : t('vessels.crewOnboard', { count: sum.onboard })}
                  </Pill>
                  {live.length ? (
                    <Pill tone="green">{t('vessels.liveVacancies', { count: live.length, applicants })}</Pill>
                  ) : null}
                </View>
                <Text className="mt-3 text-base font-semibold" style={{ color: theme.accent }}>
                  {t('vessels.manage')} ›
                </Text>
              </Card>
            </Pressable>
          );
        })}
          </Reveal>
        ) : null}
      </ScrollView>
    </View>
  );
}
