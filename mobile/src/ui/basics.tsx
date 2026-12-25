/** Buttons, badges, avatars, rows, switches, empty states, skeletons. */
import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeIn, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming, interpolateColor } from 'react-native-reanimated';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { radius, space, toSpring, useColors, useReducedMotion, type Tone } from '@/theme';
import { authHeaders, fileUrl, isOurs } from '@/lib/api';
import { initials } from '@/lib/format';
import { labelOf, toneOf } from '@/lib/status';
import { tick } from '@/lib/haptics';
import { Press, type PressProps } from './press';
import { T } from './text';
import { WaitingMark } from './mark';

type BtnProps = Omit<PressProps, 'children'> & { label: string; icon?: LucideIcon; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'md' | 'sm'; busy?: boolean; grow?: boolean };
export function Button({ label, icon: Icon, kind = 'primary', size = 'md', busy, grow, disabled, style, ...rest }: BtnProps) {
  const c = useColors();
  const look = {
    primary: { bg: c.primary, fg: c.onPrimary, line: c.primary },
    secondary: { bg: c.raised, fg: c.text, line: c.line },
    ghost: { bg: 'transparent', fg: c.text, line: 'transparent' },
    danger: { bg: c.tone.red.bg, fg: c.tone.red.fg, line: 'transparent' },
  }[kind];
  return (
    <Press haptic disabled={disabled || busy} accessibilityLabel={label} accessibilityState={{ busy: !!busy, disabled: !!disabled }} {...rest}
      style={[{
        minHeight: size === 'md' ? 52 : 40, borderRadius: size === 'md' ? 14 : 11, borderWidth: kind === 'secondary' ? 1 : 0, borderColor: look.line, backgroundColor: look.bg,
        paddingHorizontal: size === 'md' ? 20 : 14, paddingVertical: size === 'md' ? 12 : 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      }, grow && { flex: 1 }, style]}>
      {busy ? <WaitingMark size={22} color={look.fg} /> : (
        <>
          {Icon && <Icon size={size === 'md' ? 19 : 17} color={look.fg} strokeWidth={2} />}
          <T v={size === 'md' ? 'strong' : 'label'} color={look.fg} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
        </>
      )}
    </Press>
  );
}

export function IconButton({ icon: Icon, label, onPress, tone, badge, filled, size = 22, style }: { icon: LucideIcon; label: string; onPress?: () => void; tone?: string; badge?: number; filled?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <Press haptic scale={0.88} onPress={onPress} accessibilityLabel={badge ? `${label}, ${badge} new` : label} hitSlop={4}
      style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }, filled && { backgroundColor: c.subtle }, style]}>
      <Icon size={size} color={tone ?? c.text} strokeWidth={1.9} />
      {!!badge && <View style={{ position: 'absolute', top: 9, right: 9, width: 9, height: 9, borderRadius: 5, backgroundColor: c.tone.blue.solid, borderWidth: 1.5, borderColor: c.bg }} />}
    </Press>
  );
}

export function Badge({ value, label, tone }: { value?: string | null; label?: string; tone?: Tone }) {
  const c = useColors();
  const t = c.tone[tone ?? toneOf(value)];
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <T v="small" color={t.fg} numberOfLines={1} style={{ fontWeight: '500' }}>{label ?? labelOf(value)}</T>
    </View>
  );
}
export function Dot({ value, tone, size = 8 }: { value?: string | null; tone?: Tone; size?: number }) {
  const c = useColors();
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: c.tone[tone ?? toneOf(value)].solid }} />;
}

