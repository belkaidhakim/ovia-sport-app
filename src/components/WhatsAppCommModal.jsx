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
  Save,
  BookmarkPlus,
  History,
  Trash2,
  RotateCcw,
  Edit3,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ADMIN_WHATSAPP_TEMPLATES,
  getAthleteParentPhone,
  getAthleteRawPhone,
  updateAthleteParentPhone,
  openWhatsAppChat,
  logWhatsAppDispatch,
  fetchSavedWhatsAppTemplates,
  getCachedWhatsAppTemplates,
  saveWhatsAppTemplates,
  interpolateWhatsAppMessage,
  extractTemplateFromRenderedMessage,
  getWhatsAppHistory,
  deleteWhatsAppHistoryItem,
} from '../utils/whatsappHelper';
import { hapticSuccess, hapticTap, hapticError } from '../utils/nativeBridge';

/**
 * Canal de communication Administration -> Parents via WhatsApp
 * - Mise à jour automatique & sauvegarde du numéro WhatsApp parent dans Supabase (`athletes.telephone`)
 * - Édition et sauvegarde permanente des modèles de messages (Supabase `club_settings` + cache local)
 * - Création de nouveaux modèles personnalisés + historique des messages enregistrés/envoyés
 */
export default function WhatsAppCommModal({
  isOpen,
  onClose,
  recipients = [],
  defaultTemplateId = 'documents_manquants',
  cotisationMontant = 3000,
  onPhoneUpdated,
}) {
  const portalUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/espace-membre`;
    }
    return 'https://ovia-sport-app.vercel.app/espace-membre';
  }, []);

  const isMulti = recipients.length > 1;
  const primaryRecipient = recipients[0] || null;

  const [modalTab, setModalTab] = useState('compose'); // 'compose' | 'history'
  const [savedTemplates, setSavedTemplates] = useState({ overrides: {}, customList: [] });
  const [selectedTemplateId, setSelectedTemplateId] = useState(defaultTemplateId);
  const [messageText, setMessageText] = useState('');
  const [isMessageDirty, setIsMessageDirty] = useState(false);

  // Téléphone parent (individuel + édition rapide en mode multi)
  const [customPhone, setCustomPhone] = useState('');
  const [originalPhone, setOriginalPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [localPhoneMap, setLocalPhoneMap] = useState({}); // { [athleteId]: rawPhone }
  const [editingRowPhoneId, setEditingRowPhoneId] = useState(null);
  const [editingRowPhoneValue, setEditingRowPhoneValue] = useState('');

  // Sauvegarde d'un nouveau modèle personnalisé
  const [showNewTplForm, setShowNewTplForm] = useState(false);
  const [newTplLabel, setNewTplLabel] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Suivi envoi & historique
  const [sentIds, setSentIds] = useState({});
  const [history, setHistory] = useState([]);
  const [copied, setCopied] = useState(false);

  // Construit le texte d'un modèle (en respectant les personnalisations sauvegardées)
  const buildTextForTemplate = (tplId, store, athleteTarget, multiMode) => {
    const templateContext = { montant: cotisationMontant, portalUrl };
    const effectiveTarget = multiMode
      ? {
          prenom: '{prenom}',
          nom: '{nom}',
          groupes: { nom: '{groupe}' },
          token_qr: '{matricule}',
          photo: true,
          certificat_medical: true,
          extrait_naissance: true,
        }
      : athleteTarget;

    // 1. Modèle personnalisé créé par l'admin
    const customFound = (store.customList || []).find((c) => c.id === tplId);
    if (customFound) {
      return multiMode
        ? customFound.text
        : interpolateWhatsAppMessage(customFound.text, effectiveTarget, templateContext);
    }

    // 2. Modèle intégré éventuellement surchargé/modifié par l'admin
    if (store.overrides && store.overrides[tplId]) {
      return multiMode
        ? store.overrides[tplId]
        : interpolateWhatsAppMessage(store.overrides[tplId], effectiveTarget, templateContext);
    }

    // 3. Modèle intégré par défaut
    const builtIn =
      ADMIN_WHATSAPP_TEMPLATES.find((item) => item.id === tplId) ||
      ADMIN_WHATSAPP_TEMPLATES[0];
    return builtIn.build(effectiveTarget, templateContext);
  };

  // Chargement à l'ouverture ou changement de destinataire
  useEffect(() => {
    if (!isOpen || !primaryRecipient) return;

    let cancelled = false;
    setModalTab('compose');
    setSentIds({});
    setShowNewTplForm(false);
    setNewTplLabel('');
    setEditingRowPhoneId(null);
    setHistory(getWhatsAppHistory());

    const initMap = {};
    recipients.forEach((r) => {
      initMap[r.id] = getAthleteRawPhone(r);
    });
    setLocalPhoneMap(initMap);

    const rawPhone = getAthleteRawPhone(primaryRecipient);
    setCustomPhone(rawPhone);
    setOriginalPhone(rawPhone);

    setSelectedTemplateId(defaultTemplateId);

    // Pré-rendu immédiat depuis le cache local pour éviter tout affichage du destinataire précédent
    const cachedStore = getCachedWhatsAppTemplates();
    setSavedTemplates(cachedStore);
    setMessageText(buildTextForTemplate(defaultTemplateId, cachedStore, primaryRecipient, isMulti));
    setIsMessageDirty(false);

    fetchSavedWhatsAppTemplates()
      .then((store) => {
        if (cancelled) return;
        setSavedTemplates(store);
        const initialMsg = buildTextForTemplate(defaultTemplateId, store, primaryRecipient, isMulti);
        setMessageText(initialMsg);
        setIsMessageDirty(false);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, primaryRecipient?.id, recipients.length, defaultTemplateId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen || recipients.length === 0) return null;

  const isPhoneChanged = customPhone.trim() !== originalPhone.trim();

  const handleSelectTemplate = (tplId) => {
    hapticTap();
    setSelectedTemplateId(tplId);
    const nextMsg = buildTextForTemplate(tplId, savedTemplates, primaryRecipient, isMulti);
    setMessageText(nextMsg);
    setIsMessageDirty(false);
  };

  // Mise à jour persistante du téléphone du parent dans Supabase
  const handleSaveSinglePhone = async ({ silent = false } = {}) => {
    if (!primaryRecipient?.id) return null;
    const trimmed = customPhone.trim();
    if (!trimmed) {
      if (!silent) toast.error('Veuillez saisir un numéro de téléphone.');
      return null;
    }

    setSavingPhone(true);
    try {
      const { raw, formatted } = await updateAthleteParentPhone(primaryRecipient.id, trimmed);
      setCustomPhone(raw);
      setOriginalPhone(raw);
      setLocalPhoneMap((prev) => ({ ...prev, [primaryRecipient.id]: raw }));
      onPhoneUpdated?.(primaryRecipient.id, raw);
      hapticSuccess();
      if (!silent) toast.success('Numéro WhatsApp du parent mis à jour sur sa fiche ✓');
      return formatted;
    } catch (err) {
      hapticError();
      toast.error(err.message || 'Impossible de mettre à jour le numéro');
      return null;
    } finally {
      setSavingPhone(false);
    }
  };

  // Mise à jour inline du téléphone en mode Multi-Parents
  const handleSaveRowPhone = async (athleteId) => {
    const trimmed = editingRowPhoneValue.trim();
    if (!trimmed) {
      toast.error('Veuillez saisir un numéro valide.');
      return;
    }
    setSavingPhone(true);
    try {
      const { raw } = await updateAthleteParentPhone(athleteId, trimmed);
      setLocalPhoneMap((prev) => ({ ...prev, [athleteId]: raw }));
      onPhoneUpdated?.(athleteId, raw);
      setEditingRowPhoneId(null);
      setEditingRowPhoneValue('');
      hapticSuccess();
      toast.success('Numéro enregistré sur la fiche !');
    } catch (err) {
      hapticError();
      toast.error(err.message || 'Erreur lors de la sauvegarde du numéro');
    } finally {
      setSavingPhone(false);
    }
  };

  // Sauvegarder la modification du modèle actuellement sélectionné
  const handleSaveCurrentTemplate = async () => {
    const rawText = messageText.trim();
    if (!rawText) {
      toast.error('Le message est vide.');
      return;
    }
    const text =
      !isMulti && primaryRecipient
        ? extractTemplateFromRenderedMessage(rawText, primaryRecipient, { portalUrl })
        : rawText;

    setSavingTemplate(true);
    try {
      const isCustom = (savedTemplates.customList || []).some((c) => c.id === selectedTemplateId);
      let nextStore;
      if (isCustom) {
        nextStore = {
          ...savedTemplates,
          customList: savedTemplates.customList.map((c) =>
            c.id === selectedTemplateId
              ? { ...c, text, updatedAt: new Date().toISOString() }
              : c
          ),
        };
      } else {
        nextStore = {
          ...savedTemplates,
          overrides: {
            ...savedTemplates.overrides,
            [selectedTemplateId]: text,
          },
        };
      }

      const saved = await saveWhatsAppTemplates(nextStore);
      setSavedTemplates(saved);
      setIsMessageDirty(false);
      hapticSuccess();
      toast.success('Modèle enregistré (le nom reste dynamique pour chaque adhérent) ✓');
    } catch {
      toast.error('Erreur lors de la sauvegarde du modèle');
    } finally {
      setSavingTemplate(false);
    }
  };

  // Enregistrer comme NOUVEAU modèle réutilisable
  const handleCreateCustomTemplate = async (e) => {
    e.preventDefault();
    const label = newTplLabel.trim();
    const rawText = messageText.trim();
    if (!label || !rawText) {
      toast.error('Indiquez un nom de modèle et un message.');
      return;
    }
    const text =
      !isMulti && primaryRecipient
        ? extractTemplateFromRenderedMessage(rawText, primaryRecipient, { portalUrl })
        : rawText;

    setSavingTemplate(true);
    try {
      const newEntry = {
        id: `custom_${Date.now()}`,
        label,
        text,
        updatedAt: new Date().toISOString(),
      };
      const nextStore = {
        ...savedTemplates,
        customList: [newEntry, ...(savedTemplates.customList || [])],
      };
      const saved = await saveWhatsAppTemplates(nextStore);
      setSavedTemplates(saved);
      setSelectedTemplateId(newEntry.id);
      setShowNewTplForm(false);
      setNewTplLabel('');
      setIsMessageDirty(false);
      hapticSuccess();
      toast.success(`Modèle « ${label} » enregistré pour tous les adhérents !`);
    } catch {
      toast.error("Impossible d'enregistrer le modèle");
    } finally {
      setSavingTemplate(false);
    }
  };

  // Supprimer un modèle personnalisé
  const handleDeleteCustomTemplate = async (tplId) => {
    const nextStore = {
      ...savedTemplates,
      customList: (savedTemplates.customList || []).filter((c) => c.id !== tplId),
    };
    const saved = await saveWhatsAppTemplates(nextStore);
    setSavedTemplates(saved);
    if (selectedTemplateId === tplId) {
      handleSelectTemplate('documents_manquants');
    }
    toast.success('Modèle personnalisé supprimé');
  };

  // Réinitialiser un modèle intégré sur sa version d'origine
  const handleResetBuiltInTemplate = async () => {
    if (!savedTemplates.overrides?.[selectedTemplateId]) return;
    const nextOverrides = { ...savedTemplates.overrides };
    delete nextOverrides[selectedTemplateId];
    const saved = await saveWhatsAppTemplates({
      ...savedTemplates,
      overrides: nextOverrides,
    });
    setSavedTemplates(saved);
    const defaultMsg = buildTextForTemplate(selectedTemplateId, saved, primaryRecipient, isMulti);
    setMessageText(defaultMsg);
    setIsMessageDirty(false);
    toast.success("Modèle réinitialisé à l'original");
  };

  // Sauvegarder uniquement le message dans l'historique sans ouvrir WhatsApp
  const handleSaveMessageDraft = () => {
    if (!messageText.trim()) {
      toast.error('Le message est vide.');
      return;
    }
    const updatedHistory = logWhatsAppDispatch({
      athleteId: isMulti ? 'multi' : primaryRecipient.id,
      athleteName: isMulti
        ? `Diffusion (${recipients.length} parents)`
        : `${primaryRecipient.prenom} ${(primaryRecipient.nom || '').toUpperCase()}`,
      phone: isMulti ? 'Multi-destinataires' : customPhone || getAthleteRawPhone(primaryRecipient),
      templateId: selectedTemplateId,
      message: messageText,
      status: 'saved',
    });
    setHistory(updatedHistory);
    hapticSuccess();
    toast.success("Message sauvegardé dans l'historique ✓");
  };

  const renderMessageForAthlete = (athlete) => {
    if (!isMulti) return messageText;
    return interpolateWhatsAppMessage(messageText, athlete, {
      montant: cotisationMontant,
      portalUrl,
    });
  };

  const handleSendSingle = async () => {
    let targetPhone = customPhone.trim() || getAthleteRawPhone(primaryRecipient);
    if (!targetPhone) {
      toast.error('Veuillez renseigner un numéro de téléphone WhatsApp valide.');
      return;
    }

    // Sauvegarde automatique du numéro modifié sur la fiche athlète avant d'ouvrir WhatsApp
    if (isPhoneChanged && primaryRecipient?.id) {
      const savedFormatted = await handleSaveSinglePhone({ silent: true });
      if (!savedFormatted) return;
      toast.success('Numéro mis à jour automatiquement sur la fiche ✓', { duration: 2200 });
    }

    const ok = openWhatsAppChat(targetPhone, messageText);
    if (ok) {
      hapticSuccess();
      const updatedHistory = logWhatsAppDispatch({
        athleteId: primaryRecipient.id,
        athleteName: `${primaryRecipient.prenom || ''} ${(primaryRecipient.nom || '').toUpperCase()}`.trim(),
        phone: targetPhone,
        templateId: selectedTemplateId,
        message: messageText,
        status: 'sent',
      });
      setHistory(updatedHistory);
    } else {
      toast.error('Format de numéro invalide (ex: 0555 12 34 56)');
    }
  };

  const handleSendToRecipient = (athlete) => {
    const rawPhone = localPhoneMap[athlete.id] ?? getAthleteRawPhone(athlete);
    const phone = getAthleteParentPhone({ ...athlete, telephone: rawPhone });
    if (!phone) {
      toast.error(`Aucun numéro enregistré pour ${athlete.prenom} ${athlete.nom}`);
      return;
    }
    const personalized = renderMessageForAthlete(athlete);
    const ok = openWhatsAppChat(phone, personalized);
    if (ok) {
      hapticSuccess();
      setSentIds((prev) => ({ ...prev, [athlete.id]: true }));
      const updatedHistory = logWhatsAppDispatch({
        athleteId: athlete.id,
        athleteName: `${athlete.prenom || ''} ${(athlete.nom || '').toUpperCase()}`.trim(),
        phone: rawPhone,
        templateId: selectedTemplateId,
        message: personalized,
        status: 'sent',
      });
      setHistory(updatedHistory);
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
  const reachableCount = recipients.filter((r) => {
    const raw = localPhoneMap[r.id] ?? getAthleteRawPhone(r);
    return Boolean(getAthleteParentPhone({ ...r, telephone: raw }));
  }).length;

  const isSelectedBuiltInOverridden = Boolean(savedTemplates.overrides?.[selectedTemplateId]);
  const isSelectedCustom = (savedTemplates.customList || []).some((c) => c.id === selectedTemplateId);

  return (
    <div className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 mb-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white m-0 truncate">
                {isMulti
                  ? `Canal WhatsApp Parents (${recipients.length})`
                  : `WhatsApp · ${primaryRecipient.prenom} ${(primaryRecipient.nom || '').toUpperCase()}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                {isMulti
                  ? `${reachableCount} joignable(s) • ${sentCount} envoyé(s)`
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

        {/* Onglets : Rédiger vs Messages Enregistrés */}
        <div className="flex gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 mb-4">
          <button
            type="button"
            onClick={() => setModalTab('compose')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              modalTab === 'compose'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
            Rédiger &amp; Modèles
          </button>
          <button
            type="button"
            onClick={() => {
              setHistory(getWhatsAppHistory());
              setModalTab('history');
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              modalTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5 text-sky-500" />
            Messages enregistrés ({history.length})
          </button>
        </div>

        {modalTab === 'history' ? (
          <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Aucun message sauvegardé ou envoyé pour le moment.
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {item.athleteName || 'Parent / Adhérent'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {item.phone || '-'} •{' '}
                        {item.sentAt
                          ? new Date(item.sentAt).toLocaleString('fr-FR', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        item.status === 'saved'
                          ? 'bg-sky-500/15 text-sky-500'
                          : 'bg-emerald-500/15 text-emerald-500'
                      }`}
                    >
                      {item.status === 'saved' ? 'Enregistré' : 'Envoyé ✓'}
                    </span>
                  </div>

                  {item.message && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800 m-0 max-h-28 overflow-y-auto">
                      {item.message}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    {item.message && (
                      <button
                        type="button"
                        onClick={() => {
                          setMessageText(item.message);
                          setIsMessageDirty(true);
                          setModalTab('compose');
                          toast.success("Message chargé dans l'éditeur");
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[11px] font-bold cursor-pointer hover:bg-sky-500/20"
                      >
                        Modifier / Réutiliser
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setHistory(deleteWhatsAppHistoryItem(item.id));
                        toast.success('Supprimé de l’historique');
                      }}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <>
            {/* Numéro WhatsApp du parent (avec mise à jour automatique en base) */}
            {!isMulti && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Numéro WhatsApp du parent / adhérent
                  </label>
                  {isPhoneChanged ? (
                    <span className="text-[10px] font-bold text-amber-500">
                      Modifié — sera enregistré sur la fiche
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-emerald-500">
                      Synchronisé avec la fiche ✓
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Phone className="w-4 h-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={customPhone}
                      onChange={(e) => setCustomPhone(e.target.value)}
                      placeholder="Ex: 0555 12 34 56"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  {isPhoneChanged && (
                    <button
                      type="button"
                      disabled={savingPhone}
                      onClick={() => handleSaveSinglePhone()}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {savingPhone ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Enregistrer n°</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Modèles Rapides (Intégrés + Modèles Personnalisés enregistrés) */}
            <div className="mb-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Modèles modifiables
                </div>
                {isSelectedBuiltInOverridden && (
                  <button
                    type="button"
                    onClick={handleResetBuiltInTemplate}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Réinitialiser
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ADMIN_WHATSAPP_TEMPLATES.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  const customized = Boolean(savedTemplates.overrides?.[tpl.id]);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-500/50'
                      }`}
                    >
                      <span>{tpl.label}</span>
                      {customized && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : 'bg-sky-500'}`}
                          title="Modèle personnalisé"
                        />
                      )}
                    </button>
                  );
                })}

                {(savedTemplates.customList || []).map((ct) => {
                  const active = selectedTemplateId === ct.id;
                  return (
                    <div key={ct.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate(ct.id)}
                        className={`px-3 py-1.5 rounded-l-xl text-xs font-bold transition cursor-pointer border ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        }`}
                      >
                        ★ {ct.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomTemplate(ct.id)}
                        title="Supprimer ce modèle"
                        className={`px-1.5 py-1.5 rounded-r-xl border border-l-0 text-xs cursor-pointer ${
                          active
                            ? 'bg-sky-700 text-white border-sky-600'
                            : 'bg-sky-50 dark:bg-sky-950/40 text-rose-500 border-sky-200 dark:border-sky-800 hover:bg-rose-500/10'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Éditeur du message + Actions de sauvegarde */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Message généré (modifiable librement)
                </label>
                <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                  Variables : {'{prenom}'}, {'{nom}'}, {'{groupe}'}
                </span>
              </div>
              <textarea
                rows={5}
                value={messageText}
                onChange={(e) => {
                  setMessageText(e.target.value);
                  setIsMessageDirty(true);
                }}
                placeholder="Modifiez ou rédigez votre message aux parents..."
                className="w-full p-3 rounded-xl text-xs sm:text-sm leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white outline-none focus:border-emerald-500"
              />

              {/* Barre de sauvegarde des modifications / nouveau modèle */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={handleSaveCurrentTemplate}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition border ${
                    isMessageDirty
                      ? 'bg-blue-600 hover:bg-blue-500 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSelectedCustom ? 'Mettre à jour ce modèle' : 'Enregistrer sur ce modèle'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowNewTplForm((v) => !v)}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 cursor-pointer transition"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Nouveau modèle
                </button>

                <button
                  type="button"
                  onClick={handleSaveMessageDraft}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer transition"
                >
                  <History className="w-3.5 h-3.5" />
                  Archiver message
                </button>
              </div>

              {/* Formulaire inline pour nommer et sauvegarder un nouveau modèle */}
              {showNewTplForm && (
                <form
                  onSubmit={handleCreateCustomTemplate}
                  className="mt-2.5 p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={newTplLabel}
                    onChange={(e) => setNewTplLabel(e.target.value)}
                    placeholder="Nom du modèle (ex: Fermeture piscine, Stage...)"
                    className="flex-1 px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-sky-500"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={savingTemplate}
                    className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    Créer &amp; Enregistrer
                  </button>
                </form>
              )}
            </div>

            {/* Liste des destinataires (Mode Diffusion Multi-Parents avec édition rapide du n°) */}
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
                    const rawPhone = localPhoneMap[athlete.id] ?? getAthleteRawPhone(athlete);
                    const phone = getAthleteParentPhone({ ...athlete, telephone: rawPhone });
                    const isSent = Boolean(sentIds[athlete.id]);
                    const isEditingRow = editingRowPhoneId === athlete.id;

                    return (
                      <div
                        key={athlete.id}
                        className={`p-2.5 rounded-xl border space-y-2 ${
                          isSent
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {athlete.prenom} {(athlete.nom || '').toUpperCase()}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate flex items-center gap-1.5">
                              <span>{phone ? `+${phone}` : 'Numéro manquant'}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRowPhoneId(isEditingRow ? null : athlete.id);
                                  setEditingRowPhoneValue(rawPhone || '');
                                }}
                                className="text-sky-500 hover:text-sky-400 inline-flex items-center gap-0.5 font-bold cursor-pointer bg-transparent border-0 p-0"
                                title="Modifier le numéro de ce parent"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{phone ? 'Modifier' : 'Ajouter n°'}</span>
                              </button>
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

                        {isEditingRow && (
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="tel"
                              value={editingRowPhoneValue}
                              onChange={(e) => setEditingRowPhoneValue(e.target.value)}
                              placeholder="Ex: 0555 12 34 56"
                              className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingPhone}
                              onClick={() => handleSaveRowPhone(athlete.id)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                            >
                              OK
                            </button>
                          </div>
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
                {copied ? 'Copié' : 'Copier'}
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
                    disabled={savingPhone}
                    onClick={handleSendSingle}
                    className="px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 text-xs font-extrabold flex items-center gap-2 shadow-md shadow-emerald-500/20 transition cursor-pointer disabled:opacity-50"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {isPhoneChanged ? 'Enregistrer n° & Envoyer' : 'Ouvrir dans WhatsApp'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
