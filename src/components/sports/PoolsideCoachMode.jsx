import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Timer,
  Users,
  Trophy,
  Save,
  Waves,
  UserCheck,
  Flag
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { evaluateAthleteAccess, getMedicalStatus } from '../../utils/athleteHelpers';
import { ATTENDANCE_STATUSES } from '../../utils/coachHelpers';
import {
  SWIMMING_EVENTS,
  formatSecondsToChrono,
  getAthleteStoredPerformances,
  saveAthleteStoredPerformances
} from '../../utils/swimmingCategories';
import { hapticSuccess, hapticTap, acquireWakeLock, releaseWakeLock } from '../../utils/nativeBridge';
import { emitAthletesUpdated } from '../../hooks/useAthletes';

export default function PoolsideCoachMode({
  groupes = [],
  athletes = [],
  selectedGroupId,
  setSelectedGroupId,
  onPerformancesSaved
}) {
  const [coachTool, setCoachTool] = useState('attendance'); // 'attendance' | 'stopwatch'
  const [selectedEventId, setSelectedEventId] = useState(SWIMMING_EVENTS[0]?.id || '50_NL');
  const [bassin, setBassin] = useState('25m');

  // ── 1. Appel Rapide Tactile (Présences du jour + statuts ABSENT/EXCUSE/MALADE) ─
  const [presentTodayIds, setPresentTodayIds] = useState(new Set());
  const [todayStatusMap, setTodayStatusMap] = useState({});
  const [markingId, setMarkingId] = useState(null);

  useEffect(() => {
    const loadTodayPresences = async () => {
      try {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        let res = await supabase
          .from('presences')
          .select('athlete_id, statut')
          .gte('date_scan', startOfDay.toISOString());
        if (res.error && (res.error.code === '42703' || res.error.message?.includes('statut'))) {
          res = await supabase
            .from('presences')
            .select('athlete_id')
            .gte('date_scan', startOfDay.toISOString());
        }
        if (Array.isArray(res.data)) {
          const ids = new Set();
          const map = {};
          res.data.forEach((p) => {
            const st = p.statut || 'PRESENT';
            map[p.athlete_id] = st;
            if (st === 'PRESENT') ids.add(p.athlete_id);
          });
          setPresentTodayIds(ids);
          setTodayStatusMap(map);
        }
      } catch {}
    };
    loadTodayPresences();
  }, []);

  const groupAthletes = useMemo(() => {
    if (!selectedGroupId) return athletes;
    const grpObj = groupes.find(g => String(g.id) === String(selectedGroupId));
    return athletes.filter(a => {
      if (String(a.groupe_id) === String(selectedGroupId)) return true;
      if (grpObj && a.groupe && a.groupe.toLowerCase() === grpObj.nom?.toLowerCase()) return true;
      return false;
    });
  }, [athletes, groupes, selectedGroupId]);

  const handleRecordStatus = async (athlete, statut = 'PRESENT') => {
    if (!athlete?.id || markingId === athlete.id) return;
    if (todayStatusMap[athlete.id] === statut) {
      toast(`Déjà marqué « ${statut} » aujourd'hui`, { icon: 'ℹ️' });
      return;
    }

    if (statut === 'PRESENT') {
      const access = evaluateAthleteAccess(athlete);
      if (access.code === 'BLOQUE') {
        const proceed = window.confirm(
          `ATTENTION — ${athlete.prenom || ''} ${athlete.nom?.toUpperCase() || ''}\n` +
          `Accès bloqué : ${access.blockReason || access.label}.\n\n` +
          `Confirmer malgré tout la présence à la séance ?`
        );
        if (!proceed) {
          toast.error(`Pointage annulé (${access.sublabel || 'Accès bloqué'})`);
          return;
        }
      }
    }

    try {
      setMarkingId(athlete.id);
      let payload = {
        athlete_id: athlete.id,
        date_scan: new Date().toISOString(),
        statut,
      };
      let { error } = await supabase.from('presences').insert([payload]);
      if (error && (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('statut'))) {
        if (statut !== 'PRESENT') {
          toast.error('Exécutez le script SQL v10 pour enregistrer ABSENT / EXCUSÉ / MALADE.');
          return;
        }
        const retry = await supabase.from('presences').insert([{
          athlete_id: athlete.id,
          date_scan: payload.date_scan,
        }]);
        error = retry.error;
      }
      if (error) {
        if (error.code === '23505') {
          setTodayStatusMap(prev => ({ ...prev, [athlete.id]: statut }));
          if (statut === 'PRESENT') setPresentTodayIds(prev => new Set(prev).add(athlete.id));
          toast('Déjà pointé aujourd\'hui', { icon: '✅' });
          return;
        }
        throw error;
      }

      setTodayStatusMap(prev => ({ ...prev, [athlete.id]: statut }));
      if (statut === 'PRESENT') {
        setPresentTodayIds(prev => new Set(prev).add(athlete.id));
      }
      emitAthletesUpdated();
      hapticSuccess();
      const labelObj = ATTENDANCE_STATUSES.find(s => s.id === statut);
      toast.success(`${athlete.prenom} ${athlete.nom?.toUpperCase()} — ${labelObj?.label || statut} !`, { icon: statut === 'PRESENT' ? '🏊‍♂️' : '📝', duration: 1800 });
    } catch (err) {
      toast.error('Erreur pointage : ' + (err.message || 'Vérifiez la connexion'));
    } finally {
      setMarkingId(null);
    }
  };

  const handleToggleAttendance = (athlete) => handleRecordStatus(athlete, 'PRESENT');

  // ── 2. Chronomètre Multi-Nageurs en Direct (Live Stopwatch) ───────────────
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [capturedTimes, setCapturedTimes] = useState({}); // { [athleteId]: secondsNumber }
  const [savingChronos, setSavingChronos] = useState(false);
  const [savedPerfVersion, setSavedPerfVersion] = useState(0);

  const startTimestampRef = useRef(null);
  const accumulatedMsRef = useRef(0);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!isRunning) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      releaseWakeLock();
      return;
    }

    acquireWakeLock();
    startTimestampRef.current = performance.now();
    const tick = (now) => {
      const totalMs = accumulatedMsRef.current + (now - startTimestampRef.current);
      setElapsedMs(totalMs);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      releaseWakeLock();
    };
  }, [isRunning]);

  const handleStartPause = () => {
    hapticTap();
    if (isRunning) {
      if (startTimestampRef.current !== null) {
        accumulatedMsRef.current += performance.now() - startTimestampRef.current;
      }
      setIsRunning(false);
    } else {
      setIsRunning(true);
    }
  };

  const handleResetStopwatch = () => {
    hapticTap();
    setIsRunning(false);
    accumulatedMsRef.current = 0;
    startTimestampRef.current = null;
    setElapsedMs(0);
    setCapturedTimes({});
  };

  const handleCaptureSwimmer = (athleteId) => {
    const currentSeconds = Number((elapsedMs / 1000).toFixed(2));
    if (currentSeconds <= 0) {
      toast.error('Démarrez d\'abord le chronomètre (START) !');
      return;
    }
    hapticTap();
    setCapturedTimes(prev => ({
      ...prev,
      [athleteId]: currentSeconds
    }));
  };

  const handleSaveAllCaptured = () => {
    const entries = Object.entries(capturedTimes);
    if (entries.length === 0) {
      toast.error('Aucun temps capturé à enregistrer.');
      return;
    }

    setSavingChronos(true);
    try {
      const eventObj = SWIMMING_EVENTS.find(e => e.id === selectedEventId);
      const todayStr = new Date().toISOString().split('T')[0];

      entries.forEach(([athleteId, sec]) => {
        const existing = getAthleteStoredPerformances(athleteId);
        const newPerf = {
          id: `live-${Date.now()}-${athleteId.slice(0, 6)}`,
          athlete_id: athleteId,
          event_id: selectedEventId,
          event_label: eventObj?.label || selectedEventId,
          bassin,
          seconds: sec,
          chrono_str: formatSecondsToChrono(sec),
          time_str: formatSecondsToChrono(sec),
          date_perf: todayStr,
          notes: 'Chrono Live Bord de Bassin',
          created_at: new Date().toISOString()
        };
        saveAthleteStoredPerformances(athleteId, [newPerf, ...existing]);
      });

      toast.success(`${entries.length} chrono(s) enregistré(s) et synchronisé(s) dans le Cloud ! 🏆`, { duration: 4000 });
      setCapturedTimes({});
      setSavedPerfVersion(v => v + 1);
      if (onPerformancesSaved) onPerformancesSaved();
    } catch {
      toast.error('Erreur lors de la sauvegarde des chronos.');
    } finally {
      setSavingChronos(false);
    }
  };

  const presentCountInGroup = groupAthletes.filter(a => presentTodayIds.has(a.id)).length;
  const capturedCount = Object.keys(capturedTimes).length;

  const bestPrevSecByAthlete = useMemo(() => {
    const map = new Map();
    groupAthletes.forEach((ath) => {
      const prevPerfs = getAthleteStoredPerformances(ath.id).filter(p => p.event_id === selectedEventId);
      const best = prevPerfs.length > 0 ? Math.min(...prevPerfs.map(p => Number(p.seconds) || Infinity)) : null;
      map.set(ath.id, best);
    });
    return map;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupAthletes, selectedEventId, savedPerfVersion]);

  return (
    <div className="space-y-5">
      {/* Barre de Contrôle Tactile Bord de Bassin */}
      <div className="bg-slate-900 text-white rounded-3xl p-4 sm:p-5 border border-sky-500/30 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCoachTool('attendance')}
            className={`px-5 py-3 rounded-2xl text-sm font-extrabold flex items-center gap-2.5 transition cursor-pointer ${
              coachTool === 'attendance'
                ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <UserCheck className="w-5 h-5" />
            <span>Appel Tactile ({presentCountInGroup}/{groupAthletes.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setCoachTool('stopwatch')}
            className={`px-5 py-3 rounded-2xl text-sm font-extrabold flex items-center gap-2.5 transition cursor-pointer ${
              coachTool === 'stopwatch'
                ? 'bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/30'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Timer className="w-5 h-5" />
            <span>Chrono Live Multi-Nageurs</span>
          </button>
        </div>

        {/* Sélecteur de Groupe / Ligne d'eau */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-800/90 px-3 py-2 rounded-2xl border border-slate-700">
            <Waves className="w-4 h-4 text-sky-400 shrink-0" />
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="bg-transparent text-white text-sm font-bold outline-none cursor-pointer pr-2"
              aria-label="Sélectionner le groupe"
            >
              {groupes.map(g => (
                <option key={g.id} value={g.id} className="bg-slate-900 text-white">
                  {g.nom}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          SOUS-MODE 1 : APPEL RAPIDE TACTILE (MAINS HUMIDES / TABLETTE)
      ═══════════════════════════════════════════════════════════════════════ */}
      {coachTool === 'attendance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mb-0">
                Appel Rapide au Bord du Bassin
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-0">
                Touchez la carte d'un nageur (1 tap) pour enregistrer instantanément sa présence du jour dans la base.
              </p>
            </div>
            <div className="px-4 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-sm font-black">
              {presentCountInGroup} / {groupAthletes.length} Présents aujourd'hui
            </div>
          </div>

          {groupAthletes.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Aucun nageur affecté à ce groupe.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {groupAthletes.map(ath => {
                const currentStatus = todayStatusMap[ath.id] || null;
                const isPresent = currentStatus === 'PRESENT' || presentTodayIds.has(ath.id);
                const isBusy = markingId === ath.id;
                const medStatus = getMedicalStatus(ath);
                const cardCls = isPresent
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-950 dark:text-emerald-100 shadow-sm'
                  : currentStatus === 'ABSENT'
                  ? 'bg-rose-500/10 border-rose-500/60 text-slate-900 dark:text-white'
                  : currentStatus === 'EXCUSE'
                  ? 'bg-amber-500/10 border-amber-500/60 text-slate-900 dark:text-white'
                  : currentStatus === 'MALADE'
                  ? 'bg-sky-500/10 border-sky-500/60 text-slate-900 dark:text-white'
                  : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-sky-500 text-slate-900 dark:text-white';
                return (
                  <div
                    key={ath.id}
                    className={`rounded-2xl border-2 p-3.5 flex flex-col gap-2.5 transition ${cardCls}`}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleAttendance(ath)}
                      className="w-full text-left flex items-center justify-between gap-3 bg-transparent border-0 p-0 cursor-pointer active:scale-[0.98]"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-black truncate flex items-center gap-1.5">
                          <span className="truncate">{ath.nom?.toUpperCase()} {ath.prenom}</span>
                          {medStatus.status !== 'VALIDE' && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-rose-500/15 text-rose-600 dark:text-rose-400 shrink-0"
                              title={medStatus.label}
                            >
                              Med!
                            </span>
                          )}
                        </div>
                        <div className={`text-xs font-semibold mt-0.5 ${isPresent ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                          {isPresent
                            ? 'Présence validée ✓'
                            : currentStatus
                            ? `Marqué : ${ATTENDANCE_STATUSES.find(s => s.id === currentStatus)?.label || currentStatus}`
                            : 'Toucher pour pointer présent'}
                        </div>
                      </div>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isPresent
                          ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}>
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    </button>
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                      {ATTENDANCE_STATUSES.filter((st) => st.id !== 'PRESENT').map((st) => {
                        const active = currentStatus === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRecordStatus(ath, st.id)}
                            className={`min-h-[30px] rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                              active
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                                : 'bg-white/70 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          SOUS-MODE 2 : CHRONOMÈTRE MULTI-NAGEURS EN DIRECT (LIVE STOPWATCH)
      ═══════════════════════════════════════════════════════════════════════ */}
      {coachTool === 'stopwatch' && (
        <div className="space-y-5">
          {/* Console Chronomètre Géant */}
          <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-sky-950 text-white rounded-3xl p-6 sm:p-8 border border-sky-500/30 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white outline-none cursor-pointer"
                >
                  {SWIMMING_EVENTS.map(ev => (
                    <option key={ev.id} value={ev.id}>{ev.label}</option>
                  ))}
                </select>

                <select
                  value={bassin}
                  onChange={(e) => setBassin(e.target.value)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm font-bold text-white outline-none cursor-pointer"
                >
                  <option value="25m">Bassin 25m</option>
                  <option value="50m">Bassin 50m</option>
                </select>
              </div>

              {capturedCount > 0 && (
                <button
                  type="button"
                  disabled={savingChronos}
                  onClick={handleSaveAllCaptured}
                  className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center gap-2 shadow-lg shadow-emerald-500/30 transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Enregistrer {capturedCount} chrono(s) dans le Cloud</span>
                </button>
              )}
            </div>

            {/* Affichage Digital Géant */}
            <div className="text-center py-4">
              <div className="font-mono text-5xl sm:text-7xl font-black tracking-tight text-sky-400 drop-shadow">
                {formatSecondsToChrono(elapsedMs / 1000)}
              </div>
              <p className="text-xs text-slate-400 mt-2 mb-0">
                Lancez le départ puis touchez la carte de chaque nageur au moment de la touche au mur
              </p>
            </div>

            {/* Gros Boutons de Commande Tactiles */}
            <div className="flex flex-wrap items-center justify-center gap-4 mt-6">
              <button
                type="button"
                onClick={handleStartPause}
                className={`min-w-[180px] py-4 px-8 rounded-2xl font-black text-base flex items-center justify-center gap-3 transition active:scale-95 cursor-pointer shadow-xl ${
                  isRunning
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/30'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/30'
                }`}
              >
                {isRunning ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
                <span>{isRunning ? 'PAUSE' : elapsedMs > 0 ? 'REPRENDRE' : 'DÉPART (START)'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetStopwatch}
                className="py-4 px-6 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm flex items-center gap-2 border border-slate-700 transition active:scale-95 cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>Réinitialiser</span>
              </button>
            </div>
          </div>

          {/* Grille des Nageurs à Chronométrer (Boutons Tactiles Touche au Mur) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {groupAthletes.map(ath => {
              const capturedSec = capturedTimes[ath.id];
              const bestPrevSec = bestPrevSecByAthlete.get(ath.id) ?? null;
              const isNewPB = capturedSec && (bestPrevSec === null || capturedSec < bestPrevSec);

              return (
                <button
                  key={`sw-${ath.id}`}
                  type="button"
                  onClick={() => handleCaptureSwimmer(ath.id)}
                  className={`min-h-[88px] p-4 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition active:scale-[0.97] cursor-pointer ${
                    capturedSec
                      ? 'bg-sky-500/15 border-sky-500 text-slate-900 dark:text-white shadow-md'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-sky-500 text-slate-900 dark:text-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">
                      {ath.nom?.toUpperCase()} {ath.prenom}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {bestPrevSec && bestPrevSec !== Infinity
                        ? `Record PB : ${formatSecondsToChrono(bestPrevSec)}`
                        : 'Aucun record sur cette nage'}
                    </div>
                    {isNewPB && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-600 dark:text-amber-400">
                        <Trophy className="w-3 h-3" /> NOUVEAU PB !
                      </span>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    {capturedSec ? (
                      <div className="px-3.5 py-2 rounded-xl bg-sky-600 text-white font-mono text-base font-black shadow-sm">
                        {formatSecondsToChrono(capturedSec)}
                      </div>
                    ) : (
                      <div className="px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5">
                        <Flag className="w-4 h-4 text-sky-400" />
                        <span>STOP</span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

