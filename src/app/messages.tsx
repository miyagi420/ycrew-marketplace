import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { FriendlyPage, PageHeader } from '@/components/friendly';

export default function Messages() {
  const { t } = useTranslation();
  return (
    <FriendlyPage activeTab="messages">
      <PageHeader title={t('inbox.title')} />
      <View className="flex-1 bg-white px-8 pt-20">
        <Text className="mb-5 text-4xl font-normal text-slate-950">{t('inbox.empty')}</Text>
        <Text className="max-w-xl text-2xl leading-relaxed text-slate-900">{t('inbox.emptyBody')}</Text>
      </View>
    </FriendlyPage>
  );
}
