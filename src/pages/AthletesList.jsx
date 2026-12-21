import React, { useState, useRef, useEffect, useMemo, Suspense } from 'react';
import { 
  Upload, Download, Link2, Plus, Printer, Mail,
  ExternalLink, ShieldCheck, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, Trash2, RotateCcw, X, MessageCircle
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import BadgeGenerator from '../components/BadgeGenerator';
import WhatsAppCommModal from '../components/WhatsAppCommModal';
import AthletePerformancesModal from '../components/AthletePerformancesModal';
import ConfirmModal from '../components/ConfirmModal';
import { detectSiblingGroups } from '../utils/swimmingCategories';
import { getCotisationStatus, getSmartAccess, getCyclePresencesCount } from '../utils/athleteHelpers';
import { DEFAULT_SESSION_QUOTA } from '../config/constants';
import { generateBadgeSheetPDF } from '../utils/badgeSheetPdfGenerator';
import { generateOfficialRegistrationFormPdf } from '../utils/registrationFormPdfGenerator';
import { downloadSafeCsv, toLocalDateKey } from '../utils/csvHelper';
import toast from 'react-hot-toast';
import Papa from 'papaparse';
import { useAthletes } from '../hooks/useAthletes';
import { useGroupes } from '../hooks/useGroupes';
import { useRegistrationSettings } from '../hooks/useRegistrationSettings';
import { useAuth } from '../contexts/AuthContext';

const PendingInscriptions = React.lazy(() => import('./PendingInscriptions'));

// Sous-composants modulaires
import AthletesKPIs from '../components/athletes/AthletesKPIs';
import AthletesFilterBar from '../components/athletes/AthletesFilterBar';
import AthleteTableRow from '../components/athletes/AthleteTableRow';
import AthleteMobileCard from '../components/athletes/AthleteMobileCard';
import SmartAccessModal from '../components/athletes/SmartAccessModal';
import { 
  BulkGroupModal, 
  BulkCotisationModal, 
  BulkMessageModal 
} from '../components/athletes/BulkActionModals';

export default function AthletesList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { role } = useAuth();
  const isEntraineur = role === 'entraineur';

  // Données de base via hooks
  const { 
    athletes, 
    archivedAthletes, 
    loading, 
    loadingArchived, 
    fetchAthletes, 
    fetchArchivedAthletes, 
    archiveAthlete, 
    restoreAthlete,
    updateSmartAccess,
    resetAthletePresences,
    bulkResetAthletesPresences
  } = useAthletes();

  const { groupes } = useGroupes();
  const { isOpen: inscriptionsOuvertes, toggleInscriptions } = useRegistrationSettings();

  // Onglet actif : 'tous', 'attente', 'archives' (entraîneur restreint uniquement à 'tous')
  const initialTab = (!isEntraineur && searchParams.get('tab') === 'inscriptions') ? 'attente' : 
                     (!isEntraineur && searchParams.get('tab') === 'archives') ? 'archives' : 'tous';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [pendingCount, setPendingCount] = useState(0);

  // Filtres (avec prise en charge du paramètre URL ?search=...)
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [groupFilter, setGroupFilter] = useState('');
  const [cotisationFilter, setCotisationFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [quickView, setQuickView] = useState('all'); // 'all' | 'impayes' | 'medical' | 'fratries' | 'decrochage'

  // Pagination adaptative (15 cartes sur Android/mobile pour un défilement 60/120Hz fluide)
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 15 : 25
  );

  // Sélections & Actions groupées
  const [selectedAthletes, setSelectedAthletes] = useState([]);
  const [showBulkGroupModal, setShowBulkGroupModal] = useState(false);
  const [showBulkCotisModal, setShowBulkCotisModal] = useState(false);
  const [showBulkMessageModal, setShowBulkMessageModal] = useState(false);
  const [showBulkResetModal, setShowBulkResetModal] = useState(false);

  // Modales & Confirmations
  const [selectedAthleteForBadge, setSelectedAthleteForBadge] = useState(null);
  const [performanceAthlete, setPerformanceAthlete] = useState(null);
  const [activeMenuAthleteId, setActiveMenuAthleteId] = useState(null);
  const [smartAccessModalAthlete, setSmartAccessModalAthlete] = useState(null);
  const [athleteToArchive, setAthleteToArchive] = useState(null);
  const [athleteToRestore, setAthleteToRestore] = useState(null);
  const [athleteToResetPresences, setAthleteToResetPresences] = useState(null);
  const [whatsappTargets, setWhatsappTargets] = useState([]);
  const [whatsappTemplate, setWhatsappTemplate] = useState('documents_manquants');

  const openWhatsAppForAthlete = (athlete) => {
    if (!athlete) return;
    const hasMissingDocs =
      !athlete.photo ||
      (!athlete.has_certificat_medical && !athlete.certificat_medical && !athlete.certificat_medical_valide) ||
      (!athlete.has_extrait_naissance && !athlete.extrait_naissance);
    const cotis = getCotisationStatus(athlete.cotisations, athlete.cartes_acces);
    const tpl = cotis.type !== 'paid'
      ? 'relance_cotisation'
      : hasMissingDocs
        ? 'documents_manquants'
        : 'convocation_seance';
    setWhatsappTemplate(tpl);
    setWhatsappTargets([athlete]);
  };

  const openBulkWhatsApp = () => {
    const selectedList = athletes.filter((a) => selectedAthletes.includes(a.id));
    if (selectedList.length === 0) return;
    const tpl =
      quickView === 'impayes'
        ? 'relance_cotisation'
        : quickView === 'medical'
          ? 'documents_manquants'
          : 'convocation_seance';
    setWhatsappTemplate(tpl);
    setWhatsappTargets(selectedList);
  };

  const fileInputRef = useRef(null);

  // Détection des fratries (mémoïsé)
  const siblingMap = useMemo(() => detectSiblingGroups(athletes), [athletes]);

  // Synchronisation avec l'URL
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'inscriptions') {
      setActiveTab('attente');
    } else if (tabParam === 'archives') {
      setActiveTab('archives');
      fetchArchivedAthletes();
    } else {
      setActiveTab('tous');
    }

    const searchQuery = searchParams.get('search');
    if (searchQuery !== null) {
      setSearch(searchQuery);
    }
  }, [searchParams, fetchArchivedAthletes]);

  // Réinitialiser la pagination lors d'un changement de filtre
  useEffect(() => {
    setCurrentPage(1);
  }, [search, groupFilter, accessFilter, cotisationFilter, genderFilter, quickView]);

  // Récupération du compteur d'inscriptions en attente
  useEffect(() => {
    const fetchPending = async () => {
      try {
        const { count, error } = await supabase
          .from('inscriptions')
          .select('*', { count: 'exact', head: true })
          .eq('statut', 'EN_ATTENTE');
        if (!error && count !== null) {
          setPendingCount(count);
        }
      } catch {}
    };
    fetchPending();
  }, [activeTab]);

  useEffect(() => {
    fetchAthletes();
  }, [fetchAthletes]);

  // Fermer le menu d'action au clic externe
  useEffect(() => {
    const handleClickOutside = () => setActiveMenuAthleteId(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  // Copier le lien public
  const handleCopyPublicLink = () => {
    const url = `${window.location.origin}/inscription`;
    navigator.clipboard.writeText(url);
    toast.success("Lien du formulaire public copié ! 🔗", {
      icon: '📋',
      duration: 3000
    });
  };

  // Exporter en CSV
  const handleExport = () => {
    const listToExport = filteredAthletes;
    if (listToExport.length === 0) {
      toast.error("Aucun athlète à exporter.");
      return;
    }
    const exportData = listToExport.map(a => ({
      nom: a.nom,
      prenom: a.prenom,
      sexe: a.sexe || '',
      groupe: a.groupes?.nom || a.groupe || '',
      date_naissance: a.date_naissance ? new Date(a.date_naissance).toLocaleDateString('fr-FR') : '',
      lieu_naissance: a.lieu_naissance || '',
      telephone: a.telephone || '',
      certificat_medical_valide: a.certificat_medical_valide ? 'OUI' : 'NON',
      numero_licence: a.numero_licence || '',
      date_inscription: a.date_inscription ? new Date(a.date_inscription).toLocaleDateString('fr-FR') : ''
    }));

    downloadSafeCsv(`export_athletes_ovia_${toLocalDateKey(new Date())}.csv`, exportData);
    toast.success(`${listToExport.length} athlètes exportés en CSV`);
  };

  // Importer CSV
  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const toastId = toast.loading("Importation du fichier CSV...");
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data;
        let importedCount = 0;
        let skippedCount = 0;

        for (const row of rows) {
          if (!row.nom || !row.prenom) {
            skippedCount++;
            continue;
          }

          const isDuplicate = athletes.some(a => 
            a.nom.toLowerCase() === row.nom.toLowerCase() && 
            a.prenom.toLowerCase() === row.prenom.toLowerCase()
          );

          if (isDuplicate) {
            skippedCount++;
            continue;
          }

          const token_qr = `OVS-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
          let date_naissance = null;
          if (row.date_naissance) {
            const parts = row.date_naissance.split('/');
            if (parts.length === 3) {
              date_naissance = `${parts[2]}-${parts[1]}-${parts[0]}`;
            } else {
              const d = new Date(row.date_naissance);
              if (!isNaN(d.getTime())) date_naissance = d.toISOString().split('T')[0];
            }
          }

          try {
            const matchedGrp = row.groupe
              ? groupes.find(g => (g.nom || '').trim().toLowerCase() === row.groupe.trim().toLowerCase())
              : null;
            const { data: newAthlete, error } = await supabase
              .from('athletes')
              .insert([{
                nom: row.nom.trim().toUpperCase(),
                prenom: row.prenom.trim().charAt(0).toUpperCase() + row.prenom.trim().slice(1),
                sexe: row.sexe || null,
                groupe: matchedGrp?.nom || row.groupe || null,
                groupe_id: matchedGrp?.id || null,
                telephone: row.telephone || null,
                date_naissance: date_naissance,
                lieu_naissance: (row.lieu_naissance || row['Lieu de Naissance'] || row['lieu_de_naissance'] || row['Lieu'] || row['lieu'] || '').trim() || null,
                token_qr,
                est_actif: true
              }])
              .select()
              .single();
              
            if (!error && newAthlete?.id) {
              importedCount++;
              try {
                await supabase.from('cartes_acces').upsert([{
                  athlete_id: newAthlete.id,
                  statut: 'ACTIVE'
                }], { onConflict: 'athlete_id' });
              } catch {}
            }
          } catch (err) {
            console.error("Erreur import", err);
          }
        }

        toast.success(`${importedCount} athlètes importés avec succès. ${skippedCount > 0 ? `(${skippedCount} doublons ignorés)` : ''}`, { id: toastId });
        if (fileInputRef.current) fileInputRef.current.value = '';
        fetchAthletes(false, { force: true });
      },
      error: (error) => {
        console.error("Parse error:", error);
        toast.error("Erreur lors de la lecture du fichier CSV.", { id: toastId });
      }
    });
  };

  // Bascule du certificat médical
  const toggleMedicalCert = async (athleteId, currentStatus) => {
    try {
      const newStatus = !currentStatus;
      const { error } = await supabase
        .from('athletes')
        .update({ certificat_medical_valide: newStatus })
        .eq('id', athleteId);

      if (error) throw error;
      toast.success(newStatus ? "Certificat médical validé !" : "Certificat médical marqué comme manquant.");
      fetchAthletes(false, { force: true });
    } catch (err) {
      console.error('Erreur certificat médical:', err);
      toast.error("Erreur mise à jour certificat");
    }
  };

  // Export Planche PDF
  const handleExportBadgeSheet = async () => {
    const list = selectedAthletes.length > 0 
      ? athletes.filter(a => selectedAthletes.includes(a.id))
      : filteredAthletes;

    if (!list || list.length === 0) {
      toast.error("Sélectionnez au moins un athlète.");
      return;
    }

    const toastId = toast.loading(`Génération de la planche PDF (${list.length} badges)...`);
    try {
      await generateBadgeSheetPDF(list, `Planche_Badges_OviaSport_${list.length}_membres.pdf`);
      toast.success('Planche de badges générée avec succès ! 🖨️', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('Erreur lors de la génération de la planche PDF.', { id: toastId });
    }
  };

  // Filtrage combiné (mémoïsé)
  const filteredAthletes = useMemo(() => {
    return athletes.filter(athlete => {
      const nom = (athlete.nom || '').toLowerCase();
      const prenom = (athlete.prenom || '').toLowerCase();
      const groupeNom = (athlete.groupes?.nom || athlete.groupe || '').toLowerCase();
      const telephone = (athlete.telephone || '').replace(/\s+/g, '');
      const q = search.toLowerCase().trim().replace(/\s+/g, '');

      const matchesSearch = !q || nom.includes(q) || prenom.includes(q) || groupeNom.includes(q) || telephone.includes(q);

      const gFilter = groupFilter.toLowerCase().trim();
      const matchesGroup = !groupFilter || 
                           groupeNom === gFilter || 
                           groupeNom.includes(gFilter) ||
                           String(athlete.groupe_id) === String(groupFilter);

      // Smart Access
      const smartAccess = getSmartAccess(athlete);
      let matchesAccess = true;
      if (accessFilter === 'autorise') matchesAccess = smartAccess.code === 'AUTORISE';
      else if (accessFilter === 'essai') matchesAccess = smartAccess.code === 'TOLERANCE';
      else if (accessFilter === 'bloque') matchesAccess = smartAccess.code === 'BLOQUE';

      // Cotisation & Quota du cycle courant (respecte quota_reset_at)
      const cotisInfo = getCotisationStatus(athlete.cotisations, athlete.cartes_acces);
      const cyclePresenceCount = getCyclePresencesCount(athlete);
      const maxSessions = DEFAULT_SESSION_QUOTA || 8;
      let matchesCotisation = true;
      if (cotisationFilter === 'paye') matchesCotisation = cotisInfo.type === 'paid';
      else if (cotisationFilter === 'attente') matchesCotisation = cotisInfo.type === 'pending' || cotisInfo.type === 'expired';
      else if (cotisationFilter === 'epuise') matchesCotisation = cyclePresenceCount >= maxSessions;

      // Sexe
      const sexe = (athlete.sexe || '').trim().toUpperCase();
      const matchesGender = !genderFilter || sexe === genderFilter;

      // Vues rapides combinables (Fratries, Décrochage 14j+, Médical manquant, Impayés)
      let matchesQuickView = true;
      if (quickView === 'impayes') {
        matchesQuickView = cotisInfo.type !== 'paid';
      } else if (quickView === 'medical') {
        matchesQuickView = !athlete.certificat_medical_valide;
      } else if (quickView === 'fratries') {
        matchesQuickView = siblingMap.has(athlete.id);
      } else if (quickView === 'decrochage') {
        const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
        const presList = Array.isArray(athlete.presences) ? athlete.presences.filter(p => p && p.date_scan) : [];
        if (presList.length > 0) {
          const latestTs = presList.reduce((max, p) => {
            const ts = new Date(p.date_scan).getTime();
            return Number.isFinite(ts) && ts > max ? ts : max;
          }, -Infinity);
          matchesQuickView = Number.isFinite(latestTs) && latestTs < fourteenDaysAgo;
        } else {
          matchesQuickView = false;
        }
      } else if (quickView === 'jamais_scanne') {
        const presList = Array.isArray(athlete.presences) ? athlete.presences.filter(p => p && p.date_scan) : [];
        matchesQuickView = presList.length === 0;
      }

      return matchesSearch && matchesGroup && matchesAccess && matchesCotisation && matchesGender && matchesQuickView;
    });
  }, [athletes, search, groupFilter, accessFilter, cotisationFilter, genderFilter, quickView, siblingMap]);

  // Compteurs des vues rapides
  const quickViewCounts = useMemo(() => {
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    let medicalMissing = 0;
    let dropoutCount = 0;
    let neverScannedCount = 0;
    athletes.forEach(a => {
      if (!a.certificat_medical_valide) medicalMissing++;
      const presList = Array.isArray(a.presences) ? a.presences.filter(p => p && p.date_scan) : [];
      if (presList.length > 0) {
        const latestTs = presList.reduce((max, p) => {
          const ts = new Date(p.date_scan).getTime();
          return Number.isFinite(ts) && ts > max ? ts : max;
        }, -Infinity);
        if (Number.isFinite(latestTs) && latestTs < fourteenDaysAgo) dropoutCount++;
      } else {
        neverScannedCount++;
      }
    });
    return {
      fratries: siblingMap.size,
      medicalMissing,
      dropoutCount,
      neverScannedCount
    };
  }, [athletes, siblingMap]);

  // Pagination & Découpage
  const totalPages = itemsPerPage === -1 ? 1 : Math.max(1, Math.ceil(filteredAthletes.length / itemsPerPage));
  
  const paginatedAthletes = useMemo(() => {
    if (itemsPerPage === -1) return filteredAthletes;
    const start = (currentPage - 1) * itemsPerPage;
    return filteredAthletes.slice(start, start + itemsPerPage);
  }, [filteredAthletes, currentPage, itemsPerPage]);

  const startIndex = filteredAthletes.length === 0 ? 0 : itemsPerPage === -1 ? 1 : (currentPage - 1) * itemsPerPage + 1;
  const endIndex = itemsPerPage === -1 ? filteredAthletes.length : Math.min(filteredAthletes.length, currentPage * itemsPerPage);

  // Statistiques KPI Directeur Sportif (mémoïsées en 1 seul passage)
  const {
    totalActifs,
    payeCount,
    enAttenteCount,
    autorisesAccessCount,
    essaiAccessCount,
    medicalPercent,
  } = useMemo(() => {
    const total = athletes.length;
    let paid = 0;
    let authorized = 0;
    let trial = 0;
    let medical = 0;
    for (let i = 0; i < total; i += 1) {
      const a = athletes[i];
      if (getCotisationStatus(a.cotisations, a.cartes_acces).type === 'paid') paid += 1;
      const code = getSmartAccess(a).code;
      if (code === 'AUTORISE') authorized += 1;
      else if (code === 'TOLERANCE') trial += 1;
      if (a.certificat_medical_valide) medical += 1;
    }
    return {
      totalActifs: total,
      payeCount: paid,
      enAttenteCount: total - paid,
      autorisesAccessCount: authorized,
      essaiAccessCount: trial,
      medicalPercent: total > 0 ? Math.round((medical / total) * 100) : 0,
    };
  }, [athletes]);

  // Gestion de la sélection par case à cocher (sur la page courante)
  const toggleSelectAll = () => {
    if (selectedAthletes.length === paginatedAthletes.length && paginatedAthletes.length > 0) {
      setSelectedAthletes([]);
    } else {
      setSelectedAthletes(paginatedAthletes.map(a => a.id));
    }
  };

  const toggleSelectAthlete = (id) => {
    setSelectedAthletes(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Téléchargement fiche officielle PDF
  const handleDownloadPdfForm = async (athlete) => {
    try {
      toast.loading("Génération de la fiche PDF...", { id: 'dossier' });
      await generateOfficialRegistrationFormPdf({
        data: athlete,
        photoBase64: athlete.photo || athlete.photo_url,
        selectedGroupeNom: athlete.groupes?.nom || athlete.groupe
      });
      toast.success("Fiche d'inscription téléchargée !", { id: 'dossier' });
    } catch (e) {
      toast.error("Erreur PDF: " + e.message, { id: 'dossier' });
    }
  };

  return (
    <div className="p-3.5 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-4 sm:space-y-6 font-sans text-slate-900 dark:text-slate-100 transition-colors">
      
      {/* Input fichier caché pour import CSV */}
      <input 
        type="file" 
        accept=".csv" 
        ref={fileInputRef} 
        onChange={handleImport} 
        style={{ display: 'none' }} 
      />

      {/* =========================================================
          1. EN-TÊTE EXÉCUTIF
      ========================================================= */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-[11px] font-bold tracking-wider uppercase mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
            <span>Académie & Effectifs</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-0">
              Gestion des Membres
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400"></span>
              {totalActifs} Actifs
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0 font-normal">
            Annuaire sportif, suivi médical, cotisations et contrôle d'accès en bassin.
          </p>
        </div>

        {/* Barre d'outils unifiée */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Inscriptions (Admin / Secrétaire) */}
          {!isEntraineur && (
            <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-lg shadow-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  inscriptionsOuvertes ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                }`}
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {inscriptionsOuvertes ? "Inscriptions Ouvertes" : "Inscriptions Fermées"}
              </span>
              <button
                onClick={() => toggleInscriptions()}
                className={`text-xs font-semibold px-2 py-0.5 rounded transition cursor-pointer ${
                  inscriptionsOuvertes
                    ? "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100"
                    : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100"
                }`}
              >
                {inscriptionsOuvertes ? "Fermer" : "Ouvrir"}
              </button>
            </div>
          )}

          {!isEntraineur && <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 mx-1 hidden sm:block" />}

          {/* Actions secondaires */}
          {!isEntraineur && (
            <>
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                Importer CSV
              </button>
              
              <button 
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Exporter
              </button>
            </>
          )}

          <button 
            onClick={handleCopyPublicLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-slate-500" />
            Copier Lien
          </button>

          {/* Bouton Primaire Unique */}
          {!isEntraineur && (
            <Link 
              to="/athletes/new"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Nouvel Athlète
            </Link>
          )}
        </div>
      </div>

      {/* =========================================================
          2. CARTES KPI RAPIDES
      ========================================================= */}
      <AthletesKPIs 
        totalActifs={totalActifs}
        payeCount={payeCount}
        enAttenteCount={enAttenteCount}
        autorisesAccessCount={autorisesAccessCount}
        essaiAccessCount={essaiAccessCount}
        medicalPercent={medicalPercent}
        isEntraineur={isEntraineur}
      />

      {/* =========================================================
          3. NAVIGATION PAR ONGLETS & FILTRES
      ========================================================= */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        
        {/* Sous-navigation (Tabs) */}
        <div className="flex flex-wrap items-center justify-between px-4 pt-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 gap-4">
          <div className="flex items-center gap-5 overflow-x-auto scrollbar-none max-w-full whitespace-nowrap">
            <button
              onClick={() => {
                setActiveTab("tous");
                setSearchParams({});
              }}
              className={`pb-3 text-sm font-bold border-b-2 transition flex items-center gap-2 cursor-pointer ${
                activeTab === "tous"
                  ? "border-blue-600 text-blue-600 dark:text-blue-400"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              Tous les membres
              <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${
                activeTab === "tous" ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900" : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}>
                {totalActifs}
              </span>
            </button>

            {!isEntraineur && (
              <button
                onClick={() => {
                  setActiveTab("attente");
                  setSearchParams({ tab: 'inscriptions' });
                }}
                className={`pb-3 text-sm font-bold border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === "attente"
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                Inscriptions en attente
                <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${
                  pendingCount > 0 ? "bg-amber-500 text-slate-950" : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}>
                  {pendingCount}
                </span>
              </button>
            )}

            {!isEntraineur && (
              <button
                onClick={() => {
                  setActiveTab("archives");
                  setSearchParams({ tab: 'archives' });
                  fetchArchivedAthletes();
                }}
                className={`pb-3 text-sm font-bold border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === "archives"
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                Archives / Anciens
                <span className="px-2 py-0.5 text-xs rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                  {archivedAthletes.length}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 pb-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
            {!isEntraineur && (
              <>
                <Link to="/assurances" className="hover:text-blue-600 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Assurances
                </Link>
                <span>•</span>
              </>
            )}
            <a href="/inscription" target="_blank" rel="noreferrer" className="hover:text-blue-600 flex items-center gap-1">
              Formulaire Public <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* CONTENU SELON L'ONGLET ACTIF */}
        {activeTab === 'attente' ? (
          <div className="p-4">
            <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Chargement des pré-inscriptions…</div>}>
              <PendingInscriptions embedded={true} />
            </Suspense>
          </div>
        ) : activeTab === 'archives' ? (
          <div className="p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-4">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Membres Archivés</h3>
                <p className="text-xs text-slate-500">Ces athlètes n'ont plus accès au pointage. Vous pouvez les restaurer d'un simple clic.</p>
              </div>
              <Link to="/archives" className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1 shrink-0">
                Module complet Archives <ExternalLink className="w-3 h-3" />
              </Link>
            </div>

            {loadingArchived ? (
              <div className="p-8 text-center text-sm text-slate-500">Chargement des archives...</div>
            ) : archivedAthletes.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Aucun athlète dans les archives.</div>
            ) : (
              <>
                {/* Vue Cartes Mobile / Android */}
                <div className="md:hidden space-y-2.5">
                  {archivedAthletes.map(arch => (
                    <div key={`arch-mob-${arch.id}`} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {arch.nom} {arch.prenom}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {arch.groupes?.nom || arch.groupe || 'Sans groupe'} • Inscrit le{' '}
                            {arch.date_inscription ? new Date(arch.date_inscription).toLocaleDateString('fr-FR') : '-'}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
                          Archivé
                        </span>
                      </div>
                      <button
                        onClick={() => setAthleteToRestore(arch)}
                        className="w-full py-2 text-xs font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                      >
                        Réactiver le membre
                      </button>
                    </div>
                  ))}
                </div>

                {/* Vue Tableau Desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-500 uppercase">
                        <th className="py-2.5 px-4">Membre</th>
                        <th className="py-2.5 px-4">Groupe</th>
                        <th className="py-2.5 px-4">Date Inscription</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {archivedAthletes.map(arch => (
                        <tr key={arch.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4 font-bold">{arch.nom} {arch.prenom}</td>
                          <td className="py-3 px-4">{arch.groupes?.nom || arch.groupe || '-'}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {arch.date_inscription ? new Date(arch.date_inscription).toLocaleDateString('fr-FR') : '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => setAthleteToRestore(arch)}
                              className="px-2.5 py-1 text-xs font-bold rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                            >
                              Réactiver le membre
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Vues Rapides Métiers (Filtres 1-clic combinables) */}
            <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Vues rapides :
              </span>
              {[
                { id: 'all', label: 'Tous', count: totalActifs, activeCls: 'bg-slate-900 dark:bg-blue-600 text-white' },
                ...(!isEntraineur ? [{ id: 'impayes', label: 'Impayés / Expirés', count: enAttenteCount, activeCls: 'bg-rose-600 text-white' }] : []),
                { id: 'medical', label: 'Certificat manquant', count: quickViewCounts.medicalMissing, activeCls: 'bg-amber-600 text-white' },
                { id: 'fratries', label: '👨‍👩‍👧‍👦 Fratries (Remise)', count: quickViewCounts.fratries, activeCls: 'bg-emerald-600 text-white' },
                { id: 'decrochage', label: '🏃 Décrochage 14j+', count: quickViewCounts.dropoutCount, activeCls: 'bg-indigo-600 text-white' },
                { id: 'jamais_scanne', label: '🪪 Badge non activé / Jamais scanné', count: quickViewCounts.neverScannedCount, activeCls: 'bg-slate-700 text-white' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setQuickView(v.id)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                    quickView === v.id
                      ? `${v.activeCls} border-transparent shadow-xs`
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-500/40'
                  }`}
                >
                  <span>{v.label}</span>
                  <span className={`px-1.5 py-0.5 text-[10px] rounded-full ${
                    quickView === v.id ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}>
                    {v.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Barre de Recherche & Filtres */}
            <AthletesFilterBar 
              search={search}
              setSearch={setSearch}
              groupFilter={groupFilter}
              setGroupFilter={setGroupFilter}
              cotisationFilter={cotisationFilter}
              setCotisationFilter={setCotisationFilter}
              accessFilter={accessFilter}
              setAccessFilter={setAccessFilter}
              genderFilter={genderFilter}
              setGenderFilter={setGenderFilter}
              groupes={groupes}
              isEntraineur={isEntraineur}
            />

            {/* BANDEAU D'ACTIONS GROUPÉES */}
            {selectedAthletes.length > 0 && (
              <div className="p-3 px-4 bg-indigo-50 dark:bg-indigo-950/40 border-b border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-indigo-900 dark:text-indigo-200">
                    {selectedAthletes.length} membre(s) sélectionné(s)
                  </span>
                  <button 
                    onClick={() => setSelectedAthletes([])}
                    className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                  >
                    Désélectionner tout
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button 
                    onClick={() => setShowBulkGroupModal(true)}
                    className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-bold hover:bg-slate-100 transition cursor-pointer"
                  >
                    Changer groupe
                  </button>
                  {!isEntraineur && (
                    <button 
                      onClick={() => setShowBulkCotisModal(true)}
                      className="px-2.5 py-1.5 rounded bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition cursor-pointer"
                    >
                      Valider cotisation
                    </button>
                  )}
                  <button 
                    onClick={() => setShowBulkResetModal(true)}
                    className="px-2.5 py-1.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold hover:bg-blue-100 transition flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser assiduité (0/8)
                  </button>
                  <button 
                    onClick={() => handleExportBadgeSheet()}
                    className="px-2.5 py-1.5 rounded bg-blue-600 text-white font-bold hover:bg-blue-700 transition flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Planche Badges CR80
                  </button>
                  <button 
                    onClick={openBulkWhatsApp}
                    className="px-2.5 py-1.5 rounded bg-[#25D366] text-slate-950 font-extrabold hover:bg-[#20bd5a] transition flex items-center gap-1 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Parents
                  </button>
                  <button 
                    onClick={() => setShowBulkMessageModal(true)}
                    className="px-2.5 py-1.5 rounded bg-purple-600 text-white font-bold hover:bg-purple-700 transition flex items-center gap-1 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" /> Message Groupé
                  </button>
                </div>
              </div>
            )}

            {/* =========================================================
                4. VUE CARTES NATIVES MOBILE / ANDROID (< md)
            ========================================================= */}
            <div className="md:hidden p-3 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
              {loading ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Chargement des nageurs...
                </div>
              ) : filteredAthletes.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Aucun membre trouvé correspondant aux filtres.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-1 text-xs text-slate-500">
                    <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={paginatedAthletes.length > 0 && selectedAthletes.length === paginatedAthletes.length}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600"
                      />
                      <span>Tout sélectionner ({paginatedAthletes.length})</span>
                    </label>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      {filteredAthletes.length} résultat{filteredAthletes.length > 1 ? 's' : ''}
                    </span>
                  </div>
                  {paginatedAthletes.map((athlete) => (
                    <AthleteMobileCard
                      key={`mob-${athlete.id}`}
                      athlete={athlete}
                      isSelected={selectedAthletes.includes(athlete.id)}
                      onToggleSelect={toggleSelectAthlete}
                      siblingInfo={siblingMap.get(athlete.id)}
                      onToggleMedicalCert={toggleMedicalCert}
                      onOpenSmartAccess={(a) => setSmartAccessModalAthlete(a)}
                      onOpenChronos={(a) => setPerformanceAthlete(a)}
                      onOpenBadge={(a) => setSelectedAthleteForBadge(a)}
                      onOpenWhatsApp={openWhatsAppForAthlete}
                      onArchive={(a) => setAthleteToArchive(a)}
                      onDownloadPdfForm={handleDownloadPdfForm}
                      onResetPresences={(a) => setAthleteToResetPresences(a)}
                      isEntraineur={isEntraineur}
                    />
                  ))}
                </>
              )}
            </div>

            {/* =========================================================
                4B. TABLEAU DES ATHLÈTES (DESKTOP >= md)
            ========================================================= */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 pl-4 pr-2 w-10">
                      <input 
                        type="checkbox" 
                        checked={paginatedAthletes.length > 0 && selectedAthletes.length === paginatedAthletes.length}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer" 
                      />
                    </th>
                    <th className="py-3.5 px-4">Membre & Dossier</th>
                    <th className="py-3.5 px-4">Profil Sportif</th>
                    {!isEntraineur && <th className="py-3.5 px-4">Cotisation</th>}
                    <th className="py-3.5 px-4">Assiduité (Séances)</th>
                    <th className="py-3.5 px-4">Smart Access</th>
                    <th className="py-3.5 pl-4 pr-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={isEntraineur ? 6 : 7} className="py-8 text-center text-slate-400">
                        Chargement des nageurs...
                      </td>
                    </tr>
                  ) : filteredAthletes.length === 0 ? (
                    <tr>
                      <td colSpan={isEntraineur ? 6 : 7} className="py-8 text-center text-slate-400">
                        Aucun membre trouvé correspondant aux filtres.
                      </td>
                    </tr>
                  ) : (
                    paginatedAthletes.map((athlete) => (
                      <AthleteTableRow
                        key={athlete.id}
                        athlete={athlete}
                        isSelected={selectedAthletes.includes(athlete.id)}
                        onToggleSelect={toggleSelectAthlete}
                        siblingInfo={siblingMap.get(athlete.id)}
                        onToggleMedicalCert={toggleMedicalCert}
                        onOpenSmartAccess={(a) => setSmartAccessModalAthlete(a)}
                        onOpenChronos={(a) => setPerformanceAthlete(a)}
                        onOpenBadge={(a) => setSelectedAthleteForBadge(a)}
                        onOpenWhatsApp={openWhatsAppForAthlete}
                        activeMenuId={activeMenuAthleteId}
                        setActiveMenuId={setActiveMenuAthleteId}
                        onArchive={(a) => setAthleteToArchive(a)}
                        onDownloadPdfForm={handleDownloadPdfForm}
                        onResetPresences={(a) => setAthleteToResetPresences(a)}
                        isEntraineur={isEntraineur}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Barre de pagination professionnelle */}
            {filteredAthletes.length > 0 && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 dark:bg-slate-950/20 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2 flex-wrap">
                  <span>Affichage</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer"
                  >
                    <option value={15}>15 par page</option>
                    <option value={25}>25 par page</option>
                    <option value={50}>50 par page</option>
                    <option value={100}>100 par page</option>
                    <option value={-1}>Tous ({filteredAthletes.length})</option>
                  </select>
                  <span>
                    • <strong className="text-slate-700 dark:text-slate-200">{startIndex}</strong> à <strong className="text-slate-700 dark:text-slate-200">{endIndex}</strong> sur <strong className="text-slate-700 dark:text-slate-200">{filteredAthletes.length}</strong> membre{filteredAthletes.length > 1 ? 's' : ''}
                  </span>
                </div>

                {itemsPerPage !== -1 && totalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setCurrentPage(1)}
                      disabled={currentPage === 1}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:cursor-not-allowed text-slate-700 dark:text-slate-300"
                      title="Première page"
                    >
                      <ChevronsLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:cursor-not-allowed text-slate-700 dark:text-slate-300"
                      title="Page précédente"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>

                    <span className="px-3 py-1 font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 rounded-lg">
                      Page {currentPage} / {totalPages}
                    </span>

                    <button
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:cursor-not-allowed text-slate-700 dark:text-slate-300"
                      title="Page suivante"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={currentPage === totalPages}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:cursor-not-allowed text-slate-700 dark:text-slate-300"
                      title="Dernière page"
                    >
                      <ChevronsRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

      </div>

      {/* =========================================================
          5. MODALES INTERACTIVES
      ========================================================= */}

      {/* MODALE BADGE INDIVIDUEL */}
      {selectedAthleteForBadge && (
        <div className="fixed inset-0 bg-slate-950/85 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto relative shadow-2xl">
            <button 
              onClick={() => setSelectedAthleteForBadge(null)} 
              className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition cursor-pointer"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-base sm:text-lg font-bold text-white mb-4 pr-8 text-center">
              Badge d'Accès Officiel
            </h2>
            <BadgeGenerator athlete={selectedAthleteForBadge} />
            <div className="mt-5 grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-center gap-2.5">
              <button 
                onClick={async () => {
                  try {
                    const safeName = `${selectedAthleteForBadge.nom || 'Membre'}_${selectedAthleteForBadge.prenom || ''}`.replace(/\s+/g, '_');
                    await generateBadgeSheetPDF([selectedAthleteForBadge], `Badge_${safeName}.pdf`);
                    toast.success('Badge PDF téléchargé !');
                  } catch (err) {
                    toast.error('Erreur PDF : ' + err.message);
                  }
                }}
                className="col-span-2 sm:col-span-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <Download className="w-4 h-4" /> Télécharger PDF (CR80)
              </button>
              <button 
                onClick={() => window.print()}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Imprimer
              </button>
              <button 
                onClick={() => setSelectedAthleteForBadge(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 font-semibold text-xs hover:bg-slate-700 transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE CHRONOS & PERFORMANCES */}
      {performanceAthlete && (
        <AthletePerformancesModal
          athlete={performanceAthlete}
          onClose={() => setPerformanceAthlete(null)}
        />
      )}

      {/* CANAL WHATSAPP ADMINISTRATION -> PARENTS */}
      <WhatsAppCommModal
        isOpen={whatsappTargets.length > 0}
        onClose={() => setWhatsappTargets([])}
        recipients={whatsappTargets}
        defaultTemplateId={whatsappTemplate}
        onPhoneUpdated={(athleteId, newPhone) => {
          setWhatsappTargets((prev) =>
            prev.map((a) => (a.id === athleteId ? { ...a, telephone: newPhone } : a))
          );
          fetchAthletes(false, { force: true });
        }}
      />

      {/* MODALES D'ACTIONS EN MASSE */}
      <BulkGroupModal
        isOpen={showBulkGroupModal}
        onClose={() => setShowBulkGroupModal(false)}
        selectedAthletes={selectedAthletes}
        groupes={groupes}
        onComplete={() => {
          setSelectedAthletes([]);
          fetchAthletes(false, { force: true });
        }}
      />

      <BulkCotisationModal
        isOpen={showBulkCotisModal}
        onClose={() => setShowBulkCotisModal(false)}
        selectedAthletes={selectedAthletes}
        onComplete={() => {
          setSelectedAthletes([]);
          fetchAthletes(false, { force: true });
        }}
      />

      <BulkMessageModal
        isOpen={showBulkMessageModal}
        onClose={() => setShowBulkMessageModal(false)}
        selectedAthletes={selectedAthletes}
        athletes={athletes}
      />

      {/* MODALE CHANGEMENT SMART ACCESS */}
      <SmartAccessModal
        athlete={smartAccessModalAthlete}
        onClose={() => setSmartAccessModalAthlete(null)}
        onApply={updateSmartAccess}
      />

      {/* MODALE DE CONFIRMATION D'ARCHIVAGE */}
      <ConfirmModal
        isOpen={Boolean(athleteToArchive)}
        title="Archiver ce membre"
        message={`Êtes-vous sûr de vouloir archiver ${athleteToArchive?.nom} ${athleteToArchive?.prenom} ? Il n'apparaîtra plus dans les listes actives mais restera conservé dans l'onglet Archives.`}
        confirmText="Archiver le membre"
        cancelText="Annuler"
        confirmVariant="danger"
        icon={Trash2}
        onConfirm={async () => {
          if (athleteToArchive) {
            await archiveAthlete(athleteToArchive.id);
            setAthleteToArchive(null);
          }
        }}
        onCancel={() => setAthleteToArchive(null)}
      />

      {/* MODALE DE CONFIRMATION DE RESTAURATION */}
      <ConfirmModal
        isOpen={Boolean(athleteToRestore)}
        title="Réactiver ce membre"
        message={`Confirmer la réactivation de ${athleteToRestore?.nom} ${athleteToRestore?.prenom} dans l'annuaire actif ? Son accès au club sera rétabli.`}
        confirmText="Réactiver le membre"
        cancelText="Annuler"
        confirmVariant="primary"
        icon={RotateCcw}
        onConfirm={async () => {
          if (athleteToRestore) {
            await restoreAthlete(athleteToRestore.id);
            setAthleteToRestore(null);
            fetchAthletes(false, { force: true });
            fetchArchivedAthletes();
          }
        }}
        onCancel={() => setAthleteToRestore(null)}
      />

      {/* MODALE DE CONFIRMATION DE RÉINITIALISATION D'ASSIDUITÉ (INDIVIDUELLE) */}
      <ConfirmModal
        isOpen={Boolean(athleteToResetPresences)}
        title="Réinitialiser l'assiduité du membre"
        message={`Voulez-vous remettre à zéro le compteur de séances de ${athleteToResetPresences?.nom?.toUpperCase()} ${athleteToResetPresences?.prenom} ? Les présences enregistrées pour ce cycle seront effacées de la base de données et la carte d'accès sera réactivée (0/8 séances).`}
        confirmText="Réinitialiser à 0/8"
        cancelText="Annuler"
        confirmVariant="primary"
        icon={RotateCcw}
        onConfirm={async () => {
          if (athleteToResetPresences) {
            await resetAthletePresences(athleteToResetPresences.id);
            setAthleteToResetPresences(null);
          }
        }}
        onCancel={() => setAthleteToResetPresences(null)}
      />

      {/* MODALE DE CONFIRMATION DE RÉINITIALISATION D'ASSIDUITÉ EN MASSE */}
      <ConfirmModal
        isOpen={showBulkResetModal}
        title="Réinitialiser l'assiduité en masse"
        message={`Confirmer la réinitialisation du compteur de séances pour les ${selectedAthletes.length} membre(s) sélectionné(s) ? Leurs présences du cycle actuel seront effacées et remises à 0/8, et leurs cartes d'accès seront réactivées.`}
        confirmText={`Réinitialiser ${selectedAthletes.length} membre(s) (0/8)`}
        cancelText="Annuler"
        confirmVariant="primary"
        icon={RotateCcw}
        onConfirm={async () => {
          await bulkResetAthletesPresences(selectedAthletes);
          setShowBulkResetModal(false);
          setSelectedAthletes([]);
        }}
        onCancel={() => setShowBulkResetModal(false)}
      />

    </div>
  );
}

export { AthletesList as AthletesAdminPro };
