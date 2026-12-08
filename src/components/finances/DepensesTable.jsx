import React from 'react';
import { Trash2 } from 'lucide-react';
import { Badge } from '../ui';
import { formatDA } from '../../utils/formatters';

export default function DepensesTable({ depenses = [], onDeleteClick }) {
  if (depenses.length === 0) {
    return (
      <div className="text-center py-8 text-muted text-sm">
        Aucune dépense trouvée.
      </div>
    );
  }

  return (
    <>
      {/* Vue Cartes Mobile / Android (< md) */}
      <div className="md:hidden space-y-2.5">
        {depenses.map((dep) => (
          <div
            key={`mob-dep-${dep.id}`}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Badge style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                  {dep.categorie}
                </Badge>
                <span className="text-[11px] text-slate-500">
                  {new Date(dep.date_depense).toLocaleDateString('fr-FR')}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {dep.description}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-black text-rose-500 whitespace-nowrap">
                - {formatDA(dep.montant)}
              </span>
              <button
                type="button"
                onClick={() => onDeleteClick(dep)}
                className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 border-0 cursor-pointer"
                aria-label="Supprimer"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Vue Tableau Desktop (>= md) */}
      <div className="hidden md:block table-responsive overflow-x-auto">
      <table style={{ minWidth: '700px' }}>
        <thead>
          <tr>
            <th>Date</th>
            <th>Catégorie</th>
            <th>Description</th>
            <th>Montant</th>
            <th style={{ textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {depenses.map((dep) => (
            <tr key={dep.id}>
              <td className="text-xs text-muted">
                {new Date(dep.date_depense).toLocaleDateString('fr-FR')}
              </td>
              <td>
                <Badge style={{ backgroundColor: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                  {dep.categorie}
                </Badge>
              </td>
              <td className="text-sm">{dep.description}</td>
              <td className="font-bold text-red-500">- {formatDA(dep.montant)}</td>
              <td style={{ textAlign: 'right' }}>
                <div className="flex justify-end items-center gap-1.5">
                  <button
                    onClick={() => onDeleteClick(dep)}
                    className="btn-secondary flex items-center justify-center p-1.5 rounded text-red-500 hover:text-red-600 hover:bg-red-500/10 cursor-pointer"
                    title="Supprimer cette dépense"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
