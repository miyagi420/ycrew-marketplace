/**
 * Form inputs shared by the job and profile forms: a date field with a
 * calendar, single-choice chips, a toggle row and a port picker.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { MotionSwitch } from '@/components/motion';
import { Field, Label } from '@/components/ui';
import { addMonths, formatDate, monthGrid, todayIso, toIso } from '@/lib/dates';
import { searchPorts, type Port } from '@/lib/ports';
import { useRoleTheme } from '@/lib/theme';

// ---------------------------------------------------------------------------
// DateField — type YYYY-MM-DD or pick from a calendar.
// ---------------------------------------------------------------------------
export function DateField({
  label,
  value,
  onChange,
  min,
  testID,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const theme = useRoleTheme();
  const [open, setOpen] = useState(false);
  const pretty = formatDate(value, i18n.language);

  return (
    <View className="mb-4">
      <Label>{label}</Label>
      <View className="flex-row items-center rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8]">
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChange}
          placeholder="YYYY-MM-DD"
          accessibilityLabel={label}
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          className="flex-1 px-4 py-3 text-base text-[#162B3A]"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('picker.openCalendar')}
          onPress={() => setOpen(true)}
          className="px-4 py-3">
          <Text className="text-sm font-semibold" style={{ color: theme.accent }}>
            {t('picker.calendar')}
          </Text>
        </Pressable>
      </View>
      {pretty ? <Text className="ml-1 mt-1 text-xs text-[#5C6E7A]">{pretty}</Text> : null}
      <CalendarModal
        key={open ? 'open' : 'closed'}
        visible={open}
        value={value}
        min={min}
        onClose={() => setOpen(false)}
        onPick={(iso) => {
          onChange(iso);
          setOpen(false);
        }}
      />
    </View>
  );
}

function CalendarModal({
  visible,
  value,
  min,
  onClose,
  onPick,
}: {
  visible: boolean;
  value: string;
  min?: string;
  onClose: () => void;
  onPick: (iso: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useRoleTheme();
  const start = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : (min ?? todayIso());
  const [cursor, setCursor] = useState(() => ({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)) - 1,
  }));
  const cells = monthGrid(cursor.year, cursor.month);
  const monthName = new Date(Date.UTC(cursor.year, cursor.month, 1)).toLocaleDateString(i18n.language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  // Monday-first weekday initials in the user's language (2024-01-01 was a Monday).
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(i18n.language, { weekday: 'narrow', timeZone: 'UTC' }),
  );
  const move = (delta: number) => setCursor((c) => addMonths(c.year, c.month, delta));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessible={false} className="flex-1 items-center justify-center bg-black/40 px-6" onPress={onClose}>
        <Pressable accessible={false} className="w-full max-w-sm rounded-3xl bg-white p-5" onPress={() => {}}>
          <View className="mb-3 flex-row items-center justify-between">
            <Pressable accessibilityRole="button" accessibilityLabel={t('picker.prevMonth')} onPress={() => move(-1)} className="px-3 py-2">
              <Text className="text-2xl text-[#162B3A]">‹</Text>
            </Pressable>
            <Text className="text-lg font-semibold capitalize text-[#162B3A]">{monthName}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('picker.nextMonth')} onPress={() => move(1)} className="px-3 py-2">
              <Text className="text-2xl text-[#162B3A]">›</Text>
            </Pressable>
          </View>
          <View className="flex-row">
            {weekdays.map((w, i) => (
              <Text key={i} className="flex-1 pb-2 text-center text-xs uppercase text-[#5C6E7A]">
                {w}
              </Text>
            ))}
          </View>
          <View className="flex-row flex-wrap">
            {cells.map((day, i) => {
              if (day == null) return <View key={i} style={{ width: `${100 / 7}%` }} className="h-11" />;
              const iso = toIso(cursor.year, cursor.month, day);
              const disabled = !!min && iso < min;
              const selected = iso === value;
              return (
                <Pressable
                  accessibilityRole="button"
                  key={i}
                  disabled={disabled}
                  onPress={() => onPick(iso)}
                  style={{ width: `${100 / 7}%` }}
                  className="h-11 items-center justify-center">
                  <View
                    className="h-9 w-9 items-center justify-center rounded-full"
                    style={selected ? { backgroundColor: theme.primary } : undefined}>
                    <Text
                      className={`text-base ${disabled ? 'text-slate-300' : ''}`}
                      style={selected ? { color: theme.onPrimary, fontWeight: '600' } : disabled ? undefined : { color: '#162B3A' }}>
                      {day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View className="mt-3 flex-row justify-between">
            <Pressable accessibilityRole="button" onPress={() => onPick('')} className="px-2 py-2">
              <Text className="text-base text-slate-500">{t('picker.clear')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} className="px-2 py-2">
              <Text className="text-base font-semibold" style={{ color: theme.accent }}>
                {t('picker.close')}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// ChipSelect — one choice from a few options.
// ---------------------------------------------------------------------------
export function ChipSelect<T extends string>({
  label,
  options,
  value,
  onChange,
  allowNone = false,
}: {
  label?: string;
  options: { value: T; label: string; testID?: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
  allowNone?: boolean;
}) {
  const theme = useRoleTheme();
  return (
    <View className="mb-4">
      {label ? <Label>{label}</Label> : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              testID={o.testID}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(selected && allowNone ? null : o.value)}
              className="min-h-[44px] justify-center rounded-full border px-4 py-2"
              style={
                selected
                  ? { borderColor: theme.accent, backgroundColor: theme.accentSoft }
                  : { borderColor: '#D9CFC0', backgroundColor: '#FFFDF8' }
              }>
              <Text style={{ color: selected ? theme.accent : '#334155', fontWeight: selected ? '600' : '400' }}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// ToggleRow — a labelled on/off switch.
// ---------------------------------------------------------------------------
export function ToggleRow({
  label,
  hint,
  value,
  onChange,
  testID,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testID?: string;
}) {
  const theme = useRoleTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      // react-native-web ignores accessibilityState; without this, screen readers
      // on the web cannot tell whether the switch is on.
      aria-checked={value}
      onPress={() => onChange(!value)}
      className="mb-3 flex-row items-center">
      <View className="flex-1 pr-3">
        <Text className="text-base text-[#162B3A]">{label}</Text>
        {hint ? <Text className="mt-0.5 text-sm text-[#5C6E7A]">{hint}</Text> : null}
      </View>
      <MotionSwitch value={value} on={theme.accent} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// PortPicker — pick a known port, or enter coordinates by hand.
// ---------------------------------------------------------------------------
export function PortPicker({
  label,
  hint,
  place,
  lat,
  lng,
  onChange,
}: {
  label: string;
  hint?: string;
  place: string;
  lat: string;
  lng: string;
  onChange: (next: { place: string; lat: string; lng: string }) => void;
}) {
  const { t } = useTranslation();
  const theme = useRoleTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState(false);
  const results = searchPorts(query);
  const hasPosition = lat.trim() !== '' && lng.trim() !== '';

  const pick = (p: Port) => {
    onChange({ place: p.label, lat: String(p.lat), lng: String(p.lng) });
    setOpen(false);
    setQuery('');
  };

  return (
    <View className="mb-4">
      <Label>{label}</Label>
      {hint ? <Text className="mb-2 text-sm text-[#5C6E7A]">{hint}</Text> : null}
      <Pressable
        accessibilityRole="button"
        testID="port-picker"
        onPress={() => setOpen(true)}
        className="flex-row items-center justify-between rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8] px-4 py-3">
        <Text className={`flex-1 text-base ${place ? 'text-[#162B3A]' : 'text-[#5C6E7A]'}`} numberOfLines={1}>
          {place || t('picker.choosePort')}
        </Text>
        <Text className="text-sm font-semibold" style={{ color: theme.accent }}>
          {t('picker.change')}
        </Text>
      </Pressable>
      <View className="mt-2 flex-row gap-4">
        <Pressable accessibilityRole="button" onPress={() => setManual((v) => !v)}>
          <Text className="text-sm" style={{ color: theme.accent }}>
            {manual ? t('picker.hideCoords') : t('picker.enterCoords')}
          </Text>
        </Pressable>
        {place || hasPosition ? (
          <Pressable accessibilityRole="button" onPress={() => onChange({ place: '', lat: '', lng: '' })}>
            <Text className="text-sm text-slate-500">{t('picker.removeLocation')}</Text>
          </Pressable>
        ) : null}
      </View>
      {manual ? (
        <View className="mt-3">
          <Field label={t('owner.portArea')} value={place} onChangeText={(v) => onChange({ place: v, lat, lng })} />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Field
                label={t('owner.latitude')}
                value={lat}
                onChangeText={(v) => onChange({ place, lat: v, lng })}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View className="flex-1">
              <Field
                label={t('owner.longitude')}
                value={lng}
                onChangeText={(v) => onChange({ place, lat, lng: v })}
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>
        </View>
      ) : null}

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="max-h-[80%] rounded-t-3xl bg-white px-5 pb-8 pt-5">
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="text-xl font-semibold text-[#162B3A]">{t('picker.choosePort')}</Text>
              <Pressable accessibilityRole="button" onPress={() => setOpen(false)} className="px-2 py-1">
                <Text className="text-base font-semibold" style={{ color: theme.accent }}>
                  {t('picker.close')}
                </Text>
              </Pressable>
            </View>
            <TextInput
              testID="port-search"
              value={query}
              onChangeText={setQuery}
              placeholder={t('picker.searchPorts')}
              accessibilityLabel={t('picker.searchPorts')}
              placeholderTextColor="#64748B"
              autoFocus
              className="mb-3 rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8] px-4 py-3 text-base text-[#162B3A]"
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {results.map((p) => (
                <Pressable
                  accessibilityRole="button"
                  key={p.label}
                  testID="port-option"
                  onPress={() => pick(p)}
                  className="border-b border-slate-100 py-3 active:bg-slate-50">
                  <Text className="text-base text-[#162B3A]">{p.label}</Text>
                </Pressable>
              ))}
              {results.length === 0 ? (
                <Text className="py-6 text-center text-slate-500">{t('picker.noPorts')}</Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
