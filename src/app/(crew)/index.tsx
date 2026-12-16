import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Reveal, SkeletonList } from '@/components/motion';
import { FriendlyPage, NotificationBell } from '@/components/friendly';
import { AreaChips } from '@/components/area-chips';
import { ChipSelect, ToggleRow } from '@/components/inputs';
import { VoyageMap } from '@/components/voyage-map';
import { Button, Card, ErrorText, Field, Pill } from '@/components/ui';
import { operationLabel, positionLabel, reasonLabel, tierLabel, vesselTypeLabel } from '@/lib/labels';
import { POSITION_CODES, POSITION_TITLES, VESSEL_OPERATIONS, VESSEL_TYPES } from '@/lib/positions';
import { countryFromLabel, sameArea } from '@/lib/areas';
import { PORTS } from '@/lib/ports';
import { useAuth } from '@/lib/auth';
import { formatDate, todayIso } from '@/lib/dates';
import { certsNeedingAttention } from '@/lib/certs';
import { activeFilterCount, type ContractType, EMPTY_FILTERS, filterJobs, type JobFilters } from '@/lib/job-filter';
import { type JobExtras, loadJobExtras } from '@/lib/jobs';
import { fetchJobLocationPoints, fetchVesselPositionPoints, type MapPoint } from '@/lib/locations';
import { getRankedJobsForCrew, type RankedJob } from '@/lib/match-service';
import { supabase } from '@/lib/supabase';
import { parseAmount } from '@/lib/validate';

type BoardJob = RankedJob & Partial<JobExtras>;

