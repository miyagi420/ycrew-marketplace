import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Reveal, SkeletonList } from '@/components/motion';
import { FriendlyPage, NotificationBell, PageHeader, SegmentedTabs } from '@/components/friendly';
import { AreaChips } from '@/components/area-chips';
import { VoyageMap } from '@/components/voyage-map';
import { Button, Card, Pill } from '@/components/ui';
import { fetchCrewLocationPoints, type MapPoint } from '@/lib/locations';
import { useAuth } from '@/lib/auth';
import { sameArea } from '@/lib/areas';
import { positionLabel, statusLabel } from '@/lib/labels';
import { jobBucket } from '@/lib/status';
import { supabase } from '@/lib/supabase';

type OwnerJob = { id: string; title: string; role: string; status: string };

export default function OwnerHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, signOut } = useAuth();
  const uid = session!.user.id;

  const [jobs, setJobs] = useState<OwnerJob[]>([]);
  const [crewPoints, setCrewPoints] = useState<MapPoint[]>([]);
  const [selectedCrew, setSelectedCrew] = useState<MapPoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('Active');
  const [area, setArea] = useState<string | null>(null);
  const areaCrew = useMemo(
    () => (area ? crewPoints.filter((p) => sameArea(p.area, area)) : crewPoints),
    [crewPoints, area],
  );
  // Crew points fall back to the port as subtitle when no role is set; don't show it twice.
  const roleOf = (p: MapPoint) => (p.subtitle && p.subtitle !== p.place ? positionLabel(t, p.subtitle) : '');
  const shownCrew = areaCrew.find((p) => p.id === selectedCrew?.id) ?? areaCrew[0] ?? null;
  const bucket = tab === 'Archived' ? 'archived' : 'active';
  const visibleJobs = jobs.filter((j) => jobBucket(j.status) === bucket);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: members }, sharedCrew] = await Promise.all([
      supabase.from('owner_org_members').select('org_id').eq('user_id', uid),
      fetchCrewLocationPoints(),
    ]);
    const orgIds = (members ?? []).map((m) => m.org_id);
    if (orgIds.length) {
      const { data } = await supabase
        .from('jobs')
        .select('id, title, role, status')
        .in('owner_org_id', orgIds)
        .order('created_at', { ascending: false });
      setJobs(data ?? []);
    } else {
      setJobs([]);
    }
    setCrewPoints(sharedCrew);
    setSelectedCrew((current) => current ?? sharedCrew[0] ?? null);
    setLoading(false);
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const topic = `owner-voyage-desk-${uid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(topic)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crew_locations' }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  return (
    <FriendlyPage activeTab="trips">
      <PageHeader
        title={t('owner.voyageDesk')}
        right={
          <View className="flex-row items-center gap-4">
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await signOut();
                router.replace('/');
              }}>
              <Text className="text-base text-[#5C6E7A]">{t('common.signOut')}</Text>
            </Pressable>
            <NotificationBell />
          </View>
        }
      />
      <SegmentedTabs
        tabs={[
          { key: 'Active', label: t('owner.active') },
          { key: 'Crew Map', label: t('owner.crewMap') },
          { key: 'Archived', label: t('owner.archived') },
        ]}
        active={tab}
        onChange={setTab}
      />
      <ScrollView
        className="flex-1 bg-[#F7F4ED]"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#0F766E" />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: insets.bottom + 28 }}>
        {tab === 'Crew Map' ? (
          <View>
            <Text className="mb-2 text-3xl font-semibold text-[#162B3A]">{t('owner.sharedCrew')}</Text>
            <Text className="mb-4 text-base leading-relaxed text-[#5C6E7A]">
              {t('owner.sharedCrewSub')}
            </Text>
            <AreaChips items={crewPoints} value={area} onChange={setArea} />
            <VoyageMap points={areaCrew} selectedId={shownCrew?.id} onSelect={setSelectedCrew} audience="owner" />
            <View className="-mt-12 rounded-[28px] bg-white p-5 shadow">
              <Text className="text-xl font-semibold text-[#162B3A]">
                {shownCrew?.title ?? t('owner.noSharedCrew')}
              </Text>
              <Text className="mt-1 text-base text-[#5C6E7A]">
                {shownCrew
                  ? [roleOf(shownCrew), shownCrew.place].filter(Boolean).join(' · ')
                  : t('owner.askCrew')}
              </Text>
            </View>
            {areaCrew.length > 1 ? (
              <View className="mt-5">
                <Text className="mb-2 text-xs uppercase text-[#5C6E7A]">
                  {area ? t('areas.crewIn', { area, count: areaCrew.length }) : t('areas.crewAll', { count: areaCrew.length })}
                </Text>
                {areaCrew.map((p) => (
                  <Pressable
                    accessibilityRole="button"
                    key={p.id}
                    testID="area-crew"
                    onPress={() => setSelectedCrew(p)}
                    className="mb-2 flex-row items-center justify-between rounded-2xl border px-4 py-3"
                    style={{
                      borderColor: p.id === shownCrew?.id ? '#E66E3A' : '#E7DED1',
                      backgroundColor: '#FFFDF8',
                    }}>
                    <View className="flex-1 pr-3">
                      <Text className="text-base font-semibold text-[#162B3A]">{p.title}</Text>
                      {roleOf(p) ? <Text className="text-sm text-[#5C6E7A]">{roleOf(p)}</Text> : null}
                    </View>
                    <Text className="text-sm text-[#5C6E7A]">{p.place}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {jobs.length === 0 && loading ? <SkeletonList /> : null}
        {tab === 'Active' && jobs.length === 0 && !loading ? (
          <View className="pt-16">
            <Text className="mb-6 text-4xl font-semibold leading-tight text-[#162B3A]">
              {t('owner.firstOffer')}
            </Text>
            <Benefit label={t('owner.benefitBroadcast')} text={t('owner.benefitBroadcastText')} />
            <Benefit label={t('owner.benefitRealtime')} text={t('owner.benefitRealtimeText')} />
            <Benefit label={t('owner.benefitPrivacy')} text={t('owner.benefitPrivacyText')} />
            <View className="mt-8 w-64">
              <Button
                testID="home-vessels"
                title={t('owner.registerVessel')}
                onPress={() => router.push('/vessel-edit')}
              />
              <Button title={t('owner.postJob')} variant="outline" onPress={() => router.push('/(owner)/post-job')} />
            </View>
          </View>
        ) : null}

        {tab === 'Archived' && visibleJobs.length === 0 && !loading ? (
          <Text className="text-lg text-[#5C6E7A]">{t('owner.archivedEmpty')}</Text>
        ) : null}

        {tab !== 'Crew Map' && visibleJobs.length > 0 ? (
          <View>
            {tab === 'Active' ? (
              <View className="mb-4 flex-row gap-3">
                <View className="flex-1">
                  <Button title={t('owner.postJob')} onPress={() => router.push('/(owner)/post-job')} />
                </View>
                <View className="flex-1">
                  <Button
                    testID="home-vessels"
                    title={t('owner.myVessels')}
                    variant="outline"
                    onPress={() => router.push('/boats')}
                  />
                </View>
              </View>
            ) : null}
            {visibleJobs.length > 0 ? (
              <Reveal>
                {visibleJobs.map((j) => (
              <Pressable accessibilityRole="button" key={j.id} onPress={() => router.push(`/(owner)/job/${j.id}`)}>
                <Card>
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 pr-3">
                      <Text className="text-2xl font-semibold text-[#162B3A]">{j.title}</Text>
                      <Text className="mt-1 text-base text-[#5C6E7A]">{j.role}</Text>
                    </View>
                    <Pill tone={j.status === 'OPEN' ? 'green' : 'muted'}>{statusLabel(t, j.status)}</Pill>
                  </View>
                  <Text className="mt-3 text-base font-semibold text-[#B45125]">{t('owner.viewCandidates')} {'>'}</Text>
                </Card>
              </Pressable>
            ))}
              </Reveal>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </FriendlyPage>
  );
}

function Benefit({ label, text }: { label: string; text: string }) {
  return (
    <View className="mb-4 rounded-2xl border border-white bg-white p-4 shadow-sm">
      <Text className="text-base font-semibold uppercase text-[#B45125]">{label}</Text>
      <Text className="mt-2 text-xl leading-snug text-[#162B3A]">{text}</Text>
    </View>
  );
}
