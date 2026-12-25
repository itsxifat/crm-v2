/** Colours (zinc, black primary, brand blue used sparingly), spacing and motion. */
import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Easing, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';
import * as SystemUI from 'expo-system-ui';

export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'orange';

const light = {
  dark: false,
  bg: '#FFFFFF',
  raised: '#FFFFFF',
  subtle: '#F4F4F5',
  press: '#EDEDEF',
  line: '#E4E4E7',
  text: '#09090B',
  muted: '#64646D',
  faint: '#A1A1AA',
  primary: '#18181B',
  onPrimary: '#FAFAFA',
  brand: '#2157E0',
  danger: '#C81E1E',
  scrim: 'rgba(9,9,11,0.44)',
  tone: {
    neutral: { bg: '#F4F4F5', fg: '#52525B', solid: '#A1A1AA' },
    blue: { bg: '#EBF1FE', fg: '#1D4BC4', solid: '#2157E0' },
    green: { bg: '#E7F8EF', fg: '#04714F', solid: '#0E9F6E' },
    amber: { bg: '#FEF4DC', fg: '#8F4A06', solid: '#E08B0B' },
    red: { bg: '#FDECEC', fg: '#B31B1B', solid: '#DC2626' },
    violet: { bg: '#F1EEFE', fg: '#5B2FC9', solid: '#7C4DED' },
    orange: { bg: '#FEF0E5', fg: '#A83C0B', solid: '#EA6A1C' },
  } as Record<Tone, { bg: string; fg: string; solid: string }>,
};

const dark: typeof light = {
  dark: true,
  bg: '#09090B',
  raised: '#141417',
  subtle: '#1B1B1F',
  press: '#242429',
  line: '#29292E',
  text: '#FAFAFA',
  muted: '#A4A4AD',
  faint: '#62626B',
  primary: '#FAFAFA',
  onPrimary: '#18181B',
  brand: '#7DA0F7',
  danger: '#F87171',
  scrim: 'rgba(0,0,0,0.62)',
  tone: {
    neutral: { bg: '#232328', fg: '#C5C5CC', solid: '#71717A' },
    blue: { bg: '#152348', fg: '#A3BEFB', solid: '#5B86F2' },
    green: { bg: '#0D2F24', fg: '#7FDDB6', solid: '#26B583' },
    amber: { bg: '#35260A', fg: '#F6C667', solid: '#E5A12B' },
    red: { bg: '#3A1616', fg: '#FBA5A5', solid: '#EF5555' },
    violet: { bg: '#261C49', fg: '#C6B5FB', solid: '#9274F0' },
    orange: { bg: '#3A1E0E', fg: '#FBB58B', solid: '#F0813D' },
  },
};

export type Colors = typeof light;
export type Scheme = 'system' | 'light' | 'dark';

/** 4-point spacing. `gutter` is the screen edge. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, gutter: 20 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 } as const;

export const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
export const springs = {
  press: { damping: 22, stiffness: 420, mass: 0.6 },
  slide: { damping: 26, stiffness: 260, mass: 0.8 },
  sheet: { damping: 30, stiffness: 300, mass: 0.9 },
  lock: { damping: 15, stiffness: 210, mass: 0.9 },
} as const;

/** Animate with a spring, or jump there when the phone asks for reduced motion. */
export function toSpring(value: number, spring: keyof typeof springs, reduced = false) {
  'worklet';
  return reduced ? withTiming(value, { duration: 0 }) : withSpring(value, springs[spring]);
}

const Ctx = createContext<{ c: Colors; scheme: Scheme; setScheme: (s: Scheme) => void }>({ c: light, scheme: 'system', setScheme: () => {} });
const KEY = 'appearance';

export function AppThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [scheme, set] = useState<Scheme>('system');
  useEffect(() => { AsyncStorage.getItem(KEY).then((v) => { if (v === 'light' || v === 'dark') set(v); }); }, []);
  const c = (scheme === 'system' ? system : scheme) === 'dark' ? dark : light;
  useEffect(() => { SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c]);
  const value = useMemo(() => ({ c, scheme, setScheme: (s: Scheme) => { set(s); AsyncStorage.setItem(KEY, s); } }), [c, scheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAppearance = () => useContext(Ctx);
export const useColors = () => useContext(Ctx).c;
export { useReducedMotion };
