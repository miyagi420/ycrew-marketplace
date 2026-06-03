import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { FriendlyPage, PageHeader, SegmentedTabs } from '@/components/friendly';

export default function Bookings() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('Pending');
  const tabs = [
    { key: 'Pending', label: t('bookings.pending') },
    { key: 'Approved', label: t('bookings.approved') },
    { key: 'Confirmed', label: t('bookings.confirmed') },
    { key: 'Completed', label: t('bookings.completed') },
  ];
  const activeLabel = (tabs.find((x) => x.key === tab)?.label ?? tab).toLowerCase();
  return (
    <FriendlyPage activeTab="bookings">
      <PageHeader title={t('bookings.title')} right={<Text className="text-4xl text-slate-800">i</Text>} />
      <SegmentedTabs tabs={tabs} active={tab} onChange={setTab} />
      <View className="flex-1 bg-white px-8 pt-12">
        <Text className="mb-5 text-4xl font-normal text-slate-950">
          {t('bookings.emptyTitle', { tab: activeLabel })}
        </Text>
        <Text className="max-w-xl text-2xl leading-relaxed text-slate-900">{t('bookings.emptyBody')}</Text>
      </View>
    </FriendlyPage>
  );
}
