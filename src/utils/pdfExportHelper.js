/**
 * =====================================================
 * OVIA SPORT — Export & Partage Universel PDF (Web + Android APK)
 * =====================================================
 * Dans une WebView Android Capacitor, `doc.save()` génère un lien `blob:`
 * que WebView ne télécharge pas nativement.
 * Ce helper écrit le PDF dans le cache natif via `@capacitor/filesystem`
 * et ouvre immédiatement la feuille de partage / impression Android via
 * `@capacitor/share` (WhatsApp, Imprimer, Enregistrer, Drive...).
 */

import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Nettoie un nom de fichier PDF pour compatibilité Android/Windows
 */
function sanitizePdfFilename(filename) {
  const base = String(filename || `Ovia_Sport_${Date.now()}.pdf`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

/**
 * Exporte un document jsPDF de manière transparente sur PC (téléchargement)
 * et sur Android APK natif (Filesystem + Share / Imprimer / Enregistrer).
 * @param {import('jspdf').jsPDF} doc
 * @param {string} filename
 */
export async function saveOrSharePdf(doc, filename) {
  const safeName = sanitizePdfFilename(filename);

  if (Capacitor.isNativePlatform()) {
    try {
      const dataUri = doc.output('datauristring');
      const base64Data = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

      const writeRes = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Cache,
      });

      await Share.share({
        title: safeName.replace(/\.pdf$/i, '').replace(/_/g, ' '),
        text: 'Document officiel OVIA SPORT',
        url: writeRes.uri,
        dialogTitle: 'Enregistrer, imprimer ou partager le PDF',
      });
      return true;
    } catch (nativeErr) {
      // L'utilisateur a fermé la feuille de partage : ne pas traiter comme une erreur fatale
      const msg = String(nativeErr?.message || '').toLowerCase();
      if (msg.includes('cancel') || msg.includes('dismiss')) {
        return false;
      }
      console.warn('[pdfExportHelper] Repli doc.save suite à erreur native:', nativeErr);
    }
  }

  // Navigateur Web / PC standard
  doc.save(safeName);
  return true;
}

/**
 * Convertit une Data URL (ex: data:application/pdf;base64,...) en Blob + Object URL
 * (évite le blocage Chrome sur les `data:` dans iframe / target="_blank").
 * @param {string} dataUrl
 * @returns {{ blob: Blob, url: string } | null}
 */
export function dataUrlToObjectUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  try {
    const [header, base64Part] = dataUrl.split(',');
    if (!base64Part) return null;
    const mimeMatch = header.match(/data:([^;]+);/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const binary = atob(base64Part);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return { blob, url: URL.createObjectURL(blob) };
  } catch (err) {
    console.warn('[pdfExportHelper] dataUrlToObjectUrl error:', err);
    return null;
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Ouvre ou partage un document (PDF ou image) depuis une Data URL ou une URL HTTPS.
 * - Sur Android APK natif : écrit dans le cache Capacitor et ouvre le sélecteur Android (Lecteur PDF, Drive, Imprimer, WhatsApp).
 * - Sur navigateur PC / Mobile : convertit en Blob URL si besoin et ouvre dans un onglet ou déclenche le téléchargement.
 * @param {string} src
 * @param {string} filename
 * @param {{ forceDownload?: boolean }} [options]
 */
export async function openOrDownloadDocument(src, filename = 'Document_Ovia_Sport.pdf', options = {}) {
  if (!src) return false;
  const isPdf = typeof src === 'string' && (src.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(src));
  const safeName = isPdf
    ? sanitizePdfFilename(filename)
    : String(filename || 'Document_Ovia_Sport.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');

  // 1. APK Android natif (Capacitor Filesystem + Share)
  if (Capacitor.isNativePlatform()) {
    try {
      let base64Data = null;
      if (src.startsWith('data:')) {
        base64Data = src.includes(',') ? src.split(',')[1] : src;
      } else if (/^https?:\/\//i.test(src)) {
        const resp = await fetch(src);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        base64Data = await blobToBase64(blob);
      }

      if (base64Data) {
        const writeRes = await Filesystem.writeFile({
          path: safeName,
          data: base64Data,
          directory: Directory.Cache,
        });

        await Share.share({
          title: safeName.replace(/\.[^.]+$/, '').replace(/_/g, ' '),
          text: 'Document dossier adhérent OVIA SPORT',
          url: writeRes.uri,
          dialogTitle: 'Ouvrir avec un lecteur PDF ou partager',
        });
        return true;
      }
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('cancel') || msg.includes('dismiss')) return false;
      console.warn('[pdfExportHelper] Native open fallback:', err);
    }
  }

  // 2. Navigateur Web (PC & Mobile) — validation stricte du schéma / MIME
  const isSafeDataUrl = /^data:(image\/(jpeg|jpg|png|webp|gif)|application\/pdf);base64,/i.test(src);
  const isSafeHttpUrl = /^https?:\/\//i.test(src);
  if (!isSafeDataUrl && !isSafeHttpUrl) {
    console.warn('[pdfExportHelper] URL/MIME refusé pour sécurité');
    return false;
  }

  const converted = src.startsWith('data:') ? dataUrlToObjectUrl(src) : null;
  const targetUrl = converted ? converted.url : src;

  if (options.forceDownload) {
    const link = document.createElement('a');
    link.href = targetUrl;
    link.download = safeName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } else {
    const win = window.open(targetUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      // Si bloqué par popup blocker, déclenche un téléchargement direct
      const link = document.createElement('a');
      link.href = targetUrl;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  if (converted) {
    setTimeout(() => URL.revokeObjectURL(converted.url), 60_000);
  }
  return true;
}
