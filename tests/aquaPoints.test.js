import { describe, it, expect } from 'vitest';
import { calculateAquaPoints, normalizeSexKey } from '../src/utils/aquaPoints.js';

describe('aquaPoints — Barèmes différenciés sexe & bassin', () => {
  it('normalise les libellés de sexe', () => {
    expect(normalizeSexKey('Femme')).toBe('F');
    expect(normalizeSexKey('F')).toBe('F');
    expect(normalizeSexKey('Homme')).toBe('M');
    expect(normalizeSexKey(null)).toBe('M');
  });

  it('retourne 0 pour un temps invalide ou nul', () => {
    expect(calculateAquaPoints({ eventId: '50_NL', seconds: 0 })).toBe(0);
    expect(calculateAquaPoints({ eventId: '50_NL', seconds: -5 })).toBe(0);
    expect(calculateAquaPoints({ eventId: '50_NL', seconds: NaN })).toBe(0);
  });

  it('différencie Homme / Femme et 25m / 50m', () => {
    const male50m = calculateAquaPoints({ eventId: '50_NL', seconds: 25, sexe: 'Homme', bassin: '50m' });
    const female50m = calculateAquaPoints({ eventId: '50_NL', seconds: 25, sexe: 'Femme', bassin: '50m' });
    const male25m = calculateAquaPoints({ eventId: '50_NL', seconds: 25, sexe: 'Homme', bassin: '25m' });
    expect(female50m).toBeGreaterThan(male50m);
    expect(male50m).toBeGreaterThan(male25m);
  });
});
