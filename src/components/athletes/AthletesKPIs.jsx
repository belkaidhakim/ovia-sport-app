import React from 'react';
import { Users, CreditCard, Zap, ShieldCheck } from 'lucide-react';

export default function AthletesKPIs({
  totalActifs,
  payeCount,
  enAttenteCount,
  autorisesAccessCount,
  essaiAccessCount,
  medicalPercent,
  isEntraineur = false
}) {
  return (
    <div className={`grid grid-cols-2 ${isEntraineur ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-2.5 sm:gap-4`}>
      {/* KPI 1: Effectif */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate mb-0">
            Effectif Total
          </p>
          <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 mb-0 leading-tight">
            {totalActifs} <span className="text-[11px] font-normal text-slate-500 hidden sm:inline">nageurs</span>
          </p>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
          <Users className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      </div>

      {/* KPI 2: Cotisations (Masqué pour l'entraîneur) */}
      {!isEntraineur && (
        <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate mb-0">
              Cotisations
            </p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 mb-0 leading-tight">
              {payeCount}/{totalActifs}
            </p>
            <span className="text-[10px] sm:text-xs font-semibold text-amber-600 dark:text-amber-400 block truncate">
              {enAttenteCount} att.
            </span>
          </div>
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
            <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
      )}

      {/* KPI 3: Smart Access */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate mb-0">
            Accès Bassin
          </p>
          <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 mb-0 leading-tight">
            {autorisesAccessCount}
          </p>
          <span className="text-[10px] sm:text-xs font-semibold text-blue-600 dark:text-blue-400 block truncate">
            {essaiAccessCount} essai
          </span>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
          <Zap className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      </div>

      {/* KPI 4: Dossiers Médicaux */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate mb-0">
            Médical OK
          </p>
          <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 mb-0 leading-tight">
            {medicalPercent}%
          </p>
          <span className="text-[10px] sm:text-xs font-normal text-slate-500 block truncate">Conformes</span>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
          <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      </div>
    </div>
  );
}
