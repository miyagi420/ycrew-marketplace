import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { BackHeader, FriendlyButton } from '@/components/friendly';
import { Checkbox, ErrorText } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Status = 'unverified' | 'pending' | 'verified' | 'rejected';

const MAX_BYTES = 10 * 1024 * 1024;

export default function IdVerification() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  // Session can be null for a tick on a fresh/deep-linked load before auth
  // hydrates — optional-chain so the screen never crashes to blank.
  const uid = session?.user?.id ?? '';

  const [status, setStatus] = useState<Status>('unverified');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [docPath, setDocPath] = useState<string | null>(null);
  // Uploading needs the account and its current document (to replace it).
  const [loaded, setLoaded] = useState(false);
  // Storing an ID document rests on consent (see the Privacy Policy), asked for every upload.
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    if (!uid) return;
    supabase
      .from('verifications')
      .select('kyc_status, notes, doc_path')
      .eq('user_id', uid)
      .maybeSingle()
      .then(({ data }) => {
        const k = data?.kyc_status;
        setStatus(k === 'verified' || k === 'pending' || k === 'rejected' ? k : 'unverified');
        setNote(data?.notes ?? null);
        setDocPath(data?.doc_path ?? null);
        setLoaded(true);
      });
  }, [uid]);

  const statusTone: Record<Status, { bg: string; fg: string; label: string }> = {
    unverified: { bg: '#FFE8D8', fg: '#9A4520', label: t('idVerification.statusUnverified') },
    pending: { bg: '#FEF3C7', fg: '#92651A', label: t('idVerification.statusPending') },
    verified: { bg: '#D1FAE5', fg: '#047857', label: t('idVerification.statusVerified') },
    rejected: { bg: '#FEE2E2', fg: '#B91C1C', label: t('idVerification.statusRejected') },
  };
  const tone = statusTone[status];

  const pickAndUpload = async () => {
    setError(null);
    if (!consent) {
      setError(t('idVerification.needConsent'));
      return;
    }
    const picked = await DocumentPicker.getDocumentAsync({
      // Same list the server accepts for ID documents (see the hardening migration).
      type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    if (asset.size && asset.size > MAX_BYTES) {
      setError(t('idVerification.tooLarge'));
      return;
    }
    setBusy(true);
    try {
      const contentType = asset.mimeType ?? (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      // Web gives a File; native gives a local URI we read into bytes. The
      // server only accepts known file types, so make sure a File carries one.
      const body: Blob | ArrayBuffer = asset.file
        ? asset.file.type
          ? asset.file
          : new Blob([asset.file], { type: contentType })
        : await (await fetch(asset.uri)).arrayBuffer();
      // A new name every time: stored files cannot be overwritten, so the file a
      // reviewer approved stays the one on record.
      const path = `${uid}/id-${Date.now()}`;
      const up = await supabase.storage.from('id-docs').upload(path, body, { contentType });
      if (up.error) throw up.error;
      const v = await supabase
        .from('verifications')
        .upsert({ user_id: uid, doc_path: path, kyc_status: 'pending' }, { onConflict: 'user_id' });
      if (v.error) throw v.error;
      // Keep only the current document. Failing to remove the old one is harmless.
      if (docPath && docPath !== path) {
        const old = await supabase.storage.from('id-docs').remove([docPath]);
        if (old.error) console.warn('old id document not removed', old.error.message);
      }
      setDocPath(path);
      setStatus('pending');
      setNote(null);
      setSubmitted(true);
      setConsent(false);
    } catch (e) {
      console.warn('id upload failed', e);
      setError(t('idVerification.uploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('idVerification.title')} />
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('idVerification.sub')}</Text>

        <View testID="id-status" className="mb-6 self-start rounded-full px-4 py-2" style={{ backgroundColor: tone.bg }}>
          <Text className="text-base font-semibold" style={{ color: tone.fg }}>
            {tone.label}
          </Text>
        </View>

        {status === 'verified' ? (
          <Text className="text-lg text-[#162B3A]">{t('idVerification.verifiedNote')}</Text>
        ) : (
          <>
            <Text className="mb-6 text-lg leading-relaxed text-[#162B3A]">{t('idVerification.intro')}</Text>
            {status === 'rejected' ? (
              <View className="mb-6 rounded-2xl bg-red-50 px-4 py-3">
                <Text className="text-base text-red-800">{t('idVerification.rejectedNote')}</Text>
                {note ? <Text className="mt-2 text-base italic text-red-900">“{note}”</Text> : null}
              </View>
            ) : null}
            {submitted || status === 'pending' ? (
              <View className="mb-6 rounded-2xl bg-amber-50 px-4 py-3">
                <Text className="text-base text-amber-800">
                  {submitted ? t('idVerification.submitted') : t('idVerification.pendingNote')}
                </Text>
              </View>
            ) : null}
            <Checkbox
              testID="id-consent"
              label={t('idVerification.consent')}
              checked={consent}
              onChange={(v) => {
                setConsent(v);
                if (v) setError(null);
              }}
            />
            <ErrorText>{error}</ErrorText>
            <FriendlyButton
              testID="upload-id"
              title={
                busy
                  ? t('idVerification.submitting')
                  : status === 'pending' || status === 'rejected'
                    ? t('idVerification.change')
                    : t('idVerification.upload')
              }
              onPress={pickAndUpload}
              loading={busy}
              disabled={!loaded}
            />
            <Text className="mt-3 text-center text-sm text-[#5C6E7A]">{t('idVerification.formats')}</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}
