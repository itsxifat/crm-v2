/** Page scaffolding: the collapsing title bar, pull to refresh with the mark, and lists. */
import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { GestureDetector, ScrollView, usePanGesture, type PanGesture } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ArrowLeft, CloudOff, RotateCw } from 'lucide-react-native';
import { ease, space, toSpring, useColors, useReducedMotion } from '@/theme';
import { tick } from '@/lib/haptics';
import { ApiError } from '@/lib/api';
import { Divider, Empty, IconButton, RowBones } from './basics';
import { Mark, WaitingMark } from './mark';
import { T } from './text';

const BAR = 56;
const PULL = 76;

function useScroll() {
  const y = useSharedValue(0);
  const onScroll = useCallback((e: any) => { y.value = e.nativeEvent.contentOffset.y; }, [y]);
  return { y, onScroll };
}

export function useBack(fallback = '/') {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace(fallback as any));
}

/** Fixed bar. The title fades in once the large one below has scrolled past. */
export function TopBar({ title, y, back = true, right, always }: { title?: string; y?: SharedValue<number>; back?: boolean; right?: ReactNode; always?: boolean }) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const goBack = useBack();
  const label = useAnimatedStyle(() => { const p = always || !y ? 1 : interpolate(y.value, [26, 52], [0, 1], 'clamp'); return { opacity: p, transform: [{ translateY: (1 - p) * 8 }] }; });
  const line = useAnimatedStyle(() => ({ opacity: y ? interpolate(y.value, [4, 44], [0, 1], 'clamp') : 0 }));
  return (
    <View style={{ paddingTop: inset.top, backgroundColor: c.bg, zIndex: 5 }}>
      <View style={{ height: BAR, flexDirection: 'row', alignItems: 'center', paddingLeft: back ? 8 : space.gutter, paddingRight: 8, gap: 4 }}>
        {back && <IconButton icon={ArrowLeft} label="Back" onPress={goBack} />}
        <Animated.View style={[{ flex: 1 }, label]} accessibilityElementsHidden={!always} importantForAccessibility={always ? 'auto' : 'no-hide-descendants'}>
          {title && <T v="strong" numberOfLines={1}>{title}</T>}
        </Animated.View>
        {right}
      </View>
      <Animated.View style={[{ height: 1, backgroundColor: c.line }, line]} />
    </View>
  );
}
export function BigTitle({ title, sub, right }: { title: string; sub?: string | null; right?: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: space.gutter, paddingBottom: 14, flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="title" accessibilityRole="header">{title}</T>
        {!!sub && <T v="label" tone="muted" style={{ fontWeight: '400' }}>{sub}</T>}
      </View>
      {right}
    </View>
  );
}

/** Pulling the page draws the two halves of the mark together; letting go locks them and reloads. */
function Pull({ y, onRefresh, children }: { y: SharedValue<number>; onRefresh?: () => Promise<unknown>; children: (pan: PanGesture) => ReactNode }) {
  const reduced = useReducedMotion();
  const pull = useSharedValue(0);
  const startAt = useSharedValue(-1);
  const armed = useSharedValue(false);
  const busy = useSharedValue(false);
  const [spinning, setSpinning] = useState(false);

  const run = useCallback(async () => {
    setSpinning(true);
    try { await Promise.all([onRefresh?.(), new Promise((r) => setTimeout(r, 650))]); } catch { /* the page shows its own error */ }
    setSpinning(false);
    busy.value = false;
    pull.value = withTiming(0, { duration: 260, easing: ease });
  }, [onRefresh, busy, pull]);

  const pan = usePanGesture({
    enabled: !!onRefresh,
    activeOffsetY: 6,
    onUpdate: (e) => {
      if (busy.value) return;
      if (y.value > 0.5) { startAt.value = -1; pull.value = 0; return; }
      if (startAt.value < 0) startAt.value = Math.max(0, e.translationY);
      const d = Math.max(0, e.translationY - startAt.value);
      pull.value = 130 * (1 - Math.exp(-d / 170));
      const now = pull.value > PULL * 0.86;
      if (now !== armed.value) { armed.value = now; if (now) scheduleOnRN(tick); }
    },
    onFinalize: () => {
      startAt.value = -1;
      if (busy.value) return;
      if (armed.value) { busy.value = true; armed.value = false; pull.value = toSpring(PULL, 'slide', reduced); scheduleOnRN(run); }
      else pull.value = withTiming(0, { duration: 220, easing: ease });
    },
  });
  const apart = useSharedValue(1);
  const page = useAnimatedStyle(() => { apart.value = interpolate(pull.value, [12, PULL * 0.86], [1, 0], 'clamp'); return { transform: [{ translateY: pull.value }] }; });
  const mark = useAnimatedStyle(() => ({ opacity: interpolate(pull.value, [8, 40], [0, 1], 'clamp'), transform: [{ translateY: pull.value / 2 - 14 }] }));

  return (
    <GestureDetector gesture={pan}>
      <View style={{ flex: 1, overflow: 'hidden' }} collapsable={false}>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }, mark]}>
          {spinning ? <WaitingMark size={32} /> : <Mark size={32} apart={apart} />}
        </Animated.View>
        <Animated.View style={[{ flex: 1 }, page]}>{children(pan)}</Animated.View>
      </View>
    </GestureDetector>
  );
}

