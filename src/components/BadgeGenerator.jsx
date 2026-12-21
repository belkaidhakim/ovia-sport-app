import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { User, Waves } from 'lucide-react';
import { getSwimmingCategory } from '../utils/swimmingCategories';
import { CURRENT_SEASON } from '../config/constants';

export default function BadgeGenerator({ athlete, showEndDate = false }) {
  if (!athlete) return null;

  const category = getSwimmingCategory(athlete);

  let endDateStr = null;
  if (showEndDate && Array.isArray(athlete.cotisations) && athlete.cotisations.length > 0) {
    const valid = athlete.cotisations.filter(
      (c) => c?.periode_couverte_fin && !isNaN(new Date(c.periode_couverte_fin).getTime())
    );
    if (valid.length > 0) {
      const sorted = [...valid].sort(
        (a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin)
      );
      endDateStr = new Date(sorted[0].periode_couverte_fin).toLocaleDateString('fr-FR');
    }
  }

  const groupName = athlete.groupes?.nom || athlete.groupe || 'Membre';
  const qrValue = athlete.token_qr || 'OVS-UNKNOWN';
  const shortId = athlete.token_qr ? athlete.token_qr.substring(0, 12) : 'N/A';

  return (
    <div
      className="badge-card w-full max-w-[480px] sm:min-h-[285px] bg-white rounded-2xl overflow-hidden text-slate-900 mx-auto border border-slate-300 flex flex-col relative text-left"
      style={{
        boxShadow: '0 12px 32px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.08)',
        fontFamily: "'Outfit', 'Inter', sans-serif",
      }}
    >
      {/* Background Security Watermark Pattern */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background:
            'radial-gradient(circle at 90% 10%, rgba(99, 102, 241, 0.06) 0%, transparent 60%), radial-gradient(circle at 10% 90%, rgba(16, 185, 129, 0.05) 0%, transparent 60%)',
        }}
      />

      {/* Header Bar */}
      <div
        className="relative z-[1] flex items-center justify-between gap-2 px-3 py-2.5 sm:px-5 sm:py-2.5 text-white"
        style={{
          background: 'linear-gradient(135deg, #070d1e 0%, #0f172a 60%, #1e293b 100%)',
          borderBottom: '2px solid rgba(255, 255, 255, 0.25)',
        }}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <img
            src="/logo.jpg"
            alt="Logo Ovia Sport"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-white object-cover bg-white shrink-0"
            style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}
          />
          <div className="min-w-0">
            <h2 className="m-0 text-xs sm:text-[0.95rem] font-black tracking-wide text-white leading-tight truncate">
              OVIA SPORT
            </h2>
            <div className="text-[9px] sm:text-[10px] text-blue-300 font-bold tracking-wider uppercase truncate">
              Club Sportif Professionnel
            </div>
          </div>
        </div>

        <div
          className="text-[9px] sm:text-[10px] font-extrabold tracking-wider px-2 py-1 sm:px-2.5 rounded-full whitespace-nowrap uppercase flex items-center gap-1 shrink-0"
          style={{
            background: 'rgba(56, 189, 248, 0.15)',
            color: '#38bdf8',
            border: '1px solid rgba(56, 189, 248, 0.35)',
          }}
        >
          <Waves size={12} className="shrink-0" />
          <span>SECTION NATATION</span>
        </div>
      </div>

      {/* Body Content — Stacked QR bar on < sm (Android portrait), 3-column CR80 on >= sm & print */}
      <div className="relative z-[1] p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row gap-3 sm:gap-4 flex-1 sm:items-center">
        {/* Photo + Athlete Info */}
        <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0">
          {/* Photo Container */}
          <div
            className="w-[74px] h-[94px] sm:w-[92px] sm:h-[116px] bg-slate-100 rounded-xl border-2 border-slate-200 overflow-hidden shrink-0 flex items-center justify-center"
            style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.06)' }}
          >
            {athlete.photo ? (
              <img
                src={athlete.photo}
                alt="Athlète"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-slate-400 flex flex-col items-center gap-1">
                <User size={30} className="text-slate-300" />
                <span className="text-[9px] font-bold">PHOTO</span>
              </div>
            )}
          </div>

          {/* Athlete Info */}
          <div className="flex-1 min-w-0 flex flex-col justify-center">
            <div className="text-slate-500 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider">
              Nom &amp; Prénom / Name
            </div>
            <div className="text-base sm:text-[1.12rem] font-extrabold text-slate-900 leading-tight mb-1.5 break-words">
              {athlete.nom?.toUpperCase()} {athlete.prenom}
            </div>

            <div className="flex gap-3 mb-2 flex-wrap">
              <div className="min-w-0">
                <div className="text-slate-500 text-[9px] sm:text-[10px] font-bold uppercase">
                  Né(e) le
                </div>
                <div className="text-xs font-semibold text-slate-700 leading-snug">
                  {athlete.date_naissance
                    ? new Date(athlete.date_naissance).toLocaleDateString('fr-FR')
                    : '-'}
                  {athlete.lieu_naissance ? ` (${athlete.lieu_naissance})` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500 text-[9px] sm:text-[10px] font-bold uppercase">
                  Sexe
                </div>
                <div className="text-xs font-semibold text-slate-700 leading-snug">
                  {athlete.sexe || '-'}
                </div>
              </div>
            </div>

            <div className="flex gap-1.5 flex-wrap items-center">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] sm:text-xs font-black tracking-wide"
                style={{
                  backgroundColor: category.badgeBg,
                  color: category.color,
                  border: `1.5px solid ${category.color}50`,
                }}
              >
                {category.catBadge || `CAT: ${category.simpleName || 'N/A'}`}
              </span>

              <span
                className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] sm:text-xs font-extrabold truncate max-w-full"
                style={{
                  backgroundColor: 'rgba(79, 70, 229, 0.1)',
                  color: '#4f46e5',
                  border: '1.5px solid rgba(79, 70, 229, 0.25)',
                }}
              >
                {groupName}
              </span>
            </div>
          </div>
        </div>

        {/* QR Code Container */}
        <div className="flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-3 shrink-0 pt-2.5 sm:pt-0 border-t border-slate-200/80 sm:border-t-0">
          {/* Mobile-only QR helper text so the bottom row feels balanced and premium */}
          <div className="sm:hidden flex flex-col min-w-0">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
              Pass d&apos;accès numérique
            </span>
            <span className="text-xs font-mono font-extrabold text-slate-900 truncate mt-0.5">
              ID: {shortId}
            </span>
            <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1.5 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block shrink-0" />
              Prêt pour le scanner d&apos;entrée
            </span>
          </div>

          <div
            className="p-1.5 bg-white rounded-xl border border-slate-300 shrink-0"
            style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
          >
            <QRCodeSVG value={qrValue} size={82} level="M" includeMargin={false} />
          </div>

          <div className="hidden sm:block text-[9px] text-slate-500 mt-1 text-center font-bold tracking-wider">
            ID: {athlete.token_qr ? athlete.token_qr.substring(0, 10) : 'N/A'}
          </div>
        </div>
      </div>

      {/* Footer Security Ribbon */}
      <div className="relative z-[1] bg-slate-50 px-3 py-2 sm:px-5 border-t border-slate-200 flex flex-wrap justify-between items-center gap-x-2 gap-y-1 text-[10px] text-slate-500 font-bold">
        <div className="flex items-center gap-1.5 text-slate-900 tracking-wide">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
          <span>CARTE OFFICIELLE OVIA SPORT</span>
        </div>
        <div className="whitespace-nowrap">
          {showEndDate && endDateStr ? (
            <span className="text-rose-600 font-extrabold">Valide jusqu&apos;au : {endDateStr}</span>
          ) : (
            <span className="text-sky-600 font-extrabold">Saison {CURRENT_SEASON}</span>
          )}
        </div>
      </div>
    </div>
  );
}
