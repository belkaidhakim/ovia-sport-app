/**
 * =====================================================
 * OVIA SPORT — AthleteQuickDrawer
 * =====================================================
 * Tiroir latéral slide-over qui affiche la fiche rapide
 * d'un athlète + ses documents administratifs déposés
 * depuis le Portail Adhérent avec aperçu intégré (PC & Android).
 */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Phone,
  CheckCircle2,
  Printer,
  RotateCcw,
  FileText,
  Eye,
  AlertCircle,
} from 'lucide-react';
import DocumentViewerModal from '../DocumentViewerModal';
import { supabase } from '../../supabaseClient';
import { resetPresences } from '../../services/finances.service';
import { getCyclePresencesCount, getSmartAccess, getCotisationStatus } from '../../utils/athleteHelpers';
import { APP_EVENTS, DEFAULT_SESSION_QUOTA } from '../../config/constants';
import { useAuth } from '../../contexts/AuthContext';
import { emitAthletesUpdated } from '../../hooks/useAthletes';
import toast from 'react-hot-toast';

export default function AthleteQuickDrawer() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const isEntraineur = role === 'entraineur';
  const [athlete, setAthlete] = useState(null);
  const [viewerDoc, setViewerDoc] = useState(null);
  const [validatingMed, setValidatingMed] = useState(false);

  // ── Écouter l'événement d'ouverture + recharger les pièces fraîches depuis Supabase ──
  useEffect(() => {
    const handleOpen = async (e) => {
      if (!e.detail) return;
      const incoming = e.detail;
      setAthlete(incoming);
      setViewerDoc(null);

      // Recharge les documents + statuts d'accès / cotisations / présences à jour depuis Supabase
      if (incoming.id) {
        try {
          const { data, error } = await supabase
            .from('athletes')
            .select(
              'photo, certificat_medical, extrait_naissance, autorisation_parentale, certificat_medical_valide, telephone, cartes_acces(statut, date_dernier_paiement, quota_reset_at), cotisations(periode_couverte_fin), presences(id, date_scan)'
            )
            .eq('id', incoming.id)
            .maybeSingle();

          if (!error && data) {
            setAthlete((prev) =>
              prev && prev.id === incoming.id ? { ...prev, ...data } : prev
            );
          }
        } catch {
          // Garde les données déjà chargées
        }
      }
    };
    window.addEventListener(APP_EVENTS.OPEN_ATHLETE_DRAWER, handleOpen);
    return () => window.removeEventListener(APP_EVENTS.OPEN_ATHLETE_DRAWER, handleOpen);
  }, []);

  // ── Fermeture avec la touche Échap ─────────────────────────────────
  useEffect(() => {
    if (!athlete) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (viewerDoc) setViewerDoc(null);
        else setAthlete(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [athlete, viewerDoc]);

  // ── Pointage rapide ─────────────────────────────────────────────────
  const handleQuickPresence = async () => {
    if (!athlete?.id) return;
    try {
      const scanIso = new Date().toISOString();
      const { error } = await supabase.from('presences').insert([{
        athlete_id: athlete.id,
        date_scan: scanIso,
      }]);
      if (error) {
        if (error.code === '23505') {
          toast('Déjà pointé présent aujourd\'hui !', { icon: '⚠️' });
          return;
        }
        throw error;
      }
      setAthlete((prev) => ({
        ...prev,
        presences: [...(Array.isArray(prev.presences) ? prev.presences : []), { id: `tmp-${Date.now()}`, date_scan: scanIso }],
      }));
      emitAthletesUpdated();
      toast.success(`Pointage enregistré pour ${athlete.prenom} ! (+1 séance)`, { icon: '🏊‍♂️' });
    } catch (e) {
      toast.error('Erreur lors du pointage: ' + e.message);
    }
  };

  // ── Remise à zéro rapide du quota ──────────────────────────────────
  const handleResetPresences = async () => {
    if (!athlete?.id) return;
    try {
      await resetPresences(athlete.id);
      await supabase.from('cartes_acces').update({ statut: 'ACTIVE' }).eq('athlete_id', athlete.id);
      const nowIso = new Date().toISOString();
      setAthlete((prev) => ({
        ...prev,
        cartes_acces: Array.isArray(prev.cartes_acces)
          ? [{ ...prev.cartes_acces[0], statut: 'ACTIVE', quota_reset_at: nowIso }]
          : { ...prev.cartes_acces, statut: 'ACTIVE', quota_reset_at: nowIso },
      }));
      emitAthletesUpdated();
      toast.success(`Assiduité réinitialisée à 0/8 pour ${athlete.prenom} !`, { icon: '🔄' });
    } catch (e) {
      toast.error('Erreur lors de la réinitialisation: ' + e.message);
    }
  };

  // ── Valider le certificat médical reçu depuis le portail ───────────
  const handleToggleMedicalValid = async () => {
    if (!athlete?.id || validatingMed) return;
    setValidatingMed(true);
    try {
      const nextVal = !athlete.certificat_medical_valide;
      const { error } = await supabase
        .from('athletes')
        .update({ certificat_medical_valide: nextVal })
        .eq('id', athlete.id);
      if (error) throw error;
      setAthlete((prev) => ({ ...prev, certificat_medical_valide: nextVal }));
      toast.success(
        nextVal ? 'Certificat médical validé ✓' : 'Validation certificat retirée'
      );
    } catch (e) {
      toast.error('Erreur validation médicale : ' + e.message);
    } finally {
      setValidatingMed(false);
    }
  };

  if (!athlete) return null;

  const presencesCount = getCyclePresencesCount(athlete);
  const smartAccess = getSmartAccess(athlete);
  const cotisInfo = getCotisationStatus(athlete.cotisations, athlete.cartes_acces);
  const initials = ((athlete.nom?.[0] || 'O') + (athlete.prenom?.[0] || 'S')).toUpperCase();

  const docs = [
    { key: 'photo', label: "Photo d'identité", value: athlete.photo },
    { key: 'certificat_medical', label: 'Certificat Médical', value: athlete.certificat_medical },
    { key: 'extrait_naissance', label: 'Extrait de Naissance', value: athlete.extrait_naissance },
    { key: 'autorisation_parentale', label: 'Autorisation Parentale', value: athlete.autorisation_parentale },
  ];
  const uploadedDocsCount = docs.filter((d) => Boolean(d.value)).length;
  const isPdfVal = (v) =>
    typeof v === 'string' && (v.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(v));

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden"
        onClick={() => setAthlete(null)}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        role="dialog"
        aria-label={`Fiche de ${athlete.prenom} ${athlete.nom}`}
        className="fixed inset-y-0 right-0 w-96 max-w-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col z-50"
        style={{ animation: 'slideInRight 0.2s cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        {/* ── En-tête ───────────────────────────────────────────────── */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex items-center gap-3 min-w-0">
            {athlete.photo ? (
              <img
                src={athlete.photo}
                alt={athlete.prenom}
                className="w-12 h-12 rounded-xl object-cover border border-slate-300 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white font-black flex items-center justify-center text-base shrink-0 shadow-sm">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-black text-slate-900 dark:text-white text-sm truncate">
                {athlete.nom?.toUpperCase()} {athlete.prenom}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {athlete.categorie || athlete.groupes?.nom || athlete.groupe || 'Section Natation'}
              </p>
              <span
                className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                  smartAccess.code === 'AUTORISE'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : smartAccess.code === 'TOLERANCE'
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" /> {smartAccess.label} · {smartAccess.sublabel}
              </span>
            </div>
          </div>
          <button
            onClick={() => setAthlete(null)}
            aria-label="Fermer"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Corps ────────────────────────────────────────────────── */}
        <div className="p-5 space-y-5 flex-1 overflow-y-auto text-xs">
          {/* Carte d'accès & Quota de séances */}
          <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-semibold">Forfait Mensuel</span>
              <span className="px-2 py-0.5 rounded bg-blue-500/20 text-cyan-300 font-black">
                {presencesCount} / {athlete.maxSeances || DEFAULT_SESSION_QUOTA} séances
              </span>
            </div>
            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: DEFAULT_SESSION_QUOTA }).map((_, i) => (
                <div
                  key={i}
                  className={`h-2 rounded-sm transition-all ${i < presencesCount ? 'bg-cyan-400' : 'bg-slate-700'}`}
                />
              ))}
            </div>
            <div className="pt-2 flex gap-2">
              <button
                onClick={handleQuickPresence}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl font-bold text-white transition cursor-pointer shadow-md shadow-blue-600/30 text-xs"
              >
                + Pointer 1 présence
              </button>
              {presencesCount > 0 && (
                <button
                  onClick={handleResetPresences}
                  title="Remettre le quota à 0/8 séances"
                  className="px-2.5 py-2 bg-slate-800 hover:bg-rose-950/60 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 rounded-xl text-slate-300 transition cursor-pointer flex items-center gap-1 font-bold text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  0/8
                </button>
              )}
              <button
                onClick={() => { navigate(`/athletes/edit/${athlete.id}`); setAthlete(null); }}
                title="Ouvrir la fiche complète"
                className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-200 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Documents Administratifs déposés (Portail Adhérent & Admin) */}
          <div className="space-y-2.5 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5 m-0">
                <FileText className="w-3.5 h-3.5 text-sky-500" />
                Pièces du Dossier ({uploadedDocsCount}/4)
              </h3>
              {!isEntraineur && (
                <button
                  type="button"
                  disabled={validatingMed}
                  onClick={handleToggleMedicalValid}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer border transition ${
                    athlete.certificat_medical_valide
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-emerald-500/20'
                  }`}
                >
                  {athlete.certificat_medical_valide ? '✓ Médical validé' : 'Valider Médical'}
                </button>
              )}
            </div>

            <div className="space-y-2">
              {docs.map((d) => {
                const hasDoc = Boolean(d.value);
                const isPdf = isPdfVal(d.value);
                return (
                  <div
                    key={d.key}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      hasDoc
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                        : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {hasDoc && !isPdf ? (
                        <img
                          src={d.value}
                          alt={d.label}
                          className="w-8 h-8 rounded-lg object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                        />
                      ) : hasDoc ? (
                        <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-500 font-black text-[9px] flex items-center justify-center shrink-0">
                          PDF
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                          <AlertCircle className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {d.label}
                        </div>
                        <div className={`text-[10px] font-semibold ${hasDoc ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                          {hasDoc ? 'Reçu ✓' : 'Non fourni'}
                        </div>
                      </div>
                    </div>

                    {hasDoc && (
                      <button
                        type="button"
                        onClick={() => setViewerDoc({ title: d.label, src: d.value, isPdf })}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> Voir
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Situation financière (Masqué pour l'entraîneur) */}
          {!isEntraineur && (
            <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Situation Financière
              </h3>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Statut Cotisation</span>
                <span
                  className={`font-bold ${
                    cotisInfo.type === 'paid'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : cotisInfo.type === 'expired'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {cotisInfo.label}
                </span>
              </div>
              <div className="flex justify-between py-1 items-center">
                <span className="text-slate-500">Tarification appliquée</span>
                <span className="font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 px-2 py-0.5 rounded border border-violet-200 dark:border-violet-800">
                  {athlete.remise || 'Standard'}
                </span>
              </div>
            </div>
          )}

          {/* Contact tuteur */}
          {athlete.telephone && (
            <div className="space-y-2">
              <h3 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Contact Tuteur / Adhérent
              </h3>
              <a
                href={`tel:${athlete.telephone}`}
                className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold hover:text-blue-600 transition"
              >
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span>{athlete.telephone}</span>
              </a>
            </div>
          )}
        </div>

        {/* ── Pied — Actions rapides ────────────────────────────────── */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex gap-2">
          <button
            onClick={() => { navigate(`/athletes/edit/${athlete.id}`); setAthlete(null); }}
            className="flex-1 py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Modifier Dossier
          </button>
          <button
            onClick={() => { navigate('/finances'); setAthlete(null); }}
            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-xs font-bold text-white transition cursor-pointer shadow-sm"
          >
            Encaisser Mois
          </button>
        </div>
      </aside>

      {/* Modale Aperçu Document (Images & PDF, 100% compatible PC & Android APK) */}
      <DocumentViewerModal
        doc={
          viewerDoc
            ? {
                ...viewerDoc,
                title: `${viewerDoc.title} · ${athlete.prenom} ${athlete.nom?.toUpperCase()}`,
              }
            : null
        }
        filePrefix={`${viewerDoc?.title || 'Document'}_${athlete.nom || 'Membre'}`}
        onClose={() => setViewerDoc(null)}
      />

      <style>{`
        @keyframes slideInRight {
          from { transform: translateX(100%); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
      `}</style>
    </>
  );
}
