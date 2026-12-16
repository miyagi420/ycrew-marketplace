import { Link,useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader, FriendlyButton } from '@/components/friendly';
import { ErrorText, Field } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { SUPPORT_EMAIL } from '@/lib/constants';
import { isRateLimited } from '@/lib/safety';
import { supabase } from '@/lib/supabase';

export default function Contact() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setError(null);
    if (!body.trim()) {
      setError(t('contact.required'));
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.from('support_messages').insert({
      user_id: session!.user.id,
      subject: subject.trim() || null,
      body: body.trim(),
    });
    setBusy(false);
    if (err) {
      console.warn('support message failed', err.message);
      setError(isRateLimited(err) ? t('common.tooFast') : t('common.sendFailed'));
      return;
    }
    setSent(true);
    setSubject('');
    setBody('');
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('contact.title')} />
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('contact.sub')}</Text>
        {sent ? (
          <View className="mb-4 rounded-2xl bg-emerald-50 px-4 py-3">
            <Text className="text-base text-emerald-700">{t('contact.sent')}</Text>
          </View>
        ) : null}
        <Field
          label={t('contact.subject')}
          value={subject}
          onChangeText={setSubject}
          testID="contact-subject"
        />
        <Field
          label={t('contact.messageLabel')}
          value={body}
          onChangeText={setBody}
          multiline
          numberOfLines={6}
          style={{ minHeight: 130, textAlignVertical: 'top' }}
          testID="contact-message"
        />
        <Text className="mb-4 text-sm text-[#5C6E7A]">
          {t('contact.privacyNote')}{' '}
          <Link href="/legal/privacy" className="text-sm text-blue-800 underline">
            {t('legal.privacy')}
          </Link>
        </Text>
        <ErrorText>{error}</ErrorText>
        <FriendlyButton
          testID="contact-send"
          title={busy ? t('contact.sending') : t('contact.send')}
          onPress={send}
          disabled={busy}
        />
        <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} className="mt-6">
          <Text className="text-center text-base text-[#5C6E7A]">
            {t('contact.emailUs')} {SUPPORT_EMAIL}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
