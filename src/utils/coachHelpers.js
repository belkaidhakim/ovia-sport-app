/**
 * =====================================================
 * OVIA SPORT — Helpers purs du Module Entraîneur
 * =====================================================
 * Fonctions testables sans dépendance React/Supabase.
 */

export const SESSION_THEMES = [
  'Technique',
  'Endurance',
  'Vitesse',
  'École de Natation',
  'Récupération',
  'Test',
];

export const ATTENDANCE_STATUSES = [
  { id: 'PRESENT', label: 'Présent', short: 'P', badgeStatus: 'SUCCESS' },
  { id: 'ABSENT', label: 'Absent', short: 'A', badgeStatus: 'DANGER' },
  { id: 'EXCUSE', label: 'Excusé', short: 'E', badgeStatus: 'WARNING' },
  { id: 'MALADE', label: 'Malade', short: 'M', badgeStatus: 'INFO' },
];

/**
 * Retourne les groupes assignés à un entraîneur (`entraineur_id === userId`).
 * En mode remplacement (`showAll === true`) ou si admin/secrétaire, retourne tous les groupes.
 */
export function filterCoachGroups(groupes = [], userId = null, { showAll = false, role = 'entraineur' } = {}) {
  const list = Array.isArray(groupes) ? groupes : [];
  if (showAll || role === 'admin' || role === 'secretaire' || !userId) {
    return list;
  }
  return list.filter((g) => String(g?.entraineur_id || '') === String(userId));
}

/**
 * Retourne les athlètes appartenant à un sous-ensemble de groupes.
 */
export function filterAthletesByGroups(athletes = [], allowedGroups = []) {
  const athList = Array.isArray(athletes) ? athletes : [];
  const grpList = Array.isArray(allowedGroups) ? allowedGroups : [];
  if (grpList.length === 0) return [];

  const allowedIds = new Set(grpList.map((g) => String(g.id)));
  const allowedNames = new Set(
    grpList
      .map((g) => (g?.nom || '').trim().toLowerCase())
      .filter(Boolean)
  );

  return athList.filter((a) => {
    if (a?.groupe_id && allowedIds.has(String(a.groupe_id))) return true;
    const gName = (a?.groupes?.nom || a?.groupe || '').trim().toLowerCase();
    return Boolean(gName && allowedNames.has(gName));
  });
}

/**
 * Extrait les créneaux planifiés pour un jour de semaine donné (0 = Dimanche ... 6 = Samedi),
 * filtrés optionnellement sur les groupes visibles du coach, triés par heure de début.
 */
export function getTodayCoachSessions(schedule = [], dayOfWeek = new Date().getDay(), allowedGroups = null) {
  const list = Array.isArray(schedule) ? schedule : [];
  const restrict = Array.isArray(allowedGroups);
  const allowedIds = restrict ? new Set(allowedGroups.map((g) => String(g.id))) : null;
  const allowedNames = restrict
    ? new Set(allowedGroups.map((g) => (g?.nom || '').trim().toLowerCase()).filter(Boolean))
    : null;

  return list
    .filter((s) => Number(s?.dayOfWeek) === Number(dayOfWeek))
    .filter((s) => {
      if (!restrict) return true;
      if (s?.groupId && allowedIds.has(String(s.groupId))) return true;
      const gName = (s?.groupName || '').trim().toLowerCase();
      return Boolean(gName && allowedNames.has(gName));
    })
    .sort((a, b) => String(a?.startTime || '').localeCompare(String(b?.startTime || '')));
}

/**
 * Calcule le résumé hebdomadaire du cahier de séances (7 derniers jours glissants).
 */
export function computeWeeklySessionStats(sessions = [], referenceDate = new Date()) {
  const ref = new Date(referenceDate);
  ref.setHours(23, 59, 59, 999);
  const start = new Date(ref);
  start.setDate(start.getDate() - 6);
  start.setHours(0, 0, 0, 0);

  const weekly = (Array.isArray(sessions) ? sessions : []).filter((s) => {
    if (!s?.date_seance || s?.statut === 'ANNULEE') return false;
    const d = new Date(s.date_seance);
    return !isNaN(d.getTime()) && d >= start && d <= ref;
  });

  const totalMeters = weekly.reduce((sum, s) => sum + Math.max(0, Number(s?.distance_metres) || 0), 0);
  return {
    count: weekly.length,
    totalMeters,
    totalKm: Math.round((totalMeters / 1000) * 10) / 10,
  };
}
