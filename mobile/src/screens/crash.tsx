import { View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { useColors } from '@/theme';
import { Empty } from '@/ui';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const c = useColors();
  return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}><Empty icon={TriangleAlert} title="This page stopped working" text={error.message} action="Try again" onAction={() => { retry(); }} /></View>;
}
