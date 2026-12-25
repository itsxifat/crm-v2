/** Swipeable rows, the floating button, counting numbers, entrances and small charts. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TextInput, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInDown, LinearTransition, SlideOutLeft, SlideOutRight, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Path } from 'react-native-svg';
import type { LucideIcon } from 'lucide-react-native';
import { ease, toSpring, useColors, useReducedMotion, type Tone } from '@/theme';
import { confirm, tick } from '@/lib/haptics';
import { Press } from './press';
import { T } from './text';

/** Items arrive one after another, only the first screenful and only once. */
export function Rise({ i = 0, children, style }: { i?: number; children: ReactNode; style?: any }) {
  return <Animated.View entering={i < 10 ? FadeInDown.delay(i * 34).duration(300).easing(Easing.out(Easing.cubic)) : undefined} layout={LinearTransition.duration(220)} style={style}>{children}</Animated.View>;
}

type Side = { label: string; icon: LucideIcon; tone: Tone; run: () => void | Promise<unknown>; stays?: boolean };
/** Swipe right for `right`, left for `left`. The same actions must also exist as buttons. */
export function Swipe({ left, right, children }: { left?: Side | null; right?: Side | null; children: ReactNode }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const past = useSharedValue(0);
  const LINE = Math.min(120, width * 0.3);
  const fire = (dir: number) => { confirm(); (dir > 0 ? right : left)?.run(); };
  const pan = usePanGesture({
    enabled: !!(left || right),
    activeOffsetX: [-14, 14], failOffsetY: [-10, 10],
    onUpdate: (e) => {
      const t = e.translationX;
      const allowed = (t > 0 && right) || (t < 0 && left);
      x.value = allowed ? t : t / 8;
      const p = !allowed ? 0 : t > LINE ? 1 : t < -LINE ? -1 : 0;
      if (p !== past.value) { past.value = p; if (p) scheduleOnRN(tick); }
    },
    onDeactivate: () => {
      const dir = past.value;
      past.value = 0;
      const side = dir > 0 ? right : left;
      if (dir && side) {
        scheduleOnRN(fire, dir);
        x.value = side.stays ? toSpring(0, 'slide', reduced) : withTiming(dir * width, { duration: 200, easing: ease });
        if (!side.stays) x.value = withDelay(900, withTiming(0, { duration: 0 }));
      } else x.value = toSpring(0, 'slide', reduced);
    },
  });
  const front = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View>
      {right && <Under side={right} x={x} dir={1} line={LINE} />}
      {left && <Under side={left} x={x} dir={-1} line={LINE} />}
      <GestureDetector gesture={pan}><Animated.View style={[{ backgroundColor: c.bg }, front]}>{children}</Animated.View></GestureDetector>
    </View>
  );
}
function Under({ side, x, dir, line }: { side: Side; x: SharedValue<number>; dir: 1 | -1; line: number }) {
  const c = useColors();
  const t = c.tone[side.tone];
  const back = useAnimatedStyle(() => ({ opacity: x.value * dir > 0 ? 1 : 0 }));
  const icon = useAnimatedStyle(() => { const p = Math.min(1, Math.max(0, (x.value * dir) / line)); return { transform: [{ scale: interpolate(p, [0, 0.9, 1], [0.6, 0.9, 1.12]) }], opacity: interpolate(p, [0, 0.4], [0, 1], 'clamp') }; });
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', inset: 0, backgroundColor: t.bg, justifyContent: 'center', alignItems: dir > 0 ? 'flex-start' : 'flex-end', paddingHorizontal: 26 }, back]}>
      <Animated.View style={[{ flexDirection: 'row', gap: 8, alignItems: 'center' }, icon]}><side.icon size={21} color={t.fg} strokeWidth={2.2} /><T v="label" color={t.fg}>{side.label}</T></Animated.View>
    </Animated.View>
  );
}
export const leaveRight = SlideOutRight.duration(200);
export const leaveLeft = SlideOutLeft.duration(200);

const Num = Animated.createAnimatedComponent(TextInput);
/** A figure that counts up to its value on the UI thread. */
export function CountUp({ value, format, size = 34, color, weight = '700' }: { value: number; format: 'int' | 'bdt'; size?: number; color?: string; weight?: '600' | '700' }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const n = useSharedValue(reduced ? value : 0);
  useEffect(() => { n.value = reduced ? value : withTiming(value, { duration: 850, easing: Easing.out(Easing.exp) }); }, [value, n, reduced]);
  const text = (v: number) => {
    'worklet';
    const r = String(Math.abs(Math.round(v)));
    if (format === 'int') return r;
    const head = r.length > 3 ? r.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + r.slice(-3) : r;
    return `${v < 0 ? '−' : ''}৳${head}`;
  };
  const props = useAnimatedProps(() => ({ text: text(n.value), defaultValue: text(n.value) }) as any);
  return (
    <View accessible accessibilityLabel={text(value)}>
      <Num editable={false} caretHidden pointerEvents="none" importantForAccessibility="no" underlineColorAndroid="transparent" animatedProps={props} defaultValue={text(reduced ? value : 0)} allowFontScaling maxFontSizeMultiplier={1.2}
        style={{ padding: 0, margin: 0, fontFamily: 'Inter', fontWeight: weight, fontSize: size, height: size * 1.32, letterSpacing: -size * 0.03, color: color ?? c.text, fontVariant: ['tabular-nums'], includeFontPadding: false }} />
    </View>
  );
}

