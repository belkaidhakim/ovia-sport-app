import React from 'react';
import { TrendingUp, X, RotateCcw } from 'lucide-react';
import { Button, Field, Input, Select } from '../ui';
import { formatDA, formatName } from '../../utils/formatters';
import { toLocalDateKey } from '../../utils/csvHelper';

export default function PaymentModal({
  isOpen,
  onClose,
  editingId,
  formData,
  setFormData,
  onSubmit,
  athletes,
  siblingMap,
  forfaits = [],
  fraisInscription,
  cotisationAdhesion,
  totalAdhesion,
  resetQuota = true,
  setResetQuota,
}) {
  if (!isOpen) return null;

  const setFutureDate = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setFormData((prev) => ({ ...prev, periode_couverte_fin: toLocalDateKey(d) }));
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 safe-top"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[560px] max-h-[92dvh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-elevated overflow-hidden"
      >
        {/* Header fixe */}
        <div className="shrink-0 flex justify-between items-center gap-3 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="payment-modal-title"
                className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight m-0 truncate"
              >
                {editingId ? 'Modifier un Encaissement' : 'Nouvel Encaissement'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 m-0 truncate">
                Enregistrer une cotisation ou des frais d&apos;adhésion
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

        {/* Form en colonne flex : corps scrollable + pied de modale toujours visible */}
        <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
            {/* Catalogue de Forfaits (v10 ERP) */}
            {Array.isArray(forfaits) && forfaits.length > 0 && (
              <Field label="Forfait / Formule (optionnel)">
                <Select
                  value={formData.forfait_id || ''}
                  onChange={(e) => {
                    const selected = forfaits.find((f) => String(f.id) === String(e.target.value));
                    if (!selected) {
                      setFormData((prev) => ({ ...prev, forfait_id: '' }));
                      return;
                    }
                    const d = new Date();
                    d.setDate(d.getDate() + (Number(selected.duree_jours) || 30));
                    setFormData((prev) => ({
                      ...prev,
                      forfait_id: selected.id,
                      montant_brut: Number(selected.montant) || 0,
                      montant_paye: Number(selected.montant) || 0,
                      remise_taux: 0,
                      remise_motif: '',
                      reste_a_payer: 0,
                      periode_couverte_fin: toLocalDateKey(d),
                    }));
                  }}
                >
                  <option value="">Sélection libre (montant manuel)</option>
                  {forfaits.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nom} — {formatDA(f.montant)} ({f.duree_jours}j{f.quota_seances ? ` · ${f.quota_seances} séances` : ' · illimité'})
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            {/* Presets rapides de montant */}
            <div>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
                Montants prédéfinis
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, montant_paye: fraisInscription }))}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 hover:brightness-95 cursor-pointer transition"
                >
                  📄 Frais Dossier ({formatDA(fraisInscription)})
                </button>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, montant_paye: cotisationAdhesion }))}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 hover:brightness-95 cursor-pointer transition"
                >
                  🏅 Cotisation ({formatDA(cotisationAdhesion)})
                </button>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, montant_paye: totalAdhesion }))}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-aqua-50 text-aqua-700 border border-aqua-100 dark:bg-aqua-500/15 dark:text-aqua-400 dark:border-aqua-500/30 hover:brightness-95 cursor-pointer transition"
                >
                  🌟 Inscription Totale ({formatDA(totalAdhesion)})
                </button>
              </div>
            </div>

            {/* Suggestion réduction fratrie */}
            {formData.athlete_id && siblingMap.has(formData.athlete_id) && (() => {
              const sib = siblingMap.get(formData.athlete_id);
              const discountRate = sib.discountPercent;
              const discountedCotis = Math.round(cotisationAdhesion * (1 - discountRate / 100));
              return (
                <div className="p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-lg">👨‍👩‍👧‍👦</span>
                    <div className="min-w-0">
                      <strong className="text-xs font-bold text-indigo-700 dark:text-indigo-300 block">
                        Fratrie Détectée ({sib.familyCount} enfants)
                      </strong>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        {sib.siblingIndex}e enfant · Réduction :{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {discountRate > 0 ? `-${discountRate}%` : 'Plein tarif (1er)'}
                        </strong>
                      </span>
                    </div>
                  </div>
                  {discountRate > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          montant_brut: cotisationAdhesion,
                          remise_taux: discountRate,
                          remise_motif: `Fratrie (${sib.siblingIndex}e enfant)`,
                          montant_paye: discountedCotis,
                        }))
                      }
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-0 cursor-pointer transition"
                    >
                      Appliquer -{discountRate}% ({formatDA(discountedCotis)})
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label={
                  <span className="flex items-center justify-between gap-2">
                    <span>Adhérent *</span>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {athletes.length} actif(s)
                    </span>
                  </span>
                }
              >
                <Select
                  value={formData.athlete_id}
                  onChange={(e) => {
                    const athleteId = e.target.value;
                    setFormData((prev) => {
                      let nextMontant = prev.montant_paye;
                      if (!nextMontant || Number(nextMontant) === 0) {
                        if (siblingMap.has(athleteId)) {
                          const sib = siblingMap.get(athleteId);
                          nextMontant = Math.round(
                            cotisationAdhesion * (1 - (sib.discountPercent || 0) / 100)
                          );
                        } else {
                          nextMontant = cotisationAdhesion || 3000;
                        }
                      }
                      return {
                        ...prev,
                        athlete_id: athleteId,
                        montant_paye: nextMontant,
                      };
                    });
                  }}
                  required
                >
                  <option value="">Sélectionner un athlète</option>
                  {athletes.map((a) => {
                    const grp = a.groupes?.nom || a.groupe;
                    return (
                      <option key={a.id} value={a.id}>
                        {formatName(a.nom, a.prenom)}
                        {grp ? ` — ${grp}` : ''}
                      </option>
                    );
                  })}
                </Select>
              </Field>

              <Field label="Montant encaissé (DA) *">
                <Input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="numeric"
                  className="tabular-nums"
                  value={formData.montant_paye}
                  onChange={(e) => setFormData((prev) => ({ ...prev, montant_paye: e.target.value }))}
                  placeholder="Ex: 3000"
                  required
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, montant_paye: cotisationAdhesion || 3000 }))}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {formatDA(cotisationAdhesion || 3000)} (Cotis.)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, montant_paye: totalAdhesion || 3300 }))}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {formatDA(totalAdhesion || 3300)} (Inscr. Totale)
                  </button>
                </div>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Mode de paiement *">
                <Select
                  value={formData.mode_paiement}
                  onChange={(e) => setFormData((prev) => ({ ...prev, mode_paiement: e.target.value }))}
                  required
                >
                  <option value="Espèces">Espèces</option>
                  <option value="Virement CCP">Virement CCP</option>
                  <option value="BaridiMob">BaridiMob</option>
                  <option value="Chèque">Chèque</option>
                </Select>
              </Field>

              <Field label="Couvre jusqu'au (Fin de validité) *">
                <Input
                  type="date"
                  value={formData.periode_couverte_fin}
                  onChange={(e) => setFormData((prev) => ({ ...prev, periode_couverte_fin: e.target.value }))}
                  required
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setFutureDate(30)}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    +30 jours (1 mois)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFutureDate(90)}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    +90 jours (Trimestre)
                  </button>
                </div>
              </Field>
            </div>

            {/* Type d'opération & Reste à payer (Acompte / Avoir) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Type d'opération">
                <Select
                  value={formData.type_operation || 'PAIEMENT'}
                  onChange={(e) => setFormData((prev) => ({ ...prev, type_operation: e.target.value }))}
                >
                  <option value="PAIEMENT">Paiement complet</option>
                  <option value="ACOMPTE">Acompte / Partiel</option>
                  <option value="AVOIR">Avoir / Remboursement</option>
                </Select>
              </Field>

              <Field label="Reste à payer (DA)">
                <Input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="numeric"
                  className="tabular-nums"
                  value={formData.reste_a_payer ?? 0}
                  onChange={(e) => setFormData((prev) => ({ ...prev, reste_a_payer: e.target.value }))}
                  placeholder="0"
                />
              </Field>
            </div>

            {!editingId && typeof setResetQuota === 'function' && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-primary-50/70 dark:bg-primary-500/10 border border-primary-200/70 dark:border-primary-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetQuota}
                  onChange={(e) => setResetQuota(e.target.checked)}
                  className="w-4 h-4 rounded mt-0.5 accent-primary-600 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-primary-600 dark:text-primary-400 shrink-0" />
                    <span>Réinitialiser le quota de séances (0/8)</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                    Débloque immédiatement la carte d&apos;accès et remet les séances du cycle à 0/8 pour le mois payé.
                  </div>
                </div>
              </label>
            )}
          </div>

          {/* Footer fixe TOUJOURS visible (avec marge safe-area Android) */}
          <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" size="lg" onClick={onClose} className="w-full sm:w-auto">
              Annuler
            </Button>
            <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto">
              {editingId ? 'Mettre à jour' : 'Enregistrer le paiement'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
