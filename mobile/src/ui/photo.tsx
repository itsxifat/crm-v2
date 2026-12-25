/** One picture or PDF: take it, pick it, see it, replace it. Uploads as soon as it is chosen. */
import { useState } from 'react';
import { View } from 'react-native';
import { Camera, FileText, Image as Pic, Paperclip, X } from 'lucide-react-native';
import { radius, useColors } from '@/theme';
import { pickPdf, pickPhoto, takePhoto, upload, type Picked } from '@/lib/upload';
import { fileUrl } from '@/lib/api';
import { IconButton, RemoteImage } from './basics';
import { Labeled } from './fields';
import { WaitingMark } from './mark';
import { MenuSheet, useOverlay } from './overlay';
import { Press } from './press';
import { T } from './text';

export function PhotoField({ label, value, onChange, error, hint, optional, bucket }: { label?: string; value: string | null; onChange: (url: string | null) => void; error?: string | null; hint?: string; optional?: boolean; bucket?: 'receipts' | 'assets' }) {
  const c = useColors();
  const { say } = useOverlay();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = (get: () => Promise<Picked | null>) => async () => {
    try { const f = await get(); if (!f) return; setBusy(true); onChange(await upload(f, bucket)); } catch (e) { say((e as Error).message, { bad: true }); } finally { setBusy(false); }
  };
  const image = !!value && /\.(jpe?g|png|webp|heic)(\?|$)/i.test(value);
  return (
    <Labeled label={label} error={error} hint={hint} optional={optional}>
      <View style={{ borderRadius: radius.md, borderWidth: 1.5, borderColor: error ? c.danger : c.line, borderStyle: value ? 'solid' : 'dashed', overflow: 'hidden', backgroundColor: value ? c.raised : c.bg }}>
        {busy ? <View style={{ height: 116, alignItems: 'center', justifyContent: 'center' }}><WaitingMark size={34} /></View> : value ? (
          <View>
            {image ? <RemoteImage uri={fileUrl(value)!} style={{ height: 200, width: '100%' }} /> : <View style={{ height: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 }}><FileText size={22} color={c.text} /><T v="label">Document attached</T></View>}
            <View style={{ position: 'absolute', top: 8, right: 8, backgroundColor: c.bg, borderRadius: 22 }}><IconButton icon={X} label="Remove" size={18} onPress={() => onChange(null)} /></View>
          </View>
        ) : (
          <Press fill onPress={() => setOpen(true)} accessibilityLabel={label ? `Add ${label.toLowerCase()}` : 'Add a file'} style={{ height: 116, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Camera size={24} color={c.text} strokeWidth={1.8} /><T v="label">Take or choose a photo</T>
          </Press>
        )}
      </View>
      <MenuSheet open={open} onClose={() => setOpen(false)} items={[
        { label: 'Take a photo', icon: Camera, onPress: run(takePhoto) }, { label: 'Choose a photo', icon: Pic, onPress: run(pickPhoto) }, { label: 'Choose a PDF', icon: Paperclip, onPress: run(pickPdf) },
      ]} />
    </Labeled>
  );
}
