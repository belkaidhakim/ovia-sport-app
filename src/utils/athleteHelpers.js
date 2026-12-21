/**
 * =====================================================
 * OVIA SPORT — Athlete Business Helpers
 * =====================================================
 * Utilitaires centralisés pour le calcul des statuts
 * d'adhésion, d'accès bassin (Smart Access) et de catégorie d'âge.
 */

import { getSwimmingCategory } from './swimmingCategories';
import { DEFAULT_SESSION_QUOTA } from '../config/constants';

/**
 * Retourne le statut brut de la carte d'accès (`ACTIVE`, `SUSPENDUE`, etc.)
 * que `athlete.cartes_acces` soit un objet ou un tableau PostgREST.
 */
export const getCardObj = (athleteOrCard) => {
  const raw = athleteOrCard?.cartes_acces !== undefined ? athleteOrCard.cartes_acces : athleteOrCard;
  return Array.isArray(raw) ? raw[0] || null : raw || null;
};

export const getCardStatut = (athleteOrCard) => {
  if (typeof athleteOrCard === 'string') return athleteOrCard;
  const card = getCardObj(athleteOrCard);
  return card?.statut || 'ACTIVE';
};

/**
 * Vérifie si une date de fin de couverture (`periode_couverte_fin` ou `date_fin`)
 * couvre encore la journée d'aujourd'hui (fin de journée locale 23:59:59.999).
 * Évite le décalage UTC qui marquait un membre "expiré" dès 01h00 le jour même.
 */
export const isDateCoveredToday = (dateValue) => {
  if (!dateValue) return false;
  const end = new Date(dateValue);
  if (isNaN(end.getTime())) return false;
  end.setHours(23, 59, 59, 999);
  return end.getTime() >= Date.now();
};

/**
 * Calcule le nombre de séances consommées sur le cycle courant (non destructif).
 * Si `cartes_acces.quota_reset_at` est défini, ne compte que les présences
 * postérieures à cette date tout en préservant l'historique annuel en base.
 */
export const getCyclePresencesCount = (athlete) => {
  const presences = Array.isArray(athlete?.presences) ? athlete.presences : [];
  if (presences.length === 0) return 0;

  const card = getCardObj(athlete);
  const resetAt = card?.quota_reset_at;

  if (!resetAt) return presences.length;

  const resetMs = new Date(resetAt).getTime();
  if (isNaN(resetMs)) return presences.length;

  return presences.filter((p) => {
    const scanDate = p?.date_scan || p?.created_at;
    if (!scanDate) return false;
    const scanMs = new Date(scanDate).getTime();
    return !isNaN(scanMs) && scanMs >= resetMs;
  }).length;
};

/**
 * Calcule l'âge et la catégorie de natation d'un athlète
 */
export const getAgeAndCategory = (dateNaissance, sexe = null) => {
  if (!dateNaissance) return { age: null, category: 'N/A', dateStr: '-' };
  const birth = new Date(dateNaissance);
  if (isNaN(birth.getTime())) return { age: null, category: 'N/A', dateStr: '-' };

  const cat = getSwimmingCategory(dateNaissance, sexe);
  return {
    age: cat.age,
    category: cat.simpleName,
    catBadge: cat.catBadge,
    fanaCategory: cat.fanaCategory,
    dateStr: birth.toLocaleDateString('fr-FR')
  };
};

/**
 * Détermine le statut de cotisation (payé, expiré ou en attente).
 * Accepte `cardOrStatut` sous forme de chaîne OU d'objet/tableau `cartes_acces`.
 */
