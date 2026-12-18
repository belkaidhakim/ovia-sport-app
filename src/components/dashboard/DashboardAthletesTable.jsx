import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, X, Filter } from 'lucide-react';
import { calculateAge } from '../../utils/formatters';
import { getSwimmingCategory } from '../../utils/swimmingCategories';
import { evaluateAthleteAccess } from '../../utils/athleteHelpers';
import { APP_EVENTS } from '../../config/constants';

const KPI_FILTER_LABELS = {
  ACTIVE: 'Actifs autorisés uniquement',
  UNPAID: 'Impayés & Cotisations expirées uniquement',
  COMPLIANCE_ISSUE: 'Dossiers non conformes (Médical / Assurance)',
  SCANNED_TODAY: 'Présents scannés aujourd’hui',
};

export default function DashboardAthletesTable({
  athletes = [],
  groupStats = [],
  kpiFilter = 'ALL',
  onClearKpiFilter,
  nonCompliantIds = [],
  todayScannedIds = [],
}) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterGroup, setFilterGroup] = useState('ALL');

  const nonCompliantSet = useMemo(() => new Set((nonCompliantIds || []).map(String)), [nonCompliantIds]);
  const todayScannedSet = useMemo(() => new Set((todayScannedIds || []).map(String)), [todayScannedIds]);

  // Filtrage combiné (KPI cliqué + recherche + statut + groupe)
  const filteredAthletes = useMemo(() => {
    return athletes.filter(a => {
      const q = search.toLowerCase().trim();
      const nom = (a.nom || '').toLowerCase();
      const prenom = (a.prenom || '').toLowerCase();
      const matchesSearch = !q || nom.includes(q) || prenom.includes(q);

      const evalAccess = evaluateAthleteAccess(a);
      const isBlocked = evalAccess.code === 'BLOQUE';

      let matchesKpi = true;
      if (kpiFilter === 'ACTIVE') matchesKpi = !isBlocked;
      else if (kpiFilter === 'UNPAID') matchesKpi = isBlocked || evalAccess.cotisStatus?.type !== 'paid';
      else if (kpiFilter === 'COMPLIANCE_ISSUE') matchesKpi = nonCompliantSet.has(String(a.id));
      else if (kpiFilter === 'SCANNED_TODAY') matchesKpi = todayScannedSet.has(String(a.id));

      let matchesStatus = true;
      if (filterStatus === 'ACTIVE') matchesStatus = !isBlocked;
      if (filterStatus === 'SUSPENDED') matchesStatus = isBlocked;

      const grp = Array.isArray(a.groupes) ? a.groupes[0] : a.groupes;
      const grpNom = grp?.nom || a.groupe || '';
      let matchesGroup = true;
      if (filterGroup !== 'ALL') matchesGroup = grpNom === filterGroup;

      return matchesKpi && matchesSearch && matchesStatus && matchesGroup;
    });
  }, [athletes, search, filterStatus, filterGroup, kpiFilter, nonCompliantSet, todayScannedSet]);

  const handleOpenDrawer = (athlete) => {
    window.dispatchEvent(
      new CustomEvent(APP_EVENTS.OPEN_ATHLETE_DRAWER, { detail: athlete })
    );
  };

  return (
    <div
      id="dashboard-athletes-table"
      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs lg:col-span-3"
    >
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-5 gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-0">
              Adhérents du Club ({filteredAthletes.length})
            </h3>
            {kpiFilter !== 'ALL' ? (
              <button
                type="button"
                onClick={onClearKpiFilter}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-bold cursor-pointer hover:bg-sky-500/25 transition"
                title="Réinitialiser le filtre KPI"
              >
                <Filter size={11} />
                <span>{KPI_FILTER_LABELS[kpiFilter] || kpiFilter}</span>
                <X size={12} />
              </button>
            ) : null}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Listing officiel des adhérents, catégories fédérales et expiration
          </span>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-center w-full sm:w-auto">
          <input
            type="text"
            placeholder="🔍 Nom ou prénom..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="col-span-2 sm:w-44 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:border-blue-600 transition"
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:border-blue-600 transition cursor-pointer"
          >
            <option value="ALL">Tous statuts</option>
            <option value="ACTIVE">✅ À jour</option>
            <option value="SUSPENDED">❌ Bloqué</option>
          </select>
          <select
            value={filterGroup}
            onChange={(e) => setFilterGroup(e.target.value)}
            className="px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:border-blue-600 transition cursor-pointer"
          >
            <option value="ALL">Tous groupes</option>
            {groupStats.map((g) => (
              <option key={g.nom} value={g.nom}>
                {g.nom}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vue Cartes Mobile / Android (< md) */}
      <div className="md:hidden space-y-2.5">
        {filteredAthletes.length === 0 ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-8 text-xs">
            Aucun athlète ne correspond aux filtres.
          </div>
        ) : (
          filteredAthletes.slice(0, 15).map((athlete) => {
            const grp = Array.isArray(athlete.groupes) ? athlete.groupes[0] : athlete.groupes;
            const swimmingCat = getSwimmingCategory(athlete);
            const evalAccess = evaluateAthleteAccess(athlete);
            const expirationDisplay = evalAccess.cotisStatus?.dateStr
              || (evalAccess.code === 'AUTORISE' ? 'À jour' : evalAccess.code === 'TOLERANCE' ? 'Essai' : 'Non réglé');
            const isBlocked = evalAccess.code === 'BLOQUE';

            return (
              <div
                key={`dash-mob-${athlete.id}`}
                onClick={() => handleOpenDrawer(athlete)}
                className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                  isBlocked
                    ? 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200/80 dark:border-rose-900/40'
                    : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                    {athlete.nom?.toUpperCase()} {athlete.prenom}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {grp?.nom || athlete.groupe || '-'} · {swimmingCat.simpleName || 'ÉCOLE'} · {expirationDisplay}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isBlocked
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400'
                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                  }`}>
                    {isBlocked ? 'BLOQUÉ' : 'À JOUR'}
                  </span>
                  <Link
                    to={`/finances?search=${encodeURIComponent(athlete.nom)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                    title="Cotisations"
                  >
                    <CreditCard size={13} />
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Vue Tableau Desktop (>= md) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse" style={{ minWidth: '800px' }}>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
              <th className="py-3 px-3">Adhérent</th>
              <th className="py-3 px-3">Catégorie</th>
              <th className="py-3 px-3">Groupe</th>
              <th className="py-3 px-3">Expiration</th>
              <th className="py-3 px-3">Statut</th>
              <th className="py-3 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
            {filteredAthletes.length === 0 ? (
              <tr>
                <td colSpan="6" className="text-center text-slate-500 dark:text-slate-400 py-8">
                  Aucun athlète ne correspond aux filtres.
                </td>
              </tr>
            ) : (
              filteredAthletes.slice(0, 15).map((athlete) => {
                const age = calculateAge(athlete.date_naissance);
                const grp = Array.isArray(athlete.groupes) ? athlete.groupes[0] : athlete.groupes;
                const swimmingCat = getSwimmingCategory(athlete);
                const evalAccess = evaluateAthleteAccess(athlete);
                const expirationDisplay = evalAccess.cotisStatus?.dateStr
                  || (evalAccess.code === 'AUTORISE' ? 'À jour (Saison)' : evalAccess.code === 'TOLERANCE' ? 'Essai' : 'Non réglé');
                const isBlocked = evalAccess.code === 'BLOQUE';

                return (
                  <tr
                    key={athlete.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                      isBlocked ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''
                    }`}
                  >
                    <td className="py-3 px-3 font-medium">
                      <button
                        type="button"
                        onClick={() => handleOpenDrawer(athlete)}
                        className="text-left bg-transparent border-0 p-0 cursor-pointer group"
                      >
                        <span className="uppercase font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition">
                          {athlete.nom}
                        </span>{' '}
                        <span className="capitalize text-slate-700 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition">
                          {athlete.prenom?.toLowerCase()}
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {swimmingCat.simpleName || 'ÉCOLE'}
                      </span>{' '}
                      <span className="text-slate-400 text-[11px]">
                        ({age ? `${age} ans` : '-'})
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400 font-medium">
                      {grp?.nom || athlete.groupe || '-'}
                    </td>
                    <td
                      className={`py-3 px-3 font-semibold ${
                        isBlocked
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {expirationDisplay}
                    </td>
                    <td className="py-3 px-3">
                      {isBlocked ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400 border border-rose-200 dark:border-rose-800/40">
                          BLOQUÉ
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
                          À JOUR
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/finances?search=${encodeURIComponent(athlete.nom)}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          title="Consulter les cotisations"
                        >
                          <CreditCard size={14} />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleOpenDrawer(athlete)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
                        >
                          Fiche
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pied de tableau clair (sans fuite de zéro) */}
      {filteredAthletes.length > 0 ? (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Affichage de {Math.min(15, filteredAthletes.length)} sur {filteredAthletes.length} adhérent{filteredAthletes.length > 1 ? 's' : ''}
          </span>
          <Link to="/athletes" className="font-bold text-sky-600 dark:text-sky-400 hover:underline no-underline">
            Voir tout l&apos;annuaire →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
