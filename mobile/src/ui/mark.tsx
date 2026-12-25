/**
 * The Enfinito mark as two halves that slide along their shared diagonal and lock.
 * This is the app's one signature motion: start, unlock, pull to refresh, waiting.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { ease, toSpring, useColors, useReducedMotion } from '@/theme';

const HALF = 'M72 77H160Q181 77 196 92L273 169Q285 181 285 197V209A16 16 0 0 1 257 216L171 129Q163 121 151 121H93Q81 121 81 133V268Q81 278 91 278H116Q128 278 136 286L157 306A10 10 0 0 1 150 322H72Q37 322 37 287V112Q37 77 72 77Z';
// The drawing fills 326 of 400 units; crop to it so `size` is the visible width.
const BOX = '33 73 334 254';

function Half({ size, flip, color }: { size: number; flip?: boolean; color: string }) {
  return (
    <Svg width={size} height={size * (254 / 334)} viewBox={BOX}>
      <G transform={flip ? 'rotate(180 200 199.5)' : undefined}><Path d={HALF} fill={color} /></G>
    </Svg>
  );
}

/** `apart`: 0 = locked, 1 = pulled fully apart. */
export function Mark({ size = 48, apart, color }: { size?: number; apart?: SharedValue<number>; color?: string }) {
  const c = useColors();
  const fill = color ?? c.tone.blue.solid;
  const reach = size * 0.34;
  const a = useAnimatedStyle(() => { const d = (apart?.value ?? 0) * reach; return { opacity: 1 - Math.min(1, (apart?.value ?? 0)) * 0.75, transform: [{ translateX: -d }, { translateY: -d }] }; });
  const b = useAnimatedStyle(() => { const d = (apart?.value ?? 0) * reach; return { opacity: 1 - Math.min(1, (apart?.value ?? 0)) * 0.75, transform: [{ translateX: d }, { translateY: d }] }; });
  return (
    <View style={{ width: size, height: size * (254 / 334) }} accessible={false}>
      <Animated.View style={[{ position: 'absolute' }, a]}><Half size={size} color={fill} /></Animated.View>
      <Animated.View style={[{ position: 'absolute' }, b]}><Half size={size} color={fill} flip /></Animated.View>
    </View>
  );
}

/** Plays once when it appears. */
export function LockingMark({ size = 72, delay = 0, color }: { size?: number; delay?: number; color?: string }) {
  const reduced = useReducedMotion();
  const apart = useSharedValue(reduced ? 0 : 1);
  useEffect(() => { apart.value = withDelay(delay, toSpring(0, 'lock', reduced)); }, [apart, delay, reduced]);
  return <Mark size={size} apart={apart} color={color} />;
}

/** Waiting for something without a shape to show a skeleton of. */
export function WaitingMark({ size = 36, color }: { size?: number; color?: string }) {
  const reduced = useReducedMotion();
  const apart = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    apart.value = withRepeat(withSequence(withTiming(0.42, { duration: 420, easing: ease }), withTiming(0, { duration: 360, easing: ease }), withTiming(0, { duration: 160 })), -1);
    return () => cancelAnimation(apart);
  }, [apart, reduced]);
  return <View accessibilityRole="progressbar" accessibilityLabel="Loading"><Mark size={size} apart={apart} color={color} /></View>;
}
