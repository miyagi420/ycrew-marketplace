import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/friendly';
import { Button, Card, ErrorText, Pill } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/dates';
import { holdsAllCerts } from '@/lib/job-filter';
import { type JobDetail, loadJobDetail } from '@/lib/jobs';
import {
  certLabel,
  experienceLabel,
  operationLabel,
  positionLabel,
  reasonLabel,
  statusLabel,
  tierLabel,
  vesselTypeLabel,
} from '@/lib/labels';
import { formatLength } from '@/lib/positions';
import { calculateMatchScore, type CrewForMatch } from '@/lib/matching';
import { supabase } from '@/lib/supabase';

const WITHDRAWABLE = ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER'];

export default function JobListing() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const uid = session?.user?.id ?? '';
  const { id } = useLocalSearchParams<{ id: string }>();

  const [job, setJob] = useState<JobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [myCerts, setMyCerts] = useState<string[]>([]);
  const [match, setMatch] = useState<{ score: number; reasons: string[] } | null>(null);
  const [application, setApplication] = useState<{ id: string; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [hasCv, setHasCv] = useState(true);

  const load = useCallback(async () => {
    if (!uid || !id) return;
    const [detail, { data: profile }, { data: app }] = await Promise.all([
      loadJobDetail(id),
      supabase.from('crew_profiles').select('*, certifications(type)').eq('user_id', uid).maybeSingle(),
      supabase.from('applications').select('id, status').eq('job_id', id).eq('crew_user_id', uid).maybeSingle(),
    ]);
    setJob(detail);
    setApplication(app ?? null);
    const certs = ((profile?.certifications ?? []) as { type: string }[]).map((c) => c.type);
    setMyCerts(certs);
    setHasCv(!!profile?.cv_url);
    if (detail && profile) {
      setMatch(
        calculateMatchScore(profile as unknown as CrewForMatch, {
          role: detail.role,
          requires_cert_types: detail.requires_cert_types,
          min_exp_months: detail.min_exp_months,
          start_date: detail.start_date,
          itinerary: detail.itinerary,
          vessel: detail.vesselInfo ? { type: detail.vesselInfo.type } : null,
        }),
      );
    }
    setLoading(false);
  }, [uid, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const apply = async () => {
    setError(null);
    setBusy(true);
    const { data, error: err } = await supabase
      .from('applications')
      .insert({ job_id: id, crew_user_id: uid })
      .select('id, status')
      .maybeSingle();
    setBusy(false);
    if (err && err.code !== '23505') {
      console.warn('apply failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    if (data) setApplication(data);
    else load();
  };

  const withdraw = async () => {
    if (!application) return;
    // Withdrawing can't be undone, so the first tap asks for confirmation.
    if (!confirmWithdraw) {
      setConfirmWithdraw(true);
      return;
    }
    setConfirmWithdraw(false);
    setError(null);
    setBusy(true);
    const { error: err } = await supabase.rpc('transition_application', {
      p_application: application.id,
      p_status: 'WITHDRAWN',
    });
    setBusy(false);
    if (err) {
      console.warn('withdraw failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    setApplication({ ...application, status: 'WITHDRAWN' });
  };

  const message = async () => {
    const { data } = await supabase.rpc('job_owner', { p_job: id });
    if (data) router.push(`/chat/${data}`);
  };

  if (loading) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <ActivityIndicator className="mt-16" color="#0F766E" />
      </View>
    );
  }

  if (!job) {
    return (
      <View className="flex-1 bg-[#F7F4ED]">
        <BackHeader onBack={() => router.back()} />
        <Text className="px-6 pt-10 text-lg text-[#5C6E7A]">{t('job.notFound')}</Text>
      </View>
    );
  }

  const rate = [
    job.day_rate != null ? `${job.currency} ${job.day_rate}${t('crew.perDay')}` : null,
    job.monthly_rate != null ? `${job.currency} ${job.monthly_rate}${t('job.perMonth')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const vessel = job.vesselInfo
    ? [
        job.vesselInfo.name,
        vesselTypeLabel(t, job.vesselInfo.type),
        operationLabel(t, job.vesselInfo.operation),
        job.vesselInfo.length_m ? formatLength(job.vesselInfo.length_m) : null,
        job.vesselInfo.flag_state,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const facts: [string, string | null][] = [
    [t('owner.position'), positionLabel(t, job.role)],
    [t('job.contract'), t(`job.contractType.${job.contract_type}`)],
    [t('job.starts'), formatDate(job.start_date, i18n.language)],
    [t('job.duration'), job.duration_days ? t('job.days', { count: job.duration_days }) : null],
    [t('job.pay'), rate || null],
    [t('job.minExperience'), experienceLabel(t, job.min_exp_months) || null],
    [t('job.vessel'), vessel],
    [t('job.location'), job.location],
  ];
  const isOpen = job.status === 'OPEN';
  const canWithdraw = application && WITHDRAWABLE.includes(application.status);
  const qualified = holdsAllCerts(job.requires_cert_types, myCerts);

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('job.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}>
        <Text testID="listing-title" className="text-3xl font-semibold text-[#162B3A]">
          {job.title}
        </Text>
        <Text className="mt-1 text-base text-[#5C6E7A]">
          {[job.employer, job.location].filter(Boolean).join(' · ')}
        </Text>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {!isOpen ? <Pill tone="muted">{t('job.closed')}</Pill> : null}
          {application ? <Pill tone="green">{statusLabel(t, application.status)}</Pill> : null}
        </View>

        {match ? (
          <Card>
            <View className="mb-2 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-[#162B3A]">{t('job.yourMatch')}</Text>
              <Pill tone={match.score >= 75 ? 'green' : 'gold'}>
                {match.score}% {tierLabel(t, match.score)}
              </Pill>
            </View>
            {match.reasons.length ? (
              match.reasons.map((r) => (
                <Text key={r} className="text-sm leading-relaxed text-[#5C6E7A]">
                  • {reasonLabel(t, r)}
                </Text>
              ))
            ) : (
              <Text className="text-sm text-[#5C6E7A]">{t('job.matchHint')}</Text>
            )}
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
        </Card>

        {job.requires_cert_types.length ? (
          <Card>
            <Text className="mb-2 text-lg font-semibold text-[#162B3A]">{t('job.requiredCerts')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {job.requires_cert_types.map((c) => {
                const held = myCerts.some((m) => m.toUpperCase() === c.toUpperCase());
                return (
                  <Pill key={c} tone={held ? 'green' : 'muted'}>
                    {held ? `✓ ${certLabel(t, c)}` : certLabel(t, c)}
                  </Pill>
                );
              })}
            </View>
            {!qualified ? <Text className="mt-2 text-sm text-[#B45125]">{t('job.missingCerts')}</Text> : null}
          </Card>
        ) : null}

        {[
          [t('job.description'), job.description],
          [t('job.itinerary'), job.itinerary],
          [t('job.accommodation'), job.accommodation],
        ]
          .filter(([, v]) => !!v)
          .map(([k, v]) => (
            <Card key={k}>
              <Text className="mb-2 text-lg font-semibold text-[#162B3A]">{k}</Text>
              <Text className="text-base leading-relaxed text-[#162B3A]">{v}</Text>
            </Card>
          ))}

        <View className="mt-3">
          <ErrorText>{error}</ErrorText>
          {!application && isOpen ? (
            <>
              <Text className="mb-3 text-sm text-[#5C6E7A]">{t('job.sharedOnApply')}</Text>
              {!hasCv ? (
                <Pressable
                  testID="add-cv-hint"
                  onPress={() => router.push('/profile')}
                  className="mb-3 rounded-2xl border border-[#F2C9A8] bg-[#FFF1E6] px-4 py-3">
                  <Text className="text-sm font-semibold text-[#8A3B12]">{t('job.noCvHint')} ›</Text>
                </Pressable>
              ) : null}
              <Button testID="listing-apply" title={t('crew.apply')} onPress={apply} loading={busy} />
            </>
          ) : null}
          {!application && !isOpen ? <Text className="mb-3 text-base text-[#5C6E7A]">{t('job.noLongerOpen')}</Text> : null}
          {application ? (
            <>
              <Button title={t('job.messageEmployer')} variant="outline" onPress={message} />
              {canWithdraw ? (
                <Button
                  testID="withdraw"
                  title={confirmWithdraw ? t('job.withdrawConfirm') : t('job.withdraw')}
                  variant="outline"
                  onPress={withdraw}
                  loading={busy}
                />
              ) : null}
            </>
          ) : null}
          <Text className="mt-2 text-center text-xs text-slate-400">{t('job.selfService')}</Text>
        </View>
      </ScrollView>
    </View>
  );
}
