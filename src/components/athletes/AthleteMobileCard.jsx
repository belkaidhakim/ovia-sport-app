import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Phone,
  Timer,
  QrCode,
  Edit,
  FileText,
  Trash2,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Clock,
  MessageCircle
} from 'lucide-react';
import { getAgeAndCategory, getCotisationStatus, getSmartAccess, getCyclePresencesCount } from '../../utils/athleteHelpers';
import { getSwimmingCategory } from '../../utils/swimmingCategories';
import { APP_EVENTS, DEFAULT_SESSION_QUOTA } from '../../config/constants';

const AthleteMobileCard = React.memo(function AthleteMobileCard({
  athlete,
  isSelected,
  onToggleSelect,
  siblingInfo,
  onToggleMedicalCert,
  onOpenSmartAccess,
  onOpenChronos,
  onOpenBadge,
  onOpenWhatsApp,
  onArchive,
  onDownloadPdfForm,
  onResetPresences,
  isEntraineur = false
}) {
  const initiales = `${(athlete.nom?.[0] || '').toUpperCase()}${(athlete.prenom?.[0] || '').toUpperCase()}`;
  const seancesEffectuees = getCyclePresencesCount(athlete);
  const seancesMax = DEFAULT_SESSION_QUOTA || 8;
  const pourcentageSeances = Math.min(100, Math.round((seancesEffectuees / seancesMax) * 100));

  const { age } = getAgeAndCategory(athlete.date_naissance, athlete.sexe);
  const swimCat = getSwimmingCategory(athlete);
  const cotisInfo = getCotisationStatus(athlete.cotisations, athlete.cartes_acces);
  const smartAccess = getSmartAccess(athlete);

  const handleOpenDrawer = () => {
    window.dispatchEvent(
      new CustomEvent(APP_EVENTS.OPEN_ATHLETE_DRAWER, { detail: athlete })
    );
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-all shadow-xs ${
        isSelected
          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-600'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
      }`}
    >
      {/* Ligne 1 : Checkbox + Avatar + Nom + Smart Access */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(athlete.id)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0 cursor-pointer"
            aria-label={`Sélectionner ${athlete.nom} ${athlete.prenom}`}
          />

          <button
            type="button"
            onClick={handleOpenDrawer}
            className="shrink-0 bg-transparent border-0 p-0 cursor-pointer"
          >
            {athlete.photo ? (
              <img
                src={athlete.photo}
                alt={athlete.prenom}
                loading="lazy"
                decoding="async"
                className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center font-black text-xs border ${
                  athlete.sexe === 'F'
                    ? 'bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800'
                    : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                }`}
              >
                {initiales || 'OS'}
              </div>
            )}
          </button>

          <div className="min-w-0">
            <button
              type="button"
              onClick={handleOpenDrawer}
              className="text-sm font-black text-slate-900 dark:text-white truncate block max-w-full text-left bg-transparent border-0 p-0 cursor-pointer"
            >
              {athlete.nom?.toUpperCase()} {athlete.prenom}
            </button>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 truncate max-w-[130px]">
                {athlete.groupes?.nom || athlete.groupe || 'Sans groupe'}
              </span>
              {swimCat?.simpleName && swimCat.simpleName !== 'N/A' && (
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase"
                  style={{ backgroundColor: swimCat.badgeBg, color: swimCat.color }}
                >
                  {swimCat.simpleName}{age ? ` · ${age}a` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Badge Smart Access cliquable */}
        <button
          type="button"
          onClick={() => onOpenSmartAccess(athlete)}
          className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide shrink-0 border cursor-pointer flex items-center gap-1 ${
            smartAccess.code === 'AUTORISE'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : smartAccess.code === 'TOLERANCE'
              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {smartAccess.code === 'AUTORISE' ? (
            <ShieldCheck className="w-3 h-3" />
          ) : smartAccess.code === 'TOLERANCE' ? (
            <Clock className="w-3 h-3" />
          ) : (
            <ShieldAlert className="w-3 h-3" />
          )}
          <span>{smartAccess.code === 'AUTORISE' ? 'OK' : smartAccess.code === 'TOLERANCE' ? 'Essai' : 'Bloqué'}</span>
        </button>
      </div>

      {/* Ligne 2 : Statuts compacts (Téléphone, Médical, Cotisation, Fratrie) */}
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[11px]">
        {athlete.telephone && (
          <a
            href={`tel:${athlete.telephone}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold no-underline"
          >
            <Phone className="w-3 h-3 text-slate-400" />
            <span>{athlete.telephone}</span>
          </a>
        )}

        {(athlete.has_certificat_medical || athlete.certificat_medical || athlete.has_extrait_naissance || athlete.extrait_naissance || athlete.has_autorisation_parentale || athlete.autorisation_parentale) && (
          <button
            type="button"
            onClick={handleOpenDrawer}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 cursor-pointer"
          >
            <FileText className="w-3 h-3" />
            <span>
              {[
                athlete.has_certificat_medical || athlete.certificat_medical,
                athlete.has_extrait_naissance || athlete.extrait_naissance,
                athlete.has_autorisation_parentale || athlete.autorisation_parentale,
              ].filter(Boolean).length}/3 pièces
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleMedicalCert(athlete.id, athlete.certificat_medical_valide)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold border cursor-pointer ${
            athlete.certificat_medical_valide
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
          }`}
        >
          <CheckCircle2 className="w-3 h-3" />
          <span>{athlete.certificat_medical_valide ? 'Médical OK' : 'Sans Certif'}</span>
        </button>

        {!isEntraineur && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold border ${
              cotisInfo.type === 'paid'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60'
            }`}
          >
            {cotisInfo.type === 'paid'
              ? `Payé · ${cotisInfo.dateStr || ''}`
              : cotisInfo.type === 'expired'
                ? cotisInfo.label
                : 'Cotis. à régler'}
          </span>
        )}

        {siblingInfo && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
            Fratrie -{siblingInfo.discountPercent}%
          </span>
        )}
      </div>

      {/* Ligne 3 : Barre d'assiduité compacte */}
      <div className="mt-2.5 flex items-center gap-2.5">
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
          Séances : <strong className={seancesEffectuees >= seancesMax ? 'text-rose-500' : 'text-slate-900 dark:text-white'}>{seancesEffectuees}/{seancesMax}</strong>
        </span>
        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              seancesEffectuees >= seancesMax ? 'bg-rose-500' : seancesEffectuees >= 6 ? 'bg-amber-500' : 'bg-blue-600'
            }`}
            style={{ width: `${pourcentageSeances}%` }}
          />
        </div>
        {seancesEffectuees > 0 && (
          <button
            type="button"
            onClick={() => onResetPresences(athlete)}
            className="p-1 rounded-md text-slate-400 hover:text-blue-500 bg-transparent border-0 cursor-pointer"
            title="Réinitialiser à 0/8"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Ligne 4 : Barre d'actions tactiles (0 menu coupé) */}
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-6 gap-1">
        <button
          type="button"
          onClick={() => onOpenWhatsApp?.(athlete)}
          className="py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenBadge(athlete)}
          className="py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5 text-sky-500" />
          <span>Badge</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenChronos(athlete)}
          className="py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-amber-500/15 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
        >
          <Timer className="w-3.5 h-3.5 text-amber-500" />
          <span>Chronos</span>
        </button>

        <button
          type="button"
          onClick={() => onDownloadPdfForm(athlete)}
          className="py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-indigo-500/15 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-indigo-500" />
          <span>PDF</span>
        </button>

        {!isEntraineur ? (
          <Link
            to={`/athletes/edit/${athlete.id}`}
            className="py-2 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-sky-400 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 no-underline"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Modifier</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleOpenDrawer}
            className="py-2 rounded-xl bg-blue-600/10 text-blue-600 dark:text-sky-400 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Fiche</span>
          </button>
        )}

        {!isEntraineur ? (
          <button
            type="button"
            onClick={() => onArchive(athlete)}
            className="py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Archiver</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenSmartAccess(athlete)}
            className="py-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 border-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Accès</span>
          </button>
        )}
      </div>
    </div>
  );
});

export default AthleteMobileCard;

