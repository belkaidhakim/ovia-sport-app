/**
 * =====================================================
 * OVIA SPORT — Service Layer : Athlètes
 * =====================================================
 * Couche d'abstraction entre les hooks React et Supabase.
 * Centralise toutes les queries sur la table `athletes`.
 * Les hooks importent ces fonctions au lieu d'appeler
 * Supabase directement.
 */

import { supabase } from '../supabaseClient';

// ─── Sélecteurs réutilisables ─────────────────────────────
// Colonnes légères pour les listes : EXCLUT volontairement les 3 gros blobs Base64
// (`certificat_medical`, `extrait_naissance`, `autorisation_parentale`) qui peuvent peser
// plusieurs dizaines de Mo cumulés sur Android. Les pièces complètes sont chargées à la
// demande dans AthleteQuickDrawer et AthleteForm.
const ATHLETE_LIST_COLUMNS = `
  id, nom, prenom, sexe, date_naissance, lieu_naissance,
  telephone, contact_urgence, groupe, groupe_id,
  est_actif, date_inscription, token_qr, certificat_medical_valide, photo
`;

const ATHLETE_LIST_COLUMNS_MINIMAL = `
  id, nom, prenom, sexe, date_naissance, telephone,
  groupe, groupe_id, est_actif, date_inscription, token_qr,
  certificat_medical_valide, photo
`;

const ATHLETE_BASE_SELECT = `
  ${ATHLETE_LIST_COLUMNS},
  cartes_acces (statut, date_dernier_paiement, quota_reset_at),
  cotisations (periode_couverte_fin),
  groupes(id, nom),
  presences (id, date_scan)
`;

const ATHLETE_BASE_SELECT_LEGACY = `
  ${ATHLETE_LIST_COLUMNS_MINIMAL},
  cartes_acces (statut, date_dernier_paiement),
  cotisations (periode_couverte_fin),
  groupes(id, nom),
  presences (id, date_scan)
`;

const ATHLETE_BASE_SELECT_MINIMAL_WITH_RESET = `
  ${ATHLETE_LIST_COLUMNS_MINIMAL},
  cartes_acces (statut, date_dernier_paiement, quota_reset_at),
  cotisations (periode_couverte_fin),
  groupes(id, nom),
  presences (id, date_scan)
`;

const ATHLETE_FULL_SELECT = `
  *,
  cartes_acces (statut, date_dernier_paiement, quota_reset_at),
  cotisations (montant_paye, date_paiement, periode_couverte_fin),
  groupes(id, nom),
  presences (id, date_scan)
`;

const ATHLETE_FULL_SELECT_LEGACY = `
  *,
  cartes_acces (statut, date_dernier_paiement),
  cotisations (montant_paye, date_paiement, periode_couverte_fin),
  groupes(id, nom),
  presences (id, date_scan)
`;

const isMissingColumnError = (err) =>
  Boolean(
    err &&
      (err.code === '42703' ||
        err.message?.includes('quota_reset_at') ||
        err.message?.includes('column'))
  );

const getBaseFallbackSelect = (err) =>
  err?.message?.includes('quota_reset_at')
    ? ATHLETE_BASE_SELECT_LEGACY
    : ATHLETE_BASE_SELECT_MINIMAL_WITH_RESET;

/**
 * Récupère uniquement les IDs des athlètes ayant déposé chaque pièce administrative
 * (sans télécharger les Mo de Base64) afin d'afficher instantanément le badge `X/3 pièces`.
 */
async function fetchDocumentPresenceSets(onlyActive = true) {
  const buildQuery = (col) => {
    let q = supabase.from('athletes').select('id').not(col, 'is', null).neq(col, '');
    if (onlyActive) q = q.eq('est_actif', true);
    return q;
  };

  try {
    const [certRes, extraitRes, authRes] = await Promise.all([
      buildQuery('certificat_medical'),
      buildQuery('extrait_naissance'),
      buildQuery('autorisation_parentale'),
    ]);
    return {
      cert: new Set((certRes.data || []).map((r) => r.id)),
      extrait: new Set((extraitRes.data || []).map((r) => r.id)),
      auth: new Set((authRes.data || []).map((r) => r.id)),
    };
  } catch {
    return { cert: new Set(), extrait: new Set(), auth: new Set() };
  }
}

function attachDocFlags(rows, sets) {
  if (!Array.isArray(rows) || !sets) return rows || [];
  return rows.map((a) => ({
    ...a,
    has_certificat_medical: Boolean(a.certificat_medical) || sets.cert.has(a.id),
    has_extrait_naissance: Boolean(a.extrait_naissance) || sets.extrait.has(a.id),
    has_autorisation_parentale: Boolean(a.autorisation_parentale) || sets.auth.has(a.id),
  }));
}

