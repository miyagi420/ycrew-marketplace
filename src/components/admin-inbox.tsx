import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { SkeletonList } from '@/components/motion';
import { Card, ErrorText, Pill } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Report = {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  reporter_email: string;
  reporter_name: string;
  reported_id: string | null;
  reported_email: string | null;
  reported_name: string | null;
  reported_role: string | null;
  reports_against: number;
};

type SupportMessage = {
  id: string;
  subject: string | null;
  body: string;
  status: string;
  created_at: string;
  email: string;
  display_name: string;
  account_role: string;
};

/**
 * Admin inbox for user reports or Contact Us messages. Access is enforced in
 * the database (admin_reports_queue / admin_support_queue /
 * admin_set_inbox_status all check the ADMIN role).
 */
export function AdminInbox({ kind, bottomInset }: { kind: 'report' | 'support'; bottomInset: number }) {
  const { t, i18n } = useTranslation();
  const [reports, setReports] = useState<Report[]>([]);
  const [support, setSupport] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClosed, setShowClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } =
      kind === 'report' ? await supabase.rpc('admin_reports_queue') : await supabase.rpc('admin_support_queue');
    if (err) {
      console.warn('inbox failed', err.message);
      setError(t('common.loadFailed'));
    } else if (kind === 'report') setReports((data ?? []) as Report[]);
    else setSupport((data ?? []) as SupportMessage[]);
    setLoading(false);
  }, [kind, t]);

  useEffect(() => {
    load();
  }, [load]);

  const setClosed = async (id: string, closed: boolean) => {
    setError(null);
    const { error: err } = await supabase.rpc('admin_set_inbox_status', { p_kind: kind, p_id: id, p_closed: closed });
    if (err) {
      console.warn('inbox update failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    load();
  };

  const items: { id: string; status: string }[] = kind === 'report' ? reports : support;
  const visible = items.filter((i) => showClosed || i.status === 'open');
  const openCount = items.filter((i) => i.status === 'open').length;
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language);

  const statusRow = (id: string, status: string) => (
    <View className="mt-3 flex-row items-center justify-between">
      <Pill tone={status === 'open' ? 'gold' : 'muted'}>{status === 'open' ? t('admin.open') : t('admin.handled')}</Pill>
      <Pressable
        testID={status === 'open' ? 'inbox-close' : 'inbox-reopen'}
        accessibilityRole="button"
        onPress={() => setClosed(id, status === 'open')}
        className="px-2 py-2">
        <Text className="font-semibold text-blue-800">{status === 'open' ? t('admin.close') : t('admin.reopen')}</Text>
      </Pressable>
    </View>
  );

  const emailLink = (email: string | null) =>
    email ? (
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${email}`)} className="mt-1 self-start">
        <Text className="text-sm text-blue-800">{t('admin.replyByEmail')}: {email}</Text>
      </Pressable>
    ) : null;

  return (
    <View className="flex-1">
      <View className="mb-2 flex-row items-center justify-between px-5">
        <Text className="text-base text-[#5C6E7A]">{t('admin.openCount', { count: openCount })}</Text>
        <Pressable accessibilityRole="button" onPress={() => setShowClosed((v) => !v)}>
          <Text className="text-sm font-semibold text-blue-800">
            {showClosed ? t('admin.hideClosed') : t('admin.showClosed')}
          </Text>
        </Pressable>
      </View>
      <View className="px-5">
        <ErrorText>{error}</ErrorText>
      </View>
      <ScrollView
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottomInset + 32 }}>
        {visible.length === 0 && loading ? <SkeletonList count={2} /> : null}
        {visible.length === 0 && !loading ? (
          <Text className="pt-8 text-lg text-[#5C6E7A]">
            {kind === 'report' ? t('admin.reportsEmpty') : t('admin.supportEmpty')}
          </Text>
        ) : null}
        {kind === 'report'
          ? reports
              .filter((r) => showClosed || r.status === 'open')
              .map((r) => (
                <Card key={r.id} testID="report-item">
                  <Text className="text-lg font-semibold text-[#0A1A2F]">
                    {t(`report.reasons.${r.reason}`, { defaultValue: r.reason })}
                  </Text>
                  <Text className="text-xs text-[#5C6E7A]">{when(r.created_at)}</Text>
                  {r.details ? <Text className="mt-2 text-base text-[#162B3A]">“{r.details}”</Text> : null}
                  <Text className="mt-3 text-sm font-semibold text-[#162B3A]">
                    {t('admin.about', {
                      name: r.reported_id ? r.reported_name || r.reported_email : t('admin.deletedUser'),
                    })}
                    {r.reported_role ? ` · ${r.reported_role}` : ''}
                  </Text>
                  {r.reported_id ? (
                    <Text className="text-sm text-[#5C6E7A]">
                      {r.reported_email} · {t('admin.reportsAgainst', { count: r.reports_against })}
                    </Text>
                  ) : null}
                  <Text className="mt-2 text-sm text-[#5C6E7A]">
                    {t('admin.reportedBy', { name: r.reporter_name || r.reporter_email })}
                  </Text>
                  {emailLink(r.reporter_email)}
                  {statusRow(r.id, r.status)}
                </Card>
              ))
          : support
              .filter((s) => showClosed || s.status === 'open')
              .map((s) => (
                <Card key={s.id} testID="support-item">
                  <Text className="text-lg font-semibold text-[#0A1A2F]">{s.subject || t('admin.noSubject')}</Text>
                  <Text className="text-sm text-[#5C6E7A]">
                    {s.display_name || s.email} · {s.account_role}
                  </Text>
                  <Text className="text-xs text-[#5C6E7A]">{when(s.created_at)}</Text>
                  <Text className="mt-2 text-base text-[#162B3A]">{s.body}</Text>
                  {emailLink(s.email)}
                  {statusRow(s.id, s.status)}
                </Card>
              ))}
      </ScrollView>
    </View>
  );
}
