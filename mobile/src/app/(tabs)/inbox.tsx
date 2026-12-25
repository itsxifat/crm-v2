import { useMe } from '@/lib/session';
import { InboxScreen, News } from '@/screens/inbox';
import { ClientInvoices } from '@/screens/portal';

export default function InboxTab() {
  const role = useMe().user.role;
  return role === 'CLIENT' ? <ClientInvoices /> : role === 'FREELANCER' || role === 'VENDOR' ? <News /> : <InboxScreen />;
}
