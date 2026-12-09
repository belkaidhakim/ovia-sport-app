import React, { useState } from 'react';
import {
  Camera,
  FileText,
  ShieldCheck,
  Upload,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
  Loader2,
  Eye,
  X,
  FileCheck2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { compressImageFile } from '../../utils/imageCompressor';
import { uploadAthleteMedia } from '../../utils/storageHelper';
import { calculateAge } from '../../utils/formatters';
import { openWhatsAppChat } from '../../utils/whatsappHelper';
import { hapticSuccess, hapticError, hapticTap } from '../../utils/nativeBridge';

const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 Mo max pour PDF

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier'));
    reader.readAsDataURL(file);
  });
}

export default function MemberDocumentsSection({
  session,
  lang = 'fr',
  clubWhatsapp,
  groupName = 'Section Natation',
  onSessionUpdated,
}) {
  const [uploadingKey, setUploadingKey] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);

  const isAr = lang === 'ar';
  const age = calculateAge(session?.date_naissance);
  const isMinor = age !== null && age < 18;

  const docItems = [
    {
      key: 'photo',
      folder: 'photos',
      title: isAr ? 'الصورة الشمسية (للبطاقة)' : "Photo d'identité (Badge)",
      desc: isAr
        ? 'صورة واضحة للوجه تظهر على بطاقة الدخول الرقمية.'
        : "Photo portrait nette affichée sur votre badge d'accès officiel.",
      accept: 'image/*',
      required: true,
      icon: Camera,
      value: session?.photo || '',
    },
    {
      key: 'certificat_medical',
      folder: 'certificats',
      title: isAr ? 'الشهادة الطبية للقدرة البدنية' : "Certificat Médical d'Aptitude",
      desc: isAr
        ? 'شهادة طبية حديثة تثبت القدرة على ممارسة السباحة (صورة أو PDF).'
        : 'Certificat médical de non contre-indication à la natation (Photo ou PDF).',
      accept: 'image/*,application/pdf',
      required: true,
      icon: ShieldCheck,
      value: session?.certificat_medical || '',
      validatedByClub: Boolean(session?.certificat_medical_valide),
    },
    {
      key: 'extrait_naissance',
      folder: 'identite',
      title: isAr ? 'شهادة الميلاد (Extrait de naissance)' : 'Extrait de Naissance',
      desc: isAr
        ? 'مطلوبة للتسجيل الفيدرالي وتحديد الفئة العمرية FANA (صورة أو PDF).'
        : 'Requis pour la licence fédérale FANA et la catégorie sportive (Photo ou PDF).',
      accept: 'image/*,application/pdf',
      required: true,
      icon: FileText,
      value: session?.extrait_naissance || '',
    },
    {
      key: 'autorisation_parentale',
      folder: 'autorisations',
      title: isAr ? 'الترخيص الأبوي الممضى' : 'Autorisation Parentale Signée',
      desc: isMinor
        ? isAr
          ? 'إجبارية للقُصّر أقل من 18 سنة (صورة أو PDF).'
          : 'Obligatoire pour les nageurs mineurs (-18 ans) (Photo ou PDF).'
        : isAr
          ? 'اختيارية للبالغين.'
          : 'Optionnelle pour les nageurs majeurs.',
      accept: 'image/*,application/pdf',
      required: isMinor,
      icon: FileCheck2,
      value: session?.autorisation_parentale || '',
    },
  ];

  const requiredDocs = docItems.filter((d) => d.required);
  const completedRequired = requiredDocs.filter((d) => Boolean(d.value) || d.validatedByClub).length;
  const progressPct = Math.round((completedRequired / Math.max(1, requiredDocs.length)) * 100);

  const handleUploadFile = async (docItem, file) => {
    if (!file || !session?.id) return;
    hapticTap();

    const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
    const isImage = file.type?.startsWith('image/');

    if (!isPdf && !isImage) {
      toast.error(isAr ? 'يرجى اختيار صورة (JPG/PNG) أو ملف PDF' : 'Format non supporté : choisissez une image ou un PDF.');
      return;
    }

    if (isPdf && file.size > MAX_PDF_BYTES) {
      toast.error(isAr ? 'حجم ملف PDF يتجاوز 4 ميغابايت' : 'Le fichier PDF dépasse la taille maximale de 4 Mo.');
      return;
    }

    setUploadingKey(docItem.key);
    const toastId = toast.loading(
      isAr ? 'جارٍ ضغط ورفع الوثيقة...' : `Envoi de « ${docItem.title} » en cours...`
    );

    try {
      // 1. Préparation / Compression optimisée mobile (légère et rapide pour la base + Android)
      let preparedDataUrl = '';
      if (isImage) {
        preparedDataUrl = await compressImageFile(
          file,
          docItem.key === 'photo' ? 420 : 1000,
          docItem.key === 'photo' ? 520 : 1300,
          0.74
        );
      } else {
        preparedDataUrl = await fileToDataUrl(file);
      }

      if (!preparedDataUrl) {
        throw new Error('Impossible de traiter ce fichier.');
      }

      // 2. Upload vers Supabase Storage (avec fallback Data URL compressée)
      const finalUrl = await uploadAthleteMedia(preparedDataUrl, docItem.folder, preparedDataUrl);

      // 3. Sauvegarde sécurisée en base Supabase via RPC v4 (vérifie id + token_qr + date_naissance)
      const normalizedDob = session.date_naissance
        ? String(session.date_naissance).slice(0, 10)
        : null;

      let saved = false;
      let lastDbError = null;

      try {
        const { data: rpcRes, error: rpcErr } = await supabase.rpc('rpc_member_upload_document', {
          p_athlete_id: session.id,
          p_token_qr: session.token_qr || null,
          p_date_naissance: normalizedDob,
          p_doc_type: docItem.key,
          p_doc_value: finalUrl,
        });
        if (!rpcErr && rpcRes?.success) {
          saved = true;
        } else if (rpcErr) {
          lastDbError = rpcErr;
          console.warn('[MemberDocumentsSection] RPC v4 erreur:', rpcErr.message);
        }
      } catch (e) {
        lastDbError = e;
      }

      // 4. Fallback direct UPDATE en vérifiant réellement qu'une ligne a été modifiée (`.select('id')`)
      if (!saved) {
        const { data: updatedRow, error: updateErr } = await supabase
          .from('athletes')
          .update({ [docItem.key]: finalUrl })
          .eq('id', session.id)
          .select('id')
          .maybeSingle();

        if (!updateErr && updatedRow?.id) {
          saved = true;
        } else {
          lastDbError = updateErr || lastDbError;
        }
      }

      if (!saved) {
        const detail = lastDbError?.message || 'Permission serveur requise (migration SQL v4)';
        console.error('[MemberDocumentsSection] Échec persistance Supabase:', detail);
        throw new Error(
          isAr
            ? 'تعذر حفظ الوثيقة على الخادم (يرجى تنفيذ التحديث SQL v4 في Supabase أو إرسالها عبر واتساب).'
            : "Enregistrement serveur refusé : l'administration doit exécuter le script SQL v4 dans Supabase (ou envoyez le document sur WhatsApp)."
        );
      }

      // 5. Mise à jour immédiate de la session locale uniquement après confirmation serveur
      const updatedSession = {
        ...session,
        [docItem.key]: finalUrl,
        documents_updated_at: new Date().toISOString(),
      };
      onSessionUpdated(updatedSession);
      hapticSuccess();
      toast.success(
        isAr ? 'تم رفع الوثيقة وإرسالها إلى الإدارة بنجاح !' : `${docItem.title} transmis à l'administration ✓`,
        { id: toastId }
      );
    } catch (err) {
      console.error('[MemberDocumentsSection] upload error:', err);
      hapticError();
      toast.error(
        err?.message ||
          (isAr
            ? 'تعذر رفع الوثيقة. يرجى المحاولة أو إرسالها عبر واتساب.'
            : "Impossible d'enregistrer le document. Réessayez ou envoyez-le sur WhatsApp."),
        { id: toastId, duration: 5500 }
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const handleNotifyWhatsApp = () => {
    const uploadedLabels = docItems
      .filter((d) => Boolean(d.value))
      .map((d) => d.title)
      .join(', ');

    const msg = isAr
      ? `السلام عليكم إدارة نادي OVIA SPORT،\nلقد قمت برفع الوثائق الإدارية عبر فضاء المنخرط لصالح ${session.prenom} ${(session.nom || '').toUpperCase()} (رقم التسجيل: ${session.token_qr || session.id}، الفوج: ${groupName}).\nالوثائق المودعة: ${uploadedLabels || 'ملف محدث'}.`
      : `Bonjour l'administration OVIA SPORT 🏊‍♂️,\nJe viens de déposer/mettre à jour des pièces administratives sur le portail adhérent pour ${session.prenom} ${(session.nom || '').toUpperCase()} (Matricule : ${session.token_qr || session.id}, Groupe : ${groupName}).\nPièces présentes : ${uploadedLabels || 'Dossier mis à jour'}. Merci pour la validation !`;

    hapticTap();
    openWhatsAppChat(clubWhatsapp, msg);
  };

  const isPdfValue = (val) =>
    typeof val === 'string' && (val.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(val));

  return (
    <div className="space-y-5">
      {/* En-tête + Barre de complétude */}
      <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/85 border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 m-0">
              <FileText size={20} className="text-sky-400" />
              {isAr ? 'ملفي الإداري والوثائق' : 'Mon Dossier Administratif'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 mb-0">
              {isAr
                ? 'قم بتصوير أو رفع وثائقك (الصورة الشمسية، الشهادة الطبية، شهادة الميلاد...) مباشرة من هاتفك.'
                : "Chargez ou photographiez vos pièces officielles (photo d'identité, certificat médical, extrait de naissance...) directement depuis votre smartphone."}
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-3 bg-white/5 px-4 py-2.5 rounded-2xl border border-white/10">
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {isAr ? 'اكتمال الملف' : 'Complétude'}
              </div>
              <div className={`text-lg font-black ${progressPct === 100 ? 'text-emerald-400' : 'text-sky-400'}`}>
                {progressPct}%
              </div>
            </div>
            <div className="text-xs font-bold text-slate-300">
              {completedRequired}/{requiredDocs.length}
            </div>
          </div>
        </div>

        {/* Barre de progression */}
        <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              progressPct === 100
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                : 'bg-gradient-to-r from-sky-500 to-blue-600'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Grille des 4 Documents */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {docItems.map((docItem) => {
          const IconComp = docItem.icon;
          const hasFile = Boolean(docItem.value);
          const isPresent = hasFile || docItem.validatedByClub;
          const isBusy = uploadingKey === docItem.key;
          const isPdf = isPdfValue(docItem.value);

          return (
            <div
              key={docItem.key}
              className={`p-4 sm:p-5 rounded-3xl border transition-all flex flex-col justify-between gap-4 ${
                isPresent
                  ? 'bg-slate-900/85 border-emerald-500/30'
                  : 'bg-slate-900/85 border-amber-500/30'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                      isPresent
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    <IconComp size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-white m-0 leading-snug">
                      {docItem.title}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 mb-0 leading-relaxed">
                      {docItem.desc}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 inline-flex items-center gap-1 ${
                    isPresent
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  }`}
                >
                  {isPresent ? (
                    <>
                      <CheckCircle2 size={11} />
                      {isAr ? 'مودع' : 'Déposé'}
                    </>
                  ) : (
                    <>
                      <AlertCircle size={11} />
                      {docItem.required ? (isAr ? 'ناقص' : 'Manquant') : (isAr ? 'اختياري' : 'Optionnel')}
                    </>
                  )}
                </span>
              </div>

              {/* Aperçu miniature si déjà fourni */}
              {hasFile && (
                <div className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isPdf ? (
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center font-black text-[10px] shrink-0">
                        PDF
                      </div>
                    ) : (
                      <img
                        src={docItem.value}
                        alt={docItem.title}
                        className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-emerald-400 truncate">
                        {isAr ? 'الوثيقة محفوظة في ملفك' : 'Document enregistré dans votre dossier'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {isPdf ? 'Document PDF' : 'Image optimisée'}
                      </div>
                    </div>
                  </div>

                  {!isPdf && (
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ title: docItem.title, src: docItem.value })}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer border border-slate-700"
                    >
                      <Eye size={13} />
                      <span>{isAr ? 'معاينة' : 'Voir'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Bouton Upload / Caméra */}
              <label
                className={`w-full py-2.5 px-4 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isBusy
                    ? 'bg-slate-800 text-slate-400 cursor-wait'
                    : isPresent
                      ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                      : 'bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-600/25'
                }`}
              >
                {isBusy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>{isAr ? 'جارٍ الرفع...' : 'Envoi en cours...'}</span>
                  </>
                ) : (
                  <>
                    <Upload size={15} />
                    <span>
                      {hasFile
                        ? isAr
                          ? 'تحديث / استبدال الوثيقة'
                          : 'Remplacer ce document'
                        : isAr
                          ? 'تصوير أو رفع الوثيقة'
                          : 'Charger ou Photographier'}
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept={docItem.accept}
                  disabled={isBusy}
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) handleUploadFile(docItem, selected);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          );
        })}
      </div>

      {/* Bandeau WhatsApp Notification Administration */}
      <div className="p-5 rounded-3xl bg-emerald-950/35 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-extrabold text-white m-0 flex items-center gap-2">
            <MessageCircle size={17} className="text-emerald-400" />
            {isAr ? 'هل انتهيت من رفع وثائقك؟' : 'Vous venez de charger vos pièces ?'}
          </h4>
          <p className="text-xs text-slate-300 mt-1 mb-0">
            {isAr
              ? 'أرسل إشعاراً سريعاً للأمانة عبر واتساب لتأكيد ملفك وتفعيل البطاقة.'
              : "Prévenez le secrétariat sur WhatsApp en 1 clic pour accélérer la validation de votre dossier."}
          </p>
        </div>
        <button
          type="button"
          onClick={handleNotifyWhatsApp}
          className="w-full sm:w-auto px-4 py-3 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 shrink-0 cursor-pointer transition"
        >
          <MessageCircle size={16} />
          <span>{isAr ? 'إبلاغ الإدارة عبر واتساب' : "Prévenir l'administration"}</span>
        </button>
      </div>

      {/* Modale Aperçu Image */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-3xl p-4 max-w-lg w-full max-h-[90vh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h4 className="text-sm font-extrabold text-white m-0 truncate">{previewDoc.title}</h4>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={previewDoc.src}
              alt={previewDoc.title}
              className="w-full max-h-[70vh] object-contain rounded-2xl bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
