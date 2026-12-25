/** Data cache. Kept on the phone so the app opens with the last known data when offline. */
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, dehydrate, focusManager, hydrate, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiError, api, type Rec } from './api';

const KEY = 'crm.cache.v1';
const MAX_AGE = 3 * 86_400_000;
// Pay, bank and tax data is never written to the phone's storage.
const PRIVATE = /salary|finance|transactions|accounts|employees|people|audit|activity-logs|assets\/tag/;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000, gcTime: MAX_AGE,
      retry: (n, err) => n < 2 && (!(err instanceof ApiError) || err.offline || err.status >= 500),
    },
  },
});

focusManager.setEventListener((set) => {
  const sub = AppState.addEventListener('change', (s) => set(s === 'active'));
  return () => sub.remove();
});

export async function restoreCache(owner: string) {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    if (saved?.owner === owner && Date.now() - saved.at < MAX_AGE) hydrate(queryClient, saved.state);
  } catch { /* an unreadable cache is just an empty one */ }
}

export async function saveCache(owner: string) {
  const state = dehydrate(queryClient, {
    shouldDehydrateQuery: (q) => q.state.status === 'success' && !PRIVATE.test(String(q.queryKey[0])),
  });
  await AsyncStorage.setItem(KEY, JSON.stringify({ owner, at: Date.now(), state })).catch(() => {});
}

export async function dropCache() {
  queryClient.clear();
  await AsyncStorage.removeItem(KEY);
}

/** GET a path. The path is the cache key, so `refreshAll('/api/tasks')` finds every variant. */
export function useGet<T = any>(path: string | null, opts: Rec = {}) {
  return useQuery<T>({ queryKey: [path], queryFn: () => api.get(path!), enabled: !!path, ...opts });
}

const PAGE = 25;
export function usePages(path: string, params: Rec = {}) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const key = `${path}${path.includes('?') ? '&' : '?'}${qs}`;
  return useInfiniteQuery({
    queryKey: [key, 'pages'],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get(`${key}&page=${pageParam}&limit=${PAGE}`),
    getNextPageParam: (last: Rec) => (last?.meta?.pages > last?.meta?.page ? last.meta.page + 1 : undefined),
  });
}

/** Mark everything under these paths as out of date (visible screens reload at once). */
export function refreshAll(...prefixes: string[]) {
  return queryClient.invalidateQueries({ predicate: (q) => prefixes.some((p) => String(q.queryKey[0]).startsWith(p)) });
}
