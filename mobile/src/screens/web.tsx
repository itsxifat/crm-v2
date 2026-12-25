/** A CRM page inside the app, signed in through a one-time hand-over of the app's session. */
import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { BackHandler, Linking, View } from 'react-native';
import { WebView as NativeWebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';
import { useIsFocused } from 'expo-router';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { CloudOff, RotateCw, type LucideIcon } from 'lucide-react-native';
import { ease, useColors } from '@/theme';
import { WEB_USER_AGENT, authHeaders, getServer } from '@/lib/api';
import { Button, Empty, Footer, IconButton, TopBar, WaitingMark } from '@/ui';

// The package's types leave out `ref`, which the component does take.
type Handle = { goBack: () => void; reload: () => void };
const WebView = NativeWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>;

type Act = { label: string; run: () => void | Promise<void> };
export function WebPage({ to, title, done, leave }: { to: string; title?: string; icon?: LucideIcon; done?: Act; leave?: Act }) {
  const c = useColors();
  const view = useRef<Handle>(null);
  const focused = useIsFocused();
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const progress = useSharedValue(0);
  const server = getServer();

  const start = useCallback(() => { setFailed(false); setReady(false); setHeaders(null); authHeaders().then(setHeaders).catch(() => setFailed(true)); }, []);
  useEffect(start, [start]);
  useEffect(() => {
    if (!canBack || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { view.current?.goBack(); return true; });
    return () => sub.remove();
  }, [canBack, focused]);
  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%`, opacity: progress.value >= 1 ? withTiming(0, { duration: 300 }) : 1 }));

  // The bearer token must only ever go to our own server: other sites open in the browser.
  const allow = (r: { url: string }) => {
    if (r.url.startsWith(`${server}/`) || r.url === 'about:blank' || r.url.startsWith('blob:')) return true;
    Linking.openURL(r.url).catch(() => {});
    return false;
  };
  const moved = (n: WebViewNavigation) => {
    setCanBack(n.canGoBack && !n.url.includes('/api/mobile/web'));
    if (n.url.startsWith(`${server}/login`)) start();   // the web session ran out: hand over again
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={title} always back={!leave} right={<IconButton icon={RotateCw} label="Reload" size={20} onPress={() => (failed ? start() : view.current?.reload())} />} />
      <View style={{ height: 2 }}><Animated.View style={[{ height: 2, backgroundColor: c.tone.blue.solid }, bar]} /></View>
      <View style={{ flex: 1 }}>
        {failed ? <Empty icon={CloudOff} title="Could not open the page" text="Check your internet and try again" action="Try again" onAction={start} /> : headers && (
          <WebView
            ref={view} source={{ uri: `${server}/api/mobile/web?to=${encodeURIComponent(to)}`, headers }} userAgent={`Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 Mobile ${WEB_USER_AGENT}`}
            onShouldStartLoadWithRequest={allow} onNavigationStateChange={moved} originWhitelist={['*']} setSupportMultipleWindows={false} mixedContentMode="never" allowFileAccess={false}
            sharedCookiesEnabled thirdPartyCookiesEnabled={false} pullToRefreshEnabled={false} overScrollMode="never" nestedScrollEnabled
            onLoadProgress={(e) => { progress.value = withTiming(e.nativeEvent.progress, { duration: 180, easing: ease }); }} onLoadEnd={() => setReady(true)} onError={() => setFailed(true)}
            style={{ backgroundColor: '#FFFFFF' }}
          />
        )}
        {!ready && !failed && <Animated.View exiting={FadeOut.duration(200)} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}><WaitingMark size={44} /></Animated.View>}
      </View>
      {(done || leave) && (
        <Footer>
          {leave && <Button label={leave.label} kind="secondary" grow onPress={leave.run} />}
          {done && <Button label={done.label} grow busy={busy} onPress={async () => { setBusy(true); try { await done.run(); } finally { setBusy(false); } }} />}
        </Footer>
      )}
    </View>
  );
}
