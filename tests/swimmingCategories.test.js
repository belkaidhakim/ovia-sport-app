import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/supabaseClient', () => ({
  supabase: {
    from: () => ({ select: () => ({}) }),
  },
}));

import { extractBirthYear, getSwimmingCategory } from '../src/utils/swimmingCategories.js';

describe('swimmingCategories — Grille FANA 2026 / 2027', () => {
  it('extrait correctement l’année quel que soit le format', () => {
    expect(extractBirthYear('2015-04-12')).toBe(2015);
    expect(extractBirthYear('12/04/2015')).toBe(2015);
    expect(extractBirthYear('2017')).toBe(2017);
    expect(extractBirthYear(2016)).toBe(2016);
    expect(extractBirthYear(new Date(2014, 0, 10))).toBe(2014);
    expect(extractBirthYear(null)).toBeNull();
  });

  it('classe chaque tranche d’âge selon la grille officielle 2026/2027', () => {
    expect(getSwimmingCategory('2018-06-01').name).toBe('École de Natation');
    expect(getSwimmingCategory('2020-01-01').name).toBe('École de Natation');
    expect(getSwimmingCategory('2017-03-15').name).toBe('Poussins');
    expect(getSwimmingCategory('2016-08-20').name).toBe('Benjamins');
    expect(getSwimmingCategory('2015-01-10').name).toBe('Benjamins');
    expect(getSwimmingCategory('2014-05-05').name).toBe('Minimes');
    expect(getSwimmingCategory('2013-11-30').name).toBe('Minimes');
    expect(getSwimmingCategory('2012-02-14').name).toBe('Cadets');
    expect(getSwimmingCategory('2011-09-09').name).toBe('Cadets');
    expect(getSwimmingCategory('2010-04-01').name).toBe('Juniors');
    expect(getSwimmingCategory('2009-12-31').name).toBe('Juniors');
    expect(getSwimmingCategory('2008-07-07').name).toBe('Seniors');
    expect(getSwimmingCategory('1998-02-02').name).toBe('Seniors');
  });
});