export default function CrewHome() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session!.user.id;

  const [jobs, setJobs] = useState<BoardJob[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [myCerts, setMyCerts] = useState<string[]>([]);
  const [certAttention, setCertAttention] = useState(0);
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([]);
  const [selectedPoint, setSelectedPoint] = useState<MapPoint | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [applyFailed, setApplyFailed] = useState<string | null>(null);
  const [filters, setFilters] = useState<JobFilters>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [ranked, { data: apps }, { data: certs }, jobPoints, vesselPoints] = await Promise.all([
      getRankedJobsForCrew(uid),
      supabase.from('applications').select('job_id').eq('crew_user_id', uid),
      supabase.from('certifications').select('type, expiry_date').eq('crew_user_id', uid),
      fetchJobLocationPoints(),
      fetchVesselPositionPoints(),
    ]);
    const extras = await loadJobExtras(ranked.map((j) => j.id));

    // Only jobs whose employer gave a location are on the map; we never place
    // a job at an invented port. Every open job is still in the list below.
    const nextPoints = [...jobPoints.filter((p) => p.status === 'OPEN' || !p.status), ...vesselPoints];

    setJobs(ranked.map((j) => ({ ...j, ...extras.get(j.id) })));
    setApplied(new Set((apps ?? []).map((a) => a.job_id)));
    setMyCerts((certs ?? []).map((c) => c.type));
    setCertAttention(certsNeedingAttention(certs ?? [], todayIso()));
    setMapPoints(nextPoints);
    setSelectedPoint((current) => current ?? nextPoints[0] ?? null);
    setLoading(false);
  }, [uid]);

  // Reload when coming back (e.g. after applying from the detail page).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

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
  }, [load, uid]);

  const visible = useMemo(
    () =>
      filterJobs(jobs, filters, {
        today: todayIso(),
        certs: myCerts,
        areaOf: (label) => countryFromLabel(label, PORTS),
      }),
    [jobs, filters, myCerts],
  );
  const filterCount = activeFilterCount(filters);
  const searching = filterCount > 0 || filters.query.trim() !== '' || filters.area != null;
  // The country chips count jobs; the map shows only the chosen country.
  const jobAreas = useMemo(() => jobs.map((j) => ({ area: countryFromLabel(j.location, PORTS) })), [jobs]);
  const shownPoints = useMemo(
    () => (filters.area ? mapPoints.filter((p) => sameArea(p.area, filters.area)) : mapPoints),
    [mapPoints, filters.area],
  );
  const shownSelected = shownPoints.find((p) => p.id === selectedPoint?.id) ?? shownPoints[0] ?? null;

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

  const openJob = (id: string) => router.push(`/listing/${id}`);

  return (
    <FriendlyPage activeTab="browse">
      <ScrollView
        className="flex-1 bg-[#F7F4ED]"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#0F766E" />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View className="bg-[#F7F4ED] px-4" style={{ paddingTop: insets.top + 12 }}>
          <View className="mb-3 flex-row items-center gap-2">
            <View className="flex-1 flex-row items-center rounded-full border border-[#E7DED1] bg-white px-4">
              <Text className="mr-2 text-base text-[#5C6E7A]">⌕</Text>
              <TextInput
                testID="job-search"
                value={filters.query}
                onChangeText={(query) => setFilters((f) => ({ ...f, query }))}
                placeholder={t('search.placeholder')}
                accessibilityLabel={t('search.placeholder')}
                placeholderTextColor="#64748B"
                returnKeyType="search"
                className="flex-1 py-3 text-base text-[#162B3A]"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              testID="open-filters"
              onPress={() => setShowFilters(true)}
              className="flex-row items-center rounded-full border border-[#E7DED1] bg-white px-4 py-3">
              <Text className="text-base font-semibold text-[#162B3A]">{t('search.filters')}</Text>
              {filterCount ? (
                <View className="ml-2 h-5 min-w-5 items-center justify-center rounded-full bg-[#0F766E] px-1">
                  <Text className="text-xs font-bold text-white">{filterCount}</Text>
                </View>
              ) : null}
            </Pressable>
            <NotificationBell />
          </View>

          {certAttention > 0 ? (
            <Pressable
              testID="cert-attention"
              accessibilityRole="button"
              onPress={() => router.push('/profile')}
              className="mb-3 flex-row items-center rounded-2xl border border-[#F2C9A8] bg-[#FFF1E6] px-4 py-3 active:opacity-80">
              <Text className="mr-3 text-lg">⚠️</Text>
              <Text className="flex-1 text-sm font-semibold text-[#8A3B12]">
                {t('certStatus.banner', { count: certAttention })}
              </Text>
              <Text className="text-sm font-semibold text-[#B45125]">{t('certStatus.review')} ›</Text>
            </Pressable>
          ) : null}

          <View className="mb-3 flex-row">
            <MapButton
              title={view === 'map' ? t('crew.list') : t('crew.map')}
              onPress={() => setView(view === 'map' ? 'list' : 'map')}
            />
          </View>
          <AreaChips items={jobAreas} value={filters.area} onChange={(area) => setFilters((f) => ({ ...f, area }))} />

          {view === 'map' ? (
            <View>
              <VoyageMap points={shownPoints} selectedId={shownSelected?.id} onSelect={setSelectedPoint} />
              {shownSelected ? (
                <TripPreview
                  point={shownSelected}
                  job={jobs.find((job) => job.id === shownSelected.id)}
                  onOpen={openJob}
                />
              ) : null}
            </View>
          ) : null}
        </View>

        <View className="px-5 pt-6">
          <View className="mb-5">
            <Text className="text-3xl font-semibold text-[#162B3A]">
              {searching ? t('search.results', { count: visible.length }) : t('crew.availableRoles')}
            </Text>
            <Text className="mt-1 text-base text-[#5C6E7A]">{t('crew.boardSub')}</Text>
            {searching ? (
              <Pressable accessibilityRole="button" onPress={() => setFilters(EMPTY_FILTERS)} className="mt-2 self-start">
                <Text className="text-base font-semibold text-[#0F766E]">{t('search.clear')}</Text>
              </Pressable>
            ) : null}
          </View>

          {jobs.length === 0 && loading ? <SkeletonList /> : null}
          {jobs.length === 0 && !loading ? (
            <Card>
              <Text className="text-2xl text-[#162B3A]">{t('crew.noTrips')}</Text>
              <Text className="mt-2 text-base leading-relaxed text-[#5C6E7A]">{t('crew.noTripsSub')}</Text>
            </Card>
          ) : null}
          {jobs.length > 0 && visible.length === 0 ? (
            <Card>
              <Text className="text-xl text-[#162B3A]">{t('search.none')}</Text>
            </Card>
          ) : null}

          {visible.length > 0 ? (
            <Reveal>
              {visible.map((j) => (
            <Pressable
              // The whole card opens the job for pointer users; keyboard and screen-reader
              // users get Apply and Details as two separate buttons (no nested controls).
              accessible={false}
              key={j.id}
              testID="job-card"
              onPress={() => openJob(j.id)}>
              <Card>
                <View className="mb-2 flex-row items-start justify-between">
                  <View className="flex-1 pr-3">
                    <Text className="text-2xl font-semibold text-[#162B3A]">{j.title}</Text>
                    <Text className="text-base text-[#5C6E7A]">
                      {[positionLabel(t, j.role), j.employer].filter(Boolean).join(' · ')}
                    </Text>
                    {j.vessel ? (
                      <Text className="text-sm text-[#5C6E7A]">
                        ⛵{' '}
                        {[j.vessel, vesselTypeLabel(t, j.vessel_type), operationLabel(t, j.vessel_operation)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <Pill tone={j.score >= 75 ? 'green' : 'gold'}>
                    {j.score}% {tierLabel(t, j.score)}
                  </Pill>
                </View>
                <Text className="mb-2 text-sm text-[#5C6E7A]">
                  {[
                    j.location,
                    j.start_date ? t('job.startsOn', { date: formatDate(j.start_date, i18n.language) }) : null,
                    j.contract_type ? t(`job.contractType.${j.contract_type}`) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {j.day_rate ? (
                  <Text className="mb-2 text-base font-semibold text-[#0F766E]">
                    {j.currency} {j.day_rate}
                    {t('crew.perDay')}
                  </Text>
                ) : null}
                {j.reasons.slice(0, 3).map((r) => (
                  <Text key={r} className="text-sm leading-relaxed text-[#5C6E7A]">
                    • {reasonLabel(t, r)}
                  </Text>
                ))}
                <View className="mt-4 flex-row items-center justify-between">
                  {applied.has(j.id) ? (
                    <Pill tone="muted">{t('crew.applied')}</Pill>
                  ) : (
                    <View className="w-32">
                      <Button testID="apply" title={t('crew.apply')} onPress={() => apply(j.id)} />
                    </View>
                  )}
                  <Pressable accessibilityRole="button" onPress={() => openJob(j.id)} className="px-1 py-2">
                    <Text className="text-base font-semibold text-[#B45125]">{t('job.details')} ›</Text>
                  </Pressable>
                </View>
                {applyFailed === j.id ? <ErrorText>{t('common.saveFailed')}</ErrorText> : null}
              </Card>
            </Pressable>
          ))}
            </Reveal>
          ) : null}
        </View>
      </ScrollView>

      <FiltersSheet
        visible={showFilters}
        value={filters}
        onClose={() => setShowFilters(false)}
        onApply={(next) => {
          setFilters(next);
          setShowFilters(false);
        }}
      />
    </FriendlyPage>
  );
}

function FiltersSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: JobFilters;
  onClose: () => void;
  onApply: (f: JobFilters) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  const [rate, setRate] = useState(value.minDayRate != null ? String(value.minDayRate) : '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setDraft(value);
      setRate(value.minDayRate != null ? String(value.minDayRate) : '');
      setError(null);
    }
  }, [visible, value]);

  const done = () => {
    const parsed = parseAmount(rate);
    if (parsed === 'invalid') {
      setError(t('search.badRate'));
      return;
    }
    onApply({ ...draft, minDayRate: parsed });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/40">
        <View className="rounded-t-3xl bg-[#F7F4ED] px-5 pb-8 pt-5">
          <View className="mb-4 flex-row items-center justify-between">
            <Text className="text-2xl font-semibold text-[#162B3A]">{t('search.filters')}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} className="px-2 py-1">
              <Text className="text-base text-[#5C6E7A]">{t('picker.close')}</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
          <ChipSelect<string>
            label={t('search.position')}
            allowNone
            value={draft.position}
            onChange={(position) => setDraft((d) => ({ ...d, position }))}
            options={POSITION_CODES.map((c) => ({
              value: POSITION_TITLES[c],
              label: t(`positions.${c}`),
              testID: `filter-position-${c}`,
            }))}
          />
          <ChipSelect<string>
            label={t('search.vesselType')}
            allowNone
            value={draft.vesselType}
            onChange={(vesselType) => setDraft((d) => ({ ...d, vesselType }))}
            options={VESSEL_TYPES.map((v) => ({ value: v, label: vesselTypeLabel(t, v), testID: `filter-vessel-${v}` }))}
          />
          <ChipSelect<string>
            label={t('search.operation')}
            allowNone
            value={draft.operation}
            onChange={(operation) => setDraft((d) => ({ ...d, operation }))}
            options={VESSEL_OPERATIONS.map((o) => ({ value: o, label: t(`operations.${o}`), testID: `filter-operation-${o}` }))}
          />
          <ChipSelect<ContractType>
            label={t('job.contract')}
            allowNone
            value={draft.contract}
            onChange={(contract) => setDraft((d) => ({ ...d, contract }))}
            options={[
              { value: 'DAY', label: t('job.contractType.DAY') },
              { value: 'SEASONAL', label: t('job.contractType.SEASONAL') },
              { value: 'PERMANENT', label: t('job.contractType.PERMANENT') },
            ]}
          />
          <ChipSelect<string>
            label={t('search.startsWithin')}
            allowNone
            value={draft.startWithinDays != null ? String(draft.startWithinDays) : null}
            onChange={(v) => setDraft((d) => ({ ...d, startWithinDays: v ? Number(v) : null }))}
            options={[
              { value: '30', label: t('search.days', { count: 30 }) },
              { value: '90', label: t('search.days', { count: 90 }) },
              { value: '180', label: t('search.days', { count: 180 }) },
            ]}
          />
          <Field
            testID="filter-min-rate"
            label={t('search.minDayRate')}
            value={rate}
            onChangeText={setRate}
            keyboardType="decimal-pad"
          />
          <ToggleRow
            testID="filter-qualified"
            label={t('search.qualifiedOnly')}
            hint={t('search.qualifiedHint')}
            value={draft.qualifiedOnly}
            onChange={(qualifiedOnly) => setDraft((d) => ({ ...d, qualifiedOnly }))}
          />
          </ScrollView>
          <ErrorText>{error}</ErrorText>
          <Button testID="apply-filters" title={t('search.show')} onPress={done} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setDraft({ ...EMPTY_FILTERS, query: draft.query, area: draft.area });
              setRate('');
            }}
            className="items-center py-2">
            <Text className="text-base text-[#5C6E7A]">{t('search.reset')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function MapButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center rounded-full bg-white/95 px-5 py-2.5 shadow">
      <Text className="text-base font-semibold text-[#162B3A]">{title}</Text>
    </Pressable>
  );
}

