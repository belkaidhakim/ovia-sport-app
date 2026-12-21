import React, { useState, useEffect, useMemo } from 'react';
import { 
  Timer, Trophy, Users, Award, CheckCircle2, Waves, Search, ArrowUpRight, History, Calendar, Wallet
} from 'lucide-react';
import { Card, Button, Badge, Skeleton, PageHeader, Tabs, Input, Select, EmptyState } from '../components/ui';
import PoolsideCoachMode from '../components/sports/PoolsideCoachMode';
import CompetitionsPanel from '../components/sports/CompetitionsPanel';
import CoachVacationsPanel from '../components/sports/CoachVacationsPanel';
import { useAuth } from '../contexts/AuthContext';
import { useAthletes } from '../hooks/useAthletes';
import { useGroupes } from '../hooks/useGroupes';
import { 
  SWIMMING_EVENTS, 
  getSwimmingCategory,
  formatSecondsToChrono,
  parseTimeToSeconds,
  getAthleteStoredPerformances,
  saveAthleteStoredPerformances,
  syncAllPerformancesFromCloud,
  PERFORMANCES_STORAGE_PREFIX,
  LEGACY_STORAGE_PREFIX
} from '../utils/swimmingCategories';
import AthletePerformancesModal from '../components/AthletePerformancesModal';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';

const ENF_DEFAULT_SKILLS = [
  { code: 'FLOTTAISON', label: 'Flottaison' },
  { code: 'RESPIRATION', label: 'Respiration' },
  { code: 'PROPULSION', label: 'Propulsion' },
  { code: 'VIRAGE', label: 'Virage' },
  { code: 'QUATRE_NAGES', label: '4 Nages' },
];

