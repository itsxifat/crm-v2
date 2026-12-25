import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { toSpring, useColors, useReducedMotion } from '@/theme';
import { tap } from '@/lib/haptics';

const Base = Animated.createAnimatedComponent(Pressable);
export type PressProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>; children?: ReactNode;
  /** How far it sinks. Rows use `fill` instead: a tint, no movement. */
  scale?: number; fill?: boolean; haptic?: boolean;
};

export function Press({ style, scale = 0.97, fill, haptic, onPress, onPressIn, onPressOut, disabled, children, ...rest }: PressProps) {
  const c = useColors();
  const reduced = useReducedMotion();
  const down = useSharedValue(0);
  const [held, setHeld] = useState(false);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: 1 - down.value * (1 - scale) }] }));
  return (
    <Base
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} {...rest}
      onPressIn={(e) => { if (fill) setHeld(true); else down.value = toSpring(1, 'press', reduced); onPressIn?.(e); }}
      onPressOut={(e) => { if (fill) setHeld(false); else down.value = toSpring(0, 'press', reduced); onPressOut?.(e); }}
      onPress={onPress ? (e) => { if (haptic) tap(); onPress(e); } : undefined}
      style={[disabled && { opacity: 0.45 }, style, fill && held && { backgroundColor: c.press }, !fill && anim]}
    >
      {children}
    </Base>
  );
}
