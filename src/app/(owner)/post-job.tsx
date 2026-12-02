import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text } from 'react-native';

import { ChipSelect, DateField, PortPicker } from '@/components/inputs';
import { Button, ErrorText, Field, H1, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { todayIso } from '@/lib/dates';
import type { ContractType } from '@/lib/job-filter';
import { buildLocationDraft, upsertJobLocation } from '@/lib/locations';
import { supabase } from '@/lib/supabase';
import { isIsoDate, parseAmount } from '@/lib/validate';

const csv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);

const numText = (n: number | null | undefined) => (n == null ? '' : String(n));

export default function PostJob() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session!.user.id;
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const editing = !!editId;

  const [title, setTitle] = useState('');
  const [role, setRole] = useState('');
  const [contract, setContract] = useState<ContractType>('SEASONAL');
  const [startDate, setStartDate] = useState('');
  const [originalStart, setOriginalStart] = useState('');
  const [duration, setDuration] = useState('');
  const [minExp, setMinExp] = useState('');
  const [dayRate, setDayRate] = useState('');
  const [monthlyRate, setMonthlyRate] = useState('');
  const [certs, setCerts] = useState('');
  const [vesselId, setVesselId] = useState<string | null>(null);
  const [boats, setBoats] = useState<{ id: string; name: string }[]>([]);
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
    (async () => {
      const { data: members } = await supabase.from('owner_org_members').select('org_id').eq('user_id', uid);
      const orgIds = (members ?? []).map((m) => m.org_id);
      if (orgIds.length) {
        const { data } = await supabase.from('vessels').select('id, name').in('owner_org_id', orgIds).order('name');
        setBoats(data ?? []);
      }
      if (!editId) return;
      const [{ data: job }, { data: loc }] = await Promise.all([
        supabase.from('jobs').select('*').eq('id', editId).maybeSingle(),
        supabase.from('job_locations').select('label, lat, lng').eq('job_id', editId).maybeSingle(),
      ]);
      if (!job) return;
      setTitle(job.title);
      setRole(job.role);
      setContract(job.contract_type as ContractType);
      setStartDate(job.start_date);
      setOriginalStart(job.start_date);
      setDuration(numText(job.duration_days));
      setMinExp(numText(job.min_exp_months));
      setDayRate(numText(job.day_rate));
      setMonthlyRate(numText(job.monthly_rate));
      setCerts((job.requires_cert_types ?? []).join(', '));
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
    })();
  }, [uid, editId]);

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
    if (!title.trim() || !role.trim() || !start) {
      setError(t('owner.requiredJob'));
      return;
    }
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
      title: title.trim(),
      role: role.trim(),
      contract_type: contract,
      start_date: start,
      duration_days: days == null ? null : Math.round(days as number),
      min_exp_months: exp == null ? null : Math.round(exp as number),
      day_rate: rate as number | null,
      monthly_rate: monthly as number | null,
      requires_cert_types: csv(certs),
      vessel_id: vesselId,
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
    else router.replace('/(owner)');
  };

  return (
    <Screen>
      <Pressable onPress={() => router.back()} className="mb-2 mt-2">
        <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
      </Pressable>
      <H1>{editing ? t('owner.editJob') : t('owner.postJob')}</H1>
      <Text className="mb-5 text-sm text-slate-600">{t('owner.postJobSub')}</Text>

      <Field testID="job-title" label={t('owner.jobTitle')} value={title} onChangeText={setTitle} />
      <Field testID="job-role" label={t('owner.role')} value={role} onChangeText={setRole} />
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
      <Field label={t('owner.minExp')} value={minExp} onChangeText={setMinExp} keyboardType="number-pad" />
      <Field label={t('owner.dayRate')} value={dayRate} onChangeText={setDayRate} keyboardType="decimal-pad" />
      <Field
        label={t('owner.monthlyRate')}
        value={monthlyRate}
        onChangeText={setMonthlyRate}
        keyboardType="decimal-pad"
      />
      <Field
        label={t('owner.requiresCerts')}
        value={certs}
        onChangeText={setCerts}
        autoCapitalize="characters"
        placeholder="STCW, ENG1"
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
        <Pressable onPress={() => router.push('/boats')} className="mb-4">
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
