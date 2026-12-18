import React from 'react';
import { Users, ScanLine, Wallet, CreditCard } from 'lucide-react';
import { formatDA } from '../../utils/formatters';

export default function DashboardKPIs({ stats }) {
  const blockedCount = Number(stats.suspended ?? stats.expiredList?.length ?? 0);
  const recoveryPct = Math.min(100, Math.max(0, Number(stats.recoveryRate || 0)));

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5 mb-6 sm:mb-8">
      {/* Carte 1 : Total Athlètes */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
          <span className="text-[11px] sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
            Total Athlètes
          </span>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-tight">
          {stats.total}
        </div>
        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 mb-0 truncate">
          Effectif saison active
        </p>
      </div>

      {/* Carte 2 : Présences Jour (dénominateur sur athlètes réellement actifs) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
          <span className="text-[11px] sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
            Présences Jour
          </span>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <ScanLine className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-tight">
          {stats.todayPresences} <span className="text-xs sm:text-lg font-semibold text-slate-500 hidden sm:inline">nageur(s)</span>
        </div>
        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 mb-0 truncate">
          {stats.expectedToday > 0
            ? `${stats.todayPresences}/${stats.expectedToday} attendus`
            : `Sur ${stats.active} actifs`}
        </p>
      </div>

      {/* Carte 3 : Recouvrement Financier (CA Encaissé, Taux % & Impayés) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
          <span className="text-[11px] sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
            CA Encaissé (Mois)
          </span>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-1.5">
          <div className="text-lg sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight truncate">
            {formatDA(stats.collectedRevenueMonth || 0)}
          </div>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
              recoveryPct >= 75
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : recoveryPct >= 45
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
            title="Taux de recouvrement du mois"
          >
            {recoveryPct}%
          </span>
        </div>
        <div className="w-full h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1.5">
          <div
            className={`h-full rounded-full transition-all ${
              recoveryPct >= 75 ? 'bg-emerald-500' : recoveryPct >= 45 ? 'bg-amber-500' : 'bg-rose-500'
            }`}
            style={{ width: `${recoveryPct}%` }}
          />
        </div>
        <p className="text-[10px] sm:text-xs text-rose-600/90 dark:text-rose-400/90 font-semibold mt-1.5 mb-0 truncate" title={`CA Saison : ${formatDA(stats.collectedRevenueSeason || 0)}`}>
          Impayés : {formatDA(stats.missingRevenue)} ({blockedCount} bloqué{blockedCount > 1 ? 's' : ''})
        </p>
      </div>

      {/* Carte 4 : Cotisations à jour (hors bloqués/expirés) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
          <span className="text-[11px] sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
            À Jour
          </span>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight">
          {stats.active}
        </div>
        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 mb-0 truncate">
          {stats.expiringSoon?.length || 0} échéance{(stats.expiringSoon?.length || 0) > 1 ? 's' : ''} &lt; 7j
        </p>
      </div>
    </div>
  );
}
