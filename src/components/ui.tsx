import { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';

import { ProgressFill, SkeletonList } from '@/components/motion';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRoleTheme } from '@/lib/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 };
  if (!scroll) {
    return (
      <View className="flex-1 bg-[#F7F4ED] px-5" style={pad}>
        {children}
      </View>
    );
  }
  return (
    <KeyboardAvoidingView className="flex-1 bg-[#F7F4ED]" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        className="flex-1 bg-[#F7F4ED]"
        contentContainerStyle={{ paddingHorizontal: 20, ...pad }}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function H1({ children }: { children: ReactNode }) {
  return <Text className="mb-1 text-4xl font-semibold leading-tight text-[#162B3A]">{children}</Text>;
}

export function Subtle({ children }: { children: ReactNode }) {
  return <Text className="mb-6 text-base leading-relaxed text-[#5C6E7A]">{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text className="mb-1.5 text-xs uppercase text-[#5C6E7A]">{children}</Text>;
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View className="mb-4">
      <Label>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#64748B"
        className="rounded-2xl border border-[#D9CFC0] bg-[#FFFDF8] px-4 py-3 text-base text-[#162B3A]"
        {...props}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline';
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const primary = variant === 'primary';
  const theme = useRoleTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      aria-busy={loading}
      style={
        primary
          ? { backgroundColor: theme.primary }
          : { borderWidth: 1, borderColor: theme.primary, backgroundColor: '#FFFDF8' }
      }
      className={`mb-3 items-center overflow-hidden rounded-2xl py-4 active:opacity-80 ${disabled && !loading ? 'opacity-50' : ''}`}>
      {/* While working, the button fills like a progress bar, then turns back. */}
      <ProgressFill active={loading} color={primary ? 'rgba(255,255,255,0.28)' : '#E7DED1'} />
      <Text className="text-base font-semibold" style={{ color: primary ? theme.onPrimary : theme.primary }}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View testID={testID} className="mb-3 rounded-3xl border border-[#E7DED1] bg-[#FFFDF8] p-4 shadow-sm">
      {children}
    </View>
  );
}

export function Pill({ children, tone = 'gold' }: { children: ReactNode; tone?: 'gold' | 'green' | 'muted' | 'red' }) {
  const tones = {
    gold: 'bg-[#FFE8D8] text-[#9A4520]',
    green: 'bg-emerald-100 text-emerald-700',
    muted: 'bg-slate-100 text-slate-600',
    red: 'bg-red-100 text-red-700',
  } as const;
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${tones[tone].split(' ')[0]}`}>
      <Text className={`text-xs font-medium ${tones[tone].split(' ')[1]}`}>{children}</Text>
    </View>
  );
}

export type LoadState = 'loading' | 'failed' | 'ready';

/**
 * Takes the place of an edit form until its data is there. An empty form that
 * can be saved would erase what is stored.
 */
export function FormNotReady({ state, onRetry }: { state: LoadState; onRetry: () => void }) {
  const { t } = useTranslation();
  if (state !== 'failed') return <SkeletonList count={2} />;
  return (
    <View className="my-6">
      <ErrorText>{t('common.loadFailed')}</ErrorText>
      <Button testID="load-retry" title={t('common.tryAgain')} variant="outline" onPress={onRetry} />
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  // Announced by screen readers as soon as it appears.
  return (
    <Text accessibilityLiveRegion="polite" aria-live="polite" className="mb-3 text-sm text-red-700">
      {children}
    </Text>
  );
}

/** An unticked-by-default checkbox for agreements and consent. */
export function Checkbox({
  label,
  checked,
  onChange,
  testID,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      // Set explicitly: the web build leaves aria-checked out when it is false.
      aria-checked={checked}
      accessibilityLabel={label}
      testID={testID}
      onPress={() => onChange(!checked)}
      className="mb-5 min-h-11 flex-row items-center gap-3 py-1">
      <View
        className={`h-6 w-6 items-center justify-center rounded-md border ${
          checked ? 'border-blue-800 bg-blue-800' : 'border-slate-500'
        }`}>
        {checked ? <Text className="text-white">✓</Text> : null}
      </View>
      <Text className="flex-1 text-sm text-slate-600">{label}</Text>
    </Pressable>
  );
}
