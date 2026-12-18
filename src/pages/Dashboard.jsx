import React, { useState, useEffect, useMemo } from 'react';
import {
  Copy,
  ShieldCheck,
  Plus,
  QrCode,
  CreditCard,
  Waves,
  Radio,
  Clock,
  UserCheck,
  ArrowRight
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Skeleton } from '../components/ui';
import { dashboardService } from '../services';
import { computeDashboardView } from '../services/dashboard.service';
import { hapticTap } from '../utils/nativeBridge';
import toast from 'react-hot-toast';

// Sous-composants modulaires du Dashboard
import DashboardKPIs from '../components/dashboard/DashboardKPIs';
import DashboardAlerts from '../components/dashboard/DashboardAlerts';
import DashboardPlanning from '../components/dashboard/DashboardPlanning';
import DashboardCharts from '../components/dashboard/DashboardCharts';
import DashboardAthletesTable from '../components/dashboard/DashboardAthletesTable';

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } }
};

const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }
};

const EMPTY_STATS = {
  total: 0,
  active: 0,
  suspended: 0,
  todayPresences: 0,
  expectedToday: 0,
  weeklyAttendanceRate: 0,
  weeklyTrendDelta: 0,
  missingRevenue: 0,
  collectedRevenueMonth: 0,
  collectedRevenueSeason: 0,
  recoveryRate: 0,
  uninsuredCount: 0,
  missingMedicalCount: 0,
  complianceIssuesCount: 0,
  pendingInscriptionsCount: 0,
  pendingInscriptionsList: [],
  nonCompliantAthleteIds: [],
  todayScannedIds: [],
  absentTodayList: [],
  expiringSoon: [],
  expiredList: [],
  blockedUnifiedAlerts: [],
  incompleteFiles: [],
  groupCapacityStats: [],
  groupSeries: [],
  totalCapacity: 0,
  totalEnrolled: 0,
  globalFillRate: 0,
  recent: [],
  allAthletes: [],
  dailyPresenceTrend: [],
  presenceTrends: { '7d': [], '30d': [], 'season': [] },
  planningToday: [],
  planningTomorrow: [],
  currentSession: null,
  nextSessionToday: null,
  availablePools: [],
  rawData: null,
};

