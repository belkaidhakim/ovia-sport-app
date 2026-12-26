import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { Card, Button, Skeleton, PageHeader, Modal, Field, Input, Select, Badge, EmptyState } from '../components/ui';
import { Users, Edit2, Plus, CalendarDays, Clock, Trash2, AlertTriangle, ScanLine } from 'lucide-react';
import toast from 'react-hot-toast';

const parseHoraires = (horairesText) => {
  if (!horairesText) return [];
  try {
    const parsed = JSON.parse(horairesText);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
};

const getTrainerDisplayName = (profile) => {
  if (!profile) return { name: 'Non assigné', initial: '?' };
  if (profile.nom && profile.prenom) {
    return { 
      name: `${profile.prenom} ${profile.nom}`, 
      initial: `${profile.prenom[0]}${profile.nom[0]}`.toUpperCase() 
    };
  }
  if (profile.email) {
    const username = profile.email.split('@')[0];
    const words = username
      .replace(/[._\d]+/g, ' ')
      .trim()
      .split(/\s+/);

    const formatted = words
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    let initial = 'E';
    if (words.length >= 2) {
      initial = (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
    } else if (words.length === 1 && words[0].length > 0) {
      initial = words[0].charAt(0).toUpperCase();
    }

    return { name: formatted || profile.email, initial };
  }
  return { name: 'Entraîneur', initial: 'E' };
};

const JOURS_SEMAINE = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export default function GroupsManagement() {
  const [groupes, setGroupes] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [formData, setFormData] = useState({
    nom: '',
    capacite_max: 20,
    entraineur_id: ''
  });
  
  // State structuré du planning
  const [planning, setPlanning] = useState([]);
  const [selectedJour, setSelectedJour] = useState('Dimanche');
  const [selectedHeure, setSelectedHeure] = useState('10:00');

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      
      const { data: groupesData, error: gError } = await supabase
        .from('groupes')
        .select(`*, profiles:entraineur_id (id, email), athletes (id)`)
        .order('nom');

      if (gError) throw gError;

      const { data: trainersData, error: tError } = await supabase
        .from('profiles')
        .select('id, email, role');

      if (tError) console.error("Error fetching trainers:", tError);

      setGroupes(groupesData || []);
      setTrainers(trainersData || []);
    } catch (error) {
      console.error('Error fetching groups data:', error);
      toast.error('Erreur lors du chargement des groupes: ' + (error.message || ''));
    } finally {
      setLoading(false);
    }
  }

  const handleOpenModal = (groupe = null) => {
    if (groupe) {
      setEditingGroup(groupe);
      setFormData({
        nom: groupe.nom || '',
        capacite_max: groupe.capacite_max || 20,
        entraineur_id: groupe.entraineur_id || ''
      });
      setPlanning(parseHoraires(groupe.horaires));
    } else {
      setEditingGroup(null);
      setFormData({
        nom: '',
        capacite_max: 20,
        entraineur_id: ''
      });
      setPlanning([]);
    }
    setIsModalOpen(true);
  };

  const addSeance = () => {
    if (!selectedJour || !selectedHeure) return;
    const exists = planning.some(s => s.jour === selectedJour && s.heure === selectedHeure);
    if (exists) {
      toast.error("Ce créneau existe déjà dans le planning");
      return;
    }
    setPlanning([...planning, { jour: selectedJour, heure: selectedHeure }]);
  };

  const removeSeance = (index) => {
    setPlanning(planning.filter((_, i) => i !== index));
  };

  const handleDeleteGroup = async (groupe) => {
    const inscrits = groupe.athletes ? groupe.athletes.length : 0;
    if (inscrits > 0) {
      const confirmDelete = window.confirm(
        `Ce groupe contient actuellement ${inscrits} athlète(s).\nSi vous le supprimez, ces athlètes ne seront plus assignés à ce groupe.\nVoulez-vous continuer ?`
      );
      if (!confirmDelete) return;
    } else {
      if (!window.confirm(`Voulez-vous vraiment supprimer le groupe "${groupe.nom}" ?`)) return;
    }

    try {
      setLoading(true);
      const { error } = await supabase.from('groupes').delete().eq('id', groupe.id);
      if (error) throw error;
      toast.success(`Groupe "${groupe.nom}" supprimé avec succès`);
      fetchData();
    } catch (err) {
      console.error("Erreur suppression groupe:", err);
      toast.error("Erreur lors de la suppression : " + err.message);
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        nom: formData.nom,
        capacite_max: parseInt(formData.capacite_max, 10),
        entraineur_id: formData.entraineur_id || null,
        horaires: JSON.stringify(planning)
      };

      if (editingGroup) {
        const { error } = await supabase
          .from('groupes')
          .update(payload)
          .eq('id', editingGroup.id);
        if (error) throw error;
        toast.success('Groupe mis à jour');
      } else {
        const { error } = await supabase
          .from('groupes')
          .insert([payload]);
        if (error) throw error;
        toast.success('Groupe créé');
      }

      setIsModalOpen(false);
      fetchData();
    } catch (error) {
      console.error('Error saving group:', error);
      toast.error('Erreur lors de l\'enregistrement du groupe');
    }
  };

  const totalInscritsGlobal = groupes.reduce((acc, g) => acc + (g.athletes ? g.athletes.length : 0), 0);
  const totalCapaciteGlobal = groupes.reduce((acc, g) => acc + (g.capacite_max || 20), 0);
  const tauxOccupationGlobal = totalCapaciteGlobal > 0 ? Math.min(100, Math.round((totalInscritsGlobal / totalCapaciteGlobal) * 100)) : 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        eyebrow="Encadrement & Pédagogie"
        eyebrowIcon={Users}
        title="Gestion des Groupes"
        subtitle="Configurez les catégories d'âge, les entraîneurs référents, les jauges de bassin et les créneaux hebdomadaires."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/entraineurs" className="no-underline">
              <Button variant="secondary">
                <Users size={16} /> Fiches Entraîneurs
              </Button>
            </Link>
            <Link to="/planning" className="no-underline">
              <Button variant="secondary">
                <CalendarDays size={16} /> Emploi du temps
              </Button>
            </Link>
            <Button variant="primary" onClick={() => handleOpenModal()}>
              <Plus size={16} /> Nouveau Groupe
            </Button>
          </div>
        }
      />

      {/* Cartes KPI d'Occupation des Bassins */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-primary-50 dark:bg-primary-500/12 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{groupes.length}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Groupes actifs</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ScanLine className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{totalInscritsGlobal}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Nageurs affectés</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-aqua-50 dark:bg-aqua-500/12 text-aqua-600 dark:text-aqua-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{totalCapaciteGlobal}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Capacité totale</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{tauxOccupationGlobal}%</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Remplissage global</div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          <Skeleton height="260px" />
          <Skeleton height="260px" />
          <Skeleton height="260px" />
        </div>
      ) : groupes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Aucun groupe configuré"
          description="Créez votre premier groupe pour organiser les créneaux et affecter les nageurs."
          action={
            <Button variant="primary" size="sm" onClick={() => handleOpenModal()}>
              <Plus size={15} /> Nouveau Groupe
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-stretch">
          {groupes.map(groupe => {
            const inscrits = groupe.athletes ? groupe.athletes.length : 0;
            const capacite = groupe.capacite_max || 20;
            const percentage = Math.min(100, Math.round((inscrits / capacite) * 100));
            const planningData = parseHoraires(groupe.horaires);
            const trainerInfo = getTrainerDisplayName(groupe.profiles);
            const hasTrainer = Boolean(groupe.profiles);

            let barCls = 'bg-gradient-to-r from-aqua-600 to-aqua-400';
            let statusCls = 'text-emerald-600 dark:text-emerald-400';
            let statusBadgeText = 'Places disponibles';

            if (percentage >= 100) {
              barCls = 'bg-rose-500';
              statusCls = 'text-rose-600 dark:text-rose-400';
              statusBadgeText = 'Groupe complet';
            } else if (percentage >= 80) {
              barCls = 'bg-amber-500';
              statusCls = 'text-amber-600 dark:text-amber-400';
              statusBadgeText = 'Quasiment complet';
            } else if (percentage >= 50) {
              barCls = 'bg-gradient-to-r from-primary-600 to-aqua-500';
              statusCls = 'text-primary-600 dark:text-primary-400';
              statusBadgeText = 'Remplissage régulier';
            }

            return (
              <Card
                key={groupe.id}
                className="flex flex-col justify-between h-full min-h-[250px] hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-soft transition-all"
              >
                <div className="flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    {/* Entête Carte avec Actions Rapides */}
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white tracking-tight m-0">
                        {groupe.nom}
                      </h2>

                      <div className="flex items-center gap-1.5">
                        <Link to={`/athletes?search=${encodeURIComponent(groupe.nom)}`} className="no-underline">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-50 dark:bg-primary-500/12 border border-primary-200/70 dark:border-primary-500/25 text-primary-700 dark:text-primary-300 text-xs font-semibold hover:bg-primary-100 dark:hover:bg-primary-500/20 transition tabular-nums">
                            <Users size={12} />
                            Voir ({inscrits})
                          </span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => handleOpenModal(groupe)}
                          className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 border-0 bg-transparent cursor-pointer transition"
                          title="Modifier le groupe"
                        >
                          <Edit2 size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(groupe)}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer transition"
                          title="Supprimer le groupe"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {!hasTrainer ? (
                        <Badge status="WARNING">
                          <AlertTriangle size={12} />
                          Entraîneur non assigné
                        </Badge>
                      ) : (
                        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
                          <div className="w-7 h-7 rounded-full bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-500/25 font-bold text-xs flex items-center justify-center shrink-0">
                            {trainerInfo.initial}
                          </div>
                          <span>
                            Entraîneur : <strong className="text-slate-900 dark:text-white font-semibold">{trainerInfo.name}</strong>
                          </span>
                        </div>
                      )}

                      <div className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-400">
                        <CalendarDays size={15} className="text-slate-400 shrink-0 mt-1" />
                        <div>
                          {planningData.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {planningData.map((s, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold tabular-nums"
                                >
                                  <Clock size={11} className="text-aqua-600 dark:text-aqua-400" />
                                  {s.jour} {s.heure}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Pas de planning défini</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section Remplissage façon ligne d'eau */}
                  <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex justify-between items-center text-xs sm:text-sm">
                      <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 font-medium">
                        <Users size={14} /> Remplissage
                      </span>
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className={`text-xs font-bold ${statusCls}`}>{percentage}%</span>
                        <span className="font-bold text-slate-900 dark:text-white">{inscrits} / {capacite}</span>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barCls}`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">Capacité : {capacite} athlètes</span>
                      <span className={`font-semibold ${statusCls}`}>{statusBadgeText}</span>
                    </div>

                    <div className="flex justify-between items-center pt-2.5 mt-1 border-t border-dashed border-slate-200/80 dark:border-slate-800 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Pointage d'entraînement</span>
                      <Link to="/scanner" target="_blank" rel="noopener noreferrer" className="no-underline">
                        <span className="text-aqua-600 dark:text-aqua-400 hover:underline font-semibold inline-flex items-center gap-1">
                          <ScanLine size={12} /> Faire l'appel →
                        </span>
                      </Link>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Edition / Création */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingGroup ? 'Modifier le groupe' : 'Nouveau groupe'}
        subtitle="Définissez la capacité, l'entraîneur référent et les créneaux."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Nom du groupe *" htmlFor="group-nom">
            <Input
              id="group-nom"
              type="text"
              required
              value={formData.nom}
              onChange={e => setFormData({ ...formData, nom: e.target.value })}
              placeholder="Ex: Poussins, Elite..."
            />
          </Field>

          <Field label="Capacité maximum" htmlFor="group-capacite">
            <Input
              id="group-capacite"
              type="number"
              required
              min="1"
              value={formData.capacite_max}
              onChange={e => setFormData({ ...formData, capacite_max: e.target.value })}
              className="tabular-nums"
            />
          </Field>

          <Field label="Entraîneur assigné" htmlFor="group-trainer">
            <Select
              id="group-trainer"
              value={formData.entraineur_id}
              onChange={e => setFormData({ ...formData, entraineur_id: e.target.value })}
            >
              <option value="">-- Aucun entraîneur assigné --</option>
              {trainers.map(t => {
                const info = getTrainerDisplayName(t);
                return (
                  <option key={t.id} value={t.id}>{info.name} ({t.email})</option>
                );
              })}
            </Select>
          </Field>

          <Field label="Planning d'entraînement">
            {planning.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {planning.map((seance, index) => (
                  <span
                    key={index}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-50 dark:bg-primary-500/12 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-500/25 text-xs font-semibold tabular-nums"
                  >
                    <Clock size={12} />
                    {seance.jour} {seance.heure}
                    <button
                      type="button"
                      onClick={() => removeSeance(index)}
                      className="bg-transparent border-0 text-rose-500 hover:text-rose-700 cursor-pointer p-0 pl-0.5 flex items-center"
                      aria-label="Retirer cette séance"
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
              <Select
                className="flex-1 min-w-[140px]"
                value={selectedJour}
                onChange={e => setSelectedJour(e.target.value)}
              >
                {JOURS_SEMAINE.map(j => (
                  <option key={j} value={j}>{j}</option>
                ))}
              </Select>
              <Input
                type="time"
                className="w-[120px] tabular-nums"
                value={selectedHeure}
                onChange={e => setSelectedHeure(e.target.value)}
              />
              <Button type="button" variant="secondary" onClick={addSeance} className="shrink-0">
                + Ajouter
              </Button>
            </div>
          </Field>

          <div className="flex gap-2 justify-end pt-2">
            <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
