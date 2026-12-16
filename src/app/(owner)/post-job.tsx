import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text } from 'react-native';

import { CertPicker } from '@/components/cert-picker';
import { ChipSelect, DateField, PortPicker } from '@/components/inputs';
import { Button, ErrorText, Field, FormNotReady, H1, type LoadState, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { normalizeCert, suggestedCerts } from '@/lib/certificates';
import { todayIso } from '@/lib/dates';
import type { ContractType } from '@/lib/job-filter';
import { buildLocationDraft, upsertJobLocation } from '@/lib/locations';
import {
  MAX_CUSTOM_TITLE,
  monthsFromYears,
  POSITION_CODES,
  type PositionCode,
  positionFromTitle,
  positionTitle,
  samePosition,
  yearsText,
} from '@/lib/positions';
import { supabase } from '@/lib/supabase';
import { isIsoDate, parseAmount } from '@/lib/validate';

const numText = (n: number | null | undefined) => (n == null ? '' : String(n));

export default function PostJob() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session!.user.id;
  const { id: editId, vessel: vesselParam, slot: slotParam } = useLocalSearchParams<{
    id?: string;
    vessel?: string;
    slot?: string;
  }>();
  const editing = !!editId;

  const [load, setLoad] = useState<LoadState>(editing ? 'loading' : 'ready');
  const [attempt, setAttempt] = useState(0);
  const [title, setTitle] = useState('');
  const [positionCode, setPositionCode] = useState<PositionCode | null>(null);
  const [customPosition, setCustomPosition] = useState('');
  const [contract, setContract] = useState<ContractType>('SEASONAL');
  const [startDate, setStartDate] = useState('');
  const [originalStart, setOriginalStart] = useState('');
  const [duration, setDuration] = useState('');
  const [minExp, setMinExp] = useState('');
  const [dayRate, setDayRate] = useState('');
  const [monthlyRate, setMonthlyRate] = useState('');
  const [certs, setCerts] = useState<string[]>([]);
  const [vesselId, setVesselId] = useState<string | null>(vesselParam ?? null);
  const [boats, setBoats] = useState<{ id: string; name: string }[]>([]);
  // null = not loaded: saving then would unlink the job from the crew plan.
  const [vesselSlots, setVesselSlots] = useState<{ id: string; position: string; custom_title: string | null }[] | null>([]);
  const [slotsAttempt, setSlotsAttempt] = useState(0);
  const [description, setDescription] = useState('');
  const [itinerary, setItinerary] = useState('');
  const [accommodation, setAccommodation] = useState('');
  const [place, setPlace] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [hadLocation, setHadLocation] = useState(false);
  const [status, setStatus] = useState<string>('DRAFT');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (editId) setLoad('loading');
    (async () => {
      const { data: members } = await supabase.from('owner_org_members').select('org_id').eq('user_id', uid);
      const orgIds = (members ?? []).map((m) => m.org_id);
      if (orgIds.length) {
        const { data } = await supabase.from('vessels').select('id, name').in('owner_org_id', orgIds).order('name');
        setBoats(data ?? []);
      }
      if (!editId) {
        // Opened from a vessel: start from its open position and its location.
        if (slotParam) {
          const { data: slot } = await supabase
            .from('vessel_crew_slots')
            .select('position, custom_title')
            .eq('id', slotParam)
            .maybeSingle();
          if (slot) {
            setPositionCode(slot.position as PositionCode);
            setCustomPosition(slot.custom_title ?? '');
          }
        }
        if (vesselParam) {
          const { data: pos } = await supabase
            .from('vessel_positions')
            .select('label, lat, lng')
            .eq('vessel_id', vesselParam)
            .maybeSingle();
          if (pos) {
            setPlace(pos.label ?? '');
            setLat(String(pos.lat));
            setLng(String(pos.lng));
          }
        }
        return;
      }
      const [{ data: job }, { data: loc, error: locError }] = await Promise.all([
        supabase.from('jobs').select('*').eq('id', editId).maybeSingle(),
        supabase.from('job_locations').select('label, lat, lng').eq('job_id', editId).maybeSingle(),
      ]);
      if (!active) return;
      if (!job || locError) {
        setLoad('failed');
        return;
      }
      setTitle(job.title);
      const pos = positionFromTitle(job.role);
      setPositionCode(pos.code);
      setCustomPosition(pos.custom);
      setContract(job.contract_type as ContractType);
      setStartDate(job.start_date);
      setOriginalStart(job.start_date);
      setDuration(numText(job.duration_days));
      setMinExp(yearsText(job.min_exp_months));
      setDayRate(numText(job.day_rate));
      setMonthlyRate(numText(job.monthly_rate));
      setCerts([...new Set((job.requires_cert_types ?? []).map(normalizeCert).filter(Boolean))]);
      setVesselId(job.vessel_id);
      setDescription(job.description ?? '');
      setItinerary(job.itinerary ?? '');
      setAccommodation(job.accommodation ?? '');
      setStatus(job.status);
      if (loc) {
        setPlace(loc.label);
        setLat(String(loc.lat));
        setLng(String(loc.lng));
        setHadLocation(true);
      }
      setLoad('ready');
    })();
    return () => {
      active = false;
    };
  }, [uid, editId, vesselParam, slotParam, attempt]);

  // The chosen vessel's crew requirements, so the vacancy links to its position.
  useEffect(() => {
    if (!vesselId) {
      setVesselSlots([]);
      return;
    }
    let active = true;
    setVesselSlots(null);
    supabase
      .from('vessel_crew_slots')
      .select('id, position, custom_title')
      .eq('vessel_id', vesselId)
      .then(({ data, error: slotsError }) => {
        if (active) setVesselSlots(slotsError ? null : (data ?? []));
      });
    return () => {
      active = false;
    };
  }, [vesselId, slotsAttempt]);

  const ensureOrg = async (): Promise<string | null> => {
    const { data: members } = await supabase
      .from('owner_org_members')
      .select('org_id')
      .eq('user_id', uid)
      .limit(1);
    if (members && members.length) return members[0].org_id;
    const orgName = (session!.user.user_metadata?.name as string | undefined)?.trim();
    const { data, error } = await supabase.rpc('create_owner_org', {
      p_name: orgName ? `${orgName}'s Fleet` : 'My Fleet',
      p_type: 'owner',
    });
    if (error) {
      console.warn('create org failed', error.message);
      setError(t('common.saveFailed'));
      return null;
    }
    return data.id;
  };

  /** publish: true = OPEN, false = DRAFT, null = keep the current status (editing). */
  const submit = async (publish: boolean | null) => {
    setError(null);
    const start = startDate.trim();
    const role = positionCode ? positionTitle(positionCode, customPosition) : '';
    if (!role || role.length > MAX_CUSTOM_TITLE || !start) {
      setError(t(positionCode === 'other' && !role ? 'owner.customPositionRequired' : 'owner.requiredJob'));
      return;
    }
    if (!vesselSlots) {
      setSlotsAttempt((n) => n + 1);
      setError(t('common.loadFailed'));
      return;
    }
    const vesselName = boats.find((b) => b.id === vesselId)?.name;
    const jobTitle = title.trim() || (vesselName ? `${role} · ${vesselName}` : role);
    const slot = positionCode
      ? vesselSlots.find((s) => samePosition(s, { position: positionCode, custom_title: customPosition }))
      : undefined;
    // A new or moved start date must be today or later; an unchanged one may have passed.
    if (!isIsoDate(start) || (start !== originalStart && start < todayIso())) {
      setError(t('owner.badDate'));
      return;
    }
    const exp = parseAmount(minExp);
    const rate = parseAmount(dayRate);
    const monthly = parseAmount(monthlyRate);
    const days = parseAmount(duration);
    if ([exp, rate, monthly, days].includes('invalid')) {
      setError(t('owner.badNumber'));
      return;
    }
    const location = buildLocationDraft(place, lat, lng);
    if (!location && (lat.trim() || lng.trim())) {
      setError(t('common.badCoords'));
      return;
    }
    setBusy(true);

    const fields = {
      title: jobTitle,
      role,
      contract_type: contract,
      start_date: start,
      duration_days: days == null ? null : Math.round(days as number),
      min_exp_months: exp == null ? null : monthsFromYears(exp as number),
      day_rate: rate as number | null,
      monthly_rate: monthly as number | null,
      requires_cert_types: certs,
      vessel_id: vesselId,
      crew_slot_id: slot?.id ?? null,
      description: description.trim() || null,
      itinerary: itinerary.trim() || null,
      accommodation: accommodation.trim() || null,
    };
    const statusPatch =
      publish === null
        ? {}
        : publish
          ? { status: 'OPEN' as const, ...(status !== 'OPEN' ? { posted_at: new Date().toISOString() } : {}) }
          : { status: 'DRAFT' as const, posted_at: null };

    let jobId = editId ?? null;
    if (editing) {
      const { error } = await supabase.from('jobs').update({ ...fields, ...statusPatch }).eq('id', editId);
      if (error) {
        setBusy(false);
        console.warn('edit job failed', error.message);
        setError(t('common.saveFailed'));
        return;
      }
    } else {
      const orgId = await ensureOrg();
      if (!orgId) {
        setBusy(false);
        return;
      }
      const { data: job, error } = await supabase
        .from('jobs')
        .insert({ owner_org_id: orgId, ...fields, ...statusPatch })
        .select('id')
        .single();
      if (error) {
        setBusy(false);
        console.warn('post job failed', error.message);
        setError(t('common.saveFailed'));
        return;
      }
      jobId = job.id;
    }

    if (jobId && location) await upsertJobLocation(jobId, location);
    else if (jobId && hadLocation && !location) await supabase.from('job_locations').delete().eq('job_id', jobId);
    setBusy(false);
    if (editing) router.back();
    else if (vesselParam) router.replace(`/vessel/${vesselParam}`);
    else router.replace('/(owner)');
  };

  const header = (
    <>
      <Pressable accessibilityRole="button" onPress={() => router.back()} className="mb-2 mt-2">
        <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
      </Pressable>
      <H1>{editing ? t('owner.editJob') : t('owner.postJob')}</H1>
    </>
  );

  if (load !== 'ready') {
    return (
      <Screen>
        {header}
        <FormNotReady state={load} onRetry={() => setAttempt((n) => n + 1)} />
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      <Text className="mb-5 text-sm text-slate-600">{t('owner.postJobSub')}</Text>

      <ChipSelect<PositionCode>
        label={t('owner.position')}
        value={positionCode}
        onChange={setPositionCode}
        options={[
          ...POSITION_CODES.map((c) => ({ value: c as PositionCode, label: t(`positions.${c}`), testID: `position-${c}` })),
          { value: 'other', label: t('positions.other'), testID: 'position-other' },
        ]}
      />
      {positionCode === 'other' ? (
        <Field
          testID="job-custom-position"
          label={t('owner.customPosition')}
          placeholder={t('vessel.customTitleHint')}
          value={customPosition}
          onChangeText={setCustomPosition}
          maxLength={MAX_CUSTOM_TITLE}
        />
      ) : null}
      <Field
        testID="job-title"
        label={t('owner.jobTitleOptional')}
        placeholder={t('owner.jobTitleHint')}
        value={title}
        onChangeText={setTitle}
      />
      <ChipSelect<ContractType>
        label={t('job.contract')}
        value={contract}
        onChange={(v) => v && setContract(v)}
        options={[
          { value: 'DAY', label: t('job.contractType.DAY') },
          { value: 'SEASONAL', label: t('job.contractType.SEASONAL') },
          { value: 'PERMANENT', label: t('job.contractType.PERMANENT') },
        ]}
      />
      <DateField
        testID="job-start"
        label={t('owner.startDate')}
        value={startDate}
        onChange={setStartDate}
        min={editing && originalStart < todayIso() ? undefined : todayIso()}
      />
      <Field label={t('owner.durationDays')} value={duration} onChangeText={setDuration} keyboardType="number-pad" />
      <Field
        testID="job-min-exp"
        label={t('owner.minExpYears')}
        value={minExp}
        onChangeText={setMinExp}
        keyboardType="decimal-pad"
        placeholder={t('owner.minExpHint')}
      />
      <Field label={t('owner.dayRate')} value={dayRate} onChangeText={setDayRate} keyboardType="decimal-pad" />
      <Field
        label={t('owner.monthlyRate')}
        value={monthlyRate}
        onChangeText={setMonthlyRate}
        keyboardType="decimal-pad"
      />
      <CertPicker
        label={t('owner.requiresCerts')}
        hint={t('owner.requiresCertsHint')}
        suggestedTitle={
          positionCode && (positionCode !== 'other' || customPosition.trim())
            ? t('certPicker.usualFor', {
                position: positionCode === 'other' ? customPosition.trim() : t(`positions.${positionCode}`),
              })
            : t('certPicker.usual')
        }
        suggested={suggestedCerts(positionCode)}
        value={certs}
        onChange={setCerts}
      />
      {boats.length ? (
        <ChipSelect<string>
          label={t('owner.vessel')}
          allowNone
          value={vesselId}
          onChange={setVesselId}
          options={boats.map((b) => ({ value: b.id, label: b.name }))}
        />
      ) : (
        <Pressable accessibilityRole="button" onPress={() => router.push('/boats')} className="mb-4">
          <Text className="text-sm text-blue-800">{t('owner.addBoatHint')}</Text>
        </Pressable>
      )}
      <Field
        testID="job-description"
        label={t('job.description')}
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={5}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
        placeholder={t('owner.descriptionHint')}
      />
      <Field
        label={t('job.itinerary')}
        value={itinerary}
        onChangeText={setItinerary}
        multiline
        style={{ minHeight: 70, textAlignVertical: 'top' }}
        placeholder={t('owner.itineraryHint')}
      />
      <Field label={t('job.accommodation')} value={accommodation} onChangeText={setAccommodation} />
      <PortPicker
        label={t('owner.mapLocation')}
        hint={t('owner.coordsNote')}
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
      {editing ? (
        <>
          <Button testID="save-job" title={t('owner.saveChanges')} onPress={() => submit(null)} loading={busy} />
          {status === 'DRAFT' ? (
            <Button title={t('owner.publishNow')} variant="outline" onPress={() => submit(true)} loading={busy} />
          ) : null}
        </>
      ) : (
        <>
          <Button testID="publish" title={t('owner.publishNow')} onPress={() => submit(true)} loading={busy} />
          <Button title={t('owner.saveDraft')} variant="outline" onPress={() => submit(false)} loading={busy} />
        </>
      )}
    </Screen>
  );
}
