import React, { useState, useMemo, useEffect } from 'react';
import { 
  Archive, 
  RotateCcw, 
  Trash2, 
  Search, 
  Download, 
  Users, 
  CheckSquare, 
  Square, 
  AlertTriangle, 
  Eye, 
  X, 
  RefreshCw, 
  Layers, 
  MessageCircle 
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { downloadSafeCsv, toLocalDateKey } from '../utils/csvHelper';
import { Card, StatCard, Button, Skeleton, PageHeader, Badge, Input, Select, EmptyState, Modal } from '../components/ui';
import { useAthletes } from '../hooks/useAthletes';
import { useGroupes } from '../hooks/useGroupes';
import { formatName, calculateAge, formatWhatsAppPhone } from '../utils/formatters';

export default function ArchivesManagement() {
  const { 
    archivedAthletes, 
    loadingArchived, 
    fetchArchivedAthletes, 
    restoreAthlete, 
    bulkRestoreAthletes,
    deleteAthletePermanently,
    bulkDeleteAthletesPermanently
  } = useAthletes();

  const { groupes } = useGroupes();

  // Filtres et recherche
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('ALL');
  const [selectedSexe, setSelectedSexe] = useState('ALL');
  const [sortBy, setSortBy] = useState('date_desc');

  // Multi-sélection
  const [selectedIds, setSelectedIds] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Modals
  const [inspectAthlete, setInspectAthlete] = useState(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null); // athlete object or 'BULK'

  // Chargement initial
  useEffect(() => {
    fetchArchivedAthletes();
  }, [fetchArchivedAthletes]);

  // Filtrage et tri
  const filteredAthletes = useMemo(() => {
    let result = [...(archivedAthletes || [])];

    // Recherche texte
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(a => {
        const nom = (a.nom || '').toLowerCase();
        const prenom = (a.prenom || '').toLowerCase();
        const tel = (a.telephone || '').toLowerCase();
        const licence = (a.numero_licence || '').toLowerCase();
        const grp = (a.groupes?.nom || a.groupe || '').toLowerCase();
        return nom.includes(q) || prenom.includes(q) || tel.includes(q) || licence.includes(q) || grp.includes(q);
      });
    }

    // Filtre groupe
    if (selectedGroup !== 'ALL') {
      result = result.filter(a => (a.groupe_id === selectedGroup || a.groupe === selectedGroup || a.groupes?.nom === selectedGroup));
    }

    // Filtre sexe
    if (selectedSexe !== 'ALL') {
      result = result.filter(a => {
        const s = (a.sexe || '').toUpperCase();
        if (selectedSexe === 'M') return s === 'M' || s === 'MASCULIN' || s === 'HOMME';
        if (selectedSexe === 'F') return s === 'F' || s === 'FEMININ' || s === 'FEMME';
        return true;
      });
    }

    // Tri
    result.sort((a, b) => {
      if (sortBy === 'date_desc') {
        return new Date(b.date_inscription || 0) - new Date(a.date_inscription || 0);
      }
      if (sortBy === 'date_asc') {
        return new Date(a.date_inscription || 0) - new Date(b.date_inscription || 0);
      }
      if (sortBy === 'nom_asc') {
        return (a.nom || '').localeCompare(b.nom || '');
      }
      if (sortBy === 'nom_desc') {
        return (b.nom || '').localeCompare(a.nom || '');
      }
      return 0;
    });

    return result;
  }, [archivedAthletes, searchTerm, selectedGroup, selectedSexe, sortBy]);

  // Statistiques calculées
  const stats = useMemo(() => {
    const total = archivedAthletes.length;
    let hommes = 0;
    let femmes = 0;
    const groupsSet = new Set();

    archivedAthletes.forEach(a => {
      const s = (a.sexe || '').toUpperCase();
      if (s === 'M' || s === 'MASCULIN' || s === 'HOMME') hommes++;
      else if (s === 'F' || s === 'FEMININ' || s === 'FEMME') femmes++;

      const grp = a.groupes?.nom || a.groupe;
      if (grp) groupsSet.add(grp);
    });

    return {
      total,
      hommes,
      femmes,
      groupesCount: groupsSet.size
    };
  }, [archivedAthletes]);

  // Gestion de la sélection multiple
  const isAllSelected = filteredAthletes.length > 0 && filteredAthletes.every(a => selectedIds.includes(a.id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredAthletes.map(a => a.id));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Actions de restauration
  const handleRestoreOne = async (athlete) => {
    setIsProcessing(true);
    const success = await restoreAthlete(athlete.id);
    setIsProcessing(false);
    if (success) {
      setSelectedIds(prev => prev.filter(id => id !== athlete.id));
      if (inspectAthlete?.id === athlete.id) setInspectAthlete(null);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedIds.length === 0) return;
    setIsProcessing(true);
    const success = await bulkRestoreAthletes(selectedIds);
    setIsProcessing(false);
    if (success) {
      setSelectedIds([]);
    }
  };

  // Actions de suppression définitive
  const confirmDeleteAction = async () => {
    if (!deleteConfirmTarget) return;
    setIsProcessing(true);

    if (deleteConfirmTarget === 'BULK') {
      const success = await bulkDeleteAthletesPermanently(selectedIds);
      if (success) {
        setSelectedIds([]);
      }
    } else {
      const success = await deleteAthletePermanently(deleteConfirmTarget.id);
      if (success) {
        setSelectedIds(prev => prev.filter(id => id !== deleteConfirmTarget.id));
        if (inspectAthlete?.id === deleteConfirmTarget.id) setInspectAthlete(null);
      }
    }

    setIsProcessing(false);
    setDeleteConfirmTarget(null);
  };

  // Export CSV
  const handleExportCSV = () => {
    if (filteredAthletes.length === 0) {
      toast.error("Aucun enregistrement à exporter");
      return;
    }

    const dataToExport = filteredAthletes.map((a, index) => ({
      'N°': index + 1,
      'Nom': a.nom || '',
      'Prénom': a.prenom || '',
      'Sexe': a.sexe || '',
      'Groupe / Niveau': a.groupes?.nom || a.groupe || 'Non assigné',
      'Date de Naissance': a.date_naissance ? new Date(a.date_naissance).toLocaleDateString('fr-FR') : '',
      'Lieu de Naissance': a.lieu_naissance || '',
      'Âge': calculateAge(a.date_naissance) || '',
      'Téléphone': a.telephone || '',
      'Contact Urgence': a.contact_urgence || a.telephone_tuteur || '',
      'N° Licence': a.numero_licence || '',
      'Date Inscription': a.date_inscription ? new Date(a.date_inscription).toLocaleDateString('fr-FR') : '',
      'Statut': 'ARCHIVÉ / INACTIF'
    }));

    downloadSafeCsv(`archives_membres_ovia_sport_${toLocalDateKey(new Date())}.csv`, dataToExport);
    toast.success("Fichier CSV exporté avec succès !");
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* HEADER SECTION */}
      <PageHeader
        eyebrow="Conservation & Historique"
        eyebrowIcon={Archive}
        title="Archives & Anciens Membres"
        subtitle="Consultez, réactivez en un clic ou gérez la rétention des athlètes et adhérents inactifs du club."
        actions={
          <div className="flex items-center gap-2.5">
            <Button 
              variant="secondary"
              onClick={() => fetchArchivedAthletes()}
              disabled={loadingArchived}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            >
              <RefreshCw size={16} className={loadingArchived ? 'animate-spin' : ''} />
              <span>Actualiser</span>
            </Button>

            <Button
              variant="success"
              onClick={handleExportCSV}
              disabled={filteredAthletes.length === 0}
            >
              <Download size={16} />
              <span>Exporter CSV</span>
            </Button>
          </div>
        }
      />

      {/* STATS CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={<Archive size={20} />}
          iconBg="rgba(245, 158, 11, 0.14)"
          iconColor="#d97706"
          label="Total Archivés"
          value={loadingArchived ? '...' : stats.total}
          subtitle="Dossiers inactifs réactivables"
        />

        <StatCard
          icon={<Users size={20} />}
          iconBg="rgba(8, 145, 178, 0.14)"
          iconColor="#0891b2"
          label="Répartition Genre"
          value={loadingArchived ? '...' : `${stats.hommes} H / ${stats.femmes} F`}
          subtitle="Hommes et Femmes archivés"
        />

        <StatCard
          icon={<Layers size={20} />}
          iconBg="rgba(37, 99, 235, 0.12)"
          iconColor="#2563eb"
          label="Groupes Concernés"
          value={loadingArchived ? '...' : `${stats.groupesCount} groupe(s)`}
          subtitle="Historique des sections"
        />

        <StatCard
          icon={<RotateCcw size={20} />}
          iconBg="rgba(5, 150, 105, 0.14)"
          iconColor="#059669"
          label="Restauration"
          value="1 Clic"
          subtitle="Réactivation sans perte"
        />
      </div>

      {/* CONTROL & FILTER TOOLBAR */}
      <Card noPadding className="overflow-hidden">
        <div className="p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Barre de recherche */}
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <Input
              type="text"
              placeholder="Rechercher par nom, prénom, téléphone, groupe ou licence..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-10"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent border-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                aria-label="Effacer la recherche"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Filtres dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-auto min-w-[155px] min-h-[40px] text-xs"
            >
              <option value="ALL">Tous les groupes</option>
              {groupes.map(g => (
                <option key={g.id} value={g.nom}>{g.nom}</option>
              ))}
            </Select>

            <Select
              value={selectedSexe}
              onChange={(e) => setSelectedSexe(e.target.value)}
              className="w-auto min-w-[140px] min-h-[40px] text-xs"
            >
              <option value="ALL">Tous les genres</option>
              <option value="M">Masculin (Garçons)</option>
              <option value="F">Féminin (Filles)</option>
            </Select>

            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-auto min-w-[170px] min-h-[40px] text-xs"
            >
              <option value="date_desc">Inscription : Plus récent</option>
              <option value="date_asc">Inscription : Plus ancien</option>
              <option value="nom_asc">Nom : A à Z</option>
              <option value="nom_desc">Nom : Z à A</option>
            </Select>

            {(searchTerm || selectedGroup !== 'ALL' || selectedSexe !== 'ALL') && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedGroup('ALL');
                  setSelectedSexe('ALL');
                }}
              >
                Réinitialiser
              </Button>
            )}
          </div>
        </div>

        {/* BANDEAU D'ACTIONS MULTIPLES (BULK ACTIONS) */}
        <AnimatePresence>
          {selectedIds.length > 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden bg-primary-50/70 dark:bg-primary-500/10 border-y border-primary-200/80 dark:border-primary-500/25"
            >
              <div className="p-3 px-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-primary-700 dark:text-primary-300">
                  <CheckSquare size={18} />
                  <span className="text-sm font-bold tabular-nums">
                    {selectedIds.length} membre(s) sélectionné(s)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="success"
                    size="sm"
                    disabled={isProcessing}
                    onClick={handleBulkRestore}
                  >
                    <RotateCcw size={14} />
                    <span>Réactiver ({selectedIds.length})</span>
                  </Button>

                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isProcessing}
                    onClick={() => setDeleteConfirmTarget('BULK')}
                  >
                    <Trash2 size={14} />
                    <span>Supprimer</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedIds([])}
                  >
                    Annuler
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* TABLEAU PRINCIPAL */}
        {loadingArchived ? (
          <div className="p-6 flex flex-col gap-3">
            <Skeleton height="50px" />
            <Skeleton height="50px" />
            <Skeleton height="50px" />
            <Skeleton height="50px" />
          </div>
        ) : filteredAthletes.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Archive}
              title="Aucun membre dans les archives"
              description={
                searchTerm || selectedGroup !== 'ALL' || selectedSexe !== 'ALL'
                  ? 'Aucun résultat ne correspond à vos filtres. Essayez de réinitialiser vos critères.'
                  : 'Tous vos athlètes sont actuellement actifs. Les membres archivés apparaîtront automatiquement ici.'
              }
            />
          </div>
        ) : (
          <>
          {/* VUE CARTES NATIVES MOBILE / ANDROID (< md) */}
          <div className="md:hidden p-3 space-y-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between px-1 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 font-semibold cursor-pointer bg-transparent border-0 text-inherit p-0"
              >
                {isAllSelected ? <CheckSquare size={16} className="text-primary-600 dark:text-primary-400" /> : <Square size={16} />}
                <span>Tout sélectionner ({filteredAthletes.length})</span>
              </button>
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">{filteredAthletes.length} archivé(s)</span>
            </div>

            {filteredAthletes.map((athlete) => {
              const isSelected = selectedIds.includes(athlete.id);
              const nomComplet = formatName(athlete.nom, athlete.prenom);
              const initials = `${(athlete.prenom || '')[0] || ''}${(athlete.nom || '')[0] || ''}`.toUpperCase();
              const age = calculateAge(athlete.date_naissance);
              const whatsappPhone = formatWhatsAppPhone(athlete.telephone);

              return (
                <div
                  key={`arch-card-${athlete.id}`}
                  className={`p-3.5 rounded-2xl border space-y-3 transition-colors ${
                    isSelected
                      ? 'bg-primary-50/50 dark:bg-primary-500/10 border-primary-300 dark:border-primary-500/40'
                      : 'bg-white dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelectOne(athlete.id)}
                        className="bg-transparent border-0 cursor-pointer text-slate-400 p-0 shrink-0"
                      >
                        {isSelected ? <CheckSquare size={18} className="text-primary-600 dark:text-primary-400" /> : <Square size={18} />}
                      </button>
                      {(athlete.photo || athlete.photo_url) ? (
                        <img
                          src={athlete.photo || athlete.photo_url}
                          alt={nomComplet}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/30">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {nomComplet}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                          {age !== null && <span>{age} ans</span>}
                          {athlete.sexe && <span>• {athlete.sexe}</span>}
                          {athlete.numero_licence && <span>• Lic: {athlete.numero_licence}</span>}
                        </div>
                      </div>
                    </div>

                    <Badge status="WARNING">
                      <Archive size={11} /> Archivé
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Ancien Groupe</div>
                      <div className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {athlete.groupes?.nom || athlete.groupe || 'Non assigné'}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Contact</div>
                      {athlete.telephone ? (
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <a href={`tel:${athlete.telephone}`} className="font-semibold text-slate-900 dark:text-white truncate no-underline tabular-nums">
                            {athlete.telephone}
                          </a>
                          {whatsappPhone && (
                            <a
                              href={`https://wa.me/${whatsappPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0"
                            >
                              <MessageCircle size={13} />
                            </a>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Non renseigné</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRestoreOne(athlete)}
                      disabled={isProcessing}
                      className="flex-1 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
                    >
                      <RotateCcw size={14} /> Réactiver
                    </Button>
                    <button
                      type="button"
                      onClick={() => setInspectAthlete(athlete)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      title="Consulter le dossier"
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmTarget(athlete)}
                      disabled={isProcessing}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-rose-600 dark:text-rose-400 cursor-pointer"
                      title="Supprimer définitivement"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* VUE TABLEAU DESKTOP (>= md) */}
          <div className="hidden md:block overflow-x-auto border-t border-slate-100 dark:border-slate-800">
            <table className="w-full border-collapse text-left min-w-[780px]">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 w-10 text-center">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="bg-transparent border-0 cursor-pointer text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center mx-auto"
                    >
                      {isAllSelected ? <CheckSquare size={18} className="text-primary-600 dark:text-primary-400" /> : <Square size={18} />}
                    </button>
                  </th>
                  <th className="py-3 px-4">Membre Archivé</th>
                  <th className="py-3 px-4">Ancien Groupe</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Inscription</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredAthletes.map(athlete => {
                  const isSelected = selectedIds.includes(athlete.id);
                  const nomComplet = formatName(athlete.nom, athlete.prenom);
                  const initials = `${(athlete.prenom || '')[0] || ''}${(athlete.nom || '')[0] || ''}`.toUpperCase();
                  const age = calculateAge(athlete.date_naissance);
                  const whatsappPhone = formatWhatsAppPhone(athlete.telephone);

                  return (
                    <tr
                      key={athlete.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-primary-50/50 dark:bg-primary-500/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSelectOne(athlete.id)}
                          className="bg-transparent border-0 cursor-pointer text-slate-400 flex items-center mx-auto"
                        >
                          {isSelected ? <CheckSquare size={18} className="text-primary-600 dark:text-primary-400" /> : <Square size={18} />}
                        </button>
                      </td>

                      {/* Membre Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {(athlete.photo || athlete.photo_url) ? (
                            <img
                              src={athlete.photo || athlete.photo_url}
                              alt={nomComplet}
                              className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-500/30">
                              {initials}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900 dark:text-white">
                                {nomComplet}
                              </span>
                              {athlete.sexe && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                    athlete.sexe === 'F' || athlete.sexe === 'FEMININ'
                                      ? 'bg-pink-50 dark:bg-pink-500/15 text-pink-600 dark:text-pink-400'
                                      : 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400'
                                  }`}
                                >
                                  {athlete.sexe}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap tabular-nums">
                              {age !== null && <span>{age} ans</span>}
                              {athlete.date_naissance && (
                                <span>• Né(e) le {new Date(athlete.date_naissance).toLocaleDateString('fr-FR')}{athlete.lieu_naissance ? ` à ${athlete.lieu_naissance}` : ''}</span>
                              )}
                              {athlete.numero_licence && (
                                <span>• Lic: {athlete.numero_licence}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Groupe */}
                      <td className="py-3.5 px-4">
                        <Badge status="NEUTRAL">
                          {athlete.groupes?.nom || athlete.groupe || 'Non assigné'}
                        </Badge>
                      </td>

                      {/* Contact */}
                      <td className="py-3.5 px-4">
                        {athlete.telephone ? (
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-slate-800 dark:text-slate-200 tabular-nums">
                              {athlete.telephone}
                            </span>
                            {whatsappPhone && (
                              <a
                                href={`https://wa.me/${whatsappPhone}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Ouvrir WhatsApp"
                                className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition"
                              >
                                <MessageCircle size={13} />
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Non renseigné</span>
                        )}
                      </td>

                      {/* Date inscription */}
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {athlete.date_inscription
                          ? new Date(athlete.date_inscription).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                          : '-'}
                      </td>

                      {/* Statut accès */}
                      <td className="py-3.5 px-4">
                        <Badge status="WARNING">
                          <Archive size={11} />
                          Archivé
                        </Badge>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleRestoreOne(athlete)}
                            disabled={isProcessing}
                            title="Réactiver ce membre dans la liste active"
                            className="text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
                          >
                            <RotateCcw size={13} />
                            <span>Réactiver</span>
                          </Button>

                          <button
                            type="button"
                            onClick={() => setInspectAthlete(athlete)}
                            title="Consulter le dossier archivé"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer transition"
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmTarget(athlete)}
                            disabled={isProcessing}
                            title="Supprimer définitivement ce membre"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer transition"
                          >
                            <Trash2 size={14} />
                          </button>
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

        {/* FOOTER AVEC COMPTEUR */}
        <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          <span className="tabular-nums">
            Affichage de <strong className="text-slate-900 dark:text-white">{filteredAthletes.length}</strong> membre(s) archivé(s) sur {archivedAthletes.length} au total
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            Les membres archivés n'ont plus accès au Scanner QR et sont exclus des assurances actives.
          </span>
        </div>
      </Card>

      {/* MODAL 1 : CONSULTER LE DOSSIER ARCHIVÉ */}
      <Modal
        isOpen={Boolean(inspectAthlete)}
        onClose={() => setInspectAthlete(null)}
        title={inspectAthlete ? formatName(inspectAthlete.nom, inspectAthlete.prenom) : ''}
        subtitle="Dossier Archivé / Inactif"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInspectAthlete(null)}>
              Fermer
            </Button>
            <Button
              variant="success"
              onClick={() => inspectAthlete && handleRestoreOne(inspectAthlete)}
              disabled={isProcessing}
            >
              <RotateCcw size={15} />
              <span>Réactiver ce membre</span>
            </Button>
          </>
        }
      >
        {inspectAthlete && (
          <div className="space-y-3 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 grid grid-cols-2 gap-3.5">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Groupe d'origine</span>
                <strong className="text-slate-900 dark:text-white">{inspectAthlete.groupes?.nom || inspectAthlete.groupe || 'Non assigné'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Genre</span>
                <strong className="text-slate-900 dark:text-white">{inspectAthlete.sexe || 'Non renseigné'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Date &amp; Lieu de Naissance</span>
                <strong className="text-slate-900 dark:text-white">
                  {inspectAthlete.date_naissance ? new Date(inspectAthlete.date_naissance).toLocaleDateString('fr-FR') : 'Non renseigné'}
                  {inspectAthlete.lieu_naissance ? ` à ${inspectAthlete.lieu_naissance}` : ''}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Âge</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  {calculateAge(inspectAthlete.date_naissance) ? `${calculateAge(inspectAthlete.date_naissance)} ans` : '-'}
                </strong>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Téléphone principal</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">{inspectAthlete.telephone || 'Non renseigné'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Contact Urgence / Tuteur</span>
                <strong className="text-slate-900 dark:text-white">{inspectAthlete.contact_urgence || inspectAthlete.telephone_tuteur || 'Non renseigné'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Numéro de licence</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">{inspectAthlete.numero_licence || 'Non renseigné'}</strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block text-xs">Date d'inscription initiale</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  {inspectAthlete.date_inscription ? new Date(inspectAthlete.date_inscription).toLocaleDateString('fr-FR') : 'Non renseigné'}
                </strong>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 2 : CONFIRMATION SUPPRESSION DÉFINITIVE */}
      <Modal
        isOpen={Boolean(deleteConfirmTarget)}
        onClose={() => setDeleteConfirmTarget(null)}
        title="Suppression Définitive"
        subtitle="Action irréversible (Nettoyage de base)"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={isProcessing}
              onClick={() => setDeleteConfirmTarget(null)}
            >
              Annuler
            </Button>
            <Button
              variant="danger"
              disabled={isProcessing}
              onClick={confirmDeleteAction}
            >
              <Trash2 size={15} />
              <span>{isProcessing ? 'Suppression...' : 'Supprimer Définitivement'}</span>
            </Button>
          </>
        }
      >
        {deleteConfirmTarget && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <p className="m-0 leading-relaxed">
                {deleteConfirmTarget === 'BULK' ? (
                  <>Vous êtes sur le point de supprimer définitivement <strong className="text-slate-900 dark:text-white">{selectedIds.length} membre(s)</strong>.</>
                ) : (
                  <>Vous êtes sur le point de supprimer définitivement le dossier de <strong className="text-slate-900 dark:text-white">{formatName(deleteConfirmTarget.nom, deleteConfirmTarget.prenom)}</strong>.</>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              <strong>Attention :</strong> Toutes les données associées (cotisations passées, assurances, historique des passages au scanner et cartes d'accès) seront supprimées pour toujours.
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