/** An uploaded picture; ours need the sign-in header, others must not get it. */
export function RemoteImage({ uri, style, contentFit = 'cover' }: { uri: string; style?: any; contentFit?: 'cover' | 'contain' }) {
  const full = fileUrl(uri)!;
  const [headers, setHeaders] = useState<Record<string, string> | null>(isOurs(full) ? null : {});
  useEffect(() => { if (isOurs(full)) authHeaders().then(setHeaders).catch(() => setHeaders({})); }, [full]);
  if (!headers) return <View style={style} />;
  return <Image source={{ uri: full, headers }} style={style} contentFit={contentFit} transition={180} cachePolicy="memory-disk" />;
}
export function Avatar({ name, uri, size = 40, square }: { name?: string | null; uri?: string | null; size?: number; square?: boolean }) {
  const c = useColors();
  const box = { width: size, height: size, borderRadius: square ? size * 0.28 : size / 2, overflow: 'hidden' as const };
  if (uri) return <RemoteImage uri={uri} style={[box, { backgroundColor: c.subtle }]} />;
  return (
    <View style={[box, { backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center' }]} accessible={false}>
      <T v="label" tone="muted" maxFontSizeMultiplier={1.1} style={{ fontSize: size * 0.36, lineHeight: size * 0.46, fontWeight: '600' }}>{initials(name)}</T>
    </View>
  );
}

export type RowProps = {
  title: string; sub?: string | null; lead?: ReactNode; right?: ReactNode; meta?: string | null; late?: boolean; badge?: string | null; badgeLabel?: string; dot?: string | null;
  onPress?: () => void; onLongPress?: () => void; chevron?: boolean; strike?: boolean; muted?: boolean; lines?: number; danger?: boolean;
};
export function Row({ title, sub, lead, right, meta, late, badge, badgeLabel, dot, onPress, onLongPress, chevron, strike, muted, lines = 1, danger }: RowProps) {
  const c = useColors();
  return (
    <Press fill onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : 'text'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, paddingVertical: 13, minHeight: 60, opacity: 1 }}>
      {lead}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {dot !== undefined && dot !== null && <Dot value={dot} />}
          <T v="strong" numberOfLines={lines} tone={muted ? 'muted' : danger ? 'danger' : 'text'} style={[{ flexShrink: 1, fontWeight: '500' }, strike && { textDecorationLine: 'line-through' }]}>{title}</T>
        </View>
        {!!sub && <T v="small" tone="muted" numberOfLines={2}>{sub}</T>}
      </View>
      {(meta || badge || right) && (
        <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '46%' }}>
          {!!meta && <T v="label" num numberOfLines={1} tone={late ? 'danger' : 'text'}>{meta}</T>}
          {!!badge && <View><Badge value={badge} label={badgeLabel} /></View>}
          {right}
        </View>
      )}
      {chevron && <ChevronRight size={18} color={c.faint} />}
    </Press>
  );
}
export function Divider({ inset = space.gutter }: { inset?: number }) {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.line, marginLeft: inset, opacity: 0.7 }} />;
}
/** A bordered group of rows. */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ marginHorizontal: space.gutter, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.raised, overflow: 'hidden' }, style]}>{children}</View>;
}
export function Section({ title, action, onAction, children, style }: { title: string; action?: string; onAction?: () => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 28 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, marginBottom: 8, minHeight: 32 }}>
        <T v="heading" accessibilityRole="header">{title}</T>
        {action && <Press onPress={onAction} haptic hitSlop={12}><T v="label" tone="brand">{action}</T></Press>}
      </View>
      {children}
    </View>
  );
}
/** Label and value pairs. Empty ones are left out. */
export function Facts({ items }: { items: ([string, ReactNode, (() => void)?] | null | false | undefined)[] }) {
  const shown = items.filter((i): i is [string, ReactNode, (() => void)?] => !!i && i[1] !== null && i[1] !== undefined && i[1] !== '');
  if (!shown.length) return null;
  return (
    <Group>
      {shown.map(([label, value, onPress], i) => (
        <View key={label}>
          {i > 0 && <Divider inset={16} />}
          <Press fill disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : 'text'}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: 16, paddingVertical: 12, minHeight: 48, opacity: 1 }}>
            <T v="label" tone="muted" style={{ fontWeight: '400' }}>{label}</T>
            {typeof value === 'string' || typeof value === 'number'
              ? <T v="label" num tone={onPress ? 'brand' : 'text'} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</T> : value}
          </Press>
        </View>
      ))}
    </Group>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => { on.value = toSpring(value ? 1 : 0, 'slide', reduced); }, [value, on, reduced]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [c.dark ? '#3A3A41' : '#D4D4D8', c.primary]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: on.value * 20 }, { scaleX: 1 + Math.sin(Math.min(1, Math.max(0, on.value)) * Math.PI) * 0.18 }] }));
  return (
    <Press scale={0.95} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} hitSlop={12} onPress={() => { tick(); onChange(!value); }}>
      <Animated.View style={[{ width: 50, height: 30, borderRadius: 15, padding: 3 }, track]}>
        <Animated.View style={[{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.dark && value ? c.onPrimary : '#FFFFFF' }, knob]} />
      </Animated.View>
    </Press>
  );
}

export function Bone({ w = '100%', h = 14, r = 6, style }: { w?: number | `${number}%`; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => { if (!reduced) o.value = withRepeat(withTiming(0.45, { duration: 820 }), -1, true); return () => cancelAnimation(o); }, [o, reduced]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: c.press }, anim, style]} />;
}
export function RowBones({ n = 7, lead = true }: { n?: number; lead?: boolean }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.gutter, height: 68, opacity: 1 - i * 0.11 }}>
          {lead && <Bone w={40} h={40} r={20} />}
          <View style={{ flex: 1, gap: 8 }}><Bone w={`${68 - (i % 3) * 12}%`} h={14} /><Bone w={`${42 + (i % 2) * 10}%`} h={11} /></View>
        </View>
      ))}
    </View>
  );
}

export function Empty({ icon: Icon, title, text, action, onAction }: { icon: LucideIcon; title: string; text?: string; action?: string; onAction?: () => void }) {
  const c = useColors();
  return (
    <Animated.View entering={FadeIn.duration(240)} style={{ alignItems: 'center', paddingHorizontal: 40, paddingVertical: 56, gap: 6 }}>
      <Icon size={30} color={c.faint} strokeWidth={1.6} style={{ marginBottom: 10 }} />
      <T v="heading" center>{title}</T>
      {!!text && <T v="label" tone="muted" center style={{ fontWeight: '400' }}>{text}</T>}
      {action && <Button label={action} size="sm" kind="secondary" onPress={onAction} style={{ marginTop: 14 }} />}
    </Animated.View>
  );
}
