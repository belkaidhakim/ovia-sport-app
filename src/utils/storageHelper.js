/**
 * =====================================================
 * OVIA SPORT — Storage Helper (Supabase Storage + Sécurité PII)
 * =====================================================
 * - Photos publiques (`photos`) -> bucket public `athlete-media`
 * - Pièces sensibles (`certificats`, `identite`, `autorisations`, `documents`)
 *   -> bucket PRIVÉ `athlete-documents` (URL signée temporaire ou fallback gracieux).
 * Si les buckets ne sont pas encore provisionnés, bascule sur la Data URL compressée.
 */

import { supabase } from '../supabaseClient';

const PUBLIC_BUCKET = 'athlete-media';
const PRIVATE_DOCS_BUCKET = 'athlete-documents';
const SENSITIVE_FOLDERS = new Set(['certificats', 'identite', 'autorisations', 'documents', 'medical']);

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
 * @param {File|Blob|string} fileOrDataUrl
 * @param {string} folder - ex: 'photos' | 'certificats' | 'identite'
 * @param {string} [fallbackDataUrl]
 * @returns {Promise<string>}
 */
export async function uploadAthleteMedia(fileOrDataUrl, folder = 'photos', fallbackDataUrl = null) {
  if (!fileOrDataUrl) return fallbackDataUrl || '';

  // Déjà une URL distante HTTP(S) ou référence privée
  if (typeof fileOrDataUrl === 'string' && (/^https?:\/\//i.test(fileOrDataUrl) || fileOrDataUrl.startsWith('private:'))) {
    return fileOrDataUrl;
  }

  const isSensitive = SENSITIVE_FOLDERS.has(String(folder).toLowerCase());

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

    // 1. Si document sensible, tenter d'abord le bucket PRIVÉ `athlete-documents`
    if (isSensitive) {
      const { error: privErr } = await supabase.storage
        .from(PRIVATE_DOCS_BUCKET)
        .upload(uniqueName, blob, {
          contentType,
          cacheControl: '3600',
          upsert: false,
        });

      if (!privErr) {
        const { data: signedData } = await supabase.storage
          .from(PRIVATE_DOCS_BUCKET)
          .createSignedUrl(uniqueName, 60 * 60 * 24 * 365); // 1 an pour affichage fluide en fiche admin
        if (signedData?.signedUrl) {
          return signedData.signedUrl;
        }
      }
    }

    // 2. Bucket standard `athlete-media` (photos publiques ou repli si bucket privé non créé)
    const { error: uploadError } = await supabase.storage
      .from(PUBLIC_BUCKET)
      .upload(uniqueName, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data: publicUrlData } = supabase.storage
      .from(PUBLIC_BUCKET)
      .getPublicUrl(uniqueName);

    if (publicUrlData?.publicUrl) {
      return publicUrlData.publicUrl;
    }

    return fallbackDataUrl || (typeof fileOrDataUrl === 'string' ? fileOrDataUrl : '');
  } catch (err) {
    console.warn('[storageHelper] Repli DataURL locale (bucket Storage indisponible):', err?.message || err);
    return fallbackDataUrl || (typeof fileOrDataUrl === 'string' ? fileOrDataUrl : '');
  }
}
