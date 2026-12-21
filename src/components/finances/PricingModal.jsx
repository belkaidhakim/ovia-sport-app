import React from 'react';
import { Settings, X, CheckCircle2 } from 'lucide-react';
import { Button, Field, Input } from '../ui';
import { formatDA } from '../../utils/formatters';

export default function PricingModal({
  isOpen,
  onClose,
  pricingFormData,
  setPricingFormData,
  onSubmit,
}) {
  if (!isOpen) return null;

  const total =
    Number(pricingFormData.frais_inscription || 0) +
    Number(pricingFormData.cotisation_adhesion || 0);

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 safe-top"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pricing-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[540px] max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-elevated overflow-hidden"
      >
        <div className="shrink-0 flex justify-between items-center gap-3 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="pricing-modal-title"
                className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight m-0 truncate"
              >
                Paramètres des Tarifs du Club
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 truncate">
                Frais d&apos;inscription et cotisations appliqués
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
            <Field
              label={
                <span className="flex items-center justify-between gap-2">
                  <span>📄 Frais d&apos;Inscription (Dossier &amp; Badge QR)</span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {formatDA(pricingFormData.frais_inscription)}
                  </span>
                </span>
              }
              hint="Frais administratifs dus lors de la première inscription."
            >
              <div className="relative">
                <Input
                  type="number"
                  min="0"
                  step="50"
                  inputMode="numeric"
                  className="text-base font-bold pr-12 tabular-nums"
                  value={pricingFormData.frais_inscription}
                  onChange={(e) =>
                    setPricingFormData((prev) => ({
                      ...prev,
                      frais_inscription: Number(e.target.value) || 0,
                    }))
                  }
                  required
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  DA
                </span>
              </div>
            </Field>

            <Field
              label={
                <span className="flex items-center justify-between gap-2">
                  <span>🏅 Droits d&apos;Adhésion / Cotisation Club</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatDA(pricingFormData.cotisation_adhesion)}
                  </span>
                </span>
              }
              hint="Tarif standard de la cotisation d'entraînement mensuelle."
            >
              <div className="relative">
                <Input
                  type="number"
                  min="0"
                  step="100"
                  inputMode="numeric"
                  className="text-base font-bold pr-12 tabular-nums"
                  value={pricingFormData.cotisation_adhesion}
                  onChange={(e) =>
                    setPricingFormData((prev) => ({
                      ...prev,
                      cotisation_adhesion: Number(e.target.value) || 0,
                    }))
                  }
                  required
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  DA
                </span>
              </div>
            </Field>

            <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex flex-wrap justify-between items-center gap-2">
              <div>
                <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                  Total exigible à la première inscription
                </span>
                <strong className="font-display text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatDA(total)}
                </strong>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {formatDA(pricingFormData.frais_inscription)} + {formatDA(pricingFormData.cotisation_adhesion)}
              </span>
            </div>
          </div>

          <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" size="lg" onClick={onClose} className="w-full sm:w-auto">
              Annuler
            </Button>
            <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto">
              <CheckCircle2 className="w-4 h-4" /> Enregistrer &amp; Appliquer
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
