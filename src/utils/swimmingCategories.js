/**
 * Catégories officielles de natation (Fédération Algérienne de Natation / World Aquatics)
 * et détection intelligente des fratries / réductions familiales.
 */

import { calculateAge } from './formatters';
import { supabase } from '../supabaseClient';

/**
 * Liste officielle des catégories d'âge FANA (Fédération Algérienne de Natation)
 */
export const FANA_CATEGORIES = [
  { code: 'ECOLE', name: 'École', simpleName: 'ÉCOLE', ageBracket: '2017 et +', label: 'École (2017+)', catBadge: 'CAT: ÉCOLE', color: '#38bdf8', badgeBg: 'rgba(56, 189, 248, 0.15)' },
  { code: 'POU', name: 'Poussin', simpleName: 'POUSSIN', ageBracket: '2016', label: 'Poussin (2016)', catBadge: 'CAT: POUSSIN', color: '#818cf8', badgeBg: 'rgba(129, 140, 248, 0.15)' },
  { code: 'BEN', name: 'Benjamin', simpleName: 'BENJAMIN', ageBracket: '2014 - 2015', label: 'Benjamin (2014-2015)', catBadge: 'CAT: BENJAMIN', color: '#34d399', badgeBg: 'rgba(52, 211, 153, 0.15)' },
  { code: 'MIN', name: 'Minime', simpleName: 'MINIME', ageBracket: '2012 - 2013', label: 'Minime (2012-2013)', catBadge: 'CAT: MINIME', color: '#fbbf24', badgeBg: 'rgba(251, 191, 36, 0.15)' },
  { code: 'CAD', name: 'Cadet', simpleName: 'CADET', ageBracket: '2010 - 2011', label: 'Cadet (2010-2011)', catBadge: 'CAT: CADET', color: '#fb923c', badgeBg: 'rgba(251, 146, 60, 0.15)' },
  { code: 'JUN', name: 'Junior', simpleName: 'JUNIOR', ageBracket: '2008 - 2009', label: 'Junior (2008-2009)', catBadge: 'CAT: JUNIOR', color: '#f43f5e', badgeBg: 'rgba(244, 63, 94, 0.15)' },
  { code: 'SEN', name: 'Senior', simpleName: 'SENIOR', ageBracket: '2007 et avant', label: 'Senior (2007 et avant)', catBadge: 'CAT: SENIOR', color: '#a855f7', badgeBg: 'rgba(168, 85, 247, 0.15)' },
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
 * Retourne la catégorie officielle de natation selon la formule exacte du club :
 * =SI(D15>=2017;"école";SI(D15=2016;"Poussin";SI(D15>=2014;"Benjamin";SI(D15>=2012;"Minime";SI(D15>=2010;"Cadet";SI(D15>=2008;"Junior";SI(D15<=2007;"Sinior";)))))))
 * 
 * @param {string|Date|object} dateOrAthlete - Date de naissance ou objet athlète
 * @param {string} [explicitSexe] - 'M' ou 'F' (optionnel)
 * @returns {{ code: string, fanaCode: string, label: string, shortLabel: string, simpleName: string, catBadge: string, fanaCategory: string, ageBracket: string, birthYear: number|null, age: number|null, sportingAge: number|null, color: string, badgeBg: string }}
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
      birthYear: null,
      age: null, 
      sportingAge: null, 
      color: '#94a3b8', 
      badgeBg: 'rgba(148, 163, 184, 0.15)' 
    };
  }

  const currentYear = new Date().getFullYear();
  const sportingAge = currentYear - birthYear;
  const civilAge = calculateAge(dateNaissance) ?? sportingAge;

  // Logique exacte spécifiée :
  // D15 >= 2017 -> école
  // D15 = 2016  -> Poussin
  // D15 >= 2014 -> Benjamin (2014 - 2015)
  // D15 >= 2012 -> Minime (2012 - 2013)
  // D15 >= 2010 -> Cadet (2010 - 2011)
  // D15 >= 2008 -> Junior (2008 - 2009)
  // D15 <= 2007 -> Sinior (Senior)

  if (birthYear >= 2017) {
    return { 
      code: 'ECOLE', 
      fanaCode: 'AVE', 
      name: 'École',
      label: 'École (2017+)', 
      shortLabel: 'École', 
      simpleName: 'ÉCOLE',
      catBadge: 'CAT: ÉCOLE',
      fanaCategory: 'École',
      ageBracket: '2017 et +', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#38bdf8', 
      badgeBg: 'rgba(56, 189, 248, 0.15)' 
    };
  } else if (birthYear === 2016) {
    return { 
      code: 'POU', 
      fanaCode: 'POU', 
      name: 'Poussin',
      label: 'Poussin (2016)', 
      shortLabel: 'Poussin', 
      simpleName: 'POUSSIN',
      catBadge: 'CAT: POUSSIN',
      fanaCategory: 'Poussin',
      ageBracket: '2016', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#818cf8', 
      badgeBg: 'rgba(129, 140, 248, 0.15)' 
    };
  } else if (birthYear >= 2014) {
    return { 
      code: 'BEN', 
      fanaCode: 'BEN', 
      name: 'Benjamin',
      label: 'Benjamin (2014-2015)', 
      shortLabel: 'Benjamin', 
      simpleName: 'BENJAMIN',
      catBadge: 'CAT: BENJAMIN',
      fanaCategory: 'Benjamin',
      ageBracket: '2014 - 2015', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#34d399', 
      badgeBg: 'rgba(52, 211, 153, 0.15)' 
    };
  } else if (birthYear >= 2012) {
    return { 
      code: 'MIN', 
      fanaCode: 'MIN', 
      name: 'Minime',
      label: 'Minime (2012-2013)', 
      shortLabel: 'Minime', 
      simpleName: 'MINIME',
      catBadge: 'CAT: MINIME',
      fanaCategory: 'Minime',
      ageBracket: '2012 - 2013', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#fbbf24', 
      badgeBg: 'rgba(251, 191, 36, 0.15)' 
    };
  } else if (birthYear >= 2010) {
    return { 
      code: 'CAD', 
      fanaCode: 'CAD', 
      name: 'Cadet',
      label: 'Cadet (2010-2011)', 
      shortLabel: 'Cadet', 
      simpleName: 'CADET',
      catBadge: 'CAT: CADET',
      fanaCategory: 'Cadet',
      ageBracket: '2010 - 2011', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#fb923c', 
      badgeBg: 'rgba(251, 146, 60, 0.15)' 
    };
  } else if (birthYear >= 2008) {
    return { 
      code: 'JUN', 
      fanaCode: 'JUN', 
      name: 'Junior',
      label: 'Junior (2008-2009)', 
      shortLabel: 'Junior', 
      simpleName: 'JUNIOR',
      catBadge: 'CAT: JUNIOR',
      fanaCategory: 'Junior',
      ageBracket: '2008 - 2009', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#f43f5e', 
      badgeBg: 'rgba(244, 63, 94, 0.15)' 
    };
  } else {
    // birthYear <= 2007 : Sinior / Senior
    return { 
      code: 'SEN', 
      fanaCode: 'SEN', 
      name: 'Senior',
      label: 'Senior (<=2007)', 
      shortLabel: 'Senior', 
      simpleName: 'SENIOR',
      catBadge: 'CAT: SENIOR',
      fanaCategory: 'Senior',
      ageBracket: '2007 et avant', 
      birthYear,
      age: civilAge, 
      sportingAge, 
      color: '#a855f7', 
      badgeBg: 'rgba(168, 85, 247, 0.15)' 
    };
  }
};

/**
 * Détecte les fratries parmi une liste d'athlètes (même nom de famille ou même numéro de téléphone tuteur)
 * @param {Array} athletes 
 * @returns {Map<string, { familyId: string, count: number, members: Array, discountPercent: number }>}
 */
export const detectSiblingGroups = (athletes = []) => {
  const familyMap = new Map();

  athletes.forEach(athlete => {
    const nomClean = (athlete.nom || '').trim().toUpperCase();
    const phoneClean = (athlete.contact_urgence || athlete.telephone_tuteur || athlete.telephone || '').replace(/\D/g, '');
    
    if (!nomClean && !phoneClean) return;

    const key = nomClean ? `NOM_${nomClean}` : `TEL_${phoneClean}`;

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
          .then(() => {})
          .catch(() => {});
      }
    }
  } catch (e) {
    console.warn('Erreur sauvegarde localStorage performances:', e);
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

