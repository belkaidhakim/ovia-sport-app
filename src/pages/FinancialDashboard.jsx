import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';
import { TrendingUp, Search, Download, TrendingDown, Settings, FileOutput, History, ShieldCheck } from 'lucide-react';
import { z } from 'zod';
import { useCotisations } from '../hooks/useCotisations';
import { useDepenses } from '../hooks/useDepenses';
import { useClubPricing } from '../hooks/useClubPricing';
import { useAuth } from '../contexts/AuthContext';
import { Card, Button, PageHeader } from '../components/ui';
import { generateMonthlyReportPDF } from '../utils/pdfHelpers';
import { generatePDFReceipt } from '../utils/receiptGenerator';
import { detectSiblingGroups } from '../utils/swimmingCategories';
import { isDateCoveredToday } from '../utils/athleteHelpers';
import { emitAthletesUpdated } from '../hooks/useAthletes';
import { logFinancialAudit, fetchFinancialAuditLogs } from '../services/audit.service';
import { useTheme } from '../contexts/ThemeContext';
import { downloadSafeCsv, toLocalDateKey } from '../utils/csvHelper';

// Sous-composants modulaires finances
import FinancialKPIs from '../components/finances/FinancialKPIs';
import FinancialCharts from '../components/finances/FinancialCharts';
import CotisationsTable from '../components/finances/CotisationsTable';
import DepensesTable from '../components/finances/DepensesTable';
import ImpayesTable from '../components/finances/ImpayesTable';
import PaymentModal from '../components/finances/PaymentModal';
import DepenseModal from '../components/finances/DepenseModal';
import PricingModal from '../components/finances/PricingModal';
import DeleteConfirmModal from '../components/finances/DeleteConfirmModal';

const paymentSchema = z.object({
  athlete_id: z.string().min(1, 'Veuillez sélectionner un athlète'),
  montant_paye: z.preprocess((val) => Number(val), z.number().positive('Le montant doit être supérieur à 0')),
  mode_paiement: z.enum(['Espèces', 'Virement', 'Virement CCP', 'BaridiMob', 'Chèque']),
  periode_couverte_fin: z.string().min(1, 'Veuillez sélectionner une date de fin'),
});

const depenseSchema = z.object({
  montant: z.preprocess((val) => Number(val), z.number().positive('Le montant doit être supérieur à 0')),
  description: z.string().min(2, 'Description requise'),
  categorie: z.enum(['Location Couloirs', 'Salaires Entraîneurs', 'Achat de Matériel', 'Frais Compétition', 'Autre']),
  date_depense: z.string().min(1, 'Date requise'),
});

