import React, { useEffect, useState } from 'react';
import { X, Download, ExternalLink, FileText, ShieldCheck, Loader2 } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import toast from 'react-hot-toast';
import { dataUrlToObjectUrl, openOrDownloadDocument } from '../utils/pdfExportHelper';

function isPdfSource(src) {
  if (typeof src !== 'string') return false;
  return src.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(src);
}

function isMobilePdfEnvironment() {
  if (Capacitor.isNativePlatform()) return true;
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * Modale universelle de consultation de documents (Images & PDF)
 * - PC : Convertit automatiquement les Data URL PDF en Blob URL pour un rendu natif 100% fiable dans iframe + ouverture/téléchargement.
 * - Android APK / Mobile : Android WebView ne rendant pas les PDF en iframe, propose l'ouverture native instantanée
 *   dans le lecteur PDF Android (Drive / Adobe / Imprimer / Partager) via Capacitor Filesystem + Share.
 */
export default function DocumentViewerModal({
  doc,
  onClose,
  filePrefix = 'Document',
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [opening, setOpening] = useState(false);

  const src = doc?.src || '';
  const title = doc?.title || 'Document';
  const isPdf = doc?.isPdf !== undefined ? Boolean(doc.isPdf) : isPdfSource(src);
  const isMobileEnv = isMobilePdfEnvironment();
  const safeFilename = `${String(filePrefix || title).replace(/\s+/g, '_')}.${isPdf ? 'pdf' : 'jpg'}`;

  useEffect(() => {
    if (!src || !isPdf || !src.startsWith('data:')) {
      setBlobUrl(null);
      return undefined;
    }
    const converted = dataUrlToObjectUrl(src);
    if (converted?.url) {
      setBlobUrl(converted.url);
      return () => URL.revokeObjectURL(converted.url);
    }
    setBlobUrl(null);
    return undefined;
  }, [src, isPdf]);

  if (!doc || !src) return null;

  const previewUrl = isPdf ? (blobUrl || src) : src;

  const handleOpenExternal = async () => {
    setOpening(true);
    try {
      await openOrDownloadDocument(src, safeFilename, { forceDownload: false });
    } catch {
      toast.error("Impossible d'ouvrir ce document.");
    } finally {
      setOpening(false);
    }
  };

  const handleDownload = async () => {
    setOpening(true);
    try {
      await openOrDownloadDocument(src, safeFilename, { forceDownload: true });
    } catch {
      toast.error('Impossible de télécharger ce document.');
    } finally {
      setOpening(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl sm:rounded-3xl p-4 max-w-3xl w-full max-h-[92vh] flex flex-col gap-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-white m-0 flex items-center gap-2 truncate">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{title}</span>
          </h4>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenExternal}
              disabled={opening}
              className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
              title="Ouvrir le document"
            >
              {opening ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Ouvrir</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={opening}
              className="p-2 rounded-lg bg-slate-800 text-sky-400 hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
              title="Télécharger"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Fermer"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Corps Aperçu */}
        <div className="flex-1 overflow-auto rounded-xl bg-slate-950 flex items-center justify-center min-h-[280px]">
          {isPdf ? (
            isMobileEnv ? (
              <div className="flex flex-col items-center justify-center text-center p-6 sm:p-8 max-w-sm gap-4">
                <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                  <FileText className="w-8 h-8" />
                </div>
                <div>
                  <div className="text-base font-extrabold text-white">Document PDF prêt</div>
                  <p className="text-xs text-slate-400 mt-1 mb-0">
                    Android ouvre les fichiers PDF avec le lecteur PDF de votre téléphone (Drive PDF, Adobe, ou Impression).
                  </p>
                </div>
                <div className="flex flex-col w-full gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenExternal}
                    disabled={opening}
                    className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-sky-600/25 cursor-pointer disabled:opacity-60 transition"
                  >
                    {opening ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                    <span>Ouvrir / Lire le PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={opening}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs inline-flex items-center justify-center gap-2 border border-slate-700 cursor-pointer disabled:opacity-60 transition"
                  >
                    <Download className="w-4 h-4 text-sky-400" />
                    <span>Enregistrer / Partager</span>
                  </button>
                </div>
              </div>
            ) : (
              <iframe
                src={previewUrl}
                title={title}
                className="w-full h-[72vh] border-0 rounded-xl bg-white"
              />
            )
          ) : (
            <img
              src={src}
              alt={title}
              className="max-w-full max-h-[72vh] object-contain rounded-xl"
            />
          )}
        </div>
      </div>
    </div>
  );
}
