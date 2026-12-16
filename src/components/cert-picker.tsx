/**
 * Pick certificates from the catalogue: the ones usually asked for this
 * position first, the full list on demand, and free text for anything else.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Label } from '@/components/ui';
import { CERT_CODES, isCatalogueCert, normalizeCert, toggleCert } from '@/lib/certificates';
import { certLabel } from '@/lib/labels';
import { useRoleTheme } from '@/lib/theme';

export function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const theme = useRoleTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className="min-h-[44px] justify-center rounded-full border px-4 py-2"
      style={
        selected
          ? { borderColor: theme.accent, backgroundColor: theme.accentSoft }
          : { borderColor: '#D9CFC0', backgroundColor: '#FFFDF8' }
      }>
      <Text style={{ color: selected ? theme.accent : '#334155', fontWeight: selected ? '600' : '400' }}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

export function CertPicker({
  label,
  hint,
  suggestedTitle,
  value,
  onChange,
  suggested,
}: {
  label: string;
  hint?: string;
  /** Heading over the suggestions, e.g. "Usually asked for a Deckhand". */
  suggestedTitle?: string;
  value: string[];
  onChange: (next: string[]) => void;
  suggested: string[];
}) {
  const { t } = useTranslation();
  const theme = useRoleTheme();
  const [showAll, setShowAll] = useState(false);
  const [other, setOther] = useState('');

  const rest = CERT_CODES.filter((c) => !suggested.includes(c));
  // Selected certificates that are not shown in the suggestions (from the full list or typed).
  const extraSelected = value.filter((c) => !suggested.includes(c) && (!showAll || !isCatalogueCert(c)));
  const toggle = (code: string) => onChange(toggleCert(value, code));

  const addOther = () => {
    const code = normalizeCert(other);
    if (code && !value.includes(code)) onChange([...value, code]);
    setOther('');
  };

  return (
    <View className="mb-4">
      <Label>{label}</Label>
      {hint ? <Text className="mb-2 text-sm text-[#5C6E7A]">{hint}</Text> : null}
      {suggestedTitle ? <Text className="mb-2 text-sm font-semibold text-[#162B3A]">{suggestedTitle}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {suggested.map((c) => (
          <Chip key={c} testID={`cert-${c}`} label={certLabel(t, c)} selected={value.includes(c)} onPress={() => toggle(c)} />
        ))}
        {extraSelected.map((c) => (
          <Chip key={c} testID={`cert-${c}`} label={certLabel(t, c)} selected onPress={() => toggle(c)} />
        ))}
      </View>

      <Pressable accessibilityRole="button" testID="cert-show-all" onPress={() => setShowAll((s) => !s)} className="mt-3 self-start py-1">
        <Text style={{ color: theme.accent }} className="text-sm font-semibold">
          {showAll ? t('certPicker.fewer') : t('certPicker.more')}
        </Text>
      </Pressable>
      {showAll ? (
        <View className="mt-2 flex-row flex-wrap gap-2">
          {rest.map((c) => (
            <Chip key={c} testID={`cert-${c}`} label={certLabel(t, c)} selected={value.includes(c)} onPress={() => toggle(c)} />
          ))}
        </View>
      ) : null}

      <View className="mt-3 flex-row items-center gap-2">
        <TextInput
          testID="cert-other"
          value={other}
          onChangeText={setOther}
          onSubmitEditing={addOther}
          placeholder={t('certPicker.otherPlaceholder')}
          accessibilityLabel={t('certPicker.otherPlaceholder')}
          placeholderTextColor="#64748B"
          autoCapitalize="characters"
          maxLength={60}
          className="flex-1 rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8] px-4 py-3 text-base text-[#162B3A]"
        />
        <Pressable
          accessibilityRole="button"
          testID="cert-other-add"
          onPress={addOther}
          disabled={!other.trim()}
          className="rounded-2xl border px-4 py-3"
          style={{ borderColor: theme.accent, opacity: other.trim() ? 1 : 0.4 }}>
          <Text style={{ color: theme.accent }} className="font-semibold">
            {t('certPicker.add')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