export default function SportsTracking() {
  const { role } = useAuth();
  const canManageVacations = role === 'admin' || role === 'secretaire';
  const { athletes, loading: loadingAthletes, fetchAthletes } = useAthletes();
  const { groupes } = useGroupes();
  const [skillsMap, setSkillsMap] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ovia_athlete_skills_v1') || '{}');
    } catch {
      return {};
    }
  });
  const [skillSearch, setSkillSearch] = useState('');

  useEffect(() => {
    fetchAthletes();
    syncAllPerformancesFromCloud();
    supabase
      .from('athlete_skills')
      .select('athlete_id, skill_code, statut')
      .then(({ data, error }) => {
        if (!error && Array.isArray(data) && data.length > 0) {
          const next = {};
          data.forEach((row) => {
            if (!next[row.athlete_id]) next[row.athlete_id] = {};
            next[row.athlete_id][row.skill_code] = row.statut;
          });
          setSkillsMap(next);
          try { localStorage.setItem('ovia_athlete_skills_v1', JSON.stringify(next)); } catch {}
        }
      })
      .catch(() => {});
  }, [fetchAthletes]);

  const handleCycleSkill = async (athleteId, skillCode) => {
    const current = skillsMap[athleteId]?.[skillCode] || 'A_ACQUERIR';
    const nextStatus = current === 'A_ACQUERIR' ? 'EN_COURS' : current === 'EN_COURS' ? 'VALIDE' : 'A_ACQUERIR';
    const nextMap = {
      ...skillsMap,
      [athleteId]: {
        ...skillsMap[athleteId],
        [skillCode]: nextStatus,
      },
    };
    setSkillsMap(nextMap);
    try { localStorage.setItem('ovia_athlete_skills_v1', JSON.stringify(nextMap)); } catch {}
    try {
      const { error } = await supabase
        .from('athlete_skills')
        .upsert(
          { athlete_id: athleteId, skill_code: skillCode, statut: nextStatus, valide_at: new Date().toISOString() },
          { onConflict: 'athlete_id,skill_code' }
        );
      if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
        console.warn('athlete_skills upsert warning:', error.message);
      }
    } catch {}
  };

  const [activeTab, setActiveTab] = useState('feuille_match'); // 'feuille_match' | 'records' | 'historique' | 'niveaux'
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('50_NL');
  const [bassin, setBassin] = useState('25m');
  const [testDate, setTestDate] = useState(new Date().toISOString().split('T')[0]);
  
  // Saisie rapide : map { [athleteId]: { timeStr: '', rpe: '8', notes: '' } }
  const [batchTimes, setBatchTimes] = useState({});
  const [savingBatch, setSavingBatch] = useState(false);

  // Modale détaillée individuelle
  const [modalAthlete, setModalAthlete] = useState(null);

  // Recherche dans les records et l'historique
  const [recordSearch, setRecordSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyEventFilter, setHistoryEventFilter] = useState('all');
  const [historyBassinFilter, setHistoryBassinFilter] = useState('all');

  // Déclencheur réactif pour recharger les chronos dès qu'un ajout est fait
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setRefreshTrigger(t => t + 1);
    window.addEventListener('ovia_performances_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('ovia_performances_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  // Initialisation du groupe sélectionné
  useEffect(() => {
    if (groupes.length > 0 && !selectedGroupId) {
      setSelectedGroupId(groupes[0].id);
    }
  }, [groupes, selectedGroupId]);

  // Athlètes du groupe sélectionné (O(N) au lieu de O(N*M))
  const groupAthletes = useMemo(() => {
    if (!selectedGroupId) return [];
    const selectedGroupName = groupes.find(g => String(g.id) === String(selectedGroupId))?.nom;
    return athletes.filter(a =>
      String(a.groupe_id) === String(selectedGroupId) ||
      (selectedGroupName && a.groupes?.nom === selectedGroupName)
    );
  }, [athletes, selectedGroupId, groupes]);

  // Récupération de TOUS les chronos enregistrés (scan des athlètes + scan direct du localStorage)
  const allPerformances = useMemo(() => {
    const list = [];
    const seenPerfKeys = new Set();
    const athletesMap = new Map((athletes || []).map(a => [String(a.id), a]));

    // 1. Scan pour tous les athlètes chargés en mémoire
    (athletes || []).forEach(athlete => {
      const perfs = getAthleteStoredPerformances(athlete.id);
      perfs.forEach(p => {
        const perfKey = p.id || `${athlete.id}_${p.event_id}_${p.seconds}_${p.date_perf}`;
        if (!seenPerfKeys.has(perfKey)) {
          seenPerfKeys.add(perfKey);
          list.push({
            ...p,
            athlete,
            time_str: p.time_str || p.chrono_str || formatSecondsToChrono(p.seconds),
            chrono_str: p.chrono_str || p.time_str || formatSecondsToChrono(p.seconds)
          });
        }
      });
    });

    // 2. Scan direct de localStorage pour ne rater aucun chrono (même si athlète non chargé)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith(PERFORMANCES_STORAGE_PREFIX) || key.startsWith(LEGACY_STORAGE_PREFIX))) {
            const athleteId = key.replace(PERFORMANCES_STORAGE_PREFIX, '').replace(LEGACY_STORAGE_PREFIX, '');
            const matchedAthlete = athletesMap.get(String(athleteId)) || {
              id: athleteId,
              nom: 'Nageur',
              prenom: `#${athleteId.toString().slice(0, 5)}`,
              groupe: '-'
            };
            const perfs = getAthleteStoredPerformances(athleteId);
            perfs.forEach(p => {
              const perfKey = p.id || `${athleteId}_${p.event_id}_${p.seconds}_${p.date_perf}`;
              if (!seenPerfKeys.has(perfKey)) {
                seenPerfKeys.add(perfKey);
                list.push({
                  ...p,
                  athlete: matchedAthlete,
                  time_str: p.time_str || p.chrono_str || formatSecondsToChrono(p.seconds),
                  chrono_str: p.chrono_str || p.time_str || formatSecondsToChrono(p.seconds)
                });
              }
            });
          }
        }
      }
    } catch (e) {
      console.warn('Erreur scan local des performances:', e);
    }

    // Tri par date décroissante (les plus récents en premier)
    return list.sort((a, b) => new Date(b.date_perf || b.created_at || 0) - new Date(a.date_perf || a.created_at || 0));
  }, [athletes, refreshTrigger]);

  // Calcul des Records Personnels (PB) - un meilleur temps par athlète / épreuve / bassin
  const personalBests = useMemo(() => {
    const map = new Map();
    allPerformances.forEach(perf => {
      const athleteId = perf.athlete?.id || perf.athlete_id || 'unknown';
      const key = `${athleteId}_${perf.event_id}_${perf.bassin || '25m'}`;
      const existing = map.get(key);
      if (!existing || perf.seconds < existing.seconds) {
        map.set(key, perf);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.seconds - b.seconds);
  }, [allPerformances]);

  // Gestion de la saisie sur la feuille de match
  const handleTimeChange = (athleteId, value) => {
    setBatchTimes(prev => ({
      ...prev,
      [athleteId]: {
        ...prev[athleteId],
        timeStr: value
      }
    }));
  };

  // Enregistrement groupé de la feuille de match
  const handleSaveBatch = () => {
    const entriesToSave = Object.entries(batchTimes).filter(([_, data]) => data?.timeStr && data.timeStr.trim() !== '');

    if (entriesToSave.length === 0) {
      toast.error("Veuillez saisir au moins un chrono avant d'enregistrer.");
      return;
    }

    setSavingBatch(true);
    let count = 0;

    entriesToSave.forEach(([athleteId, data]) => {
      try {
        const sec = parseTimeToSeconds(data.timeStr);
        if (sec > 0) {
          const existing = getAthleteStoredPerformances(athleteId);
          const formattedChrono = formatSecondsToChrono(sec);
          const evObj = SWIMMING_EVENTS.find(e => e.id === selectedEventId);

          const newPerf = {
            id: `perf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            athlete_id: athleteId,
            event_id: selectedEventId,
            event_label: evObj?.label || selectedEventId,
            time_str: data.timeStr.trim(),
            chrono_str: formattedChrono,
            seconds: sec,
            date_perf: testDate,
            bassin,
            contexte: 'Test Entraînement',
            observations: data.notes || '',
            created_at: new Date().toISOString()
          };

          const updated = [newPerf, ...existing];
          saveAthleteStoredPerformances(athleteId, updated);
          count++;
        }
      } catch (err) {
        console.error("Erreur enregistrement chrono:", err);
      }
    });

    setSavingBatch(false);
    toast.success(`${count} chrono(s) enregistré(s) avec succès ! ⏱️`);
    setBatchTimes({});
    setRefreshTrigger(t => t + 1);
  };

  // Passage de niveau / Promotion de groupe
  const handlePromoteLevel = async (athleteId, nextGroupId, nextGroupName) => {
    if (!window.confirm(`Valider l'évaluation et promouvoir cet athlète dans le groupe « ${nextGroupName} » ?`)) return;

    try {
      const { error } = await supabase
        .from('athletes')
        .update({ groupe_id: nextGroupId, groupe: nextGroupName })
        .eq('id', athleteId);

      if (error) throw error;
      toast.success(`Félicitations ! L'athlète a validé son palier et passe en « ${nextGroupName} » 🏅`);
      await fetchAthletes(true);
    } catch (err) {
      console.error("Erreur promotion:", err);
      toast.error("Erreur lors de la mise à jour du groupe");
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* HEADER DU MODULE SPORTIF */}
      <PageHeader
        eyebrow="Pôle Performance & Natation"
        eyebrowIcon={Timer}
        title="Performances & Chronos"
        subtitle="Suivi chronométrique synchronisé dans le Cloud, feuilles de match collectives et passage de paliers FANA."
        actions={
          <Badge status="ACTIVE" dot className="px-3 py-1.5 text-xs">
            <Waves size={14} /> Saison Sportive Active
          </Badge>
        }
      />

      {/* STATS RAPIDES */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-aqua-50 dark:bg-aqua-500/12 text-aqua-600 dark:text-aqua-400 flex items-center justify-center shrink-0">
            <Timer className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{allPerformances.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Chronos officiels</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight tabular-nums">{personalBests.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Records (PB)</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-amber-50 dark:bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 leading-tight tabular-nums">{groupes.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Paliers &amp; Groupes</div>
          </div>
        </div>
      </div>

      {/* SYSTÈME D'ONGLETS DU MODULE SPORTIF */}
      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        className="w-full sm:w-auto"
        items={[
          { id: 'coach_bassin', label: 'Mode Coach Bassin', icon: Waves },
          { id: 'feuille_match', label: 'Feuille de Match', icon: Timer },
          { id: 'records', label: 'Palmarès & Records', icon: Trophy },
          { id: 'historique', label: 'Historique', icon: History, count: allPerformances.length },
          { id: 'niveaux', label: 'Paliers & Niveaux', icon: Award },
          { id: 'competitions', label: 'Compétitions', icon: Calendar },
          ...(canManageVacations ? [{ id: 'vacations', label: 'Vacations Coachs', icon: Wallet }] : []),
        ]}
      />

      {/* CONTENU ONGLET 0 : MODE COACH BORD DE BASSIN (APPEL TACTILE & CHRONO LIVE) */}
      {activeTab === 'coach_bassin' && (
        <PoolsideCoachMode
          groupes={groupes}
          athletes={athletes}
          selectedGroupId={selectedGroupId}
          setSelectedGroupId={setSelectedGroupId}
          onPerformancesSaved={() => setRefreshTrigger(t => t + 1)}
        />
      )}

      {/* CONTENU ONGLET 1 : FEUILLE DE MATCH COLLECTIVE */}
      {activeTab === 'feuille_match' && (
        <Card noPadding className="overflow-hidden">
          {/* BARRE DE PARAMÉTRAGE DU TEST */}
          <div className="p-4 flex flex-col lg:flex-row gap-3 lg:items-end justify-between border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2.5 sm:gap-3 w-full lg:w-auto">
              <div className="min-w-0">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Groupe / Équipe</label>
                <Select
                  className="w-full sm:w-auto min-w-[160px] min-h-[40px]"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  {groupes.map(g => (
                    <option key={g.id} value={g.id}>{g.nom}</option>
                  ))}
                </Select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Épreuve</label>
                <Select
                  className="w-full sm:w-auto min-w-[170px] min-h-[40px]"
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                >
                  {SWIMMING_EVENTS.map(ev => (
                    <option key={ev.id} value={ev.id}>{ev.label}</option>
                  ))}
                </Select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Bassin</label>
                <Select
                  className="w-full sm:w-auto min-w-[96px] min-h-[40px]"
                  value={bassin}
                  onChange={(e) => setBassin(e.target.value)}
                >
                  <option value="25m">25m</option>
                  <option value="50m">50m</option>
                </Select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">Date du test</label>
                <Input
                  type="date"
                  className="w-full sm:w-auto min-h-[40px] tabular-nums"
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                />
              </div>
            </div>

            <Button
              variant="primary"
              onClick={handleSaveBatch}
              disabled={savingBatch || groupAthletes.length === 0}
              className="w-full lg:w-auto"
            >
              <CheckCircle2 size={16} /> Enregistrer la feuille de match
            </Button>
          </div>

          {/* TABLEAU FEUILLE DE MATCH */}
          {loadingAthletes ? (
            <div className="p-6 flex flex-col gap-3">
              <Skeleton height="44px" />
              <Skeleton height="44px" />
            </div>
          ) : groupAthletes.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title="Aucun athlète dans ce groupe"
                description="Sélectionnez un autre groupe ou affectez des nageurs pour saisir les chronos."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[760px]">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nageur</th>
                    <th className="py-3 px-4">Catégorie</th>
                    <th className="py-3 px-4">Record Actuel (PB)</th>
                    <th className="py-3 px-4 w-[210px]">Chrono du Jour</th>
                    <th className="py-3 px-4">Notes / Ressenti</th>
                    <th className="py-3 px-4 text-right">Historique</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {groupAthletes.map(athlete => {
                    const swimCat = getSwimmingCategory(athlete);
                    const pbKey = `${athlete.id}_${selectedEventId}_${bassin}`;
                    const currentPB = personalBests.find(pb => `${pb.athlete.id}_${pb.event_id}_${pb.bassin || '25m'}` === pbKey);

                    return (
                      <tr key={athlete.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">{athlete.nom} {athlete.prenom}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{athlete.sexe || '-'}</div>
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold"
                            style={{ backgroundColor: swimCat.badgeBg, color: swimCat.color }}
                          >
                            {swimCat.label}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          {currentPB ? (
                            <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 tabular-nums">
                              <Trophy size={13} /> {currentPB.time_str || currentPB.chrono_str || formatSecondsToChrono(currentPB.seconds)}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500 italic">Premier test</span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <Input
                            type="text"
                            placeholder="ex: 00:32.45"
                            className="font-mono font-bold tabular-nums min-h-[38px] max-w-[170px]"
                            value={batchTimes[athlete.id]?.timeStr || ''}
                            onChange={(e) => handleTimeChange(athlete.id, e.target.value)}
                          />
                        </td>

                        <td className="py-3 px-4">
                          <Input
                            type="text"
                            placeholder="Fréquence, virage..."
                            className="text-xs min-h-[38px] max-w-[220px]"
                            value={batchTimes[athlete.id]?.notes || ''}
                            onChange={(e) => setBatchTimes(prev => ({
                              ...prev,
                              [athlete.id]: { ...prev[athlete.id], notes: e.target.value }
                            }))}
                          />
                        </td>

                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setModalAthlete(athlete)}
                            className="text-aqua-600 dark:text-aqua-400"
                          >
                            <Timer size={13} /> Fiche
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* APERÇU IMMÉDIAT DES DERNIERS CHRONOS ENREGISTRÉS */}
          {allPerformances.length > 0 && (
            <div className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex flex-wrap justify-between items-center gap-2 mb-2.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-500" />
                  Derniers chronos enregistrés ({Math.min(allPerformances.length, 5)})
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('historique')}
                  className="text-xs text-primary-600 dark:text-primary-400 hover:underline font-semibold bg-transparent border-0 cursor-pointer"
                >
                  Voir l'historique complet ({allPerformances.length}) →
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {allPerformances.slice(0, 5).map((p, i) => (
                  <div key={p.id || i} className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs shadow-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">{p.athlete?.nom} {p.athlete?.prenom}</span>
                    <span className="text-aqua-600 dark:text-aqua-400 font-semibold">{p.event_label || SWIMMING_EVENTS.find(e => e.id === p.event_id)?.shortLabel || p.event_id}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{p.time_str || p.chrono_str || formatSecondsToChrono(p.seconds)}</span>
                    <span className="text-[10px] text-slate-400">({p.bassin || '25m'})</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* CONTENU ONGLET 2 : PALMARÈS & RECORDS PERSONNELS */}
      {activeTab === 'records' && (
        <Card noPadding className="overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white m-0">Tableau d'Honneur &amp; Records Personnels</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">Meilleures performances chronométrées par nage et par bassin.</p>
            </div>
            <div className="relative min-w-[220px]">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <Input
                type="text"
                placeholder="Filtrer par nageur, épreuve..."
                className="pl-9 min-h-[38px]"
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
              />
            </div>
          </div>

          {personalBests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Trophy}
                title="Aucun record chronométré"
                description="Utilisez la Feuille de Match ou le Mode Coach Bassin pour saisir les premiers temps."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[720px]">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nageur</th>
                    <th className="py-3 px-4">Groupe</th>
                    <th className="py-3 px-4">Épreuve</th>
                    <th className="py-3 px-4">Bassin</th>
                    <th className="py-3 px-4">Record (PB)</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {personalBests
                    .filter(pb => {
                      const q = recordSearch.toLowerCase().trim();
                      if (!q) return true;
                      const name = `${pb.athlete.nom} ${pb.athlete.prenom}`.toLowerCase();
                      const ev = (SWIMMING_EVENTS.find(e => e.id === pb.event_id)?.label || '').toLowerCase();
                      return name.includes(q) || ev.includes(q);
                    })
                    .map((pb, index) => {
                      const evObj = SWIMMING_EVENTS.find(e => e.id === pb.event_id);
                      return (
                        <tr key={pb.id || index} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 text-sm font-semibold text-slate-900 dark:text-white">
                            {pb.athlete.nom} {pb.athlete.prenom}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                            {pb.athlete.groupes?.nom || pb.athlete.groupe || '-'}
                          </td>
                          <td className="py-3 px-4 text-sm font-semibold text-aqua-600 dark:text-aqua-400">
                            {evObj?.label || pb.event_id}
                          </td>
                          <td className="py-3 px-4">
                            <Badge status="INFO">{pb.bassin || '25m'}</Badge>
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5 tabular-nums">
                              <Trophy size={13} /> {pb.time_str || pb.chrono_str || formatSecondsToChrono(pb.seconds)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {pb.date_perf ? new Date(pb.date_perf).toLocaleDateString('fr-FR') : '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setModalAthlete(pb.athlete)}
                            >
                              Courbe
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* CONTENU ONGLET : HISTORIQUE DE TOUS LES CHRONOS */}
      {activeTab === 'historique' && (
        <Card noPadding className="overflow-hidden">
          <div className="p-4 flex flex-col lg:flex-row gap-3 justify-between lg:items-center border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0">
                <History size={17} className="text-aqua-600 dark:text-aqua-400" /> Journal des Chronos
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5 tabular-nums">
                {allPerformances.length} chrono(s) enregistrés, du plus récent au plus ancien.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <Input
                  type="text"
                  placeholder="Rechercher..."
                  className="pl-9 min-h-[38px]"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>

              <Select
                className="w-auto min-w-[150px] min-h-[38px] text-xs"
                value={historyEventFilter}
                onChange={(e) => setHistoryEventFilter(e.target.value)}
              >
                <option value="all">Toutes épreuves</option>
                {SWIMMING_EVENTS.map(ev => (
                  <option key={ev.id} value={ev.id}>{ev.label}</option>
                ))}
              </Select>

              <Select
                className="w-auto min-w-[115px] min-h-[38px] text-xs"
                value={historyBassinFilter}
                onChange={(e) => setHistoryBassinFilter(e.target.value)}
              >
                <option value="all">Tous bassins</option>
                <option value="25m">Bassin 25m</option>
                <option value="50m">Bassin 50m</option>
              </Select>
            </div>
          </div>

          {allPerformances.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Timer}
                title="Aucun chrono enregistré"
                description="Enregistrez des temps depuis la Feuille de Match ou la Fiche d'un athlète."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[820px]">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Nageur</th>
                    <th className="py-3 px-4">Épreuve</th>
                    <th className="py-3 px-4">Bassin</th>
                    <th className="py-3 px-4">Chrono</th>
                    <th className="py-3 px-4">Contexte</th>
                    <th className="py-3 px-4">Observations</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {allPerformances
                    .filter(perf => {
                      if (historyEventFilter !== 'all' && perf.event_id !== historyEventFilter) return false;
                      if (historyBassinFilter !== 'all' && (perf.bassin || '25m') !== historyBassinFilter) return false;
                      const q = historySearch.toLowerCase().trim();
                      if (!q) return true;
                      const name = `${perf.athlete?.nom || ''} ${perf.athlete?.prenom || ''}`.toLowerCase();
                      const obs = (perf.observations || '').toLowerCase();
                      const evLabel = (perf.event_label || SWIMMING_EVENTS.find(e => e.id === perf.event_id)?.label || '').toLowerCase();
                      return name.includes(q) || obs.includes(q) || evLabel.includes(q);
                    })
                    .map((perf, idx) => {
                      const evObj = SWIMMING_EVENTS.find(e => e.id === perf.event_id);
                      const athleteId = perf.athlete?.id || perf.athlete_id;
                      const isCurrentPB = personalBests.some(pb =>
                        (String(pb.athlete?.id) === String(athleteId) || String(pb.athlete_id) === String(athleteId)) &&
                        pb.event_id === perf.event_id &&
                        (pb.bassin || '25m') === (perf.bassin || '25m') &&
                        Math.abs(pb.seconds - perf.seconds) < 0.001
                      );

                      return (
                        <tr key={perf.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <Calendar size={13} />
                              <span>{perf.date_perf ? new Date(perf.date_perf).toLocaleDateString('fr-FR') : '-'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">{perf.athlete?.nom} {perf.athlete?.prenom}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{perf.athlete?.groupes?.nom || perf.athlete?.groupe || '-'}</div>
                          </td>
                          <td className="py-3 px-4 text-sm font-semibold text-aqua-600 dark:text-aqua-400">
                            {perf.event_label || evObj?.label || perf.event_id}
                          </td>
                          <td className="py-3 px-4">
                            <Badge status="INFO">{perf.bassin || '25m'}</Badge>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-sm font-extrabold inline-flex items-center gap-1 tabular-nums ${isCurrentPB ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
                                <Timer size={13} />
                                {perf.time_str || perf.chrono_str || formatSecondsToChrono(perf.seconds)}
                              </span>
                              {isCurrentPB && <Badge status="SUCCESS">PB</Badge>}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                            {perf.contexte || 'Test Entraînement'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-[200px]">
                            {perf.observations ? <span className="italic">{perf.observations}</span> : '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {perf.athlete && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setModalAthlete(perf.athlete)}
                              >
                                Fiche
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* CONTENU ONGLET 3 : PASSAGE DE PALIERS & NIVEAUX */}
      {activeTab === 'niveaux' && (
        <div className="flex flex-col gap-5">
          <Card className="bg-primary-50/40 dark:bg-primary-500/5 border-primary-200/70 dark:border-primary-500/20">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0 mb-1.5">
              <Award size={19} className="text-aqua-600 dark:text-aqua-400" /> Grille d'Évaluation &amp; Paliers Sportifs
            </h3>
            <p className="m-0 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
              Suivez l'acquisition des compétences clés (Flottaison, Propulsion, Virages, 4 Nages). Lorsqu'un nageur valide l'ensemble des compétences de son palier, vous pouvez le promouvoir directement dans le groupe supérieur.
            </p>
          </Card>

          <Card noPadding className="overflow-hidden">
            <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white m-0">Nageurs en cours d'évaluation ({athletes.length})</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">Cliquez sur une compétence pour alterner : À acquérir → En cours → Validé.</p>
              </div>
              <Input
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder="Rechercher un nageur..."
                className="w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[680px]">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Nageur</th>
                    <th className="py-3 px-4">Niveau Actuel</th>
                    <th className="py-3 px-4">Compétences Clés (ENF)</th>
                    <th className="py-3 px-4 text-right">Promotion de Palier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {athletes
                    .filter((a) => {
                      if (!skillSearch.trim()) return true;
                      const q = skillSearch.toLowerCase();
                      return `${a.nom || ''} ${a.prenom || ''}`.toLowerCase().includes(q);
                    })
                    .map(athlete => {
                    const currentGroupName = athlete.groupes?.nom || athlete.groupe || 'Initiation';
                    let nextGroup = null;
                    if (currentGroupName.toLowerCase().includes('initiation')) {
                      nextGroup = groupes.find(g => g.nom.toLowerCase().includes('apprentissage'));
                    } else if (currentGroupName.toLowerCase().includes('apprentissage')) {
                      nextGroup = groupes.find(g => g.nom.toLowerCase().includes('entraînement') || g.nom.toLowerCase().includes('entrainement'));
                    }
                    const athSkills = skillsMap[athlete.id] || {};

                    return (
                      <tr key={athlete.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 text-sm font-semibold text-slate-900 dark:text-white">
                          {athlete.nom} {athlete.prenom}
                        </td>
                        <td className="py-3 px-4 text-sm font-semibold text-aqua-600 dark:text-aqua-400">
                          {currentGroupName}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {ENF_DEFAULT_SKILLS.map((sk) => {
                              const st = athSkills[sk.code] || 'A_ACQUERIR';
                              const badgeStatus = st === 'VALIDE' ? 'SUCCESS' : st === 'EN_COURS' ? 'WARNING' : 'NEUTRAL';
                              const prefix = st === 'VALIDE' ? '✓ ' : st === 'EN_COURS' ? '⏳ ' : '○ ';
                              return (
                                <button
                                  key={sk.code}
                                  type="button"
                                  onClick={() => handleCycleSkill(athlete.id, sk.code)}
                                  className="bg-transparent border-0 p-0 cursor-pointer"
                                  title="Cliquer pour changer le statut"
                                >
                                  <Badge status={badgeStatus}>{prefix}{sk.label}</Badge>
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {nextGroup ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handlePromoteLevel(athlete.id, nextGroup.id, nextGroup.nom)}
                              className="text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
                            >
                              <ArrowUpRight size={14} /> Passer en {nextGroup.nom}
                            </Button>
                          ) : (
                            <Badge status="SUCCESS">Groupe Élite Max</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* CONTENU ONGLET COMPÉTITIONS / MEETINGS FANA */}
      {activeTab === 'competitions' && (
        <CompetitionsPanel athletes={athletes} />
      )}

      {/* CONTENU ONGLET RH : VACATIONS ENTRAÎNEURS */}
      {activeTab === 'vacations' && canManageVacations && (
        <CoachVacationsPanel groupes={groupes} />
      )}

      {/* MODALE INDIVIDUELLE DE PERFORMANCE / COURBE */}
      {modalAthlete && (
        <AthletePerformancesModal
          athlete={modalAthlete}
          onClose={() => {
            setModalAthlete(null);
            setRefreshTrigger(t => t + 1);
          }}
        />
      )}
    </div>
  );
}