export function Fab({ icon: Icon, label, onPress, bottom }: { icon: LucideIcon; label: string; onPress: () => void; bottom: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const s = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { s.value = withDelay(160, toSpring(1, 'lock', reduced)); }, [s, reduced]);
  const pop = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value), transform: [{ scale: s.value }, { rotate: `${(1 - s.value) * -45}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', right: 18, bottom }, pop]}>
      <Press haptic scale={0.9} onPress={onPress} accessibilityLabel={label} style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', elevation: 4 }}>
        <Icon size={25} color={c.onPrimary} strokeWidth={2.2} />
      </Press>
    </Animated.View>
  );
}

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);
export function Ring({ value, size = 44, stroke = 4, tone = 'blue', children }: { value: number; size?: number; stroke?: number; tone?: Tone; children?: ReactNode }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2, len = 2 * Math.PI * r;
  const p = useSharedValue(0);
  useEffect(() => { p.value = withTiming(Math.min(1, Math.max(0, value)), { duration: reduced ? 0 : 700, easing: ease }); }, [value, p, reduced]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={stroke} fill="none" />
        <ACircle cx={size / 2} cy={size / 2} r={r} stroke={c.tone[tone].solid} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={len} animatedProps={props} />
      </Svg>
      {children}
    </View>
  );
}
export function Bar({ value, tone = 'blue', height = 6 }: { value: number; tone?: Tone; height?: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => { p.value = withTiming(Math.min(1, Math.max(0, value)), { duration: reduced ? 0 : 700, easing: ease }); }, [value, p, reduced]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return <View style={{ height, borderRadius: height, backgroundColor: c.press, overflow: 'hidden' }}><Animated.View style={[{ height, borderRadius: height, backgroundColor: c.tone[tone].solid }, fill]} /></View>;
}

/** Monthly bars with a value read-out: drag or tap across to read each month. */
export function MonthBars({ data, format, tone = 'blue', height = 132 }: { data: { label: string; value: number }[]; format: (n: number) => string; tone?: Tone; height?: number }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [on, setOn] = useState(data.length - 1);
  const last = useRef(on);
  const max = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  const pick = (x: number) => { const i = Math.min(data.length - 1, Math.max(0, Math.floor((x / Math.max(1, w)) * data.length))); if (i !== last.current) { last.current = i; tick(); setOn(i); } };
  const pan = usePanGesture({ activeOffsetX: [-6, 6], failOffsetY: [-12, 12], onUpdate: (e) => { scheduleOnRN(pick, e.x); } });
  const now = data[Math.min(on, data.length - 1)];
  if (!now) return null;
  return (
    <View accessible accessibilityLabel={data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 12 }}><T v="heading" num>{format(now.value)}</T><T v="small" tone="muted">{now.label}</T></View>
      <GestureDetector gesture={pan}>
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', alignItems: 'flex-end', height }}>
          {data.map((d, i) => (
            <Press key={d.label} scale={1} onPress={() => { last.current = i; tick(); setOn(i); }} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
              <GrowBar i={i} h={Math.max(3, (Math.abs(d.value) / max) * (height - 26))} color={i === on ? c.tone[d.value < 0 ? 'red' : tone].solid : c.press} />
              <T v="small" maxFontSizeMultiplier={1.1} tone={i === on ? 'text' : 'muted'} style={{ marginTop: 6 }}>{d.label.slice(0, 3)}</T>
            </Press>
          ))}
        </View>
      </GestureDetector>
    </View>
  );
}
function GrowBar({ h, i, color }: { h: number; i: number; color: string }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { p.value = withDelay(i * 45, toSpring(1, 'slide', reduced)); }, [p, i, reduced]);
  const s = useAnimatedStyle(() => ({ height: h * p.value }));
  return <Animated.View style={[{ width: '62%', maxWidth: 34, borderRadius: 7, backgroundColor: color }, s]} />;
}

/** The tick that draws itself when a to-do or task is done. */
export function CheckCircle({ done, onPress, label, size = 26 }: { done: boolean; onPress?: () => void; label: string; size?: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const p = useSharedValue(done ? 1 : 0);
  useEffect(() => { p.value = withTiming(done ? 1 : 0, { duration: reduced ? 0 : 260, easing: ease }); }, [done, p, reduced]);
  const disc = useAnimatedStyle(() => ({ transform: [{ scale: p.value }], opacity: p.value }));
  const line = useAnimatedProps(() => ({ strokeDashoffset: 20 * (1 - p.value) }));
  return (
    <Press scale={0.85} haptic onPress={onPress} disabled={!onPress} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={label} hitSlop={10}
      style={{ width: size, height: size, borderRadius: size, borderWidth: 1.8, borderColor: done ? c.primary : c.faint, alignItems: 'center', justifyContent: 'center', opacity: 1 }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: c.primary }, disc]} />
      <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 16 16"><APath d="M3 8.5 6.5 12 13 4.5" stroke={c.onPrimary} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={20} animatedProps={line} /></Svg>
    </Press>
  );
}
