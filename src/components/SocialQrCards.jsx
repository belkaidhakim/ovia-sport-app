import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ExternalLink, Maximize2, QrCode, X } from 'lucide-react';
import { DEFAULT_SOCIAL_LINKS } from '../config/constants';
import { formatInstagramHandle } from '../utils/socialHelper';
import { hapticTap } from '../utils/nativeBridge';

export function FacebookBrandIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0z" />
    </svg>
  );
}

export function InstagramBrandIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
    </svg>
  );
}

/**
 * Cartes Réseaux Sociaux Officiels (Facebook & Instagram) avec QR Code individuel cliquable
 */
export default function SocialQrCards({
  socialLinks = DEFAULT_SOCIAL_LINKS,
  isDark = true,
  title = 'Réseaux Officiels & QR Codes',
  subtitle = 'Scannez le QR Code ou cliquez pour suivre la vie du club Ôvia Swim (résultats, stages et photos bassin).',
}) {
  const [zoomedNetwork, setZoomedNetwork] = useState(null);

  const facebookUrl = socialLinks?.facebook || DEFAULT_SOCIAL_LINKS.facebook;
  const instagramUrl = socialLinks?.instagram || DEFAULT_SOCIAL_LINKS.instagram;
  const igHandle = formatInstagramHandle(instagramUrl);

  const networks = [
    {
      id: 'facebook',
      name: 'Facebook Officiel',
      handle: 'Ôvia Swim',
      caption: 'Actualités, photos des séances & événements du club',
      url: facebookUrl,
      cta: 'Ouvrir Facebook',
      Icon: FacebookBrandIcon,
      iconWrapCls: 'bg-[#1877F2] text-white shadow-lg shadow-[#1877F2]/30',
      badgeCls: isDark
        ? 'bg-[#1877F2]/15 text-sky-300 border-[#1877F2]/35'
        : 'bg-blue-50 text-[#1877F2] border-blue-200',
      cardBorderCls: isDark
        ? 'border-[#1877F2]/30 hover:border-[#1877F2]/60'
        : 'border-blue-200 hover:border-[#1877F2]/60',
      btnCls: 'bg-[#1877F2] hover:bg-[#1565d8] text-white shadow-md shadow-[#1877F2]/25',
    },
    {
      id: 'instagram',
      name: 'Instagram Officiel',
      handle: igHandle,
      caption: 'Reels entraînement, podiums & coulisses bord de bassin',
      url: instagramUrl,
      cta: 'Ouvrir Instagram',
      Icon: InstagramBrandIcon,
      iconWrapCls:
        'bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white shadow-lg shadow-pink-500/30',
      badgeCls: isDark
        ? 'bg-pink-500/15 text-pink-300 border-pink-400/35'
        : 'bg-pink-50 text-[#dd2a7b] border-pink-200',
      cardBorderCls: isDark
        ? 'border-pink-500/30 hover:border-pink-400/60'
        : 'border-pink-200 hover:border-pink-400/60',
      btnCls:
        'bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] hover:brightness-110 text-white shadow-md shadow-pink-500/25',
    },
  ];

  return (
    <>
      <div
        className={`rounded-3xl border p-5 sm:p-7 transition-all min-w-0 w-full ${
          isDark
            ? 'bg-slate-900/80 border-cyan-500/25 shadow-xl'
            : 'bg-white border-cyan-600/25 shadow-lg'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div className="min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                isDark
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                  : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/30'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" /> Communauté Ôvia Swim
            </span>
            <h3 className={`text-lg sm:text-xl font-black mt-2 mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
              {title}
            </h3>
            <p className={`text-xs mb-0 leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
              {subtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {networks.map((net) => {
            const Icon = net.Icon;
            return (
              <div
                key={net.id}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all min-w-0 ${
                  isDark ? 'bg-slate-950/65' : 'bg-[#f8fdff]'
                } ${net.cardBorderCls}`}
              >
                {/* En-tête réseau */}
                <div className="flex items-start justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${net.iconWrapCls}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className={`text-sm sm:text-base font-black mb-0 truncate ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                        {net.name}
                      </h4>
                      <span className={`inline-block mt-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${net.badgeCls}`}>
                        {net.handle}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Corps : QR Code cliquable + Infos + Bouton */}
                <div className="flex flex-col sm:flex-row items-center gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setZoomedNetwork(net);
                    }}
                    title={`Agrandir le QR Code ${net.name}`}
                    className="group relative p-2.5 rounded-2xl bg-white border-2 border-[#071a38]/15 shadow-md hover:shadow-lg hover:scale-[1.03] active:scale-95 transition cursor-pointer shrink-0"
                  >
                    <QRCodeSVG
                      value={net.url}
                      size={104}
                      level="M"
                      includeMargin={false}
                      fgColor="#071a38"
                    />
                    <span className="mt-1.5 flex items-center justify-center gap-1 text-[9px] font-black uppercase tracking-wider text-[#071a38]/80 group-hover:text-[#0891b2]">
                      <Maximize2 className="w-2.5 h-2.5" /> Scanner / Agrandir
                    </span>
                  </button>

                  <div className="flex-1 min-w-0 w-full text-center sm:text-left space-y-3">
                    <p className={`text-xs leading-relaxed mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      {net.caption}
                    </p>
                    <a
                      href={net.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => hapticTap()}
                      className={`min-h-[44px] w-full px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 no-underline transition active:scale-[0.98] ${net.btnCls}`}
                    >
                      <span>{net.cta}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modale QR Code Haute Lisibilité */}
      {zoomedNetwork && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomedNetwork(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white text-[#071a38] border-2 border-cyan-500/30 shadow-2xl p-6 text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedNetwork(null)}
              aria-label="Fermer le QR Code"
              className="min-w-[44px] min-h-[44px] absolute top-3 right-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#071a38] flex items-center justify-center border-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-center gap-2 mb-2">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${zoomedNetwork.iconWrapCls}`}>
                <zoomedNetwork.Icon className="w-4 h-4" />
              </div>
              <span className="text-base font-black text-[#071a38]">{zoomedNetwork.name}</span>
            </div>
            <p className="text-xs font-extrabold text-[#0891b2] mb-4">{zoomedNetwork.handle}</p>

            <div className="p-4 rounded-3xl bg-white border-2 border-[#071a38] inline-block mb-4 shadow-md">
              <QRCodeSVG
                value={zoomedNetwork.url}
                size={220}
                level="H"
                includeMargin={false}
                fgColor="#000000"
              />
            </div>

            <p className="text-[11px] text-[#1e3a5f] mb-4 leading-relaxed">
              Pointez l&apos;appareil photo d&apos;un téléphone vers ce QR Code pour ouvrir directement la page.
            </p>

            <a
              href={zoomedNetwork.url}
              target="_blank"
              rel="noreferrer"
              className={`min-h-[48px] w-full rounded-2xl text-xs font-black inline-flex items-center justify-center gap-2 no-underline transition ${zoomedNetwork.btnCls}`}
            >
              <span>{zoomedNetwork.cta}</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      )}
    </>
  );
}
