import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { ChipSelect, DateField, PortPicker, ToggleRow } from '@/components/inputs';
import { Button, Card, ErrorText, Field, FormNotReady, H1, type LoadState, Pill, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { buildLocationDraft, removeCrewLocation, upsertCrewLocation } from '@/lib/locations';
import { supabase } from '@/lib/supabase';
import { certStatus } from '@/lib/certs';
import { openCv, pickAndUploadCv, removeCv } from '@/lib/cv';
import { CERT_CODES, normalizeCert, suggestedCerts } from '@/lib/certificates';
import { certLabel } from '@/lib/labels';
import { monthsFromYears, POSITION_CODES, POSITION_TITLES, positionFromTitle, yearsText } from '@/lib/positions';
import { formatDate, todayIso } from '@/lib/dates';
import { checkDateRange, isIsoDate, parseAmount } from '@/lib/validate';

const csv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export default function CrewProfile() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session!.user.id;

  const [load, setLoad] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [primaryRole, setPrimaryRole] = useState('');
  const [experience, setExperience] = useState('');
  const [homeport, setHomeport] = useState('');
  const [languages, setLanguages] = useState('');
  const [boatTypes, setBoatTypes] = useState('');
  const [minDayRate, setMinDayRate] = useState('');
  const [availFrom, setAvailFrom] = useState('');
  const [availTo, setAvailTo] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [locationLat, setLocationLat] = useState('');
  const [locationLng, setLocationLng] = useState('');
  // Sharing is opt-in.
  const [shareLocation, setShareLocation] = useState(false);
  const [certType, setCertType] = useState('');
  const [certExpiry, setCertExpiry] = useState('');
  const [showAllCerts, setShowAllCerts] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [certs, setCerts] = useState<{ id: string; type: string; expiry_date: string | null }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasCv, setHasCv] = useState(false);
  const [cvBusy, setCvBusy] = useState(false);
  const [cvMessage, setCvMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadCerts = async () => {
    const { data } = await supabase
      .from('certifications')
      .select('id, type, expiry_date')
      .eq('crew_user_id', uid)
      .order('type');
    setCerts(data ?? []);
  };

  useEffect(() => {
    let active = true;
    setLoad('loading');
    (async () => {
      const [{ data, error: profileError }, { data: location, error: locationError }] = await Promise.all([
        supabase.from('crew_profiles').select('*').eq('user_id', uid).maybeSingle(),
        supabase
          .from('crew_locations')
          .select('label, lat, lng, share_with_owners')
          .eq('crew_user_id', uid)
          .maybeSingle(),
      ]);
      if (!active) return;
      // Every crew account has a profile row, so "no row" is a failed read too.
      if (!data || profileError || locationError) {
        console.warn('load profile failed', (profileError ?? locationError)?.message);
        setLoad('failed');
        return;
      }
      setName(data.name ?? '');
      setBio(data.bio ?? '');
      setPrimaryRole(data.primary_role ?? '');
      setExperience(yearsText(data.experience_months));
      setHomeport(data.homeport ?? '');
      setLanguages((data.languages ?? []).join(', '));
      setBoatTypes((data.boat_types ?? []).join(', '));
      setMinDayRate(data.min_day_rate != null ? String(data.min_day_rate) : '');
      setAvailFrom(data.availability_start ?? '');
      setAvailTo(data.availability_end ?? '');
      setHasCv(!!data.cv_url);
      if (location) {
        setLocationLabel(location.label ?? '');
        setLocationLat(String(location.lat ?? ''));
        setLocationLng(String(location.lng ?? ''));
        setShareLocation(Boolean(location.share_with_owners));
      }
      setLoad('ready');
      await loadCerts();
    })();
    return () => {
      active = false;
    };
  }, [uid, attempt]);

  const save = async () => {
    setError(null);
    setSaved(false);
    const exp = parseAmount(experience);
    const rate = parseAmount(minDayRate);
    if (exp === 'invalid' || rate === 'invalid') {
      setError(t('crew.badNumber'));
      return;
    }
    const range = checkDateRange(availFrom, availTo);
    if (range) {
      setError(t(range === 'badDate' ? 'crew.badDate' : 'crew.endBeforeStart'));
      return;
    }
    const location = buildLocationDraft(locationLabel, locationLat, locationLng);
    if (!location && (locationLat.trim() || locationLng.trim())) {
      setError(t('common.badCoords'));
      return;
    }
    setBusy(true);
    const completeness = [name, primaryRole, experience, homeport, languages, boatTypes, bio].filter((v) =>
      v.trim(),
    ).length;
    const { error } = await supabase
      .from('crew_profiles')
      .update({
        name: name.trim(),
        bio: bio.trim() || null,
        primary_role: primaryRole,
        experience_months: exp == null ? 0 : monthsFromYears(exp),
        homeport: homeport || null,
        languages: csv(languages),
        boat_types: csv(boatTypes),
        min_day_rate: rate,
        availability_start: availFrom.trim() || null,
        availability_end: availTo.trim() || null,
        profile_completeness: Math.round((completeness / 7) * 100),
      })
      .eq('user_id', uid);
    const placeError = error
      ? null
      : (location ? await upsertCrewLocation(uid, location, shareLocation) : await removeCrewLocation(uid)).error;
    setBusy(false);
    if (error || placeError) {
      console.warn('save profile failed', (error ?? placeError)?.message);
      setError(t('common.saveFailed'));
    } else setSaved(true);
  };

  const uploadCv = async () => {
    setCvMessage(null);
    setCvBusy(true);
    const result = await pickAndUploadCv(uid);
    setCvBusy(false);
    if (result === 'cancelled') return;
    if (result === 'ok') {
      setHasCv(true);
      setCvMessage({ ok: true, text: t('cv.uploaded') });
    } else setCvMessage({ ok: false, text: t(`cv.error.${result}`) });
  };

  const deleteCv = async () => {
    setCvMessage(null);
    setCvBusy(true);
    const ok = await removeCv(uid);
    setCvBusy(false);
    if (ok) setHasCv(false);
    else setCvMessage({ ok: false, text: t('common.saveFailed') });
  };

  const viewCv = async () => {
    setCvMessage(null);
    if (!(await openCv(uid))) setCvMessage({ ok: false, text: t('cv.openFailed') });
  };

  const addCert = async () => {
    setCertError(null);
    const type = normalizeCert(certType);
    if (!type) return;
    const expiry = certExpiry.trim();
    if (expiry && !isIsoDate(expiry)) {
      setCertError(t('crew.badDate'));
      return;
    }
    setCertType('');
    setCertExpiry('');
    if (certs.some((c) => c.type === type)) return;
    const { error: err } = await supabase
      .from('certifications')
      .insert({ crew_user_id: uid, type, expiry_date: expiry || null });
    if (err) {
      console.warn('add cert failed', err.message);
      setCertError(t('common.saveFailed'));
    }
    await loadCerts();
  };

  const removeCert = async (id: string) => {
    await supabase.from('certifications').delete().eq('id', id);
    await loadCerts();
  };

  const header = (
    <>
      <Pressable accessibilityRole="button" onPress={() => router.back()} className="mb-2 mt-2">
        <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
      </Pressable>
      <H1>{t('crew.profileTitle')}</H1>
      <View className="h-3" />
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

      <Field testID="profile-name" label={t('crew.name')} value={name} onChangeText={setName} />
      <Field testID="primary-role" label={t('crew.primaryRole')} value={primaryRole} onChangeText={setPrimaryRole} />
      <ChipSelect<string>
        value={POSITION_CODES.map((c) => POSITION_TITLES[c]).find((p) => p.toLowerCase() === primaryRole.trim().toLowerCase()) ?? null}
        onChange={(v) => v && setPrimaryRole(v)}
        options={POSITION_CODES.map((c) => ({ value: POSITION_TITLES[c], label: t(`positions.${c}`) }))}
      />
      <Field
        testID="experience"
        label={t('crew.experienceYears')}
        value={experience}
        onChangeText={setExperience}
        keyboardType="decimal-pad"
        placeholder={t('owner.minExpHint')}
      />
      <Field label={t('crew.homeport')} value={homeport} onChangeText={setHomeport} />
      <Field label={t('crew.languagesCsv')} value={languages} onChangeText={setLanguages} />
      <Field label={t('crew.boatTypesCsv')} value={boatTypes} onChangeText={setBoatTypes} />
      <Field label={t('crew.minDayRate')} value={minDayRate} onChangeText={setMinDayRate} keyboardType="decimal-pad" />
      <DateField label={t('crew.availFrom')} value={availFrom} onChange={setAvailFrom} />
      <DateField label={t('crew.availTo')} value={availTo} onChange={setAvailTo} min={availFrom || undefined} />
      <Field
        testID="profile-bio"
        label={t('crew.bio')}
        value={bio}
        onChangeText={setBio}
        multiline
        style={{ minHeight: 100, textAlignVertical: 'top' }}
        placeholder={t('crew.bioHint')}
        maxLength={1000}
      />

      <Text className="mb-2 mt-4 text-xs uppercase text-slate-600">{t('crew.locationSharing')}</Text>
      <Card>
        <Text className="mb-3 text-base leading-relaxed text-slate-600">{t('crew.locationSharingDesc')}</Text>
        <PortPicker
          label={t('crew.currentPort')}
          place={locationLabel}
          lat={locationLat}
          lng={locationLng}
          onChange={(n) => {
            setLocationLabel(n.place);
            setLocationLat(n.lat);
            setLocationLng(n.lng);
          }}
        />
        <ToggleRow
          testID="share-location"
          label={t('crew.shareWithOwners')}
          value={shareLocation}
          onChange={setShareLocation}
        />
      </Card>

      <ErrorText>{error}</ErrorText>
      {saved ? (
        <View className="mb-3">
          <Pill tone="green">{t('crew.saved')}</Pill>
        </View>
      ) : null}
      <Button testID="save-profile" title={t('crew.save')} onPress={save} loading={busy} />

      <Text className="mb-2 mt-4 text-xs uppercase text-slate-600">{t('cv.title')}</Text>
      <Card testID="cv-card">
        <Text className="mb-3 text-base leading-relaxed text-slate-600">{t('cv.sub')}</Text>
        <View className="mb-3 flex-row">
          <Pill tone={hasCv ? 'green' : 'muted'}>{hasCv ? t('cv.onFile') : t('cv.none')}</Pill>
        </View>
        {cvMessage ? (
          cvMessage.ok ? (
            <Text className="mb-2 text-sm text-[#0F766E]">{cvMessage.text}</Text>
          ) : (
            <ErrorText>{cvMessage.text}</ErrorText>
          )
        ) : null}
        <Button
          testID="upload-cv"
          title={hasCv ? t('cv.replace') : t('cv.upload')}
          variant={hasCv ? 'outline' : 'primary'}
          onPress={uploadCv}
          loading={cvBusy}
        />
        {hasCv ? (
          <View className="flex-row justify-center gap-6">
            <Pressable accessibilityRole="button" testID="view-cv" onPress={viewCv} className="py-2">
              <Text className="text-base font-semibold text-blue-800">{t('cv.view')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" testID="remove-cv" onPress={deleteCv} className="py-2">
              <Text className="text-base text-red-700">{t('cv.remove')}</Text>
            </Pressable>
          </View>
        ) : null}
      </Card>

      <Text className="mb-2 mt-4 text-xs uppercase text-slate-600">{t('crew.certs')}</Text>
      <Card>
        {certs.length === 0 ? (
          <Text className="text-sm text-slate-500">—</Text>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {certs.map((c) => {
              const status = certStatus(c.expiry_date, todayIso());
              const label = status === 'none' ? '' : ` · ${t(`certStatus.${status}`)}`;
              return (
                <Pressable
                  accessibilityRole="button"
                  key={c.id}
                  testID="cert-pill"
                  accessibilityLabel={t('crew.removeCert', { cert: c.type })}
                  onPress={() => removeCert(c.id)}>
                  <Pill
                    tone={
                      status === 'expired'
                        ? 'red'
                        : status === 'expiring'
                          ? 'gold'
                          : status === 'valid'
                            ? 'green'
                            : 'muted'
                    }>
                    {`${certLabel(t, c.type)}${c.expiry_date ? ` · ${formatDate(c.expiry_date, i18n.language)}` : ''}${label}  ×`}
                  </Pill>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>
      <ChipSelect<string>
        label={t('certPicker.pickHint')}
        value={normalizeCert(certType) || null}
        onChange={(v) => setCertType(v ?? '')}
        allowNone
        options={(showAllCerts ? [...CERT_CODES] : suggestedCerts(positionFromTitle(primaryRole).code))
          .filter((c) => !certs.some((h) => h.type === c))
          .map((c) => ({ value: c, label: certLabel(t, c), testID: `pick-cert-${c}` }))}
      />
      <Pressable accessibilityRole="button" testID="cert-show-all" onPress={() => setShowAllCerts((v) => !v)} className="-mt-2 mb-4 self-start py-1">
        <Text className="text-sm font-semibold text-[#0F766E]">
          {showAllCerts ? t('certPicker.fewer') : t('certPicker.more')}
        </Text>
      </Pressable>
      <Field
        testID="cert-type"
        label={t('crew.addCert')}
        value={certLabel(t, certType) === certType ? certType : certLabel(t, certType)}
        onChangeText={setCertType}
        autoCapitalize="characters"
      />
      <DateField label={t('crew.certExpiry')} value={certExpiry} onChange={setCertExpiry} />
      <ErrorText>{certError}</ErrorText>
      <Button testID="add-cert" title={t('crew.addCertButton')} variant="outline" onPress={addCert} />
      <Text className="mb-6 text-center text-xs text-[#5C6E7A]">{t('crew.removeCertHint')}</Text>
    </Screen>
  );
}
