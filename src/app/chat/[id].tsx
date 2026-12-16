import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChipSelect } from '@/components/inputs';
import { HoldToConfirm, PopMenu } from '@/components/motion';
import { isEmployerRole, useAuth } from '@/lib/auth';
import { type Counterpart, loadCounterparts, markThreadRead } from '@/lib/conversations';
import { markMessageNotificationsRead } from '@/lib/notifications';
import { block, haveBlocked, isRateLimited, report, REPORT_REASONS, type ReportReason, unblock } from '@/lib/safety';
import { supabase } from '@/lib/supabase';

type Message = {
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  sent_at: string;
};

export default function Chat() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, role } = useAuth();
  // Optional-chain: session is null for a tick on deep-linked loads (top-level
  // route, no group auth guard), and session!.user would crash to a blank screen.
  const me = session?.user?.id ?? '';
  const { id: other } = useLocalSearchParams<{ id: string }>();

  const threadId = [me, other].sort().join('_');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [who, setWho] = useState<Counterpart | null>(null);
  // Why the last message wasn't sent: not allowed here, or sending too fast.
  const [sendFailed, setSendFailed] = useState<'refused' | 'limited' | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  // Safety: block (no messages either way) and report to Yachtly.
  const [blocked, setBlocked] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'report' | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [safetyError, setSafetyError] = useState<string | null>(null);

  useEffect(() => {
    if (me && other) haveBlocked(me, other).then(setBlocked);
  }, [me, other]);

  const closePanel = () => {
    setPanel(null);
    setSafetyError(null);
  };

  const toggleBlock = async () => {
    // Blocking is confirmed by holding or tapping twice (HoldToConfirm).
    setSafetyError(null);
    const { error } = blocked ? await unblock(me, other) : await block(me, other);
    if (error) {
      console.warn('block failed', error.message);
      setSafetyError(t('common.saveFailed'));
      return;
    }
    setBlocked(!blocked);
    setSendFailed(null);
    closePanel();
  };

  const sendReport = async () => {
    setSafetyError(null);
    if (!reason) {
      setSafetyError(t('report.chooseReason'));
      return;
    }
    const { error } = await report(me, other, reason, details);
    if (error) {
      console.warn('report failed', error.message);
      setSafetyError(isRateLimited(error) ? t('common.tooFast') : t('common.sendFailed'));
      return;
    }
    setReason(null);
    setDetails('');
    setReportSent(true);
    closePanel();
  };

  useEffect(() => {
    if (!me || !other) return;
    loadCounterparts(me, [other], isEmployerRole(role)).then((m) => setWho(m.get(other) ?? null));
  }, [me, other, role]);

  useEffect(() => {
    if (!me) return;
    let active = true;
    markThreadRead(me, threadId);
    if (other) markMessageNotificationsRead(me, other);
    supabase
      .from('messages')
      .select('id, sender_id, receiver_id, body, sent_at')
      .eq('thread_id', threadId)
      .order('sent_at', { ascending: true })
      .then(({ data }) => {
        if (active) setMessages((data ?? []) as Message[]);
      });

    // Unique per mounted screen (see messages.tsx): the same chat can be opened
    // twice, e.g. from a notification while it is already on screen.
    const channel = supabase
      .channel(`messages:${threadId}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `thread_id=eq.${threadId}` },
        (payload) => {
          const m = payload.new as Message;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          if (m.receiver_id === me) {
            markThreadRead(me, threadId);
            markMessageNotificationsRead(me, other);
          }
        },
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [threadId, me, other]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    setSendFailed(null);
    // The server only accepts messages between an applicant and the hiring
    // org (S6); if refused, give the user their text back.
    const { error } = await supabase.from('messages').insert({
      thread_id: threadId,
      sender_id: me,
      receiver_id: other,
      body,
    });
    if (error) {
      console.warn('send failed', error.message);
      setText(body);
      setSendFailed(isRateLimited(error) ? 'limited' : 'refused');
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-white"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 12 }} className="border-b border-slate-100 px-5 pb-3">
        <View className="mb-2 flex-row items-center justify-between">
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
          </Pressable>
          <Pressable
            testID="chat-options"
            accessibilityRole="button"
            accessibilityLabel={t('chat.options')}
            onPress={() => (panel ? closePanel() : setPanel('menu'))}
            className="min-h-[44px] min-w-[44px] items-center justify-center">
            <Text className="text-2xl text-slate-600">⋯</Text>
          </Pressable>
        </View>
        <Text className="text-3xl font-normal text-slate-950" numberOfLines={1}>
          {who?.name ?? (isEmployerRole(role) ? t('inbox.crewMember') : t('inbox.employer'))}
        </Text>
        {who?.about ? (
          <Text className="text-sm text-slate-500" numberOfLines={1}>
            {who.about}
          </Text>
        ) : null}
        {reportSent ? <Text className="mt-2 text-sm text-emerald-700">{t('report.sent')}</Text> : null}
      </View>

      {panel === 'menu' ? (
        <View className="items-end border-b border-slate-100 px-5 py-3">
          {/* Grows out of the ⋯ button above it. */}
          <PopMenu testID="chat-menu" origin="top right">
            <View className="w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <Pressable
                testID="chat-report"
                accessibilityRole="button"
                onPress={() => {
                  setSafetyError(null);
                  setPanel('report');
                }}
                className="mb-3 min-h-[44px] justify-center rounded-xl px-3 active:bg-slate-100">
                <Text className="text-base font-semibold text-slate-800">{t('chat.report')}</Text>
              </Pressable>
              {blocked ? (
                <Pressable
                  testID="chat-menu-unblock"
                  accessibilityRole="button"
                  onPress={toggleBlock}
                  className="min-h-[44px] justify-center rounded-xl px-3 active:bg-slate-100">
                  <Text className="text-base font-semibold text-blue-800">{t('chat.unblock')}</Text>
                </Pressable>
              ) : (
                <HoldToConfirm
                  testID="chat-block"
                  label={t('chat.block')}
                  armedNote={t('chat.blockConfirm')}
                  onConfirm={toggleBlock}
                />
              )}
              {safetyError ? <Text className="mt-1 text-sm text-red-700">{safetyError}</Text> : null}
            </View>
          </PopMenu>
        </View>
      ) : null}

      {panel === 'report' ? (
        <View className="border-b border-slate-100 px-5 py-3">
          <Text accessibilityRole="header" className="mb-1 text-lg font-semibold text-slate-950">
            {t('report.title')}
          </Text>
          <Text className="mb-3 text-sm text-slate-500">{t('report.sub')}</Text>
          <ChipSelect<ReportReason>
            label={t('report.reason')}
            value={reason}
            onChange={setReason}
            options={REPORT_REASONS.map((r) => ({ value: r, label: t(`report.reasons.${r}`), testID: `report-reason-${r}` }))}
          />
          <TextInput
            testID="report-details"
            value={details}
            onChangeText={setDetails}
            placeholder={t('report.details')}
            placeholderTextColor="#64748B"
            accessibilityLabel={t('report.details')}
            multiline
            maxLength={2000}
            style={{ minHeight: 72, textAlignVertical: 'top' }}
            className="mb-3 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-950"
          />
          {safetyError ? <Text className="mb-2 text-sm text-red-700">{safetyError}</Text> : null}
          <View className="flex-row gap-3">
            <Pressable
              testID="report-send"
              accessibilityRole="button"
              onPress={sendReport}
              className="flex-1 items-center rounded-2xl bg-blue-800 py-3">
              <Text className="font-semibold text-white">{t('report.send')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={closePanel} className="items-center px-4 py-3">
              <Text className="text-slate-600">{t('common.cancel')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
        {messages.length === 0 ? (
          <Text className="mt-10 text-center text-slate-500">{t('chat.empty')}</Text>
        ) : null}
        {messages.map((m) => {
          const mine = m.sender_id === me;
          return (
            <View
              key={m.id}
              className={`my-1 max-w-[80%] rounded-2xl px-4 py-2 ${
                mine ? 'self-end bg-blue-800' : 'self-start bg-slate-100'
              }`}>
              <Text className={mine ? 'text-white' : 'text-slate-950'}>{m.body}</Text>
            </View>
          );
        })}
      </ScrollView>

      {sendFailed ? (
        <Text className="px-4 pb-1 text-sm text-red-700">{sendFailed === 'limited' ? t('common.tooFast') : t('chat.sendFailed')}</Text>
      ) : null}
      {blocked ? (
        <View
          testID="chat-blocked"
          style={{ paddingBottom: insets.bottom + 8 }}
          className="items-center border-t border-slate-200 px-4 pt-3">
          <Text className="mb-2 text-center text-sm text-slate-600">{t('chat.blockedNotice')}</Text>
          <Pressable testID="chat-unblock" accessibilityRole="button" onPress={toggleBlock} className="px-4 py-2">
            <Text className="font-semibold text-blue-800">{t('chat.unblock')}</Text>
          </Pressable>
        </View>
      ) : (
        <View
          style={{ paddingBottom: insets.bottom + 8 }}
          className="flex-row items-center gap-2 border-t border-slate-200 px-3 pt-3">
          <TextInput
            testID="chat-input"
            value={text}
            onChangeText={setText}
            placeholder={t('chat.placeholder')}
            accessibilityLabel={t('chat.placeholder')}
            placeholderTextColor="#64748B"
            onSubmitEditing={send}
            className="flex-1 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-950"
          />
          <Pressable accessibilityRole="button" testID="chat-send" onPress={send} className="rounded-2xl bg-blue-800 px-4 py-3">
            <Text className="font-semibold text-white">{t('chat.send')}</Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
