/**
 * =====================================================
 * OVIA SPORT — Hook : useAthletes (refactorisé)
 * =====================================================
 * Gère l'état local des athlètes et délègue toutes les
 * opérations Supabase au service layer (athletes.service.js).
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import toast from 'react-hot-toast';
import { STORAGE_KEYS, DEFAULT_COTISATION_MONTANT, COTISATION_VALIDITY_DAYS, APP_EVENTS } from '../config/constants';
import {
  fetchActiveAthletes,
  fetchArchivedAthletes as fetchArchivedService,
  fetchAllAthletes as fetchAllService,
  archiveAthlete as archiveService,
  restoreAthlete as restoreService,
  bulkRestoreAthletes as bulkRestoreService,
  deleteAthletePermanently as deleteService,
  bulkDeleteAthletes as bulkDeleteService,
  updateAccessStatus,
  bulkUpdateAccessStatus,
  grantAccess,
  bulkUpdateGroup as bulkUpdateGroupService,
} from '../services/athletes.service';
import { createCotisation, bulkCreateCotisations, resetPresences, bulkResetPresences } from '../services/finances.service';
import { invalidateDashboardCache } from '../services/dashboard.service';

// ── Cache mémoire SWR partagé entre tous les modules (Athlètes, Assurances, Chronos, Alertes) ──
const ATHLETES_CACHE_TTL_MS = 25_000;
let memoryAthletesCache = null;
let memoryAthletesTs = 0;
let inFlightActiveFetch = null;

export function clearAthletesMemoryCache() {
  memoryAthletesCache = null;
  memoryAthletesTs = 0;
  inFlightActiveFetch = null;
}

function readInitialAthletes() {
  if (Array.isArray(memoryAthletesCache)) return memoryAthletesCache;
  try {
    const cached = localStorage.getItem(STORAGE_KEYS.CACHED_ATHLETES);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        memoryAthletesCache = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function invalidateAthletesCache() {
  memoryAthletesTs = 0;
}

/**
 * Invalide les caches Athlètes & Dashboard et notifie les vues montées
 * (ex: après un pointage dans le Drawer, Scanner, Finances ou Appel Coach).
 */
export function emitAthletesUpdated() {
  memoryAthletesTs = 0;
  invalidateDashboardCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_EVENTS.ATHLETES_UPDATED));
  }
}