// ─── Fonctions de lecture ─────────────────────────────────

/**
 * Récupère tous les athlètes actifs avec leurs relations (sans les blobs Base64 des documents).
 * @returns {Promise<{ data: Array, error: object|null }>}
 */
export async function fetchActiveAthletes() {
  const [res, docSets] = await Promise.all([
    supabase
      .from('athletes')
      .select(ATHLETE_BASE_SELECT)
      .eq('est_actif', true)
      .order('date_inscription', { ascending: false }),
    fetchDocumentPresenceSets(true),
  ]);

  if (isMissingColumnError(res.error)) {
    const fallbackRes = await supabase
      .from('athletes')
      .select(getBaseFallbackSelect(res.error))
      .eq('est_actif', true)
      .order('date_inscription', { ascending: false });
    if (fallbackRes.error) return fallbackRes;
    return { ...fallbackRes, data: attachDocFlags(fallbackRes.data, docSets) };
  }

  if (res.error) return res;
  return { ...res, data: attachDocFlags(res.data, docSets) };
}

/**
 * Récupère tous les athlètes (actifs + archivés) sans les blobs Base64.
 * @returns {Promise<{ data: Array, error: object|null }>}
 */
export async function fetchAllAthletes() {
  const [res, docSets] = await Promise.all([
    supabase
      .from('athletes')
      .select(ATHLETE_BASE_SELECT)
      .order('date_inscription', { ascending: false }),
    fetchDocumentPresenceSets(false),
  ]);

  if (isMissingColumnError(res.error)) {
    const fallbackRes = await supabase
      .from('athletes')
      .select(getBaseFallbackSelect(res.error))
      .order('date_inscription', { ascending: false });
    if (fallbackRes.error) return fallbackRes;
    return { ...fallbackRes, data: attachDocFlags(fallbackRes.data, docSets) };
  }

  if (res.error) return res;
  return { ...res, data: attachDocFlags(res.data, docSets) };
}

/**
 * Récupère les athlètes archivés (est_actif = false) sans les blobs Base64.
 * @returns {Promise<{ data: Array, error: object|null }>}
 */
export async function fetchArchivedAthletes() {
  const res = await supabase
    .from('athletes')
    .select(`
      ${ATHLETE_LIST_COLUMNS},
      cartes_acces (statut, date_dernier_paiement),
      cotisations (periode_couverte_fin, date_paiement, montant_paye),
      groupes(id, nom)
    `)
    .eq('est_actif', false)
    .order('date_inscription', { ascending: false });

  if (isMissingColumnError(res.error)) {
    return supabase
      .from('athletes')
      .select(`
        ${ATHLETE_LIST_COLUMNS_MINIMAL},
        cartes_acces (statut, date_dernier_paiement),
        cotisations (periode_couverte_fin, date_paiement, montant_paye),
        groupes(id, nom)
      `)
      .eq('est_actif', false)
      .order('date_inscription', { ascending: false });
  }
  return res;
}

/**
 * Récupère un athlète par son ID (avec tous ses documents Base64).
 * @param {string} id
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function fetchAthleteById(id) {
  const res = await supabase
    .from('athletes')
    .select(ATHLETE_FULL_SELECT)
    .eq('id', id)
    .single();
  if (isMissingColumnError(res.error)) {
    return supabase
      .from('athletes')
      .select(ATHLETE_FULL_SELECT_LEGACY)
      .eq('id', id)
      .single();
  }
  return res;
}

/**
 * Récupère un athlète par son token QR.
 * @param {string} token
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function fetchAthleteByToken(token) {
  const res = await supabase
    .from('athletes')
    .select(ATHLETE_FULL_SELECT)
    .eq('token_qr', token)
    .single();
  if (isMissingColumnError(res.error)) {
    return supabase
      .from('athletes')
      .select(ATHLETE_FULL_SELECT_LEGACY)
      .eq('token_qr', token)
      .single();
  }
  return res;
}

// ─── Compteurs rapides (pour la sidebar) ─────────────────

/**
 * Récupère les compteurs pour la sidebar sans charger les données complètes.
 * @returns {Promise<{ athletes: number, inscriptions: number, pendingCotis: number }>}
 */
export async function fetchSidebarCounts() {
  const [athletesRes, inscriptionsRes, suspendedRes] = await Promise.all([
    supabase.from('athletes').select('*', { count: 'exact', head: true }).eq('est_actif', true),
    supabase.from('inscriptions').select('*', { count: 'exact', head: true }).eq('statut', 'EN_ATTENTE'),
    supabase.from('cartes_acces').select('*', { count: 'exact', head: true }).eq('statut', 'SUSPENDUE'),
  ]);

  return {
    athletes: athletesRes.count ?? 0,
    inscriptions: inscriptionsRes.count ?? 0,
    pendingCotis: suspendedRes.count ?? 0,
  };
}

