import { describe, it, expect, vi, afterEach } from 'vitest';
import { calculateInsuranceStatus } from '../src/utils/insuranceHelpers.js';

describe('insuranceHelpers — calculateInsuranceStatus', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retourne NON_ASSURE quand aucune assurance ou date_fin absente', () => {
    expect(calculateInsuranceStatus(null).code).toBe('NON_ASSURE');
    expect(calculateInsuranceStatus({}).code).toBe('NON_ASSURE');
    expect(calculateInsuranceStatus(null).isCovered).toBe(false);
  });

  it('retourne EXPIREE quand date_fin est dépassée', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    const res = calculateInsuranceStatus({ date_fin: '2026-06-10' });
    expect(res.code).toBe('EXPIREE');
    expect(res.daysLeft).toBe(-5);
    expect(res.isCovered).toBe(false);
  });

  it('retourne EXPIRE_BIENTOT quand il reste entre 0 et 30 jours', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    const res = calculateInsuranceStatus({ date_fin: '2026-07-05' });
    expect(res.code).toBe('EXPIRE_BIENTOT');
    expect(res.daysLeft).toBe(20);
    expect(res.isCovered).toBe(true);
  });

  it('retourne A_JOUR quand il reste plus de 30 jours', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    const res = calculateInsuranceStatus({ date_fin: '2026-09-15' });
    expect(res.code).toBe('A_JOUR');
    expect(res.daysLeft).toBeGreaterThan(30);
    expect(res.isCovered).toBe(true);
  });

  it('retourne NON_ASSURE (non couvert) si date_fin est invalide', () => {
    const res = calculateInsuranceStatus({ date_fin: 'date-invalide' });
    expect(res.code).toBe('NON_ASSURE');
    expect(res.isCovered).toBe(false);
    expect(res.daysLeft).toBeNull();
  });
});
