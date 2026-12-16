import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SkeletonList } from '@/components/motion';
import { BackHeader, FriendlyButton } from '@/components/friendly';
import { ChipSelect } from '@/components/inputs';
import { Card, ErrorText, Field, Pill } from '@/components/ui';
import { statusLabel, operationLabel, vesselTypeLabel } from '@/lib/labels';
import {
  checkSlots,
  crewSummary,
  type CrewSlot,
  formatLength,
  MAX_CUSTOM_TITLE,
  openCount,
  POSITION_CODES,
  type PositionCode,
  samePosition,
} from '@/lib/positions';
import { useRoleTheme } from '@/lib/theme';
import { isCapacityError, loadVessel, saveSlots, type VesselDetail } from '@/lib/vessels';

const slotKey = (s: CrewSlot, i: number) => s.id ?? `new-${i}`;

/** One vessel: details, crew requirements (needed / on board / open) and its vacancies. */
export default function VesselScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useRoleTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [detail, setDetail] = useState<VesselDetail | null | undefined>(undefined);
  const [draft, setDraft] = useState<CrewSlot[]>([]);
  const [addCode, setAddCode] = useState<PositionCode | null>(null);
  const [addCustom, setAddCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const d = await loadVessel(id);
    setDetail(d);
    setDraft(
      (d?.slots ?? []).map((s) => ({
        id: s.id,
        position: s.position,
        custom_title: s.custom_title,
        required: s.required,
        onboard: s.onboard,
      })),
    );
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const label = (s: Pick<CrewSlot, 'position' | 'custom_title'>) =>
    s.position === 'other' ? (s.custom_title ?? '') : t(`positions.${s.position}`);

  const dirty = useMemo(() => {
    const savedSlots = detail?.slots ?? [];
    if (savedSlots.length !== draft.length) return true;
    return draft.some((d) => {
      const s = savedSlots.find((x) => x.id === d.id);
      return !s || s.required !== d.required || s.onboard !== d.onboard;
    });
  }, [detail, draft]);

  if (detail === undefined) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <View className="px-5 pt-6">
          <SkeletonList count={2} />
        </View>
      </View>
    );
  }
  if (detail === null) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <Text className="px-6 pt-10 text-lg text-[#5C6E7A]">{t('vessel.notFound')}</Text>
      </View>
    );
  }

  const { vessel, jobs } = detail;
  const summary = crewSummary(draft, vessel.max_crew);

  const update = (index: number, patch: Partial<CrewSlot>) => {
    setSaved(false);
    setDraft((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const addPosition = () => {
    setError(null);
    if (!addCode) return;
    const next: CrewSlot = {
      position: addCode,
      custom_title: addCode === 'other' ? addCustom.trim().replace(/\s+/g, ' ') : null,
      required: 1,
      onboard: 0,
    };
    if (addCode === 'other' && !next.custom_title) {
      setError(t('vessel.error.customTitle'));
      return;
    }
    if (draft.some((s) => samePosition(s, next))) {
      setError(t('vessel.error.duplicate'));
      return;
    }
    setSaved(false);
    setDraft((prev) => [...prev, next]);
    setAddCode(null);
    setAddCustom('');
  };

  const save = async () => {
    setError(null);
    const problem = checkSlots(draft, vessel.max_crew);
    if (problem) {
      setError(t(`vessel.error.${problem}`, { max: vessel.max_crew }));
      return;
    }
    setBusy(true);
    const { error: err } = await saveSlots(vessel.id, draft, detail.slots);
    setBusy(false);
    if (err) {
      console.warn('save crew requirements failed', err.message);
      setError(isCapacityError(err) ? t('vessel.error.overCapacity', { max: vessel.max_crew }) : t('common.saveFailed'));
      await load();
      return;
    }
    setSaved(true);
    await load();
  };

  const liveFor = (slotId?: string) => jobs.filter((j) => j.crew_slot_id === slotId && j.status === 'OPEN');
  const used = new Set(draft.filter((s) => s.position !== 'other').map((s) => s.position));

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader
        onBack={() => router.back()}
        title={vessel.name}
        right={
          <Pressable accessibilityRole="button" testID="edit-vessel" onPress={() => router.push(`/vessel-edit?id=${vessel.id}`)} className="px-2 py-1">
            <Text className="text-base font-semibold" style={{ color: theme.accent }}>
              {t('vessel.edit')}
            </Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-[720px] self-center">
          <Text className="text-base text-[#5C6E7A]">
            {[
              vesselTypeLabel(t, vessel.type),
              operationLabel(t, vessel.operation),
              vessel.length_m ? formatLength(vessel.length_m) : null,
              vessel.build_year ? t('vessel.built', { year: vessel.build_year }) : null,
              vessel.homeport,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>

          {/* Crew numbers ------------------------------------------------------ */}
          <View className="mt-4 flex-row flex-wrap gap-3">
            <Stat testID="stat-required" label={t('vessel.needed')} value={summary.required} />
            <Stat testID="stat-onboard" label={t('vessel.onboard')} value={summary.onboard} />
            <Stat testID="stat-open" label={t('vessel.open')} value={summary.open} accent={summary.open > 0} />
            <Stat
              testID="stat-capacity"
              label={t('vessel.capacity')}
              value={vessel.max_crew != null ? `${summary.onboard}/${vessel.max_crew}` : '—'}
              hint={
                summary.berthsFree != null ? t('vessel.berthsFree', { count: summary.berthsFree }) : t('vessel.noCapacity')
              }
            />
          </View>
          {summary.overCapacity ? (
            <Text className="mt-2 text-sm text-red-700">{t('vessel.error.overCapacity', { max: vessel.max_crew })}</Text>
          ) : null}

          {/* Crew requirements ------------------------------------------------- */}
          <Text className="mb-2 mt-6 text-xl font-semibold text-[#162B3A]">{t('vessel.requirements')}</Text>
          <Text className="mb-3 text-base text-[#5C6E7A]">{t('vessel.requirementsSub')}</Text>
          <Card>
            {draft.length === 0 ? <Text className="text-base text-[#5C6E7A]">{t('vessel.noRequirements')}</Text> : null}
            {draft.map((s, i) => (
              <View
                key={slotKey(s, i)}
                testID="crew-slot"
                className="flex-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#F0E9DD] py-3">
                <View className="min-w-[140px] flex-1">
                  <Text className="text-lg font-semibold text-[#162B3A]">{label(s)}</Text>
                  <Text className={`text-sm ${openCount(s) ? 'text-[#B45125]' : 'text-[#0F766E]'}`}>
                    {openCount(s) ? t('vessel.openCount', { count: openCount(s) }) : t('vessel.filled')}
                  </Text>
                </View>
                <Stepper
                  testID={`needed-${i}`}
                  label={t('vessel.needed')}
                  value={s.required}
                  onChange={(required) => update(i, { required })}
                />
                <Stepper
                  testID={`onboard-${i}`}
                  label={t('vessel.onboard')}
                  value={s.onboard}
                  onChange={(onboard) => update(i, { onboard })}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('vessel.removePosition', { position: label(s) })}
                  onPress={() => {
                    setSaved(false);
                    setDraft((prev) => prev.filter((_, j) => j !== i));
                  }}
                  hitSlop={8}>
                  <Text className="text-base text-red-700">{t('vessel.remove')}</Text>
                </Pressable>
              </View>
            ))}

            <View className="mt-4">
              <ChipSelect<PositionCode>
                label={t('vessel.addPosition')}
                allowNone
                value={addCode}
                onChange={setAddCode}
                options={[
                  ...POSITION_CODES.filter((c) => !used.has(c)).map((c) => ({
                    value: c as PositionCode,
                    label: t(`positions.${c}`),
                    testID: `add-position-${c}`,
                  })),
                  { value: 'other', label: t('positions.other'), testID: 'add-position-other' },
                ]}
              />
              {addCode === 'other' ? (
                <Field
                  testID="custom-position"
                  label={t('vessel.customTitle')}
                  placeholder={t('vessel.customTitleHint')}
                  value={addCustom}
                  onChangeText={setAddCustom}
                  maxLength={MAX_CUSTOM_TITLE}
                />
              ) : null}
              {addCode ? (
                <Pressable
                  accessibilityRole="button"
                  testID="add-position"
                  onPress={addPosition}
                  className="min-h-[44px] justify-center self-start rounded-full border px-4 py-2"
                  style={{ borderColor: theme.accent }}>
                  <Text className="font-semibold" style={{ color: theme.accent }}>
                    + {t('vessel.addThis', { position: addCode === 'other' ? addCustom || t('positions.other') : t(`positions.${addCode}`) })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
          <ErrorText>{error}</ErrorText>
          {saved && !dirty ? (
            <View className="mb-2">
              <Pill tone="green">{t('vessel.saved')}</Pill>
            </View>
          ) : null}
          <FriendlyButton
            testID="save-requirements"
            title={busy ? t('common.loading') : t('vessel.saveRequirements')}
            onPress={save}
            disabled={busy || !dirty}
          />

          {/* Vacancies ---------------------------------------------------------- */}
          <Text className="mb-2 mt-8 text-xl font-semibold text-[#162B3A]">{t('vessel.vacancies')}</Text>
          <Text className="mb-3 text-base text-[#5C6E7A]">{t('vessel.vacanciesSub')}</Text>
          {dirty ? <Text className="mb-3 text-sm text-[#B45125]">{t('vessel.saveFirst')}</Text> : null}
          {detail.slots.filter((s) => openCount(s) > 0).map((s) => {
            const live = liveFor(s.id);
            return (
              <Card key={s.id} testID="open-position">
                <View className="flex-row flex-wrap items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="text-lg font-semibold text-[#162B3A]">{label(s)}</Text>
                    <Text className="text-sm text-[#5C6E7A]">{t('vessel.openCount', { count: openCount(s) })}</Text>
                  </View>
                  {live.length ? (
                    <Pressable accessibilityRole="button" onPress={() => router.push(`/job/${live[0].id}`)}>
                      <Text className="text-base font-semibold" style={{ color: theme.accent }}>
                        {t('vessel.liveVacancy', { count: live[0].applicants })} ›
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      testID="publish-vacancy"
                      disabled={dirty}
                      onPress={() => router.push(`/post-job?vessel=${vessel.id}&slot=${s.id}`)}
                      className={`rounded-xl px-4 py-2 ${dirty ? 'opacity-40' : ''}`}
                      style={{ backgroundColor: theme.primary }}>
                      <Text className="font-semibold" style={{ color: theme.onPrimary }}>
                        {t('vessel.publishVacancy')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          })}
          {detail.slots.length > 0 && detail.slots.every((s) => openCount(s) === 0) ? (
            <Text className="mb-3 text-base text-[#5C6E7A]">{t('vessel.allFilled')}</Text>
          ) : null}

          {jobs.length ? (
            <>
              <Text className="mb-2 mt-4 text-sm uppercase text-[#5C6E7A]">{t('vessel.allVacancies')}</Text>
              {jobs.map((j) => (
                <Pressable accessibilityRole="button" key={j.id} testID="vessel-job" onPress={() => router.push(`/job/${j.id}`)}>
                  <Card>
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="flex-1">
                        <Text className="text-lg font-semibold text-[#162B3A]">{j.title}</Text>
                        <Text className="text-sm text-[#5C6E7A]">{t('vessel.applicants', { count: j.applicants })}</Text>
                      </View>
                      <Pill tone={j.status === 'OPEN' ? 'green' : 'muted'}>{statusLabel(t, j.status)}</Pill>
                    </View>
                  </Card>
                </Pressable>
              ))}
            </>
          ) : null}
          <Pressable
            accessibilityRole="button"
            testID="publish-other-vacancy"
            onPress={() => router.push(`/post-job?vessel=${vessel.id}`)}
            className="mt-2 items-center py-3">
            <Text className="text-base font-semibold" style={{ color: theme.accent }}>
              + {t('vessel.publishOther')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({
  label,
  value,
  hint,
  accent,
  testID,
}: {
  label: string;
  value: number | string;
  hint?: string;
  accent?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} className="min-w-[130px] flex-1 rounded-2xl border border-[#E7DED1] bg-white px-4 py-3">
      <Text className="text-sm text-[#5C6E7A]">{label}</Text>
      <Text className={`text-3xl font-semibold ${accent ? 'text-[#B45125]' : 'text-[#162B3A]'}`}>{value}</Text>
      {hint ? <Text className="text-xs text-[#5C6E7A]">{hint}</Text> : null}
    </View>
  );
}

function Stepper({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  testID?: string;
}) {
  const btn = 'h-9 w-9 items-center justify-center rounded-full border border-[#D9CFC0] bg-[#FFFDF8]';
  return (
    <View className="items-center">
      <Text className="mb-1 text-xs text-[#5C6E7A]">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          testID={`${testID}-minus`}
          accessibilityLabel={`${label} −`}
          disabled={value <= 0}
          onPress={() => onChange(Math.max(value - 1, 0))}
          className={`${btn} ${value <= 0 ? 'opacity-40' : ''}`}>
          <Text className="text-lg text-[#162B3A]">−</Text>
        </Pressable>
        <Text testID={`${testID}-value`} className="w-7 text-center text-lg font-semibold text-[#162B3A]">
          {value}
        </Text>
        <Pressable
          accessibilityRole="button"
          testID={`${testID}-plus`}
          accessibilityLabel={`${label} +`}
          disabled={value >= 100}
          onPress={() => onChange(Math.min(value + 1, 100))}
          className={btn}>
          <Text className="text-lg text-[#162B3A]">+</Text>
        </Pressable>
      </View>
    </View>
  );
}
