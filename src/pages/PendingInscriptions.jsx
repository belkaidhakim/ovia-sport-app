import React, { useState, useEffect, useMemo } from 'react';
import toast from 'react-hot-toast';
import { motion } from 'framer-motion';
import { 
  Users, 
  Search, 
  CheckCircle, 
  XCircle, 
  Eye, 
  FileText, 
  Clock, 
  HeartPulse, 
  ShieldCheck, 
  Camera, 
  Trash2, 
  Copy, 
  ExternalLink,
  Printer, 
  X, 
  AlertTriangle, 
  MessageCircle, 
  RefreshCw, 
  Download, 
  Plus,
  Upload
} from 'lucide-react';
import { Card, Button, Skeleton, Badge, Input, Select, Textarea, Tabs, EmptyState, Modal } from '../components/ui';
import { useInscriptions } from '../hooks/useInscriptions';
import { useClubPricing } from '../hooks/useClubPricing';
import { calculateAge, formatWhatsAppPhone } from '../utils/formatters';
import { generateOfficialRegistrationFormPdf } from '../utils/registrationFormPdfGenerator';
import { compressImageFile } from '../utils/imageCompressor';
import BadgeGenerator from '../components/BadgeGenerator';
import { generateBadgeSheetPDF } from '../utils/badgeSheetPdfGenerator';
import RegistrationStatusToggle from '../components/RegistrationStatusToggle';

