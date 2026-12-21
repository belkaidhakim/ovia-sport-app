/**
 * Catégories officielles de natation (Fédération Algérienne de Natation / World Aquatics)
 * et détection intelligente des fratries / réductions familiales.
 */

import { calculateAge } from './formatters';
import { supabase } from '../supabaseClient';

/**
 * Liste officielle des catégories d'âge FANA (Fédération Algérienne de Natation — Saison 2026 / 2027)
 */
export const FANA_CATEGORIES = [
  { code: 'ECOLE', name: 'École de Natation', simpleName: 'ÉCOLE DE NATATION', ageBracket: '2018 et plus', ageRange: '9 ans et moins', label: 'École de Natation (2018 et +)', catBadge: 'CAT: ÉCOLE', color: '#38bdf8', badgeBg: 'rgba(56, 189, 248, 0.15)' },
  { code: 'POU', name: 'Poussins', simpleName: 'POUSSINS', ageBracket: '2017', ageRange: '10 ans', label: 'Poussins (2017)', catBadge: 'CAT: POUSSINS', color: '#818cf8', badgeBg: 'rgba(129, 140, 248, 0.15)' },
  { code: 'BEN', name: 'Benjamins', simpleName: 'BENJAMINS', ageBracket: '2016 - 2015', ageRange: '11 - 12 ans', label: 'Benjamins (2016-2015)', catBadge: 'CAT: BENJAMINS', color: '#34d399', badgeBg: 'rgba(52, 211, 153, 0.15)' },
  { code: 'MIN', name: 'Minimes', simpleName: 'MINIMES', ageBracket: '2014 - 2013', ageRange: '13 - 14 ans', label: 'Minimes (2014-2013)', catBadge: 'CAT: MINIMES', color: '#fbbf24', badgeBg: 'rgba(251, 191, 36, 0.15)' },
  { code: 'CAD', name: 'Cadets', simpleName: 'CADETS', ageBracket: '2012 - 2011', ageRange: '15 - 16 ans', label: 'Cadets (2012-2011)', catBadge: 'CAT: CADETS', color: '#fb923c', badgeBg: 'rgba(251, 146, 60, 0.15)' },
  { code: 'JUN', name: 'Juniors', simpleName: 'JUNIORS', ageBracket: '2010 - 2009', ageRange: '17 - 18 ans', label: 'Juniors (2010-2009)', catBadge: 'CAT: JUNIORS', color: '#f43f5e', badgeBg: 'rgba(244, 63, 94, 0.15)' },
  { code: 'SEN', name: 'Seniors', simpleName: 'SENIORS', ageBracket: '2008 et moins', ageRange: '19 ans et plus', label: 'Seniors (2008 et moins)', catBadge: 'CAT: SENIORS', color: '#a855f7', badgeBg: 'rgba(168, 85, 247, 0.15)' },
];

/**
 * Extrait l'année de naissance de manière robuste quel que soit le format
 * @param {string|number|Date} dateInput 
 * @returns {number|null}
 */
export const extractBirthYear = (dateInput) => {
  if (!dateInput) return null;
  if (typeof dateInput === 'number') return dateInput;
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) return dateInput.getFullYear();
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (/^\d{4}$/.test(trimmed)) return parseInt(trimmed, 10);
    const matchYMD = trimmed.match(/^(\d{4})[-/]/);
    if (matchYMD) return parseInt(matchYMD[1], 10);
    const matchDMY = trimmed.match(/[-/](\d{4})$/);
    if (matchDMY) return parseInt(matchDMY[1], 10);
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return parsed.getFullYear();
  }
  return null;
};

/**
 * Retourne la catégorie officielle de natation (Grille Saison 2026 / 2027) :
 * - École de Natation : 2018 et plus (9 ans et moins)
 * - Poussins          : 2017 (10 ans)
 * - Benjamins         : 2016 - 2015 (11 - 12 ans)
 * - Minimes           : 2014 - 2013 (13 - 14 ans)
 * - Cadets            : 2012 - 2011 (15 - 16 ans)
 * - Juniors           : 2010 - 2009 (17 - 18 ans)
 * - Seniors           : 2008 et moins (19 ans et plus)
 *
 * @param {string|Date|object} dateOrAthlete - Date de naissance ou objet athlète
 * @param {string} [explicitSexe] - 'M' ou 'F' (optionnel)
 */
