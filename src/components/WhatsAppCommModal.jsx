import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Copy,
  Check,
  Users,
  Phone,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ADMIN_WHATSAPP_TEMPLATES,
  getAthleteParentPhone,
  openWhatsAppChat,
  logWhatsAppDispatch,
} from '../utils/whatsappHelper';
import { hapticSuccess, hapticTap } from '../utils/nativeBridge';

/**
 * Canal de communication Administration -> Parents via WhatsApp
 * Supporte :
 * - Envoi individuel à un parent / adhérent
 * - Diffusion rapide multi-parents (campagne par sélection ou groupe) avec suivi « Envoyé ✓ »
 */
export default function WhatsAppCommModal({
  isOpen,
  onClose,
  recipients = [],
  defaultTemplateId = 'documents_manquants',
  cotisationMontant = 3000,
}) {
  const portalUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/espace-membre`;
    }
    return 'https://ovia-sport-app.vercel.app/espace-membre';
  }, []);

  const isMulti = recipients.length > 1;
  const primaryRecipient = recipients[0] || null;

  const [selectedTemplateId, setSelectedTemplateId] = useState(defaultTemplateId);
  const [messageText, setMessageText] = useState('');
  const [customPhone, setCustomPhone] = useState('');
  const [sentIds, setSentIds] = useState({});
  const [copied, setCopied] = useState(false);

  // Initialise le modèle et le téléphone à l'ouverture
  useEffect(() => {
    if (!isOpen || !primaryRecipient) return;
    setSelectedTemplateId(defaultTemplateId);
    setSentIds({});
    setCustomPhone(
      primaryRecipient.telephone_parent ||
        primaryRecipient.telephone_tuteur ||
        primaryRecipient.contact_urgence ||
        primaryRecipient.telephone ||
        ''
    );

    const tpl =
      ADMIN_WHATSAPP_TEMPLATES.find((item) => item.id === defaultTemplateId) ||
      ADMIN_WHATSAPP_TEMPLATES[0];

    if (isMulti) {
      // Utilise des balises dynamiques pour personnaliser automatiquement chaque parent
      const genericAthlete = {
        prenom: '{prenom}',
        nom: '{nom}',
        groupes: { nom: '{groupe}' },
        token_qr: '{matricule}',
        photo: true,
        certificat_medical: true,
        extrait_naissance: true,
      };
      setMessageText(tpl.build(genericAthlete, { montant: cotisationMontant, portalUrl }));
    } else {
      setMessageText(tpl.build(primaryRecipient, { montant: cotisationMontant, portalUrl }));
    }
  }, [isOpen, primaryRecipient, isMulti, defaultTemplateId, cotisationMontant, portalUrl]);

  if (!isOpen || recipients.length === 0) return null;

  const handleSelectTemplate = (tpl) => {
    hapticTap();
    setSelectedTemplateId(tpl.id);
    if (isMulti) {
      const genericAthlete = {
        prenom: '{prenom}',
        nom: '{nom}',
        groupes: { nom: '{groupe}' },
        token_qr: '{matricule}',
        photo: true,
        certificat_medical: true,
        extrait_naissance: true,
      };
      setMessageText(tpl.build(genericAthlete, { montant: cotisationMontant, portalUrl }));
    } else {
      setMessageText(tpl.build(primaryRecipient, { montant: cotisationMontant, portalUrl }));
    }
  };

  const renderMessageForAthlete = (athlete) => {
    if (!isMulti) return messageText;
    const grp = athlete?.groupes?.nom || athlete?.groupe || 'Section Natation';
    return messageText
      .replace(/\{prenom\}/gi, athlete?.prenom || '')
      .replace(/\{nom\}/gi, (athlete?.nom || '').toUpperCase())
      .replace(/\{groupe\}/gi, grp)
      .replace(/\{matricule\}/gi, athlete?.token_qr || '');
  };

  const handleSendSingle = () => {
    const targetPhone = customPhone || getAthleteParentPhone(primaryRecipient);
    if (!targetPhone) {
      toast.error('Veuillez renseigner un numéro de téléphone WhatsApp valide.');
      return;
    }
    const ok = openWhatsAppChat(targetPhone, messageText);
    if (ok) {
      hapticSuccess();
      logWhatsAppDispatch({
        athleteId: primaryRecipient.id,
        athleteName: `${primaryRecipient.nom || ''} ${primaryRecipient.prenom || ''}`.trim(),
        phone: targetPhone,
        templateId: selectedTemplateId,
      });
      toast.success('Conversation WhatsApp ouverte !');
    } else {
      toast.error('Format de numéro invalide (ex: 0555 12 34 56)');
    }
  };

  const handleSendToRecipient = (athlete) => {
    const phone = getAthleteParentPhone(athlete);
    if (!phone) {
      toast.error(`Aucun numéro enregistré pour ${athlete.prenom} ${athlete.nom}`);
      return;
    }
    const personalized = renderMessageForAthlete(athlete);
    const ok = openWhatsAppChat(phone, personalized);
    if (ok) {
      hapticSuccess();
      setSentIds((prev) => ({ ...prev, [athlete.id]: true }));
      logWhatsAppDispatch({
        athleteId: athlete.id,
        athleteName: `${athlete.nom || ''} ${athlete.prenom || ''}`.trim(),
        phone,
        templateId: selectedTemplateId,
      });
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      hapticTap();
      toast.success('Message copié dans le presse-papier');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copie impossible sur cet appareil');
    }
  };

  const sentCount = Object.keys(sentIds).length;
  const reachableCount = recipients.filter((r) => Boolean(getAthleteParentPhone(r))).length;

  return (
    <div className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white m-0 truncate">
                {isMulti
                  ? `Canal WhatsApp Parents (${recipients.length} sélectionnés)`
                  : `WhatsApp · ${primaryRecipient.prenom} ${(primaryRecipient.nom || '').toUpperCase()}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                {isMulti
                  ? `${reachableCount} numéro(s) joignable(s) • ${sentCount} envoyé(s)`
                  : `Groupe : ${primaryRecipient.groupes?.nom || primaryRecipient.groupe || 'Section Natation'}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sélection des Modèles Rapides */}
        <div className="mb-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
            Modèles officiels Administration → Parents
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ADMIN_WHATSAPP_TEMPLATES.map((tpl) => {
              const active = selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-500/50'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Numéro du parent (mode individuel) */}
        {!isMulti && (
          <div className="mb-4">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Numéro WhatsApp du parent / adhérent
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="Ex: 0555 12 34 56"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        )}

        {/* Éditeur du message */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Message à envoyer
            </label>
            {isMulti && (
              <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                Variables auto : {'{prenom}'}, {'{nom}'}, {'{groupe}'}
              </span>
            )}
          </div>
          <textarea
            rows={5}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="Rédigez votre message aux parents..."
            className="w-full p-3 rounded-xl text-xs sm:text-sm leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-emerald-500"
          />
        </div>

        {/* Liste des destinataires (Mode Diffusion Multi-Parents) */}
        {isMulti && (
          <div className="mb-4">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> File d&apos;envoi rapide ({sentCount}/{reachableCount})
              </span>
              {reachableCount < recipients.length && (
                <span className="text-amber-500 flex items-center gap-1 normal-case font-semibold">
                  <AlertCircle className="w-3 h-3" />
                  {recipients.length - reachableCount} sans numéro
                </span>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {recipients.map((athlete) => {
                const phone = getAthleteParentPhone(athlete);
                const isSent = Boolean(sentIds[athlete.id]);
                return (
                  <div
                    key={athlete.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      isSent
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
                        : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {athlete.prenom} {(athlete.nom || '').toUpperCase()}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {phone ? `+${phone}` : 'Numéro manquant'} •{' '}
                        {athlete.groupes?.nom || athlete.groupe || 'Membre'}
                      </div>
                    </div>

                    {phone ? (
                      <button
                        type="button"
                        onClick={() => handleSendToRecipient(athlete)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                          isSent
                            ? 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                            : 'bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 shadow-xs'
                        }`}
                      >
                        {isSent ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Envoyé
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" /> Envoyer
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-rose-500 px-2 py-1 rounded bg-rose-500/10 shrink-0">
                        Sans tél.
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handleCopyMessage}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copié' : 'Copier le texte'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Fermer
            </button>

            {!isMulti && (
              <button
                type="button"
                onClick={handleSendSingle}
                className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 text-xs font-extrabold flex items-center gap-2 shadow-md shadow-emerald-500/20 transition cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Ouvrir dans WhatsApp
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
