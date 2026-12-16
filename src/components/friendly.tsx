import { ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { GlideIndicator, ProgressFill, useTabBoxes } from '@/components/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { isEmployerRole, useAuth } from '@/lib/auth';
import { countUnread } from '@/lib/conversations';
import { useUnreadNotifications } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { useRoleTheme } from '@/lib/theme';

type TabKey = 'browse' | 'trips' | 'messages' | 'account';

const crewNav = [
  { key: 'browse', tkey: 'harbor', icon: '⌁', href: '/(crew)' },
  { key: 'trips', tkey: 'voyages', icon: '≋', href: '/applications' },
  { key: 'messages', tkey: 'comms', icon: '□', href: '/messages' },
  { key: 'account', tkey: 'more', icon: '◉', href: '/account' },
] as const;

// Employers have one home (the hiring desk), so no separate "Jobs" tab.
const ownerNav = [
  { key: 'trips', tkey: 'hiring', icon: '≋', href: '/(owner)' },
  { key: 'messages', tkey: 'comms', icon: '□', href: '/messages' },
  { key: 'account', tkey: 'more', icon: '◉', href: '/account' },
] as const;

/** Unread messages for the signed-in user, kept live via Realtime. */
function useUnreadCount(): number {
  const { session } = useAuth();
  const me = session?.user?.id;
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!me) return;
    const refresh = () => countUnread(me).then(setCount);
    refresh();
    // Screens stay mounted in the stack, so each nav needs its own channel.
    const channel = supabase
      .channel(`unread:${me}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${me}` }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [me]);
  return count;
}

