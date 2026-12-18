import React, { useState, useMemo } from 'react';
import { Activity, Waves } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Legend
} from 'recharts';
import { useTheme } from '../../contexts/ThemeContext';

const PERIOD_OPTIONS = [
  { id: '7d', label: '7j', desc: '7 derniers jours' },
  { id: '30d', label: '30j', desc: '30 derniers jours' },
  { id: 'season', label: 'Saison', desc: 'Depuis septembre' },
];

export default function DashboardCharts({
  dailyPresenceTrend = [],
  presenceTrends = null,
  groupSeries = [],
  groupCapacityStats = [],
  globalFillRate = 0
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [period, setPeriod] = useState('7d');

  const activeData = useMemo(() => {
    if (presenceTrends && Array.isArray(presenceTrends[period])) {
      return presenceTrends[period];
    }
    return dailyPresenceTrend;
  }, [presenceTrends, period, dailyPresenceTrend]);

  const effectiveSeries = useMemo(() => {
    if (Array.isArray(groupSeries) && groupSeries.length > 0) {
      return groupSeries;
    }
    return [
      { key: 'Initiation', label: 'Initiation', color: '#10b981' },
      { key: 'Apprentissage', label: 'Apprentissage', color: '#3b82f6' },
      { key: 'Entraînement', label: 'Entraînement', color: '#8b5cf6' },
    ];
  }, [groupSeries]);

  const periodDesc = PERIOD_OPTIONS.find((p) => p.id === period)?.desc || '7 derniers jours';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
      {/* Assiduité par groupe unifié */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs lg:col-span-2">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-0 flex items-center gap-2">
              <Activity size={18} className="text-sky-500" />
              Assiduité par groupe
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Passages au bassin · {periodDesc}
            </span>
          </div>

          {/* Sélecteur de période rapide (FEAT-04) */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer border-0 ${
                  period === opt.id
                    ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {activeData && activeData.length > 0 ? (
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={activeData} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
              <defs>
                {effectiveSeries.map((s, idx) => (
                  <linearGradient key={s.key} id={`gradGroup${idx}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={s.color} stopOpacity={0.32} />
                    <stop offset="95%" stopColor={s.color} stopOpacity={0.0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}
                vertical={false}
              />
              <XAxis
                dataKey="name"
                interval={period === '7d' ? 0 : 'preserveStartEnd'}
                stroke={isDark ? '#94a3b8' : '#64748b'}
                fontSize={10}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke={isDark ? '#94a3b8' : '#64748b'}
                fontSize={11}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.98)',
                  border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e2e8f0',
                  color: isDark ? '#fff' : '#0f172a',
                  borderRadius: '12px',
                  fontSize: '0.85rem',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                }}
              />
              <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
              {effectiveSeries.map((s, idx) => (
                <Area
                  key={s.key}
                  type="monotone"
                  name={s.label}
                  dataKey={s.key}
                  stackId="1"
                  stroke={s.color}
                  strokeWidth={2}
                  fill={`url(#gradGroup${idx})`}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex items-center justify-center h-48 text-slate-400 text-sm">
            Données en cours de synchronisation...
          </div>
        )}
      </div>

      {/* Jauge de Remplissage façon Couloirs de Bassin */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-0 flex items-center gap-2">
              <Waves size={17} className="text-cyan-500" />
              <span>Couloirs &amp; Remplissage</span>
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Taux d&apos;occupation global : <strong className="text-cyan-600 dark:text-cyan-400">{globalFillRate}%</strong>
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-3 mt-2 overflow-y-auto pr-1" style={{ maxHeight: '250px' }}>
          {groupCapacityStats.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-8">
              Aucun groupe configuré
            </div>
          ) : (
            groupCapacityStats.map((g, laneIdx) => {
              const pct = Math.min(100, Math.max(0, Number(g.fillRate || 0)));
              const laneGradient =
                pct >= 90
                  ? 'linear-gradient(90deg, #9f1239 0%, #f43f5e 65%, #fb7185 100%)'
                  : pct >= 70
                    ? 'linear-gradient(90deg, #0c2d5e 0%, #0284c7 60%, #f59e0b 100%)'
                    : 'linear-gradient(90deg, #071e46 0%, #0284c7 52%, #22d3ee 100%)';

              return (
                <div
                  key={g.id}
                  className="p-3 rounded-xl bg-[#f4fbff] dark:bg-slate-950/60 border border-cyan-500/20"
                >
                  <div className="flex justify-between items-center text-xs mb-2">
                    <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md bg-[#071e46] text-cyan-300 font-black text-[10px] inline-flex items-center justify-center shrink-0">
                        L{laneIdx + 1}
                      </span>
                      <span className="truncate">{g.nom}</span>
                    </span>
                    <span
                      className={`font-black ${
                        pct >= 90
                          ? 'text-rose-600 dark:text-rose-400'
                          : pct >= 70
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-cyan-700 dark:text-cyan-300'
                      }`}
                    >
                      {g.count}/{g.max} ({pct}%)
                    </span>
                  </div>

                  {/* Ligne d'eau avec repères de capacité 25% / 50% / 75% */}
                  <div className="relative w-full h-3.5 bg-slate-200/80 dark:bg-slate-800/90 rounded-lg overflow-hidden border border-cyan-500/15">
                    <div
                      className="h-full rounded-lg transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        background: laneGradient,
                      }}
                    />
                    <span className="absolute inset-y-0 left-1/4 w-px bg-white/35 dark:bg-white/15 pointer-events-none" />
                    <span className="absolute inset-y-0 left-1/2 w-px bg-white/45 dark:bg-white/20 pointer-events-none" />
                    <span className="absolute inset-y-0 left-3/4 w-px bg-white/35 dark:bg-white/15 pointer-events-none" />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