export default function Dashboard() {
  const initialCached = dashboardService.getCachedDashboardOverview?.();

  const [baseStats, setBaseStats] = useState(() => initialCached || EMPTY_STATS);
  const [selectedPool, setSelectedPool] = useState('ALL');
  const [kpiFilter, setKpiFilter] = useState('ALL');
  const [loading, setLoading] = useState(!initialCached);

  const fetchDashboardData = async (forceRefresh = false) => {
    try {
      if (!dashboardService.getCachedDashboardOverview?.()) {
        setLoading(true);
      }
      const data = await dashboardService.getDashboardOverview({ forceRefresh });
      setBaseStats(data);
    } catch (err) {
      console.error('Erreur chargement dashboard:', err);
      toast.error('Erreur lors du chargement des statistiques du club.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(false);
  }, []);

  // Recalcul instantané (< 2ms) lorsque la direction change le filtre Bassin / Site
  const stats = useMemo(() => {
    if (!baseStats?.rawData || selectedPool === 'ALL') return baseStats || EMPTY_STATS;
    return computeDashboardView(baseStats.rawData, selectedPool) || baseStats;
  }, [baseStats, selectedPool]);

  const handleSelectKpiFilter = (nextFilter) => {
    hapticTap();
    setKpiFilter(nextFilter);
    if (nextFilter !== 'ALL') {
      const tableEl = document.getElementById('dashboard-athletes-table');
      if (tableEl) {
        setTimeout(() => tableEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    }
  };

  const handleCopyPublicLink = () => {
    const url = `${window.location.origin}/inscription`;
    navigator.clipboard.writeText(url);
    toast.success("Lien d'inscription copié ! 🔗", {
      icon: '📋',
      duration: 3000
    });
  };

  const availablePools = stats.availablePools || [];
  const activeSession = stats.currentSession || stats.nextSessionToday;
  const isLiveNow = Boolean(stats.currentSession);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* 1. EN-TÊTE EXÉCUTIF + SÉLECTEUR BASSIN / SITE */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-[11px] font-bold tracking-wider uppercase mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
            <span>Direction Générale &amp; Supervision</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-0">
              Tableau de bord de Gestion
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Inscriptions Ouvertes
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0 font-normal">
            Supervision, assiduité et recouvrement financier · Saison 2026 / 2027
          </p>
        </div>

        {/* Filtre Global par Bassin / Site + Actions Desktop */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <Waves size={14} className="text-sky-500 shrink-0" />
            <select
              aria-label="Filtrer par bassin ou site"
              value={selectedPool}
              onChange={(e) => {
                hapticTap();
                setSelectedPool(e.target.value);
              }}
              className="bg-transparent border-0 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer pr-1"
            >
              <option value="ALL" className="bg-white dark:bg-slate-900">Tous les bassins ({baseStats?.total || 0})</option>
              {availablePools.map((pool) => (
                <option key={pool} value={pool} className="bg-white dark:bg-slate-900">
                  {pool}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden md:flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPublicLink}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <Copy size={14} /> Copier Lien
            </button>

            <Link to="/assurances" className="no-underline">
              <button
                type="button"
                className="relative px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                title={stats.uninsuredCount > 0 ? `${stats.uninsuredCount} assurance(s) expirée(s) ou manquante(s)` : 'Assurances à jour'}
              >
                <ShieldCheck size={14} className={stats.uninsuredCount > 0 ? 'text-rose-500' : 'text-emerald-500'} />
                <span>Assurances</span>
                {stats.uninsuredCount > 0 ? (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-black leading-tight">
                    {stats.uninsuredCount}
                  </span>
                ) : null}
              </button>
            </Link>

            <Link to="/athletes/new" className="no-underline">
              <button
                type="button"
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-xs shadow-sky-600/20 transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Nouvel Athlète
              </button>
            </Link>
          </div>
        </div>
      </div>

      {/* BANDEAU DISCRET « SÉANCE EN COURS » / PROCHAINE SÉANCE AU BASSIN */}
      {!loading && activeSession ? (
        <div
          className={`rounded-2xl px-4 py-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isLiveNow
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : 'bg-sky-500/5 border-sky-500/20'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isLiveNow
                  ? 'bg-emerald-500/20 text-emerald-500'
                  : 'bg-sky-500/15 text-sky-500'
              }`}
            >
              <Radio size={18} className={isLiveNow ? 'animate-pulse' : ''} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                    isLiveNow
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-sky-500/20 text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {activeSession.isStartingSoon
                    ? 'Démarre bientôt'
                    : isLiveNow
                      ? 'Séance en cours'
                      : 'Prochaine séance aujourd’hui'}
                </span>
                <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {activeSession.groupName}
                </span>
                <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                  <Clock size={12} /> {activeSession.heure}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <UserCheck size={12} className="text-sky-500" /> Coach : <strong className="text-slate-700 dark:text-slate-200">{activeSession.coachName}</strong>
                </span>
                <span>· {activeSession.poolLanes}</span>
                <span>
                  · Présences direct : <strong className="text-emerald-600 dark:text-emerald-400">{activeSession.presentCount}/{activeSession.enrolledCount}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/performances"
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-sky-500 transition no-underline"
            >
              Appel Terrain
            </Link>
            <Link
              to="/scanner"
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1 transition no-underline shadow-xs"
            >
              <QrCode size={13} /> Scanner <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      ) : null}

      {/* DOCK D'ACTIONS RAPIDES ANDROID / MOBILE (4 TILES TACTILES 1-TAP) */}
      <div className="md:hidden grid grid-cols-4 gap-2 mb-5">
        <Link
          to="/scanner"
          onClick={() => hapticTap()}
          className="p-2.5 rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex flex-col items-center justify-center gap-1 shadow-md shadow-blue-600/25 active:scale-95 transition no-underline"
        >
          <QrCode size={18} />
          <span className="text-[10px] font-extrabold leading-tight">Scanner</span>
        </Link>

        <Link
          to="/athletes/new"
          onClick={() => hapticTap()}
          className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-white flex flex-col items-center justify-center gap-1 shadow-xs active:scale-95 transition no-underline"
        >
          <Plus size={18} className="text-sky-500" />
          <span className="text-[10px] font-extrabold leading-tight">+ Membre</span>
        </Link>

        <Link
          to="/finances"
          onClick={() => hapticTap()}
          className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-white flex flex-col items-center justify-center gap-1 shadow-xs active:scale-95 transition no-underline"
        >
          <CreditCard size={18} className="text-emerald-500" />
          <span className="text-[10px] font-extrabold leading-tight">Finances</span>
        </Link>

        <Link
          to="/assurances"
          onClick={() => hapticTap()}
          className="relative p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-white flex flex-col items-center justify-center gap-1 shadow-xs active:scale-95 transition no-underline"
        >
          <ShieldCheck size={18} className={stats.uninsuredCount > 0 ? 'text-rose-500' : 'text-indigo-500'} />
          <span className="text-[10px] font-extrabold leading-tight">Assurances</span>
          {stats.uninsuredCount > 0 ? (
            <span className="absolute top-1.5 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
              {stats.uninsuredCount > 99 ? '99+' : stats.uninsuredCount}
            </span>
          ) : null}
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-8">
          <Skeleton height="130px" className="rounded-2xl" />
          <Skeleton height="130px" className="rounded-2xl" />
          <Skeleton height="130px" className="rounded-2xl" />
          <Skeleton height="130px" className="rounded-2xl" />
        </div>
      ) : (
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
        >
          {/* 2. LES 4 CARTES KPI CLIQUABLES */}
          <motion.div variants={itemVariants}>
            <DashboardKPIs
              stats={stats}
              activeFilter={kpiFilter}
              onSelectFilter={handleSelectKpiFilter}
            />
          </motion.div>

          {/* 3. CENTRE D'ALERTES (4 ONGLETS D'URGENCE) & PLANNING BASSIN */}
          <motion.div variants={itemVariants} className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
            <DashboardAlerts stats={stats} />
            <DashboardPlanning
              planningToday={stats.planningToday}
              planningTomorrow={stats.planningTomorrow}
            />
          </motion.div>

          {/* 4. GRAPHIQUES D'ANALYSE (Assiduité & Jauges) */}
          <motion.div variants={itemVariants}>
            <DashboardCharts
              dailyPresenceTrend={stats.dailyPresenceTrend}
              presenceTrends={stats.presenceTrends}
              groupSeries={stats.groupSeries}
              groupCapacityStats={stats.groupCapacityStats}
              globalFillRate={stats.globalFillRate}
            />
          </motion.div>

          {/* 5. TABLEAU DES ADHÉRENTS (FILTRÉ PAR KPI + BASSIN) */}
          <motion.div variants={itemVariants}>
            <DashboardAthletesTable
              athletes={stats.allAthletes}
              groupStats={stats.groupCapacityStats}
              kpiFilter={kpiFilter}
              onClearKpiFilter={() => setKpiFilter('ALL')}
              nonCompliantIds={stats.nonCompliantAthleteIds}
              todayScannedIds={stats.todayScannedIds}
            />
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
