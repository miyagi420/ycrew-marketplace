/**
 * Crew CVs: one PDF per crew member in the private `crew-cvs` bucket at
 * `<uid>/cv.pdf`. Storage policies let only the crew member and employers they
 * applied to open it, through short-lived signed links.
 */
import * as DocumentPicker from 'expo-document-picker';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from './supabase';

export const CV_BUCKET = 'crew-cvs';
export const CV_MAX_BYTES = 10 * 1024 * 1024;
export const cvPath = (uid: string) => `${uid}/cv.pdf`;

export type CvUploadResult = 'ok' | 'cancelled' | 'tooLarge' | 'notPdf' | 'failed';

export async function pickAndUploadCv(uid: string): Promise<CvUploadResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.[0]) return 'cancelled';
  const asset = picked.assets[0];
  const isPdf = asset.mimeType === 'application/pdf' || asset.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return 'notPdf';
  if (asset.size && asset.size > CV_MAX_BYTES) return 'tooLarge';
  try {
    // Web gives a File; native gives a local URI we read into bytes.
    const body: Blob | ArrayBuffer = asset.file ?? (await (await fetch(asset.uri)).arrayBuffer());
    const path = cvPath(uid);
    const up = await supabase.storage.from(CV_BUCKET).upload(path, body, { upsert: true, contentType: 'application/pdf' });
    if (up.error) throw up.error;
    const { error } = await supabase.from('crew_profiles').update({ cv_url: path }).eq('user_id', uid);
    if (error) throw error;
    return 'ok';
  } catch (e) {
    console.warn('cv upload failed', e);
    return 'failed';
  }
}

export async function removeCv(uid: string): Promise<boolean> {
  const { error } = await supabase.storage.from(CV_BUCKET).remove([cvPath(uid)]);
  if (error) return false;
  const { error: err } = await supabase.from('crew_profiles').update({ cv_url: null }).eq('user_id', uid);
  return !err;
}

/** Opens a crew member's CV through a 5-minute signed link. */
export async function openCv(crewUserId: string): Promise<boolean> {
  const { data, error } = await supabase.storage.from(CV_BUCKET).createSignedUrl(cvPath(crewUserId), 300);
  if (error || !data) return false;
  await WebBrowser.openBrowserAsync(data.signedUrl);
  return true;
}
