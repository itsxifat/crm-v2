import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ban, Ellipsis, MessageSquare, Pencil, RotateCcw, Trash2 } from 'lucide-react-native';
import { space } from '@/theme';
import { api, type Rec } from '@/lib/api';
import { refreshAll, useGet } from '@/lib/query';
import { useMe, useSession } from '@/lib/session';
import { labelOf } from '@/lib/status';
import { confirm } from '@/lib/haptics';
import { date, relDay } from '@/lib/format';
import { Avatar, Badge, Button, Facts, IconButton, MenuSheet, Rise, Screen, Section, T, useBack, useOverlay } from '@/ui';
import { Composer, Loaded, Steps, Thread } from '@/screens/parts';

const PATH = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'];
const NEXT: Record<string, [string, string]> = { TODO: ['IN_PROGRESS', 'Start'], IN_PROGRESS: ['IN_REVIEW', 'Send for review'], IN_REVIEW: ['COMPLETED', 'Complete'] };

export default function Task() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useGet(`/api/tasks/${id}`);
  return <Loaded query={query} title="Task">{(d) => <Page t={d.data} reload={query.refetch} />}</Loaded>;
}
function Page({ t, reload }: { t: Rec; reload: () => Promise<any> }) {
  const router = useRouter();
  const back = useBack();
  const me = useMe();
  const { can } = useSession();
  const { say, ask } = useOverlay();
  const [menu, setMenu] = useState(false);
  const [stage, setStage] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  const status = now ?? t.status;
  const mine = t.assignedEmployeeId?.id === me.user.employeeId;
  const canMove = can('tasks.update');
  const undecided = mine && t.assignmentStatus === 'ASSIGNED' && !['COMPLETED', 'CANCELLED'].includes(status);
  const after = () => { refreshAll('/api/tasks', '/api/projects', '/api/mobile', '/api/dashboard'); return reload(); };
  async function move(to: string) {
    setNow(to); if (to === 'COMPLETED') confirm();
    try { await api.patch(`/api/tasks/${t.id}/status`, { status: to }); await after(); } catch (e) { say((e as Error).message, { bad: true }); }
    setNow(null);
  }
  async function answer(action: 'accept' | 'decline') { try { await api.patch(`/api/tasks/${t.id}`, { action }); say(action === 'accept' ? 'Accepted' : 'Declined'); await after(); } catch (e) { say((e as Error).message, { bad: true }); } }
  async function remove() {
    if (!(await ask({ title: 'Delete this task?', text: 'Its comments go too', yes: 'Delete', danger: true }))) return;
    try { await api.del(`/api/tasks/${t.id}`); refreshAll('/api/tasks', '/api/projects', '/api/mobile'); say('Task deleted'); back(); } catch (e) { say((e as Error).message, { bad: true }); }
  }
  const next = NEXT[status];
  const late = t.dueDate && !['COMPLETED', 'CANCELLED'].includes(status) && +new Date(t.dueDate) < Date.now() && !['Today', 'Tomorrow'].includes(relDay(t.dueDate));
  const actions = [can('tasks.update') && { label: 'Edit', icon: Pencil, onPress: () => router.push(`/form/task?id=${t.id}` as any) }, can('tasks.delete') && { label: 'Delete', icon: Trash2, danger: true, onPress: remove }].filter(Boolean) as any[];
  return (
    <Screen title={t.title} onRefresh={after} right={actions.length ? <IconButton icon={Ellipsis} label="More" onPress={() => setMenu(true)} /> : undefined}
      footer={<Composer placeholder="Write a comment" send={async (content) => { await api.post(`/api/tasks/${t.id}/comments`, { content }); await reload(); }} />}>
      <Steps steps={PATH} value={status} onPress={canMove ? () => setStage(true) : undefined} />
      {undecided ? <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: space.gutter, marginTop: 12 }}><Button label="Decline" kind="secondary" grow onPress={() => answer('decline')} /><Button label="Accept" grow onPress={() => answer('accept')} /></View>
        : canMove && next && <Rise style={{ paddingHorizontal: space.gutter, marginTop: 12 }}><Button key={next[0]} label={next[1]} busy={!!now} onPress={() => move(next[0])} /></Rise>}
      {!!t.description && <T selectable style={{ paddingHorizontal: space.gutter, marginTop: 20 }}>{t.description}</T>}
      <View style={{ marginTop: 20 }}>
        <Facts items={[
          ['Project', t.projectId?.name, can('projects.view') && t.projectId?.id ? () => router.push(`/project/${t.projectId.id}` as any) : undefined],
          ['Due', t.dueDate ? <T v="label" tone={late ? 'danger' : 'text'}>{late ? `${relDay(t.dueDate)}, late` : relDay(t.dueDate)}</T> : null],
          ['Assigned to', t.assignedEmployeeId?.userId ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Avatar name={t.assignedEmployeeId.userId.name} uri={t.assignedEmployeeId.userId.avatar} size={24} /><T v="label">{t.assignedEmployeeId.userId.name}</T></View> : 'Nobody'],
          ['Priority', <Badge key="p" value={t.priority} />], ['Hours', t.estimatedHours ? `${t.actualHours ?? 0} of ${t.estimatedHours}` : null], ['Finished', date(t.completedAt)],
        ]} />
      </View>
      <Section title="Comments"><Thread messages={(t.comments ?? []).map((m: Rec) => ({ ...m, who: m.authorId })) as any} empty={{ icon: MessageSquare, title: 'No comments yet' }} /></Section>
      <MenuSheet open={menu} onClose={() => setMenu(false)} items={actions} />
      <MenuSheet open={stage} onClose={() => setStage(false)} title="Status" items={[...PATH.map((s) => ({ label: labelOf(s), selected: s === status, onPress: () => { if (s !== status) move(s); } })), { label: status === 'CANCELLED' ? 'Reopen' : 'Cancel task', icon: status === 'CANCELLED' ? RotateCcw : Ban, danger: status !== 'CANCELLED', onPress: () => move(status === 'CANCELLED' ? 'TODO' : 'CANCELLED') }]} />
    </Screen>
  );
}
