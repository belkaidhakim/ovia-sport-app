/**
 * =====================================================
 * OVIA SPORT — Export CSV sécurisé (anti-injection Excel)
 * =====================================================
 */
import Papa from 'papaparse';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralise les formules CSV/Excel (=, +, -, @, TAB, CR) en préfixant d'une apostrophe.
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const str = String(value);
  return FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
}

/**
 * Neutralise toutes les cellules d'un tableau d'objets ou d'un tableau de tableaux.
 */
export function sanitizeCsvRows(rows = []) {
  return rows.map((row) => {
    if (Array.isArray(row)) {
      return row.map(sanitizeCsvCell);
    }
    if (row && typeof row === 'object') {
      const cleaned = {};
      for (const [k, v] of Object.entries(row)) {
        cleaned[k] = sanitizeCsvCell(v);
      }
      return cleaned;
    }
    return sanitizeCsvCell(row);
  });
}

/**
 * Déclenche le téléchargement d'un fichier CSV UTF-8 BOM sécurisé
 * et libère proprement l'URL objet (aucune fuite mémoire).
 */
export function downloadSafeCsv(filename, rows, { delimiter = ';', columns } = {}) {
  const safeRows = sanitizeCsvRows(rows);
  const csv = Papa.unparse(
    columns ? { fields: columns, data: safeRows } : safeRows,
    { delimiter, quotes: true }
  );
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Parse JSON résilient sans crash sur valeur localStorage corrompue.
 */
export function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Valide qu'une URL externe utilise uniquement http:// ou https:// (anti javascript:).
 */
export function getSafeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Formate une date en YYYY-MM-DD selon le fuseau horaire LOCAL (évite le bug UTC+1).
 */
export function toLocalDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
