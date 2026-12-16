import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HoldToConfirm, SkeletonList } from '@/components/motion';
import { BackHeader } from '@/components/friendly';
import { Button, Card, ErrorText, Pill } from '@/components/ui';
import type { Database } from '@/lib/database.types';
import { formatDate } from '@/lib/dates';
import { certLabel, experienceLabel, positionLabel, reasonLabel, statusLabel, tierLabel } from '@/lib/labels';
import { openCv } from '@/lib/cv';
import { calculateMatchScore, type CrewForMatch } from '@/lib/matching';
import { nextHiringActions } from '@/lib/status';
import { supabase } from '@/lib/supabase';

type ApplicationStatus = Database['public']['Enums']['application_status'];
type Profile = Database['public']['Tables']['crew_profiles']['Row'];
type Cert = { id: string; type: string; issuer: string | null; expiry_date: string | null; verified: boolean };
type App = {
  id: string;
  status: string;
  created_at: string;
  cover_text: string | null;
  expected_rate: number | null;
  job_id: string;
  crew_user_id: string;
  job: {
    title: string;
    role: string;
    requires_cert_types: string[];
    min_exp_months: number | null;
    start_date: string;
    itinerary: string | null;
    vessel_id: string | null;
  } | null;
};

/**
 * One applicant, seen by the hiring org. RLS limits this to applications to
 * the org's own jobs; crew profiles show only what the crew member entered.
 */
