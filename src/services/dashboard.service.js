/**
 * =====================================================
 * OVIA SPORT — Dashboard Service Layer
 * =====================================================
 * Agrégation des données de synthèse exécutive, alertes,
 * assiduité et remplissage des groupes pour la direction.
 */

import { supabase } from '../supabaseClient';
import { evaluateAthleteAccess, isDateCoveredToday } from '../utils/athleteHelpers';
import { calculateInsuranceStatus } from '../hooks/useAssurances';

const JOURS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

const GROUP_SERIES_COLORS = [
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#06b6d4', // Cyan
  '#ec4899', // Pink
];

/** Clé calendaire locale YYYY-MM-DD (évite les décalages UTC de toISOString) */
const toLocalDateKey = (dateInput) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Début de saison sportive (1er septembre) */
const getSeasonStartDate = () => {
  const now = new Date();
  const startYear = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return new Date(startYear, 8, 1, 0, 0, 0, 0);
};

const parseHoraires = (horairesText) => {
  if (!horairesText) return [];
  try {
    const parsed = JSON.parse(horairesText);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
};

const DASHBOARD_ATHLETE_SELECT = `
  id, nom, prenom, sexe, date_naissance, telephone, groupe, groupe_id,
  est_actif, date_inscription, certificat_medical_valide,
  cartes_acces(statut, date_dernier_paiement, quota_reset_at),
  cotisations(montant_paye, date_paiement, periode_couverte_fin),
  presences(date_scan),
  groupes(id, nom, horaires)
`;

const DASHBOARD_ATHLETE_SELECT_LEGACY = `
  id, nom, prenom, sexe, date_naissance, telephone, groupe, groupe_id,
  est_actif, date_inscription, certificat_medical_valide,
  cartes_acces(statut, date_dernier_paiement),
  cotisations(montant_paye, date_paiement, periode_couverte_fin),
  presences(date_scan),
  groupes(id, nom, horaires)
`;

// Cache mémoire SWR (affichage instantané au retour sur le Dashboard)
const DASHBOARD_CACHE_TTL_MS = 30_000;
let cachedDashboardOverview = null;
let cachedDashboardTs = 0;

export function getCachedDashboardOverview() {
  return cachedDashboardOverview;
}

export function invalidateDashboardCache() {
  cachedDashboardTs = 0;
}

/**
 * Récupère l'ensemble des données agrégées pour le tableau de bord
 * (Requêtes parallélisées + zéro transfert de blobs Base64 photos/documents)
 */
export async function getDashboardOverview({ forceRefresh = false } = {}) {
  if (
    !forceRefresh &&
    cachedDashboardOverview &&
    Date.now() - cachedDashboardTs < DASHBOARD_CACHE_TTL_MS
  ) {
    return cachedDashboardOverview;
  }

  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const seasonStart = getSeasonStartDate();
    const seasonStartIso = seasonStart.toISOString();
    const seasonStartDateStr = toLocalDateKey(seasonStart);

    // Exécution PARALLÈLE de toutes les requêtes Dashboard
    const [
      athletesRes,
      todayScansRes,
      seasonScansRes,
      groupesRes,
      photoIdsRes,
      certIdsRes,
      pricingRes,
      seasonCotisRes,
      assurancesRes,
    ] = await Promise.all([
      supabase
        .from('athletes')
        .select(DASHBOARD_ATHLETE_SELECT)
        .eq('est_actif', true)
        .order('date_inscription', { ascending: false })
        .then((res) =>
          res.error && (res.error.code === '42703' || res.error.message?.includes('quota_reset_at'))
            ? supabase
                .from('athletes')
                .select(DASHBOARD_ATHLETE_SELECT_LEGACY)
                .eq('est_actif', true)
                .order('date_inscription', { ascending: false })
            : res
        ),
      supabase
        .from('presences')
        .select('athlete_id')
        .gte('date_scan', todayStart.toISOString()),
      supabase
        .from('presences')
        .select('date_scan, athlete_id')
        .gte('date_scan', seasonStartIso),
      supabase
        .from('groupes')
        .select('id, nom, capacite_max'),
      supabase
        .from('athletes')
        .select('id')
        .eq('est_actif', true)
        .not('photo', 'is', null)
        .neq('photo', ''),
      supabase
        .from('athletes')
        .select('id')
        .eq('est_actif', true)
        .not('certificat_medical', 'is', null)
        .neq('certificat_medical', ''),
      supabase
        .from('club_settings')
        .select('value')
        .eq('key', 'cotisation_adhesion')
        .maybeSingle(),
      supabase
        .from('cotisations')
        .select('montant_paye, date_paiement, athlete_id')
        .gte('date_paiement', seasonStartDateStr),
      supabase
        .from('assurances')
        .select('athlete_id, date_fin')
        .order('date_fin', { ascending: false }),
    ]);

    const { data: athletesData, error: athletesError } = athletesRes;
    if (athletesError) {
      console.warn('Erreur chargement athlètes dashboard:', athletesError);
      throw athletesError;
    }

    const photoSet = new Set((photoIdsRes.data || []).map((r) => r.id));
    const certDocSet = new Set((certIdsRes.data || []).map((r) => r.id));
    const todayScans = todayScansRes.data;
    const seasonScans = seasonScansRes.data || [];
    const groupesData = groupesRes.data || [];
    const seasonCotis = seasonCotisRes.data || [];
    const assurancesList = assurancesRes.data || [];
    const parsedTarif = Number(pricingRes?.data?.value);
    const tarifToUse = parsedTarif > 0 ? parsedTarif : 3000;

    // Assurances actives les plus récentes par athlète (badge & alertes)
    const latestAssuranceByAthlete = new Map();
    assurancesList.forEach((ass) => {
      if (!ass?.athlete_id) return;
      const prev = latestAssuranceByAthlete.get(String(ass.athlete_id));
      if (!prev || new Date(ass.date_fin || 0) > new Date(prev.date_fin || 0)) {
        latestAssuranceByAthlete.set(String(ass.athlete_id), ass);
      }
    });

    let active = 0;
    let suspended = 0;
    let missingRevenue = 0;
    let uninsuredCount = 0;

    const now = new Date();
    const in7Days = new Date();
    in7Days.setDate(in7Days.getDate() + 7);

    const expiringSoon = [];
    const expiredList = [];
    const incompleteFiles = [];
    const dropoutList = [];
    const neverScannedList = [];
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    (athletesData || []).forEach(athlete => {
      const rawCards = athlete.cartes_acces;
      const cardObj = Array.isArray(rawCards) ? rawCards[0] : rawCards;
      const statut = cardObj?.statut || 'ACTIVE';
      const evalAccess = evaluateAthleteAccess(athlete);
      const isBlocked = evalAccess.code === 'BLOQUE';
      if (!isBlocked) {
        active++;
      } else {
        suspended++;
      }

      // Compteur d'assurances manquantes ou expirées (pour badge UX-04)
      const athAssurance = latestAssuranceByAthlete.get(String(athlete.id));
      if (!calculateInsuranceStatus(athAssurance).isCovered) {
        uninsuredCount++;
      }

      // Séparation nette Décrochage (>14j après dernier scan) vs Jamais scannés (UX-02)
      const presList = Array.isArray(athlete.presences) ? athlete.presences.filter(p => p && p.date_scan) : [];
      if (presList.length > 0) {
        const sortedPres = [...presList].sort((a, b) => new Date(b.date_scan) - new Date(a.date_scan));
        const lastScanDate = new Date(sortedPres[0].date_scan);
        if (!isNaN(lastScanDate.getTime()) && lastScanDate < fourteenDaysAgo) {
          const daysAbsent = Math.floor((now - lastScanDate) / (1000 * 60 * 60 * 24));
          dropoutList.push({
            ...athlete,
            lastScanDateStr: lastScanDate.toLocaleDateString('fr-FR'),
            daysAbsent
          });
        }
      } else {
        const inscDate = athlete.date_inscription ? new Date(athlete.date_inscription) : null;
        const daysSinceInsc = inscDate && !isNaN(inscDate.getTime())
          ? Math.max(0, Math.floor((now - inscDate) / (1000 * 60 * 60 * 24)))
          : 0;
        neverScannedList.push({
          ...athlete,
          lastScanDateStr: 'Jamais scanné',
          daysAbsent: daysSinceInsc
        });
      }

      // Dossiers incomplets (certificat médical ou photo — vérifié via sets d'IDs légers)
      const missingCertif = !athlete.certificat_medical_valide && !certDocSet.has(athlete.id);
      const missingPhoto = !photoSet.has(athlete.id);
      if (missingCertif || missingPhoto) {
        incompleteFiles.push({
          ...athlete,
          missingCertif,
          missingPhoto
        });
      }

      // Analyse des dates de cotisations (fin de journée locale inclusive)
      const validCotis = Array.isArray(athlete.cotisations)
        ? athlete.cotisations.filter(c => c && c.periode_couverte_fin && !isNaN(new Date(c.periode_couverte_fin).getTime()))
        : [];

      if (validCotis.length > 0) {
        const sorted = [...validCotis].sort((a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin));
        const endDate = new Date(sorted[0].periode_couverte_fin);
        const endDateStr = isNaN(endDate.getTime()) ? '-' : endDate.toLocaleDateString('fr-FR');
        const endDay = new Date(endDate);
        endDay.setHours(23, 59, 59, 999);

        if (!isDateCoveredToday(endDate)) {
          const daysExpired = Math.max(1, Math.ceil((now - endDay) / (1000 * 60 * 60 * 24)));
          expiredList.push({
            ...athlete,
            endDateStr,
            daysExpired
          });
          missingRevenue += tarifToUse;
        } else if (endDay <= in7Days) {
          const daysLeft = Math.max(0, Math.floor((endDay - now) / (1000 * 60 * 60 * 24)));
          expiringSoon.push({
            ...athlete,
            endDateStr,
            daysLeft
          });
        }
      } else {
        const lastPayment = cardObj?.date_dernier_paiement;

        if (lastPayment && !isNaN(new Date(lastPayment).getTime())) {
          const payDate = new Date(lastPayment);
          const estEndDate = new Date(payDate.getTime() + 30 * 24 * 60 * 60 * 1000);
          const endDateStr = isNaN(estEndDate.getTime()) ? '-' : estEndDate.toLocaleDateString('fr-FR');
          const estEndDay = new Date(estEndDate);
          estEndDay.setHours(23, 59, 59, 999);
          if (!isDateCoveredToday(estEndDate)) {
            const daysExpired = Math.max(1, Math.ceil((now - estEndDay) / (1000 * 60 * 60 * 24)));
            expiredList.push({
              ...athlete,
              endDateStr,
              daysExpired
            });
            missingRevenue += tarifToUse;
          } else if (estEndDay <= in7Days) {
            const daysLeft = Math.max(0, Math.floor((estEndDay - now) / (1000 * 60 * 60 * 24)));
            expiringSoon.push({
              ...athlete,
              endDateStr,
              daysLeft
            });
          }
        } else if (statut !== 'ACTIVE' || evalAccess.code === 'BLOQUE') {
          expiredList.push({
            ...athlete,
            endDateStr: 'Non réglé',
            daysExpired: 99
          });
          missingRevenue += tarifToUse;
        }
      }
    });

    // 2. Scans d'aujourd'hui (déjà récupérés en parallèle)
    const todayScansSet = new Set(todayScans?.map(p => p.athlete_id) || []);
    const uniqueTodayAthletes = todayScansSet.size;

    // 3. Suivi des présences attendues aujourd'hui selon le planning
    const todayDayName = JOURS_FR[new Date().getDay()];
    let tomorrowIndex = new Date().getDay() + 1;
    if (tomorrowIndex > 6) tomorrowIndex = 0;
    const tomorrowDayName = JOURS_FR[tomorrowIndex];

    const expectedTodayList = [];
    const absentTodayList = [];
    const planningTodayMap = new Map();
    const planningTomorrowMap = new Map();

    (athletesData || []).forEach(athlete => {
      const rawGroup = athlete.groupes;
      const grpObj = Array.isArray(rawGroup) ? rawGroup[0] : rawGroup;
      if (!grpObj) return;
      const groupName = grpObj.nom || athlete.groupe;
      if (!groupName) return;
      const groupHoraires = parseHoraires(grpObj.horaires);

      const sessionToday = groupHoraires.find(h => h && h.jour === todayDayName);
      const sessionTomorrow = groupHoraires.find(h => h && h.jour === tomorrowDayName);

      if (sessionToday && sessionToday.heure) {
        expectedTodayList.push(athlete);
        if (!planningTodayMap.has(groupName)) {
          planningTodayMap.set(groupName, { nom: groupName, heure: sessionToday.heure, inscrits: 0 });
        }
        planningTodayMap.get(groupName).inscrits += 1;

        if (!todayScansSet.has(athlete.id)) {
          absentTodayList.push({
            ...athlete,
            heureSeance: sessionToday.heure
          });
        }
      }

      if (sessionTomorrow && sessionTomorrow.heure) {
        if (!planningTomorrowMap.has(groupName)) {
          planningTomorrowMap.set(groupName, { nom: groupName, heure: sessionTomorrow.heure, inscrits: 0 });
        }
        planningTomorrowMap.get(groupName).inscrits += 1;
      }
    });

    // 4. Effectifs & Remplissage Réel des Groupes (BUG-02 + UX-01)
    // Mapping unifié par ID ou nom normalisé sur les athlètes ACTIFS uniquement
    const activeAthleteGroupMap = new Map(); // athleteId -> canonicalGroupName
    const groupBucketMap = new Map(); // normalizedName -> { id, nom, max, count }

    (groupesData || []).forEach((g) => {
      const cleanNom = String(g.nom || 'Groupe').trim();
      const norm = cleanNom.toLowerCase();
      if (!groupBucketMap.has(norm)) {
        groupBucketMap.set(norm, {
          id: g.id,
          nom: cleanNom,
          max: Number(g.capacite_max) > 0 ? Number(g.capacite_max) : 20,
          count: 0,
        });
      }
    });

    (athletesData || []).forEach((athlete) => {
      const rawGroup = athlete.groupes;
      const grpObj = Array.isArray(rawGroup) ? rawGroup[0] : rawGroup;
      const label = String(grpObj?.nom || athlete.groupe || '').trim();

      // Match prioritaire par groupe_id
      let matchedBucket = null;
      if (athlete.groupe_id) {
        for (const bucket of groupBucketMap.values()) {
          if (String(bucket.id) === String(athlete.groupe_id)) {
            matchedBucket = bucket;
            break;
          }
        }
      }
      // Fallback par nom normalisé (athlètes importés CSV ou inscrits via texte libre)
      if (!matchedBucket && label) {
        matchedBucket = groupBucketMap.get(label.toLowerCase()) || null;
      }
      // Si un groupe existe sur l'athlète mais n'est pas encore dans la table `groupes`
      if (!matchedBucket && label) {
        const norm = label.toLowerCase();
        matchedBucket = { id: `text-${norm}`, nom: label, max: 20, count: 0 };
        groupBucketMap.set(norm, matchedBucket);
      }

      if (matchedBucket) {
        matchedBucket.count += 1;
        activeAthleteGroupMap.set(String(athlete.id), matchedBucket.nom);
      } else {
        activeAthleteGroupMap.set(String(athlete.id), 'Non assigné');
      }
    });

    let totalCapacity = 0;
    let totalEnrolled = 0;
    const groupCapacityStats = Array.from(groupBucketMap.values())
      .filter((g) => g.count > 0 || g.max > 0)
      .map((g) => {
        totalCapacity += g.max;
        totalEnrolled += g.count;
        const fillRate = g.max > 0 ? Math.min(100, Math.round((g.count / g.max) * 100)) : 0;
        return { id: g.id, nom: g.nom, count: g.count, max: g.max, fillRate };
      });

    const globalFillRate = totalCapacity > 0 ? Math.min(100, Math.round((totalEnrolled / totalCapacity) * 100)) : 0;

    // 5. Courbes d'assiduité continues avec noms de groupes unifiés (BUG-03 + UX-01 + FEAT-04)
    const canonicalGroupNames = groupCapacityStats.map((g) => g.nom);
    const groupSeries = canonicalGroupNames.map((nom, idx) => ({
      key: nom,
      label: nom,
      color: GROUP_SERIES_COLORS[idx % GROUP_SERIES_COLORS.length],
    }));

    const buildEmptyRow = (name, date) => {
      const row = { name, date, Total: 0 };
      canonicalGroupNames.forEach((gNom) => {
        row[gNom] = 0;
      });
      return row;
    };

    const buildDailyTrend = (daysCount) => {
      const map = new Map();
      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const dateKey = toLocalDateKey(d);
        const label = daysCount <= 7
          ? d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
          : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        map.set(dateKey, buildEmptyRow(label, dateKey));
      }

      seasonScans.forEach((scan) => {
        if (!scan?.date_scan) return;
        const dateKey = toLocalDateKey(scan.date_scan);
        const row = map.get(dateKey);
        if (!row) return;
        row.Total += 1;
        const gNom = activeAthleteGroupMap.get(String(scan.athlete_id));
        if (gNom && Object.prototype.hasOwnProperty.call(row, gNom)) {
          row[gNom] += 1;
        }
      });

      return Array.from(map.values());
    };

    const buildSeasonMonthlyTrend = () => {
      const map = new Map();
      const cursor = new Date(seasonStart.getFullYear(), seasonStart.getMonth(), 1);
      const endMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      while (cursor <= endMonth) {
        const mKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
        const label = cursor.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
        map.set(mKey, buildEmptyRow(label, mKey));
        cursor.setMonth(cursor.getMonth() + 1);
      }

      seasonScans.forEach((scan) => {
        if (!scan?.date_scan) return;
        const d = new Date(scan.date_scan);
        if (isNaN(d.getTime())) return;
        const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const row = map.get(mKey);
        if (!row) return;
        row.Total += 1;
        const gNom = activeAthleteGroupMap.get(String(scan.athlete_id));
        if (gNom && Object.prototype.hasOwnProperty.call(row, gNom)) {
          row[gNom] += 1;
        }
      });

      return Array.from(map.values());
    };

    const presenceTrends = {
      '7d': buildDailyTrend(7),
      '30d': buildDailyTrend(30),
      'season': buildSeasonMonthlyTrend(),
    };

    // 6. CA Encaissé & Taux de recouvrement (FEAT-02)
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let collectedRevenueMonth = 0;
    let collectedRevenueSeason = 0;

    seasonCotis.forEach((c) => {
      const amt = Number(c?.montant_paye) || 0;
      collectedRevenueSeason += amt;
      const payKey = toLocalDateKey(c?.date_paiement);
      if (payKey && payKey.startsWith(currentMonthPrefix)) {
        collectedRevenueMonth += amt;
      }
    });

    const totalExpectedMonth = collectedRevenueMonth + missingRevenue;
    const recoveryRate = totalExpectedMonth > 0
      ? Math.round((collectedRevenueMonth / totalExpectedMonth) * 100)
      : (athletesData?.length > 0 ? Math.round((active / athletesData.length) * 100) : 100);

    const overview = {
      total: athletesData?.length || 0,
      active,
      suspended,
      todayPresences: uniqueTodayAthletes,
      expectedToday: expectedTodayList.length,
      missingRevenue,
      collectedRevenueMonth,
      collectedRevenueSeason,
      recoveryRate,
      uninsuredCount,
      absentTodayList,
      expiringSoon,
      expiredList,
      incompleteFiles,
      dropoutList: dropoutList.sort((a, b) => b.daysAbsent - a.daysAbsent),
      neverScannedList,
      groupCapacityStats,
      groupSeries,
      totalCapacity,
      totalEnrolled,
      globalFillRate,
      recent: athletesData?.slice(0, 8) || [],
      allAthletes: athletesData || [],
      dailyPresenceTrend: presenceTrends['7d'],
      presenceTrends,
      planningToday: Array.from(planningTodayMap.values()).sort((a, b) => a.heure.localeCompare(b.heure)),
      planningTomorrow: Array.from(planningTomorrowMap.values()).sort((a, b) => a.heure.localeCompare(b.heure))
    };

    cachedDashboardOverview = overview;
    cachedDashboardTs = Date.now();
    return overview;
  } catch (error) {
    console.error('Erreur getDashboardOverview:', error);
    throw error;
  }
}
