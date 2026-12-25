import { useMe } from '@/lib/session';
import { Work } from '@/screens/work';
import { PortalProjects } from '@/screens/portal';

export default function WorkTab() {
  const role = useMe().user.role;
  return role === 'CLIENT' || role === 'FREELANCER' || role === 'VENDOR' ? <PortalProjects /> : <Work />;
}
