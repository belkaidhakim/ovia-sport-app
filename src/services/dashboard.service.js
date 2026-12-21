/**
 * =====================================================
 * OVIA SPORT — Dashboard Service Layer (v1.7.0)
 * =====================================================
 * Agrégation exécutive pour la direction :
 * - 4 KPIs (Effectifs Actifs, Trésorerie Cash-in, Conformité Bassin, Fréquentation & Tendance 7j)
 * - Filtrage instantané multi-bassins / multi-sites (AB Park, OPOW, Bassin 25m...)
 * - Détection de la séance en cours + taux de présence temps réel
 * - 4 niveaux d'alertes actionnables (Bloqués, À renouveler 15j, Décrochage, À activer)
 */

import { supabase } from '../supabaseClient';
import { evaluateAthleteAccess, isDateCoveredToday } from '../utils/athleteHelpers';
import { calculateInsuranceStatus } from '../utils/insuranceHelpers';

const JOURS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

const GROUP_SERIES_COLORS = [
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#06b6d4', // Cyan
  '#ec4899', // Pink
];

const parseHoraires = (horairesText) => {
  if (!horairesText) return [];
  if (Array.isArray(horairesText)) return horairesText;
  try {
    const parsed = JSON.parse(horairesText);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
};

/** Clé calendaire locale YYYY-MM-DD */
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

/** Convertit "HH:MM" en minutes depuis minuit */
const timeToMinutes = (hhmm) => {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.match(/(\d{1,2})[:h](\d{2})/i);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
};

/** Extrait le nom court du site / bassin (ex: "AB Park, Lignes 1-2" -> "AB Park") */
const extractPoolSiteName = (rawPool) => {
  if (!rawPool || typeof rawPool !== 'string') return null;
  const cleaned = rawPool.split(',')[0].split('·')[0].trim();
  return cleaned || null;
};

const DASHBOARD_ATHLETE_SELECT = `
  id, nom, prenom, sexe, date_naissance, telephone, contact_urgence, groupe, groupe_id,
  est_actif, date_inscription, certificat_medical_valide,
  cartes_acces(statut, date_dernier_paiement, quota_reset_at),
  cotisations(montant_paye, date_paiement, periode_couverte_fin),
  presences(date_scan),
  groupes(id, nom, horaires)
`;

const DASHBOARD_ATHLETE_SELECT_LEGACY = `
  id, nom, prenom, sexe, date_naissance, telephone, contact_urgence, groupe, groupe_id,
  est_actif, date_inscription, certificat_medical_valide,
  cartes_acces(statut, date_dernier_paiement),
  cotisations(montant_paye, date_paiement, periode_couverte_fin),
  presences(date_scan),
  groupes(id, nom, horaires)
`;

// Cache mémoire SWR
const DASHBOARD_CACHE_TTL_MS = 30_000;
let cachedRawDashboard = null;
let cachedDashboardTs = 0;

export function getCachedDashboardOverview() {
  return cachedRawDashboard ? computeDashboardView(cachedRawDashboard, 'ALL') : null;
}

export function invalidateDashboardCache() {
  cachedDashboardTs = 0;
}

/**
 * Calcule dynamiquement tous les widgets & KPIs pour le bassin sélectionné (`ALL` ou nom de bassin).
 * Exécuté en < 2 ms en mémoire lors d'un changement de filtre bassin.
 */
export function computeDashboardView(rawData, selectedPool = 'ALL') {
  if (!rawData) return null;

  const {
    athletesData = [],
    todayScans = [],
    seasonScans = [],
    groupesData = [],
    seasonCotis = [],
    assurancesList = [],
    weeklySchedule = [],
    pendingInscriptionsCount = 0,
    pendingInscriptionsList = [],
    photoSet = new Set(),
    certDocSet = new Set(),
    tarifToUse = 3000,
    availablePools = [],
    groupToPoolMap = new Map(),
  } = rawData;

  const now = new Date();
  const seasonStart = getSeasonStartDate();
  const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const todayDayIdx = now.getDay();
  const todayDayName = JOURS_FR[todayDayIdx];
  const tomorrowIndex = (todayDayIdx + 1) % 7;
  const tomorrowDayName = JOURS_FR[tomorrowIndex];

  // Résoudre le nom de groupe normalisé & le bassin d'un athlète
  const resolveAthleteGroup = (athlete) => {
    const rawGroup = athlete.groupes;
    const grpObj = Array.isArray(rawGroup) ? rawGroup[0] : rawGroup;
    return String(grpObj?.nom || athlete.groupe || '').trim();
  };

  const resolveAthletePool = (athlete) => {
    const gId = athlete.groupe_id ? String(athlete.groupe_id) : null;
    const gNom = resolveAthleteGroup(athlete).toLowerCase();
    if (gId && groupToPoolMap.has(`id:${gId}`)) return groupToPoolMap.get(`id:${gId}`);
    if (gNom && groupToPoolMap.has(`name:${gNom}`)) return groupToPoolMap.get(`name:${gNom}`);
    return null;
  };

  // Filtrage par bassin / site
  const filteredAthletes = selectedPool === 'ALL'
    ? athletesData
    : athletesData.filter((a) => resolveAthletePool(a) === selectedPool);

  const filteredAthleteIdSet = new Set(filteredAthletes.map((a) => String(a.id)));

  // Assurances les plus récentes par athlète
  const latestAssuranceByAthlete = new Map();
  assurancesList.forEach((ass) => {
    if (!ass?.athlete_id) return;
    const prev = latestAssuranceByAthlete.get(String(ass.athlete_id));
    if (!prev || new Date(ass.date_fin || 0) > new Date(prev.date_fin || 0)) {
      latestAssuranceByAthlete.set(String(ass.athlete_id), ass);
    }
  });

  // Scans d'aujourd'hui
  const todayScansSet = new Set(
    (todayScans || [])
      .map((p) => String(p.athlete_id))
      .filter((id) => filteredAthleteIdSet.has(id))
  );

  let active = 0;
  let suspended = 0;
  let missingRevenue = 0;
  let uninsuredCount = 0;
  let missingMedicalCount = 0;
  let complianceIssuesCount = 0;

  const expiringSoon = [];
  const expiredList = [];
  const incompleteFiles = [];
  const dropoutList = [];
  const neverScannedList = [];
  const blockedUnifiedAlerts = [];
  const nonCompliantAthleteIds = new Set();

  filteredAthletes.forEach((athlete) => {
    const rawCards = athlete.cartes_acces;
    const cardObj = Array.isArray(rawCards) ? rawCards[0] : rawCards;
    const statut = cardObj?.statut || 'ACTIVE';
    const evalAccess = evaluateAthleteAccess(athlete);
    const isBlockedAccess = evalAccess.code === 'BLOQUE';

    if (!isBlockedAccess) {
      active++;
    } else {
      suspended++;
    }

    // Conformité légale (Certificat Médical + Assurance)
    const missingMed = !athlete.certificat_medical_valide;
    const athAssurance = latestAssuranceByAthlete.get(String(athlete.id));
    const insStatus = calculateInsuranceStatus(athAssurance);
    const missingIns = !insStatus.isCovered;

    if (missingMed) missingMedicalCount++;
    if (missingIns) uninsuredCount++;
    if (missingMed || missingIns) {
      complianceIssuesCount++;
      nonCompliantAthleteIds.add(String(athlete.id));
    }

    // Dossiers incomplets (photo ou certif)
    const missingCertifDoc = !athlete.certificat_medical_valide && !certDocSet.has(athlete.id);
    const missingPhoto = !photoSet.has(athlete.id);
    if (missingCertifDoc || missingPhoto) {
      incompleteFiles.push({
        ...athlete,
        missingCertif: missingCertifDoc,
        missingPhoto,
      });
    }

    // Décrochage (> 14j avec >= 1 scan historique) vs À activer (Jamais scanné)
    const presList = Array.isArray(athlete.presences) ? athlete.presences.filter((p) => p && p.date_scan) : [];
    if (presList.length > 0) {
      const sortedPres = [...presList].sort((a, b) => new Date(b.date_scan) - new Date(a.date_scan));
      const lastScanDate = new Date(sortedPres[0].date_scan);
      if (!isNaN(lastScanDate.getTime()) && lastScanDate < fourteenDaysAgo) {
        const daysAbsent = Math.floor((now - lastScanDate) / (1000 * 60 * 60 * 24));
        dropoutList.push({
          ...athlete,
          lastScanDateStr: lastScanDate.toLocaleDateString('fr-FR'),
          daysAbsent,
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
        daysAbsent: daysSinceInsc,
      });
    }

    // Analyse Cotisation (Expirées / Impayées vs À renouveler sous 15 jours)
    const validCotis = Array.isArray(athlete.cotisations)
      ? athlete.cotisations.filter((c) => c && c.periode_couverte_fin && !isNaN(new Date(c.periode_couverte_fin).getTime()))
      : [];

    let cotisMotif = null;
    let cotisSeverityRank = 0;

    if (validCotis.length > 0) {
      const sorted = [...validCotis].sort((a, b) => new Date(b.periode_couverte_fin) - new Date(a.periode_couverte_fin));
      const endDate = new Date(sorted[0].periode_couverte_fin);
      const endDateStr = isNaN(endDate.getTime()) ? '-' : endDate.toLocaleDateString('fr-FR');
      const endDay = new Date(endDate);
      endDay.setHours(23, 59, 59, 999);

      if (!isDateCoveredToday(endDate)) {
        const daysExpired = Math.max(1, Math.ceil((now - endDay) / (1000 * 60 * 60 * 24)));
        expiredList.push({ ...athlete, endDateStr, daysExpired });
        missingRevenue += tarifToUse;
        cotisMotif = `Cotis. expirée (${daysExpired}j)`;
        cotisSeverityRank = 2;
      } else if (endDay <= in15Days) {
        const daysLeft = Math.max(0, Math.floor((endDay - now) / (1000 * 60 * 60 * 24)));
        expiringSoon.push({
          ...athlete,
          endDateStr,
          daysLeft,
          motif: `Cotis. expire dans ${daysLeft}j`,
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
          expiredList.push({ ...athlete, endDateStr, daysExpired });
          missingRevenue += tarifToUse;
          cotisMotif = `Cotis. expirée (${daysExpired}j)`;
          cotisSeverityRank = 2;
        } else if (estEndDay <= in15Days) {
          const daysLeft = Math.max(0, Math.floor((estEndDay - now) / (1000 * 60 * 60 * 24)));
          expiringSoon.push({
            ...athlete,
            endDateStr,
            daysLeft,
            motif: `Cotis. expire dans ${daysLeft}j`,
          });
        }
      } else if (statut !== 'ACTIVE' || isBlockedAccess) {
        expiredList.push({ ...athlete, endDateStr: 'Non réglé', daysExpired: 99 });
        missingRevenue += tarifToUse;
        cotisMotif = statut === 'SUSPENDUE' ? 'Carte suspendue' : 'Cotis. impayée';
        cotisSeverityRank = 2;
      }
    }

    // Assurance à renouveler bientôt (0-15j) si pas déjà expirée
    if (insStatus.isCovered && insStatus.daysLeft !== null && insStatus.daysLeft <= 15) {
      const alreadyInExp = expiringSoon.some((x) => x.id === athlete.id);
      if (!alreadyInExp) {
        expiringSoon.push({
          ...athlete,
          endDateStr: athAssurance?.date_fin ? new Date(athAssurance.date_fin).toLocaleDateString('fr-FR') : '-',
          daysLeft: insStatus.daysLeft,
          motif: `Assur. expire dans ${insStatus.daysLeft}j`,
        });
      }
    }

    // Alerte consolidée « Bloqués / Non conformes » (priorité légale : Certificat / Assurance en tête + Cotisation)
    if (missingMed || missingIns || cotisMotif) {
      const reasons = [];
      if (missingMed) reasons.push('Certif. manquant');
      if (missingIns) reasons.push(insStatus.code === 'EXPIREE' ? `Assur. expirée (${Math.abs(insStatus.daysLeft || 0)}j)` : 'Non assuré');
      if (cotisMotif) reasons.push(cotisMotif);

      blockedUnifiedAlerts.push({
        id: athlete.id,
        athlete,
        motif: reasons.slice(0, 2).join(' · '),
        priorityWeight: (missingMed ? 3 : 0) + (missingIns ? 3 : 0) + cotisSeverityRank,
      });
    }
  });

  blockedUnifiedAlerts.sort((a, b) => b.priorityWeight - a.priorityWeight);

  // Effectifs & Remplissage Groupes
  const activeAthleteGroupMap = new Map();
  const groupBucketMap = new Map();

  (groupesData || []).forEach((g) => {
    const cleanNom = String(g.nom || 'Groupe').trim();
    const norm = cleanNom.toLowerCase();
    const gPool = groupToPoolMap.get(`id:${g.id}`) || groupToPoolMap.get(`name:${norm}`) || null;
    if (selectedPool !== 'ALL' && gPool !== selectedPool) return;
    if (!groupBucketMap.has(norm)) {
      groupBucketMap.set(norm, {
        id: g.id,
        nom: cleanNom,
        max: Number(g.capacite_max) > 0 ? Number(g.capacite_max) : 20,
        count: 0,
      });
    }
  });

  filteredAthletes.forEach((athlete) => {
    const label = resolveAthleteGroup(athlete);
    let matchedBucket = null;
    if (athlete.groupe_id) {
      for (const bucket of groupBucketMap.values()) {
        if (String(bucket.id) === String(athlete.groupe_id)) {
          matchedBucket = bucket;
          break;
        }
      }
    }
    if (!matchedBucket && label) {
      matchedBucket = groupBucketMap.get(label.toLowerCase()) || null;
    }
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

  // Planning du jour, du lendemain & détection « Séance en cours »
  const expectedTodayList = [];
  const absentTodayList = [];
  const planningTodayMap = new Map();
  const planningTomorrowMap = new Map();

  // D'abord à partir du Planning hebdomadaire (`weekly_schedule`) s'il existe
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let currentSession = null;
  let nextSessionToday = null;

  const scheduleToday = (weeklySchedule || []).filter((s) => {
    if (s.dayOfWeek !== todayDayIdx) return false;
    if (selectedPool !== 'ALL') {
      const sPool = extractPoolSiteName(s.poolLanes);
      const grpPool = s.groupName ? groupToPoolMap.get(`name:${s.groupName.toLowerCase()}`) : null;
      return sPool === selectedPool || grpPool === selectedPool;
    }
    return true;
  });

  scheduleToday.forEach((sess) => {
    const startMin = timeToMinutes(sess.startTime);
    const endMin = timeToMinutes(sess.endTime) ?? (startMin !== null ? startMin + 90 : null);
    const gNom = sess.groupName || 'Séance Club';
    const enrolledInGroup = filteredAthletes.filter(
      (a) =>
        (sess.groupId && String(a.groupe_id) === String(sess.groupId)) ||
        resolveAthleteGroup(a).toLowerCase() === gNom.toLowerCase()
    );
    const presentInGroup = enrolledInGroup.filter((a) => todayScansSet.has(String(a.id))).length;

    const candidate = {
      id: sess.id,
      groupName: gNom,
      heure: `${sess.startTime}${sess.endTime ? ` - ${sess.endTime}` : ''}`,
      coachName: sess.coachName || 'Coach assigné',
      poolLanes: sess.poolLanes || 'Bassin Principal',
      enrolledCount: enrolledInGroup.length,
      presentCount: presentInGroup,
      startMin: startMin ?? 0,
      endMin: endMin ?? 1440,
    };

    if (startMin !== null && nowMinutes >= startMin - 15 && nowMinutes <= (endMin ?? startMin + 90)) {
      currentSession = {
        ...candidate,
        isStartingSoon: nowMinutes < startMin,
      };
    } else if (startMin !== null && startMin > nowMinutes) {
      if (!nextSessionToday || startMin < nextSessionToday.startMin) {
        nextSessionToday = candidate;
      }
    }
  });

  // Compléter planningToday/Tomorrow & attendus depuis groupes.horaires
  filteredAthletes.forEach((athlete) => {
    const rawGroup = athlete.groupes;
    const grpObj = Array.isArray(rawGroup) ? rawGroup[0] : rawGroup;
    if (!grpObj) return;
    const groupName = grpObj.nom || athlete.groupe;
    if (!groupName) return;
    const groupHoraires = parseHoraires(grpObj.horaires);

    const sessionToday = groupHoraires.find((h) => h && h.jour === todayDayName);
    const sessionTomorrow = groupHoraires.find((h) => h && h.jour === tomorrowDayName);

    if (sessionToday && sessionToday.heure) {
      expectedTodayList.push(athlete);
      if (!planningTodayMap.has(groupName)) {
        planningTodayMap.set(groupName, { nom: groupName, heure: sessionToday.heure, inscrits: 0 });
      }
      planningTodayMap.get(groupName).inscrits += 1;

      if (!todayScansSet.has(String(athlete.id))) {
        absentTodayList.push({
          ...athlete,
          heureSeance: sessionToday.heure,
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

  // Fallback pour « Séance en cours » depuis `groupes.horaires` si `weekly_schedule` vide
  if (!currentSession && !nextSessionToday && planningTodayMap.size > 0) {
    planningTodayMap.forEach((item) => {
      const startMin = timeToMinutes(item.heure);
      if (startMin === null) return;
      const endMin = startMin + 90;
      const enrolledInGroup = filteredAthletes.filter(
        (a) => resolveAthleteGroup(a).toLowerCase() === item.nom.toLowerCase()
      );
      const presentInGroup = enrolledInGroup.filter((a) => todayScansSet.has(String(a.id))).length;
      const cand = {
        id: `grp-${item.nom}`,
        groupName: item.nom,
        heure: item.heure,
        coachName: 'Staff Technique',
        poolLanes: resolveAthletePool(enrolledInGroup[0] || {}) || 'Bassin Principal',
        enrolledCount: enrolledInGroup.length,
        presentCount: presentInGroup,
        startMin,
        endMin,
      };
      if (nowMinutes >= startMin - 15 && nowMinutes <= endMin) {
        currentSession = { ...cand, isStartingSoon: nowMinutes < startMin };
      } else if (startMin > nowMinutes && (!nextSessionToday || startMin < nextSessionToday.startMin)) {
        nextSessionToday = cand;
      }
    });
  }

  // Courbes d'assiduité continues (7j / 30j / Saison) + Taux d'assiduité 7j & flèche de tendance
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

  const filteredScans = seasonScans.filter((scan) =>
    selectedPool === 'ALL' ? true : filteredAthleteIdSet.has(String(scan.athlete_id))
  );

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

    filteredScans.forEach((scan) => {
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

    filteredScans.forEach((scan) => {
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

  const trend7d = buildDailyTrend(7);
  const presenceTrends = {
    '7d': trend7d,
    '30d': buildDailyTrend(30),
    'season': buildSeasonMonthlyTrend(),
  };

  // Calcul du taux d'assiduité 7j + delta vs les 7 jours précédents (J-14..J-8)
  const sevenDaysStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  const prevSevenDaysStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13).getTime();
  const thisWeekAthletes = new Set();
  const prevWeekAthletes = new Set();
  let thisWeekTotalScans = 0;
  let prevWeekTotalScans = 0;

  filteredScans.forEach((scan) => {
    if (!scan?.date_scan) return;
    const ts = new Date(scan.date_scan).getTime();
    if (isNaN(ts)) return;
    if (ts >= sevenDaysStart) {
      thisWeekTotalScans++;
      thisWeekAthletes.add(String(scan.athlete_id));
    } else if (ts >= prevSevenDaysStart && ts < sevenDaysStart) {
      prevWeekTotalScans++;
      prevWeekAthletes.add(String(scan.athlete_id));
    }
  });

  const baseActiveCount = Math.max(1, active || filteredAthletes.length);
  const weeklyAttendanceRate = filteredAthletes.length > 0
    ? Math.min(100, Math.round((thisWeekAthletes.size / baseActiveCount) * 100))
    : 0;
  const prevWeeklyAttendanceRate = filteredAthletes.length > 0
    ? Math.min(100, Math.round((prevWeekAthletes.size / baseActiveCount) * 100))
    : 0;
  const weeklyTrendDelta = prevWeekTotalScans > 0
    ? weeklyAttendanceRate - prevWeeklyAttendanceRate
    : (thisWeekTotalScans > 0 ? weeklyAttendanceRate : 0);

  // CA Encaissé & Recouvrement (filtré par bassin si sélectionné)
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let collectedRevenueMonth = 0;
  let collectedRevenueSeason = 0;

  seasonCotis.forEach((c) => {
    if (selectedPool !== 'ALL' && c.athlete_id && !filteredAthleteIdSet.has(String(c.athlete_id))) {
      return;
    }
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
    : (filteredAthletes.length > 0 ? Math.round((active / filteredAthletes.length) * 100) : 100);

  return {
    total: filteredAthletes.length,
    active,
    suspended,
    todayPresences: todayScansSet.size,
    expectedToday: expectedTodayList.length > 0 ? expectedTodayList.length : active,
    scheduledExpectedToday: expectedTodayList.length,
    weeklyAttendanceRate,
    weeklyTrendDelta,
    missingRevenue,
    collectedRevenueMonth,
    collectedRevenueSeason,
    recoveryRate,
    uninsuredCount,
    missingMedicalCount,
    complianceIssuesCount,
    pendingInscriptionsCount,
    pendingInscriptionsList,
    nonCompliantAthleteIds: Array.from(nonCompliantAthleteIds),
    todayScannedIds: Array.from(todayScansSet),
    absentTodayList,
    expiringSoon: expiringSoon.sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99)),
    expiredList,
    blockedUnifiedAlerts,
    incompleteFiles,
    dropoutList: dropoutList.sort((a, b) => b.daysAbsent - a.daysAbsent),
    neverScannedList: neverScannedList.sort((a, b) => b.daysAbsent - a.daysAbsent),
    groupCapacityStats,
    groupSeries,
    totalCapacity,
    totalEnrolled,
    globalFillRate,
    recent: filteredAthletes.slice(0, 8),
    allAthletes: filteredAthletes,
    dailyPresenceTrend: trend7d,
    presenceTrends,
    planningToday: Array.from(planningTodayMap.values()).sort((a, b) => a.heure.localeCompare(b.heure)),
    planningTomorrow: Array.from(planningTomorrowMap.values()).sort((a, b) => a.heure.localeCompare(b.heure)),
    currentSession,
    nextSessionToday,
    availablePools,
    rawData,
  };
}

/**
 * Récupère toutes les données du Dashboard en parallèle puis calcule la vue globale.
 */
export async function getDashboardOverview({ forceRefresh = false } = {}) {
  if (
    !forceRefresh &&
    cachedRawDashboard &&
    Date.now() - cachedDashboardTs < DASHBOARD_CACHE_TTL_MS
  ) {
    return computeDashboardView(cachedRawDashboard, 'ALL');
  }

  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const seasonStart = getSeasonStartDate();
    const seasonStartIso = seasonStart.toISOString();
    const seasonStartDateStr = toLocalDateKey(seasonStart);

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
      scheduleSettingRes,
      inscriptionsRes,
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
        .select('id, nom, capacite_max, horaires'),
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
        .eq('key', 'tarification_club')
        .maybeSingle(),
      supabase
        .from('cotisations')
        .select('montant_paye, date_paiement, athlete_id')
        .gte('date_paiement', seasonStartDateStr),
      supabase
        .from('assurances')
        .select('athlete_id, date_fin')
        .order('date_fin', { ascending: false }),
      supabase
        .from('club_settings')
        .select('value')
        .eq('key', 'weekly_schedule')
        .maybeSingle(),
      supabase
        .from('inscriptions')
        .select('id, nom, prenom, telephone, groupe_nom, date_demande, statut')
        .eq('statut', 'EN_ATTENTE')
        .order('date_demande', { ascending: false }),
    ]);

    const { data: athletesData, error: athletesError } = athletesRes;
    if (athletesError) {
      console.warn('Erreur chargement athlètes dashboard:', athletesError);
      throw athletesError;
    }

    // Journalisation explicite des erreurs des requêtes parallèles (sans bloquer l'écran)
    const subQueryChecks = [
      ['presences (jour)', todayScansRes.error],
      ['presences (saison)', seasonScansRes.error],
      ['groupes', groupesRes.error],
      ['athletes (photos)', photoIdsRes.error],
      ['athletes (certificats)', certIdsRes.error],
      ['club_settings (tarification)', pricingRes.error],
      ['cotisations (saison)', seasonCotisRes.error],
      ['assurances', assurancesRes.error],
      ['club_settings (planning)', scheduleSettingRes.error],
      ['inscriptions', inscriptionsRes.error],
    ];
    subQueryChecks.forEach(([label, err]) => {
      if (err) console.warn(`[dashboard.service] Erreur requête ${label}:`, err.message || err);
    });

    // Fallback local pour le planning hebdomadaire si `club_settings` ne le retourne pas
    let weeklySchedule = [];
    if (Array.isArray(scheduleSettingRes?.data?.value)) {
      weeklySchedule = scheduleSettingRes.data.value;
    } else {
      try {
        const localSched = localStorage.getItem('scb_weekly_schedule');
        if (localSched) weeklySchedule = JSON.parse(localSched);
      } catch {}
    }

    // Détection automatique des bassins / sites (weekly_schedule + groupes)
    const groupToPoolMap = new Map();
    const poolSet = new Set();

    (weeklySchedule || []).forEach((s) => {
      const site = extractPoolSiteName(s?.poolLanes);
      if (!site) return;
      poolSet.add(site);
      if (s.groupId) groupToPoolMap.set(`id:${s.groupId}`, site);
      if (s.groupName) groupToPoolMap.set(`name:${s.groupName.trim().toLowerCase()}`, site);
    });

    (groupesRes.data || []).forEach((g) => {
      const site = extractPoolSiteName(g?.bassin);
      if (site) {
        poolSet.add(site);
        groupToPoolMap.set(`id:${g.id}`, site);
        if (g.nom) groupToPoolMap.set(`name:${g.nom.trim().toLowerCase()}`, site);
      }
    });

    let parsedTarif = 0;
    const rawPricingVal = pricingRes?.data?.value;
    if (rawPricingVal && typeof rawPricingVal === 'object') {
      parsedTarif = Number(rawPricingVal.cotisation_adhesion);
    } else if (typeof rawPricingVal === 'string') {
      try {
        const parsedObj = JSON.parse(rawPricingVal);
        parsedTarif = Number(parsedObj?.cotisation_adhesion ?? rawPricingVal);
      } catch {
        parsedTarif = Number(rawPricingVal);
      }
    } else {
      parsedTarif = Number(rawPricingVal);
    }
    const tarifToUse = Number.isFinite(parsedTarif) && parsedTarif > 0 ? parsedTarif : 3000;

    const rawData = {
      athletesData: athletesData || [],
      todayScans: todayScansRes.data || [],
      seasonScans: seasonScansRes.data || [],
      groupesData: groupesRes.data || [],
      seasonCotis: seasonCotisRes.data || [],
      assurancesList: assurancesRes.data || [],
      weeklySchedule: Array.isArray(weeklySchedule) ? weeklySchedule : [],
      pendingInscriptionsCount: inscriptionsRes.data?.length || 0,
      pendingInscriptionsList: inscriptionsRes.data || [],
      photoSet: new Set((photoIdsRes.data || []).map((r) => r.id)),
      certDocSet: new Set((certIdsRes.data || []).map((r) => r.id)),
      tarifToUse,
      availablePools: Array.from(poolSet).sort(),
      groupToPoolMap,
    };

    cachedRawDashboard = rawData;
    cachedDashboardTs = Date.now();
    return computeDashboardView(rawData, 'ALL');
  } catch (error) {
    console.error('Erreur getDashboardOverview:', error);
    throw error;
  }
}
