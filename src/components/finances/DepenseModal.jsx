import React from 'react';
import { TrendingDown, X } from 'lucide-react';
import { Button, Field, Input, Select } from '../ui';

export default function DepenseModal({
  isOpen,
  onClose,
  editingId,
  depenseData,
  setDepenseData,
  onSubmit,
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 safe-top"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="depense-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[540px] max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-elevated overflow-hidden"
      >
        <div className="shrink-0 flex justify-between items-center gap-3 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="depense-modal-title"
                className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight m-0 truncate"
              >
                {editingId ? 'Modifier une Dépense' : 'Enregistrer une Dépense'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 truncate">
                Décaissement opérationnel du club
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 border-0 bg-transparent cursor-pointer transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Description *">
                <Input
                  type="text"
                  placeholder="Ex: Achat matériel, Location couloir..."
                  value={depenseData.description}
                  onChange={(e) => setDepenseData((prev) => ({ ...prev, description: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Montant (DA) *">
                <Input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="numeric"
                  className="tabular-nums"
                  value={depenseData.montant}
                  onChange={(e) => setDepenseData((prev) => ({ ...prev, montant: e.target.value }))}
                  placeholder="Ex: 5000"
                  required
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Catégorie *">
                <Select
                  value={depenseData.categorie}
                  onChange={(e) => setDepenseData((prev) => ({ ...prev, categorie: e.target.value }))}
                  required
                >
                  <option value="Location Couloirs">Location Couloirs</option>
                  <option value="Salaires Entraîneurs">Salaires Entraîneurs</option>
                  <option value="Achat de Matériel">Achat de Matériel</option>
                  <option value="Frais Compétition">Frais Compétition</option>
                  <option value="Autre">Autre</option>
                </Select>
              </Field>
              <Field label="Date de la dépense *">
                <Input
                  type="date"
                  value={depenseData.date_depense}
                  onChange={(e) => setDepenseData((prev) => ({ ...prev, date_depense: e.target.value }))}
                  required
                />
              </Field>
            </div>
          </div>

          <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" size="lg" onClick={onClose} className="w-full sm:w-auto">
              Annuler
            </Button>
            <Button type="submit" variant="danger" size="lg" className="w-full sm:w-auto">
              {editingId ? 'Mettre à jour' : 'Enregistrer la dépense'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
