import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { BackHeader, FriendlyButton, InfoRow } from '@/components/friendly';
import { ChipSelect } from '@/components/inputs';
import { ErrorText, Field, FormNotReady, type LoadState, Pill } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type OrgType = 'owner' | 'management' | 'captain';

/** The employer's company profile: the name crew see on job posts and in chat. */
export default function Company() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const uid = session?.user?.id ?? '';

  const [orgId, setOrgId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<OrgType>('owner');
  const [billingEmail, setBillingEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The form is shown only once we know whether a company exists: saving over
  // one that failed to load would overwrite its details.
  const [load, setLoad] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    setLoad('loading');
    (async () => {
      const { data: m, error: memberError } = await supabase
        .from('owner_org_members')
        .select('org_id')
        .eq('user_id', uid)
        .limit(1);
      if (!active) return;
      const id = m?.[0]?.org_id;
      if (memberError || !id) {
        if (memberError) console.warn('load company failed', memberError.message);
        setLoad(memberError ? 'failed' : 'ready');
        return;
      }
      const { data: org, error: orgError } = await supabase
        .from('owner_orgs')
        .select('id, name, type, billing_email')
        .eq('id', id)
        .maybeSingle();
      if (!active) return;
      if (!org || orgError) {
        console.warn('load company failed', orgError?.message);
        setLoad('failed');
        return;
      }
      setOrgId(org.id);
      setName(org.name);
      setType((['owner', 'management', 'captain'].includes(org.type) ? org.type : 'owner') as OrgType);
      setBillingEmail(org.billing_email ?? '');
      setLoad('ready');
    })();
    return () => {
      active = false;
    };
  }, [uid, attempt]);

  const save = async () => {
    setError(null);
    setSaved(false);
    if (!name.trim()) {
      setError(t('company.requiredName'));
      return;
    }
    const email = billingEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(t('company.badEmail'));
      return;
    }
    setBusy(true);
    let id = orgId;
    if (!id) {
      const { data, error: err } = await supabase.rpc('create_owner_org', { p_name: name.trim(), p_type: type });
      if (err) {
        setBusy(false);
        console.warn('create org failed', err.message);
        setError(t('common.saveFailed'));
        return;
      }
      id = data.id;
      setOrgId(id);
    }
    const { error: err } = await supabase
      .from('owner_orgs')
      .update({ name: name.trim(), type, billing_email: email || null })
      .eq('id', id!);
    setBusy(false);
    if (err) {
      console.warn('save org failed', err.message);
      setError(t('common.saveFailed'));
      return;
    }
    setSaved(true);
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('company.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('company.sub')}</Text>
        {load !== 'ready' ? (
          <FormNotReady state={load} onRetry={() => setAttempt((n) => n + 1)} />
        ) : (
          <>
            <Field testID="company-name" label={t('company.name')} value={name} onChangeText={setName} />
            <ChipSelect<OrgType>
              label={t('company.type')}
              value={type}
              onChange={(v) => v && setType(v)}
              options={[
                { value: 'owner', label: t('company.typeOwner') },
                { value: 'management', label: t('company.typeManagement') },
                { value: 'captain', label: t('company.typeCaptain') },
              ]}
            />
            <Field
              label={t('company.billingEmail')}
              value={billingEmail}
              onChangeText={setBillingEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <ErrorText>{error}</ErrorText>
            {saved ? (
              <View className="mb-3">
                <Pill tone="green">{t('company.saved')}</Pill>
              </View>
            ) : null}
            <FriendlyButton testID="save-company" title={busy ? t('common.loading') : t('company.save')} onPress={save} disabled={busy} />
          </>
        )}
      </ScrollView>
      <View className="border-t border-[#E7DED1] bg-white">
        <InfoRow icon="⛵" title={t('account.myBoats')} subtitle={t('account.myBoatsSub')} onPress={() => router.push('/boats')} />
      </View>
    </View>
  );
}