export const getSwimmingCategory = (dateOrAthlete, _explicitSexe = null) => {
  let dateNaissance = dateOrAthlete;

  if (dateOrAthlete && typeof dateOrAthlete === 'object' && !(dateOrAthlete instanceof Date)) {
    dateNaissance = dateOrAthlete.date_naissance;
  }

  const birthYear = extractBirthYear(dateNaissance);

  if (!birthYear) {
    return { 
      code: 'NA', 
      fanaCode: 'NA', 
      name: 'Non renseignée',
      label: 'Non renseignée', 
      shortLabel: 'N/A', 
      simpleName: 'N/A',
      catBadge: 'CAT: N/A',
      fanaCategory: 'Non renseignée',
      ageBracket: '-',
      ageRange: '-',
      birthYear: null,
      age: null, 
      sportingAge: null, 
      color: '#94a3b8', 
      badgeBg: 'rgba(148, 163, 184, 0.15)' 
    };
  }

  const seasonRefYear = 2027;
  const sportingAge = seasonRefYear - birthYear;
  const civilAge = calculateAge(dateNaissance) ?? sportingAge;

  if (birthYear >= 2018) {
    return { 
      code: 'ECOLE', 
      fanaCode: 'AVE', 
      name: 'École de Natation',
      label: 'École de Natation (2018+)', 
      shortLabel: 'École de Natation', 
      simpleName: 'ÉCOLE DE NATATION',
      catBadge: 'CAT: ÉCOLE',
      fanaCategory: 'École de Natation',
      ageBracket: '2018 et plus',
      ageRange: '9 ans et moins',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#38bdf8', 
      badgeBg: 'rgba(56, 189, 248, 0.15)' 
    };
  } else if (birthYear === 2017) {
    return { 
      code: 'POU', 
      fanaCode: 'POU', 
      name: 'Poussins',
      label: 'Poussins (2017)', 
      shortLabel: 'Poussins', 
      simpleName: 'POUSSINS',
      catBadge: 'CAT: POUSSINS',
      fanaCategory: 'Poussins',
      ageBracket: '2017',
      ageRange: '10 ans',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#818cf8', 
      badgeBg: 'rgba(129, 140, 248, 0.15)' 
    };
  } else if (birthYear >= 2015) {
    return { 
      code: 'BEN', 
      fanaCode: 'BEN', 
      name: 'Benjamins',
      label: 'Benjamins (2016-2015)', 
      shortLabel: 'Benjamins', 
      simpleName: 'BENJAMINS',
      catBadge: 'CAT: BENJAMINS',
      fanaCategory: 'Benjamins',
      ageBracket: '2016 - 2015',
      ageRange: '11 - 12 ans',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#34d399', 
      badgeBg: 'rgba(52, 211, 153, 0.15)' 
    };
  } else if (birthYear >= 2013) {
    return { 
      code: 'MIN', 
      fanaCode: 'MIN', 
      name: 'Minimes',
      label: 'Minimes (2014-2013)', 
      shortLabel: 'Minimes', 
      simpleName: 'MINIMES',
      catBadge: 'CAT: MINIMES',
      fanaCategory: 'Minimes',
      ageBracket: '2014 - 2013',
      ageRange: '13 - 14 ans',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#fbbf24', 
      badgeBg: 'rgba(251, 191, 36, 0.15)' 
    };
  } else if (birthYear >= 2011) {
    return { 
      code: 'CAD', 
      fanaCode: 'CAD', 
      name: 'Cadets',
      label: 'Cadets (2012-2011)', 
      shortLabel: 'Cadets', 
      simpleName: 'CADETS',
      catBadge: 'CAT: CADETS',
      fanaCategory: 'Cadets',
      ageBracket: '2012 - 2011',
      ageRange: '15 - 16 ans',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#fb923c', 
      badgeBg: 'rgba(251, 146, 60, 0.15)' 
    };
  } else if (birthYear >= 2009) {
    return { 
      code: 'JUN', 
      fanaCode: 'JUN', 
      name: 'Juniors',
      label: 'Juniors (2010-2009)', 
      shortLabel: 'Juniors', 
      simpleName: 'JUNIORS',
      catBadge: 'CAT: JUNIORS',
      fanaCategory: 'Juniors',
      ageBracket: '2010 - 2009',
      ageRange: '17 - 18 ans',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#f43f5e', 
      badgeBg: 'rgba(244, 63, 94, 0.15)' 
    };
  } else {
    // birthYear <= 2008 : Seniors
    return { 
      code: 'SEN', 
      fanaCode: 'SEN', 
      name: 'Seniors',
      label: 'Seniors (2008 et moins)', 
      shortLabel: 'Seniors', 
      simpleName: 'SENIORS',
      catBadge: 'CAT: SENIORS',
      fanaCategory: 'Seniors',
      ageBracket: '2008 et moins',
      ageRange: '19 ans et plus',
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#a855f7', 
      badgeBg: 'rgba(168, 85, 247, 0.15)' 
    };
  }
};

