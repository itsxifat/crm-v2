import { useRouter } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { Empty, Screen } from '@/ui';

export default function NotFound() {
  const router = useRouter();
  return <Screen title="Page not found"><Empty icon={SearchX} title="This page is not in the app" action="Go to Today" onAction={() => router.replace('/')} /></Screen>;
}
