import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Reveal, SkeletonList } from '@/components/motion';
import { FriendlyPage, PageHeader, SegmentedTabs } from '@/components/friendly';
import { Card, Pill } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { statusLabel } from '@/lib/labels';
import { applicationBucket, type ApplicationBucket } from '@/lib/status';
import { supabase } from '@/lib/supabase';

type AppRow = {
  id: string;
  status: string;
  created_at: string;
  job_id: string;
  job: { title: string; role: string } | null;
};

export default function CrewApplications() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session!.user.id;

  const [rows, setRows] = useState<AppRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ApplicationBucket>('active');
  const visible = rows.filter((r) => applicationBucket(r.status) === tab);

  // Reload on focus so a new application or a status change shows up when
  // the user comes back to this tab.
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const { data } = await supabase
          .from('applications')
          .select('id, status, created_at, job_id, job:jobs(title, role)')
          .eq('crew_user_id', uid)
          .order('created_at', { ascending: false });
        setRows((data ?? []) as unknown as AppRow[]);
        setLoading(false);
      })();
    }, [uid]),
  );

  const message = async (jobId: string) => {
    const { data } = await supabase.rpc('job_owner', { p_job: jobId });
    if (data) router.push(`/chat/${data}`);
  };

  const tone = (status: string) =>
    status === 'ACCEPTED' || status === 'OFFER'
      ? 'green'
      : status === 'REJECTED' || status === 'WITHDRAWN'
        ? 'muted'
        : 'gold';

  return (
    <FriendlyPage activeTab="trips">
      <PageHeader title={t('crew.tripsTitle')} />
      <SegmentedTabs
        tabs={[
          { key: 'active', label: t('crew.tripsActive') },
          { key: 'rejected', label: t('crew.tripsRejected') },
          { key: 'archived', label: t('crew.tripsArchived') },
        ]}
        active={tab}
        onChange={(key) => setTab(key as ApplicationBucket)}
      />
      <ScrollView
        className="flex-1 bg-white"
        contentContainerStyle={{ paddingHorizontal: 30, paddingTop: 70, paddingBottom: insets.bottom + 28 }}>
        {rows.length > 0 && visible.length === 0 ? (
          <Text className="text-lg text-slate-500">{t('crew.tabEmpty')}</Text>
        ) : null}
        {rows.length === 0 && loading ? <SkeletonList /> : null}
        {rows.length === 0 && !loading ? (
          <View>
            <Text className="mb-6 text-4xl font-normal leading-tight text-slate-950">
              {t('crew.readyTitle')}
            </Text>
            <Text className="mb-5 text-2xl leading-snug text-slate-900">
              {t('crew.readySub')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => router.dismissTo('/(crew)')} className="mt-6 self-start rounded-xl bg-blue-800 px-8 py-4">
              <Text className="text-xl text-white">{t('crew.browseTrips')}</Text>
            </Pressable>
          </View>
        ) : null}

        {visible.length > 0 ? (
          <Reveal>
            {visible.map((a) => (
          <Card key={a.id}>
            <View className="flex-row items-center justify-between">
              <Pressable accessibilityRole="button" testID="application-open" className="flex-1 pr-3" onPress={() => router.push(`/listing/${a.job_id}`)}>
                <Text className="text-2xl font-medium text-slate-950">{a.job?.title ?? '-'}</Text>
                <Text className="mt-1 text-base text-slate-500">{a.job?.role ?? ''}</Text>
              </Pressable>
              <Pill tone={tone(a.status)}>{statusLabel(t, a.status)}</Pill>
            </View>
            <View className="mt-3 flex-row gap-5">
              <Pressable accessibilityRole="button" onPress={() => router.push(`/listing/${a.job_id}`)}>
                <Text className="text-base font-semibold text-blue-800">{t('job.details')} {'>'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => message(a.job_id)}>
                <Text className="text-base text-blue-800">{t('common.message')} {'>'}</Text>
              </Pressable>
            </View>
          </Card>
        ))}
          </Reveal>
        ) : null}
      </ScrollView>
    </FriendlyPage>
  );
}