/**
 * Détecte les fratries parmi une liste d'athlètes.
 * Priorité anti-homonyme :
 *  1) même `famille_id` explicite (prioritaire)
 *  2) même numéro de téléphone parent/urgence (8 derniers chiffres normalisés)
 *  3) même nom de famille UNIQUEMENT si aucun des athlètes n'a de téléphone divergent
 * @param {Array} athletes
 * @returns {Map<string, { familyKey: string, familyCount: number, siblingIndex: number, discountPercent: number, siblings: Array }>}
 */
export const detectSiblingGroups = (athletes = []) => {
  const familyMap = new Map();

  const normalizePhoneTail = (athlete) => {
    const raw = (athlete?.contact_urgence || athlete?.telephone_tuteur || athlete?.telephone || '').replace(/\D/g, '');
    return raw.length >= 8 ? raw.slice(-8) : '';
  };

  athletes.forEach((athlete) => {
    const familleId = athlete?.famille_id ? String(athlete.famille_id).trim() : '';
    const phoneTail = normalizePhoneTail(athlete);
    const nomClean = (athlete?.nom || '').trim().toUpperCase();

    if (!familleId && !phoneTail && !nomClean) return;

    let key = '';
    if (familleId) {
      key = `FAM_${familleId}`;
    } else if (phoneTail) {
      key = `TEL_${phoneTail}`;
    } else {
      key = `NOM_NOPHONE_${nomClean}`;
    }

    if (!familyMap.has(key)) {
      familyMap.set(key, []);
    }
    familyMap.get(key).push(athlete);
  });

  const athleteFamilyInfo = new Map();

  familyMap.forEach((members, familyKey) => {
    if (members.length > 1) {
      const sorted = [...members].sort((a, b) => new Date(a.date_naissance || 0) - new Date(b.date_naissance || 0));

      sorted.forEach((member, index) => {
        let discountPercent = 0;
        if (index === 1) discountPercent = 10;
        else if (index >= 2) discountPercent = 20;

        athleteFamilyInfo.set(member.id, {
          familyKey,
          familyCount: members.length,
          siblingIndex: index + 1,
          discountPercent,
          siblings: members.filter(m => m.id !== member.id)
        });
      });
    }
  });

  return athleteFamilyInfo;
};

/**
 * Familles / Styles officiels de nage
 */
export const SWIMMING_STYLES = [
  { id: 'NL', label: 'Nage Libre (Crawl)', short: 'Nage Libre', icon: '🏊', color: '#38bdf8' },
  { id: 'DOS', label: 'Dos', short: 'Dos', icon: '🏊‍♂️', color: '#818cf8' },
  { id: 'BRASSE', label: 'Brasse', short: 'Brasse', icon: '🐸', color: '#34d399' },
  { id: 'PAP', label: 'Papillon', short: 'Papillon', icon: '🦋', color: '#fb923c' },
  { id: '4N', label: '4 Nages (Medley)', short: '4 Nages', icon: '🏅', color: '#f43f5e' },
];

