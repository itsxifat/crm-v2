import * as Haptics from 'expo-haptics';

const go = (kind: Haptics.AndroidHaptics) => { Haptics.performAndroidHapticsAsync(kind).catch(() => {}); };
export const tick = () => go(Haptics.AndroidHaptics.Segment_Tick);
export const tap = () => go(Haptics.AndroidHaptics.Context_Click);
export const confirm = () => go(Haptics.AndroidHaptics.Confirm);
export const reject = () => go(Haptics.AndroidHaptics.Reject);
