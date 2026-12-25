/** Photos and documents: pick or take one, shrink it, send it to /api/upload. */
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ApiError, api } from './api';

export type Picked = { uri: string; name: string; type: string };
const MAX = 5 * 1024 * 1024;
const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.55, exif: false };

const fromImage = (r: ImagePicker.ImagePickerResult): Picked | null => {
  const a = r.canceled ? null : r.assets[0];
  return a ? { uri: a.uri, name: a.fileName ?? 'photo.jpg', type: a.mimeType ?? 'image/jpeg' } : null;
};
export async function takePhoto() {
  const p = await ImagePicker.requestCameraPermissionsAsync();
  if (!p.granted) throw new Error('Allow the camera in the phone settings to take a photo');
  return fromImage(await ImagePicker.launchCameraAsync(opts));
}
export const pickPhoto = async () => fromImage(await ImagePicker.launchImageLibraryAsync(opts));
export async function pickPdf(): Promise<Picked | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  const a = r.canceled ? null : r.assets[0];
  return a ? { uri: a.uri, name: a.name, type: 'application/pdf' } : null;
}

/** Returns the stored file's address on the CRM. */
export async function upload(file: Picked, bucket: 'receipts' | 'assets' = 'receipts'): Promise<string> {
  const f = new File(file.uri);
  if ((f.size ?? 0) > MAX) throw new ApiError('Files can be up to 5 MB', 413);
  const body = new FormData();
  body.append('file', f as unknown as Blob, file.name);
  body.append('bucket', bucket);
  return (await api.form('/api/upload', body)).url;
}
