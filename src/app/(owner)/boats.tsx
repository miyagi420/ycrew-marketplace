import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader, FriendlyButton } from '@/components/friendly';
import { Card, ErrorText, Field } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

type Boat = {
  id: string;
  name: string;
  type: string;
  length_m: number | null;
  homeport: string | null;
};

export default function MyBoats() {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const theme = useRoleTheme();
  const uid = session!.user.id;

  const [boats, setBoats] = useState<Boat[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [lengthM, setLengthM] = useState('');
  const [homeport, setHomeport] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    const { data: members } = await supabase
      .from('owner_org_members')
      .select('org_id')
      .eq('user_id', uid);
    const orgIds = (members ?? []).map((m) => m.org_id);
    if (!orgIds.length) {
      setBoats([]);
      return;
    }
    const { data } = await supabase
      .from('vessels')
      .select('id,name,type,length_m,homeport')
      .in('owner_org_id', orgIds)
      .order('created_at', { ascending: false });
    setBoats((data ?? []) as Boat[]);
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  const ensureOrg = async (): Promise<string | null> => {
    const { data: members } = await supabase
      .from('owner_org_members')
      .select('org_id')
      .eq('user_id', uid)
      .limit(1);
    if (members && members.length) return members[0].org_id;
    const { data, error: err } = await supabase.rpc('create_owner_org', { p_name: 'My fleet' });
    if (err) {
      setError(err.message);
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data as any)?.id ?? null;
  };

  const add = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t('boats.requiredName'));
      return;
    }
    setBusy(true);
    const orgId = await ensureOrg();
    if (!orgId) {
      setBusy(false);
      return;
    }
    const { error: err } = await supabase.from('vessels').insert({
      owner_org_id: orgId,
      name: name.trim(),
      type: type.trim() || 'Yacht',
      length_m: lengthM ? Number(lengthM) : null,
      homeport: homeport.trim() || null,
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setName('');
    setType('');
    setLengthM('');
    setHomeport('');
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    load();
  };

  const remove = async (id: string) => {
    await supabase.from('vessels').delete().eq('id', id);
    load();
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('boats.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('boats.sub')}</Text>

        {boats.length === 0 ? (
          <Text className="mb-5 text-base text-[#8A7E6C]">{t('boats.empty')}</Text>
        ) : (
          boats.map((b) => (
            <Card key={b.id}>
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-xl font-semibold text-[#162B3A]">{b.name}</Text>
                  <Text className="mt-1 text-base text-[#5C6E7A]">
                    {[b.type, b.length_m ? `${b.length_m} m` : null, b.homeport]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Pressable onPress={() => remove(b.id)} hitSlop={8}>
                  <Text className="text-base text-red-600">{t('boats.remove')}</Text>
                </Pressable>
              </View>
            </Card>
          ))
        )}

        <Text className="mb-2 mt-6 text-xl font-semibold text-[#162B3A]">{t('boats.add')}</Text>
        <Field label={t('boats.name')} value={name} onChangeText={setName} />
        <Field label={t('boats.type')} value={type} onChangeText={setType} />
        <Field
          label={t('boats.lengthM')}
          value={lengthM}
          onChangeText={setLengthM}
          keyboardType="numeric"
        />
        <Field label={t('boats.homeport')} value={homeport} onChangeText={setHomeport} />
        <ErrorText>{error}</ErrorText>
        {saved ? (
          <Text className="mb-2 text-sm" style={{ color: theme.accent }}>
            {t('boats.saved')}
          </Text>
        ) : null}
        <FriendlyButton title={busy ? t('common.loading') : t('boats.save')} onPress={add} disabled={busy} />
      </ScrollView>
    </View>
  );
}
