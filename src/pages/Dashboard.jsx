import React, { useState, useEffect } from 'react';
import { Copy, ShieldCheck, Plus, QrCode, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Skeleton } from '../components/ui';
import { dashboardService } from '../services';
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

export default function Dashboard() {
  const initialCached = dashboardService.getCachedDashboardOverview?.();

  const [stats, setStats] = useState(
    () =>
      initialCached || {
        total: 0,
        active: 0,
        suspended: 0,
        todayPresences: 0,
        expectedToday: 0,
        missingRevenue: 0,
        collectedRevenueMonth: 0,
        collectedRevenueSeason: 0,
        recoveryRate: 0,
        uninsuredCount: 0,
        absentTodayList: [],
        expiringSoon: [],
        expiredList: [],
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
        planningTomorrow: []
      }
  );

  const [loading, setLoading] = useState(!initialCached);

  const fetchDashboardData = async (forceRefresh = false) => {
    try {
      if (!dashboardService.getCachedDashboardOverview?.()) {
        setLoading(true);
      }
      const data = await dashboardService.getDashboardOverview({ forceRefresh });
      setStats(data);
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

  const handleCopyPublicLink = () => {
    const url = `${window.location.origin}/inscription`;
    navigator.clipboard.writeText(url);
    toast.success("Lien d'inscription copié ! 🔗", {
      icon: '📋',
      duration: 3000
    });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* 1. EN-TÊTE EXÉCUTIF */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-[11px] font-bold tracking-wider uppercase mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
            <span>Direction Générale & Supervision</span>
          </div>
          <div className="flex items-center gap-3">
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

        {/* Barre d'actions Desktop */}
        <div className="hidden md:flex flex-wrap items-center gap-2.5">
          <button 
            type="button"
            onClick={handleCopyPublicLink}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
          >
            <Copy size={14} /> Copier Lien Public
          </button>
          
          <Link to="/assurances" className="no-underline">
            <button 
              type="button"
              className="relative px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
              title={stats.uninsuredCount > 0 ? `${stats.uninsuredCount} assurance(s) expirée(s) ou manquante(s)` : 'Assurances à jour'}
            >
              <ShieldCheck size={14} className={stats.uninsuredCount > 0 ? 'text-rose-500' : 'text-emerald-500'} />
              <span>Assurances</span>
              {stats.uninsuredCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-black leading-tight">
                  {stats.uninsuredCount}
                </span>
              )}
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
          {stats.uninsuredCount > 0 && (
            <span className="absolute top-1.5 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
              {stats.uninsuredCount > 99 ? '99+' : stats.uninsuredCount}
            </span>
          )}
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
          {/* 2. LES 4 CARTES KPI */}
          <motion.div variants={itemVariants}>
            <DashboardKPIs stats={stats} />
          </motion.div>

          {/* 3. CENTRE D'ALERTES & PLANNING BASSIN */}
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

          {/* 5. TABLEAU DES ADHÉRENTS */}
          <motion.div variants={itemVariants}>
            <DashboardAthletesTable 
              athletes={stats.allAthletes} 
              groupStats={stats.groupCapacityStats} 
            />
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
