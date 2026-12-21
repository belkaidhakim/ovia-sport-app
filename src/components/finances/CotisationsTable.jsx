import React from 'react';
import { Edit, Download, MessageCircle, Trash2 } from 'lucide-react';
import { Badge } from '../ui';
import { formatDA, formatWhatsAppPhone } from '../../utils/formatters';

const getPaymentModeBadge = (mode) => {
  switch (mode) {
    case 'BaridiMob':
      return (
        <Badge style={{ backgroundColor: 'rgba(234, 179, 8, 0.15)', color: '#ca8a04', borderColor: 'transparent' }}>
          🟡 BaridiMob
        </Badge>
      );
    case 'Virement CCP':
      return (
        <Badge style={{ backgroundColor: 'rgba(59, 130, 246, 0.15)', color: '#2563eb', borderColor: 'transparent' }}>
          🔵 CCP
        </Badge>
      );
    case 'Chèque':
      return (
        <Badge style={{ backgroundColor: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed', borderColor: 'transparent' }}>
          🟣 Chèque
        </Badge>
      );
    default:
      return (
        <Badge style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#059669', borderColor: 'transparent' }}>
          🟢 Espèces
        </Badge>
      );
  }
};

export default function CotisationsTable({
  cotisations = [],
  onEdit,
  onGenerateReceipt,
  onDeleteClick
}) {
  if (cotisations.length === 0) {
    return (
      <div className="text-center py-8 text-muted text-sm">
        Aucun encaissement trouvé.
      </div>
    );
  }

  return (
    <>
      {/* Vue Cartes Mobile / Android (< md) */}
      <div className="md:hidden space-y-3">
        {cotisations.map((cotis) => {
          const athleteName = cotis.athletes
            ? `${cotis.athletes.nom} ${cotis.athletes.prenom}`
            : 'Inconnu';
          const wpPhone = cotis.athletes
            ? formatWhatsAppPhone(
                cotis.athletes.telephone ||
                  cotis.athletes.contact_urgence ||
                  cotis.athletes.telephone_tuteur
              )
            : null;
          return (
            <div
              key={`mob-cotis-${cotis.id}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {athleteName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {cotis.numero_recu ? <span className="font-mono font-bold text-slate-600 dark:text-slate-300 mr-1.5">{cotis.numero_recu}</span> : null}
                    Payé le {new Date(cotis.date_paiement).toLocaleDateString('fr-FR')} · Jusqu'au {new Date(cotis.periode_couverte_fin).toLocaleDateString('fr-FR')}
                  </div>
                  {(Number(cotis.remise_taux) > 0 || Number(cotis.reste_a_payer) > 0) && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {Number(cotis.remise_taux) > 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          -{Number(cotis.remise_taux)}% {cotis.remise_motif || 'Remise'}
                        </span>
                      )}
                      {Number(cotis.reste_a_payer) > 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-300">
                          Reste : {formatDA(cotis.reste_a_payer)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                    {formatDA(cotis.montant_paye)}
                  </div>
                  <div className="mt-0.5">{getPaymentModeBadge(cotis.mode_paiement)}</div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(cotis)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold flex items-center gap-1 border-0 cursor-pointer"
                >
                  <Edit size={13} /> Modifier
                </button>
                <button
                  type="button"
                  onClick={() => onGenerateReceipt(cotis, true)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-bold flex items-center gap-1 border-0 cursor-pointer"
                >
                  <Download size={13} /> Reçu
                </button>
                {wpPhone && (
                  <a
                    href={`https://wa.me/${wpPhone}?text=${encodeURIComponent(
                      `Bonjour ${cotis.athletes?.prenom}, voici la confirmation de votre paiement de ${formatDA(
                        cotis.montant_paye
                      )} pour la cotisation Ovia Sport (valable jusqu'au ${new Date(
                        cotis.periode_couverte_fin
                      ).toLocaleDateString('fr-FR')}). Merci !`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1 no-underline"
                  >
                    <MessageCircle size={13} /> WA
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteClick(cotis)}
                  className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 border-0 cursor-pointer"
                  aria-label="Supprimer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Vue Tableau Desktop (>= md) */}
      <div className="hidden md:block table-responsive overflow-x-auto">
      <table style={{ minWidth: '850px' }}>
        <thead>
          <tr>
            <th>Date</th>
            <th>Adhérent</th>
            <th>Montant</th>
            <th>Mode (Tags)</th>
            <th>Période Couverte</th>
            <th style={{ textAlign: 'right' }}>Actions (PDF / WA)</th>
          </tr>
        </thead>
        <tbody>
          {cotisations.map((cotis) => {
            const athleteName = cotis.athletes
              ? `${cotis.athletes.nom} ${cotis.athletes.prenom}`
              : 'Inconnu';
            const wpPhone = cotis.athletes
              ? formatWhatsAppPhone(
                  cotis.athletes.telephone ||
                    cotis.athletes.contact_urgence ||
                    cotis.athletes.telephone_tuteur
                )
              : null;

            return (
              <tr key={cotis.id}>
                <td className="text-xs text-muted">
                  <div>{new Date(cotis.date_paiement).toLocaleDateString('fr-FR')}</div>
                  {cotis.numero_recu && (
                    <div className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">
                      {cotis.numero_recu}
                    </div>
                  )}
                </td>
                <td className="font-semibold text-sm">{athleteName}</td>
                <td className="font-bold text-emerald-500">
                  <div>{formatDA(cotis.montant_paye)}</div>
                  {Number(cotis.remise_taux) > 0 && (
                    <div className="text-[10px] font-bold text-indigo-500">
                      -{Number(cotis.remise_taux)}% {cotis.remise_motif || ''}
                    </div>
                  )}
                  {Number(cotis.reste_a_payer) > 0 && (
                    <div className="text-[10px] font-bold text-rose-500">
                      Reste : {formatDA(cotis.reste_a_payer)}
                    </div>
                  )}
                </td>
                <td>{getPaymentModeBadge(cotis.mode_paiement)}</td>
                <td className="text-xs">
                  Jusqu'au {new Date(cotis.periode_couverte_fin).toLocaleDateString('fr-FR')}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div className="flex justify-end items-center gap-1.5">
                    <button
                      onClick={() => onEdit(cotis)}
                      className="btn-secondary flex items-center justify-center p-1.5 rounded text-amber-500 hover:bg-amber-500/10 cursor-pointer"
                      title="Modifier cet encaissement"
                    >
                      <Edit size={14} />
                    </button>
                    <button
                      onClick={() => onGenerateReceipt(cotis, true)}
                      className="btn-secondary flex items-center justify-center p-1.5 rounded text-indigo-500 hover:bg-indigo-500/10 cursor-pointer"
                      title="Télécharger Reçu PDF"
                    >
                      <Download size={14} />
                    </button>
                    {wpPhone && (
                      <a
                        href={`https://wa.me/${wpPhone}?text=${encodeURIComponent(
                          `Bonjour ${cotis.athletes?.prenom}, voici la confirmation de votre paiement de ${formatDA(
                            cotis.montant_paye
                          )} pour la cotisation Ovia Sport (valable jusqu'au ${new Date(
                            cotis.periode_couverte_fin
                          ).toLocaleDateString('fr-FR')}). Merci !`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary flex items-center justify-center p-1.5 rounded text-[#25D366] hover:bg-[#25D366]/10"
                        title="Envoyer Reçu WhatsApp"
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}
                    <button
                      onClick={() => onDeleteClick(cotis)}
                      className="btn-secondary flex items-center justify-center p-1.5 rounded text-red-500 hover:text-red-600 hover:bg-red-500/10 cursor-pointer"
                      title="Supprimer cet encaissement"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </>
  );
}