export function useAthletes() {
  const [athletes, setAthletes] = useState(readInitialAthletes);
  const athletesCountRef = useRef(athletes.length);
  athletesCountRef.current = athletes.length;
  const [archivedAthletes, setArchivedAthletes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadingArchived, setLoadingArchived] = useState(false);
  const [error, setError] = useState(null);

  // ── Helpers ─────────────────────────────────────────────────────────
  const cacheAthletes = (data) => {
    const list = Array.isArray(data) ? data : [];
    memoryAthletesCache = list;
    memoryAthletesTs = Date.now();
    try {
      // Alléger les données mises en cache dans localStorage (exclure les justificatifs Base64 lourds)
      const lightweight = list.map((a) => {
        if (!a || typeof a !== 'object') return a;
        const {
          certificat_medical: _cm,
          autorisation_parentale: _ap,
          extrait_naissance: _en,
          ...rest
        } = a;
        return rest;
      });
      localStorage.setItem(STORAGE_KEYS.CACHED_ATHLETES, JSON.stringify(lightweight));
    } catch {
      // Ignorer les erreurs de quota storage
    }
  };

  // ── Fetch athlètes actifs (SWR : zéro flash vide si déjà en cache) ──
  const fetchAthletes = useCallback(async (includeArchived = false, options = {}) => {
    const force = Boolean(options?.force);

    // Si cache mémoire encore frais (< 25s) et pas forcé : retour instantané (0 ms)
    if (
      !force &&
      !includeArchived &&
      Array.isArray(memoryAthletesCache) &&
      memoryAthletesCache.length > 0 &&
      Date.now() - memoryAthletesTs < ATHLETES_CACHE_TTL_MS
    ) {
      setAthletes(memoryAthletesCache);
      return;
    }

    const hasExistingData = athletesCountRef.current > 0;
    try {
      if (hasExistingData) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }

      let res;
      if (includeArchived) {
        res = await fetchAllService();
      } else {
        if (!inFlightActiveFetch || force) {
          const req = fetchActiveAthletes();
          inFlightActiveFetch = req;
          req.finally(() => {
            if (inFlightActiveFetch === req) {
              inFlightActiveFetch = null;
            }
          });
        }
        res = await inFlightActiveFetch;
      }

      const { data, error: err } = res;
      if (err) throw err;
      setAthletes(data || []);
      if (!includeArchived) {
        cacheAthletes(data);
      }
      setError(null);
    } catch (err) {
      console.error('[useAthletes] fetchAthletes:', err);
      setError(err.message);
      if (!hasExistingData) {
        toast.error('Erreur lors du chargement des athlètes');
      }
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Synchronisation réactive lorsqu'un autre module (Drawer, Finances, Appel Coach) modifie les présences/cotisations
  useEffect(() => {
    const onUpdated = () => {
      if (athletesCountRef.current > 0) {
        fetchAthletes(false, { force: true });
      }
    };
    window.addEventListener(APP_EVENTS.ATHLETES_UPDATED, onUpdated);
    return () => window.removeEventListener(APP_EVENTS.ATHLETES_UPDATED, onUpdated);
  }, [fetchAthletes]);

  const fetchAllAthletes = useCallback(() => fetchAthletes(true), [fetchAthletes]);

  // ── Fetch archives ────────────────────────────────────────────────
  const fetchArchivedAthletes = useCallback(async () => {
    try {
      setLoadingArchived(true);
      const { data, error: err } = await fetchArchivedService();
      if (err) throw err;
      setArchivedAthletes(data || []);
      return data || [];
    } catch (err) {
      console.error('[useAthletes] fetchArchivedAthletes:', err);
      toast.error('Erreur lors du chargement des archives');
      return [];
    } finally {
      setLoadingArchived(false);
    }
  }, []);

  // ── Archive / Restauration ────────────────────────────────────────
  const archiveAthlete = async (id) => {
    try {
      const { error: err } = await archiveService(id);
      if (err) throw err;
      setAthletes(prev => {
        const next = prev.filter(a => a.id !== id);
        cacheAthletes(next);
        return next;
      });
      invalidateDashboardCache();
      emitAthletesUpdated();
      toast.success('Membre archivé avec succès');
      return true;
    } catch (err) {
      console.error('[useAthletes] archiveAthlete:', err);
      toast.error("Erreur lors de l'archivage");
      return false;
    }
  };

  const restoreAthlete = async (id) => {
    try {
      const { error: err } = await restoreService(id);
      if (err) throw err;
      setArchivedAthletes(prev => prev.filter(a => a.id !== id));
      invalidateDashboardCache();
      emitAthletesUpdated();
      fetchAthletes(false, { force: true });
      toast.success('Membre réactivé avec succès');
      return true;
    } catch (err) {
      console.error('[useAthletes] restoreAthlete:', err);
      toast.error('Erreur lors de la réactivation');
      return false;
    }
  };

  const bulkRestoreAthletes = async (athleteIds) => {
    if (!athleteIds?.length) return false;
    try {
      const { error: err } = await bulkRestoreService(athleteIds);
      if (err) throw err;
      setArchivedAthletes(prev => prev.filter(a => !athleteIds.includes(a.id)));
      invalidateDashboardCache();
      emitAthletesUpdated();
      fetchAthletes(false, { force: true });
      toast.success(`${athleteIds.length} membre(s) réactivé(s) avec succès`);
      return true;
    } catch (err) {
      console.error('[useAthletes] bulkRestoreAthletes:', err);
      toast.error('Erreur lors de la réactivation en masse');
      return false;
    }
  };

  // ── Suppression permanente ─────────────────────────────────────────
  const deleteAthletePermanently = async (id) => {
    try {
      const { error: err } = await deleteService(id);
      if (err) throw err;
      setArchivedAthletes(prev => prev.filter(a => a.id !== id));
      setAthletes(prev => {
        const next = prev.filter(a => a.id !== id);
        cacheAthletes(next);
        return next;
      });
      toast.success('Membre supprimé définitivement');
      return true;
    } catch (err) {
      console.error('[useAthletes] deleteAthletePermanently:', err);
      toast.error('Erreur lors de la suppression définitive');
      return false;
    }
  };

  const bulkDeleteAthletesPermanently = async (athleteIds) => {
    if (!athleteIds?.length) return false;
    try {
      const { error: err } = await bulkDeleteService(athleteIds);
      if (err) throw err;
      setArchivedAthletes(prev => prev.filter(a => !athleteIds.includes(a.id)));
      setAthletes(prev => {
        const next = prev.filter(a => !athleteIds.includes(a.id));
        cacheAthletes(next);
        return next;
      });
      toast.success(`${athleteIds.length} membre(s) supprimé(s) définitivement`);
      return true;
    } catch (err) {
      console.error('[useAthletes] bulkDeleteAthletesPermanently:', err);
      toast.error('Erreur lors de la suppression définitive en masse');
      return false;
    }
  };

  // ── Statut d'accès ────────────────────────────────────────────────
  /** Met à jour le statut carte d'accès d'un athlète dans l'état local */
  const patchAthleteAccess = (athleteId, newStatus) => {
    setAthletes(prev => {
      const next = prev.map(a => {
        if (a.id !== athleteId) return a;
        return {
          ...a,
          cartes_acces: Array.isArray(a.cartes_acces)
            ? [{ ...a.cartes_acces[0], statut: newStatus }]
            : { ...a.cartes_acces, statut: newStatus },
        };
      });
      cacheAthletes(next);
      return next;
    });
  };

  const toggleAccessStatus = async (athleteId, currentStatusObj) => {
    const currentStatus = Array.isArray(currentStatusObj)
      ? currentStatusObj[0]?.statut
      : currentStatusObj?.statut;
    const newStatus = currentStatus === 'ACTIVE' ? 'SUSPENDUE' : 'ACTIVE';

    try {
      const { error: err } = await updateAccessStatus(athleteId, newStatus);
      if (err) throw err;
      patchAthleteAccess(athleteId, newStatus);
      toast.success(`Statut mis à jour : ${newStatus === 'ACTIVE' ? 'Activé ✓' : 'Suspendu ✗'}`);
      return true;
    } catch (err) {
      console.error('[useAthletes] toggleAccessStatus:', err);
      toast.error('Erreur lors de la mise à jour du statut');
      return false;
    }
  };

  const bulkUpdateGroup = async (athleteIds, newGroupId, newGroupName) => {
    if (!athleteIds?.length) return false;
    try {
      const { error: err } = await bulkUpdateGroupService(athleteIds, newGroupId, newGroupName);
      if (err) throw err;
      toast.success(`${athleteIds.length} membre(s) réaffecté(s) au groupe « ${newGroupName} »`);
      fetchAthletes(false, { force: true });
      return true;
    } catch (err) {
      console.error('[useAthletes] bulkUpdateGroup:', err);
      toast.error('Erreur lors de la réaffectation en masse');
      return false;
    }
  };

  const bulkToggleAccess = async (athleteIds, newStatus = 'SUSPENDUE') => {
    if (!athleteIds?.length) return false;
    try {
      const { error: err } = await bulkUpdateAccessStatus(athleteIds, newStatus);
      if (err) throw err;
      toast.success(`Accès ${newStatus === 'ACTIVE' ? 'activé' : 'suspendu'} pour ${athleteIds.length} membre(s)`);
      fetchAthletes(false, { force: true });
      return true;
    } catch (err) {
      console.error('[useAthletes] bulkToggleAccess:', err);
      toast.error("Erreur lors du changement d'accès en masse");
      return false;
    }
  };

  const bulkValidateCotisation = async (athleteIds, montant = DEFAULT_COTISATION_MONTANT, modePaiement = 'Espèces') => {
    if (!athleteIds?.length) return false;
    try {
      const { error: err } = await bulkCreateCotisations(athleteIds, montant, modePaiement);
      if (err) throw err;

      // Réactivation des cartes
      const { error: accessErr } = await bulkUpdateAccessStatus(athleteIds, 'ACTIVE');
      if (accessErr) throw accessErr;

      invalidateDashboardCache();
      emitAthletesUpdated();
      toast.success(`Cotisation validée pour ${athleteIds.length} membre(s) (valable ${COTISATION_VALIDITY_DAYS}j)`);
      fetchAthletes(false, { force: true });
      return true;
    } catch (err) {
      console.error('[useAthletes] bulkValidateCotisation:', err);
      toast.error('Erreur lors de la validation des cotisations en masse');
      return false;
    }
  };

  // ── Réinitialisation de l'assiduité (Présences & Quota) ───────────
  const resetAthletePresences = async (athleteId) => {
    const toastId = toast.loading("Réinitialisation de l'assiduité…");
    try {
      await resetPresences(athleteId);
      const { error: accessErr } = await updateAccessStatus(athleteId, 'ACTIVE');
      if (accessErr) throw accessErr;
      const nowIso = new Date().toISOString();

      setAthletes(prev => {
        const updated = prev.map(a => {
          if (a.id !== athleteId) return a;
          return {
            ...a,
            cartes_acces: Array.isArray(a.cartes_acces)
              ? [{ ...a.cartes_acces[0], statut: 'ACTIVE', quota_reset_at: nowIso }]
              : { ...a.cartes_acces, statut: 'ACTIVE', quota_reset_at: nowIso },
          };
        });
        cacheAthletes(updated);
        return updated;
      });

      toast.dismiss(toastId);
      toast.success("Assiduité remise à 0/8 séances avec succès ! 🔄");
      return true;
    } catch (err) {
      toast.dismiss(toastId);
      console.error('[useAthletes] resetAthletePresences:', err);
      toast.error("Erreur lors de la réinitialisation : " + err.message);
      return false;
    }
  };

  const bulkResetAthletesPresences = async (athleteIds) => {
    if (!athleteIds?.length) return false;
    const toastId = toast.loading(`Réinitialisation de ${athleteIds.length} membre(s)…`);
    try {
      await bulkResetPresences(athleteIds);
      const { error: accessErr } = await bulkUpdateAccessStatus(athleteIds, 'ACTIVE');
      if (accessErr) throw accessErr;
      const nowIso = new Date().toISOString();

      setAthletes(prev => {
        const updated = prev.map(a => {
          if (!athleteIds.includes(a.id)) return a;
          return {
            ...a,
            cartes_acces: Array.isArray(a.cartes_acces)
              ? [{ ...a.cartes_acces[0], statut: 'ACTIVE', quota_reset_at: nowIso }]
              : { ...a.cartes_acces, statut: 'ACTIVE', quota_reset_at: nowIso },
          };
        });
        cacheAthletes(updated);
        return updated;
      });

      toast.dismiss(toastId);
      toast.success(`Assiduité remise à 0/8 pour ${athleteIds.length} membres !`);
      return true;
    } catch (err) {
      toast.dismiss(toastId);
      console.error('[useAthletes] bulkResetAthletesPresences:', err);
      toast.error('Erreur réinitialisation en masse : ' + err.message);
      return false;
    }
  };

  // ── Smart Access (multi-actions) ──────────────────────────────────
  const updateSmartAccess = async (athleteId, action, options = {}) => {
    const toastId = toast.loading('Mise à jour du Smart Access…');
    try {
      if (action === 'BLOQUE') {
        const { error: accessErr } = await updateAccessStatus(athleteId, 'SUSPENDUE');
        if (accessErr) throw accessErr;
        patchAthleteAccess(athleteId, 'SUSPENDUE');
        toast.dismiss(toastId);
        invalidateDashboardCache();
        emitAthletesUpdated();
        toast.success('Smart Access : Accès bloqué');
        return true;
      }

      if (action === 'AUTORISE') {
        const { error: grantErr } = await grantAccess(athleteId);
        if (grantErr) throw grantErr;

        let newCotis = null;
        if (options.addCotisation) {
          const { data, error: cotisErr } = await createCotisation({
            athleteId,
            montant: options.montant,
            modePaiement: options.modePaiement || 'Espèces',
            periodeFin: options.periodeFin,
          });
          if (cotisErr) throw cotisErr;
          newCotis = data;
        }

        if (options.resetPresences) {
          await resetPresences(athleteId);
        }
        const nowIso = new Date().toISOString();

        setAthletes(prev => {
          const updated = prev.map(a => {
            if (a.id !== athleteId) return a;
            const prevCard = Array.isArray(a.cartes_acces) ? a.cartes_acces[0] : a.cartes_acces;
            const nextCard = {
              ...prevCard,
              statut: 'ACTIVE',
              ...(options.resetPresences ? { quota_reset_at: nowIso } : {}),
            };
            return {
              ...a,
              cartes_acces: Array.isArray(a.cartes_acces) ? [nextCard] : nextCard,
              cotisations: newCotis ? [newCotis, ...(a.cotisations || [])] : (a.cotisations || []),
            };
          });
          cacheAthletes(updated);
          return updated;
        });

        toast.dismiss(toastId);
        invalidateDashboardCache();
        toast.success('Smart Access : Accès autorisé ✓');
        return true;
      }

      if (action === 'RESET_QUOTA') {
        await resetPresences(athleteId);
        const { error: accessErr } = await updateAccessStatus(athleteId, 'ACTIVE');
        if (accessErr) throw accessErr;
        const nowIso = new Date().toISOString();

        setAthletes(prev => {
          const updated = prev.map(a => {
            if (a.id !== athleteId) return a;
            return {
              ...a,
              cartes_acces: Array.isArray(a.cartes_acces)
                ? [{ ...a.cartes_acces[0], statut: 'ACTIVE', quota_reset_at: nowIso }]
                : { ...a.cartes_acces, statut: 'ACTIVE', quota_reset_at: nowIso },
            };
          });
          cacheAthletes(updated);
          return updated;
        });

        toast.dismiss(toastId);
        invalidateDashboardCache();
        toast.success('Quota réinitialisé : 0/8 séances consommées (8/8 disponibles) !');
        return true;
      }

      if (action === 'TOLERANCE') {
        const { error: accessErr } = await updateAccessStatus(athleteId, 'ACTIVE');
        if (accessErr) throw accessErr;
        if (options.adjustPresences) {
          await resetPresences(athleteId);
        }

        invalidateDashboardCache();
        await fetchAthletes(false, { force: true });
        toast.dismiss(toastId);
        toast.success("Smart Access : Tolérance d'essai (2 séances) activée");
        return true;
      }

      toast.dismiss(toastId);
      return false;
    } catch (err) {
      toast.dismiss(toastId);
      console.error('[useAthletes] updateSmartAccess:', err);
      toast.error('Erreur Smart Access : ' + err.message);
      return false;
    }
  };

  return {
    athletes,
    archivedAthletes,
    loading,
    isRefreshing,
    loadingArchived,
    error,
    fetchAthletes,
    fetchAllAthletes,
    fetchArchivedAthletes,
    archiveAthlete,
    restoreAthlete,
    bulkRestoreAthletes,
    deleteAthletePermanently,
    bulkDeleteAthletesPermanently,
    toggleAccessStatus,
    updateSmartAccess,
    resetAthletePresences,
    bulkResetAthletesPresences,
    bulkUpdateGroup,
    bulkToggleAccess,
    bulkValidateCotisation,
  };
}
