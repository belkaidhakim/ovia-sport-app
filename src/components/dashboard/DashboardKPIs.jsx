import React from 'react';
import {
  Users,
  Wallet,
  ShieldAlert,
  ShieldCheck,
  ScanLine,
  TrendingUp,
  TrendingDown,
  Filter
} from 'lucide-react';
import { formatDA } from '../../utils/formatters';

export default function DashboardKPIs({
  stats,
  activeFilter = 'ALL',
  onSelectFilter
}) {
  const cashInMonth = Number(stats.collectedRevenueMonth || 0);
  const missingMonth = Number(stats.missingRevenue || 0);
  const hasCashIn = cashInMonth > 0;
  const recoveryPct = hasCashIn ? Math.min(100, Math.max(0, Number(stats.recoveryRate || 0))) : 0;
  const complianceCount = Number(stats.complianceIssuesCount || 0);
  const delta = Number(stats.weeklyTrendDelta || 0);
  const pendingInsc = Number(stats.pendingInscriptionsCount || 0);

  const cards = [
    {
      id: 'ACTIVE',
      title: 'Effectifs Actifs',
      subtitle: 'Actifs / Total',
      icon: Users,
      iconBg: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
      activeRing: 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/30 dark:bg-indigo-950/20',
      valueNode: (
        <div className="flex items-baseline gap-1 flex-wrap">
          <span className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white leading-tight">
            {stats.active}
          </span>
          <span className="text-xs sm:text-base font-bold text-slate-400">
            / {stats.total}
          </span>
        </div>
      ),
      footerNode: (
        <div className="flex items-center justify-between gap-1 mt-1.5 flex-wrap">
          <span className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
            Rempl. : <strong className="text-slate-800 dark:text-slate-200">{stats.globalFillRate || 0}%</strong>
          </span>
          {pendingInsc > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[9px] sm:text-[10px] font-black whitespace-nowrap">
              +{pendingInsc} dem.
            </span>
          ) : null}
        </div>
      ),
    },
    {
      id: 'UNPAID',
      title: 'Trésorerie Mois',
      subtitle: 'Cash-in · Cliquer = impayés',
      icon: Wallet,
      iconBg: hasCashIn
        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
      activeRing: 'ring-2 ring-rose-500 border-rose-500 bg-rose-50/30 dark:bg-rose-950/20',
      valueNode: (
        <div
          className={`text-lg sm:text-2xl font-black leading-tight truncate ${
            hasCashIn
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {formatDA(cashInMonth)}
        </div>
      ),
      footerNode: (
        <div className="mt-1.5 space-y-1">
          <div className="flex items-center justify-between flex-wrap gap-x-1.5 gap-y-0.5 text-[10px] sm:text-xs">
            <span className={`font-bold ${hasCashIn ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>
              {hasCashIn ? `${recoveryPct}% recouvré` : '0% ce mois'}
            </span>
            {missingMonth > 0 ? (
              <span className="font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                -{formatDA(missingMonth)} ({stats.suspended || 0})
              </span>
            ) : null}
          </div>
          {hasCashIn ? (
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  recoveryPct >= 75 ? 'bg-emerald-500' : recoveryPct >= 45 ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${recoveryPct}%` }}
              />
            </div>
          ) : (
            <div
              className="w-full h-1.5 rounded-full border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/40"
              title="Aucun encaissement enregistré ce mois-ci"
            />
          )}
        </div>
      ),
    },
    {
      id: 'COMPLIANCE_ISSUE',
      title: 'Conformité Bassin',
      subtitle: 'Médical & Assurances',
      icon: complianceCount > 0 ? ShieldAlert : ShieldCheck,
      iconBg:
        complianceCount > 0
          ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400'
          : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      activeRing: 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/30 dark:bg-amber-950/20',
      valueNode: (
        <div
          className={`text-lg sm:text-2xl font-black leading-tight ${
            complianceCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {complianceCount === 0
            ? '100% OK'
            : `${complianceCount} dossier${complianceCount > 1 ? 's' : ''}`}
        </div>
      ),
      footerNode: (
        <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1.5 mb-0 truncate">
          <strong className={stats.missingMedicalCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}>
            {stats.missingMedicalCount || 0}
          </strong>{' '}
          Certif ·{' '}
          <strong className={stats.uninsuredCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}>
            {stats.uninsuredCount || 0}
          </strong>{' '}
          Non assuré{stats.uninsuredCount > 1 ? 's' : ''}
        </p>
      ),
    },
    {
      id: 'SCANNED_TODAY',
      title: 'Fréquentation',
      subtitle: 'Scans jour / Attendus',
      icon: ScanLine,
      iconBg: 'bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400',
      activeRing: 'ring-2 ring-sky-500 border-sky-500 bg-sky-50/30 dark:bg-sky-950/20',
      valueNode: (
        <div className="flex items-baseline gap-1 flex-wrap">
          <span className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white leading-tight">
            {stats.todayPresences || 0}
          </span>
          <span className="text-xs sm:text-base font-bold text-slate-400">
            / {stats.expectedToday || stats.active || 0}
          </span>
        </div>
      ),
      footerNode: (
        <div className="flex items-center justify-between gap-1 mt-1.5 text-[10px] sm:text-xs">
          <span className="text-slate-500 dark:text-slate-400 truncate">
            7j : <strong className="text-slate-800 dark:text-slate-200">{stats.weeklyAttendanceRate || 0}%</strong>
          </span>
          <span
            className={`inline-flex items-center gap-0.5 font-black shrink-0 ${
              delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
            title="Évolution par rapport aux 7 jours précédents"
          >
            {delta >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            <span>{delta >= 0 ? `+${delta}%` : `${delta}%`}</span>
          </span>
        </div>
      ),
    },
  ];

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        const isSelected = activeFilter === card.id;
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => onSelectFilter?.(isSelected ? 'ALL' : card.id)}
            className={`text-left w-full rounded-2xl p-3 sm:p-4 shadow-xs border transition-all cursor-pointer active:scale-[0.98] ${
              isSelected
                ? card.activeRing
                : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-cyan-500/40 hover:shadow-md'
            }`}
            title="Cliquer pour filtrer le tableau des adhérents ci-dessous"
          >
            <div className="flex items-start justify-between gap-1.5 mb-1.5 sm:mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {card.title}
                  </span>
                  {isSelected ? <Filter size={10} className="text-sky-500 shrink-0" /> : null}
                </div>
                <span className="hidden sm:block text-[10px] text-slate-400 truncate">{card.subtitle}</span>
              </div>
              <div className={`p-1.5 sm:p-2 rounded-xl shrink-0 ${card.iconBg}`}>
                <Icon size={15} />
              </div>
            </div>

            {card.valueNode}
            {card.footerNode}
          </button>
        );
      })}
    </div>
  );
}
