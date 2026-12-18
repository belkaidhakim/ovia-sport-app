import React, { useState, useMemo } from 'react';
import {
  AlertOctagon,
  MessageCircle,
  ExternalLink,
  CheckCircle2,
  UserCheck,
  Send
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { formatWhatsAppPhone } from '../../utils/formatters';
import { openWhatsAppChat } from '../../utils/whatsappHelper';
import toast from 'react-hot-toast';

export default function DashboardAlerts({ stats }) {
  const [activeTab, setActiveTab] = useState('bloques'); // 'bloques' | 'renouveler' | 'decrochage' | 'activer'
  const [showBulkWA, setShowBulkWA] = useState(false);

  const blockedList = useMemo(() => stats.blockedUnifiedAlerts || [], [stats.blockedUnifiedAlerts]);
  const renewList = useMemo(() => stats.expiringSoon || [], [stats.expiringSoon]);
  const dropoutList = useMemo(() => stats.dropoutList || [], [stats.dropoutList]);
  const toActivateList = useMemo(() => {
    const insc = (stats.pendingInscriptionsList || []).map((ins) => ({
      id: `insc-${ins.id}`,
      kind: 'inscription',
      nom: ins.nom,
      prenom: ins.prenom,
      telephone: ins.telephone,
      motif: 'Pré-inscription en attente',
      url: '/athletes?tab=inscriptions',
    }));
    const never = (stats.neverScannedList || []).map((ath) => ({
      id: `never-${ath.id}`,
      kind: 'never_scanned',
      nom: ath.nom,
      prenom: ath.prenom,
      telephone: ath.telephone || ath.contact_urgence || ath.telephone_tuteur,
      motif: 'Badge QR non activé',
      url: `/athletes?search=${encodeURIComponent(ath.nom || '')}`,
    }));
    return [...insc, ...never];
  }, [stats.pendingInscriptionsList, stats.neverScannedList]);

  const athletesWithPhoneBlocked = useMemo(() => {
    return blockedList
      .map((item) => {
        const a = item.athlete || item;
        const phone = formatWhatsAppPhone(a.telephone || a.contact_urgence || a.telephone_tuteur);
        if (!phone) return null;
        return {
          id: item.id,
          nom: a.nom,
          prenom: a.prenom,
          phone,
          motif: item.motif || 'Dossier bloqué',
          msg: `Bonjour ${a.prenom || ''}, votre accès bassin OVIA SPORT est suspendu (${item.motif}). Merci de régulariser votre situation au secrétariat.`,
        };
      })
      .filter(Boolean);
  }, [blockedList]);

  const athletesWithPhoneToRenew = useMemo(() => {
    return renewList
      .map((a) => {
        const phone = formatWhatsAppPhone(a.telephone || a.contact_urgence || a.telephone_tuteur);
        if (!phone) return null;
        const motif = a.motif || `Expire dans ${a.daysLeft}j`;
        return {
          id: a.id,
          nom: a.nom,
          prenom: a.prenom,
          phone,
          motif,
          msg: `Bonjour ${a.prenom || ''}, rappel OVIA SPORT : votre échéance arrive à terme (${motif}). Pensez à renouveler votre cotisation à l'accueil.`,
        };
      })
      .filter(Boolean);
  }, [renewList]);

  const bulkWhatsAppTargets =
    activeTab === 'renouveler' ? athletesWithPhoneToRenew : athletesWithPhoneBlocked;

  const tabs = [
    {
      id: 'bloques',
      dot: 'bg-rose-500',
      label: 'Bloqués',
      count: blockedList.length,
      activeCls: 'bg-rose-600 text-white border-rose-600',
    },
    {
      id: 'renouveler',
      dot: 'bg-amber-500',
      label: 'À renouveler',
      count: renewList.length,
      activeCls: 'bg-amber-500 text-slate-950 border-amber-500',
    },
    {
      id: 'decrochage',
      dot: 'bg-yellow-400',
      label: 'Décrochage',
      count: dropoutList.length,
      activeCls: 'bg-yellow-400 text-slate-950 border-yellow-400',
    },
    {
      id: 'activer',
      dot: 'bg-slate-400',
      label: 'À activer',
      count: toActivateList.length,
      activeCls: 'bg-slate-800 text-white border-slate-700',
    },
  ];

  const handleActionWhatsApp = (phone, message, fallbackLabel = 'Numéro manquant') => {
    if (!phone) {
      toast.error(`${fallbackLabel} pour ce dossier.`);
      return;
    }
    const ok = openWhatsAppChat(phone, message);
    if (!ok) toast.error('Numéro WhatsApp invalide.');
  };

  const handleCoachAlert = (athlete) => {
    const grp = athlete.groupes?.nom || athlete.groupe || 'Groupe';
    const text = `Alerte Coach OVIA SPORT (${grp}) : ${athlete.nom?.toUpperCase()} ${athlete.prenom} est absent(e) depuis ${athlete.daysAbsent}j (dernier scan : ${athlete.lastScanDateStr}). Merci de prendre contact.`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    toast.success(`Alerte coach copiée pour ${athlete.prenom} !`, { icon: '📋' });
  };

  return (
    <div className="p-4 sm:p-5 xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col justify-between">
      <div>
        {/* En-tête */}
        <div className="flex flex-wrap justify-between items-center mb-3.5 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertOctagon size={19} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mb-0">
                Centre d&apos;Alertes (Par Urgence)
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Actions directes 1 clic · Priorité légale &amp; recouvrement
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {bulkWhatsAppTargets.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowBulkWA(!showBulkWA)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer border-0"
              >
                <MessageCircle size={14} />
                <span>
                  {showBulkWA
                    ? 'Fermer'
                    : `Relancer tout (${bulkWhatsAppTargets.length})`}
                </span>
              </button>
            ) : null}
            <Link
              to="/alertes"
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition no-underline inline-flex items-center"
            >
              Tout voir →
            </Link>
          </div>
        </div>

        {/* Relance groupée WhatsApp (Bloqués / Non assurés ou À renouveler) */}
        <AnimatePresence>
          {showBulkWA ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="mb-3 overflow-hidden"
            >
              <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40">
                <h4 className="text-xs font-bold mb-2 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                  <MessageCircle size={14} />
                  <span>
                    Relance en chaîne WhatsApp ({bulkWhatsAppTargets.length}) — cliquer chaque pastille
                  </span>
                </h4>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                  {bulkWhatsAppTargets.map((target) => (
                    <a
                      key={`bulk-${target.id}`}
                      href={`https://wa.me/${target.phone}?text=${encodeURIComponent(target.msg)}`}
                      target="_blank"
                      rel="noreferrer"
                      title={target.motif}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#25D366] text-slate-950 hover:opacity-90 transition no-underline"
                      onClick={(e) => {
                        e.currentTarget.style.opacity = '0.5';
                      }}
                    >
                      <span className="uppercase">{target.nom}</span>
                      <span className="capitalize">{target.prenom?.toLowerCase()}</span>
                      <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 4 Onglets d'Urgence */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-2 mb-3 border-b border-slate-100 dark:border-slate-800">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap border transition cursor-pointer ${
                  isActive
                    ? tab.activeCls
                    : 'bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-current opacity-80' : tab.dot}`} />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    isActive ? 'bg-black/15' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Liste compacte stricte 1-ligne : Nom Prénom · Motif court · Bouton d'action */}
        <div className="space-y-1.5 max-h-[245px] overflow-y-auto pr-1">
          {activeTab === 'bloques' && (
            blockedList.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-500 font-bold flex flex-col items-center gap-1.5">
                <CheckCircle2 size={24} />
                <span>Aucun adhérent bloqué ou dossier non conforme !</span>
              </div>
            ) : (
              blockedList.slice(0, 12).map((item) => {
                const a = item.athlete;
                const phone = a.telephone || a.contact_urgence || a.telephone_tuteur;
                const msg = `Bonjour ${a.prenom || ''}, votre accès bassin OVIA SPORT est bloqué (${item.motif}). Merci de régulariser votre dossier au secrétariat.`;
                return (
                  <div
                    key={`blk-${item.id}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/5 border border-rose-500/20 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-1.5 truncate" title={`${a.nom?.toUpperCase()} ${a.prenom} · ${item.motif}`}>
                      <Link
                        to={`/athletes?search=${encodeURIComponent(a.nom || '')}`}
                        className="font-extrabold text-slate-900 dark:text-white hover:text-sky-500 truncate no-underline shrink-0 max-w-[140px] sm:max-w-none"
                      >
                        {a.nom?.toUpperCase()} {a.prenom}
                      </Link>
                      <span className="text-slate-400">·</span>
                      <span className="text-rose-600 dark:text-rose-400 font-bold truncate">
                        {item.motif}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleActionWhatsApp(phone, msg)}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                    >
                      <MessageCircle size={12} />
                      <span>Relancer</span>
                    </button>
                  </div>
                );
              })
            )
          )}

          {activeTab === 'renouveler' && (
            renewList.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Aucune échéance prévue dans les 15 prochains jours.
              </div>
            ) : (
              renewList.slice(0, 12).map((a) => {
                const phone = a.telephone || a.contact_urgence || a.telephone_tuteur;
                const motif = a.motif || `Expire dans ${a.daysLeft}j`;
                const msg = `Bonjour ${a.prenom || ''}, rappel OVIA SPORT : votre échéance arrive à terme (${motif}). Pensez à renouveler votre cotisation à l'accueil.`;
                return (
                  <div
                    key={`ren-${a.id}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-1.5 truncate" title={`${a.nom?.toUpperCase()} ${a.prenom} · ${motif}`}>
                      <Link
                        to={`/athletes?search=${encodeURIComponent(a.nom || '')}`}
                        className="font-extrabold text-slate-900 dark:text-white hover:text-sky-500 truncate no-underline shrink-0"
                      >
                        {a.nom?.toUpperCase()} {a.prenom}
                      </Link>
                      <span className="text-slate-400">·</span>
                      <span className="text-amber-600 dark:text-amber-400 font-bold truncate">
                        {motif}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleActionWhatsApp(phone, msg)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                    >
                      <Send size={11} />
                      <span>Rappeler</span>
                    </button>
                  </div>
                );
              })
            )
          )}

          {activeTab === 'decrochage' && (
            dropoutList.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-500 font-bold">
                Aucun décrochage réel (&gt;14j) détecté !
              </div>
            ) : (
              dropoutList.slice(0, 12).map((a) => (
                <div
                  key={`drp-${a.id}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-yellow-500/5 border border-yellow-500/25 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-1.5 truncate" title={`Dernier scan : ${a.lastScanDateStr}`}>
                    <Link
                      to={`/athletes?search=${encodeURIComponent(a.nom || '')}`}
                      className="font-extrabold text-slate-900 dark:text-white hover:text-sky-500 truncate no-underline shrink-0"
                    >
                      {a.nom?.toUpperCase()} {a.prenom}
                    </Link>
                    <span className="text-slate-400">·</span>
                    <span className="text-yellow-700 dark:text-yellow-400 font-bold truncate">
                      {a.daysAbsent}j sans scan ({a.lastScanDateStr})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCoachAlert(a)}
                    className="px-2.5 py-1 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 text-[11px] font-extrabold shrink-0 cursor-pointer transition"
                  >
                    Alerter coach
                  </button>
                </div>
              ))
            )
          )}

          {activeTab === 'activer' && (
            toActivateList.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Tous les badges sont activés et aucune inscription en attente.
              </div>
            ) : (
              toActivateList.slice(0, 12).map((item) => {
                const msg = `Bonjour ${item.prenom || ''}, votre badge d'accès numérique OVIA SPORT est prêt ! Présentez-le au scanner lors de votre prochaine séance.`;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-1.5 truncate" title={`${item.nom?.toUpperCase()} ${item.prenom} · ${item.motif}`}>
                      <span className="font-extrabold text-slate-900 dark:text-white truncate shrink-0">
                        {item.nom?.toUpperCase()} {item.prenom}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-semibold truncate">
                        {item.motif}
                      </span>
                    </div>
                    {item.kind === 'inscription' ? (
                      <Link
                        to={item.url}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 no-underline transition"
                      >
                        <UserCheck size={11} />
                        <span>Valider</span>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleActionWhatsApp(item.telephone, msg)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                      >
                        <Send size={11} />
                        <span>Envoyer badge</span>
                      </button>
                    )}
                  </div>
                );
              })
            )
          )}
        </div>
      </div>
    </div>
  );
}
