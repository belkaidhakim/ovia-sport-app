/**
 * =====================================================
 * OVIA SPORT — Helpers Fiche & Conformité Entraîneurs
 * =====================================================
 * Standards métier natation (FANA / DJS / sécurité bassin).
 */

export const DIPLOME_OPTIONS = [
  'Éducateur Sportif 1er degré',
  'Éducateur Sportif 2e degré',
  'Conseiller du Sport (3e degré)',
  'Licence STAPS / Natation',
  'Master STAPS / Entraînement',
  'Maître-Nageur Sauveteur (MNS)',
  'BEESAN / BPJEPS AAN',
  'Moniteur Fédéral FANA',
  'Stagiaire en formation',
  'Autre',
];

export const SPECIALITE_OPTIONS = [
  'École de Natation',
  'Apprentissage & Aisance Aquatique',
  'Perfectionnement (4 Nages)',
  'Compétition / Élite',
  'Maître-Nageur Sauveteur (Surveillance)',
  'Préparation Physique',
  'Eau Libre / Triathlon',
  'Natation Maîtres (Masters)',
  'Aquagym / Santé',
];

export const CONTRACT_TYPES = [
  { id: 'VACATAIRE', label: 'Vacataire' },
  { id: 'CDI', label: 'CDI' },
  { id: 'CDD', label: 'CDD' },
  { id: 'BENEVOLE', label: 'Bénévole' },
  { id: 'STAGIAIRE', label: 'Stagiaire' },
];

export const COACH_STATUS_META = {
  ACTIF: { label: 'Actif', badgeStatus: 'SUCCESS' },
  EN_CONGE: { label: 'En congé', badgeStatus: 'WARNING' },
  INACTIF: { label: 'Inactif', badgeStatus: 'NEUTRAL' },
};

/**
 * Évalue l'état d'une date d'expiration réglementaire.
 * @returns {'VALIDE' | 'BIENTOT' | 'EXPIRE' | 'MANQUANT'}
 */
export function getExpiryState(dateStr, referenceDate = new Date(), warnDays = 30) {
  if (!dateStr) return 'MANQUANT';
  const exp = new Date(dateStr);
  if (isNaN(exp.getTime())) return 'MANQUANT';

  const expEnd = new Date(exp);
  expEnd.setHours(23, 59, 59, 999);
  const ref = new Date(referenceDate);

  if (expEnd < ref) return 'EXPIRE';
  const diffDays = Math.ceil((expEnd - ref) / (1000 * 60 * 60 * 24));
  if (diffDays <= warnDays) return 'BIENTOT';
  return 'VALIDE';
}

/**
 * Évalue la conformité réglementaire globale d'un entraîneur de natation
 * (Diplôme, Licence FANA, Sauvetage/BNSSA, Secourisme/PSC1, Certificat médical).
 */
export function evaluateCoachCompliance(coach = {}, referenceDate = new Date()) {
  const checks = [];
  const alerts = [];

  // 1. Diplôme principal
  const hasDiplome = Boolean(coach?.diplome_principal && String(coach.diplome_principal).trim());
  checks.push({ key: 'diplome', label: 'Diplôme', state: hasDiplome ? 'VALIDE' : 'MANQUANT' });
  if (!hasDiplome) alerts.push('Diplôme principal non renseigné');

  // 2. Licence Encadrant FANA
  const hasLicence = Boolean(coach?.numero_licence_fana && String(coach.numero_licence_fana).trim());
  checks.push({ key: 'licence', label: 'Licence FANA', state: hasLicence ? 'VALIDE' : 'MANQUANT' });
  if (!hasLicence) alerts.push('N° Licence Encadrant FANA manquant');

  // 3. Sauvetage aquatique / BNSSA
  const bnssaExpState = getExpiryState(coach?.bnssa_expiration, referenceDate, 45);
  const bnssaState = coach?.bnssa_valide
    ? bnssaExpState === 'MANQUANT'
      ? 'VALIDE'
      : bnssaExpState
    : bnssaExpState === 'EXPIRE'
    ? 'EXPIRE'
    : 'MANQUANT';
  checks.push({ key: 'bnssa', label: 'Sauvetage / BNSSA', state: bnssaState });
  if (bnssaState === 'EXPIRE') alerts.push('Recyclage Sauvetage / BNSSA expiré');
  else if (bnssaState === 'BIENTOT') alerts.push('Sauvetage / BNSSA expire bientôt');
  else if (bnssaState === 'MANQUANT') alerts.push('Habilitation Sauvetage / BNSSA manquante');

  // 4. Secourisme / PSC1
  const pscExpState = getExpiryState(coach?.secourisme_expiration, referenceDate, 45);
  const pscState = coach?.secourisme_valide
    ? pscExpState === 'MANQUANT'
      ? 'VALIDE'
      : pscExpState
    : pscExpState === 'EXPIRE'
    ? 'EXPIRE'
    : 'MANQUANT';
  checks.push({ key: 'secourisme', label: 'Secourisme (PSC1)', state: pscState });
  if (pscState === 'EXPIRE') alerts.push('Recyclage Secourisme expiré');
  else if (pscState === 'BIENTOT') alerts.push('Secourisme expire bientôt');
  else if (pscState === 'MANQUANT') alerts.push('Attestation Secourisme manquante');

  // 5. Certificat médical d'aptitude
  const medState = getExpiryState(coach?.certificat_medical_expiration, referenceDate, 30);
  checks.push({ key: 'medical', label: 'Aptitude médicale', state: medState });
  if (medState === 'EXPIRE') alerts.push('Certificat médical coach expiré');
  else if (medState === 'BIENTOT') alerts.push('Certificat médical coach expire bientôt');
  else if (medState === 'MANQUANT') alerts.push('Certificat médical coach manquant');

  const validCount = checks.filter((c) => c.state === 'VALIDE').length;
  const score = Math.round((validCount / checks.length) * 100);
  const hasExpired = checks.some((c) => c.state === 'EXPIRE');
  const hasMissing = checks.some((c) => c.state === 'MANQUANT');
  const hasSoon = checks.some((c) => c.state === 'BIENTOT');

  let status = 'CONFORME';
  if (hasExpired) status = 'NON_CONFORME';
  else if (hasMissing || hasSoon) status = 'ATTENTION';

  return { status, score, checks, alerts };
}

