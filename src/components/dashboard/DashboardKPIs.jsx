import React from 'react';
import { Users, ScanLine, Wallet, CreditCard } from 'lucide-react';
import { formatDA } from '../../utils/formatters';

export default function DashboardKPIs({ stats }) {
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

      {/* Carte 2 : Présences */}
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
            : `Sur ${stats.total} actifs`}
        </p>
      </div>

      {/* Carte 3 : Impayés */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
          <span className="text-[11px] sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
            Impayés
          </span>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="text-xl sm:text-3xl font-extrabold text-rose-600 dark:text-rose-400 leading-tight truncate">
          {formatDA(stats.missingRevenue)}
        </div>
        <p className="text-[11px] sm:text-xs text-rose-600/80 dark:text-rose-400/80 font-medium mt-1.5 sm:mt-2 mb-0 truncate">
          {stats.expiredList?.length || 0} suspendue(s)
        </p>
      </div>

      {/* Carte 4 : Cotisations à jour */}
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
          {stats.expiringSoon?.length || 0} échéance &lt; 7j
        </p>
      </div>
    </div>
  );
}
