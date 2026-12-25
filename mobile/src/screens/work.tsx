import { useState } from 'react';
import { View } from 'react-native';
import { Briefcase } from 'lucide-react-native';
import { space } from '@/theme';
import { useSession } from '@/lib/session';
import { Empty, Screen, Segmented } from '@/ui';
import { ListOf } from './list';

const VIEWS = [['tasks', 'Tasks', 'tasks.view'], ['projects', 'Projects', 'projects.view'], ['leads', 'Leads', 'sales.leads.view']] as const;

/** Tasks, projects and leads side by side. */
export function Work() {
  const { can } = useSession();
  const views = VIEWS.filter(([, , perm]) => can(perm)).map(([value, label]) => ({ value, label }));
  const [on, setOn] = useState<string>(views[0]?.value ?? 'tasks');
  if (!views.length) return <Screen title="Work" back={false}><Empty icon={Briefcase} title="Nothing here for your role" /></Screen>;
  return <ListOf key={on} name={on} title="Work" back={false} fab over={views.length > 1 ? <View style={{ paddingHorizontal: space.gutter }}><Segmented options={views} value={on} onChange={setOn} /></View> : undefined} />;
}
