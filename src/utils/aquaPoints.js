/**
 * =====================================================
 * OVIA SPORT — Calculateur AQUA Points (ex-FINA)
 * =====================================================
 * Temps de base (en secondes) différenciés par sexe
 * (Homme / Femme) et par longueur de bassin (25m / 50m).
 * Formule officielle World Aquatics : P = 1000 * (Base / Temps)^3
 */

export const AQUA_BASE_TIMES = {
  M: {
    '50m': {
      '50_NL': 20.91, '100_NL': 46.80, '200_NL': 102.00, '400_NL': 220.07, '800_NL': 452.12,
      '50_DOS': 23.55, '100_DOS': 51.60, '200_DOS': 111.92,
      '50_BRASSE': 25.95, '100_BRASSE': 56.88, '200_BRASSE': 125.48,
      '50_PAP': 22.27, '100_PAP': 49.45, '200_PAP': 110.34,
      '100_4N': 50.00, '200_4N': 114.00, '400_4N': 242.50,
    },
    '25m': {
      '50_NL': 20.16, '100_NL': 44.84, '200_NL': 99.37, '400_NL': 212.25, '800_NL': 440.46,
      '50_DOS': 22.11, '100_DOS': 48.33, '200_DOS': 105.63,
      '50_BRASSE': 24.95, '100_BRASSE': 55.28, '200_BRASSE': 120.16,
      '50_PAP': 21.75, '100_PAP': 47.78, '200_PAP': 106.85,
      '100_4N': 49.28, '200_4N': 109.63, '400_4N': 234.81,
    },
  },
  F: {
    '50m': {
      '50_NL': 23.61, '100_NL': 51.71, '200_NL': 112.23, '400_NL': 235.38, '800_NL': 484.79,
      '50_DOS': 26.86, '100_DOS': 57.13, '200_DOS': 123.14,
      '50_BRASSE': 29.16, '100_BRASSE': 64.13, '200_BRASSE': 137.55,
      '50_PAP': 24.43, '100_PAP': 55.18, '200_PAP': 121.81,
      '100_4N': 56.50, '200_4N': 126.12, '400_4N': 264.38,
    },
    '25m': {
      '50_NL': 22.93, '100_NL': 50.25, '200_NL': 110.31, '400_NL': 231.30, '800_NL': 477.42,
      '50_DOS': 25.25, '100_DOS': 54.89, '200_DOS': 118.94,
      '50_BRASSE': 28.37, '100_BRASSE': 62.36, '200_BRASSE': 134.57,
      '50_PAP': 24.38, '100_PAP': 54.05, '200_PAP': 119.61,
      '100_4N': 56.51, '200_4N': 121.86, '400_4N': 258.94,
    },
  },
};

export function normalizeSexKey(sexe) {
  const s = String(sexe || '').trim().toLowerCase();
  if (s === 'f' || s === 'femme' || s === 'fille' || s === 'female') return 'F';
  return 'M';
}

export function calculateAquaPoints({ eventId = '50_NL', seconds, sexe = 'M', bassin = '25m' } = {}) {
  const time = Number(seconds);
  if (!Number.isFinite(time) || time <= 0) return 0;

  const sexKey = normalizeSexKey(sexe);
  const poolKey = bassin === '50m' ? '50m' : '25m';
  const baseTable = AQUA_BASE_TIMES[sexKey][poolKey];
  const baseTime = baseTable[eventId] || baseTable['50_NL'];

  const rawPoints = 1000 * Math.pow(baseTime / time, 3);
  return Math.max(0, Math.floor(rawPoints));
}
