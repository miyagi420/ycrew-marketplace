import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackHeader, FriendlyButton } from '@/components/friendly';
import { ChipSelect, PortPicker } from '@/components/inputs';
import { ErrorText, Field, FormNotReady, type LoadState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { buildLocationDraft, upsertVesselPosition } from '@/lib/locations';
import {
  feetFromMetres,
  isPresetVesselType,
  isVesselOperation,
  parseVessel,
  VESSEL_OPERATIONS,
  VESSEL_TYPES,
  type VesselOperation,
  vesselTypeKey,
} from '@/lib/positions';
import { supabase } from '@/lib/supabase';
import { ensureOwnerOrg, isCapacityError, loadVessel } from '@/lib/vessels';

const OTHER = '__other__';

/** Register a vessel, or edit/delete one (`?id=`). */
export default function VesselEdit() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session!.user.id;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;

  const [load, setLoad] = useState<LoadState>(editing ? 'loading' : 'ready');
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [typeChoice, setTypeChoice] = useState<string | null>(null);
  const [customType, setCustomType] = useState('');
  const [length, setLength] = useState('');
  const [unit, setUnit] = useState<'m' | 'ft'>('m');
  const [buildYear, setBuildYear] = useState('');
  const [maxCrew, setMaxCrew] = useState('');
  const [operation, setOperation] = useState<VesselOperation | null>(null);
  const [place, setPlace] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [hadPosition, setHadPosition] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoad('loading');
    loadVessel(id).then((d) => {
      if (!active) return;
      if (!d) {
        setLoad('failed');
        return;
      }
      const v = d.vessel;
      setName(v.name);
      if (isPresetVesselType(v.type)) setTypeChoice(v.type);
      else {
        setTypeChoice(OTHER);
        setCustomType(v.type);
      }
      setLength(v.length_m != null ? String(v.length_m) : '');
      setBuildYear(v.build_year != null ? String(v.build_year) : '');
      setMaxCrew(v.max_crew != null ? String(v.max_crew) : '');
      setOperation(isVesselOperation(v.operation) ? v.operation : null);
      setPlace(d.position?.label ?? v.homeport ?? '');
      if (d.position) {
        setLat(String(d.position.lat));
        setLng(String(d.position.lng));
        setHadPosition(true);
      }
      setLoad('ready');
    });
    return () => {
      active = false;
    };
  }, [id, attempt]);

  const switchUnit = (next: 'm' | 'ft') => {
    const n = Number(length.replace(',', '.'));
    if (length.trim() && Number.isFinite(n) && n > 0 && next !== unit) {
      setLength(String(next === 'ft' ? feetFromMetres(n) : Math.round((n / 3.28084) * 100) / 100));
    }
    setUnit(next);
  };

  const save = async () => {
    setError(null);
    const type = typeChoice === OTHER ? customType : (typeChoice ?? '');
    const parsed = parseVessel({ name, type, length, unit, buildYear, maxCrew }, new Date().getFullYear());
    if ('error' in parsed) {
      setError(t(`vesselForm.error.${parsed.error}`));
      return;
    }
    const location = buildLocationDraft(place, lat, lng);
    if (!location && (lat.trim() || lng.trim())) {
      setError(t('common.badCoords'));
      return;
    }
    setBusy(true);
    const fields = { ...parsed.ok, operation, homeport: place.trim() || null };
    let vesselId = id ?? null;
    if (editing) {
      const { error: err } = await supabase.from('vessels').update(fields).eq('id', id!);
      if (err) {
        setBusy(false);
        setError(isCapacityError(err) ? t('vesselForm.error.capacityBelowPlan') : t('common.saveFailed'));
        return;
      }
    } else {
      const orgId = await ensureOwnerOrg(uid, session!.user.user_metadata?.name as string | undefined);
      if (!orgId) {
        setBusy(false);
        setError(t('common.saveFailed'));
        return;
      }
      const { data, error: err } = await supabase
        .from('vessels')
        .insert({ owner_org_id: orgId, ...fields })
        .select('id')
        .single();
      if (err || !data) {
        setBusy(false);
        console.warn('add vessel failed', err?.message);
        setError(t('common.saveFailed'));
        return;
      }
      vesselId = data.id;
    }
    if (vesselId && location) await upsertVesselPosition(vesselId, location);
    else if (vesselId && hadPosition && !location) await supabase.from('vessel_positions').delete().eq('vessel_id', vesselId);
    setBusy(false);
    // New vessel: next step is its crew requirements.
    if (editing) router.back();
    else router.replace(`/vessel/${vesselId}`);
  };

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.from('vessels').delete().eq('id', id!);
    setBusy(false);
    if (err) {
      setError(t('common.saveFailed'));
      return;
    }
    router.replace('/boats');
  };

  const header = (
    <BackHeader onBack={() => router.back()} title={editing ? t('vesselForm.editTitle') : t('vesselForm.addTitle')} />
  );

  if (load !== 'ready') {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        {header}
        <View className="w-full max-w-[640px] self-center px-5">
          <FormNotReady state={load} onRetry={() => setAttempt((n) => n + 1)} />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      {header}
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled">
        <View className="w-full max-w-[640px] self-center">
          <Field testID="vessel-name" label={t('vesselForm.name')} value={name} onChangeText={setName} maxLength={120} />
          <ChipSelect<string>
            label={t('vesselForm.type')}
            value={typeChoice}
            onChange={setTypeChoice}
            options={[
              ...VESSEL_TYPES.map((v) => ({ value: v, label: t(vesselTypeKey(v)!), testID: `vessel-type-${v}` })),
              { value: OTHER, label: t('vesselForm.otherType'), testID: 'vessel-type-other' },
            ]}
          />
          {typeChoice === OTHER ? (
            <Field
              testID="vessel-custom-type"
              label={t('vesselForm.customType')}
              value={customType}
              onChangeText={setCustomType}
              maxLength={60}
              placeholder={t('vesselForm.customTypeHint')}
            />
          ) : null}
          <ChipSelect<VesselOperation>
            label={t('vesselForm.operation')}
            allowNone
            value={operation}
            onChange={setOperation}
            options={VESSEL_OPERATIONS.map((o) => ({ value: o, label: t(`operations.${o}`), testID: `vessel-operation-${o}` }))}
          />
          <Text className="-mt-2 mb-4 text-sm text-[#5C6E7A]">{t('vesselForm.operationHint')}</Text>
          <View className="flex-row items-end gap-3">
            <View className="flex-1">
              <Field
                testID="vessel-length"
                label={t('vesselForm.length')}
                value={length}
                onChangeText={setLength}
                keyboardType="decimal-pad"
              />
            </View>
            <ChipSelect<'m' | 'ft'>
              value={unit}
              onChange={(v) => v && switchUnit(v)}
              options={[
                { value: 'm', label: t('vesselForm.metres') },
                { value: 'ft', label: t('vesselForm.feet') },
              ]}
            />
          </View>
          <Field
            testID="vessel-year"
            label={t('vesselForm.buildYear')}
            value={buildYear}
            onChangeText={setBuildYear}
            keyboardType="number-pad"
            maxLength={4}
          />
          <Field
            testID="vessel-max-crew"
            label={t('vesselForm.maxCrew')}
            value={maxCrew}
            onChangeText={setMaxCrew}
            keyboardType="number-pad"
            placeholder={t('vesselForm.maxCrewHint')}
          />
          <PortPicker
            label={t('vesselForm.location')}
            hint={t('vesselForm.locationHint')}
            place={place}
            lat={lat}
            lng={lng}
            onChange={(n) => {
              setPlace(n.place);
              setLat(n.lat);
              setLng(n.lng);
            }}
          />

          <ErrorText>{error}</ErrorText>
          <FriendlyButton
            testID="save-vessel"
            title={busy ? t('common.loading') : editing ? t('vesselForm.save') : t('vesselForm.addAndContinue')}
            onPress={save}
            disabled={busy}
          />
          {editing ? (
            <Pressable testID="delete-vessel" onPress={remove} disabled={busy} className="mt-4 items-center py-2">
              <Text className="text-base text-red-600">
                {confirmDelete ? t('vesselForm.deleteConfirm') : t('vesselForm.delete')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
