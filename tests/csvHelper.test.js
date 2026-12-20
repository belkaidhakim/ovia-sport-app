import { describe, it, expect } from 'vitest';
import {
  sanitizeCsvCell,
  sanitizeCsvRows,
  safeJsonParse,
  getSafeExternalUrl,
  toLocalDateKey,
} from '../src/utils/csvHelper.js';

describe('csvHelper — sécurité & utilitaires', () => {
  it('neutralise les formules CSV/Excel (=, +, -, @, TAB, CR)', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd|"/C calc"!A0')).toBe("'+cmd|\"/C calc\"!A0");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@IMPORTXML()')).toBe("'@IMPORTXML()");
    expect(sanitizeCsvCell('\tfoo')).toBe("'\tfoo");
    expect(sanitizeCsvCell('\rbar')).toBe("'\rbar");
  });

  it('préserve les valeurs normales, nombres et booléens', () => {
    expect(sanitizeCsvCell('Belkaid')).toBe('Belkaid');
    expect(sanitizeCsvCell(3000)).toBe(3000);
    expect(sanitizeCsvCell(true)).toBe(true);
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
  });

  it('nettoie les lignes en tableaux et objets', () => {
    const cleaned = sanitizeCsvRows([
      ['=BAD', 'OK', 100],
      { nom: '+Inject', age: 12 },
    ]);
    expect(cleaned).toEqual([
      ["'=BAD", 'OK', 100],
      { nom: "'+Inject", age: 12 },
    ]);
  });

  it('parse JSON résilient sans lever sur valeur corrompue', () => {
    expect(safeJsonParse('{"a":1}', {})).toEqual({ a: 1 });
    expect(safeJsonParse('{invalid json', [])).toEqual([]);
    expect(safeJsonParse('', 'fallback')).toBe('fallback');
    expect(safeJsonParse(null, 42)).toBe(42);
  });

  it('autorise uniquement les URLs http:// et https://', () => {
    expect(getSafeExternalUrl('https://www.instagram.com/oviaswim/')).toBe('https://www.instagram.com/oviaswim/');
    expect(getSafeExternalUrl('http://example.com/v')).toBe('http://example.com/v');
    expect(getSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(getSafeExternalUrl('not-a-url')).toBeNull();
    expect(getSafeExternalUrl('')).toBeNull();
  });

  it('formate la date en YYYY-MM-DD local (sans décalage UTC)', () => {
    const localMidnight = new Date(2026, 11, 20, 0, 15, 0);
    expect(toLocalDateKey(localMidnight)).toBe('2026-12-20');
    expect(toLocalDateKey('invalid')).toBe('');
  });
});
