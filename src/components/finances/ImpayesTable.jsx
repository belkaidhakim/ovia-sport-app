import React from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { Button } from '../ui';
import { formatDA, formatWhatsAppPhone } from '../../utils/formatters';

export default function ImpayesTable({
  expiredList = [],
  cotisationAdhesion = 3000,
  isDark = false
}) {
  if (expiredList.length === 0) {
    return (
      <div className="text-center py-8 text-emerald-500 font-bold">
        <CheckCircle2 size={32} className="mx-auto mb-2 opacity-50" />
        Aucun impayé !
      </div>
    );
  }

  return (
    <>
      {/* Vue Cartes Mobile / Android (< md) */}
      <div className="md:hidden space-y-2.5">
        {expiredList.map((cotis) => {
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
          const tarif = cotisationAdhesion || 3000;
          const isNeverPaid = Boolean(cotis.isNeverPaid || !cotis.periode_couverte_fin);
          const retardDays = isNeverPaid
            ? null
            : Math.max(
                0,
                Math.floor((new Date() - new Date(cotis.periode_couverte_fin)) / (1000 * 60 * 60 * 24))
              );
          const waText = isNeverPaid
            ? `Bonjour ${cotis.athletes?.prenom}, aucun règlement n'a encore été enregistré pour votre cotisation Ovia Sport (${formatDA(tarif)}). Merci de régulariser la situation à la réception. Sportivement.`
            : `Bonjour ${cotis.athletes?.prenom}, sauf erreur de notre part, votre cotisation Ovia Sport de ${formatDA(tarif)} a expiré le ${cotis.endDateStr}. Merci de régulariser la situation à la réception. Sportivement.`;
          return (
            <div
              key={`mob-imp-${cotis.id}`}
              className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {athleteName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {cotis.athletes?.groupes?.nom || cotis.athletes?.groupe || '-'} · {isNeverPaid ? 'Aucun paiement enregistré' : `Expiré le ${cotis.endDateStr}`}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/15 text-rose-500">
                    {isNeverPaid ? 'Jamais payé' : `+${retardDays}j retard`}
                  </span>
                  <div className="text-xs font-extrabold text-rose-500 mt-0.5">
                    {formatDA(tarif)}
                  </div>
                </div>
              </div>

              {wpPhone && (
                <a
                  href={`https://wa.me/${wpPhone}?text=${encodeURIComponent(waText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 no-underline"
                >
                  <MessageCircle size={14} /> Relancer sur WhatsApp
                </a>
              )}
            </div>
          );
        })}
      </div>

      {/* Vue Tableau Desktop (>= md) */}
      <div className="hidden md:block table-responsive overflow-x-auto">
      <table style={{ minWidth: '700px' }}>
        <thead>
          <tr>
            <th>Adhérent</th>
            <th>Groupe (Tarif)</th>
            <th>Date d'expiration</th>
            <th>Retard</th>
            <th style={{ textAlign: 'right' }}>Relance Rapide</th>
          </tr>
        </thead>
        <tbody>
          {expiredList.map((cotis) => {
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
            const tarif = cotisationAdhesion || 3000;
            const isNeverPaid = Boolean(cotis.isNeverPaid || !cotis.periode_couverte_fin);
            const retardDays = isNeverPaid
              ? null
              : Math.max(
                  0,
                  Math.floor((new Date() - new Date(cotis.periode_couverte_fin)) / (1000 * 60 * 60 * 24))
                );
            const waText = isNeverPaid
              ? `Bonjour ${cotis.athletes?.prenom}, aucun règlement n'a encore été enregistré pour votre cotisation Ovia Sport (${formatDA(tarif)}). Merci de régulariser la situation à la réception. Sportivement.`
              : `Bonjour ${cotis.athletes?.prenom}, sauf erreur de notre part, votre cotisation Ovia Sport de ${formatDA(tarif)} a expiré le ${cotis.endDateStr}. Merci de régulariser la situation à la réception. Sportivement.`;

            return (
              <tr
                key={`imp-${cotis.id}`}
                style={{
                  backgroundColor: isDark
                    ? 'rgba(245, 158, 11, 0.05)'
                    : 'rgba(245, 158, 11, 0.03)'
                }}
              >
                <td className="font-semibold text-sm">{athleteName}</td>
                <td className="text-xs text-muted">
                  {cotis.athletes?.groupes?.nom || cotis.athletes?.groupe || '-'} <br />
                  <span className="text-[10px] text-red-400">Dû : {formatDA(tarif)}</span>
                </td>
                <td className="text-xs font-bold text-orange-500">{cotis.endDateStr}</td>
                <td className="text-xs font-bold text-red-500">
                  {isNeverPaid ? 'À régulariser' : `${retardDays} jour(s)`}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {wpPhone ? (
                    <a
                      href={`https://wa.me/${wpPhone}?text=${encodeURIComponent(waText)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Button
                        variant="secondary"
                        style={{
                          backgroundColor: 'rgba(37, 211, 102, 0.1)',
                          color: '#25D366',
                          borderColor: 'transparent',
                          padding: '0.35rem 0.75rem',
                          fontSize: '0.75rem'
                        }}
                      >
                        <MessageCircle size={14} style={{ marginRight: '6px' }} /> Relancer
                      </Button>
                    </a>
                  ) : (
                    <span className="text-[10px] text-muted italic">Pas de numéro</span>
                  )}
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
