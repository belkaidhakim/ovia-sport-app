import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  UserCheck,
  Plus,
  Search,
  ShieldCheck,
  AlertTriangle,
  Wallet,
  Users,
  Eye,
  Edit2,
  MessageCircle,
  Download,
} from 'lucide-react';
import { Card, Button, Badge, PageHeader, Input, Select, EmptyState } from '../components/ui';
import CoachFormModal from '../components/coaches/CoachFormModal';
import CoachProfileModal from '../components/coaches/CoachProfileModal';
import { supabase } from '../supabaseClient';
import { useGroupes } from '../hooks/useGroupes';
import { useAthletes } from '../hooks/useAthletes';
import {
  COACH_STATUS_META,
  SPECIALITE_OPTIONS,
  evaluateCoachCompliance,
  computeCoachWorkload,
} from '../utils/coachProfileHelpers';
import { generateCoachProfilePDF } from '../utils/coachProfilePdfGenerator';
import { formatDA, formatWhatsAppPhone } from '../utils/formatters';
import { openWhatsAppChat } from '../utils/whatsappHelper';
import toast from 'react-hot-toast';

const LOCAL_COACHES_KEY = 'ovia_coaches_directory_v1';

export default function CoachesManagement() {
  const { groupes } = useGroupes();
  const { athletes, fetchAthletes } = useAthletes();

  const [coaches, setCoaches] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [vacations, setVacations] = useState([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [specFilter, setSpecFilter] = useState('ALL');
  const [complianceFilter, setComplianceFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCoach, setEditingCoach] = useState(null);
  const [saving, setSaving] = useState(false);
  const [selectedCoach, setSelectedCoach] = useState(null);

  const readLocal = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_COACHES_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [coachesRes, profilesRes, sessionsRes, vacRes] = await Promise.all([
        supabase.from('entraineurs').select('*').order('nom', { ascending: true }),
        supabase.from('profiles').select('id, email, role').order('email', { ascending: true }),
        supabase.from('seances_entrainement').select('coach_id, coach_nom, distance_metres, date_seance, theme, statut').limit(300),
        supabase.from('vacations_coachs').select('*').limit(500),
      ]);

      if (coachesRes.error?.code === '42P01' || coachesRes.error?.code === 'PGRST205') {
        setTableMissing(true);
        setCoaches(readLocal());
      } else if (!coachesRes.error && Array.isArray(coachesRes.data)) {
        setTableMissing(false);
        setCoaches(coachesRes.data);
      }

      if (!profilesRes.error && Array.isArray(profilesRes.data)) setProfiles(profilesRes.data);
      if (!sessionsRes.error && Array.isArray(sessionsRes.data)) setSessions(sessionsRes.data);
      if (!vacRes.error && Array.isArray(vacRes.data)) setVacations(vacRes.data);
    } catch (err) {
      console.warn('CoachesManagement load warning:', err);
      setCoaches(readLocal());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAthletes();
    loadAll();
  }, [fetchAthletes, loadAll]);

  const enrichedCoaches = useMemo(
    () =>
      coaches.map((coach) => ({
        coach,
        compliance: evaluateCoachCompliance(coach),
        workload: computeCoachWorkload(coach, { groupes, athletes, sessions, vacations }),
      })),
    [coaches, groupes, athletes, sessions, vacations]
  );

  const kpis = useMemo(() => {
    const activeCount = enrichedCoaches.filter((e) => e.coach.statut === 'ACTIF').length;
    const compliantCount = enrichedCoaches.filter((e) => e.compliance.status === 'CONFORME').length;
    const alertCount = enrichedCoaches.filter((e) => e.compliance.status !== 'CONFORME').length;
    const dueTotal = vacations
      .filter((v) => v.statut !== 'PAYE')
      .reduce((sum, v) => sum + Number(v.montant_total ?? Number(v.duree_heures || 0) * Number(v.taux_horaire || 0)), 0);
    const compliancePct = enrichedCoaches.length > 0 ? Math.round((compliantCount / enrichedCoaches.length) * 100) : 0;
    return { activeCount, compliancePct, alertCount, dueTotal };
  }, [enrichedCoaches, vacations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedCoaches.filter(({ coach, compliance }) => {
      if (statusFilter !== 'ALL' && coach.statut !== statusFilter) return false;
      if (specFilter !== 'ALL' && coach.specialite !== specFilter) return false;
      if (complianceFilter === 'CONFORME' && compliance.status !== 'CONFORME') return false;
      if (complianceFilter === 'ALERT' && compliance.status === 'CONFORME') return false;
      if (q) {
        const hay = `${coach.nom || ''} ${coach.prenom || ''} ${coach.telephone || ''} ${coach.numero_licence_fana || ''} ${coach.diplome_principal || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedCoaches, search, statusFilter, specFilter, complianceFilter]);

  const handleSaveCoach = async (payload) => {
    setSaving(true);
    try {
      if (tableMissing) {
        const row = {
          ...payload,
          id: editingCoach?.id || `local-coach-${Date.now()}`,
          updated_at: new Date().toISOString(),
        };
        const updated = editingCoach
          ? coaches.map((c) => (c.id === editingCoach.id ? row : c))
          : [row, ...coaches];
        setCoaches(updated);
        try { localStorage.setItem(LOCAL_COACHES_KEY, JSON.stringify(updated)); } catch {}
        toast.success('Fiche enregistrée en local (exécutez SQL v13 pour synchroniser)');
        setFormOpen(false);
        setEditingCoach(null);
        return;
      }

      if (editingCoach?.id && !String(editingCoach.id).startsWith('local-')) {
        const { data, error } = await supabase
          .from('entraineurs')
          .update(payload)
          .eq('id', editingCoach.id)
          .select()
          .single();
        if (error) throw error;
        setCoaches((prev) => prev.map((c) => (c.id === editingCoach.id ? data : c)));
        if (selectedCoach?.id === editingCoach.id) setSelectedCoach(data);
        toast.success('Fiche Entraîneur mise à jour !');
      } else {
        const { data, error } = await supabase
          .from('entraineurs')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        setCoaches((prev) => [data, ...prev]);
        toast.success('Fiche Entraîneur créée avec succès !');
      }
      setFormOpen(false);
      setEditingCoach(null);
    } catch (err) {
      toast.error('Erreur enregistrement : ' + (err?.message || 'inconnue'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCoach = async (coach) => {
    if (!coach?.id) return;
    if (!window.confirm(`Supprimer définitivement la fiche de ${coach.nom} ${coach.prenom} ?`)) return;
    try {
      if (tableMissing || String(coach.id).startsWith('local-')) {
        const updated = coaches.filter((c) => c.id !== coach.id);
        setCoaches(updated);
        try { localStorage.setItem(LOCAL_COACHES_KEY, JSON.stringify(updated)); } catch {}
      } else {
        const { error } = await supabase.from('entraineurs').delete().eq('id', coach.id);
        if (error) throw error;
        setCoaches((prev) => prev.filter((c) => c.id !== coach.id));
      }
      setSelectedCoach(null);
      toast.success('Fiche Entraîneur supprimée');
    } catch (err) {
      toast.error('Erreur suppression : ' + (err?.message || 'inconnue'));
    }
  };

  const selectedEnriched = selectedCoach
    ? enrichedCoaches.find((e) => e.coach.id === selectedCoach.id)
    : null;

  return (
    <div className="pb-24 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <PageHeader
        eyebrow="Encadrement & RH Natation"
        eyebrowIcon={UserCheck}
        title="Gestion des Entraîneurs"
        subtitle="Fiches complètes des coachs : diplômes FANA/DJS, sauvetage BNSSA, secourisme PSC1, contrats, groupes encadrés et vacations."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingCoach(null);
              setFormOpen(true);
            }}
          >
            <Plus size={16} /> Nouvel Entraîneur
          </Button>
        }
      />

      {tableMissing && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 font-semibold">
          Mode local actif : exécutez <code>supabase/v13_coaches_directory.sql</code> dans <strong>Supabase → SQL Editor</strong> pour activer la sauvegarde Cloud et l&apos;accès lecture seule de chaque coach à sa fiche.
        </div>
      )}

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Users size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{kpis.activeCount}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Coachs actifs</div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{kpis.compliancePct}%</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Conformité dossiers</div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-amber-600 dark:text-amber-400 tabular-nums">{kpis.alertCount}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Dossiers à compléter</div>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Wallet size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-black text-slate-900 dark:text-white tabular-nums truncate">{formatDA(kpis.dueTotal)}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Vacations à payer</div>
          </div>
        </Card>
      </div>

      {/* Filtres */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nom, téléphone, licence..."
              className="pl-9 w-full"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">Tous statuts</option>
            <option value="ACTIF">Actifs</option>
            <option value="EN_CONGE">En congé</option>
            <option value="INACTIF">Inactifs</option>
          </Select>
          <Select value={specFilter} onChange={(e) => setSpecFilter(e.target.value)}>
            <option value="ALL">Toutes spécialités</option>
            {SPECIALITE_OPTIONS.map((sp) => (
              <option key={sp} value={sp}>{sp}</option>
            ))}
          </Select>
          <Select value={complianceFilter} onChange={(e) => setComplianceFilter(e.target.value)}>
            <option value="ALL">Toute conformité</option>
            <option value="CONFORME">Conformes (100%)</option>
            <option value="ALERT">À régulariser</option>
          </Select>
        </div>
      </Card>

      {/* Grille des Fiches Entraîneurs */}
      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-400">Chargement des fiches entraîneurs...</Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={UserCheck}
            title="Aucune fiche entraîneur"
            description="Créez la fiche de vos entraîneurs pour suivre leurs diplômes FANA/DJS, recyclages BNSSA/secourisme, contrats et vacations."
            action={
              <Button variant="primary" onClick={() => { setEditingCoach(null); setFormOpen(true); }}>
                <Plus size={16} /> Ajouter un entraîneur
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(({ coach, compliance, workload }) => {
            const stMeta = COACH_STATUS_META[coach.statut] || COACH_STATUS_META.ACTIF;
            const waPhone = formatWhatsAppPhone(coach.telephone);
            const initials = `${(coach.prenom || '')[0] || ''}${(coach.nom || '')[0] || 'C'}`.toUpperCase();
            return (
              <Card key={coach.id} className="p-4 flex flex-col justify-between gap-3 hover:border-sky-400/60 transition">
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {coach.photo ? (
                      <img src={coach.photo} alt={coach.nom} className="w-12 h-12 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 font-black text-base flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate m-0">
                          {coach.nom} {coach.prenom}
                        </h3>
                        <Badge status={stMeta.badgeStatus}>{stMeta.label}</Badge>
                      </div>
                      <p className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 truncate m-0 mt-0.5">
                        {coach.specialite || 'Natation'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate m-0">
                        {coach.diplome_principal || 'Diplôme non renseigné'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge status={compliance.status === 'CONFORME' ? 'SUCCESS' : compliance.status === 'NON_CONFORME' ? 'DANGER' : 'WARNING'}>
                      {compliance.status === 'CONFORME' ? '✓ Conforme' : compliance.status === 'NON_CONFORME' ? 'Expiré !' : `${compliance.score}% dossier`}
                    </Badge>
                    <Badge status="NEUTRAL">{workload.groupsCount} grp</Badge>
                    <Badge status="NEUTRAL">{workload.athletesCount} nag.</Badge>
                    {workload.totalHours > 0 && <Badge status="INFO">{workload.totalHours} h</Badge>}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-1.5">
                  <Button type="button" variant="primary" size="sm" onClick={() => setSelectedCoach(coach)} className="flex-1">
                    <Eye size={14} /> Voir fiche
                  </Button>
                  <button
                    type="button"
                    onClick={() => { setEditingCoach(coach); setFormOpen(true); }}
                    className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border-0 cursor-pointer"
                    title="Modifier"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => generateCoachProfilePDF(coach, workload)}
                    className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-0 cursor-pointer"
                    title="Télécharger Fiche PDF"
                  >
                    <Download size={14} />
                  </button>
                  {waPhone && (
                    <button
                      type="button"
                      onClick={() => openWhatsAppChat(waPhone, `Bonjour Coach ${coach.prenom}, `)}
                      className="p-2 rounded-xl bg-[#25D366]/15 text-[#25D366] border-0 cursor-pointer"
                      title="WhatsApp"
                    >
                      <MessageCircle size={14} />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <CoachFormModal
        isOpen={formOpen}
        onClose={() => { setFormOpen(false); setEditingCoach(null); }}
        initialCoach={editingCoach}
        profiles={profiles}
        onSave={handleSaveCoach}
        saving={saving}
      />

      <CoachProfileModal
        isOpen={Boolean(selectedCoach)}
        coach={selectedEnriched?.coach || selectedCoach}
        workload={selectedEnriched?.workload}
        onClose={() => setSelectedCoach(null)}
        onEdit={(c) => { setSelectedCoach(null); setEditingCoach(c); setFormOpen(true); }}
        onDelete={handleDeleteCoach}
      />
    </div>
  );
}
