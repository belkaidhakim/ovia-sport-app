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
