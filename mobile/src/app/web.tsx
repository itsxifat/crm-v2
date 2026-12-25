import { useLocalSearchParams } from 'expo-router';
import { WebPage } from '@/screens/web';

export default function Web() {
  const { to, title } = useLocalSearchParams<{ to: string; title?: string }>();
  return <WebPage key={to} to={to ?? '/'} title={title} />;
}
