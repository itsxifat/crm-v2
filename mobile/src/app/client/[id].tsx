import { useLocalSearchParams, useRouter } from 'expo-router';
import { Briefcase, Globe, Pencil, ReceiptText } from 'lucide-react-native';
import { type Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { useSession } from '@/lib/session';
import { date, money, onDay, relDay } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Avatar, Badge, Empty, Facts, IconButton, Row, Screen, Section } from '@/ui';
import { Contact, Loaded } from '@/screens/parts';

export default function Client() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useGet(`/api/clients/${id}`);
  return <Loaded query={query} title="Customer">{(d) => <Page x={d.data} reload={query.refetch} />}</Loaded>;
}
function Page({ x, reload }: { x: Rec; reload: () => Promise<any> }) {
  const router = useRouter();
  const { can } = useSession();
  const name = x.company || x.userId?.name || x.clientCode;
  const owed = (x.invoices ?? []).filter((i: Rec) => !['DRAFT', 'CANCELLED', 'PAID'].includes(i.status)).reduce((a: number, i: Rec) => a + (Number(i.due ?? i.total - (i.paidAmount ?? 0)) || 0), 0);
  const web = (path = '') => router.push(webRoute(`/admin/clients/${x.id}${path}`, name) as any);
  return (
    <Screen title={name} sub={x.company ? x.userId?.name : x.clientCode} onRefresh={reload} titleRight={<Avatar name={name} uri={x.logo} size={52} square />}
      right={<IconButton icon={can('sales.customers.update') ? Pencil : Globe} label="Open the full page" onPress={() => web()} />}>
      <Contact phone={x.userId?.phone ?? x.companyPhone} email={x.userId?.email ?? x.companyEmail} target={{ type: 'client', id: x.id }} />
      <Facts items={[
        ['Owes', owed ? money(owed) : null], ['Customer ID', x.clientCode], ['Priority', x.priority ? <Badge key="p" value={x.priority} /> : null], ['Phone', x.userId?.phone], ['Email', x.userId?.email], ['Industry', x.industry],
        ['Address', [x.address, x.city, x.country].filter(Boolean).join(', ')], ['Website', x.website], ['BIN', x.bin], ['Last signed in', date(x.userId?.lastLogin)], ['Customer since', date(x.createdAt)],
      ]} />
      <Section title="Projects" action={can('projects.create') ? 'New' : undefined} onAction={() => router.push(`/form/project?clientId=${x.id}` as any)}>
        {x.projects?.length ? x.projects.map((p: Rec) => <Row key={p.id} title={p.name} sub={p.projectCode} badge={p.status} meta={p.deadline ? relDay(p.deadline) : null} onPress={() => router.push(`/project/${p.id}` as any)} />) : <Empty icon={Briefcase} title="No projects" />}
      </Section>
      {can('sales.invoices.view') && <Section title="Invoices">{x.invoices?.length ? x.invoices.map((i: Rec) => <Row key={i.id ?? i._id} title={i.invoiceNumber} sub={i.dueDate ? `Due ${onDay(i.dueDate)}` : null} meta={money(i.total, i.currency)} badge={i.status} onPress={() => router.push(`/invoice/${i.id ?? i._id}` as any)} />) : <Empty icon={ReceiptText} title="No invoices" />}</Section>}
    </Screen>
  );
}
