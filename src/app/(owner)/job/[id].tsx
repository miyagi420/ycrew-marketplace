import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, ErrorText, Pill } from '@/components/ui';
import { reasonLabel, statusLabel, tierLabel } from '@/lib/labels';
import { nextHiringActions } from '@/lib/status';
import { type Candidate, getCandidatesForJob } from '@/lib/match-service';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type ApplicationStatus = Database['public']['Enums']['application_status'];
type JobStatus = Database['public']['Enums']['job_status'];

export default function JobCandidates() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [jobTitle, setJobTitle] = useState('');
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  const [jobError, setJobError] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setLoading(true);
        const [{ data: job }, cands] = await Promise.all([
          supabase.from('jobs').select('title, status').eq('id', id).maybeSingle(),
          getCandidatesForJob(id),
        ]);
        setJobTitle(job?.title ?? '');
        setJobStatus(job?.status ?? null);
        setCandidates(cands);
        setLoading(false);
      })();
    }, [id]),
  );

  // The employer controls whether their own job is listed (RLS: org members).
  const setListing = async (status: JobStatus) => {
    setJobError(false);
    const patch =
      status === 'OPEN' && jobStatus === 'DRAFT' ? { status, posted_at: new Date().toISOString() } : { status };
    const { error } = await supabase.from('jobs').update(patch).eq('id', id);
    if (error) {
      console.warn('job status change failed', error.message);
      setJobError(true);
      return;
    }
    setJobStatus(status);
  };

  // Status changes go through the server-side state machine (S7).
  const setStatus = async (c: Candidate, status: string) => {
    const { error } = await supabase.rpc('transition_application', {
      p_application: c.applicationId,
      p_status: status as ApplicationStatus,
    });
    if (error) {
      console.warn('status change failed', error.message);
      setFailed(c.applicationId);
      return;
    }
    setFailed(null);
    setCandidates((prev) =>
      prev.map((x) => (x.applicationId === c.applicationId ? { ...x, appliedStatus: status } : x)),
    );
  };

  const applicants = candidates;

  const renderCard = (c: Candidate, withActions: boolean) => (
    <Card key={c.userId}>
      <View className="mb-2 flex-row items-start justify-between">
        <Pressable accessibilityRole="button" className="flex-1 pr-3" onPress={() => router.push(`/applicant/${c.applicationId}`)}>
          <Text className="text-lg font-semibold text-slate-950">{c.name}</Text>
          <Text className="text-sm text-slate-500">{c.role}</Text>
        </Pressable>
        <View className="items-end gap-1">
          <Pill tone={c.score >= 75 ? 'green' : 'gold'}>
            {c.score}% {tierLabel(t, c.score)}
          </Pill>
          {c.appliedStatus ? <Pill tone="muted">{statusLabel(t, c.appliedStatus)}</Pill> : null}
        </View>
      </View>
      {c.reasons.slice(0, 3).map((r) => (
        <Text key={r} className="text-xs text-slate-600">
          • {reasonLabel(t, r)}
        </Text>
      ))}
      {failed === c.applicationId ? <ErrorText>{t('common.saveFailed')}</ErrorText> : null}
      <View className="mt-3 flex-row gap-5">
        <Pressable accessibilityRole="button" testID="view-applicant" onPress={() => router.push(`/applicant/${c.applicationId}`)}>
          <Text className="text-sm font-semibold text-blue-800">
            {t('owner.viewProfile')} {'>'}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push(`/chat/${c.userId}`)}>
          <Text className="text-sm text-blue-800">
            {t('common.message')} {'>'}
          </Text>
        </Pressable>
      </View>
      {withActions && c.appliedStatus ? (
        <View className="mt-3 flex-row flex-wrap gap-2">
          {nextHiringActions(c.appliedStatus).map((a) => (
            <Pressable
              accessibilityRole="button"
              key={a.status}
              onPress={() => setStatus(c, a.status)}
              className={`rounded-xl px-3 py-2 ${
                a.status === 'REJECTED' ? 'border border-red-400/40' : 'bg-blue-800'
              }`}>
              <Text className={`text-sm font-semibold ${a.status === 'REJECTED' ? 'text-red-700' : 'text-white'}`}>
                {t(a.labelKey)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Card>
  );

  return (
    <View className="flex-1 bg-white" style={{ paddingTop: insets.top + 12 }}>
      <View className="px-5 pb-3">
        <Pressable accessibilityRole="button" onPress={() => router.back()} className="mb-2">
          <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
        </Pressable>
        <Text className="text-2xl font-semibold text-slate-950">{t('owner.candidates')}</Text>
        <Text className="text-sm text-slate-500">{jobTitle}</Text>
        {jobStatus ? (
          <View className="mt-3 flex-row flex-wrap items-center gap-3">
            <Pill tone={jobStatus === 'OPEN' ? 'green' : 'muted'}>{statusLabel(t, jobStatus)}</Pill>
            <ListingButton label={t('owner.editJob')} onPress={() => router.push(`/post-job?id=${id}`)} />
            {jobStatus === 'DRAFT' ? (
              <ListingButton label={t('owner.publishNow')} onPress={() => setListing('OPEN')} />
            ) : jobStatus === 'OPEN' ? (
              <ListingButton label={t('owner.closeJob')} onPress={() => setListing('CLOSED')} />
            ) : (
              <ListingButton label={t('owner.reopenJob')} onPress={() => setListing('OPEN')} />
            )}
          </View>
        ) : null}
        {jobError ? <ErrorText>{t('common.saveFailed')}</ErrorText> : null}
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 24,
        }}>
        <Text className="mb-2 text-xs uppercase text-slate-600">
          {t('owner.applicants')} ({applicants.length})
        </Text>
        {applicants.length === 0 && !loading ? (
          <Text className="mt-4 text-center text-slate-500">{t('owner.noCandidates')}</Text>
        ) : null}
        {applicants.map((c) => renderCard(c, true))}
      </ScrollView>
    </View>
  );
}

function ListingButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="rounded-xl border border-slate-300 px-3 py-1.5">
      <Text className="text-sm font-semibold text-slate-700">{label}</Text>
    </Pressable>
  );
}
