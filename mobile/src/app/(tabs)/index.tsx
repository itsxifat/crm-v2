import { useMe } from '@/lib/session';
import { Today } from '@/screens/today';
import { ClientHome, FreelancerHome, VendorHome } from '@/screens/portal';

export default function Home() {
  const role = useMe().user.role;
  return role === 'CLIENT' ? <ClientHome /> : role === 'FREELANCER' ? <FreelancerHome /> : role === 'VENDOR' ? <VendorHome /> : <Today />;
}