/**
 * Liste standard des épreuves officielles de natation en bassin regroupées par style
 */
export const SWIMMING_EVENTS = [
  // Nage Libre
  { id: '50_NL', label: '50m Nage Libre', shortLabel: '50m NL', nage: 'Nage Libre', styleId: 'NL', distance: 50 },
  { id: '100_NL', label: '100m Nage Libre', shortLabel: '100m NL', nage: 'Nage Libre', styleId: 'NL', distance: 100 },
  { id: '200_NL', label: '200m Nage Libre', shortLabel: '200m NL', nage: 'Nage Libre', styleId: 'NL', distance: 200 },
  { id: '400_NL', label: '400m Nage Libre', shortLabel: '400m NL', nage: 'Nage Libre', styleId: 'NL', distance: 400 },
  { id: '800_NL', label: '800m Nage Libre', shortLabel: '800m NL', nage: 'Nage Libre', styleId: 'NL', distance: 800 },
  
  // Dos
  { id: '50_DOS', label: '50m Dos', shortLabel: '50m Dos', nage: 'Dos', styleId: 'DOS', distance: 50 },
  { id: '100_DOS', label: '100m Dos', shortLabel: '100m Dos', nage: 'Dos', styleId: 'DOS', distance: 100 },
  { id: '200_DOS', label: '200m Dos', shortLabel: '200m Dos', nage: 'Dos', styleId: 'DOS', distance: 200 },

  // Brasse
  { id: '50_BRASSE', label: '50m Brasse', shortLabel: '50m Brasse', nage: 'Brasse', styleId: 'BRASSE', distance: 50 },
  { id: '100_BRASSE', label: '100m Brasse', shortLabel: '100m Brasse', nage: 'Brasse', styleId: 'BRASSE', distance: 100 },
  { id: '200_BRASSE', label: '200m Brasse', shortLabel: '200m Brasse', nage: 'Brasse', styleId: 'BRASSE', distance: 200 },

  // Papillon
  { id: '50_PAP', label: '50m Papillon', shortLabel: '50m Pap', nage: 'Papillon', styleId: 'PAP', distance: 50 },
  { id: '100_PAP', label: '100m Papillon', shortLabel: '100m Pap', nage: 'Papillon', styleId: 'PAP', distance: 100 },
  { id: '200_PAP', label: '200m Papillon', shortLabel: '200m Pap', nage: 'Papillon', styleId: 'PAP', distance: 200 },

  // 4 Nages
  { id: '100_4N', label: '100m 4 Nages', shortLabel: '100m 4N', nage: '4 Nages', styleId: '4N', distance: 100 },
  { id: '200_4N', label: '200m 4 Nages', shortLabel: '200m 4N', nage: '4 Nages', styleId: '4N', distance: 200 },
  { id: '400_4N', label: '400m 4 Nages', shortLabel: '400m 4N', nage: '4 Nages', styleId: '4N', distance: 400 },
];

export const PERFORMANCES_STORAGE_PREFIX = 'scb_athlete_perfs_';
export const LEGACY_STORAGE_PREFIX = 'ovs_athlete_perfs_';

/**
 * Convertit un temps en secondes en chaîne de chrono lisible (ex: "32.45 s" ou "1:04.20")
 */
export const formatSecondsToChrono = (sec) => {
  if (!sec || isNaN(sec)) return '--:--';
  const num = Number(sec);
  if (num >= 60) {
    const min = Math.floor(num / 60);
    const remainder = (num % 60).toFixed(2);
    return `${min}:${remainder.padStart(5, '0')}`;
  }
  return `${num.toFixed(2)} s`;
};

/**
 * Parse une saisie de chrono en secondes décimales (supporte "32.5", "32,5", "1:04.2", "01:04,20")
 */
