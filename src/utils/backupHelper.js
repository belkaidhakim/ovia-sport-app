/**
 * =====================================================
 * OVIA SPORT — Sauvegarde Globale Exportable (JSON)
 * =====================================================
 * Exporte les tables métier du club (hors mots de passe)
 * dans un fichier JSON horodaté pour archivage de direction.
 */

import { supabase } from '../supabaseClient';

export async function exportClubBackupJson() {
  const tables = [
    { name: 'athletes', limit: 5000, excludeBlobs: false },
    { name: 'groupes', limit: 200 },
    { name: 'cotisations', limit: 5000 },
    { name: 'depenses', limit: 5000 },
    { name: 'presences', limit: 5000 },
    { name: 'inscriptions', limit: 2000 },
    { name: 'assurances', limit: 2000 },
    { name: 'forfaits', limit: 200 },
    { name: 'annonces', limit: 500 },
    { name: 'clotures_caisse', limit: 1000 },
    { name: 'gels_abonnements', limit: 1000 },
    { name: 'periodes_fermeture', limit: 500 },
    { name: 'club_settings', limit: 100 },
  ];

  const payload = {
    app: 'OVIA SPORT ERP',
    exported_at: new Date().toISOString(),
    tables: {},
    warnings: [],
  };

  await Promise.all(
    tables.map(async ({ name, limit }) => {
      try {
        const selectExpr =
          name === 'club_settings'
            ? 'key, value'
            : '*';
        let query = supabase.from(name).select(selectExpr).limit(limit);
        if (name === 'club_settings') {
          query = query.neq('key', 'scanner_pin');
        }
        const { data, error } = await query;
        if (error) {
          payload.warnings.push(`${name}: ${error.message}`);
          payload.tables[name] = [];
        } else {
          payload.tables[name] = data || [];
        }
      } catch (err) {
        payload.warnings.push(`${name}: ${err?.message || 'erreur lecture'}`);
        payload.tables[name] = [];
      }
    })
  );

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `ovia-sport-backup-${stamp}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const totalRows = Object.values(payload.tables).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );

  return { filename, totalRows, warnings: payload.warnings };
}
