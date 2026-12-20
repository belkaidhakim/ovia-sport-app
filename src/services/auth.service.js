/**
 * =====================================================
 * OVIA SPORT — Service d'Authentification & Validation Staff
 * =====================================================
 * Source unique de vérité pour la vérification des profils `profiles`
 * (partagée entre AuthContext et Login pour éliminer la duplication et
 * les doubles requêtes / race conditions).
 */

import { supabase } from '../supabaseClient';
import { ALL_ADMIN_ROLES } from '../config/constants';

/**
 * Récupère et valide le profil staff actif d'un utilisateur Supabase Auth.
 * @param {string} userId
 * @returns {Promise<{ valid: boolean, role: string|null, reason: string|null }>}
 */
export async function fetchAndValidateStaffProfile(userId) {
  if (!userId) {
    return { valid: false, role: null, reason: 'missing_user' };
  }

  let profileData = null;
  let profileError = null;

  const fullRes = await supabase
    .from('profiles')
    .select('role, is_active, statut')
    .eq('id', userId)
    .maybeSingle();

  if (fullRes.error && (fullRes.error.code === '42703' || fullRes.error.message?.includes('column'))) {
    const fallbackRes = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    profileData = fallbackRes.data;
    profileError = fallbackRes.error;
  } else {
    profileData = fullRes.data;
    profileError = fullRes.error;
  }

  if (profileError || !profileData) {
    return { valid: false, role: null, reason: 'missing_profile', error: profileError };
  }

  const isSuspended =
    profileData.is_active === false ||
    profileData.statut === 'SUSPENDUE' ||
    profileData.role === 'inactif';

  if (isSuspended) {
    return { valid: false, role: null, reason: 'suspended' };
  }

  if (!ALL_ADMIN_ROLES.includes(profileData.role)) {
    return { valid: false, role: null, reason: 'invalid_role' };
  }

  return { valid: true, role: profileData.role, reason: null };
}
