import { Text, type TextProps, type TextStyle } from 'react-native';
import { useColors, type Colors } from '@/theme';

const V: Record<string, TextStyle> = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -1 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400', letterSpacing: -0.1 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: -0.05 },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
};
export type TProps = TextProps & {
  v?: keyof typeof V | 'display' | 'title' | 'heading' | 'body' | 'strong' | 'label' | 'small';
  tone?: 'text' | 'muted' | 'faint' | 'brand' | 'danger' | 'onPrimary';
  color?: string; num?: boolean; center?: boolean;
};
export function T({ v = 'body', tone = 'text', color, num, center, style, ...rest }: TProps) {
  const c = useColors();
  return (
    <Text
      {...rest}
      style={[{ fontFamily: 'Inter', color: color ?? c[tone as keyof Colors] as string, includeFontPadding: false }, V[v],
        num && { fontVariant: ['tabular-nums'] }, center && { textAlign: 'center' }, style]}
    />
  );
}
