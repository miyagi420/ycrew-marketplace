import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

// Small, purposeful motion used across the app. Every piece checks the
// system "reduce motion" setting: decorative movement is dropped and only
// plain fades or functional progress (e.g. the hold-to-confirm fill) remain.

const OUT = Easing.out(Easing.cubic);

// ---------------------------------------------------------------------------
// Switch knob that stretches while it slides and lands round.
// ---------------------------------------------------------------------------
const TRACK_INNER = 44; // 48px track minus 2px padding each side
const KNOB = 24;
const STRETCH = 10;

export function MotionSwitch({ value, on, off = '#CBD5E1' }: { value: boolean; on: string; off?: string }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    p.value = reduce ? (value ? 1 : 0) : withTiming(value ? 1 : 0, { duration: 280, easing: OUT });
  }, [value, reduce, p]);

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [off, on]),
  }));
  const knob = useAnimatedStyle(() => {
    const q = Math.min(1, Math.max(0, p.value));
    const extra = STRETCH * (1 - Math.abs(2 * q - 1));
    const width = KNOB + extra;
    return { width, transform: [{ translateX: q * (TRACK_INNER - width) }] };
  });

  return (
    <Animated.View style={[{ height: 28, width: 48, borderRadius: 14, padding: 2, justifyContent: 'center' }, track]}>
      <Animated.View
        style={[
          {
            height: KNOB,
            borderRadius: KNOB / 2,
            backgroundColor: '#fff',
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 2,
            shadowOffset: { width: 0, height: 1 },
          },
          knob,
        ]}
      />
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Tab indicator that glides: the leading edge moves first, the back catches up.
// ---------------------------------------------------------------------------
type Box = { x: number; width: number };

/** Collects the position of each tab so the indicator knows where to go. */
export function useTabBoxes() {
  const [boxes, setBoxes] = useState<Record<number, Box>>({});
  const onLayoutFor = useCallback(
    (i: number) => (e: LayoutChangeEvent) => {
      const { x, width } = e.nativeEvent.layout;
      setBoxes((b) => (b[i]?.x === x && b[i]?.width === width ? b : { ...b, [i]: { x, width } }));
    },
    [],
  );
  return { boxes, onLayoutFor };
}

export function GlideIndicator({
  boxes,
  index,
  inset = 0,
  style,
  testID,
}: {
  boxes: Record<number, Box>;
  index: number;
  inset?: number;
  style: object;
  testID?: string;
}) {
  const reduce = useReducedMotion();
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const prev = useRef<number | null>(null);
  const box = boxes[index];

  useEffect(() => {
    if (!box) return;
    const L = box.x + inset;
    const R = box.x + box.width - inset;
    const first = prev.current === null;
    const forward = prev.current !== null && index > prev.current;
    const moved = prev.current !== index;
    prev.current = index;
    if (first || reduce || !moved) {
      left.value = L;
      right.value = R;
      return;
    }
    const lead = { duration: 170, easing: OUT };
    const trail = { duration: 340, easing: OUT };
    if (forward) {
      right.value = withTiming(R, lead);
      left.value = withTiming(L, trail);
    } else {
      left.value = withTiming(L, lead);
      right.value = withTiming(R, trail);
    }
  }, [box, index, inset, reduce, left, right]);

  const anim = useAnimatedStyle(() => ({ left: left.value, width: Math.max(0, right.value - left.value) }));
  if (!box) return null;
  return <Animated.View testID={testID} pointerEvents="none" style={[{ position: 'absolute' }, style, anim]} />;
}

/** Pill-shaped tabs with a gliding pill behind the selected one. */
export function PillTabs<K extends string>({
  tabs,
  active,
  onChange,
  testIDPrefix,
}: {
  tabs: { key: K; label: string }[];
  active: K;
  onChange: (k: K) => void;
  testIDPrefix?: string;
}) {
  const { boxes, onLayoutFor } = useTabBoxes();
  const index = Math.max(0, tabs.findIndex((tab) => tab.key === active));
  return (
    <View accessibilityRole="tablist" className="flex-row gap-2 self-start rounded-full border border-[#D9CFC0] bg-[#FFFDF8] p-1">
      <GlideIndicator boxes={boxes} index={index} style={{ top: 4, bottom: 4, borderRadius: 999, backgroundColor: '#162B3A' }} />
      {tabs.map((tab, i) => {
        const selected = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            testID={testIDPrefix ? `${testIDPrefix}${tab.key}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            onLayout={onLayoutFor(i)}
            onPress={() => onChange(tab.key)}
            className="min-h-[40px] justify-center rounded-full px-4">
            <Text className={selected ? 'font-semibold text-white' : 'text-[#162B3A]'}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Loading skeletons that hand over to the real content with a fade.
// ---------------------------------------------------------------------------
function usePulse() {
  const reduce = useReducedMotion();
  const o = useSharedValue(reduce ? 0.8 : 0.55);
  useEffect(() => {
    if (reduce) return;
    o.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.55, { duration: 700 })), -1);
  }, [reduce, o]);
  return useAnimatedStyle(() => ({ opacity: o.value }));
}

function Bone({ w, h, mt = 0 }: { w: `${number}%`; h: number; mt?: number }) {
  return <View style={{ width: w, height: h, marginTop: mt, borderRadius: 8, backgroundColor: '#E7DED1' }} />;
}

/** Placeholder cards shown while a list loads for the first time. */
export function SkeletonList({ count = 3, testID = 'skeleton' }: { count?: number; testID?: string }) {
  const { t } = useTranslation();
  const pulse = usePulse();
  return (
    <Animated.View
      testID={testID}
      style={pulse}
      accessibilityRole="progressbar"
      accessibilityLabel={t('common.loading')}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} className="mb-3 rounded-3xl border border-[#E7DED1] bg-[#FFFDF8] p-4">
          <Bone w="55%" h={18} />
          <Bone w="35%" h={12} mt={10} />
          <Bone w="90%" h={12} mt={14} />
          <Bone w="70%" h={12} mt={8} />
        </View>
      ))}
    </Animated.View>
  );
}

/** Fades content in when it replaces a skeleton or spinner. */
export function Reveal({ children }: { children: ReactNode }) {
  return <Animated.View entering={FadeIn.duration(260)}>{children}</Animated.View>;
}

// ---------------------------------------------------------------------------
// Hold to confirm (or tap twice) for actions that can't be undone.
// ---------------------------------------------------------------------------
export const HOLD_MS = 1000;

export function HoldToConfirm({
  label,
  armedLabel,
  armedNote,
  onConfirm,
  busy = false,
  busyLabel,
  solid = false,
  testID,
}: {
  label: string;
  /** Shown after one tap: the next tap confirms. */
  armedLabel?: string;
  /** Extra explanation shown under the button after one tap. */
  armedNote?: string;
  onConfirm: () => void;
  busy?: boolean;
  busyLabel?: string;
  /** Red filled button (for a final step) instead of a red outline. */
  solid?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  const [armed, setArmed] = useState(false);
  const fill = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(false);

  // An armed button quietly disarms if the person walks away.
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(id);
  }, [armed]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // The fill is progress information, so it runs even with reduce motion on.
  const never = { reduceMotion: ReduceMotion.Never };
  const pressIn = () => {
    if (busy) return;
    done.current = false;
    fill.value = withTiming(1, { duration: HOLD_MS, easing: Easing.linear, ...never });
    timer.current = setTimeout(() => {
      done.current = true;
      setArmed(false);
      onConfirm();
      fill.value = withDelay(250, withTiming(0, { duration: 200, ...never }));
    }, HOLD_MS);
  };
  const pressOut = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!done.current) fill.value = withTiming(0, { duration: 250, easing: OUT, ...never });
  };
  const press = () => {
    if (busy || done.current) return;
    if (armed) {
      setArmed(false);
      onConfirm();
    } else setArmed(true);
  };

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  const text = busy && busyLabel ? busyLabel : armed && armedLabel ? armedLabel : label;

  return (
    <View className="mb-3">
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityHint={t('common.holdHint')}
        accessibilityState={{ disabled: busy }}
        aria-disabled={busy}
        disabled={busy}
        onPressIn={pressIn}
        onPressOut={pressOut}
        onPress={press}
        style={solid ? { backgroundColor: '#DC2626' } : { borderWidth: 1, borderColor: '#FCA5A5', backgroundColor: '#FFFDF8' }}
        className={`overflow-hidden rounded-2xl py-4 ${busy ? 'opacity-60' : ''}`}>
        <Animated.View
          pointerEvents="none"
          style={[
            { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: solid ? '#991B1B' : '#FEE2E2' },
            fillStyle,
          ]}
        />
        <Text className={`text-center text-base font-semibold ${solid ? 'text-white' : 'text-red-700'}`}>{text}</Text>
      </Pressable>
      <Text className="mt-1 text-center text-xs text-[#5C6E7A]">
        {armed && armedNote ? armedNote : t('common.holdHint')}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Button that turns into a progress bar while it works, then back.
// ---------------------------------------------------------------------------
/** A fill that creeps toward the end while `active`, then completes and fades. */
export function ProgressFill({ active, color }: { active: boolean; color: string }) {
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  const o = useSharedValue(0);
  const was = useRef(false);

  useEffect(() => {
    if (active && !was.current) {
      o.value = 1;
      w.value = 0;
      // Fast at first, then slower: honest about not knowing the exact end.
      w.value = reduce
        ? 0.6
        : withSequence(withTiming(0.6, { duration: 700, easing: OUT }), withTiming(0.9, { duration: 6000, easing: OUT }));
    } else if (!active && was.current) {
      w.value = withTiming(1, { duration: 180, reduceMotion: ReduceMotion.Never });
      o.value = withDelay(200, withTiming(0, { duration: 250, reduceMotion: ReduceMotion.Never }));
    }
    was.current = active;
  }, [active, reduce, w, o]);

  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%`, opacity: o.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color }, style]}
    />
  );
}

// ---------------------------------------------------------------------------
// Menu that grows out of the button that opened it.
// ---------------------------------------------------------------------------
export function PopMenu({
  children,
  origin = 'top right',
  testID,
}: {
  children: ReactNode;
  origin?: 'top right' | 'top left';
  testID?: string;
}) {
  const reduce = useReducedMotion();
  const s = useSharedValue(reduce ? 1 : 0.85);
  const o = useSharedValue(0);
  useEffect(() => {
    s.value = withTiming(1, { duration: 180, easing: OUT });
    o.value = withTiming(1, { duration: 140 });
  }, [s, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return (
    <Animated.View testID={testID} style={[{ transformOrigin: origin }, style]}>
      {children}
    </Animated.View>
  );
}