function TripPreview({ point, job, onOpen }: { point: MapPoint; job?: BoardJob; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const body = (
    <View className="-mt-28 mx-4 rounded-[28px] border border-white/70 bg-white p-5 shadow-lg">
      <View className="mb-4 flex-row items-center">
        <View className="mr-3 h-9 w-9 rounded-full bg-[#F5A55A]" />
        <Text className="flex-1 text-xl font-semibold text-[#162B3A]">{point.title}</Text>
      </View>
      <View className="h-px bg-slate-200" />
      <View className="flex-row items-center justify-between py-3">
        <View className="flex-1 pr-3">
          {point.subtitle ? <Text className="text-xl text-[#162B3A]">{point.subtitle}</Text> : null}
          {job?.location ? <Text className="text-lg text-[#5C6E7A]">{job.location}</Text> : null}
        </View>
        <Text className="rounded-full bg-[#EAF5F3] px-3 py-1 text-sm font-semibold text-[#0F766E]">
          {point.kind === 'vessel' ? t('map.kindVessel') : t('map.kindJob')}
        </Text>
      </View>
      <Text className="text-center text-base text-[#5C6E7A]">{job ? `${t('job.details')} ›` : t('map.tapMarker')}</Text>
    </View>
  );
  return job ? <Pressable accessibilityRole="button" onPress={() => onOpen(job.id)}>{body}</Pressable> : body;
}
