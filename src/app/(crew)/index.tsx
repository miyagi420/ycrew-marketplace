import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FriendlyPage } from '@/components/friendly';
import { VoyageMap } from '@/components/voyage-map';
import { Button, Card, ErrorText, Pill } from '@/components/ui';
import { reasonLabel, tierLabel } from '@/lib/labels';
import { useAuth } from '@/lib/auth';
import {
  fetchJobLocationPoints,
  fetchVesselPositionPoints,
  type MapPoint,
} from '@/lib/locations';
import { getRankedJobsForCrew, type RankedJob } from '@/lib/match-service';
import { supabase } from '@/lib/supabase';

export default function CrewHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session!.user.id;

  const [ranked, setRanked] = useState<RankedJob[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([]);
  const [selectedPoint, setSelectedPoint] = useState<MapPoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [applyFailed, setApplyFailed] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [jobs, { data: apps }, jobPoints, vesselPoints] = await Promise.all([
      getRankedJobsForCrew(uid),
      supabase.from('applications').select('job_id').eq('crew_user_id', uid),
      fetchJobLocationPoints(),
      fetchVesselPositionPoints(),
    ]);

    // Only jobs whose employer gave a location are on the map; we never place
    // a job at an invented port. Every open job is still in the list below.
    const nextPoints = [...jobPoints, ...vesselPoints];

    setRanked(jobs);
    setApplied(new Set((apps ?? []).map((a) => a.job_id)));
    setMapPoints(nextPoints);
    setSelectedPoint((current) => current ?? nextPoints[0] ?? null);
    setLoading(false);
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const topic = `browse-map-locations-${uid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(topic)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_locations' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vessel_positions' }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const apply = async (jobId: string) => {
    setApplyFailed(null);
    const { error } = await supabase.from('applications').insert({ job_id: jobId, crew_user_id: uid });
    // 23505 = already applied (e.g. from another device): show it as applied.
    if (!error || error.code === '23505') setApplied((prev) => new Set(prev).add(jobId));
    else {
      console.warn('apply failed', error.message);
      setApplyFailed(jobId);
    }
  };

  return (
    <FriendlyPage activeTab="browse">
      <ScrollView
        className="flex-1 bg-[#F7F4ED]"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#0F766E" />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View className="bg-[#F7F4ED] px-4 pt-5">
          <View className="absolute left-6 right-6 top-8 z-10 flex-row justify-between">
            <MapButton title={view === 'map' ? t('crew.list') : t('crew.map')} icon="☰" onPress={() => setView(view === 'map' ? 'list' : 'map')} />
          </View>

          {view === 'map' ? (
            <View className="pt-16">
              <VoyageMap points={mapPoints} selectedId={selectedPoint?.id} onSelect={setSelectedPoint} />
              {selectedPoint ? (
                <TripPreview
                  point={selectedPoint}
                  job={ranked.find((job) => job.id === selectedPoint.id)}
                />
              ) : null}
            </View>
          ) : (
            <View className="pt-24">
              <Text className="px-2 text-4xl font-semibold text-[#162B3A]">{t('crew.openVoyages')}</Text>
              <Text className="px-2 pb-4 pt-2 text-base text-[#5C6E7A]">
                {t('crew.openVoyagesSub')}
              </Text>
            </View>
          )}
        </View>

        <View className="px-5 pt-6">
          <View className="mb-5 flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-3xl font-semibold text-[#162B3A]">
                {view === 'map' ? t('crew.voyageBoard') : t('crew.availableRoles')}
              </Text>
              <Text className="mt-1 text-base text-[#5C6E7A]">
                {t('crew.boardSub')}
              </Text>
            </View>
            <Pressable onPress={() => router.push('/(crew)/profile')} testID="nav-profile">
              <Text className="text-base font-semibold text-[#E66E3A]">{t('crew.profile')}</Text>
            </Pressable>
          </View>

          {ranked.length === 0 && !loading ? (
            <Card>
              <Text className="text-2xl text-[#162B3A]">{t('crew.noTrips')}</Text>
              <Text className="mt-2 text-base leading-relaxed text-[#5C6E7A]">
                {t('crew.noTripsSub')}
              </Text>
            </Card>
          ) : null}

          {ranked.map((j) => (
            <Card key={j.id} testID="job-card">
              <View className="mb-2 flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-2xl font-semibold text-[#162B3A]">{j.title}</Text>
                  <Text className="text-base text-[#5C6E7A]">{j.role}</Text>
                </View>
                <Pill tone={j.score >= 75 ? 'green' : 'gold'}>
                  {j.score}% {tierLabel(t, j.score)}
                </Pill>
              </View>
              {j.day_rate ? (
                <Text className="mb-2 text-base font-semibold text-[#0F766E]">
                  {j.currency} {j.day_rate}{t('crew.perDay')}
                </Text>
              ) : null}
              {j.reasons.slice(0, 3).map((r) => (
                <Text key={r} className="text-sm leading-relaxed text-[#5C6E7A]">
                  • {reasonLabel(t, r)}
                </Text>
              ))}
              <View className="mt-4">
                {applied.has(j.id) ? (
                  <Pill tone="muted">{t('crew.applied')}</Pill>
                ) : (
                  <Button testID="apply" title={t('crew.apply')} onPress={() => apply(j.id)} />
                )}
                {applyFailed === j.id ? <ErrorText>{t('common.saveFailed')}</ErrorText> : null}
              </View>
            </Card>
          ))}
        </View>
      </ScrollView>
    </FriendlyPage>
  );
}

function MapButton({ title, icon, onPress }: { title: string; icon: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center rounded-full bg-white/95 px-6 py-3 shadow">
      <Text className="mr-3 text-xl text-[#162B3A]">{icon}</Text>
      <Text className="text-lg font-semibold text-[#162B3A]">{title}</Text>
    </Pressable>
  );
}

function TripPreview({ point, job }: { point: MapPoint; job?: RankedJob }) {
  const { t } = useTranslation();
  return (
    <View className="-mt-28 mx-4 rounded-[28px] border border-white/70 bg-white p-5 shadow-lg">
      <View className="mb-4 flex-row items-center">
        <View className="mr-3 h-9 w-9 rounded-full bg-[#F5A55A]" />
        <Text className="flex-1 text-xl font-semibold text-[#162B3A]">{point.title}</Text>
      </View>
      <View className="h-px bg-slate-200" />
      <View className="flex-row items-center justify-between py-3">
        <View className="flex-1 flex-row items-center pr-3">
          <Text className="mr-4 text-2xl text-[#0F766E]">▶</Text>
          <View className="flex-1">
            {point.subtitle ? (
              <Text className="text-xl text-[#162B3A]">{point.subtitle}</Text>
            ) : null}
            {job ? <Text className="text-lg text-[#5C6E7A]">{job.role}</Text> : null}
          </View>
        </View>
        <Text className="rounded-full bg-[#EAF5F3] px-3 py-1 text-sm font-semibold text-[#0F766E]">
          {point.kind === 'vessel' ? t('map.kindVessel') : t('map.kindJob')}
        </Text>
      </View>
      <Text className="text-center text-base text-slate-400">{t('map.tapMarker')}</Text>
    </View>
  );
}