export const parseTimeToSeconds = (str = '') => {
  if (!str) return 0;
  const clean = String(str).trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 2) {
    return (parseFloat(parts[0]) || 0) * 60 + (parseFloat(parts[1]) || 0);
  }
  return parseFloat(clean) || 0;
};

/**
 * Récupère les performances d'un athlète dans le localStorage (supporte scb_ et ovs_)
 */
export const getAthleteStoredPerformances = (athleteId) => {
  if (!athleteId) return [];
  try {
    const raw = localStorage.getItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`) ||
                localStorage.getItem(`${LEGACY_STORAGE_PREFIX}${athleteId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(p => {
          const display = p.chrono_str || p.time_str || (p.seconds ? formatSecondsToChrono(p.seconds) : '-');
          return {
            ...p,
            chrono_str: display,
            time_str: display
          };
        });
      }
    }
  } catch {}
  return [];
};

/**
 * Enregistre les performances d'un athlète dans le localStorage, synchronise avec la table
 * relationnelle `public.performances` (et miroir `club_settings`) puis émet l'événement de mise à jour.
 */
export const saveAthleteStoredPerformances = (athleteId, performancesList) => {
  if (!athleteId) return;
  try {
    const serialized = JSON.stringify(performancesList);
    localStorage.setItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`, serialized);
    localStorage.setItem(`${LEGACY_STORAGE_PREFIX}${athleteId}`, serialized);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ovia_performances_updated', { detail: { athleteId } }));
    }

    // 1. Miroir JSON sur `club_settings` (compatibilité totale avant/après migration v2)
    supabase
      .from('club_settings')
      .upsert({
        key: `athlete_perfs_${athleteId}`,
        value: performancesList,
        updated_at: new Date().toISOString()
      })
      .then(() => {})
      .catch(() => {});

    // 2. Synchronisation vers la table relationnelle `public.performances` (si provisionnée)
    if (Array.isArray(performancesList) && performancesList.length > 0) {
      const latest = performancesList[0];
      if (latest && latest.event_id && Number(latest.seconds) > 0 && !latest._syncedToSql) {
        supabase
          .from('performances')
          .insert([{
            athlete_id: athleteId,
            event_id: latest.event_id,
            event_label: latest.event_label || latest.event_id,
            bassin: latest.bassin === '50m' ? '50m' : '25m',
            seconds: Number(latest.seconds),
            chrono_str: latest.chrono_str || formatSecondsToChrono(Number(latest.seconds)),
            date_perf: latest.date_perf || new Date().toISOString().split('T')[0],
            notes: latest.notes || null
          }])
          .then(({ error }) => {
            if (!error) {
              try {
                const updated = performancesList.map((item, idx) =>
                  idx === 0 ? { ...item, _syncedToSql: true } : item
                );
                localStorage.setItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`, JSON.stringify(updated));
              } catch {}
            }
          })
          .catch(() => {});
      }
    }
  } catch (e) {
    console.warn('Erreur sauvegarde localStorage performances:', e);
  }
};

/**
 * Supprime un chrono côté localStorage, miroir club_settings ET table SQL `public.performances`
 * pour éviter qu'une performance supprimée ne réapparaisse au rechargement.
 */
