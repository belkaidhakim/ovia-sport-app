import React, { useState, useEffect, useMemo } from 'react';
import {
  Bell,
  AlertTriangle,
  Clock,
  ShieldAlert,
  UserPlus,
  CheckCircle2,
  RefreshCw,
  MessageCircle,
  ChevronRight,
  UserCheck,
  Send
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { useAthletes } from '../hooks/useAthletes';
import { useAssurances, calculateInsuranceStatus } from '../hooks/useAssurances';
import { evaluateAthleteAccess, isDateCoveredToday } from '../utils/athleteHelpers';
import { openWhatsAppChat } from '../utils/whatsappHelper';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'react-hot-toast';

export default function AlertsCenter() {
  const { role } = useAuth();
  const isEntraineur = role === 'entraineur';
  const { athletes, loading: loadingAthletes, fetchAthletes } = useAthletes();
  const { assurances, fetchAssurances, getAthleteAssurance } = useAssurances();
  const [loadingInscriptions, setLoadingInscriptions] = useState(false);
  const [activeTab, setActiveTab] = useState('bloques'); // 'bloques' | 'renouveler' | 'decrochage' | 'activer'
  const [inscriptions, setInscriptions] = useState([]);

  const loadAlertsData = async (force = false) => {
    setLoadingInscriptions(true);
    try {
      const [, inscriptionsRes] = await Promise.all([
        fetchAthletes(false, { force }),
        supabase
          .from('inscriptions')
          .select('id, nom, prenom, telephone, groupe_nom, date_demande, statut')
          .eq('statut', 'EN_ATTENTE')
          .order('date_demande', { ascending: false }),
        fetchAssurances()
      ]);

      if (inscriptionsRes.error) {
        console.warn('[AlertsCenter] Erreur chargement inscriptions:', inscriptionsRes.error.message);
      } else if (inscriptionsRes.data) {
        setInscriptions(inscriptionsRes.data);
      }
    } catch (err) {
      console.error('Erreur chargement alertes:', err);
      toast.error("Impossible de charger le centre d'alertes.");
    } finally {
      setLoadingInscriptions(false);
    }
  };

  const loading = loadingAthletes && athletes.length === 0 && loadingInscriptions;

  useEffect(() => {
    loadAlertsData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Classifier les alertes selon les 4 niveaux d'urgence opérationnelle
  const { blockedAlerts, renewAlerts, dropoutAlerts, activateAlerts } = useMemo(() => {
    const blocked = [];
    const renew = [];
    const dropouts = [];
    const activate = [];
    const now = new Date();
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    (athletes || []).forEach((athlete) => {
      const phone = athlete.telephone || athlete.contact_urgence || athlete.telephone_tuteur;
      const groupe = athlete.groupes?.nom || athlete.groupe || 'Sans groupe';
      const evalAccess = evaluateAthleteAccess(athlete);

      // Conformité légale (Certificat Médical & Assurance)
      const missingMed = !athlete.certificat_medical_valide;
      const athAssurance = getAthleteAssurance(athlete.id);
      const insStatus = calculateInsuranceStatus(athAssurance);
      const missingIns = !insStatus.isCovered;

      // Cotisation expirée / impayée vs échéance 7–15 jours
      const cotisArray = Array.isArray(athlete.cotisations) ? athlete.cotisations : [];
      const sortedCotis = [...cotisArray]
        .filter((c) => c?.periode_couverte_fin && !isNaN(new Date(c.periode_couverte_fin).getTime()))
        .sort((a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin));

      const lastEndDate = sortedCotis[0]?.periode_couverte_fin
        ? new Date(sortedCotis[0].periode_couverte_fin)
        : null;

      let cotisMotif = null;
      if (lastEndDate) {
        const endDay = new Date(lastEndDate);
        endDay.setHours(23, 59, 59, 999);
        if (!isDateCoveredToday(lastEndDate)) {
          const daysExpired = Math.max(1, Math.ceil((now - endDay) / (1000 * 60 * 60 * 24)));
          cotisMotif = `Cotis. expirée (${daysExpired}j)`;
        } else if (endDay <= in15Days) {
          const daysLeft = Math.max(0, Math.floor((endDay - now) / (1000 * 60 * 60 * 24)));
          renew.push({
            id: `ren-cot-${athlete.id}`,
            athleteId: athlete.id,
            nom: athlete.nom,
            prenom: athlete.prenom,
            telephone: phone,
            groupe,
            type: 'renew_cotisation',
            priority: 'warning',
            motif: `Cotis. expire dans ${daysLeft}j (${lastEndDate.toLocaleDateString('fr-FR')})`,
            targetUrl: `/athletes?search=${encodeURIComponent(athlete.nom || '')}`,
            daysLeft,
          });
        }
      } else if (evalAccess.code === 'BLOQUE') {
        cotisMotif = evalAccess.sublabel || 'Cotis. impayée';
      }

      if (insStatus.isCovered && insStatus.daysLeft !== null && insStatus.daysLeft <= 15) {
        renew.push({
          id: `ren-ins-${athlete.id}`,
          athleteId: athlete.id,
          nom: athlete.nom,
          prenom: athlete.prenom,
          telephone: phone,
          groupe,
          type: 'renew_insurance',
          priority: 'warning',
          motif: `Assur. expire dans ${insStatus.daysLeft}j`,
          targetUrl: '/assurances',
          daysLeft: insStatus.daysLeft,
        });
      }

      // Onglet 1 : 🔴 Bloqués (priorité légale Médical / Assurance en tête + Cotisation)
      if (missingMed || missingIns || cotisMotif) {
        const motifs = [];
        if (missingMed) motifs.push('Certif. manquant');
        if (missingIns) {
          motifs.push(
            insStatus.code === 'EXPIREE'
              ? `Assur. expirée (${Math.abs(insStatus.daysLeft || 0)}j)`
              : 'Non assuré'
          );
        }
        // Masquer les alertes financières pour le rôle entraîneur
        if (!isEntraineur && cotisMotif) motifs.push(cotisMotif);

        if (motifs.length > 0) {
          blocked.push({
            id: `blk-${athlete.id}`,
            athleteId: athlete.id,
            nom: athlete.nom,
            prenom: athlete.prenom,
            telephone: phone,
            groupe,
            type: missingIns && !missingMed && (isEntraineur || !cotisMotif) ? 'blocked_insurance' : 'blocked',
            priority: 'danger',
            severityScore: (missingMed ? 3 : 0) + (missingIns ? 3 : 0) + (!isEntraineur && cotisMotif ? 2 : 0),
            motif: motifs.join(' · '),
            targetUrl:
              missingIns && !missingMed && (isEntraineur || !cotisMotif)
                ? '/assurances'
                : `/athletes?search=${encodeURIComponent(athlete.nom || '')}`,
          });
        }
      }

      // Onglet 3 (🟡 Décrochage) vs Onglet 4 (⚪ À activer — Jamais scannés)
      const presList = Array.isArray(athlete.presences) ? athlete.presences.filter((p) => p && p.date_scan) : [];
      if (presList.length > 0) {
        const sortedPres = [...presList].sort((a, b) => new Date(b.date_scan) - new Date(a.date_scan));
        const lastScanDate = new Date(sortedPres[0].date_scan);
        if (!isNaN(lastScanDate.getTime()) && lastScanDate < fourteenDaysAgo) {
          const daysAbsent = Math.floor((now - lastScanDate) / (1000 * 60 * 60 * 24));
          dropouts.push({
            id: `drp-${athlete.id}`,
            athleteId: athlete.id,
            nom: athlete.nom,
            prenom: athlete.prenom,
            telephone: phone,
            groupe,
            type: 'dropout',
            priority: 'warning',
            daysAbsent,
            lastScanStr: lastScanDate.toLocaleDateString('fr-FR'),
            motif: `${daysAbsent}j sans scan · Dernier : ${lastScanDate.toLocaleDateString('fr-FR')}`,
            targetUrl: `/athletes?search=${encodeURIComponent(athlete.nom || '')}`,
          });
        }
      } else {
        const inscDate = athlete.date_inscription ? new Date(athlete.date_inscription) : null;
        const daysSinceInsc =
          inscDate && !isNaN(inscDate.getTime())
            ? Math.max(0, Math.floor((now - inscDate) / (1000 * 60 * 60 * 24)))
            : 0;
        activate.push({
          id: `act-ath-${athlete.id}`,
          athleteId: athlete.id,
          nom: athlete.nom,
          prenom: athlete.prenom,
          telephone: phone,
          groupe,
          type: 'never_scanned',
          priority: 'info',
          daysAbsent: daysSinceInsc,
          motif: `Badge non activé (${daysSinceInsc}j · Jamais scanné)`,
          targetUrl: `/athletes?search=${encodeURIComponent(athlete.nom || '')}`,
        });
      }
    });

    // Pré-inscriptions en ligne dans Onglet 4 (masqué pour l'entraîneur)
    if (!isEntraineur) {
      (inscriptions || []).forEach((ins) => {
        const rawDate = ins.date_demande || new Date().toISOString();
        const d = new Date(rawDate);
        const validDate = isNaN(d.getTime()) ? new Date() : d;
        activate.unshift({
          id: `act-insc-${ins.id}`,
          inscriptionId: ins.id,
          nom: ins.nom,
          prenom: ins.prenom,
          telephone: ins.telephone,
          groupe: ins.groupe_nom || 'Non précisé',
          type: 'pending_inscription',
          priority: 'info',
          motif: `Pré-inscription web (${validDate.toLocaleDateString('fr-FR')})`,
          targetUrl: '/athletes?tab=inscriptions',
        });
      });
    }

    return {
      blockedAlerts: blocked.sort((a, b) => b.severityScore - a.severityScore),
      renewAlerts: isEntraineur ? [] : renew.sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)),
      dropoutAlerts: dropouts.sort((a, b) => (b.daysAbsent || 0) - (a.daysAbsent || 0)),
      activateAlerts: activate,
    };
  }, [athletes, inscriptions, assurances, getAthleteAssurance, isEntraineur]);

  const filteredAlerts = useMemo(() => {
    switch (activeTab) {
      case 'bloques':
        return blockedAlerts;
      case 'renouveler':
        return renewAlerts;
      case 'decrochage':
        return dropoutAlerts;
      case 'activer':
        return activateAlerts;
      default:
        return blockedAlerts;
    }
  }, [activeTab, blockedAlerts, renewAlerts, dropoutAlerts, activateAlerts]);

  const handleDirectAction = (item) => {
    if (item.type === 'dropout') {
      const text = `Alerte Coach OVIA SPORT (${item.groupe}) : ${item.nom?.toUpperCase()} ${item.prenom} est absent(e) depuis ${item.daysAbsent}j (dernier scan : ${item.lastScanStr}). Merci de faire le suivi.`;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      toast.success(`Alerte coach copiée pour ${item.prenom} !`, { icon: '📋' });
      return;
    }

    if (!item.telephone) {
      toast.error('Aucun numéro de téléphone renseigné pour cet athlète.');
      return;
    }

    let msg = `Bonjour ${item.prenom}, le secrétariat OVIA SPORT vous invite à régulariser votre dossier (${item.motif}).`;
    if (item.type === 'renew_cotisation' || item.type === 'renew_insurance') {
      msg = `Bonjour ${item.prenom}, rappel OVIA SPORT : votre échéance arrive à terme (${item.motif}). Pensez à renouveler dès que possible à l'accueil.`;
    } else if (item.type === 'never_scanned') {
      msg = `Bonjour ${item.prenom}, votre badge d'accès OVIA SPORT est prêt ! Pensez à le présenter au scanner à l'entrée du bassin lors de votre prochaine séance. 🏊‍♂️`;
    }

    const ok = openWhatsAppChat(item.telephone, msg);
    if (!ok) toast.error('Format de numéro WhatsApp invalide.');
  };

  const totalCount = blockedAlerts.length + renewAlerts.length + dropoutAlerts.length + activateAlerts.length;

  const tabs = [
    { id: 'bloques', dot: 'bg-rose-500', label: 'Bloqués', count: blockedAlerts.length, activeCls: 'bg-rose-600 text-white' },
    { id: 'renouveler', dot: 'bg-amber-500', label: 'À renouveler (7-15j)', count: renewAlerts.length, activeCls: 'bg-amber-500 text-slate-950' },
    { id: 'decrochage', dot: 'bg-yellow-400', label: 'Décrochage (>14j)', count: dropoutAlerts.length, activeCls: 'bg-yellow-400 text-slate-950' },
    { id: 'activer', dot: 'bg-slate-400', label: 'À activer', count: activateAlerts.length, activeCls: 'bg-slate-800 text-white' },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider mb-2">
            <Bell className="w-3.5 h-3.5" />
            Centre de Pilotage &amp; Alertes par Urgence
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Alertes Opérationnelles ({totalCount})
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Priorité légale en tête · Zéro bruit administratif · Action directe en 1 clic.
          </p>
        </div>

        <button
          onClick={() => loadAlertsData(true)}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer self-start sm:self-auto disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>

      {/* 4 KPIs d'Urgence */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('bloques')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-2xl p-3.5 sm:p-4 shadow-sm cursor-pointer transition ${
            activeTab === 'bloques' ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">🔴 Bloqués</span>
            <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400">{blockedAlerts.length}</div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 mb-0 truncate">Impayés, médical ou assurance</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('renouveler')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-2xl p-3.5 sm:p-4 shadow-sm cursor-pointer transition ${
            activeTab === 'renouveler' ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">🟠 À renouveler</span>
            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">{renewAlerts.length}</div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 mb-0 truncate">Échéances sous 7 à 15 jours</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('decrochage')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-2xl p-3.5 sm:p-4 shadow-sm cursor-pointer transition ${
            activeTab === 'decrochage' ? 'border-yellow-500 ring-2 ring-yellow-500/20' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-yellow-600 dark:text-yellow-400 uppercase tracking-wider">🟡 Décrochage</span>
            <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0" />
          </div>
          <div className="text-2xl font-black text-yellow-600 dark:text-yellow-400">{dropoutAlerts.length}</div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 mb-0 truncate">Absents &gt;14j après 1er scan</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('activer')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-2xl p-3.5 sm:p-4 shadow-sm cursor-pointer transition ${
            activeTab === 'activer' ? 'border-slate-500 ring-2 ring-slate-500/20' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">⚪ À activer</span>
            <UserPlus className="w-4 h-4 text-sky-500 shrink-0" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">{activateAlerts.length}</div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 mb-0 truncate">Jamais scannés &amp; pré-inscriptions</p>
        </button>
      </div>

      {/* Onglets */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-none pb-2">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-2 border-0 ${
                isActive
                  ? `${tab.activeCls} shadow-sm`
                  : 'text-slate-600 dark:text-slate-400 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-current opacity-80' : tab.dot}`} />
              <span>{tab.label} ({tab.count})</span>
            </button>
          );
        })}
      </div>

      {/* Liste compacte 1-ligne : Nom Prénom · Motif court · Bouton d'action */}
      <div className="space-y-2">
        {loading ? (
          <div className="p-12 text-center text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-3 text-blue-500" />
            <p className="text-sm font-medium">Analyse des dossiers et des présences...</p>
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Tout est sous contrôle !
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Aucune alerte active dans cet onglet.
            </p>
          </div>
        ) : (
          filteredAlerts.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition"
            >
              {/* Format strict 1 ligne : Nom Prénom · Motif court */}
              <div
                className="min-w-0 flex items-center gap-2 truncate text-xs sm:text-sm"
                title={`${item.nom?.toUpperCase()} ${item.prenom} (${item.groupe}) · ${item.motif}`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    item.priority === 'danger'
                      ? 'bg-rose-500'
                      : item.priority === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                  }`}
                />
                <span className="font-extrabold text-slate-900 dark:text-white truncate shrink-0 max-w-[155px] sm:max-w-none">
                  {item.nom?.toUpperCase()} {item.prenom}
                </span>
                <span className="text-slate-400 shrink-0">·</span>
                <span
                  className={`font-semibold truncate ${
                    item.priority === 'danger'
                      ? 'text-rose-600 dark:text-rose-400'
                      : item.priority === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.motif}
                </span>
              </div>

              {/* Action directe 1 clic */}
              <div className="flex items-center gap-1.5 shrink-0">
                {item.type === 'pending_inscription' ? (
                  <Link
                    to={item.targetUrl}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold inline-flex items-center gap-1 no-underline transition"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Valider</span>
                  </Link>
                ) : item.type === 'dropout' ? (
                  <button
                    type="button"
                    onClick={() => handleDirectAction(item)}
                    className="px-3 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 text-xs font-extrabold cursor-pointer border-0 transition"
                  >
                    Alerter coach
                  </button>
                ) : item.type === 'never_scanned' ? (
                  <button
                    type="button"
                    onClick={() => handleDirectAction(item)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer border-0 transition"
                  >
                    <Send className="w-3 h-3" />
                    <span>Envoyer badge</span>
                  </button>
                ) : item.type.startsWith('renew_') ? (
                  <button
                    type="button"
                    onClick={() => handleDirectAction(item)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer border-0 transition"
                  >
                    <Send className="w-3 h-3" />
                    <span>Rappeler</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDirectAction(item)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer border-0 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Relancer</span>
                  </button>
                )}

                <Link
                  to={item.targetUrl}
                  title="Ouvrir la fiche"
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition no-underline"
                >
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
