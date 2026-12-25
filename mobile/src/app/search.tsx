import { useEffect, useState } from 'react';
import { Keyboard, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Briefcase, Building2, ClipboardList, FileSignature, FileText, History, Laptop, Receipt, SearchX, TrendingUp, UserCheck, Users } from 'lucide-react-native';
import { space, useColors } from '@/theme';
import type { Rec } from '@/lib/api';
import { useGet } from '@/lib/query';
import { useMe, useSession } from '@/lib/session';
import { resolveLink } from '@/lib/links';
import { routeOf, visibleModules } from '@/modules/catalogue';
import { Empty, IconButton, LoadError, Rise, Row, RowBones, SearchField, T, useBack, useSettled } from '@/ui';

const ICON: Record<string, any> = { PROJECT: Briefcase, CLIENT: UserCheck, LEAD: TrendingUp, TASK: ClipboardList, INVOICE: FileText, QUOTATION: FileSignature, EMPLOYEE: Users, VENDOR: Building2, ASSET: Laptop, EXPENSE: Receipt };
const KEY = 'search.recent';

/** One box for every record and every page. */
export default function Search() {
  const c = useColors();
  const router = useRouter();
  const back = useBack();
  const inset = useSafeAreaInsets();
  const me = useMe();
  const { can } = useSession();
  const first = useLocalSearchParams<{ q?: string }>().q ?? '';
  const [q, setQ] = useState(first);
  const [recent, setRecent] = useState<string[]>([]);
  const words = useSettled(q.trim(), 220);
  const found = useGet(words.length > 1 ? `/api/search?q=${encodeURIComponent(words)}` : null, { placeholderData: (old: any) => old });
  useEffect(() => { AsyncStorage.getItem(KEY).then((v) => v && setRecent(JSON.parse(v))); }, []);
  const go = (to: string | null) => {
    if (!to) return;
    Keyboard.dismiss();
    if (words) { const next = [words, ...recent.filter((x) => x !== words)].slice(0, 6); setRecent(next); AsyncStorage.setItem(KEY, JSON.stringify(next)); }
    router.push(to as any);
  };
  const lower = q.trim().toLowerCase();
  const pages = lower.length > 1 ? visibleModules(can, me.modules).flatMap((g) => g.items).filter((m) => `${m.label} ${m.words ?? ''}`.toLowerCase().includes(lower)).slice(0, 3) : [];
  const rows: Rec[] = lower.length > 1 ? found.data?.data?.results ?? [] : [];
  const round = (Icon: any) => <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.subtle, alignItems: 'center', justifyContent: 'center' }}><Icon size={18} color={c.text} strokeWidth={1.9} /></View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: inset.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: space.gutter, height: 62, gap: 4 }}>
        <IconButton icon={ArrowLeft} label="Back" onPress={back} /><View style={{ flex: 1 }}><SearchField value={q} onChange={setQ} placeholder="Search everything" autoFocus={!first} /></View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: inset.bottom + 32 }}>
        {lower.length < 2 ? recent.map((r, i) => <Rise key={r} i={i}><Row title={r} lead={<History size={19} color={c.muted} />} onPress={() => setQ(r)} /></Rise>) : (
          <>
            {pages.map((m) => <Row key={m.key} title={m.label} sub="Page" lead={round(m.icon)} onPress={() => go(routeOf(m))} />)}
            {found.isError ? <LoadError error={found.error} retry={found.refetch} /> : !found.data && !rows.length ? <RowBones n={5} /> : (
              <>
                {found.data?.data?.closest && !!rows.length && <T v="small" tone="muted" style={{ paddingHorizontal: space.gutter, paddingVertical: 10 }}>No exact match. These come closest</T>}
                {rows.map((r, i) => <Rise key={r.type + r.id} i={i}><Row title={r.title} sub={r.subtitle?.replace(/ · /g, ', ')} lead={round(ICON[r.type] ?? FileText)} onPress={() => go(resolveLink(r.href))} /></Rise>)}
                {!rows.length && !pages.length && <Empty icon={SearchX} title="Nothing found" text="Try a name, a number or part of either" />}
              </>)}
          </>)}
      </ScrollView>
    </View>
  );
}
