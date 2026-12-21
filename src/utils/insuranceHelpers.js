/**
 * =====================================================
 * OVIA SPORT — Utilitaires purs Assurance
 * =====================================================
 * Sans dépendance React ni Supabase (réutilisable par les
 * services, hooks et composants sans inversion de couche).
 */

export const COMPAGNIES_ASSURANCE = [
  "SAA (Société Nationale d'Assurance)",
  'CAAT (Compagnie Algérienne des Assurances)',
  "CIAR (Compagnie Internationale d'Assurance et de Réassurance)",
  'CASH Assurances',
  'Alliance Assurances',
  'Macir Vie',
  'AXA Assurances Algérie',
  'Trust Assurances',
  'GAM Assurances',
  'Assurance Fédérale (FAN)',
  'Autre',
];

export const TYPES_COUVERTURE = [
  'Responsabilité Civile (RC) + Individuelle Accident (IA)',
  'Compétition Nationale & Déplacements',
  'Loisir & Entraînement Standard',
  'Assurance Spécifique Encadrement / Entraîneur',
];

/**
 * Calcule le statut de couverture d'assurance à partir d'une police (date locale)
 */
export function calculateInsuranceStatus(assurance) {
  if (!assurance || !assurance.date_fin) {
    return {
      code: 'NON_ASSURE',
      label: 'Non Assuré',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      daysLeft: null,
      isCovered: false,
    };
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  // Parse YYYY-MM-DD en heure locale pour éviter tout décalage UTC
  const raw = String(assurance.date_fin).trim();
  const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const end = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(raw);

  if (isNaN(end.getTime())) {
    return {
      code: 'NON_ASSURE',
      label: 'Date invalide',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      daysLeft: null,
      isCovered: false,
    };
  }

  end.setHours(0, 0, 0, 0);

  const diffTime = end.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return {
      code: 'EXPIREE',
      label: `Expirée (${Math.abs(daysLeft)}j)`,
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      daysLeft,
      isCovered: false,
    };
  }
  if (daysLeft <= 30) {
    return {
      code: 'EXPIRE_BIENTOT',
      label: `Expire dans ${daysLeft}j`,
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.12)',
      borderColor: 'rgba(245, 158, 11, 0.35)',
      daysLeft,
      isCovered: true,
    };
  }
  return {
    code: 'A_JOUR',
    label: `À jour (${daysLeft}j)`,
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
    daysLeft,
    isCovered: true,
  };
}
