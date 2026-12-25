import { useLocalSearchParams } from 'expo-router';
import { SearchX } from 'lucide-react-native';
import { LISTS } from '@/modules/lists';
import { ListOf } from '@/screens/list';
import { Empty, Screen } from '@/ui';

export default function List() {
  const { key, ...params } = useLocalSearchParams<{ key: string }>();
  return LISTS[key] ? <ListOf key={key} name={key} params={params} /> : <Screen><Empty icon={SearchX} title="Page not found" /></Screen>;
}
