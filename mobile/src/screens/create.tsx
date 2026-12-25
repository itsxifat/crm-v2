/** The + button: everything this person may add. */
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Briefcase, CalendarPlus, ClipboardList, Clock, ListTodo, Plus, Receipt, StickyNote, TrendingUp, UserPlus } from 'lucide-react-native';
import { useSession } from '@/lib/session';
import { Fab, MenuSheet, type MenuItem } from '@/ui';

export function Create({ bottom = 18 }: { bottom?: number }) {
  const router = useRouter();
  const { can, me } = useSession();
  const [open, setOpen] = useState(false);
  const all: [string, any, string, string, boolean?][] = [
    ['Task', ClipboardList, 'task', 'tasks.create'], ['Lead', TrendingUp, 'lead', 'sales.leads.create'], ['Event', CalendarPlus, 'event', 'organizer.manage'],
    ['To-do', ListTodo, 'todo', 'organizer.manage'], ['Note', StickyNote, 'note', 'organizer.manage'], ['Expense claim', Receipt, 'expense', 'finance.expenses.submit', !!me?.user.employeeId],
    ['Leave request', Clock, 'leave', 'hr.leaves.view', !!me?.user.employeeId], ['Customer', UserPlus, 'client', 'sales.customers.create'], ['Project', Briefcase, 'project', 'projects.create'],
  ];
  const items: MenuItem[] = all.filter(([, , , perm, ok = true]) => ok && can(perm)).map(([label, icon, key]) => ({ label, icon, onPress: () => router.push(`/form/${key}` as any) }));
  if (!items.length) return null;
  return <><Fab icon={Plus} label="Add something" onPress={() => setOpen(true)} bottom={bottom} /><MenuSheet open={open} onClose={() => setOpen(false)} title="Add" items={items} /></>;
}
