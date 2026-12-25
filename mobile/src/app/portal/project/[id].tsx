import { Linking, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FileText, Flag } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import { fileUrl, isOurs, type Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { date, money, relDay } from '@/lib/format';
import { webRoute } from '@/modules/catalogue';
import { Badge, Bar, CheckCircle, Divider, Empty, Facts, Row, Screen, Section, T } from '@/ui';
import { Loaded } from '@/screens/parts';

export default function PortalProject() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const router = useRouter();
  const query = useGet(`/api/client/projects/${id}`);
  return (
    <Loaded query={query} title="Project">{({ project: p }) => (
      <Screen title={p.name} sub={p.projectCode} onRefresh={query.refetch}>
        <View style={{ paddingHorizontal: space.gutter, marginBottom: 16 }}><Badge value={p.status} /></View>
        {!!p.budget && <View style={{ paddingHorizontal: space.gutter, gap: 8, marginBottom: 20 }}><Bar value={p.paidAmount / p.budget} tone="green" height={8} /><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="label">{money(p.paidAmount || 0, p.currency)} paid</T><T v="label" tone="muted">of {money(p.budget, p.currency)}</T></View></View>}
        <Facts items={[['Started', date(p.startDate)], ['Ready by', date(p.deadline)], ['Renews', date(p.nextBillingDate)], ['Service', p.category], ['Files', p.driveLink ? 'Open folder' : null, p.driveLink ? () => Linking.openURL(p.driveLink) : undefined]]} />
        {!!p.description && <Section title="About"><T style={{ paddingHorizontal: space.gutter }}>{p.description}</T></Section>}
        <Section title="Milestones">{p.milestones?.length ? p.milestones.map((m: Rec) => <Row key={m.id} title={m.title} muted={m.completed} meta={m.dueDate ? relDay(m.dueDate) : null} lead={<CheckCircle done={m.completed} label={m.title} />} />) : <Empty icon={Flag} title="No milestones yet" />}</Section>
        {!!p.tasks?.length && <Section title="Work">{p.tasks.map((t: Rec, i: number) => <View key={t.id}>{i > 0 && <Divider />}<Row title={t.title} badge={t.status} strike={t.status === 'COMPLETED'} /></View>)}</Section>}
        {!!p.documents?.length && <Section title="Documents">{p.documents.map((d: Rec) => { const url = d.url ?? d.fileUrl; return <Row key={d.id ?? d._id} title={d.name ?? d.title} sub={date(d.createdAt)} lead={<FileText size={20} color={c.text} />} onPress={url ? () => (isOurs(fileUrl(url)!) ? router.push(webRoute(url.replace(/^https?:\/\/[^/]+/, ''), d.name) as any) : Linking.openURL(url)) : undefined} />; })}</Section>}
      </Screen>
    )}</Loaded>
  );
}
