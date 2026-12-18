/**
 * =====================================================
 * OVIA SPORT — Service Layer : Cotisations & Finances
 * =====================================================
 */

import { supabase } from '../supabaseClient';
import { DEFAULT_COTISATION_MONTANT, COTISATION_VALIDITY_DAYS } from '../config/constants';

// ─── Cotisations ──────────────────────────────────────────

/**
 * Récupère toutes les cotisations avec les données athlète.
 */
export async function fetchCotisations() {
  return supabase
    .from('cotisations')
    .select('*, athletes(id, nom, prenom, groupe, groupes(nom))')
    .order('date_paiement', { ascending: false });
}

/**
 * Récupère les cotisations d'un athlète spécifique.
 * @param {string} athleteId
 */
export async function fetchCotisationsByAthlete(athleteId) {
  return supabase
    .from('cotisations')
    .select('*')
    .eq('athlete_id', athleteId)
    .order('date_paiement', { ascending: false });
}

/**
 * Enregistre un paiement de cotisation pour un athlète.
 * Active automatiquement la carte d'accès via le trigger DB.
 * @param {object} params
 * @param {string} params.athleteId
 * @param {number} params.montant
 * @param {string} params.modePaiement
 * @param {string} [params.periodeFin]
 */
export async function createCotisation({ athleteId, montant, modePaiement, periodeFin }) {
  const now = new Date();
  const fin = periodeFin || new Date(now.getTime() + COTISATION_VALIDITY_DAYS * 86_400_000)
    .toISOString().split('T')[0];

  return supabase
    .from('cotisations')
    .insert([{
      athlete_id: athleteId,
      montant_paye: Number(montant) || DEFAULT_COTISATION_MONTANT,
      mode_paiement: modePaiement || 'Espèces',
      date_paiement: now.toISOString().split('T')[0],
      periode_couverte_fin: fin,
    }])
    .select()
    .maybeSingle();
}

/**
 * Enregistre des cotisations en masse (multi-athlètes).
 * @param {string[]} athleteIds
 * @param {number} montant
 * @param {string} modePaiement
 */
export async function bulkCreateCotisations(athleteIds, montant, modePaiement) {
  const now = new Date();
  const fin = new Date(now.getTime() + COTISATION_VALIDITY_DAYS * 86_400_000).toISOString().split('T')[0];
  const date = now.toISOString().split('T')[0];

  const rows = athleteIds.map(id => ({
    athlete_id: id,
    montant_paye: Number(montant) || DEFAULT_COTISATION_MONTANT,
    mode_paiement: modePaiement || 'Espèces',
    date_paiement: date,
    periode_couverte_fin: fin,
  }));

  return supabase.from('cotisations').insert(rows);
}

// ─── Dépenses ─────────────────────────────────────────────

/**
 * Récupère toutes les dépenses du club.
 */
export async function fetchDepenses() {
  return supabase
    .from('depenses')
    .select('*')
    .order('date_depense', { ascending: false });
}

/**
 * Crée une nouvelle dépense.
 * @param {object} payload
 */
export async function createDepense(payload) {
  return supabase.from('depenses').insert([payload]);
}

/**
 * Supprime une dépense.
 * @param {string} id
 */
export async function deleteDepense(id) {
  return supabase.from('depenses').delete().eq('id', id);
}

// ─── Présences ────────────────────────────────────────────

/**
 * Enregistre une présence (pointage séance).
 * @param {string} athleteId
 */
export async function createPresence(athleteId) {
  return supabase.from('presences').insert([{
    athlete_id: athleteId,
    date_scan: new Date().toISOString(),
  }]);
}

/**
 * Réinitialise le quota de présences d'un athlète de façon NON-DESTRUCTIVE.
 * Enregistre `quota_reset_at = NOW()` sur `cartes_acces` afin de préserver
 * l'historique annuel des présences (statistiques, décrochage, preuve assurance).
 * Fallback automatique si la migration SQL v3 n'est pas encore exécutée.
 * @param {string} athleteId
 */
export async function resetPresences(athleteId) {
  const nowIso = new Date().toISOString();
  const { data: updatedRows, error: updateErr } = await supabase
    .from('cartes_acces')
    .update({ quota_reset_at: nowIso, statut: 'ACTIVE' })
    .eq('athlete_id', athleteId)
    .select('athlete_id');

  if (!updateErr) {
    // Crée la ligne cartes_acces si l'athlète n'en avait pas encore
    if (Array.isArray(updatedRows) && updatedRows.length === 0) {
      const { error: insertErr } = await supabase
        .from('cartes_acces')
        .insert([{ athlete_id: athleteId, statut: 'ACTIVE', quota_reset_at: nowIso }]);
      if (insertErr) {
        console.error('[finances.service] Erreur création carte lors resetPresences:', insertErr);
        throw insertErr;
      }
    }
    return true;
  }

  // Fallback rétro-compatible si la colonne `quota_reset_at` n'existe pas encore
  if (updateErr.code === '42703' || updateErr.message?.includes('quota_reset_at')) {
    const { error } = await supabase.from('presences').delete().eq('athlete_id', athleteId);
    if (error) {
      console.error('[finances.service] Erreur resetPresences (fallback):', error);
      throw error;
    }
    return true;
  }

  console.error('[finances.service] Erreur resetPresences:', updateErr);
  throw updateErr;
}

/**
 * Réinitialise le quota de présences en masse (NON-DESTRUCTIF) pour plusieurs athlètes.
 * @param {string[]} athleteIds
 */
export async function bulkResetPresences(athleteIds) {
  if (!athleteIds?.length) return true;
  const nowIso = new Date().toISOString();
  const { data: updatedRows, error: updateErr } = await supabase
    .from('cartes_acces')
    .update({ quota_reset_at: nowIso, statut: 'ACTIVE' })
    .in('athlete_id', athleteIds)
    .select('athlete_id');

  if (!updateErr) {
    const updatedSet = new Set((updatedRows || []).map((r) => r.athlete_id));
    const missingIds = athleteIds.filter((id) => !updatedSet.has(id));
    if (missingIds.length > 0) {
      const { error: insertErr } = await supabase
        .from('cartes_acces')
        .insert(missingIds.map((id) => ({ athlete_id: id, statut: 'ACTIVE', quota_reset_at: nowIso })));
      if (insertErr) {
        console.error('[finances.service] Erreur création cartes lors bulkResetPresences:', insertErr);
        throw insertErr;
      }
    }
    return true;
  }

  if (updateErr.code === '42703' || updateErr.message?.includes('quota_reset_at')) {
    const { error } = await supabase.from('presences').delete().in('athlete_id', athleteIds);
    if (error) {
      console.error('[finances.service] Erreur bulkResetPresences (fallback):', error);
      throw error;
    }
    return true;
  }

  console.error('[finances.service] Erreur bulkResetPresences:', updateErr);
  throw updateErr;
}
