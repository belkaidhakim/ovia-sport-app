import React, { useState, useEffect, useMemo } from 'react';
import { 
  Timer, Trophy, Users, Award, CheckCircle2, Waves, Search, ArrowUpRight, History, Calendar
} from 'lucide-react';
import { Card, Button, Badge, Skeleton, PageHeader } from '../components/ui';
import PoolsideCoachMode from '../components/sports/PoolsideCoachMode';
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

export default function SportsTracking() {
  const { athletes, loading: loadingAthletes, fetchAthletes } = useAthletes();
  const { groupes } = useGroupes();

  useEffect(() => {
    fetchAthletes();
    syncAllPerformancesFromCloud();
  }, [fetchAthletes]);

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
      window.location.reload();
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
          <Badge status="ACTIVE" style={{ fontSize: '0.8rem', padding: '6px 12px' }}>
            <Waves size={14} style={{ marginRight: '6px' }} /> Saison Sportive Active
          </Badge>
        }
      />

      {/* STATS RAPIDES */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Timer className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">{allPerformances.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Chronos officiels</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-lg sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight">{personalBests.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Records (PB)</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5 shadow-xs">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-lg sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 leading-tight">{groupes.length}</div>
            <div className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-tight">Paliers &amp; Groupes</div>
          </div>
        </div>
      </div>

      {/* SYSTÈME D'ONGLETS DU MODULE SPORTIF */}
      <div className="flex items-center gap-2 mb-6 border-b border-[var(--border-color)] pb-3 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('coach_bassin')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'coach_bassin'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
          }`}
          style={{ border: 'none' }}
        >
          <Waves size={16} />
          <span>Mode Coach Bassin</span>
        </button>

        <button
          onClick={() => setActiveTab('feuille_match')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'feuille_match'
              ? 'bg-[var(--accent-primary)] text-white shadow-md'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
          }`}
          style={{ border: 'none' }}
        >
          <Timer size={16} />
          <span>Feuille de Match</span>
        </button>

        <button
          onClick={() => setActiveTab('records')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'records'
              ? 'bg-[var(--accent-primary)] text-white shadow-md'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
          }`}
          style={{ border: 'none' }}
        >
          <Trophy size={16} />
          <span>Palmarès &amp; Records</span>
        </button>

        <button
          onClick={() => setActiveTab('historique')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'historique'
              ? 'bg-[var(--accent-primary)] text-white shadow-md'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
          }`}
          style={{ border: 'none' }}
        >
          <History size={16} />
          <span>Historique ({allPerformances.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('niveaux')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'niveaux'
              ? 'bg-[var(--accent-primary)] text-white shadow-md'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
          }`}
          style={{ border: 'none' }}
        >
          <Award size={16} />
          <span>Paliers &amp; Niveaux</span>
        </button>
      </div>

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
        <Card noPadding>
          {/* BARRE DE PARAMÉTRAGE DU TEST */}
          <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row gap-3 lg:items-end justify-between" style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--bg-tertiary)' }}>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
              <div className="min-w-0">
                <label className="text-[11px] font-bold text-muted uppercase block mb-1">Groupe / Équipe</label>
                <select 
                  className="form-select w-full sm:w-auto"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  {groupes.map(g => (
                    <option key={g.id} value={g.id}>{g.nom}</option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-bold text-muted uppercase block mb-1">Épreuve de Natation</label>
                <select 
                  className="form-select w-full sm:w-auto"
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                >
                  {SWIMMING_EVENTS.map(ev => (
                    <option key={ev.id} value={ev.id}>{ev.label}</option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-bold text-muted uppercase block mb-1">Bassin</label>
                <select 
                  className="form-select w-full sm:w-auto"
                  value={bassin}
                  onChange={(e) => setBassin(e.target.value)}
                >
                  <option value="25m">25m</option>
                  <option value="50m">50m</option>
                </select>
              </div>

              <div className="min-w-0">
                <label className="text-[11px] font-bold text-muted uppercase block mb-1">Date du test</label>
                <input 
                  type="date" 
                  className="form-input w-full sm:w-auto"
                  value={testDate}
                  onChange={(e) => setTestDate(e.target.value)}
                />
              </div>
            </div>

            <Button 
              variant="primary"
              onClick={handleSaveBatch}
              disabled={savingBatch || groupAthletes.length === 0}
              className="w-full lg:w-auto justify-center"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <CheckCircle2 size={16} /> Enregistrer la feuille de match
            </Button>
          </div>

          {/* TABLEAU FEUILLE DE MATCH */}
          {loadingAthletes ? (
            <div className="p-6 flex flex-col gap-3">
              <Skeleton height="40px" />
              <Skeleton height="40px" />
            </div>
          ) : groupAthletes.length === 0 ? (
            <div className="p-12 text-center text-muted">
              <Users size={32} className="mx-auto mb-2 opacity-30" />
              Aucun athlète dans ce groupe pour le moment.
            </div>
          ) : (
            <div className="table-responsive">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <th style={{ padding: '0.85rem 1rem' }}>Nageur</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Catégorie</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Record Actuel (PB)</th>
                    <th style={{ padding: '0.85rem 1rem', width: '220px' }}>Chrono du Jour (ex: 32.45)</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Notes / Ressenti</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Historique</th>
                  </tr>
                </thead>
                <tbody>
                  {groupAthletes.map(athlete => {
                    const swimCat = getSwimmingCategory(athlete);
                    
                    // Trouver le PB existant sur l'épreuve
                    const pbKey = `${athlete.id}_${selectedEventId}_${bassin}`;
                    const currentPB = personalBests.find(pb => `${pb.athlete.id}_${pb.event_id}_${pb.bassin || '25m'}` === pbKey);

                    return (
                      <tr key={athlete.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <strong style={{ color: 'var(--text-primary)' }}>{athlete.nom} {athlete.prenom}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{athlete.sexe || '-'}</div>
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          <span style={{ 
                            padding: '2px 8px', 
                            borderRadius: '6px', 
                            backgroundColor: swimCat.badgeBg, 
                            color: swimCat.color, 
                            fontSize: '0.72rem', 
                            fontWeight: 700 
                          }}>
                            {swimCat.label}
                          </span>
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          {currentPB ? (
                            <span style={{ fontWeight: 800, color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Trophy size={13} /> {currentPB.time_str || currentPB.chrono_str || formatSecondsToChrono(currentPB.seconds)}
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Premier test</span>
                          )}
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          <input 
                            type="text" 
                            placeholder="ex: 00:32.45" 
                            className="form-input"
                            style={{ fontFamily: 'monospace', fontWeight: 700, width: '100%', maxWidth: '170px' }}
                            value={batchTimes[athlete.id]?.timeStr || ''}
                            onChange={(e) => handleTimeChange(athlete.id, e.target.value)}
                          />
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          <input 
                            type="text" 
                            placeholder="Fréquence, virage..." 
                            className="form-input text-xs"
                            style={{ width: '100%', maxWidth: '220px' }}
                            value={batchTimes[athlete.id]?.notes || ''}
                            onChange={(e) => setBatchTimes(prev => ({
                              ...prev,
                              [athlete.id]: { ...prev[athlete.id], notes: e.target.value }
                            }))}
                          />
                        </td>

                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                          <Button 
                            variant="secondary"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', color: '#38bdf8' }}
                            onClick={() => setModalAthlete(athlete)}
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
            <div className="p-3.5 bg-[var(--bg-tertiary)] border-t border-[var(--border-color)]">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold text-muted uppercase flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-500" />
                  Derniers chronos enregistrés récemment ({Math.min(allPerformances.length, 5)}) :
                </span>
                <button 
                  type="button"
                  onClick={() => setActiveTab('historique')}
                  className="text-xs text-sky-400 hover:underline font-bold bg-transparent border-none cursor-pointer"
                >
                  Voir l'historique complet ({allPerformances.length}) →
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {allPerformances.slice(0, 5).map((p, i) => (
                  <div key={p.id || i} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/20 border border-white/5 text-xs">
                    <span className="font-bold text-[var(--text-primary)]">{p.athlete?.nom} {p.athlete?.prenom}</span>
                    <span className="text-sky-400 font-semibold">{p.event_label || SWIMMING_EVENTS.find(e => e.id === p.event_id)?.shortLabel || p.event_id}</span>
                    <span className="font-bold text-emerald-400">{p.time_str || p.chrono_str || formatSecondsToChrono(p.seconds)}</span>
                    <span className="text-[10px] text-muted">({p.bassin || '25m'})</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* CONTENU ONGLET 2 : PALMARÈS & RECORDS PERSONNELS */}
      {activeTab === 'records' && (
        <Card noPadding>
          <div className="p-4 flex justify-between items-center" style={{ borderBottom: '1px solid var(--border-color)' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)' }}>Tableau d'Honneur & Records Personnels</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Meilleures performances chronométrées par nage et par bassin.</p>
            </div>
            <div className="relative" style={{ minWidth: '220px' }}>
              <Search size={16} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                placeholder="Filtrer par nageur, épreuve..." 
                className="form-input" 
                style={{ paddingLeft: '2.2rem', fontSize: '0.85rem' }}
                value={recordSearch}
                onChange={(e) => setRecordSearch(e.target.value)}
              />
            </div>
          </div>

          {personalBests.length === 0 ? (
            <div className="p-12 text-center text-muted">
              <Trophy size={32} className="mx-auto mb-2 opacity-30" />
              Aucun record chronométré pour l'instant. Utilisez la Feuille de Match pour saisir les premiers temps !
            </div>
          ) : (
            <div className="table-responsive">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <th style={{ padding: '0.85rem 1rem' }}>Nageur</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Groupe</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Épreuve</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Bassin</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Record Personnel (PB)</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Date</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Détails</th>
                  </tr>
                </thead>
                <tbody>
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
                        <tr key={pb.id || index} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{pb.athlete.nom} {pb.athlete.prenom}</strong>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem' }}>
                            {pb.athlete.groupes?.nom || pb.athlete.groupe || '-'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span style={{ fontWeight: 600, color: '#38bdf8' }}>{evObj?.label || pb.event_id}</span>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <Badge status="ACTIVE" style={{ fontSize: '0.7rem' }}>{pb.bassin || '25m'}</Badge>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span style={{ fontSize: '1rem', fontWeight: 800, color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <Trophy size={14} /> {pb.time_str || pb.chrono_str || formatSecondsToChrono(pb.seconds)}
                            </span>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {pb.date_perf ? new Date(pb.date_perf).toLocaleDateString('fr-FR') : '-'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            <Button 
                              variant="secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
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
        <Card noPadding>
          <div className="p-4 flex flex-wrap gap-3 justify-between items-center" style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--bg-tertiary)' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <History size={18} style={{ color: '#38bdf8' }} /> Journal & Historique de tous les Chronos
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Consultez l'ensemble des {allPerformances.length} chrono(s) enregistrés, du plus récent au plus ancien.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative" style={{ minWidth: '220px' }}>
                <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input 
                  type="text" 
                  placeholder="Rechercher par nageur..." 
                  className="form-input" 
                  style={{ paddingLeft: '2.2rem', fontSize: '0.85rem' }}
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>

              <select 
                className="form-select text-xs" 
                value={historyEventFilter} 
                onChange={(e) => setHistoryEventFilter(e.target.value)}
                style={{ minWidth: '150px' }}
              >
                <option value="all">Toutes épreuves</option>
                {SWIMMING_EVENTS.map(ev => (
                  <option key={ev.id} value={ev.id}>{ev.label}</option>
                ))}
              </select>

              <select 
                className="form-select text-xs" 
                value={historyBassinFilter} 
                onChange={(e) => setHistoryBassinFilter(e.target.value)}
                style={{ minWidth: '110px' }}
              >
                <option value="all">Tous bassins</option>
                <option value="25m">Bassin 25m</option>
                <option value="50m">Bassin 50m</option>
              </select>
            </div>
          </div>

          {allPerformances.length === 0 ? (
            <div className="p-12 text-center text-muted">
              <Timer size={32} className="mx-auto mb-2 opacity-30" />
              Aucun chrono enregistré dans le club pour l'instant. Utilisez la Feuille de Match ou la Fiche d'un athlète pour enregistrer les temps !
            </div>
          ) : (
            <div className="table-responsive">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <th style={{ padding: '0.85rem 1rem' }}>Date</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Nageur</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Épreuve</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Bassin</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Chrono</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Contexte</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Observations</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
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
                        <tr key={perf.id || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem' }}>
                            <div className="flex items-center gap-1.5 text-muted">
                              <Calendar size={13} />
                              <span>{perf.date_perf ? new Date(perf.date_perf).toLocaleDateString('fr-FR') : '-'}</span>
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{perf.athlete?.nom} {perf.athlete?.prenom}</strong>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{perf.athlete?.groupes?.nom || perf.athlete?.groupe || '-'}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span style={{ fontWeight: 600, color: '#38bdf8' }}>{perf.event_label || evObj?.label || perf.event_id}</span>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <Badge status="ACTIVE" style={{ fontSize: '0.7rem' }}>{perf.bassin || '25m'}</Badge>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span style={{ fontSize: '1rem', fontWeight: 800, color: isCurrentPB ? '#10b981' : 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <Timer size={14} style={{ color: isCurrentPB ? '#10b981' : '#38bdf8' }} />
                              {perf.time_str || perf.chrono_str || formatSecondsToChrono(perf.seconds)}
                            </span>
                            {isCurrentPB && (
                              <span style={{ marginLeft: '6px', fontSize: '0.68rem', fontWeight: 700, padding: '2px 5px', borderRadius: '4px', backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                                PB
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {perf.contexte || 'Test Entraînement'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '200px' }}>
                            {perf.observations ? <span className="italic">{perf.observations}</span> : '-'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            {perf.athlete && (
                              <Button 
                                variant="secondary"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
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
          <Card className="p-5" style={{ backgroundColor: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.25)' }}>
            <h3 style={{ margin: '0 0 0.5rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Award size={20} style={{ color: 'var(--accent-secondary)' }} /> Grille d'Évaluation & Paliers Sportifs
            </h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '750px' }}>
              Suivez l'acquisition des compétences clés (Flottaison, Propulsion, Virages, 4 Nages). Lorsqu'un nageur valide l'ensemble des compétences de son palier, vous pouvez le promouvoir directement dans le groupe supérieur.
            </p>
          </Card>

          <Card noPadding>
            <div className="p-4" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)' }}>Nageurs en cours d'évaluation</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Validation des compétences et promotion de groupe en 1 clic.</p>
            </div>

            <div className="table-responsive">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <th style={{ padding: '0.85rem 1rem' }}>Nageur</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Niveau Actuel</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Compétences Clés</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Promotion de Palier</th>
                  </tr>
                </thead>
                <tbody>
                  {athletes.slice(0, 15).map(athlete => {
                    const currentGroupName = athlete.groupes?.nom || athlete.groupe || 'Initiation';
                    
                    // Trouver le groupe suivant dans la progression
                    let nextGroup = null;
                    if (currentGroupName.toLowerCase().includes('initiation')) {
                      nextGroup = groupes.find(g => g.nom.toLowerCase().includes('apprentissage'));
                    } else if (currentGroupName.toLowerCase().includes('apprentissage')) {
                      nextGroup = groupes.find(g => g.nom.toLowerCase().includes('entraînement') || g.nom.toLowerCase().includes('entrainement'));
                    }

                    return (
                      <tr key={athlete.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <strong style={{ color: 'var(--text-primary)' }}>{athlete.nom} {athlete.prenom}</strong>
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <span style={{ fontWeight: 700, color: '#38bdf8' }}>{currentGroupName}</span>
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <div className="flex flex-wrap gap-1.5">
                            <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 600 }}>
                              ✓ Flottaison
                            </span>
                            <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 600 }}>
                              ✓ Propulsion
                            </span>
                            <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', fontWeight: 600 }}>
                              ⏳ Virage
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                          {nextGroup ? (
                            <Button 
                              variant="secondary"
                              onClick={() => handlePromoteLevel(athlete.id, nextGroup.id, nextGroup.nom)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.78rem', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.35)' }}
                            >
                              <ArrowUpRight size={14} /> Passer en {nextGroup.nom}
                            </Button>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 700 }}>Groupe Élite Max</span>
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
