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
 * Calcule le nombre de séances consommées sur le cycle courant (non destructif).
 * Si `cartes_acces.quota_reset_at` est défini, ne compte que les présences
 * postérieures à cette date tout en préservant l'historique annuel en base.
 */
export const getCyclePresencesCount = (athlete) => {
  const presences = Array.isArray(athlete?.presences) ? athlete.presences : [];
  if (presences.length === 0) return 0;

  const card = Array.isArray(athlete?.cartes_acces)
    ? athlete.cartes_acces[0]
    : athlete?.cartes_acces;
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
 * Détermine le statut de cotisation (payé ou en attente/expiré)
 */
export const getCotisationStatus = (cotisationsArr, cardStatut) => {
  if (!cotisationsArr || cotisationsArr.length === 0) {
    return { type: 'pending', label: 'En attente' };
  }
  const sorted = [...cotisationsArr].sort(
    (a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin)
  );
  const latest = sorted[0];
  const endDate = new Date(latest.periode_couverte_fin);
  const now = new Date();

  const monthNames = ['Janv', 'Fév', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
  const monthName = monthNames[endDate.getMonth()];

  if (endDate < now || cardStatut === 'EXPIREE' || cardStatut === 'SUSPENDUE') {
    return { type: 'expired', label: `Expiré (${monthName})` };
  } else {
    return { type: 'paid', label: `Payé (${monthName})` };
  }
};

/**
 * Règle de décision Smart Access pour les tourniquets et le contrôle bassin
 */
export const getSmartAccess = (athlete) => {
  const cardStatut =
    athlete.cartes_acces?.statut ||
    (Array.isArray(athlete.cartes_acces) && athlete.cartes_acces[0]?.statut) ||
    'ACTIVE';
  const presencesCount = getCyclePresencesCount(athlete);
  const cotisations = athlete.cotisations || [];
  const maxSessions = DEFAULT_SESSION_QUOTA || 8;

  const sortedCotis = [...cotisations].sort(
    (a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin)
  );
  const latestCotis = sortedCotis[0];
  const isCotisPaid = latestCotis && new Date(latestCotis.periode_couverte_fin) >= new Date();

  if (cardStatut === 'SUSPENDUE' || cardStatut === 'BLOQUE') {
    return {
      code: 'BLOQUE',
      label: 'Accès Bloqué',
      sublabel: 'Carte suspendue',
      variant: 'danger'
    };
  }

  if (presencesCount >= maxSessions) {
    return {
      code: 'BLOQUE',
      label: 'Accès Bloqué',
      sublabel: `Quota ${maxSessions}/${maxSessions} épuisé`,
      variant: 'danger'
    };
  }

  if (isCotisPaid) {
    return {
      code: 'AUTORISE',
      label: 'Accès Autorisé',
      sublabel: `${Math.max(0, maxSessions - presencesCount)} séance(s) rest.`,
      variant: 'success'
    };
  }

  if (presencesCount <= 2) {
    return {
      code: 'TOLERANCE',
      label: `Tolérance Essai (${presencesCount}/2)`,
      sublabel: "Période d'essai",
      variant: 'warning'
    };
  }

  return {
    code: 'BLOQUE',
    label: 'Accès Bloqué',
    sublabel: 'Cotis. impayée',
    variant: 'danger'
  };
};
