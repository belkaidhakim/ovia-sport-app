/**
 * =====================================================
 * OVIA SPORT — Storage Helper (Supabase Storage + Fallback)
 * =====================================================
 * Téléverse les photos et justificatifs dans le bucket
 * Supabase Storage `athlete-media` afin d'alléger la table
 * `athletes` (fin des lourds blobs Base64 en base).
 * Si le bucket n'est pas encore provisionné, bascule de
 * manière transparente sur la Data URL compressée.
 */

import { supabase } from '../supabaseClient';

const BUCKET_NAME = 'athlete-media';

/**
 * Convertit une Data URL (ex: data:image/jpeg;base64,...) en Blob
 */
function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

/**
 * Upload un média (File, Blob ou DataURL) vers Supabase Storage.
 * Retourne l'URL publique si le bucket existe, sinon retourne le fallback DataURL.
 *
 * @param {File|Blob|string} fileOrDataUrl
 * @param {string} folder - ex: 'photos' | 'certificats' | 'identite'
 * @param {string} [fallbackDataUrl]
 * @returns {Promise<string>}
 */
export async function uploadAthleteMedia(fileOrDataUrl, folder = 'photos', fallbackDataUrl = null) {
  if (!fileOrDataUrl) return fallbackDataUrl || '';

  // Déjà une URL distante HTTP(S)
  if (typeof fileOrDataUrl === 'string' && /^https?:\/\//i.test(fileOrDataUrl)) {
    return fileOrDataUrl;
  }

  try {
    let blob = fileOrDataUrl;
    let ext = 'jpg';
    let contentType = 'image/jpeg';

    if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      blob = dataUrlToBlob(fileOrDataUrl);
      contentType = blob.type || 'image/jpeg';
      if (contentType.includes('png')) ext = 'png';
      else if (contentType.includes('pdf')) ext = 'pdf';
      else if (contentType.includes('webp')) ext = 'webp';
    } else if (fileOrDataUrl instanceof File) {
      contentType = fileOrDataUrl.type || 'image/jpeg';
      const nameParts = fileOrDataUrl.name.split('.');
      if (nameParts.length > 1) ext = nameParts.pop().toLowerCase();
    }

    const uniqueName = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(uniqueName, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: false
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data: publicUrlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(uniqueName);

    if (publicUrlData?.publicUrl) {
      return publicUrlData.publicUrl;
    }
  } catch (err) {
    console.warn('[StorageHelper] Fallback vers DataURL locale (bucket non actif ou hors-ligne):', err?.message || err);
  }

  return typeof fileOrDataUrl === 'string' ? fileOrDataUrl : (fallbackDataUrl || '');
}