export default function PendingInscriptions({ embedded = false }) {
  const { 
    inscriptions, 
    loading, 
    isTableMissing,
    fetchInscriptions, 
    ajouterInscription,
    validerInscription, 
    validerMultipleInscriptions,
    rejeterInscription, 
    deleteInscription,
    deleteMultipleInscriptions
  } = useInscriptions();
  const { fraisInscription, cotisationAdhesion, totalAdhesion } = useClubPricing();

  const [activeTab, setActiveTab] = useState('EN_ATTENTE'); // 'EN_ATTENTE', 'VALIDE', 'REJETE', 'ALL'
  const [searchQuery, setSearchQuery] = useState('');
  
  // Multi-sélection (Bulk Actions)
  const [selectedIds, setSelectedIds] = useState([]);

  // Modale d'examen détaillé
  const [selectedInscription, setSelectedInscription] = useState(null);
  
  // Option de paiement lors de la validation
  const [paymentForm, setPaymentForm] = useState({
    isPaid: true,
    montant: 3300,
    modePaiement: 'Espèces',
    periodeFin: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  });

  // Synchroniser le montant par défaut lors du chargement des tarifs
  useEffect(() => {
    if (totalAdhesion) {
      setPaymentForm(prev => ({ ...prev, montant: totalAdhesion }));
    }
  }, [totalAdhesion]);

  // Modale de rejet
  const [rejectionModal, setRejectionModal] = useState({
    isOpen: false,
    inscriptionIds: [],
    athleteName: '',
    motif: 'Certificat médical non conforme ou illisible'
  });

  // Modale de Badge QR après validation
  const [validatedAthleteBadge, setValidatedAthleteBadge] = useState(null);

  // Modale visionneuse de document
  const [documentViewer, setDocumentViewer] = useState({
    isOpen: false,
    title: '',
    src: null
  });

  useEffect(() => {
    fetchInscriptions();
  }, [fetchInscriptions]);

  // Statistiques compactes
  const stats = useMemo(() => {
    const pending = inscriptions.filter(i => i.statut === 'EN_ATTENTE').length;
    const validated = inscriptions.filter(i => i.statut === 'VALIDE').length;
    const rejected = inscriptions.filter(i => i.statut === 'REJETE').length;
    return { pending, validated, rejected, total: inscriptions.length };
  }, [inscriptions]);

  // Filtrage et recherche
  const filteredInscriptions = useMemo(() => {
    return inscriptions.filter(item => {
      if (activeTab !== 'ALL' && item.statut !== activeTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nom = (item.nom || '').toLowerCase();
        const prenom = (item.prenom || '').toLowerCase();
        const dossier = (item.numero_dossier || '').toLowerCase();
        const tel = (item.telephone || '').toLowerCase();
        const groupe = (item.groupes?.nom || item.groupe_nom || '').toLowerCase();
        return nom.includes(q) || prenom.includes(q) || dossier.includes(q) || tel.includes(q) || groupe.includes(q);
      }
      return true;
    });
  }, [inscriptions, activeTab, searchQuery]);

  // Gestion de la sélection multiple
  const handleToggleSelectAll = () => {
    if (selectedIds.length === filteredInscriptions.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredInscriptions.map(i => i.id));
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Validation en lot
  const handleBulkValidate = async () => {
    const itemsToValidate = inscriptions.filter(i => selectedIds.includes(i.id) && i.statut === 'EN_ATTENTE');
    if (itemsToValidate.length === 0) {
      toast.error('Aucun dossier en attente sélectionné.');
      return;
    }
    if (window.confirm(`Confirmez-vous la validation de ${itemsToValidate.length} dossier(s) ? Les profils athlètes et badges QR seront créés automatiquement.`)) {
      await validerMultipleInscriptions(itemsToValidate);
      setSelectedIds([]);
    }
  };

  // Rejet en lot
  const handleBulkReject = () => {
    const itemsToReject = inscriptions.filter(i => selectedIds.includes(i.id) && i.statut === 'EN_ATTENTE');
    if (itemsToReject.length === 0) {
      toast.error('Aucun dossier en attente sélectionné.');
      return;
    }
    setRejectionModal({
      isOpen: true,
      inscriptionIds: itemsToReject.map(i => i.id),
      athleteName: `${itemsToReject.length} dossiers sélectionnés`,
      motif: 'Dossier incomplet ou certificat médical manquant'
    });
  };

  // Validation individuelle avec prise en compte du paiement
  const handleSingleValidate = async (inscription) => {
    const newAthlete = await validerInscription(inscription, paymentForm);
    if (newAthlete) {
      if (selectedInscription && selectedInscription.id === inscription.id) {
        setSelectedInscription(null);
      }
      setValidatedAthleteBadge(newAthlete);
    }
  };

  // Confirmer le rejet (individuel ou en lot)
  const handleConfirmRejection = async () => {
    if (!rejectionModal.motif.trim()) {
      toast.error('Veuillez indiquer un motif de rejet.');
      return;
    }

    for (const id of rejectionModal.inscriptionIds) {
      await rejeterInscription(id, rejectionModal.motif);
    }

    setRejectionModal({ isOpen: false, inscriptionIds: [], athleteName: '', motif: '' });
    setSelectedIds([]);
    if (selectedInscription && rejectionModal.inscriptionIds.includes(selectedInscription.id)) {
      setSelectedInscription(null);
    }
  };

  // Modale d'ajout manuel d'une inscription
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newInscription, setNewInscription] = useState({
    nom: '',
    prenom: '',
    date_naissance: '',
    lieu_naissance: '',
    photo: null,
    photoPreview: null,
    certificat_medical: null,
    certificat_medical_name: '',
    extrait_naissance: null,
    extrait_naissance_name: '',
    sexe: 'Homme',
    nom_parent: '',
    telephone: '',
    contact_urgence: '',
    groupe_nom: 'École / Éveil Aquatique',
    observations_medicales: ''
  });

  const handleModalPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Veuillez sélectionner une image valide (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('La photo ne doit pas dépasser 8 Mo.');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 360, 460, 0.78);
      setNewInscription(prev => ({ ...prev, photo: compressed, photoPreview: compressed }));
    } catch {
      toast.error("Erreur chargement photo");
    }
  };

  const handleModalDocUpload = async (e, fieldKey, nameKey, label) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      toast.error(`Format non supporté pour ${label} (image ou PDF attendu).`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(`Le fichier ${label} ne doit pas dépasser 10 Mo.`);
      return;
    }
    try {
      const dataUrl = await compressImageFile(file, 1200, 1600, 0.75);
      if (dataUrl) {
        setNewInscription(prev => ({
          ...prev,
          [fieldKey]: dataUrl,
          [nameKey]: file.name
        }));
        toast.success(`${label} prêt`);
      }
    } catch {
      toast.error(`Erreur chargement ${label}`);
    }
  };

  const handleAddNewInscription = async (e) => {
    e.preventDefault();
    if (!newInscription.nom.trim() || !newInscription.prenom.trim() || !newInscription.date_naissance || !newInscription.telephone.trim()) {
      toast.error('Veuillez renseigner tous les champs obligatoires (*)');
      return;
    }

    const age = calculateAge(newInscription.date_naissance);
    const isMinor = age !== null && age < 18;
    if (isMinor && !newInscription.nom_parent.trim()) {
      toast.error('Pour un mineur (< 18 ans), le nom du parent / tuteur légal est obligatoire.');
      return;
    }

    setIsAdding(true);
    const cleanPhone = newInscription.telephone.replace(/\s+/g, '');
    const cleanEmergency = (newInscription.contact_urgence || '').replace(/\s+/g, '') || cleanPhone;
    const res = await ajouterInscription({
      nom: newInscription.nom.trim().toUpperCase(),
      prenom: newInscription.prenom.trim(),
      date_naissance: newInscription.date_naissance,
      lieu_naissance: newInscription.lieu_naissance.trim() || null,
      photo: newInscription.photo || null,
      certificat_medical: newInscription.certificat_medical || null,
      extrait_naissance: newInscription.extrait_naissance || null,
      sexe: newInscription.sexe,
      telephone: cleanPhone,
      telephone_parent: isMinor ? cleanPhone : (cleanEmergency || cleanPhone),
      contact_urgence: cleanEmergency,
      nom_parent: newInscription.nom_parent.trim(),
      groupe_nom: newInscription.groupe_nom,
      observations_medicales: newInscription.observations_medicales.trim() || (newInscription.nom_parent ? `Tuteur légal: ${newInscription.nom_parent.trim()}` : null)
    });

    setIsAdding(false);
    if (res.success) {
      setIsAddModalOpen(false);
      setNewInscription({
        nom: '',
        prenom: '',
        date_naissance: '',
        lieu_naissance: '',
        photo: null,
        photoPreview: null,
        certificat_medical: null,
        certificat_medical_name: '',
        extrait_naissance: null,
        extrait_naissance_name: '',
        sexe: 'Homme',
        nom_parent: '',
        telephone: '',
        contact_urgence: '',
        groupe_nom: 'École / Éveil Aquatique',
        observations_medicales: ''
      });
    }
  };

  // Suppression groupée de dossiers
  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) {
      toast.error('Aucun dossier sélectionné.');
      return;
    }
    if (window.confirm(`Confirmez-vous la suppression définitive de ${selectedIds.length} dossier(s) d'inscription ? Cette action est irréversible.`)) {
      await deleteMultipleInscriptions(selectedIds);
      setSelectedIds([]);
    }
  };

  const copyPublicLink = () => {
    const publicUrl = `${window.location.origin}/inscription`;
    navigator.clipboard.writeText(publicUrl);
    toast.success('Lien public copié dans le presse-papiers !');
  };

  const copySqlScript = () => {
    const sql = `-- Script d'activation de la table des inscriptions
CREATE TABLE IF NOT EXISTS public.inscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  numero_dossier TEXT UNIQUE NOT NULL,
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL,
  date_naissance DATE NOT NULL,
  sexe TEXT CHECK (sexe IN ('Homme', 'Femme')),
  adresse TEXT,
  telephone TEXT NOT NULL,
  telephone_parent TEXT,
  nom_parent TEXT,
  groupe_id UUID REFERENCES public.groupes(id) ON DELETE SET NULL,
  groupe_nom TEXT,
  categorie TEXT,
  observations_medicales TEXT,
  photo TEXT,
  certificat_medical TEXT,
  autorisation_parentale TEXT,
  extrait_naissance TEXT,
  consentement_loi_18_07 BOOLEAN DEFAULT true NOT NULL,
  reglement_accepte BOOLEAN DEFAULT true NOT NULL,
  statut TEXT CHECK (statut IN ('EN_ATTENTE', 'VALIDE', 'REJETE')) DEFAULT 'EN_ATTENTE',
  motif_rejet TEXT,
  date_demande TIMESTAMPTZ DEFAULT NOW(),
  date_traitement TIMESTAMPTZ,
  traite_par UUID REFERENCES auth.users(id)
);

-- Colonnes de compatibilité étendue
ALTER TABLE public.inscriptions ADD COLUMN IF NOT EXISTS nom_parent TEXT;
ALTER TABLE public.inscriptions ADD COLUMN IF NOT EXISTS categorie TEXT;

ALTER TABLE public.inscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can submit inscription" ON public.inscriptions;
CREATE POLICY "Public can submit inscription" ON public.inscriptions FOR INSERT WITH CHECK (statut = 'EN_ATTENTE');

DROP POLICY IF EXISTS "Admins and Staff can view all inscriptions" ON public.inscriptions;
CREATE POLICY "Admins and Staff can view all inscriptions" ON public.inscriptions FOR SELECT TO authenticated USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Admins and Staff can update inscriptions" ON public.inscriptions;
CREATE POLICY "Admins and Staff can update inscriptions" ON public.inscriptions FOR UPDATE TO authenticated USING (public.is_active_staff(ARRAY['admin', 'secretaire'])) WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Admins can delete inscriptions" ON public.inscriptions;
CREATE POLICY "Admins can delete inscriptions" ON public.inscriptions FOR DELETE TO authenticated USING (public.is_active_staff(ARRAY['admin', 'secretaire']));`;
    navigator.clipboard.writeText(sql);
    toast.success('Script SQL copié ! Collez-le dans l\'éditeur SQL de votre Supabase.');
  };

  return (
    <div>
      {/* HEADER DE LA PAGE */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-5 gap-3">
        {!embedded ? (
          <div>
            <h1 className="font-display m-0 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">Inscriptions en Attente</h1>
            <p className="m-0 mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">Examinez les dossiers d'adhésion en ligne, vérifiez les pièces justificatives et intégrez les nouveaux membres.</p>
          </div>
        ) : (
          <div>
            <h2 className="font-display m-0 text-lg font-bold tracking-tight text-slate-900 dark:text-white">Validation des Inscriptions</h2>
            <p className="m-0 text-xs text-slate-500 dark:text-slate-400">Examinez les dossiers soumis et intégrez directement les nouveaux membres.</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <RegistrationStatusToggle />

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              fetchInscriptions();
              toast.success("Demandes actualisées !");
            }}
            title="Rafraîchir les demandes depuis la base de données"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Actualiser
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddModalOpen(true)}
            title="Saisir manuellement une nouvelle demande d'inscription"
          >
            <Plus size={15} /> Nouvelle Demande
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              try {
                toast.loading("Génération du formulaire officiel vierge...", { id: 'blank-pdf-admin' });
                await generateOfficialRegistrationFormPdf({ isBlank: true, fraisInscription, cotisationAdhesion });
                toast.success("Formulaire vierge téléchargé !", { id: 'blank-pdf-admin' });
              } catch (e) {
                toast.error("Erreur: " + e.message, { id: 'blank-pdf-admin' });
              }
            }}
            title="Télécharger le formulaire d'inscription officiel vierge (PDF)"
          >
            <Download size={14} /> Formulaire Vierge
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={copyPublicLink}
            title="Copier le lien du formulaire public à partager aux athlètes"
          >
            <Copy size={14} /> Copier lien
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.open('/inscription', '_blank', 'noopener,noreferrer')}
            title="Ouvrir la page publique d'inscription dans un nouvel onglet"
          >
            <ExternalLink size={14} /> Formulaire Public
          </Button>
        </div>
      </div>

      {/* BANDEAU SI LA TABLE SUPABASE N'EST PAS ENCORE EXÉCUTÉE */}
      {isTableMissing && (
        <div className="p-3.5 mb-4 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-3 text-sm bg-amber-50 dark:bg-amber-500/12 border border-amber-200 dark:border-amber-500/35 text-amber-900 dark:text-amber-100">
          <div className="flex items-center gap-3">
            <AlertTriangle size={20} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <strong className="text-amber-700 dark:text-amber-400">Activation de la base Supabase :</strong> Exécutez le script SQL dans votre console Supabase pour la synchronisation multi-appareils.
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={copySqlScript}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-500 font-bold whitespace-nowrap"
          >
            <Copy size={14} /> Copier le Script SQL
          </Button>
        </div>
      )}

      {/* 1. CARTES STATISTIQUES */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 border-l-4 border-l-amber-500 p-3.5 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">En attente</span>
            <div className="font-display text-2xl font-extrabold text-amber-600 dark:text-amber-400 leading-tight tabular-nums">{stats.pending}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock size={18} />
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 border-l-4 border-l-emerald-500 p-3.5 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Validées</span>
            <div className="font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight tabular-nums">{stats.validated}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle size={18} />
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 border-l-4 border-l-rose-500 p-3.5 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Rejetées</span>
            <div className="font-display text-2xl font-extrabold text-rose-600 dark:text-rose-400 leading-tight tabular-nums">{stats.rejected}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <XCircle size={18} />
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 border-l-4 border-l-primary-500 p-3.5 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Dossiers</span>
            <div className="font-display text-2xl font-extrabold text-primary-600 dark:text-primary-400 leading-tight tabular-nums">{stats.total}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
            <Users size={18} />
          </div>
        </div>
      </div>

      {/* BANDEAU FLOTTANT D'ACTIONS EN MASSE (BULK ACTIONS) */}
      {selectedIds.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3 mb-4 rounded-2xl flex flex-wrap justify-between items-center gap-3 bg-primary-50 dark:bg-primary-500/15 border border-primary-200 dark:border-primary-500/35 shadow-soft"
        >
          <span className="font-bold text-primary-800 dark:text-primary-200 text-sm tabular-nums">
            {selectedIds.length} dossier(s) sélectionné(s)
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="success" size="sm" onClick={handleBulkValidate}>
              <CheckCircle size={14} /> Valider sélection
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleBulkReject}
              className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/35"
            >
              <XCircle size={14} /> Rejeter
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleBulkDelete}
              title="Supprimer définitivement la sélection"
            >
              <Trash2 size={14} /> Supprimer ({selectedIds.length})
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSelectedIds([])}>
              Désélectionner
            </Button>
          </div>
        </motion.div>
      )}

      {/* ONGLETS & RECHERCHE */}
      <Card noPadding className="mb-6 overflow-hidden">
        <div className="p-3.5 px-4 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <Tabs
            activeId={activeTab}
            onChange={(id) => { setActiveTab(id); setSelectedIds([]); }}
            items={[
              { id: 'EN_ATTENTE', label: 'En attente', count: stats.pending },
              { id: 'VALIDE', label: 'Validées', count: stats.validated },
              { id: 'REJETE', label: 'Rejetées', count: stats.rejected },
              { id: 'ALL', label: 'Toutes', count: stats.total },
            ]}
          />

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-[260px]">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <Input
                type="text"
                placeholder="Rechercher par nom, dossier..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 min-h-[38px] text-xs"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchInscriptions()}
              title="Actualiser les inscriptions"
              className="px-2.5 shrink-0"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </Button>
          </div>
        </div>

        {/* LISTE DES DOSSIERS */}
        {loading ? (
          <div className="p-6 flex flex-col gap-3">
            <Skeleton height="48px" />
            <Skeleton height="48px" />
            <Skeleton height="48px" />
          </div>
        ) : filteredInscriptions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="Aucun dossier d'inscription dans cette vue"
              description="Les pré-inscriptions soumises via le portail public apparaîtront automatiquement ici en temps réel."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => fetchInscriptions()}>
                    <RefreshCw size={14} /> Actualiser la liste
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => window.open('/inscription', '_blank', 'noopener,noreferrer')}
                  >
                    <ExternalLink size={14} /> Portail d'inscription
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <>
          {/* VUE CARTES NATIVES MOBILE / ANDROID (< md) */}
          <div className="md:hidden p-3 space-y-3">
            <div className="flex items-center justify-between px-1 text-xs text-slate-500 dark:text-slate-400">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedIds.length === filteredInscriptions.length && filteredInscriptions.length > 0}
                  onChange={handleToggleSelectAll}
                  className="w-4 h-4 accent-primary-600 cursor-pointer rounded"
                />
                <span>Tout sélectionner ({filteredInscriptions.length})</span>
              </label>
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">{filteredInscriptions.length} dossier(s)</span>
            </div>

            {filteredInscriptions.map((item) => {
              const age = calculateAge(item.date_naissance);
              const isMinor = age !== null && age < 18;
              const waNumber = formatWhatsAppPhone(item.telephone_parent || item.telephone);
              const isSelected = selectedIds.includes(item.id);

              return (
                <div
                  key={`ins-mob-${item.id}`}
                  className={`p-3.5 rounded-2xl border space-y-3 transition-colors ${
                    isSelected
                      ? 'bg-primary-50/50 dark:bg-primary-500/10 border-primary-300 dark:border-primary-500/40'
                      : 'bg-white dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  {/* Header: Checkbox + Avatar + Nom + Statut */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(item.id)}
                        className="w-4 h-4 accent-primary-600 cursor-pointer shrink-0 rounded"
                      />
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                        {item.photo ? (
                          <img src={item.photo} alt={item.nom} className="w-full h-full object-cover" />
                        ) : (
                          <Camera size={16} className="text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {item.nom?.toUpperCase()} {item.prenom}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="font-bold text-primary-600 dark:text-primary-400">{item.numero_dossier}</span> • {new Date(item.date_demande).toLocaleDateString('fr-FR')}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {item.statut === 'EN_ATTENTE' && <Badge status="WARNING">En attente</Badge>}
                      {item.statut === 'VALIDE' && <Badge status="SUCCESS">Validée</Badge>}
                      {item.statut === 'REJETE' && <Badge status="DANGER">Rejetée</Badge>}
                    </div>
                  </div>

                  {/* Infos Section, Âge & Contact */}
                  <div className="grid grid-cols-2 gap-2 text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Section &amp; Âge</div>
                      <div className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {item.groupes?.nom || item.groupe_nom || 'Non spécifié'}
                      </div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                        {age !== null ? `${age} ans` : '-'} ({item.sexe || '-'})
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Contact</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <a href={`tel:${item.telephone}`} className="font-semibold text-slate-900 dark:text-white truncate no-underline tabular-nums">
                          {item.telephone || '-'}
                        </a>
                        {waNumber && (
                          <a
                            href={`https://wa.me/${waNumber}?text=Bonjour%20${encodeURIComponent(item.prenom || '')},%20concernant%20votre%20pré-inscription%20à%20Ovia%20Sport...`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center p-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0"
                            title="WhatsApp"
                          >
                            <MessageCircle size={13} />
                          </a>
                        )}
                      </div>
                      <div className={`text-[10px] font-bold mt-0.5 ${item.statut === 'VALIDE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {item.statut === 'VALIDE' ? 'Frais : Payé' : 'Frais : À encaisser'}
                      </div>
                    </div>
                  </div>

                  {/* Pièces jointes */}
                  <div className="flex flex-wrap gap-1.5">
                    <Badge status={item.photo ? 'SUCCESS' : 'DANGER'}>Photo {item.photo ? '✔' : '✕'}</Badge>
                    <Badge status={item.certificat_medical ? 'SUCCESS' : 'DANGER'}>Médical {item.certificat_medical ? '✔' : '✕'}</Badge>
                    <Badge status={item.extrait_naissance ? 'INFO' : 'DANGER'}>Extrait {item.extrait_naissance ? '✔' : '✕'}</Badge>
                    {isMinor && (
                      <Badge status={item.autorisation_parentale ? 'SUCCESS' : 'DANGER'}>Parent {item.autorisation_parentale ? '✔' : '✕'}</Badge>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setSelectedInscription(item)}
                    >
                      <Eye size={14} /> Examiner
                    </Button>
                    {item.statut === 'EN_ATTENTE' && (
                      <>
                        <Button
                          variant="success"
                          size="sm"
                          className="flex-1"
                          onClick={() => handleSingleValidate(item)}
                        >
                          <CheckCircle size={14} /> Valider
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30 px-2.5"
                          onClick={() => setRejectionModal({ isOpen: true, inscriptionIds: [item.id], athleteName: `${item.nom?.toUpperCase()} ${item.prenom}`, motif: 'Certificat médical non conforme ou illisible' })}
                          title="Rejeter"
                        >
                          <XCircle size={14} />
                        </Button>
                      </>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-slate-500 dark:text-slate-400 px-2.5"
                      onClick={() => {
                        if (window.confirm("Supprimer définitivement ce dossier d'inscription ?")) {
                          deleteInscription(item.id);
                        }
                      }}
                      title="Supprimer"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* VUE TABLEAU DESKTOP (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[940px]">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="p-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredInscriptions.length && filteredInscriptions.length > 0}
                      onChange={handleToggleSelectAll}
                      className="w-4 h-4 accent-primary-600 cursor-pointer rounded"
                    />
                  </th>
                  <th className="p-3">Dossier</th>
                  <th className="p-3">Candidat &amp; Âge</th>
                  <th className="p-3">Section</th>
                  <th className="p-3">Contact Rapide</th>
                  <th className="p-3">Pièces Jointes</th>
                  <th className="p-3">Frais</th>
                  <th className="p-3">Statut</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredInscriptions.map((item) => {
                  const age = calculateAge(item.date_naissance);
                  const isMinor = age !== null && age < 18;
                  const waNumber = formatWhatsAppPhone(item.telephone_parent || item.telephone);
                  const isSelected = selectedIds.includes(item.id);

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-primary-50/50 dark:bg-primary-500/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="p-3 px-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(item.id)}
                          className="w-4 h-4 accent-primary-600 cursor-pointer rounded"
                        />
                      </td>

                      <td className="p-3 tabular-nums">
                        <span className="text-xs font-bold text-primary-600 dark:text-primary-400">
                          {item.numero_dossier}
                        </span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(item.date_demande).toLocaleDateString('fr-FR')}
                        </div>
                      </td>

                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                            {item.photo ? (
                              <img src={item.photo} alt={item.nom} className="w-full h-full object-cover" />
                            ) : (
                              <Camera size={15} className="text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white text-sm">
                              {item.nom?.toUpperCase()} {item.prenom}
                            </div>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {item.date_naissance ? (
                                <>
                                  {new Date(item.date_naissance).toLocaleDateString('fr-FR')} · <strong className="text-emerald-600 dark:text-emerald-400">{age} ans</strong> ({item.sexe})
                                </>
                              ) : item.sexe}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="p-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {item.groupes?.nom || item.groupe_nom || <span className="text-slate-400 font-normal">Non spécifié</span>}
                      </td>

                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`tel:${item.telephone}`}
                            className="text-xs font-semibold text-slate-900 dark:text-white no-underline hover:underline tabular-nums"
                            title="Appeler l'adhérent"
                          >
                            {item.telephone}
                          </a>
                          {waNumber && (
                            <a
                              href={`https://wa.me/${waNumber}?text=Bonjour%20${encodeURIComponent(item.prenom || '')},%20concernant%20votre%20pré-inscription%20à%20Ovia%20Sport...`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center p-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition"
                              title="Contacter immédiatement sur WhatsApp"
                            >
                              <MessageCircle size={14} />
                            </a>
                          )}
                        </div>
                        {item.telephone_parent && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Parent : <a href={`tel:${item.telephone_parent}`} className="text-inherit no-underline hover:underline">{item.telephone_parent}</a>
                          </div>
                        )}
                      </td>

                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge status={item.photo ? 'SUCCESS' : 'DANGER'} title={item.photo ? "Photo d'identité fournie" : "Photo d'identité manquante"}>
                            Photo {item.photo ? '✔' : '✕'}
                          </Badge>
                          <Badge status={item.certificat_medical ? 'SUCCESS' : 'DANGER'} title={item.certificat_medical ? "Certificat médical fourni" : "Certificat médical manquant"}>
                            Médical {item.certificat_medical ? '✔' : '✕'}
                          </Badge>
                          <Badge status={item.extrait_naissance ? 'INFO' : 'DANGER'} title={item.extrait_naissance ? "Extrait de naissance fourni" : "Extrait de naissance manquant"}>
                            Extrait {item.extrait_naissance ? '✔' : '✕'}
                          </Badge>
                          {isMinor ? (
                            <Badge status={item.autorisation_parentale ? 'SUCCESS' : 'DANGER'} title={item.autorisation_parentale ? "Autorisation parentale fournie" : "Autorisation parentale manquante"}>
                              Parent {item.autorisation_parentale ? '✔' : '✕'}
                            </Badge>
                          ) : (
                            <Badge status="NEUTRAL">Majeur</Badge>
                          )}
                        </div>
                      </td>

                      <td className="p-3">
                        {item.statut === 'VALIDE' ? (
                          <Badge status="SUCCESS">Payé</Badge>
                        ) : (
                          <Badge status="WARNING">À encaisser</Badge>
                        )}
                      </td>

                      <td className="p-3">
                        {item.statut === 'EN_ATTENTE' && <Badge status="WARNING" dot>En attente</Badge>}
                        {item.statut === 'VALIDE' && <Badge status="SUCCESS" dot>Validée</Badge>}
                        {item.statut === 'REJETE' && <Badge status="DANGER" dot>Rejetée</Badge>}
                      </td>

                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setSelectedInscription(item)}
                            title="Examiner le dossier complet et les pièces justificatives"
                          >
                            <Eye size={13} /> Examiner
                          </Button>

                          {item.statut === 'EN_ATTENTE' && (
                            <>
                              <Button
                                variant="success"
                                size="sm"
                                onClick={() => handleSingleValidate(item)}
                                title="Valider et intégrer directement avec Badge QR"
                              >
                                <CheckCircle size={13} /> Valider
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30 px-2"
                                onClick={() => setRejectionModal({ isOpen: true, inscriptionIds: [item.id], athleteName: `${item.nom?.toUpperCase()} ${item.prenom}`, motif: 'Certificat médical non conforme ou illisible' })}
                                title="Rejeter le dossier"
                              >
                                <XCircle size={14} />
                              </Button>
                            </>
                          )}

                          <Button
                            variant="secondary"
                            size="sm"
                            className="text-slate-500 dark:text-slate-400 px-2"
                            onClick={() => {
                              if (window.confirm("Supprimer définitivement ce dossier d'inscription ?")) {
                                deleteInscription(item.id);
                              }
                            }}
                            title="Supprimer"
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>

      {/* MODALE D'EXAMEN DÉTAILLÉ DU DOSSIER */}
      <Modal
        isOpen={Boolean(selectedInscription)}
        onClose={() => setSelectedInscription(null)}
        title={selectedInscription ? `Dossier d'Inscription : ${selectedInscription.numero_dossier}` : ''}
        subtitle={
          selectedInscription
            ? `Déposé le ${new Date(selectedInscription.date_demande).toLocaleDateString('fr-FR')} à ${new Date(selectedInscription.date_demande).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
            : ''
        }
        maxWidth="max-w-4xl"
        footer={
          selectedInscription && (
            <div className="w-full flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setSelectedInscription(null)}>
                  Fermer
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    try {
                      toast.loading("Génération de la fiche d'inscription officielle...", { id: 'print-dossier' });
                      await generateOfficialRegistrationFormPdf({
                        data: selectedInscription,
                        numeroDossier: selectedInscription.numero_dossier,
                        photoBase64: selectedInscription.photo,
                        fraisInscription,
                        cotisationAdhesion,
                        selectedGroupeNom: selectedInscription.groupes?.nom || selectedInscription.groupe_nom
                      });
                      toast.success("Fiche PDF générée et téléchargée !", { id: 'print-dossier' });
                    } catch (e) {
                      toast.error("Erreur: " + e.message, { id: 'print-dossier' });
                    }
                  }}
                >
                  <Printer size={14} /> Fiche Officielle (PDF)
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30"
                  onClick={async () => {
                    if (window.confirm(`Êtes-vous sûr de vouloir supprimer définitivement le dossier de ${selectedInscription.nom?.toUpperCase()} ${selectedInscription.prenom} ?`)) {
                      await deleteInscription(selectedInscription.id);
                      setSelectedInscription(null);
                    }
                  }}
                >
                  <Trash2 size={14} /> Supprimer
                </Button>
              </div>

              {selectedInscription.statut === 'EN_ATTENTE' && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30"
                    onClick={() => setRejectionModal({ isOpen: true, inscriptionIds: [selectedInscription.id], athleteName: `${selectedInscription.nom?.toUpperCase()} ${selectedInscription.prenom}`, motif: 'Certificat médical non conforme ou illisible' })}
                  >
                    <XCircle size={15} /> Rejeter
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => handleSingleValidate(selectedInscription)}
                  >
                    <CheckCircle size={15} /> Valider &amp; Générer Badge
                  </Button>
                </div>
              )}
            </div>
          )
        }
      >
        {selectedInscription && (
          <div className="space-y-6">
            {/* Profil & Coordonnées */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="text-center">
                <div className="w-[130px] h-[160px] rounded-2xl overflow-hidden mx-auto mb-2 border-2 border-primary-300 dark:border-primary-500/40 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  {selectedInscription.photo ? (
                    <img src={selectedInscription.photo} alt="Photo profil" className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-rose-600 dark:text-rose-400 text-xs p-2 font-semibold">Photo non fournie</div>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Photo d'identité (Badge QR)</span>
              </div>

              <div className="md:col-span-2 flex flex-col justify-between gap-3">
                <div>
                  <h2 className="font-display m-0 mb-1 text-xl font-extrabold text-slate-900 dark:text-white">
                    {selectedInscription.nom?.toUpperCase()} {selectedInscription.prenom}
                  </h2>
                  <span className="text-sm text-aqua-600 dark:text-aqua-400 font-semibold">
                    Section : {selectedInscription.groupes?.nom || selectedInscription.groupe_nom || 'Non spécifié'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-3.5 rounded-xl">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-xs">Date &amp; Lieu de Naissance</span>
                    <strong className="text-slate-900 dark:text-white tabular-nums">
                      {selectedInscription.date_naissance ? new Date(selectedInscription.date_naissance).toLocaleDateString('fr-FR') : '-'}
                      {selectedInscription.lieu_naissance ? ` à ${selectedInscription.lieu_naissance}` : ''}
                      {calculateAge(selectedInscription.date_naissance) !== null && (
                        <span className="text-emerald-600 dark:text-emerald-400 ml-1">({calculateAge(selectedInscription.date_naissance)} ans)</span>
                      )}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-xs">Téléphone Adhérent</span>
                    <a href={`tel:${selectedInscription.telephone}`} className="text-primary-600 dark:text-primary-400 font-bold no-underline tabular-nums">
                      {selectedInscription.telephone}
                    </a>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-xs">
                      {calculateAge(selectedInscription.date_naissance) !== null && calculateAge(selectedInscription.date_naissance) < 18
                        ? 'Parent / Tuteur Légal'
                        : 'Nom du Parent / Tuteur'}
                    </span>
                    <strong className="text-slate-900 dark:text-white">
                      {selectedInscription.nom_parent
                        ? `${selectedInscription.nom_parent} ${selectedInscription.telephone_parent ? `(${selectedInscription.telephone_parent})` : ''}`
                        : (calculateAge(selectedInscription.date_naissance) !== null && calculateAge(selectedInscription.date_naissance) >= 18
                            ? 'Non requis (Adhérent majeur)'
                            : (selectedInscription.telephone_parent || 'Non renseigné'))}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-xs">Contact d'Urgence</span>
                    <strong className="text-rose-600 dark:text-rose-400 tabular-nums">
                      {selectedInscription.contact_urgence || selectedInscription.telephone_parent || selectedInscription.telephone || 'Non renseigné'}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 dark:text-slate-400 block text-xs">Adresse</span>
                    <span className="text-slate-800 dark:text-slate-200">{selectedInscription.adresse || 'Non renseignée'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pièces Justificatives */}
            <div>
              <h4 className="font-display m-0 mb-2.5 text-sm font-bold text-slate-900 dark:text-white">
                Pièces Justificatives Jointes
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className={`p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border ${selectedInscription.certificat_medical ? 'border-emerald-200 dark:border-emerald-500/30' : 'border-rose-200 dark:border-rose-500/30'}`}>
                  <div className="flex justify-between items-center mb-1.5 gap-2">
                    <span className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                      <HeartPulse size={15} className={selectedInscription.certificat_medical ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'} /> Certificat Médical
                    </span>
                    {selectedInscription.certificat_medical ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-[30px] px-2.5 py-1 text-[11px]"
                        onClick={() => setDocumentViewer({ isOpen: true, title: 'Certificat Médical', src: selectedInscription.certificat_medical })}
                      >
                        <Eye size={12} /> Voir
                      </Button>
                    ) : (
                      <Badge status="DANGER">Manquant</Badge>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {selectedInscription.certificat_medical ? 'Document téléversé par le candidat' : 'Obligatoire avant délivrance du badge officiel'}
                  </span>
                </div>

                <div className={`p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border ${selectedInscription.extrait_naissance ? 'border-aqua-200 dark:border-aqua-500/30' : 'border-slate-200 dark:border-slate-800'}`}>
                  <div className="flex justify-between items-center mb-1.5 gap-2">
                    <span className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                      <FileText size={15} className={selectedInscription.extrait_naissance ? 'text-aqua-600 dark:text-aqua-400' : 'text-slate-400'} /> Extrait de Naissance
                    </span>
                    {selectedInscription.extrait_naissance ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-[30px] px-2.5 py-1 text-[11px]"
                        onClick={() => setDocumentViewer({ isOpen: true, title: 'Extrait de Naissance', src: selectedInscription.extrait_naissance })}
                      >
                        <Eye size={12} /> Voir
                      </Button>
                    ) : (
                      <Badge status="NEUTRAL">Non fourni</Badge>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {selectedInscription.extrait_naissance ? "Justificatif d'état civil téléversé" : 'À vérifier lors du dépôt physique'}
                  </span>
                </div>

                <div className={`p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border ${selectedInscription.autorisation_parentale ? 'border-emerald-200 dark:border-emerald-500/30' : 'border-slate-200 dark:border-slate-800'}`}>
                  <div className="flex justify-between items-center mb-1.5 gap-2">
                    <span className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ShieldCheck size={15} className={selectedInscription.autorisation_parentale ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'} /> Autorisation Parentale
                    </span>
                    {selectedInscription.autorisation_parentale ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-[30px] px-2.5 py-1 text-[11px]"
                        onClick={() => setDocumentViewer({ isOpen: true, title: 'Autorisation Parentale', src: selectedInscription.autorisation_parentale })}
                      >
                        <Eye size={12} /> Voir
                      </Button>
                    ) : (
                      <Badge status="NEUTRAL">Non fournie</Badge>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {selectedInscription.autorisation_parentale ? "Document d'autorisation disponible" : 'Requise pour les athlètes de moins de 18 ans'}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. OPTION DE PAIEMENT LORS DE LA VALIDATION */}
            {selectedInscription.statut === 'EN_ATTENTE' && (
              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <label className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentForm.isPaid}
                      onChange={(e) => setPaymentForm(prev => ({ ...prev, isPaid: e.target.checked }))}
                      className="w-4 h-4 accent-emerald-600 cursor-pointer rounded"
                    />
                    <span className="tabular-nums">Encaisser Frais ({fraisInscription} DA) &amp; Adhésion ({cotisationAdhesion} DA) = {totalAdhesion} DA</span>
                  </label>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">Active immédiatement la carte d'accès</span>
                </div>

                {paymentForm.isPaid && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Montant payé (DA)</label>
                      <Input
                        type="number"
                        value={paymentForm.montant}
                        onChange={(e) => setPaymentForm(prev => ({ ...prev, montant: e.target.value }))}
                        className="tabular-nums min-h-[38px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Mode de règlement</label>
                      <Select
                        value={paymentForm.modePaiement}
                        onChange={(e) => setPaymentForm(prev => ({ ...prev, modePaiement: e.target.value }))}
                        className="min-h-[38px]"
                      >
                        <option value="Espèces">Espèces</option>
                        <option value="Virement">Virement</option>
                        <option value="Chèque">Chèque</option>
                      </Select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Couvert jusqu'au</label>
                      <Input
                        type="date"
                        value={paymentForm.periodeFin}
                        onChange={(e) => setPaymentForm(prev => ({ ...prev, periodeFin: e.target.value }))}
                        className="tabular-nums min-h-[38px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Remarques médicales & Loi 18-07 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block text-xs mb-1 font-semibold">Observations Médicales</span>
                <span className="text-sm text-slate-800 dark:text-slate-200">{selectedInscription.observations_medicales || 'Aucune observation signalée.'}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/8 border border-emerald-200/80 dark:border-emerald-500/20">
                <span className="text-emerald-700 dark:text-emerald-400 block text-xs mb-1 font-semibold">Conformité Loi 18-07</span>
                <span className="text-xs text-slate-700 dark:text-slate-300">✔ Consentement explicite au traitement des données &amp; acceptation du règlement validés.</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODALE DE REJET (INDIVIDUEL OU BULK) */}
      <Modal
        isOpen={rejectionModal.isOpen}
        onClose={() => setRejectionModal({ isOpen: false, inscriptionIds: [], athleteName: '', motif: '' })}
        title="Rejeter la demande d'inscription"
        subtitle={`Dossier : ${rejectionModal.athleteName}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRejectionModal({ isOpen: false, inscriptionIds: [], athleteName: '', motif: '' })}
            >
              Annuler
            </Button>
            <Button variant="danger" onClick={handleConfirmRejection}>
              Confirmer le rejet
            </Button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Motif du rejet</label>
          <Textarea
            rows={3}
            value={rejectionModal.motif}
            onChange={(e) => setRejectionModal(prev => ({ ...prev, motif: e.target.value }))}
            placeholder="Indiquez pourquoi ce dossier ne peut pas être accepté..."
          />
        </div>
      </Modal>

      {/* VISIONNEUSE DE DOCUMENTS */}
      {documentViewer.isOpen && (
        <div className="fixed inset-0 bg-slate-950/90 z-[120] flex flex-col items-center justify-center p-4 sm:p-6 backdrop-blur-md">
          <div className="flex justify-between items-center w-full max-w-4xl mb-3 text-white">
            <h3 className="m-0 text-base sm:text-lg font-bold">{documentViewer.title}</h3>
            <button
              type="button"
              onClick={() => setDocumentViewer({ isOpen: false, title: '', src: null })}
              className="bg-transparent border-0 text-white cursor-pointer p-1.5 hover:bg-white/10 rounded-lg transition"
            >
              <X size={24} />
            </button>
          </div>

          <div className="max-w-[90vw] max-h-[80vh] overflow-auto bg-slate-900 rounded-2xl p-2.5 shadow-2xl border border-white/10">
            {documentViewer.src?.startsWith('data:application/pdf') ? (
              <iframe src={documentViewer.src} title="Document PDF" referrerPolicy="no-referrer" className="w-[800px] max-w-[85vw] h-[70vh] border-0 rounded-lg" />
            ) : (
              <img src={documentViewer.src} alt={documentViewer.title} className="max-w-full max-h-[78vh] object-contain rounded-lg" />
            )}
          </div>
        </div>
      )}

      {/* MODALE DU BADGE QR APRÈS VALIDATION */}
      <Modal
        isOpen={Boolean(validatedAthleteBadge)}
        onClose={() => setValidatedAthleteBadge(null)}
        title="Athlète Validé & Carte d'Accès Créée"
        subtitle={validatedAthleteBadge ? `${validatedAthleteBadge.nom?.toUpperCase()} ${validatedAthleteBadge.prenom} a été intégré.` : ''}
        maxWidth="max-w-xl"
        footer={
          validatedAthleteBadge && (
            <div className="w-full grid grid-cols-2 sm:flex sm:flex-wrap justify-center gap-2">
              <Button
                variant="success"
                size="sm"
                className="col-span-2 sm:col-span-1"
                onClick={async () => {
                  const safeName = `${validatedAthleteBadge.nom || 'Membre'}_${validatedAthleteBadge.prenom || ''}`.replace(/\s+/g, '_');
                  await generateBadgeSheetPDF([validatedAthleteBadge], `Badge_${safeName}.pdf`);
                }}
              >
                <Download size={15} /> Télécharger PDF
              </Button>
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                <Printer size={15} /> Imprimer
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setValidatedAthleteBadge(null)}>
                Fermer
              </Button>
            </div>
          )
        }
      >
        {validatedAthleteBadge && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle size={26} />
            </div>
            <div className="flex justify-center">
              <BadgeGenerator athlete={validatedAthleteBadge} showEndDate={true} />
            </div>
          </div>
        )}
      </Modal>

      {/* MODALE DE CRÉATION MANUELLE D'UNE DEMANDE */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Nouvelle Demande d'Inscription"
        subtitle="Saisie manuelle pour un athlète ou adhésion sur place"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleAddNewInscription} className="space-y-4 text-left">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nom <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                required
                placeholder="EX: BENALI"
                value={newInscription.nom}
                onChange={(e) => setNewInscription({ ...newInscription, nom: e.target.value.toUpperCase() })}
                className="uppercase text-xs min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Prénom <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                required
                placeholder="Ex: Anis"
                value={newInscription.prenom}
                onChange={(e) => setNewInscription({ ...newInscription, prenom: e.target.value })}
                className="capitalize text-xs min-h-[40px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date de Naissance <span className="text-rose-500">*</span>
              </label>
              <Input
                type="date"
                required
                value={newInscription.date_naissance}
                onChange={(e) => setNewInscription({ ...newInscription, date_naissance: e.target.value })}
                className="text-xs min-h-[40px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Lieu de Naissance
              </label>
              <Input
                type="text"
                placeholder="Ex: Alger, Oran, Sétif..."
                value={newInscription.lieu_naissance}
                onChange={(e) => setNewInscription({ ...newInscription, lieu_naissance: e.target.value })}
                className="text-xs min-h-[40px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sexe <span className="text-rose-500">*</span>
              </label>
              <Select
                value={newInscription.sexe}
                onChange={(e) => setNewInscription({ ...newInscription, sexe: e.target.value })}
                className="text-xs min-h-[40px]"
              >
                <option value="Homme">Masculin (Homme)</option>
                <option value="Femme">Féminin (Femme)</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Photo d'identité (Badge QR)
              </label>
              <div className="flex items-center gap-2">
                {newInscription.photoPreview ? (
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-primary-500 shrink-0">
                    <img src={newInscription.photoPreview} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setNewInscription(prev => ({ ...prev, photo: null, photoPreview: null }))}
                      className="absolute inset-0 bg-black/60 text-rose-400 opacity-0 hover:opacity-100 flex items-center justify-center transition border-0 cursor-pointer"
                      title="Supprimer la photo"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 shrink-0">
                    <Camera size={15} />
                  </div>
                )}
                <label className="cursor-pointer text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 transition flex items-center gap-1.5 flex-1 justify-center truncate">
                  <Upload size={13} />
                  <span>{newInscription.photoPreview ? 'Changer' : 'Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleModalPhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {newInscription.date_naissance && (
            <div>
              {calculateAge(newInscription.date_naissance) < 18 ? (
                <Badge status="WARNING">
                  Candidat mineur ({calculateAge(newInscription.date_naissance)} ans) — Tuteur légal obligatoire
                </Badge>
              ) : (
                <Badge status="SUCCESS">
                  Candidat majeur ({calculateAge(newInscription.date_naissance)} ans) — Tuteur optionnel
                </Badge>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nom du Tuteur / Parent {calculateAge(newInscription.date_naissance) !== null && calculateAge(newInscription.date_naissance) < 18 && (
                  <span className="text-rose-500">*</span>
                )}
              </label>
              <Input
                type="text"
                required={calculateAge(newInscription.date_naissance) !== null && calculateAge(newInscription.date_naissance) < 18}
                placeholder="Ex: BENALI Mohamed"
                value={newInscription.nom_parent}
                onChange={(e) => setNewInscription({ ...newInscription, nom_parent: e.target.value })}
                className="text-xs min-h-[40px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Téléphone (WhatsApp) <span className="text-rose-500">*</span>
              </label>
              <Input
                type="tel"
                required
                placeholder="0555123456"
                value={newInscription.telephone}
                onChange={(e) => setNewInscription({ ...newInscription, telephone: e.target.value })}
                className="text-xs min-h-[40px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Contact d'Urgence (Prioritaire au bassin) <span className="text-rose-500">*</span>
            </label>
            <Input
              type="tel"
              required
              placeholder="0555 99 88 77 (Numéro d'urgence)"
              value={newInscription.contact_urgence}
              onChange={(e) => setNewInscription({ ...newInscription, contact_urgence: e.target.value })}
              className="text-xs min-h-[40px] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Section / Catégorie souhaitée
            </label>
            <Select
              value={newInscription.groupe_nom}
              onChange={(e) => setNewInscription({ ...newInscription, groupe_nom: e.target.value })}
              className="text-xs min-h-[40px]"
            >
              <option value="École de Natation (9 ans et moins)">École de Natation (2018+ · 9 ans et moins)</option>
              <option value="Poussins (10 ans)">Poussins (2017 · 10 ans)</option>
              <option value="Benjamins (11-12 ans)">Benjamins (2016-2015 · 11-12 ans)</option>
              <option value="Minimes (13-14 ans)">Minimes (2014-2013 · 13-14 ans)</option>
              <option value="Cadets (15-16 ans)">Cadets (2012-2011 · 15-16 ans)</option>
              <option value="Juniors (17-18 ans)">Juniors (2010-2009 · 17-18 ans)</option>
              <option value="Seniors (19 ans et plus)">Seniors (2008 et moins · 19 ans et plus)</option>
              <option value="Natation Adulte / Loisir">Natation Adulte / Loisir</option>
            </Select>
          </div>

          {/* Documents justificatifs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Fiche / Certificat</span>
                {newInscription.certificat_medical && <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">✔ Reçu</span>}
              </label>
              <label className="cursor-pointer flex items-center justify-center gap-1.5 w-full py-2 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-aqua-600 dark:text-aqua-400 text-xs font-semibold transition truncate">
                <Upload size={12} />
                <span className="truncate">{newInscription.certificat_medical_name || 'Joindre Fiche/Certif'}</span>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => handleModalDocUpload(e, 'certificat_medical', 'certificat_medical_name', 'Fiche / Certificat')}
                  className="hidden"
                />
              </label>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Extrait de Naissance</span>
                {newInscription.extrait_naissance && <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">✔ Reçu</span>}
              </label>
              <label className="cursor-pointer flex items-center justify-center gap-1.5 w-full py-2 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 text-xs font-semibold transition truncate">
                <Upload size={12} />
                <span className="truncate">{newInscription.extrait_naissance_name || 'Joindre Extrait N°12'}</span>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => handleModalDocUpload(e, 'extrait_naissance', 'extrait_naissance_name', 'Extrait de naissance')}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Observations / Remarques Médicales
            </label>
            <Textarea
              rows={2}
              placeholder="Informations médicales, asthme, allergies, etc."
              value={newInscription.observations_medicales}
              onChange={(e) => setNewInscription({ ...newInscription, observations_medicales: e.target.value })}
              className="text-xs min-h-[68px]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsAddModalOpen(false)}
              disabled={isAdding}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isAdding}
            >
              <CheckCircle size={15} /> {isAdding ? 'Enregistrement...' : 'Créer le dossier'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
