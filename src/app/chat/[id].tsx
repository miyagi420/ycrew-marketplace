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

import { isEmployerRole, useAuth } from '@/lib/auth';
import { type Counterpart, loadCounterparts, markThreadRead } from '@/lib/conversations';
import { markMessageNotificationsRead } from '@/lib/notifications';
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
  const [sendFailed, setSendFailed] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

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
    setSendFailed(false);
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
      setSendFailed(true);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-white"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 12 }} className="border-b border-slate-100 px-5 pb-3">
        <Pressable onPress={() => router.back()} className="mb-2">
          <Text className="text-sm text-blue-800">‹ {t('common.back')}</Text>
        </Pressable>
        <Text className="text-3xl font-normal text-slate-950" numberOfLines={1}>
          {who?.name ?? (isEmployerRole(role) ? t('inbox.crewMember') : t('inbox.employer'))}
        </Text>
        {who?.about ? (
          <Text className="text-sm text-slate-500" numberOfLines={1}>
            {who.about}
          </Text>
        ) : null}
      </View>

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
        <Text className="px-4 pb-1 text-sm text-red-600">{t('chat.sendFailed')}</Text>
      ) : null}
      <View
        style={{ paddingBottom: insets.bottom + 8 }}
        className="flex-row items-center gap-2 border-t border-slate-200 px-3 pt-3">
        <TextInput
          testID="chat-input"
          value={text}
          onChangeText={setText}
          placeholder={t('chat.placeholder')}
          placeholderTextColor="#64748B"
          onSubmitEditing={send}
          className="flex-1 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-950"
        />
        <Pressable testID="chat-send" onPress={send} className="rounded-2xl bg-blue-800 px-4 py-3">
          <Text className="font-semibold text-white">{t('chat.send')}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
