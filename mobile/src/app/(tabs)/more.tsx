import { useMe } from '@/lib/session';
import { Everything } from '@/screens/everything';
import { PortalMore } from '@/screens/portal';

export default function MoreTab() {
  const role = useMe().user.role;
  return role === 'CLIENT' || role === 'FREELANCER' || role === 'VENDOR' ? <PortalMore /> : <Everything />;
}