export const deleteAthletePerformanceFromCloud = async (athleteId, perfId, remainingList = []) => {
  if (!athleteId) return;
  try {
    const serialized = JSON.stringify(remainingList);
    localStorage.setItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`, serialized);
    localStorage.setItem(`${LEGACY_STORAGE_PREFIX}${athleteId}`, serialized);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ovia_performances_updated', { detail: { athleteId } }));
    }

    await supabase
      .from('club_settings')
      .upsert({
        key: `athlete_perfs_${athleteId}`,
        value: remainingList,
        updated_at: new Date().toISOString()
      });

    if (perfId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(perfId))) {
      await supabase
        .from('performances')
        .delete()
        .eq('id', perfId)
        .eq('athlete_id', athleteId);
    }
  } catch (err) {
    console.warn('Erreur suppression cloud performance:', err);
  }
};

/**
 * Fusionne deux listes de performances sans doublons
 */
const mergePerformancesLists = (localList = [], remoteList = []) => {
  const map = new Map();
  [...remoteList, ...localList].forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const key = p.id || `${p.event_id}_${Number(p.seconds || 0).toFixed(2)}_${p.date_perf}`;
    if (!map.has(key)) {
      const display = p.chrono_str || p.time_str || (p.seconds ? formatSecondsToChrono(p.seconds) : '-');
      map.set(key, {
        ...p,
        chrono_str: display,
        time_str: display
      });
    }
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.date_perf || b.created_at || 0) - new Date(a.date_perf || a.created_at || 0)
  );
};

/**
 * Récupère et synchronise les performances d'un athlète depuis Supabase
 * (Table relationnelle `public.performances` prioritaire + fallback `club_settings`)
 */
export const fetchAthleteCloudPerformances = async (athleteId) => {
  if (!athleteId) return [];
  const localPerfs = getAthleteStoredPerformances(athleteId);
  let remotePerfs = [];

  try {
    // 1. Lecture table relationnelle `public.performances`
    const { data: sqlRows, error: sqlErr } = await supabase
      .from('performances')
      .select('*')
      .eq('athlete_id', athleteId)
      .order('date_perf', { ascending: false });

    if (!sqlErr && Array.isArray(sqlRows) && sqlRows.length > 0) {
      remotePerfs = sqlRows.map(r => ({ ...r, _syncedToSql: true }));
    }
  } catch {}

  try {
    // 2. Complément depuis `club_settings`
    const { data, error } = await supabase
      .from('club_settings')
      .select('value')
      .eq('key', `athlete_perfs_${athleteId}`)
      .maybeSingle();

    if (!error && data && Array.isArray(data.value)) {
      remotePerfs = mergePerformancesLists(remotePerfs, data.value);
    }
  } catch {}

  if (remotePerfs.length > 0) {
    const merged = mergePerformancesLists(localPerfs, remotePerfs);
    const serialized = JSON.stringify(merged);
    localStorage.setItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`, serialized);
    localStorage.setItem(`${LEGACY_STORAGE_PREFIX}${athleteId}`, serialized);
    return merged;
  }

  return localPerfs;
};

/**
 * Synchronise l'ensemble des performances de tous les athlètes depuis Supabase vers localStorage
 */
export const syncAllPerformancesFromCloud = async () => {
  const byAthlete = new Map();

  // 1. Table relationnelle `public.performances`
  try {
    const { data: sqlRows, error: sqlErr } = await supabase
      .from('performances')
      .select('*')
      .order('date_perf', { ascending: false });

    if (!sqlErr && Array.isArray(sqlRows)) {
      sqlRows.forEach(r => {
        if (!r.athlete_id) return;
        if (!byAthlete.has(r.athlete_id)) byAthlete.set(r.athlete_id, []);
        byAthlete.get(r.athlete_id).push({ ...r, _syncedToSql: true });
      });
    }
  } catch {}

  // 2. Fallback / historique `club_settings`
  try {
    const { data, error } = await supabase
      .from('club_settings')
      .select('key, value')
      .like('key', 'athlete_perfs_%');

    if (!error && Array.isArray(data)) {
      data.forEach((row) => {
        const athleteId = row.key.replace('athlete_perfs_', '');
        if (athleteId && Array.isArray(row.value)) {
          const existing = byAthlete.get(athleteId) || [];
          byAthlete.set(athleteId, mergePerformancesLists(existing, row.value));
        }
      });
    }
  } catch {}

  let updatedAny = false;
  byAthlete.forEach((remoteList, athleteId) => {
    const localPerfs = getAthleteStoredPerformances(athleteId);
    const merged = mergePerformancesLists(localPerfs, remoteList);
    const serialized = JSON.stringify(merged);
    localStorage.setItem(`${PERFORMANCES_STORAGE_PREFIX}${athleteId}`, serialized);
    localStorage.setItem(`${LEGACY_STORAGE_PREFIX}${athleteId}`, serialized);
    updatedAny = true;
  });

  if (updatedAny && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ovia_performances_updated'));
  }
};