/** Bell that opens the notifications list, with an unread count. */
export function NotificationBell() {
  const router = useRouter();
  const { t } = useTranslation();
  const unread = useUnreadNotifications();
  return (
    <Pressable
      accessibilityRole="button"
      testID="notification-bell"
      // Includes the visible count, so what is read out matches what is shown.
      accessibilityLabel={
        unread > 0 ? `${t('notifications.title')}, ${t('notifications.unread', { count: unread })}` : t('notifications.title')
      }
      onPress={() => router.push('/notifications')}
      className="h-12 w-12 items-center justify-center rounded-full border border-[#E7DED1] bg-white">
      <Text className="text-xl">🔔</Text>
      {unread > 0 ? (
        <View className="absolute -right-0.5 -top-0.5 h-5 min-w-5 items-center justify-center rounded-full bg-[#B45125] px-1">
          <Text className="text-[11px] font-bold text-white">{unread > 9 ? '9+' : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function FriendlyPage({
  children,
  activeTab,
}: {
  children: ReactNode;
  activeTab?: TabKey;
}) {
  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <View className="flex-1">{children}</View>
      {activeTab ? <BottomNav active={activeTab} /> : null}
    </View>
  );
}

export function PageHeader({
  title,
  right,
}: {
  title: string;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const theme = useRoleTheme();
  return (
    <View
      className="border-b border-[#E7DED1] bg-[#F7F4ED] px-6 pb-4"
      style={{ paddingTop: insets.top + 18 }}>
      <View className="flex-row items-center justify-between">
        <Text className="text-4xl font-semibold" style={{ color: theme.headerTitle }}>
          {title}
        </Text>
        {right}
      </View>
    </View>
  );
}

export function BackHeader({
  onBack,
  title,
  right,
}: {
  onBack: () => void;
  title?: string;
  right?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const theme = useRoleTheme();
  return (
    <View
      className="flex-row items-center border-b border-[#E7DED1] bg-[#F7F4ED] px-4 pb-4"
      style={{ paddingTop: insets.top + 18 }}>
      <Pressable accessibilityRole="button" onPress={onBack} className="h-10 w-10 items-center justify-center">
        <Text className="text-4xl" style={{ color: theme.headerTitle }}>
          ‹
        </Text>
      </Pressable>
      {title ? (
        <Text className="flex-1 text-2xl font-semibold" style={{ color: theme.headerTitle }} numberOfLines={1}>
          {title}
        </Text>
      ) : (
        <View className="flex-1" />
      )}
      {right ?? <View className="h-10 w-10" />}
    </View>
  );
}

export function BottomNav({ active }: { active: TabKey }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const theme = useRoleTheme();
  const { role } = useAuth();
  const nav = isEmployerRole(role) ? ownerNav : crewNav;
  const unread = useUnreadCount();

  // The home tab stays underneath, with at most one other tab on top of it.
  // Pushing on every tap would keep each visited screen mounted (and live) forever.
  const home = nav[0];
  const open = (item: (typeof nav)[number]) => {
    if (item.key === active) return;
    if (item.key === home.key) router.dismissTo(home.href);
    else if (active === home.key) router.push(item.href);
    else router.replace(item.href);
  };

  return (
    <View
      className="border-t border-[#E7DED1] bg-[#FFFDF8] px-2 pt-2"
      style={{ paddingBottom: Math.max(insets.bottom, 10) }}>
      <View className="flex-row justify-between">
        {nav.map((item) => {
          const selected = active === item.key;
          const color = selected ? theme.accent : theme.navInactive;
          return (
            <Pressable
              accessibilityRole="button"
              key={item.key}
              testID={`tab-${item.key}`}
              onPress={() => open(item)}
              className="min-w-0 flex-1 items-center py-1">
              <View className="relative">
                <Text className="text-3xl" style={{ color }}>
                  {item.icon}
                </Text>
                {item.key === 'messages' && unread > 0 ? (
                  <View className="absolute -right-3 -top-1 h-5 min-w-5 items-center justify-center rounded-full bg-[#E66E3A] px-1">
                    <Text className="text-[11px] font-bold text-white">{unread > 9 ? '9+' : unread}</Text>
                  </View>
                ) : null}
              </View>
              <Text className="mt-0.5 text-sm" style={{ color }}>
                {t(`nav.${item.tkey}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SegmentedTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: string; label: string }[];
  active: string;
  onChange: (tab: string) => void;
}) {
  const theme = useRoleTheme();
  const { boxes, onLayoutFor } = useTabBoxes();
  const index = Math.max(0, tabs.findIndex((tab) => tab.key === active));
  return (
    <View accessibilityRole="tablist" className="flex-row border-b border-[#E7DED1] bg-[#F7F4ED] px-4">
      <GlideIndicator
        boxes={boxes}
        index={index}
        inset={24}
        testID="tab-indicator"
        style={{ bottom: 16, height: 4, borderRadius: 999, backgroundColor: theme.accent }}
      />
      {tabs.map((tab, i) => {
        const selected = active === tab.key;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            onLayout={onLayoutFor(i)}
            onPress={() => onChange(tab.key)}
            className="flex-1 items-center py-4">
            <Text className="text-lg" style={{ color: selected ? theme.accent : '#162B3A' }}>
              {tab.label}
            </Text>
            <View className="mt-3 h-1" />
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBars({ step, total }: { step: number; total: number }) {
  return (
    <View className="flex-row gap-2">
      {Array.from({ length: total }).map((_, index) => (
        <View
          key={index}
          className={`h-1.5 flex-1 rounded-full ${
            index <= step ? 'bg-[#E66E3A]' : 'bg-[#E7DED1]'
          }`}
        />
      ))}
    </View>
  );
}

export function FriendlyButton({
  title,
  onPress,
  testID,
  disabled,
  loading = false,
}: {
  title: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  /** Working: the button fills like a progress bar. */
  loading?: boolean;
}) {
  const theme = useRoleTheme();
  return (
    <Pressable
      testID={testID}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: loading }}
      // react-native-web ignores accessibilityState; screen readers need this.
      aria-disabled={Boolean(disabled || loading)}
      aria-busy={loading}
      onPress={onPress}
      style={{ backgroundColor: theme.primary }}
      className={`items-center overflow-hidden rounded-2xl py-4 active:opacity-80 ${disabled && !loading ? 'opacity-40' : ''}`}>
      <ProgressFill active={loading} color="rgba(255,255,255,0.28)" />
      <Text className="text-lg font-medium" style={{ color: theme.onPrimary }}>
        {title}
      </Text>
    </Pressable>
  );
}

export function InfoRow({
  icon,
  title,
  subtitle,
  onPress,
  badge,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  badge?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center px-6 py-4">
      <View className="relative mr-4 w-10 items-center">
        <Text className="text-3xl text-slate-800">{icon}</Text>
        {badge ? (
          <View className="absolute -right-1 -top-1 h-5 w-5 items-center justify-center rounded-full bg-[#E66E3A]">
            <Text className="text-xs font-semibold text-white">!</Text>
          </View>
        ) : null}
      </View>
      <View className="flex-1">
        <Text className="text-2xl text-slate-950">{title}</Text>
        {subtitle ? <Text className="mt-1 text-lg text-slate-500">{subtitle}</Text> : null}
      </View>
      <Text className="text-4xl text-slate-700">›</Text>
    </Pressable>
  );
}