/**
 * Agrège la charge d'encadrement, les séances et les vacations d'un entraîneur.
 */
export function computeCoachWorkload(
  coach,
  { groupes = [], athletes = [], sessions = [], vacations = [] } = {}
) {
  const coachUserId = coach?.user_id ? String(coach.user_id) : '';
  const coachFullName = `${coach?.nom || ''} ${coach?.prenom || ''}`.trim().toLowerCase();
  const coachShort = `${coach?.prenom || ''} ${coach?.nom || ''}`.trim().toLowerCase();

  const coachGroups = coachUserId
    ? (Array.isArray(groupes) ? groupes : []).filter((g) => String(g?.entraineur_id || '') === coachUserId)
    : [];

  const groupIds = new Set(coachGroups.map((g) => String(g.id)));
  const groupNames = new Set(coachGroups.map((g) => (g?.nom || '').trim().toLowerCase()).filter(Boolean));

  const coachAthletes = (Array.isArray(athletes) ? athletes : []).filter((a) => {
    if (a?.groupe_id && groupIds.has(String(a.groupe_id))) return true;
    const gName = (a?.groupes?.nom || a?.groupe || '').trim().toLowerCase();
    return Boolean(gName && groupNames.has(gName));
  });

  const matchName = (raw) => {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean) return false;
    return (
      (coachFullName && clean.includes(coachFullName)) ||
      (coachShort && clean.includes(coachShort)) ||
      (coach?.nom && coach.nom.length >= 3 && clean.includes(coach.nom.toLowerCase()))
    );
  };

  const coachSessions = (Array.isArray(sessions) ? sessions : []).filter((s) => {
    if (coachUserId && String(s?.coach_id || '') === coachUserId) return true;
    return matchName(s?.coach_nom);
  });

  const totalMeters = coachSessions
    .filter((s) => s?.statut !== 'ANNULEE')
    .reduce((sum, s) => sum + Math.max(0, Number(s?.distance_metres) || 0), 0);

  const coachVacations = (Array.isArray(vacations) ? vacations : []).filter((v) => {
    if (coachUserId && String(v?.coach_id || '') === coachUserId) return true;
    return matchName(v?.coach_nom);
  });

  const totalHours = coachVacations.reduce((sum, v) => sum + Number(v?.duree_heures || 0), 0);
  const totalDue = coachVacations
    .filter((v) => v?.statut !== 'PAYE')
    .reduce((sum, v) => sum + Number(v?.montant_total ?? (Number(v?.duree_heures || 0) * Number(v?.taux_horaire || 0))), 0);
  const totalPaid = coachVacations
    .filter((v) => v?.statut === 'PAYE')
    .reduce((sum, v) => sum + Number(v?.montant_total ?? (Number(v?.duree_heures || 0) * Number(v?.taux_horaire || 0))), 0);

  return {
    groups: coachGroups,
    groupsCount: coachGroups.length,
    athletesCount: coachAthletes.length,
    sessions: coachSessions,
    sessionsCount: coachSessions.length,
    totalKm: Math.round((totalMeters / 1000) * 10) / 10,
    vacations: coachVacations,
    totalHours: Math.round(totalHours * 10) / 10,
    totalDue,
    totalPaid,
  };
}
