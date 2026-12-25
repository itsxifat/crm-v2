/** Bottom sheets, the snackbar and the "are you sure" sheet. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import { Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutDown, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Check, CircleAlert, X } from 'lucide-react-native';
import { ease, radius, space, toSpring, useColors, useReducedMotion } from '@/theme';
import * as haptics from '@/lib/haptics';
import { Button, IconButton } from './basics';
import { Press } from './press';
import { T } from './text';

export function Sheet({ open, onClose, title, children, footer, tall }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; tall?: boolean }) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const y = useSharedValue(1);      // 0 = up, 1 = fully down
  const drag = useSharedValue(0);
  const tallness = useSharedValue(500);

  useEffect(() => {
    if (open) { setMounted(true); drag.value = 0; y.value = 1; y.value = toSpring(0, 'sheet', reduced); }
    else if (mounted) y.value = withTiming(1, { duration: reduced ? 0 : 200, easing: ease }, (done) => { if (done) scheduleOnRN(setMounted, false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = usePanGesture({
    onUpdate: (e) => { drag.value = e.translationY > 0 ? e.translationY : e.translationY / 12; },
    onDeactivate: (e) => {
      if (e.translationY > tallness.value * 0.28 || e.velocityY > 900) scheduleOnRN(onClose);
      else drag.value = toSpring(0, 'sheet', reduced);
    },
  });
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * (tallness.value + 40) + drag.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 1], [1, 0]) * Math.max(0.2, 1 - Math.max(0, drag.value) / tallness.value) }));

  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', inset: 0, backgroundColor: c.scrim }, scrim]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
          <Animated.View onLayout={(e) => { tallness.value = e.nativeEvent.layout.height; }} accessibilityViewIsModal
            style={[{ maxHeight: height - inset.top - 24, height: tall ? height - inset.top - 60 : undefined, backgroundColor: c.dark ? c.raised : c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: footer ? 0 : inset.bottom + 12 }, panel]}>
            <GestureDetector gesture={pan}>
              <View style={{ paddingTop: 10, paddingBottom: title ? 6 : 2 }}>
                <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center' }} />
                {title && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.gutter, paddingRight: 10, marginTop: 6, minHeight: 44 }}>
                    <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
                    <IconButton icon={X} label="Close" onPress={onClose} size={20} tone={c.muted} />
                  </View>
                )}
              </View>
            </GestureDetector>
            <View style={{ flexShrink: 1 }}>{children}</View>
            {footer && <View style={{ paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: inset.bottom + 14, flexDirection: 'row', gap: 10 }}>{footer}</View>}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

type Snack = { id: number; text: string; bad?: boolean; action?: { label: string; run: () => void } };
type Ask = { title: string; text?: string; yes: string; danger?: boolean };
const Ctx = createContext<{ say: (text: string, opts?: Omit<Snack, 'id' | 'text'>) => void; ask: (a: Ask) => Promise<boolean> }>({ say: () => {}, ask: async () => false });
export const useOverlay = () => useContext(Ctx);

export function OverlayProvider({ children }: PropsWithChildren) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const [snack, setSnack] = useState<Snack | null>(null);
  const [asking, setAsking] = useState<(Ask & { done: (ok: boolean) => void }) | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const n = useRef(0);

  const say = useCallback((text: string, opts: Omit<Snack, 'id' | 'text'> = {}) => {
    clearTimeout(timer.current);
    (opts.bad ? haptics.reject : haptics.confirm)();
    setSnack({ id: ++n.current, text, ...opts });
    timer.current = setTimeout(() => setSnack(null), opts.action || opts.bad ? 5500 : 3000);
  }, []);
  const ask = useCallback((a: Ask) => new Promise<boolean>((done) => { setAsking({ ...a, done }); setAskOpen(true); }), []);
  const answer = (ok: boolean) => { setAskOpen(false); asking?.done(ok); };
  const value = useMemo(() => ({ say, ask }), [say, ask]);
  const Icon = snack?.bad ? CircleAlert : Check;

  return (
    <Ctx.Provider value={value}>
      {children}
      {snack && (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: inset.bottom + 84 }}>
          <Animated.View key={snack.id} entering={FadeInDown.springify().damping(22).stiffness(260)} exiting={FadeOutDown.duration(160)} accessibilityLiveRegion="polite"
            style={{ backgroundColor: c.primary, borderRadius: 14, paddingLeft: 16, paddingRight: snack.action ? 6 : 16, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, elevation: 6 }}>
            <Icon size={18} color={snack.bad ? (c.dark ? '#DC2626' : '#FCA5A5') : c.onPrimary} strokeWidth={2.4} />
            <T v="label" tone="onPrimary" style={{ flex: 1, paddingVertical: 14 }}>{snack.text}</T>
            {snack.action && (
              <Press onPress={() => { snack.action!.run(); setSnack(null); }} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
                <T v="label" color={c.dark ? '#1D4BC4' : '#A3BEFB'}>{snack.action.label}</T>
              </Press>
            )}
          </Animated.View>
        </View>
      )}
      <Sheet open={askOpen} onClose={() => answer(false)} title={asking?.title}
        footer={<><Button label="Cancel" kind="secondary" grow onPress={() => answer(false)} /><Button label={asking?.yes ?? 'OK'} kind={asking?.danger ? 'danger' : 'primary'} grow onPress={() => answer(true)} /></>}>
        {asking?.text ? <T tone="muted" style={{ paddingHorizontal: space.gutter }}>{asking.text}</T> : null}
      </Sheet>
    </Ctx.Provider>
  );
}

/** A sheet of choices. */
export type MenuItem = { label: string; icon?: any; onPress: () => void; danger?: boolean; selected?: boolean; sub?: string };
export function MenuSheet({ open, onClose, title, items }: { open: boolean; onClose: () => void; title?: string; items: MenuItem[] }) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: 8 }}>
        {items.map((m) => (
          <Press key={m.label} fill onPress={() => { onClose(); m.onPress(); }} accessibilityState={{ selected: m.selected }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 12, borderRadius: radius.md }}>
            {m.icon && <m.icon size={20} color={m.danger ? c.danger : c.text} strokeWidth={1.9} />}
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '500' }} tone={m.danger ? 'danger' : 'text'}>{m.label}</T>
              {!!m.sub && <T v="small" tone="muted">{m.sub}</T>}
            </View>
            {m.selected && <Check size={19} color={c.text} strokeWidth={2.4} />}
          </Press>
        ))}
      </View>
    </Sheet>
  );
}