// ─── Fonctions d'écriture ─────────────────────────────────

/**
 * Crée un athlète avec fallback progressif si certaines colonnes n'existent pas.
 * @param {object} payload
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function insertAthleteSafely(payload) {
  let toInsert = { ...payload };
  let result = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();

  if (result.error && (
    result.error.message?.includes('column') ||
    result.error.message?.includes('schema cache') ||
    result.error.code === '42703'
  )) {
    console.warn('[athletesService] Colonnes étendues non trouvées, repli schéma standard:', result.error.message);
    const optionalCols = [
      'contact_urgence', 'observations_medicales', 'groupe_id',
      'certificat_medical', 'autorisation_parentale', 'extrait_naissance',
    ];
    optionalCols.forEach(col => delete toInsert[col]);
    if (result.error.message?.includes('lieu_naissance')) delete toInsert.lieu_naissance;

    result = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();

    if (result.error?.message?.includes('column')) {
      delete toInsert.groupe;
      if (result.error.message?.includes('lieu_naissance')) delete toInsert.lieu_naissance;
      result = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();
    }
  }

  return result;
}

/**
 * Archive un athlète (soft delete — est_actif = false).
 * @param {string} id
 */
export async function archiveAthlete(id) {
  return supabase.from('athletes').update({ est_actif: false }).eq('id', id);
}

/**
 * Restaure un athlète archivé (est_actif = true).
 * @param {string} id
 */
export async function restoreAthlete(id) {
  return supabase.from('athletes').update({ est_actif: true }).eq('id', id);
}

/**
 * Restaure plusieurs athlètes archivés en masse.
 * @param {string[]} ids
 */
export async function bulkRestoreAthletes(ids) {
  return supabase.from('athletes').update({ est_actif: true }).in('id', ids);
}

/**
 * Supprime définitivement un athlète et toutes ses données liées.
 * @param {string} id
 */
export async function deleteAthletePermanently(id) {
  await Promise.allSettled([
    supabase.from('cartes_acces').delete().eq('athlete_id', id),
    supabase.from('cotisations').delete().eq('athlete_id', id),
    supabase.from('assurances').delete().eq('athlete_id', id),
    supabase.from('presences').delete().eq('athlete_id', id),
    supabase.from('scans').delete().eq('athlete_id', id),
  ]);
  return supabase.from('athletes').delete().eq('id', id);
}

/**
 * Supprime définitivement plusieurs athlètes et leurs données.
 * @param {string[]} ids
 */
export async function bulkDeleteAthletes(ids) {
  await Promise.allSettled([
    supabase.from('cartes_acces').delete().in('athlete_id', ids),
    supabase.from('cotisations').delete().in('athlete_id', ids),
    supabase.from('assurances').delete().in('athlete_id', ids),
    supabase.from('presences').delete().in('athlete_id', ids),
    supabase.from('scans').delete().in('athlete_id', ids),
  ]);
  return supabase.from('athletes').delete().in('id', ids);
}

/**
 * Réaffecte des athlètes à un groupe en masse.
 * @param {string[]} athleteIds
 * @param {string} groupeId
 * @param {string} groupeNom
 */
export async function bulkUpdateGroup(athleteIds, groupeId, groupeNom) {
  return supabase
    .from('athletes')
    .update({ groupe_id: groupeId, groupe: groupeNom })
    .in('id', athleteIds);
}

// ─── Cartes d'accès ───────────────────────────────────────

/**
 * Bascule le statut d'accès d'un athlète (ACTIVE ↔ SUSPENDUE).
 * @param {string} athleteId
 * @param {'ACTIVE'|'SUSPENDUE'} newStatus
 */
export async function updateAccessStatus(athleteId, newStatus) {
  return supabase
    .from('cartes_acces')
    .update({ statut: newStatus })
    .eq('athlete_id', athleteId);
}

/**
 * Met à jour le statut d'accès pour plusieurs athlètes.
 * @param {string[]} athleteIds
 * @param {'ACTIVE'|'SUSPENDUE'} newStatus
 */
export async function bulkUpdateAccessStatus(athleteIds, newStatus) {
  return supabase
    .from('cartes_acces')
    .update({ statut: newStatus })
    .in('athlete_id', athleteIds);
}

/**
 * Autorise l'accès avec mise à jour de la date de paiement.
 * @param {string} athleteId
 */
export async function grantAccess(athleteId) {
  return supabase
    .from('cartes_acces')
    .update({ statut: 'ACTIVE', date_dernier_paiement: new Date().toISOString() })
    .eq('athlete_id', athleteId);
}
