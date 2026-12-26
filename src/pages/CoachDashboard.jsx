import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Waves,
  Users,
  CheckCircle2,
  Calendar,
  ShieldAlert,
  QrCode,
  Timer,
  BookOpen,
  Wallet,
  Clock,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { Card, Button, Badge, Tabs } from '../components/ui';
import PoolsideCoachMode from '../components/sports/PoolsideCoachMode';
import CoachSessionLogPanel from '../components/sports/CoachSessionLogPanel';
import CoachVacationsPanel from '../components/sports/CoachVacationsPanel';
import CoachProfileModal from '../components/coaches/CoachProfileModal';
import { computeCoachWorkload } from '../utils/coachProfileHelpers';
import { useAuth } from '../contexts/AuthContext';
import { useGroupes } from '../hooks/useGroupes';
import { useAthletes } from '../hooks/useAthletes';
import { useSchedule } from '../hooks/useSchedule';
import { supabase } from '../supabaseClient';
import { getMedicalStatus } from '../utils/athleteHelpers';
import {
  filterCoachGroups,
  filterAthletesByGroups,
  getTodayCoachSessions,
} from '../utils/coachHelpers';

const DAYS_LABEL = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export default function CoachDashboard() {
  const { user, role } = useAuth();
  const isEntraineur = role === 'entraineur';
  const { groupes } = useGroupes();
  const { athletes, fetchAthletes } = useAthletes();
  const { schedule } = useSchedule();

  const [showAllGroups, setShowAllGroups] = useState(false);
  const [activeTab, setActiveTab] = useState('bassin'); // 'bassin' | 'groupes' | 'cahier' | 'vacations'
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [presentTodaySet, setPresentTodaySet] = useState(new Set());
  const [myCoachFiche, setMyCoachFiche] = useState(null);
  const [showMyFiche, setShowMyFiche] = useState(false);

  useEffect(() => {
    fetchAthletes();
    if (user?.id) {
      supabase
        .from('entraineurs')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!error && data) setMyCoachFiche(data);
        })
        .catch(() => {});
    }
  }, [fetchAthletes, user?.id]);

  useEffect(() => {
    const loadToday = async () => {
      try {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const { data } = await supabase
          .from('presences')
          .select('athlete_id, statut')
          .gte('date_scan', start.toISOString());
        if (Array.isArray(data)) {
          setPresentTodaySet(
            new Set(data.filter((p) => !p.statut || p.statut === 'PRESENT').map((p) => p.athlete_id))
          );
        }
      } catch {}
    };
    loadToday();
  }, []);

  const assignedGroups = useMemo(
    () => filterCoachGroups(groupes, user?.id, { showAll: false, role: 'entraineur' }),
    [groupes, user?.id]
  );

  // Si un entraîneur n'a encore aucun groupe assigné, on bascule proprement en vue globale pour éviter un écran vide
  const effectiveShowAll = showAllGroups || !isEntraineur || assignedGroups.length === 0;

  const visibleGroups = useMemo(
    () => filterCoachGroups(groupes, user?.id, { showAll: effectiveShowAll, role }),
    [groupes, user?.id, effectiveShowAll, role]
  );

  useEffect(() => {
    if (visibleGroups.length > 0 && !visibleGroups.some((g) => String(g.id) === String(selectedGroupId))) {
      setSelectedGroupId(visibleGroups[0].id);
    }
  }, [visibleGroups, selectedGroupId]);

  const visibleAthletes = useMemo(
    () => (effectiveShowAll && !isEntraineur ? athletes : filterAthletesByGroups(athletes, visibleGroups)),
    [athletes, visibleGroups, effectiveShowAll, isEntraineur]
  );

  const todayDow = new Date().getDay();
  const todaySessions = useMemo(
    () => getTodayCoachSessions(schedule, todayDow, effectiveShowAll && !isEntraineur ? null : visibleGroups),
    [schedule, todayDow, effectiveShowAll, isEntraineur, visibleGroups]
  );

  const presentCount = useMemo(
    () => visibleAthletes.filter((a) => presentTodaySet.has(a.id)).length,
    [visibleAthletes, presentTodaySet]
  );

  const medicalAlertsCount = useMemo(
    () => visibleAthletes.filter((a) => getMedicalStatus(a).status !== 'VALIDE').length,
    [visibleAthletes]
  );

  const coachFirstName =
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Coach';

  return (
    <div className="pb-24 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-5">
      {/* En-tête compact terrain */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#06152e] via-[#0b254a] to-[#083a59] text-white p-5 sm:p-6 shadow-md">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-300/30 text-cyan-200 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
              <Waves size={12} /> Espace Entraîneur · {DAYS_LABEL[todayDow]}
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight m-0 text-white">
              Bonjour, {coachFirstName}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/80 m-0 mt-1">
              {effectiveShowAll
                ? `${visibleGroups.length} groupe(s) affiché(s) (mode complet / remplacement)`
                : `${visibleGroups.length} groupe(s) assigné(s) · ${visibleAthletes.length} nageur(s)`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myCoachFiche && (
              <button
                type="button"
                onClick={() => setShowMyFiche(true)}
                className="min-h-[42px] px-3.5 rounded-xl text-xs font-bold border bg-white/10 text-white border-white/25 hover:bg-white/20 transition cursor-pointer"
              >
                Ma Fiche Pro
              </button>
            )}
            {isEntraineur && assignedGroups.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllGroups((p) => !p)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  showAllGroups
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-white/10 text-white border-white/25 hover:bg-white/20'
                }`}
              >
                {showAllGroups ? 'Remplacement actif · Tout voir' : 'Mes groupes uniquement'}
              </button>
            )}
            <Link to="/scanner" className="no-underline">
              <Button variant="primary" className="min-h-[42px] bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black border-0">
                <QrCode size={16} /> Scanner QR
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* 4 KPIs terrain compacts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('groupes')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-3 hover:border-sky-400 transition cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Users size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{visibleAthletes.length}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Nageurs suivis</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bassin')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-3 hover:border-emerald-400 transition cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{presentCount}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Présents aujourd&apos;hui</div>
          </div>
        </button>

        <Link
          to="/planning"
          className="no-underline bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-3 hover:border-indigo-400 transition"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Calendar size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{todaySessions.length}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Séances du jour</div>
          </div>
        </Link>

        <Link
          to="/alertes"
          className="no-underline bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-3 hover:border-rose-400 transition"
        >
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldAlert size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-rose-600 dark:text-rose-400 tabular-nums">{medicalAlertsCount}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">Alertes médicales</div>
          </div>
        </Link>
      </div>

      {/* Bandeau séances du jour */}
      {todaySessions.length > 0 && (
        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 m-0 flex items-center gap-1.5">
              <Clock size={14} className="text-sky-500" /> Séances programmées — {DAYS_LABEL[todayDow]}
            </h2>
            <Link to="/planning" className="text-xs font-bold text-sky-600 dark:text-sky-400 no-underline inline-flex items-center gap-1">
              Tout le planning <ArrowRight size={13} />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {todaySessions.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                style={{ borderLeftWidth: '4px', borderLeftColor: s.color || '#0ea5e9' }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{s.groupName || 'Séance'}</div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{s.startTime} - {s.endTime}</span>
                    {s.poolLanes && <span className="inline-flex items-center gap-0.5 truncate"><MapPin size={10} /> {s.poolLanes}</span>}
                  </div>
                </div>
                {s.groupId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroupId(s.groupId);
                      setActiveTab('bassin');
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold border-0 cursor-pointer shrink-0"
                  >
                    Appel
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Onglets Espace Entraîneur */}
      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'bassin', label: 'Appel & Chrono', icon: Timer },
          { id: 'groupes', label: 'Mes Groupes', icon: Users, count: visibleGroups.length },
          { id: 'cahier', label: 'Cahier de Séances', icon: BookOpen },
          { id: 'vacations', label: 'Mes Vacations', icon: Wallet },
        ]}
      />

      {activeTab === 'bassin' && (
        <PoolsideCoachMode
          groupes={visibleGroups}
          athletes={visibleAthletes}
          selectedGroupId={selectedGroupId}
          setSelectedGroupId={setSelectedGroupId}
        />
      )}

      {activeTab === 'groupes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleGroups.length === 0 ? (
            <Card className="md:col-span-2 lg:col-span-3 p-8 text-center text-sm text-slate-500">
              Aucun groupe assigné à votre compte pour le moment.
            </Card>
          ) : (
            visibleGroups.map((g) => {
              const groupAths = filterAthletesByGroups(athletes, [g]);
              const medIssues = groupAths.filter((a) => getMedicalStatus(a).status !== 'VALIDE').length;
              return (
                <Card key={g.id} className="p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white m-0">{g.nom}</h3>
                      <Badge status="INFO">{groupAths.length} / {g.capacite_max || 20}</Badge>
                    </div>
                    {medIssues > 0 && (
                      <div className="text-[11px] font-semibold text-rose-500 mt-1.5 inline-flex items-center gap-1">
                        <ShieldAlert size={13} /> {medIssues} certificat(s) médical(aux) à vérifier
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1 min-h-[40px]"
                      onClick={() => {
                        setSelectedGroupId(g.id);
                        setActiveTab('bassin');
                      }}
                    >
                      Appel / Chrono
                    </Button>
                    <Link to="/performances" className="no-underline">
                      <Button variant="secondary" size="sm" className="min-h-[40px]">
                        ENF / Perfs
                      </Button>
                    </Link>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'cahier' && (
        <CoachSessionLogPanel groupes={visibleGroups} defaultGroupId={selectedGroupId} />
      )}

      {activeTab === 'vacations' && (
        <CoachVacationsPanel groupes={groupes} readOnly coachUserId={user?.id} />
      )}

      {myCoachFiche && (
        <CoachProfileModal
          isOpen={showMyFiche}
          coach={myCoachFiche}
          workload={computeCoachWorkload(myCoachFiche, { groupes, athletes })}
          onClose={() => setShowMyFiche(false)}
          readOnly
        />
      )}
    </div>
  );
}
