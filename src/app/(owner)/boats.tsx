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
  const uid = session?.user?.id ?? '';

  const [boats, setBoats] = useState<Boat[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [lengthM, setLengthM] = useState('');
  const [homeport, setHomeport] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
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

  const clearForm = () => {
    setEditingId(null);
    setName('');
    setType('');
    setLengthM('');
    setHomeport('');
  };

  const startEdit = (b: Boat) => {
    setError(null);
    setEditingId(b.id);
    setName(b.name);
    setType(b.type);
    setLengthM(b.length_m != null ? String(b.length_m) : '');
    setHomeport(b.homeport ?? '');
  };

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

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t('boats.requiredName'));
      return;
    }
    setBusy(true);
    const fields = {
      name: name.trim(),
      type: type.trim() || 'Yacht',
      length_m: lengthM ? Number(lengthM) : null,
      homeport: homeport.trim() || null,
    };

    let err = null;
    if (editingId) {
      ({ error: err } = await supabase.from('vessels').update(fields).eq('id', editingId));
    } else {
      const orgId = await ensureOrg();
      if (!orgId) {
        setBusy(false);
        return;
      }
      ({ error: err } = await supabase.from('vessels').insert({ owner_org_id: orgId, ...fields }));
    }
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    clearForm();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    load();
  };

  const remove = async (id: string) => {
    if (editingId === id) clearForm();
    await supabase.from('vessels').delete().eq('id', id);
    load();
  };

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader onBack={() => router.back()} title={t('boats.title')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text className="mb-5 text-base text-[#5C6E7A]">{t('boats.sub')}</Text>

        {boats.length === 0 ? (
          <Text className="mb-5 text-base text-[#8A7E6C]">{t('boats.empty')}</Text>
        ) : (
          boats.map((b) => {
            const editing = editingId === b.id;
            return (
              <Card key={b.id}>
                <View className="flex-row items-center justify-between">
                  <Pressable className="flex-1 pr-3" onPress={() => startEdit(b)}>
                    <Text className="text-xl font-semibold text-[#162B3A]">{b.name}</Text>
                    <Text className="mt-1 text-base text-[#5C6E7A]">
                      {[b.type, b.length_m ? `${b.length_m} m` : null, b.homeport]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    <Text className="mt-1 text-sm font-semibold" style={{ color: theme.accent }}>
                      {editing ? `${t('boats.editTitle')}…` : `${t('boats.edit')} ›`}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => remove(b.id)} hitSlop={8}>
                    <Text className="text-base text-red-600">{t('boats.remove')}</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}

        <Text className="mb-2 mt-6 text-xl font-semibold text-[#162B3A]">
          {editingId ? t('boats.editTitle') : t('boats.add')}
        </Text>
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
        <FriendlyButton title={busy ? t('common.loading') : t('boats.save')} onPress={submit} disabled={busy} />
        {editingId ? (
          <Pressable onPress={clearForm} className="mt-3 items-center py-2">
            <Text className="text-base text-[#5C6E7A]">{t('boats.cancel')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