export default function FinancialDashboard() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const { cotisations, fetchCotisations, deleteCotisation, addCotisation } = useCotisations();
  const { depenses, fetchDepenses, deleteDepense, addDepense } = useDepenses();
  const { user } = useAuth();
  const { fraisInscription, cotisationAdhesion, totalAdhesion, updatePricing } = useClubPricing();
  
  const [athletes, setAthletes] = useState([]);
  const [_loading, setLoading] = useState(true);

  const fetchAthletes = useCallback(async () => {
    try {
      const { data: athletesData, error } = await supabase
        .from('athletes')
        .select('id, nom, prenom, telephone, contact_urgence, date_naissance, groupe, groupes(id, nom)')
        .eq('est_actif', true)
        .order('nom', { ascending: true });

      if (error) {
        console.error('Erreur chargement athlètes (finances):', error);
      } else {
        setAthletes(athletesData || []);
      }
    } catch (error) {
      console.error(error);
    }
  }, []);
  
  const [activeTab, setActiveTab] = useState('revenus'); // 'revenus' | 'depenses' | 'impayes'
  const [filterRevenueType, setFilterRevenueType] = useState('all'); // 'all' | 'inscriptions' | 'cotisations'

  // Modale Confirmation de Suppression
  const [deleteModal, setDeleteModal] = useState({
    isOpen: false,
    type: null, // 'cotisation' | 'depense'
    item: null,
    isSubmitting: false,
  });

  const handleDeleteClick = (type, item) => {
    setDeleteModal({
      isOpen: true,
      type,
      item,
      isSubmitting: false,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteModal.item) return;
    setDeleteModal(prev => ({ ...prev, isSubmitting: true }));
    try {
      if (deleteModal.type === 'cotisation') {
        const success = await deleteCotisation(deleteModal.item.id);
        if (success) {
          await logFinancialAudit({
            userId: user?.id,
            userEmail: user?.email,
            action: 'SUPPRESSION_ENCAISSEMENT',
            entityId: deleteModal.item.id,
            entityLabel: `${deleteModal.item.athletes?.nom || ''} ${deleteModal.item.athletes?.prenom || ''}`.trim() || 'Cotisation',
            amount: deleteModal.item.montant_paye,
            paymentMode: deleteModal.item.mode_paiement
          });
          loadAuditLogs();
          setDeleteModal({ isOpen: false, type: null, item: null, isSubmitting: false });
        } else {
          setDeleteModal(prev => ({ ...prev, isSubmitting: false }));
        }
      } else if (deleteModal.type === 'depense') {
        const success = await deleteDepense(deleteModal.item.id);
        if (success) {
          await logFinancialAudit({
            userId: user?.id,
            userEmail: user?.email,
            action: 'SUPPRESSION_DEPENSE',
            entityId: deleteModal.item.id,
            entityLabel: deleteModal.item.description || deleteModal.item.categorie || 'Dépense',
            amount: deleteModal.item.montant
          });
          loadAuditLogs();
          setDeleteModal({ isOpen: false, type: null, item: null, isSubmitting: false });
        } else {
          setDeleteModal(prev => ({ ...prev, isSubmitting: false }));
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Erreur lors de la suppression');
      setDeleteModal(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  // Modale Configuration Tarifs
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [pricingFormData, setPricingFormData] = useState({ frais_inscription: 300, cotisation_adhesion: 3000 });

  useEffect(() => {
    setPricingFormData({ frais_inscription: fraisInscription, cotisation_adhesion: cotisationAdhesion });
  }, [fraisInscription, cotisationAdhesion]);

  const handleSavePricing = async (e) => {
    e.preventDefault();
    await updatePricing(pricingFormData);
    setShowPricingModal(false);
  };
  
  // Forms (Encaisser & Dépense)
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const getDefaultFinDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  };
  const initialFormState = {
    athlete_id: '',
    forfait_id: '',
    montant_brut: '',
    remise_taux: 0,
    remise_motif: '',
    montant_paye: '',
    reste_a_payer: 0,
    type_operation: 'PAIEMENT',
    mode_paiement: 'Espèces',
    periode_couverte_fin: getDefaultFinDate(),
  };
  const [formData, setFormData] = useState(initialFormState);
  const [resetQuotaOnPay, setResetQuotaOnPay] = useState(true);
  const [forfaits, setForfaits] = useState([]);
  const [fondCaisse, setFondCaisse] = useState('0');
  const [especesComptes, setEspecesComptes] = useState('');
  const [clotureNotes, setClotureNotes] = useState('');
  const [savingCloture, setSavingCloture] = useState(false);
  const [freezeAthleteId, setFreezeAthleteId] = useState('');
  const [freezeDays, setFreezeDays] = useState('14');
  const [freezeMotif, setFreezeMotif] = useState('');
  const [freezing, setFreezing] = useState(false);

  const handleFreezeSubscription = async () => {
    if (!freezeAthleteId) {
      toast.error('Sélectionnez un adhérent à prolonger / geler.');
      return;
    }
    const days = parseInt(freezeDays, 10);
    if (!days || days <= 0 || days > 180) {
      toast.error('Nombre de jours invalide (1 à 180).');
      return;
    }
    setFreezing(true);
    try {
      const { data, error } = await supabase.rpc('rpc_freeze_subscription', {
        p_athlete_id: freezeAthleteId,
        p_days: days,
        p_motif: freezeMotif.trim() || null,
      });
      if (error || !data?.success) {
        toast.error(error?.message || data?.error || 'Exécutez le script SQL v10 dans Supabase.');
        return;
      }
      toast.success(`Abonnement prolongé de +${days}j (jusqu'au ${new Date(data.new_end).toLocaleDateString('fr-FR')}) !`);
      setFreezeAthleteId('');
      setFreezeMotif('');
      await fetchCotisations();
      loadAuditLogs();
      emitAthletesUpdated();
    } catch (err) {
      toast.error('Erreur gel abonnement : ' + (err?.message || 'inconnue'));
    } finally {
      setFreezing(false);
    }
  };

  const loadForfaits = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('forfaits')
        .select('*')
        .eq('est_actif', true)
        .order('ordre', { ascending: true });
      if (!error && Array.isArray(data)) {
        setForfaits(data);
      }
    } catch {
      // Table forfaits pas encore créée (SQL v10)
    }
  }, []);

  const handleSaveCloture = async () => {
    const fond = Number(fondCaisse) || 0;
    const cashIn = Number(dailyCashSummary.byMode?.Espèces || 0);
    const theorique = fond + cashIn - Number(dailyCashSummary.totalOut || 0);
    const compte = especesComptes === '' ? theorique : Number(especesComptes) || 0;
    const ecart = compte - theorique;

    setSavingCloture(true);
    try {
      const { error } = await supabase.from('clotures_caisse').insert([{
        date_cloture: dailyCashSummary.todayKey,
        fond_caisse: fond,
        total_theorique: theorique,
        total_especes_compte: compte,
        ecart,
        notes: clotureNotes.trim() || null,
        valide_par: user?.id || null,
        valide_par_email: user?.email || 'Staff Club',
      }]);
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          toast.error('Exécutez le script SQL v10 dans Supabase pour activer la clôture figée.');
          return;
        }
        throw error;
      }
      await logFinancialAudit({
        userId: user?.id,
        userEmail: user?.email,
        action: 'CLOTURE_CAISSE',
        entityId: dailyCashSummary.todayKey,
        entityLabel: `Clôture du ${dailyCashSummary.todayKey}`,
        amount: compte,
        paymentMode: 'Espèces',
        details: { fond_caisse: fond, total_theorique: theorique, ecart, notes: clotureNotes.trim() || null },
      });
      loadAuditLogs();
      setClotureNotes('');
      toast.success(`Clôture de caisse enregistrée (écart : ${ecart >= 0 ? '+' : ''}${ecart.toLocaleString('fr-FR')} DA) !`);
    } catch (err) {
      toast.error('Erreur clôture : ' + (err?.message || 'inconnue'));
    } finally {
      setSavingCloture(false);
    }
  };
  
  const [showDepenseForm, setShowDepenseForm] = useState(false);
  const [editingDepenseId, setEditingDepenseId] = useState(null);
  const initialDepenseState = { montant: '', description: '', categorie: 'Location Couloirs', date_depense: new Date().toISOString().split('T')[0] };
  const [depenseData, setDepenseData] = useState(initialDepenseState);

  const siblingMap = useMemo(() => detectSiblingGroups(athletes), [athletes]);

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    try {
      paymentSchema.parse(formData);
    } catch (err) {
      if (err instanceof z.ZodError) {
        toast.error(err.issues?.[0]?.message || 'Données invalides');
        return;
      }
    }
    try {
      setLoading(true);
      const targetAth = athletes.find(a => String(a.id) === String(formData.athlete_id));
      const athLabel = targetAth ? `${targetAth.nom} ${targetAth.prenom}` : 'Athlète';

      const cleanPayload = {
        athlete_id: formData.athlete_id,
        montant_paye: Number(formData.montant_paye) || 0,
        mode_paiement: formData.mode_paiement || 'Espèces',
        periode_couverte_fin: formData.periode_couverte_fin,
        ...(formData.forfait_id ? { forfait_id: formData.forfait_id } : {}),
        montant_brut: formData.montant_brut !== '' ? Number(formData.montant_brut) : Number(formData.montant_paye) || 0,
        remise_taux: Number(formData.remise_taux) || 0,
        remise_motif: formData.remise_motif || null,
        reste_a_payer: Number(formData.reste_a_payer) || 0,
        type_operation: formData.type_operation || 'PAIEMENT',
      };

      if (editingPaymentId) {
        let { error } = await supabase.from('cotisations').update(cleanPayload).eq('id', editingPaymentId);
        if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('column'))) {
          const legacyUpdate = {
            athlete_id: cleanPayload.athlete_id,
            montant_paye: cleanPayload.montant_paye,
            mode_paiement: cleanPayload.mode_paiement,
            periode_couverte_fin: cleanPayload.periode_couverte_fin,
          };
          const retry = await supabase.from('cotisations').update(legacyUpdate).eq('id', editingPaymentId);
          error = retry.error;
        }
        if (error) throw error;
        toast.success('Paiement modifié avec succès !');
        await logFinancialAudit({
          userId: user?.id,
          userEmail: user?.email,
          action: 'MODIFICATION_ENCAISSEMENT',
          entityId: editingPaymentId,
          entityLabel: athLabel,
          amount: cleanPayload.montant_paye,
          paymentMode: cleanPayload.mode_paiement
        });
        await fetchCotisations();
        emitAthletesUpdated();
      } else {
        await addCotisation(cleanPayload, { resetQuota: resetQuotaOnPay });
        await logFinancialAudit({
          userId: user?.id,
          userEmail: user?.email,
          action: 'NOUVEL_ENCAISSEMENT',
          entityId: cleanPayload.athlete_id,
          entityLabel: athLabel,
          amount: cleanPayload.montant_paye,
          paymentMode: cleanPayload.mode_paiement,
          details: cleanPayload.remise_taux > 0
            ? { remise_taux: cleanPayload.remise_taux, remise_motif: cleanPayload.remise_motif, montant_brut: cleanPayload.montant_brut }
            : {}
        });
      }
      loadAuditLogs();
      setShowPaymentForm(false);
      setEditingPaymentId(null);
      setFormData(initialFormState);
    } catch (error) {
      toast.error('Erreur : ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDepenseSubmit = async (e) => {
    e.preventDefault();
    try {
      depenseSchema.parse(depenseData);
    } catch (err) {
      if (err instanceof z.ZodError) {
        toast.error(err.issues?.[0]?.message || 'Données invalides');
        return;
      }
    }
    try {
      setLoading(true);
      if (editingDepenseId) {
        const { error } = await supabase.from('depenses').update(depenseData).eq('id', editingDepenseId);
        if (error) throw error;
        toast.success('Dépense modifiée avec succès !');
        await logFinancialAudit({
          userId: user?.id,
          userEmail: user?.email,
          action: 'MODIFICATION_DEPENSE',
          entityId: editingDepenseId,
          entityLabel: `${depenseData.categorie} — ${depenseData.description}`,
          amount: depenseData.montant
        });
        await fetchDepenses();
      } else {
        await addDepense({
          ...depenseData,
          created_by: user?.id
        });
        await logFinancialAudit({
          userId: user?.id,
          userEmail: user?.email,
          action: 'NOUVELLE_DEPENSE',
          entityLabel: `${depenseData.categorie} — ${depenseData.description}`,
          amount: depenseData.montant
        });
      }
      loadAuditLogs();
      setShowDepenseForm(false);
      setEditingDepenseId(null);
      setDepenseData(initialDepenseState);
    } catch (error) {
      toast.error('Erreur : ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Journal d'audit financier & Clôture journalière
  const [auditLogs, setAuditLogs] = useState([]);
  const loadAuditLogs = useCallback(async () => {
    const logs = await fetchFinancialAuditLogs(100);
    setAuditLogs(logs);
  }, []);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  // Synthèse Caisse Journalière (Aujourd'hui — heure locale) ventilée par mode de paiement
  const dailyCashSummary = useMemo(() => {
    const todayKey = toLocalDateKey(new Date());
    const todayCotis = cotisations.filter(c => c.date_paiement && c.date_paiement.startsWith(todayKey));
    const todayDeps = depenses.filter(d => d.date_depense && d.date_depense.startsWith(todayKey));

    const byMode = {};
    let totalIn = 0;
    todayCotis.forEach(c => {
      const mode = c.mode_paiement || 'Espèces';
      const amt = Number(c.montant_paye) || 0;
      byMode[mode] = (byMode[mode] || 0) + amt;
      totalIn += amt;
    });
    const totalOut = todayDeps.reduce((sum, d) => sum + (Number(d.montant) || 0), 0);

    return {
      todayKey,
      countIn: todayCotis.length,
      countOut: todayDeps.length,
      totalIn,
      totalOut,
      netToday: totalIn - totalOut,
      byMode
    };
  }, [cotisations, depenses]);
  
  // Filtres temporels & recherche
  const [searchName, setSearchName] = useState('');
  const [filterMonth, setFilterMonth] = useState('all');
  const [filterYear, setFilterYear] = useState(new Date().getFullYear().toString());

  useEffect(() => {
    fetchCotisations();
    fetchDepenses();
    fetchAthletes();
    loadForfaits();
  }, [fetchCotisations, fetchDepenses, fetchAthletes, loadForfaits]);

  useEffect(() => {
    if (showPaymentForm && athletes.length === 0) {
      fetchAthletes();
    }
  }, [showPaymentForm, athletes.length, fetchAthletes]);

  const filteredCotisations = useMemo(() => {
    let result = [...cotisations];
    if (searchName) {
      result = result.filter(c => 
        c.athletes?.nom?.toLowerCase().includes(searchName.toLowerCase()) || 
        c.athletes?.prenom?.toLowerCase().includes(searchName.toLowerCase())
      );
    }
    if (filterMonth !== 'all') {
      result = result.filter(c => new Date(c.date_paiement).getMonth() === parseInt(filterMonth));
    }
    if (filterYear !== 'all') {
      result = result.filter(c => new Date(c.date_paiement).getFullYear() === parseInt(filterYear));
    }
    const baseCotis = Number(cotisationAdhesion) > 0 ? Number(cotisationAdhesion) : 3000;
    if (filterRevenueType === 'inscriptions') {
      result = result.filter(c => Number(c.montant_paye) > baseCotis || Number(c.montant_paye) === totalAdhesion);
    } else if (filterRevenueType === 'cotisations') {
      result = result.filter(c => Number(c.montant_paye) <= baseCotis);
    }
    return result.sort((a,b) => new Date(b.date_paiement) - new Date(a.date_paiement));
  }, [cotisations, searchName, filterMonth, filterYear, filterRevenueType, totalAdhesion, cotisationAdhesion]);
  
  const filteredDepenses = useMemo(() => {
    let result = [...depenses];
    if (searchName) {
      result = result.filter(d => d.description.toLowerCase().includes(searchName.toLowerCase()));
    }
    if (filterMonth !== 'all') {
      result = result.filter(d => new Date(d.date_depense).getMonth() === parseInt(filterMonth));
    }
    if (filterYear !== 'all') {
      result = result.filter(d => new Date(d.date_depense).getFullYear() === parseInt(filterYear));
    }
    return result.sort((a,b) => new Date(b.date_depense) - new Date(a.date_depense));
  }, [depenses, searchName, filterMonth, filterYear]);

  const stats = useMemo(() => {
    const totalRev = filteredCotisations.reduce((sum, c) => sum + Number(c.montant_paye), 0);
    const totalDep = filteredDepenses.reduce((sum, d) => sum + Number(d.montant), 0);
    
    const baseCotis = Number(cotisationAdhesion) || 3000;
    const isInscriptionPayment = (c) => {
      const amt = Number(c.montant_paye);
      return amt > baseCotis || (totalAdhesion > baseCotis && amt === totalAdhesion);
    };
    const inscriptionsList = filteredCotisations.filter(isInscriptionPayment);
    const renouvellementsList = filteredCotisations.filter(c => !isInscriptionPayment(c));

    const totalFraisInscription = inscriptionsList.reduce((sum, c) => sum + Number(c.montant_paye), 0);
    const totalCotisationsSportives = renouvellementsList.reduce((sum, c) => sum + Number(c.montant_paye), 0);

    const depMap = {};
    filteredDepenses.forEach(d => {
      const cat = d.categorie || 'Autre';
      if (!depMap[cat]) depMap[cat] = 0;
      depMap[cat] += Number(d.montant);
    });
    const depensesByCategory = Object.keys(depMap).map(k => ({ name: k, value: depMap[k] }));

    return { 
      totalRevenue: totalRev, 
      totalFraisInscription,
      countFraisInscription: inscriptionsList.length,
      totalCotisationsSportives,
      countCotisations: renouvellementsList.length,
      totalDepenses: totalDep,
      beneficeNet: totalRev - totalDep,
      depensesByCategory
    };
  }, [filteredCotisations, filteredDepenses, totalAdhesion, cotisationAdhesion]);

  const expiredList = useMemo(() => {
    const lastCotisMap = new Map();
    cotisations.forEach(c => {
      if (c.athlete_id && c.periode_couverte_fin) {
        const existing = lastCotisMap.get(c.athlete_id);
        const curDate = new Date(c.periode_couverte_fin);
        if (!existing || curDate > new Date(existing.periode_couverte_fin)) {
          lastCotisMap.set(c.athlete_id, c);
        }
      }
    });

    const list = [];
    const paidAthleteIds = new Set();
    lastCotisMap.forEach((c) => {
      paidAthleteIds.add(String(c.athlete_id));
      if (!isDateCoveredToday(c.periode_couverte_fin)) {
        const athlete = athletes.find(a => a.id === c.athlete_id);
        if (athlete) {
          list.push({
            ...c,
            athletes: athlete,
            isNeverPaid: false,
            endDateStr: new Date(c.periode_couverte_fin).toLocaleDateString('fr-FR')
          });
        }
      }
    });
    // Inclure également les adhérents actifs n'ayant JAMAIS enregistré de cotisation
    athletes.forEach((athlete) => {
      if (!paidAthleteIds.has(String(athlete.id))) {
        list.push({
          id: `never-${athlete.id}`,
          athlete_id: athlete.id,
          athletes: athlete,
          periode_couverte_fin: null,
          isNeverPaid: true,
          endDateStr: 'Jamais payé',
        });
      }
    });
    return list.sort((a, b) => {
      if (a.isNeverPaid && !b.isNeverPaid) return -1;
      if (!a.isNeverPaid && b.isNeverPaid) return 1;
      if (a.isNeverPaid && b.isNeverPaid) return (a.athletes?.nom || '').localeCompare(b.athletes?.nom || '');
      return new Date(a.periode_couverte_fin) - new Date(b.periode_couverte_fin);
    });
  }, [cotisations, athletes]);

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 15;
  useEffect(() => { setCurrentPage(1); }, [activeTab, searchName, filterMonth, filterYear, filterRevenueType]);
  const currentList = activeTab === 'revenus' ? filteredCotisations : (activeTab === 'depenses' ? filteredDepenses : expiredList);
  const totalPages = Math.max(1, Math.ceil(currentList.length / ITEMS_PER_PAGE));
  const paginatedList = useMemo(() => currentList.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE), [currentList, currentPage]);

  const exportToCSV = () => {
    const todayKey = toLocalDateKey(new Date());
    let headers, rows, filename;
    if (activeTab === 'revenus') {
      headers = ['Date', 'Membre', 'Montant (DZ)', 'Mode de paiement', 'Date de fin couverte'];
      rows = filteredCotisations.map(c => [
        new Date(c.date_paiement).toLocaleDateString('fr-FR'),
        `${c.athletes?.nom || ''} ${c.athletes?.prenom || ''}`.trim(),
        c.montant_paye,
        c.mode_paiement,
        new Date(c.periode_couverte_fin).toLocaleDateString('fr-FR')
      ]);
      filename = `revenus_${todayKey}.csv`;
    } else {
      headers = ['Date', 'Description', 'Catégorie', 'Montant (DZ)'];
      rows = filteredDepenses.map(d => [
        new Date(d.date_depense).toLocaleDateString('fr-FR'),
        d.description,
        d.categorie,
        d.montant
      ]);
      filename = `depenses_${todayKey}.csv`;
    }
    downloadSafeCsv(filename, rows, { columns: headers });
  };

  const handleMonthlyReport = async () => {
    const toastId = toast.loading('Génération du rapport de clôture...');
    try {
      await generateMonthlyReportPDF(stats, filterMonth, filterYear);
      toast.success('Rapport PDF généré !', { id: toastId });
    } catch (err) {
      toast.error('Erreur lors de la génération', { id: toastId });
      console.error(err);
    }
  };

  return (
    <div className="pb-20 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* 1. EN-TÊTE FINANCIER & ACTIONS */}
      <PageHeader
        eyebrow="Trésorerie & Comptabilité"
        eyebrowIcon={TrendingUp}
        title="Gestion Financière"
        subtitle="Suivi des encaissements, dépenses d'exploitation, réductions fratrie et clôture mensuelle."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setShowPricingModal(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Paramètres des tarifs">
              <Settings size={16} /> Tarifs
            </Button>
            <Button variant="secondary" onClick={exportToCSV} style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Exporter la liste actuelle en fichier CSV">
              <Download size={16} /> Exporter CSV
            </Button>
            <Button variant="secondary" onClick={handleMonthlyReport} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileOutput size={16} /> Clôturer le mois (PDF)
            </Button>
            <Button variant="danger" onClick={() => { setActiveTab('depenses'); setShowDepenseForm(true); setEditingDepenseId(null); setDepenseData(initialDepenseState); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <TrendingDown size={16} /> + Dépense
            </Button>
            <Button variant="primary" onClick={() => { setActiveTab('revenus'); setShowPaymentForm(true); setEditingPaymentId(null); setFormData(initialFormState); }} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <TrendingUp size={16} /> + Encaisser
            </Button>
          </div>
        }
      />

      {/* 2. FILTRES GLOBAUX */}
      <Card className="p-4 mb-6">
        <div className="flex flex-wrap gap-4 items-center">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={18} />
              <input type="text" placeholder="Rechercher (Nom ou Description)..." className="form-input pl-10 w-full" value={searchName} onChange={(e) => setSearchName(e.target.value)} />
            </div>
          </div>
          <select className="form-select w-auto" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}>
            <option value="all">Tous les mois</option>
            {['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'].map((m, i) => (
              <option key={i} value={i}>{m}</option>
            ))}
          </select>
          <select className="form-select w-auto" value={filterYear} onChange={(e) => setFilterYear(e.target.value)}>
            <option value="all">Toutes les années</option>
            {[2023, 2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {activeTab === 'revenus' && (
            <select className="form-select w-auto" value={filterRevenueType} onChange={(e) => setFilterRevenueType(e.target.value)}>
              <option value="all">Tous types d'encaissement</option>
              <option value="inscriptions">Inscriptions uniquement</option>
              <option value="cotisations">Cotisations uniquement</option>
            </select>
          )}
        </div>
      </Card>

      {/* 3. CARTES KPI VENTILÉES */}
      <FinancialKPIs stats={stats} />

      {/* 4. GRAPHIQUES BILAN & DÉPENSES */}
      <FinancialCharts 
        cotisations={cotisations}
        depenses={depenses}
        filterYear={filterYear}
        depensesByCategory={stats.depensesByCategory}
      />

      {/* 5. GESTION DES LISTES ET ONGLETS */}
      <Card className="p-0 overflow-hidden">
        <div className="flex overflow-x-auto scrollbar-none border-b border-[var(--border-color)]">
          <button className={`flex-1 min-w-[140px] px-4 py-4 text-xs sm:text-sm font-bold text-center whitespace-nowrap border-b-2 transition-colors cursor-pointer ${activeTab === 'revenus' ? 'border-[#10b981] text-[#10b981]' : 'border-transparent text-muted hover:bg-[var(--bg-tertiary)]'}`} onClick={() => setActiveTab('revenus')}>
            Encaissements ({filteredCotisations.length})
          </button>
          <button className={`flex-1 min-w-[120px] px-4 py-4 text-xs sm:text-sm font-bold text-center whitespace-nowrap border-b-2 transition-colors cursor-pointer ${activeTab === 'depenses' ? 'border-[#ef4444] text-[#ef4444]' : 'border-transparent text-muted hover:bg-[var(--bg-tertiary)]'}`} onClick={() => setActiveTab('depenses')}>
            Dépenses ({filteredDepenses.length})
          </button>
          <button className={`flex-1 min-w-[145px] px-4 py-4 text-xs sm:text-sm font-bold text-center whitespace-nowrap border-b-2 transition-colors cursor-pointer ${activeTab === 'impayes' ? 'border-[#f59e0b] text-[#f59e0b]' : 'border-transparent text-muted hover:bg-[var(--bg-tertiary)]'}`} onClick={() => setActiveTab('impayes')}>
            Impayés / Retards ({expiredList.length})
          </button>
          <button className={`flex-1 min-w-[175px] px-4 py-4 text-xs sm:text-sm font-bold text-center whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${activeTab === 'audit' ? 'border-sky-500 text-sky-500' : 'border-transparent text-muted hover:bg-[var(--bg-tertiary)]'}`} onClick={() => setActiveTab('audit')}>
            <History size={15} /> Audit & Clôture ({auditLogs.length})
          </button>
        </div>

        <div className="p-5">
          {activeTab === 'revenus' && (
            <CotisationsTable 
              cotisations={paginatedList}
              onEdit={(cotis) => {
                setEditingPaymentId(cotis.id);
                setFormData({
                  athlete_id: cotis.athlete_id || cotis.athletes?.id || '',
                  montant_paye: cotis.montant_paye || '',
                  mode_paiement: cotis.mode_paiement || 'Espèces',
                  periode_couverte_fin: cotis.periode_couverte_fin ? cotis.periode_couverte_fin.split('T')[0] : getDefaultFinDate()
                });
                setShowPaymentForm(true);
              }}
              onGenerateReceipt={generatePDFReceipt}
              onDeleteClick={(cotis) => handleDeleteClick('cotisation', cotis)}
            />
          )}

          {activeTab === 'depenses' && (
            <DepensesTable 
              depenses={paginatedList}
              onDeleteClick={(dep) => handleDeleteClick('depense', dep)}
            />
          )}

          {activeTab === 'impayes' && (
            <ImpayesTable 
              expiredList={paginatedList}
              cotisationAdhesion={cotisationAdhesion}
              isDark={isDark}
            />
          )}

          {activeTab === 'audit' && (
            <div className="space-y-6">
              {/* Clôture Journalière de Caisse */}
              <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                      <ShieldCheck size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-0">
                        Clôture Journalière de Caisse — {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-0">
                        Contrôle instantané des encaissements par canal de paiement et solde net du jour
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold uppercase text-slate-500">Entrées du jour ({dailyCashSummary.countIn})</div>
                    <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      +{dailyCashSummary.totalIn.toLocaleString('fr-FR')} DA
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold uppercase text-slate-500">Sorties du jour ({dailyCashSummary.countOut})</div>
                    <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
                      -{dailyCashSummary.totalOut.toLocaleString('fr-FR')} DA
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold uppercase text-slate-500">Solde Net Caisse Jour</div>
                    <div className={`text-xl font-black mt-0.5 ${dailyCashSummary.netToday >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-500'}`}>
                      {dailyCashSummary.netToday.toLocaleString('fr-FR')} DA
                    </div>
                  </div>
                </div>

                {Object.keys(dailyCashSummary.byMode).length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {Object.entries(dailyCashSummary.byMode).map(([mode, val]) => (
                      <span key={mode} className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                        {mode} : <span className="text-emerald-600 dark:text-emerald-400">{val.toLocaleString('fr-FR')} DA</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Formulaire de Clôture Figée (SQL v10) */}
                <div className="pt-4 border-t border-sky-500/20 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Fond de caisse (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={fondCaisse}
                      onChange={(e) => setFondCaisse(e.target.value)}
                      className="form-input w-full text-xs tabular-nums"
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Espèces comptées (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={especesComptes}
                      onChange={(e) => setEspecesComptes(e.target.value)}
                      className="form-input w-full text-xs tabular-nums"
                      placeholder={String((Number(fondCaisse) || 0) + Number(dailyCashSummary.byMode?.Espèces || 0) - Number(dailyCashSummary.totalOut || 0))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Remarque / Écart
                    </label>
                    <input
                      type="text"
                      value={clotureNotes}
                      onChange={(e) => setClotureNotes(e.target.value)}
                      className="form-input w-full text-xs"
                      placeholder="Ex: Caisse conforme"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleSaveCloture}
                    disabled={savingCloture}
                    className="w-full min-h-[42px]"
                  >
                    {savingCloture ? 'Validation...' : 'Figer la clôture'}
                  </Button>
                </div>
              </div>

              {/* Gel / Report d'abonnement (maladie, blessure, fermeture bassin — SQL v10) */}
              <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-5 space-y-3">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white m-0">
                    Gel / Report d&apos;Abonnement (Maladie / Fermeture)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
                    Prolonge automatiquement la dernière échéance couverte et trace l&apos;opération dans le journal d&apos;audit.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <select
                    value={freezeAthleteId}
                    onChange={(e) => setFreezeAthleteId(e.target.value)}
                    className="form-select w-full text-xs"
                  >
                    <option value="">Sélectionner un adhérent...</option>
                    {athletes.map((a) => (
                      <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={freezeDays}
                    onChange={(e) => setFreezeDays(e.target.value)}
                    className="form-input w-full text-xs tabular-nums"
                    placeholder="Jours (ex: 14)"
                  />
                  <input
                    type="text"
                    value={freezeMotif}
                    onChange={(e) => setFreezeMotif(e.target.value)}
                    className="form-input w-full text-xs"
                    placeholder="Motif (Certificat médical, vidange...)"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleFreezeSubscription}
                    disabled={freezing}
                    className="w-full min-h-[42px]"
                  >
                    {freezing ? 'Application...' : 'Prolonger (+jours)'}
                  </Button>
                </div>
              </div>

              {/* Journal d'Audit Immuable */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                  Historique de Traçabilité Financière (Immuable)
                </h4>
                {auditLogs.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    Aucune opération financière tracée pour le moment. Les prochains encaissements, modifications et suppressions apparaîtront ici automatiquement.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                          <th className="py-2.5 px-3">Date & Heure</th>
                          <th className="py-2.5 px-3">Opérateur</th>
                          <th className="py-2.5 px-3">Action</th>
                          <th className="py-2.5 px-3">Libellé / Membre</th>
                          <th className="py-2.5 px-3 text-right">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {auditLogs.map((log) => {
                          const isDelete = String(log.action || '').includes('SUPPRESSION');
                          const isDepense = String(log.action || '').includes('DEPENSE');
                          return (
                            <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {log.created_at ? new Date(log.created_at).toLocaleString('fr-FR') : '-'}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-700 dark:text-slate-300">
                                {log.user_email || 'Staff Club'}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isDelete
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                    : isDepense
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {String(log.action || '').replace(/_/g, ' ')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                                {log.entity_label || '-'} {log.payment_mode ? `(${log.payment_mode})` : ''}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                                {log.amount !== null && log.amount !== undefined ? `${Number(log.amount).toLocaleString('fr-FR')} DA` : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Pagination */}
          {activeTab !== 'audit' && totalPages > 1 && (
            <div className="flex justify-between items-center mt-6 pt-4 border-t border-[var(--border-color)]">
              <span className="text-xs text-muted">Page {currentPage} sur {totalPages}</span>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} style={{ padding: '0.4rem 0.8rem' }}>Précédent</Button>
                <Button variant="secondary" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} style={{ padding: '0.4rem 0.8rem' }}>Suivant</Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* 6. MODALES D'INTERACTION */}
      <DeleteConfirmModal 
        deleteModal={deleteModal}
        onClose={() => setDeleteModal({ isOpen: false, type: null, item: null, isSubmitting: false })}
        onConfirm={handleConfirmDelete}
      />

      <PaymentModal 
        isOpen={showPaymentForm}
        onClose={() => { setShowPaymentForm(false); setEditingPaymentId(null); setFormData(initialFormState); }}
        editingId={editingPaymentId}
        formData={formData}
        setFormData={setFormData}
        onSubmit={handlePaymentSubmit}
        athletes={athletes}
        siblingMap={siblingMap}
        forfaits={forfaits}
        fraisInscription={fraisInscription}
        cotisationAdhesion={cotisationAdhesion}
        totalAdhesion={totalAdhesion}
        resetQuota={resetQuotaOnPay}
        setResetQuota={setResetQuotaOnPay}
      />

      <DepenseModal 
        isOpen={showDepenseForm}
        onClose={() => setShowDepenseForm(false)}
        editingId={editingDepenseId}
        depenseData={depenseData}
        setDepenseData={setDepenseData}
        onSubmit={handleDepenseSubmit}
      />

      <PricingModal 
        isOpen={showPricingModal}
        onClose={() => setShowPricingModal(false)}
        pricingFormData={pricingFormData}
        setPricingFormData={setPricingFormData}
        onSubmit={handleSavePricing}
      />
    </div>
  );
}
