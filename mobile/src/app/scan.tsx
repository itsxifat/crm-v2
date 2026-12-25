import { useEffect, useRef, useState } from 'react';
import { Linking, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Camera, Flashlight, FlashlightOff, Keyboard, X } from 'lucide-react-native';
import { ease, space, toSpring, useReducedMotion } from '@/theme';
import { api } from '@/lib/api';
import { confirm, reject } from '@/lib/haptics';
import { Button, Empty, Field, IconButton, Screen, Sheet, T, WaitingMark, useBack, useOverlay } from '@/ui';

// Labels carry the address of the asset's page; the tag is its last part.
const tagIn = (text: string) => { const m = /\/assets\/tag\/([^/?#]+)/.exec(text); return decodeURIComponent(m ? m[1]! : text).trim(); };

export default function Scan() {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const back = useBack();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const { say } = useOverlay();
  const [perm, ask] = useCameraPermissions();
  const [asked, setAsked] = useState(false);
  const [torch, setTorch] = useState(false), [busy, setBusy] = useState(false), [typing, setTyping] = useState(false), [typed, setTyped] = useState('');
  const held = useRef(false), seen = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const size = Math.min(width * 0.68, 300);
  const line = useSharedValue(0), grip = useSharedValue(1);
  useEffect(() => { if (!reduced) line.value = withRepeat(withTiming(1, { duration: 1700, easing: ease }), -1, true); return () => cancelAnimation(line); }, [line, reduced]);
  const beam = useAnimatedStyle(() => ({ transform: [{ translateY: 14 + line.value * (size - 30) }], opacity: busy ? 0 : 0.9 }));
  const frame = useAnimatedStyle(() => ({ transform: [{ scale: grip.value }] }));
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) ask().finally(() => setAsked(true)); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps

  async function find(text: string) {
    const tag = tagIn(text);
    if (!tag || held.current) return;
    held.current = true; setBusy(true); grip.value = toSpring(0.86, 'lock', reduced);
    try {
      const { data } = await api.get(`/api/inventory/assets/tag/${encodeURIComponent(tag)}`);
      confirm(); setTyping(false);
      if (data.canView) router.replace(`/record/assets/${data.id}` as any); else say(`${data.name}, ${data.assetTag}`);
    } catch (e) { reject(); say((e as Error).message, { bad: true }); }
    grip.value = toSpring(1, 'lock', reduced); setBusy(false);
    setTimeout(() => { held.current = false; }, 1200);
  }
  // The phone's own question is on top the first time: nothing to say until it is answered.
  if (perm && !perm.granted) return <Screen title="Scan a label">{(asked || !perm.canAskAgain) && <Empty icon={Camera} title="The camera is off for this app" action={perm.canAskAgain ? 'Allow the camera' : 'Open phone settings'} onAction={() => (perm.canAskAgain ? ask() : Linking.openSettings())} />}</Screen>;
  const corner = (r: number, at: object) => <View style={[{ position: 'absolute', transform: [{ rotate: `${r}deg` }] }, at]}><Svg width={46} height={46}><Path d="M3 44V19A16 16 0 0 1 19 3H44" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" fill="none" /></Svg></View>;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {focused && perm?.granted && <CameraView style={{ position: 'absolute', inset: 0 }} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39'] }}
        onBarcodeScanned={({ data }) => { const now = Date.now(); if (typing || (seen.current.text === data && now - seen.current.at < 4000)) return; seen.current = { text: data, at: now }; find(data); }} />}
      <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} pointerEvents="none" />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: inset.top + 8, paddingHorizontal: 12 }}>
        <IconButton icon={X} label="Close" tone="#FFFFFF" onPress={back} /><IconButton icon={torch ? FlashlightOff : Flashlight} label={torch ? 'Light off' : 'Light on'} tone="#FFFFFF" onPress={() => setTorch((v) => !v)} />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 32 }}>
        <Animated.View style={[{ width: size, height: size }, frame]}>
          {corner(0, { top: 0, left: 0 })}{corner(90, { top: 0, right: 0 })}{corner(180, { bottom: 0, right: 0 })}{corner(270, { bottom: 0, left: 0 })}
          <Animated.View style={[{ position: 'absolute', left: 18, right: 18, height: 2, borderRadius: 1, backgroundColor: '#FFFFFF' }, beam]} />
          {busy && <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}><WaitingMark size={48} color="#FFFFFF" /></View>}
        </Animated.View>
        <T v="strong" color="#FFFFFF">Point at an asset label</T>
      </View>
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: inset.bottom + 20 }}><Button label="Type the tag" icon={Keyboard} kind="secondary" onPress={() => setTyping(true)} /></View>
      <Sheet open={typing} onClose={() => setTyping(false)} title="Asset tag" footer={<Button label="Find" grow busy={busy} disabled={!typed.trim()} onPress={() => find(typed)} />}>
        <View style={{ paddingHorizontal: space.gutter }}><Field value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} autoFocus accessibilityLabel="Asset tag" onSubmitEditing={() => find(typed)} /></View>
      </Sheet>
    </View>
  );
}