export default function Applicant() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [app, setApp] = useState<App | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [place, setPlace] = useState<string | null>(null);
  const [idVerified, setIdVerified] = useState(false);
  const [match, setMatch] = useState<{ score: number; reasons: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cvError, setCvError] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('applications')
      .select(
        'id, status, created_at, cover_text, expected_rate, job_id, crew_user_id, job:jobs(title, role, requires_cert_types, min_exp_months, start_date, itinerary, vessel_id)',
      )
      .eq('id', id)
      .maybeSingle();
    const a = data as unknown as App | null;
    setApp(a);
    if (!a) {
      setLoading(false);
      return;
    }
    const [{ data: p }, { data: c }, { data: loc }, { data: verified }, vessel] = await Promise.all([
      supabase.from('crew_profiles').select('*').eq('user_id', a.crew_user_id).maybeSingle(),
      supabase
        .from('certifications')
        .select('id, type, issuer, expiry_date, verified')
        .eq('crew_user_id', a.crew_user_id)
        .order('type'),
      supabase.from('crew_locations').select('label').eq('crew_user_id', a.crew_user_id).maybeSingle(),
      supabase.rpc('is_identity_verified', { p_user: a.crew_user_id }),
      a.job?.vessel_id
        ? supabase.from('vessels').select('type').eq('id', a.job.vessel_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    setProfile(p ?? null);
    setCerts((c ?? []) as Cert[]);
    setPlace(loc?.label ?? null);
    setIdVerified(verified === true);
    if (p && a.job) {
      setMatch(
        calculateMatchScore({ ...(p as unknown as CrewForMatch), certifications: c ?? [] }, {
          role: a.job.role,
          requires_cert_types: a.job.requires_cert_types,
          min_exp_months: a.job.min_exp_months,
          start_date: a.job.start_date,
          itinerary: a.job.itinerary,
          vessel: vessel.data ? { type: vessel.data.type } : null,
        }),
      );
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Status changes go through the server-side state machine (S7).
  const move = async (status: string) => {
    if (!app) return;
    setError(null);
    const { error: err } = await supabase.rpc('transition_application', {
      p_application: app.id,
      p_status: status as ApplicationStatus,
    });
    if (err) {
      console.warn('status change failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    setApp({ ...app, status });
  };

  if (loading) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <View className="px-5 pt-6">
          <SkeletonList count={2} />
        </View>
      </View>
    );
  }
  if (!app) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <Text className="px-6 pt-10 text-lg text-[#5C6E7A]">{t('applicant.notFound')}</Text>
      </View>
    );
  }

  const name = profile?.name || t('inbox.crewMember');
  const today = new Date().toISOString().slice(0, 10);
  const availability =
    profile?.availability_start || profile?.availability_end
      ? [formatDate(profile.availability_start, i18n.language) || '…', formatDate(profile.availability_end, i18n.language) || '…'].join(' – ')
      : null;
  const facts: [string, string | null][] = [
    [t('crew.primaryRole'), profile?.primary_role ? positionLabel(t, profile.primary_role) : null],
    [t('applicant.otherRoles'), profile?.secondary_roles?.length ? profile.secondary_roles.join(', ') : null],
    [t('applicant.experience'), experienceLabel(t, profile?.experience_months) || null],
    [t('applicant.availability'), availability],
    [t('crew.homeport'), profile?.homeport || null],
    [t('applicant.currentArea'), place],
    [t('applicant.languages'), profile?.languages?.length ? profile.languages.join(', ') : null],
    [t('applicant.boatTypes'), profile?.boat_types?.length ? profile.boat_types.join(', ') : null],
    [t('crew.minDayRate'), profile?.min_day_rate != null ? `${profile.currency} ${profile.min_day_rate}` : null],
  ];
  const required = new Set((app.job?.requires_cert_types ?? []).map((c) => c.toUpperCase()));

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('applicant.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}>
        <View className="flex-row items-center">
          <View className="mr-4 h-16 w-16 items-center justify-center rounded-full bg-[#F3E9CF]">
            <Text className="text-2xl font-semibold text-[#80611A]">{name[0]?.toUpperCase() ?? '?'}</Text>
          </View>
          <View className="flex-1">
            <Text testID="applicant-name" className="text-3xl font-semibold text-[#0A1A2F]">
              {name}
            </Text>
            <Text className="text-base text-[#5C6E7A]">
              {t('applicant.appliedFor', { job: app.job?.title ?? '—', date: formatDate(app.created_at.slice(0, 10), i18n.language) })}
            </Text>
          </View>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <Pill tone="muted">{statusLabel(t, app.status)}</Pill>
          {idVerified ? <Pill tone="green">✓ {t('applicant.idVerified')}</Pill> : null}
        </View>

        {match ? (
          <Card>
            <View className="mb-2 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-[#0A1A2F]">{t('applicant.fit')}</Text>
              <Pill tone={match.score >= 75 ? 'green' : 'gold'}>
                {match.score}% {tierLabel(t, match.score)}
              </Pill>
            </View>
            {match.reasons.map((r) => (
              <Text key={r} className="text-sm leading-relaxed text-[#5C6E7A]">
                • {reasonLabel(t, r)}
              </Text>
            ))}
            <Text className="mt-2 text-xs text-[#5C6E7A]">{t('applicant.fitNote')}</Text>
          </Card>
        ) : null}

        {app.cover_text ? (
          <Card>
            <Text className="mb-2 text-lg font-semibold text-[#0A1A2F]">{t('applicant.note')}</Text>
            <Text className="text-base leading-relaxed text-[#162B3A]">{app.cover_text}</Text>
          </Card>
        ) : null}

        <Card>
          {facts
            .filter(([, v]) => !!v)
            .map(([k, v]) => (
              <View key={k} className="flex-row border-b border-[#F0E9DD] py-2.5">
                <Text className="w-36 text-sm text-[#5C6E7A]">{k}</Text>
                <Text className="flex-1 text-base text-[#162B3A]">{v}</Text>
              </View>
            ))}
          {facts.every(([, v]) => !v) ? <Text className="text-base text-[#5C6E7A]">{t('applicant.emptyProfile')}</Text> : null}
        </Card>

        <Card testID="applicant-cv">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-semibold text-[#0A1A2F]">{t('cv.title')}</Text>
            {profile?.cv_url ? (
              <Pressable
                accessibilityRole="button"
                testID="open-applicant-cv"
                onPress={async () => {
                  setCvError(false);
                  if (!(await openCv(app.crew_user_id))) setCvError(true);
                }}>
                <Text className="text-base font-semibold text-blue-800">{t('cv.open')} ›</Text>
              </Pressable>
            ) : (
              <Text className="text-base text-[#5C6E7A]">{t('cv.notProvided')}</Text>
            )}
          </View>
          {cvError ? <ErrorText>{t('cv.openFailed')}</ErrorText> : null}
        </Card>

        {profile?.bio ? (
          <Card>
            <Text className="mb-2 text-lg font-semibold text-[#0A1A2F]">{t('applicant.about')}</Text>
            <Text className="text-base leading-relaxed text-[#162B3A]">{profile.bio}</Text>
          </Card>
        ) : null}

        <Card>
          <Text className="mb-2 text-lg font-semibold text-[#0A1A2F]">{t('crew.certs')}</Text>
          {certs.length === 0 ? <Text className="text-base text-[#5C6E7A]">{t('applicant.noCerts')}</Text> : null}
          {certs.map((c) => {
            const expired = !!c.expiry_date && c.expiry_date < today;
            return (
              <View key={c.id} className="flex-row items-center justify-between border-b border-[#F0E9DD] py-2">
                <View className="flex-1 pr-2">
                  <Text className="text-base font-semibold text-[#162B3A]">
                    {certLabel(t, c.type)}
                    {required.has(c.type.toUpperCase()) ? `  · ${t('applicant.required')}` : ''}
                  </Text>
                  {c.issuer || c.expiry_date ? (
                    <Text className={`text-sm ${expired ? 'text-red-700' : 'text-[#5C6E7A]'}`}>
                      {[c.issuer, c.expiry_date ? t('applicant.expires', { date: formatDate(c.expiry_date, i18n.language) }) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}
                </View>
                <Pill tone={c.verified ? 'green' : 'muted'}>
                  {c.verified ? t('applicant.certChecked') : t('applicant.certSelfReported')}
                </Pill>
              </View>
            );
          })}
        </Card>

        <View className="mt-3">
          <ErrorText>{error}</ErrorText>
          {nextHiringActions(app.status).map((a) =>
            a.status === 'REJECTED' ? (
              // Not selecting someone is final: hold, or tap twice.
              <HoldToConfirm
                key={a.status}
                testID={`move-${a.status}`}
                label={t(a.labelKey)}
                armedLabel={t('applicant.rejectConfirm')}
                onConfirm={() => move(a.status)}
              />
            ) : (
              <Button key={a.status} testID={`move-${a.status}`} title={t(a.labelKey)} onPress={() => move(a.status)} />
            ),
          )}
          <Button title={t('common.message')} variant="outline" onPress={() => router.push(`/chat/${app.crew_user_id}`)} />
          <Pressable accessibilityRole="button" onPress={() => router.push(`/job/${app.job_id}`)} className="items-center py-2">
            <Text className="text-base text-[#5C6E7A]">{t('applicant.allApplicants')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
