import React from 'react';
import { Trash2, X, AlertTriangle } from 'lucide-react';
import { Button, Badge } from '../ui';
import { formatDA } from '../../utils/formatters';

export default function DeleteConfirmModal({
  deleteModal,
  onClose,
  onConfirm,
}) {
  if (!deleteModal?.isOpen || !deleteModal?.item) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 safe-top"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[480px] max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/30 rounded-t-2xl sm:rounded-2xl shadow-elevated overflow-hidden"
      >
        <div className="shrink-0 flex justify-between items-center gap-3 px-4 sm:px-5 py-3.5 bg-rose-50/70 dark:bg-rose-500/10 border-b border-rose-200/70 dark:border-rose-500/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white leading-tight m-0 truncate">
                {deleteModal.type === 'cotisation'
                  ? "Supprimer l'encaissement"
                  : 'Supprimer la dépense'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                Confirmation définitive de suppression
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white border-0 bg-transparent cursor-pointer transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <p className="text-xs text-rose-700 dark:text-rose-300 m-0 leading-relaxed">
              Attention : cette suppression est <strong>immédiate et irréversible</strong>. Les totaux de revenus, dépenses et le solde net seront automatiquement recalculés.
            </p>
          </div>

          {deleteModal.type === 'cotisation' ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Adhérent</span>
                <strong className="text-slate-900 dark:text-white text-right">
                  {deleteModal.item.athletes
                    ? `${deleteModal.item.athletes.nom} ${deleteModal.item.athletes.prenom}`
                    : 'Inconnu'}
                </strong>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Montant encaissé</span>
                <strong className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  + {formatDA(deleteModal.item.montant_paye)}
                </strong>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Date de règlement</span>
                <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  {new Date(deleteModal.item.date_paiement).toLocaleDateString('fr-FR')}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Période couverte</span>
                <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  Jusqu&apos;au {new Date(deleteModal.item.periode_couverte_fin).toLocaleDateString('fr-FR')}
                </span>
              </div>
              {deleteModal.item.mode_paiement && (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Mode</span>
                  <span className="text-xs text-slate-700 dark:text-slate-300">{deleteModal.item.mode_paiement}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5 text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Description</span>
                <strong className="text-slate-900 dark:text-white text-right">
                  {deleteModal.item.description}
                </strong>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Catégorie</span>
                <Badge status="NEUTRAL">{deleteModal.item.categorie}</Badge>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Montant décaissé</span>
                <strong className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  - {formatDA(deleteModal.item.montant)}
                </strong>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Date</span>
                <span className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  {new Date(deleteModal.item.date_depense).toLocaleDateString('fr-FR')}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={onClose}
            disabled={deleteModal.isSubmitting}
            className="w-full sm:w-auto"
          >
            Annuler
          </Button>
          <Button
            type="button"
            variant="danger"
            size="lg"
            onClick={onConfirm}
            disabled={deleteModal.isSubmitting}
            className="w-full sm:w-auto"
          >
            {deleteModal.isSubmitting ? (
              'Suppression en cours…'
            ) : (
              <>
                <Trash2 className="w-4 h-4" /> Confirmer la suppression
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