export const getCotisationStatus = (cotisationsArr, cardOrStatut) => {
  const card = typeof cardOrStatut === 'object' ? getCardObj(cardOrStatut) : null;
  const cardStatut = typeof cardOrStatut === 'string' ? cardOrStatut : card?.statut;

  const validCotis = Array.isArray(cotisationsArr)
    ? cotisationsArr.filter((c) => c?.periode_couverte_fin && !isNaN(new Date(c.periode_couverte_fin).getTime()))
    : [];

  if (validCotis.length === 0) {
    // Repli cohérent avec le tableau de bord si la date du dernier paiement est récente (< 30j) et carte ACTIVE
    if (card?.date_dernier_paiement && cardStatut === 'ACTIVE') {
      const payDate = new Date(card.date_dernier_paiement);
      if (!isNaN(payDate.getTime())) {
        const estEnd = new Date(payDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const monthNames = ['Janv', 'Fév', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
        if (isDateCoveredToday(estEnd)) {
          return {
            type: 'paid',
            label: `Payé (${monthNames[estEnd.getMonth()]})`,
            dateStr: estEnd.toLocaleDateString('fr-FR'),
            endDate: estEnd,
          };
        }
        return {
          type: 'expired',
          label: `Expiré (${monthNames[estEnd.getMonth()]})`,
          dateStr: estEnd.toLocaleDateString('fr-FR'),
          endDate: estEnd,
        };
      }
    }
    return { type: 'pending', label: 'En attente', dateStr: null, endDate: null };
  }

  const sorted = [...validCotis].sort(
    (a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin)
  );
  const latest = sorted[0];
  const endDate = new Date(latest.periode_couverte_fin);
  const monthNames = ['Janv', 'Fév', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
  const monthName = monthNames[endDate.getMonth()];
  const dateStr = endDate.toLocaleDateString('fr-FR');

  const isCovered = isDateCoveredToday(endDate);
  if (!isCovered || cardStatut === 'EXPIREE') {
    return { type: 'expired', label: `Expiré (${monthName})`, dateStr, endDate };
  }
  return { type: 'paid', label: `Payé (${monthName})`, dateStr, endDate };
};

/**
 * Évalue le statut de conformité du certificat médical d'aptitude à la natation.
 * Prend en compte la validation manuelle par le club ET la date d'expiration (si renseignée).
 */
export const getMedicalStatus = (athlete) => {
  const rawExpiry = athlete?.certificat_medical_date_expiration;
  let expiryDate = null;
  let expiryDateStr = null;

  if (rawExpiry) {
    const parsed = new Date(rawExpiry);
    if (!isNaN(parsed.getTime())) {
      expiryDate = parsed;
      expiryDateStr = parsed.toLocaleDateString('fr-FR');
      if (!isDateCoveredToday(rawExpiry)) {
        return {
          status: 'EXPIRE',
          label: `Certif. expiré (${expiryDateStr})`,
          expiryDate,
          expiryDateStr,
        };
      }
    }
  }

  if (athlete?.certificat_medical_valide) {
    return {
      status: 'VALIDE',
      label: expiryDateStr ? `Certif. valide jusqu'au ${expiryDateStr}` : 'Certif. valide',
      expiryDate,
      expiryDateStr,
    };
  }

  return {
    status: 'MANQUANT',
    label: athlete?.certificat_medical ? 'Certif. à valider' : 'Certif. manquant',
    expiryDate,
    expiryDateStr,
  };
};

/**
 * Règle unique et centralisée de décision Smart Access (Admin, Scanner, Portail, Dashboard).
 * - Carte SUSPENDUE / BLOQUE => BLOQUE
 * - Option strictMedical: true et certificat médical non VALIDE => BLOQUE
 * - Quota >= 8 séances sur le cycle courant => BLOQUE (QUOTA_EXCEDE)
 * - Cotisation à jour (y compris dernier jour inclus jusqu'à 23h59) => AUTORISE
 * - Sans cotisation à jour mais < 2 séances consommées (0 ou 1) => TOLERANCE (2 essais max)
 * - Sinon (>= 2 séances sans cotisation) => BLOQUE
 */
export const evaluateAthleteAccess = (athlete, options = {}) => {
  const card = getCardObj(athlete);
  const cardStatut = card?.statut || 'ACTIVE';
  const presencesCount = getCyclePresencesCount(athlete);
  const maxSessions = DEFAULT_SESSION_QUOTA || 8;
  const remainingSessions = Math.max(0, maxSessions - presencesCount);
  const cotisStatus = getCotisationStatus(athlete?.cotisations, card);
  const isCotisPaid = cotisStatus.type === 'paid';
  const medicalStatus = getMedicalStatus(athlete);

  if (cardStatut === 'SUSPENDUE' || cardStatut === 'BLOQUE') {
    return {
      code: 'BLOQUE',
      scannerState: 'BLOQUE',
      label: 'Accès Bloqué',
      sublabel: 'Carte suspendue',
      blockReason: "Carte suspendue par l'administration",
      variant: 'danger',
      presencesCount,
      remainingSessions,
      maxSessions,
      isCotisPaid,
      cotisStatus,
      medicalStatus,
    };
  }

  if (options?.strictMedical === true && medicalStatus.status !== 'VALIDE') {
    return {
      code: 'BLOQUE',
      scannerState: 'BLOQUE',
      label: medicalStatus.status === 'EXPIRE' ? 'Certif. Expiré' : 'Certif. Requis',
      sublabel: medicalStatus.label,
      blockReason:
        medicalStatus.status === 'EXPIRE'
          ? `Certificat médical expiré depuis le ${medicalStatus.expiryDateStr} — Renouvellement obligatoire`
          : medicalStatus.label === 'Certif. à valider'
            ? "Certificat médical en attente de validation par l'administration"
            : 'Certificat médical obligatoire manquant',
      variant: 'danger',
      presencesCount,
      remainingSessions,
      maxSessions,
      isCotisPaid,
      cotisStatus,
      medicalStatus,
    };
  }

  if (presencesCount >= maxSessions) {
    return {
      code: 'BLOQUE',
      scannerState: 'QUOTA_EXCEDE',
      label: 'Accès Bloqué',
      sublabel: `Quota ${maxSessions}/${maxSessions} épuisé`,
      blockReason: `Forfait épuisé (${maxSessions}/${maxSessions} séances effectuées) - Renouvellement requis`,
      variant: 'danger',
      presencesCount,
      remainingSessions: 0,
      maxSessions,
      isCotisPaid,
      cotisStatus,
      medicalStatus,
    };
  }

  if (isCotisPaid) {
    return {
      code: 'AUTORISE',
      scannerState: 'AUTORISE',
      label: 'Accès Autorisé',
      sublabel: `${remainingSessions} séance(s) rest.`,
      blockReason: '',
      variant: 'success',
      presencesCount,
      remainingSessions,
      maxSessions,
      isCotisPaid: true,
      cotisStatus,
      medicalStatus,
    };
  }

  // Tolérance : autorise strictement 2 séances d'essai (index 0 et 1, bloque dès 2 effectuées)
  // uniquement pour les nouveaux adhérents sans cotisation antérieure expirée (`pending`).
  if (presencesCount < 2 && cotisStatus.type !== 'expired') {
    return {
      code: 'TOLERANCE',
      scannerState: 'TOLERANCE',
      label: `Tolérance Essai (${presencesCount}/2)`,
      sublabel: "Période d'essai",
      blockReason: '',
      variant: 'warning',
      presencesCount,
      remainingSessions,
      maxSessions,
      isCotisPaid: false,
      cotisStatus,
      medicalStatus,
    };
  }

  return {
    code: 'BLOQUE',
    scannerState: 'BLOQUE',
    label: 'Accès Bloqué',
    sublabel: cotisStatus.type === 'expired' ? 'Cotis. expirée' : 'Cotis. impayée',
    blockReason:
      cotisStatus.type === 'expired'
        ? 'Cotisation expirée — Renouvellement requis'
        : "Cotisation impayée (2 séances d'essai dépassées)",
    variant: 'danger',
    presencesCount,
    remainingSessions,
    maxSessions,
    isCotisPaid: false,
    cotisStatus,
    medicalStatus,
  };
};

/**
 * Compatibilité descendante avec les composants existants
 */
export const getSmartAccess = (athlete, options) => evaluateAthleteAccess(athlete, options);
