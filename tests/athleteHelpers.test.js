import { describe, it, expect, vi, afterEach } from 'vitest';
import { isDateCoveredToday, getCotisationStatus, evaluateAthleteAccess } from '../src/utils/athleteHelpers.js';
import { formatDA, formatWhatsAppPhone } from '../src/utils/formatters.js';

describe('athleteHelpers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('isDateCoveredToday évalue correctement les échéances passées, du jour et futures', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    expect(isDateCoveredToday('2026-06-14')).toBe(false);
    expect(isDateCoveredToday('2026-06-15')).toBe(true);
    expect(isDateCoveredToday('2026-07-01')).toBe(true);
    expect(isDateCoveredToday(null)).toBe(false);
  });

  it('getCotisationStatus retourne pending sans cotisation', () => {
    expect(getCotisationStatus([], null).type).toBe('pending');
  });

  it('evaluateAthleteAccess autorise un athlète actif avec cotisation valide', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    const res = evaluateAthleteAccess({
      est_actif: true,
      cartes_acces: [{ statut: 'ACTIVE' }],
      cotisations: [{ periode_couverte_fin: '2026-07-15' }],
      presences: [],
    });
    expect(res.code).toBe('AUTORISE');
    expect(res.scannerState).toBe('AUTORISE');
  });

  it('evaluateAthleteAccess bloque une carte suspendue', () => {
    const res = evaluateAthleteAccess({
      est_actif: true,
      cartes_acces: [{ statut: 'SUSPENDUE' }],
      cotisations: [{ periode_couverte_fin: '2026-07-15' }],
      presences: [],
    });
    expect(res.code).toBe('BLOQUE');
  });

  it('evaluateAthleteAccess bloque quand le quota de 8 séances est atteint', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    const presences = Array.from({ length: 8 }, (_, i) => ({
      date_scan: new Date(2026, 5, i + 1, 10, 0, 0).toISOString(),
    }));
    const res = evaluateAthleteAccess({
      est_actif: true,
      cartes_acces: [{ statut: 'ACTIVE' }],
      cotisations: [{ periode_couverte_fin: '2026-07-15' }],
      presences,
    });
    expect(res.code).toBe('BLOQUE');
    expect(res.scannerState).toBe('QUOTA_EXCEDE');
  });
});

describe('formatters', () => {
  it('formatDA formate un montant entier ou nul', () => {
    expect(formatDA(3000)).toContain('DA');
    expect(formatDA(0)).toContain('0');
  });

  it('formatWhatsAppPhone normalise les numéros algériens locaux', () => {
    expect(formatWhatsAppPhone('0555 12 34 56')).toBe('213555123456');
    expect(formatWhatsAppPhone('+213 770 71 98 68')).toBe('213770719868');
    expect(formatWhatsAppPhone('')).toBe('');
  });
});
