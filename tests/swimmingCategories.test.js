import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/supabaseClient', () => ({
  supabase: {
    from: () => ({ select: () => ({}) }),
  },
}));

import { extractBirthYear, getSwimmingCategory, detectSiblingGroups } from '../src/utils/swimmingCategories.js';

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

  it('detectSiblingGroups évite la fusion des homonymes et regroupe par famille_id ou téléphone', () => {
    const athletes = [
      { id: '1', nom: 'BENALI', prenom: 'Amina', date_naissance: '2014-01-01', contact_urgence: '0555 11 22 33' },
      { id: '2', nom: 'BENALI', prenom: 'Yacine', date_naissance: '2016-01-01', contact_urgence: '0555 99 88 77' },
      { id: '3', nom: 'HADJ', prenom: 'Lina', date_naissance: '2015-05-01', contact_urgence: '0661 44 55 66' },
      { id: '4', nom: 'MERAD', prenom: 'Rami', date_naissance: '2017-05-01', contact_urgence: '+213 661 44 55 66' },
      { id: '5', nom: 'SAID', prenom: 'Ines', date_naissance: '2013-02-01', famille_id: 'fam-42' },
      { id: '6', nom: 'SAID', prenom: 'Karim', date_naissance: '2018-02-01', famille_id: 'fam-42' },
    ];
    const map = detectSiblingGroups(athletes);
    expect(map.has('1')).toBe(false);
    expect(map.has('2')).toBe(false);
    expect(map.get('3')?.familyCount).toBe(2);
    expect(map.get('4')?.discountPercent).toBe(10);
    expect(map.get('5')?.familyCount).toBe(2);
    expect(map.get('6')?.discountPercent).toBe(10);
  });
});