type ScreenProps = {
  title?: string; sub?: string | null; back?: boolean; right?: ReactNode; big?: boolean; children: ReactNode; footer?: ReactNode;
  onRefresh?: () => Promise<unknown>; form?: boolean; pad?: number; titleRight?: ReactNode;
};
/** A scrolling page. */
export function Screen({ title, sub, back = true, right, big = true, children, footer, onRefresh, form, pad = 32, titleRight }: ScreenProps) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { y, onScroll } = useScroll();
  const head = big && title ? <BigTitle title={title} sub={sub} right={titleRight} /> : null;
  const end = { paddingBottom: pad + (footer ? 12 : inset.bottom) };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={title} y={y} back={back} right={right} always={!big} />
      {form ? (
        <KeyboardAwareScrollView bottomOffset={footer ? 104 : 28} onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={end} overScrollMode="never">{head}{children}</KeyboardAwareScrollView>
      ) : (
        <Pull y={y} onRefresh={onRefresh}>
          {(pan) => <ScrollView simultaneousWith={pan} onScroll={onScroll} scrollEventThrottle={16} overScrollMode="never" keyboardShouldPersistTaps="handled" contentContainerStyle={end}>{head}{children}</ScrollView>}
        </Pull>
      )}
      {footer && <KeyboardStickyView offset={{ closed: 0, opened: inset.bottom }}><Footer>{footer}</Footer></KeyboardStickyView>}
    </View>
  );
}
export function Footer({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  return <View style={[{ borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.bg, paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: inset.bottom + 12, flexDirection: 'row', gap: 10 }, style]}>{children}</View>;
}

export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const offline = error instanceof ApiError && error.offline;
  const denied = error instanceof ApiError && error.status === 403;
  return <Empty icon={offline ? CloudOff : RotateCw} title={offline ? 'No connection' : denied ? 'No access' : 'Could not load this'} text={offline ? 'Check your internet and try again' : denied ? 'Your role does not include this' : (error as Error)?.message} action={denied ? undefined : 'Try again'} onAction={retry} />;
}

/** A paged list with the same bar, title and pull to refresh. Works with `usePages`. */
export function ListScreen<I>({ title, sub, back = true, right, titleRight, header, items, keyOf, render, query, empty, bones, footerPad = 40, divider = true, sticky }: {
  title: string; sub?: string | null; back?: boolean; right?: ReactNode; titleRight?: ReactNode; header?: ReactNode; items: I[]; keyOf: (i: I) => string; render: (i: I, index: number) => ReactElement | null;
  query: { isLoading: boolean; isError: boolean; error: unknown; refetch: () => Promise<any>; hasNextPage?: boolean; isFetchingNextPage?: boolean; fetchNextPage?: () => void };
  empty: ReactElement; bones?: ReactElement; footerPad?: number; divider?: boolean | number; sticky?: ReactNode;
}) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { y, onScroll } = useScroll();
  const head = useMemo(() => <><BigTitle title={title} sub={sub} right={titleRight} />{header}</>, [title, sub, titleRight, header]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={title} y={y} back={back} right={right} />
      <Pull y={y} onRefresh={query.refetch}>
        {(pan) => (
          <FlashList
            data={items} keyExtractor={keyOf} renderItem={({ item, index }) => render(item, index)}
            renderScrollComponent={(p: any) => <ScrollView {...p} simultaneousWith={pan} overScrollMode="never" />}
            onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            // Otherwise a new first row pushes the title off the screen instead of showing up.
            maintainVisibleContentPosition={{ disabled: true }}
            ListHeaderComponent={head}
            ItemSeparatorComponent={divider === false ? undefined : () => <Divider inset={typeof divider === 'number' ? divider : space.gutter} />}
            ListEmptyComponent={query.isLoading ? bones ?? <RowBones /> : query.isError ? <LoadError error={query.error} retry={query.refetch} /> : empty}
            ListFooterComponent={query.isFetchingNextPage ? <View style={{ alignItems: 'center', padding: 20 }}><WaitingMark size={26} /></View> : null}
            onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage?.(); }} onEndReachedThreshold={0.6}
            contentContainerStyle={{ paddingBottom: inset.bottom + footerPad }}
          />
        )}
      </Pull>
      {sticky}
    </View>
  );
}
