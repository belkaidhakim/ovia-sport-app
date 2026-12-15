import { useState, useCallback, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';

const LOCAL_STORAGE_KEY = 'ovia_assurances_data';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUUID(val) {
  return typeof val === 'string' && UUID_REGEX.test(val);
}

function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const COMPAGNIES_ASSURANCE = [
  'SAA (Société Nationale d\'Assurance)',
  'CAAT (Compagnie Algérienne des Assurances)',
  'CIAR (Compagnie Internationale d\'Assurance et de Réassurance)',
  'CASH Assurances',
  'Alliance Assurances',
  'Macir Vie',
  'AXA Assurances Algérie',
  'Trust Assurances',
  'GAM Assurances',
  'Assurance Fédérale (FAN)',
  'Autre'
];

export const TYPES_COUVERTURE = [
  'Responsabilité Civile (RC) + Individuelle Accident (IA)',
  'Compétition Nationale & Déplacements',
  'Loisir & Entraînement Standard',
  'Assurance Spécifique Encadrement / Entraîneur'
];

export const SQL_SETUP_SCRIPT = `-- Script SQL pour créer la table des assurances dans Supabase
CREATE TABLE IF NOT EXISTS public.assurances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  athlete_id UUID REFERENCES public.athletes(id) ON DELETE CASCADE,
  compagnie TEXT NOT NULL,
  numero_police TEXT NOT NULL,
  date_debut DATE NOT NULL,
  date_fin DATE NOT NULL,
  type_couverture TEXT DEFAULT 'Responsabilité Civile (RC) + Individuelle Accident (IA)',
  montant NUMERIC(10, 2) DEFAULT 0,
  statut TEXT DEFAULT 'ACTIVE',
  document_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index pour accélérer les recherches par athlète
CREATE INDEX IF NOT EXISTS idx_assurances_athlete_id ON public.assurances(athlete_id);

-- Activer la sécurité RLS
ALTER TABLE public.assurances ENABLE ROW LEVEL SECURITY;

-- Politiques d'accès
DROP POLICY IF EXISTS "Lecture accessible aux utilisateurs authentifiés" ON public.assurances;
CREATE POLICY "Lecture accessible aux utilisateurs authentifiés" ON public.assurances 
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Modification par le staff et admin" ON public.assurances;
CREATE POLICY "Modification par le staff et admin" ON public.assurances 
FOR ALL TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire'))
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire'));

-- Colonnes lieu_naissance pour le bordereau officiel
ALTER TABLE public.athletes ADD COLUMN IF NOT EXISTS lieu_naissance TEXT;
ALTER TABLE public.inscriptions ADD COLUMN IF NOT EXISTS lieu_naissance TEXT;

-- Synchroniser les lieux de naissance déjà saisis dans les inscriptions vers les athlètes
UPDATE public.athletes a
SET lieu_naissance = i.lieu_naissance
FROM public.inscriptions i
WHERE (a.nom = i.nom AND a.prenom = i.prenom)
  AND (a.lieu_naissance IS NULL OR a.lieu_naissance = '')
  AND (i.lieu_naissance IS NOT NULL AND i.lieu_naissance <> '');
`;

export function calculateInsuranceStatus(assurance) {
  if (!assurance || !assurance.date_fin) {
    return {
      code: 'NON_ASSURE',
      label: 'Non Assuré',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      daysLeft: null,
      isCovered: false
    };
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const end = new Date(assurance.date_fin);
  end.setHours(0, 0, 0, 0);

  const diffTime = end.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return {
      code: 'EXPIREE',
      label: `Expirée (${Math.abs(daysLeft)}j)`,
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      daysLeft,
      isCovered: false
    };
  } else if (daysLeft <= 30) {
    return {
      code: 'EXPIRE_BIENTOT',
      label: `Expire dans ${daysLeft}j`,
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.12)',
      borderColor: 'rgba(245, 158, 11, 0.35)',
      daysLeft,
      isCovered: true
    };
  } else {
    return {
      code: 'A_JOUR',
      label: `À jour (${daysLeft}j)`,
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.12)',
      borderColor: 'rgba(16, 185, 129, 0.35)',
      daysLeft,
      isCovered: true
    };
  }
}

function persistLocal(list) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function useAssurances() {
  const [assurances, setAssurances] = useState(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const [isTableMissing, setIsTableMissing] = useState(false);

  // Charger les assurances
  const fetchAssurances = useCallback(async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('assurances')
        .select('*')
        .order('date_fin', { ascending: false });

      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
          setIsTableMissing(true);
        }
        const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (stored) {
          setAssurances(JSON.parse(stored));
        }
      } else if (data) {
        setIsTableMissing(false);
        setAssurances(data);
        persistLocal(data);
      }
    } catch (err) {
      console.warn('Fallback local assurances:', err);
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) setAssurances(JSON.parse(stored));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssurances();
  }, [fetchAssurances]);

  // Sauvegarder ou mettre à jour une police (avec UUID PostgreSQL valide + remplacement propre)
  const saveAssurance = async (payload, { silent = false } = {}) => {
    const existingValidId = isValidUUID(payload.id) ? payload.id : null;
    const isNew = !existingValidId;
    const recordId = existingValidId || generateUUID();
    const nowIso = new Date().toISOString();

    const dbPayload = {
      id: recordId,
      athlete_id: payload.athlete_id,
      compagnie: payload.compagnie || "SAA (Société Nationale d'Assurance)",
      numero_police: String(payload.numero_police || `POL-${Date.now().toString().slice(-6)}`).trim(),
      date_debut: payload.date_debut,
      date_fin: payload.date_fin,
      type_couverture: payload.type_couverture || TYPES_COUVERTURE[0],
      montant: Number(payload.montant) || 0,
      statut: payload.statut || 'ACTIVE',
      notes: payload.notes || '',
      updated_at: nowIso,
      ...(payload.document_url ? { document_url: payload.document_url } : {}),
    };

    let savedRecord = { ...dbPayload, created_at: payload.created_at || nowIso };

    // 1. Synchronisation Supabase prioritaire
    try {
      if (isNew && dbPayload.athlete_id) {
        // Nettoyer d'éventuelles anciennes polices expirées pour éviter les doublons
        await supabase
          .from('assurances')
          .delete()
          .eq('athlete_id', dbPayload.athlete_id);
      }

      const { data, error } = await supabase
        .from('assurances')
        .upsert(dbPayload, { onConflict: 'id' })
        .select()
        .maybeSingle();

      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
          setIsTableMissing(true);
        } else {
          console.error('[useAssurances] Erreur Supabase saveAssurance:', error);
          if (!silent) {
            toast.error(`Erreur sauvegarde assurance : ${error.message}`);
          }
          return null;
        }
      } else if (data) {
        setIsTableMissing(false);
        savedRecord = data;
      }
    } catch (err) {
      console.error('[useAssurances] Exception saveAssurance:', err);
      if (!silent) {
        toast.error('Impossible de joindre Supabase pour enregistrer cette assurance.');
      }
      return null;
    }

    // 2. Mise à jour immédiate de l'état local (fonctionnelle pour éviter tout conflit)
    setAssurances((prev) => {
      const filtered = prev.filter(
        (a) => a.id !== savedRecord.id && a.athlete_id !== savedRecord.athlete_id
      );
      const next = [savedRecord, ...filtered];
      persistLocal(next);
      return next;
    });

    if (!silent) {
      toast.success(
        isNew
          ? "Police d'assurance enregistrée avec succès !"
          : "Police d'assurance mise à jour !"
      );
    }
    return savedRecord;
  };

  // Souscription Groupée (plusieurs athlètes)
  const batchSouscrire = async (athleteIds = [], commonData) => {
    if (!athleteIds.length) {
      toast.error('Aucun athlète sélectionné pour la souscription groupée.');
      return false;
    }

    const toastId = toast.loading(`Souscription groupée pour ${athleteIds.length} athlète(s)...`);
    const nowIso = new Date().toISOString();

    const newRecords = athleteIds.map((athId) => ({
      id: generateUUID(),
      athlete_id: athId,
      compagnie: commonData.compagnie || COMPAGNIES_ASSURANCE[0],
      numero_police: String(commonData.numero_police || `POL-COLL-${Date.now().toString().slice(-4)}`).trim(),
      date_debut: commonData.date_debut,
      date_fin: commonData.date_fin,
      type_couverture: commonData.type_couverture || TYPES_COUVERTURE[0],
      montant: Number(commonData.montant) || 0,
      statut: 'ACTIVE',
      notes: commonData.notes || 'Souscription groupée de club',
      updated_at: nowIso,
    }));

    let finalRecords = newRecords.map((r) => ({ ...r, created_at: nowIso }));

    try {
      // Supprimer les anciennes polices de ces athlètes avant d'insérer les nouvelles
      await supabase
        .from('assurances')
        .delete()
        .in('athlete_id', athleteIds);

      const { data, error } = await supabase
        .from('assurances')
        .insert(newRecords)
        .select();

      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
          setIsTableMissing(true);
        } else {
          console.error('[useAssurances] Erreur Supabase batchSouscrire:', error);
          toast.error(`Erreur souscription groupée : ${error.message}`, { id: toastId });
          return false;
        }
      } else if (Array.isArray(data) && data.length > 0) {
        setIsTableMissing(false);
        finalRecords = data;
      }
    } catch (err) {
      console.error('[useAssurances] Exception batchSouscrire:', err);
      toast.error('Erreur réseau lors de la souscription groupée.', { id: toastId });
      return false;
    }

    const athIdSet = new Set(athleteIds);
    setAssurances((prev) => {
      const next = [...finalRecords, ...prev.filter((a) => !athIdSet.has(a.athlete_id))];
      persistLocal(next);
      return next;
    });

    toast.success(`Assurance enregistrée pour ${athleteIds.length} athlète(s) !`, { id: toastId });
    return true;
  };

  // Supprimer une police (par id ou athlete_id pour gérer les anciens IDs locaux)
  const deleteAssurance = async (id, athleteId = null) => {
    try {
      let delQuery = null;
      if (isValidUUID(id)) {
        delQuery = supabase.from('assurances').delete().eq('id', id);
      } else if (athleteId) {
        delQuery = supabase.from('assurances').delete().eq('athlete_id', athleteId);
      }

      if (delQuery) {
        const { error } = await delQuery;
        if (error && error.code !== 'PGRST205' && error.code !== '42P01') {
          console.error('[useAssurances] Erreur deleteAssurance:', error);
          toast.error(`Erreur suppression : ${error.message}`);
          return false;
        }
      }
    } catch (err) {
      console.error('[useAssurances] Exception deleteAssurance:', err);
    }

    setAssurances((prev) => {
      const next = prev.filter((a) => a.id !== id && (!athleteId || a.athlete_id !== athleteId));
      persistLocal(next);
      return next;
    });

    toast.success('Assurance supprimée (statut passé à Non Assuré)');
    return true;
  };

  // Supprimer plusieurs polices (par ID d'athlète ou ID d'assurance)
  const batchDeleteAssurances = async (athleteOrAssuranceIds = []) => {
    if (!athleteOrAssuranceIds.length) {
      toast.error("Aucun athlète sélectionné pour le retrait de l'assurance.");
      return false;
    }

    const toastId = toast.loading(`Retrait de l'assurance pour ${athleteOrAssuranceIds.length} athlète(s)...`);
    const idSet = new Set(athleteOrAssuranceIds);

    const toDelete = assurances.filter((a) => idSet.has(a.athlete_id) || idSet.has(a.id));
    if (!toDelete.length) {
      toast.error('Aucune assurance active trouvée pour les éléments sélectionnés.', { id: toastId });
      return false;
    }

    const validDeleteIds = toDelete.map((a) => a.id).filter(isValidUUID);
    const targetAthleteIds = [...new Set(toDelete.map((a) => a.athlete_id).filter(Boolean))];

    try {
      if (validDeleteIds.length > 0) {
        const { error } = await supabase
          .from('assurances')
          .delete()
          .in('id', validDeleteIds);
        if (error && error.code !== 'PGRST205' && error.code !== '42P01') {
          toast.error(`Erreur suppression : ${error.message}`, { id: toastId });
          return false;
        }
      } else if (targetAthleteIds.length > 0) {
        await supabase.from('assurances').delete().in('athlete_id', targetAthleteIds);
      }
    } catch (err) {
      console.warn('Sync note (batch delete):', err);
    }

    setAssurances((prev) => {
      const next = prev.filter((a) => !idSet.has(a.athlete_id) && !idSet.has(a.id));
      persistLocal(next);
      return next;
    });

    toast.success(`${toDelete.length} athlète(s) retiré(s) de la liste d'assurance !`, { id: toastId });
    return true;
  };

  // Retirer un athlète de la liste d'assurance
  const removeAthleteFromInsurance = async (athleteId) => {
    const existing = assurances.find((a) => a.athlete_id === athleteId);
    if (!existing) {
      toast.error("Cet athlète n'a pas d'assurance active.");
      return false;
    }
    return await deleteAssurance(existing.id, athleteId);
  };

  // Souscription express en 1 clic
  const quickInsureAthlete = async (athlete, defaults = {}) => {
    if (!athlete?.id) return null;
    const ref = `POL-${(athlete.nom || 'ATH').substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
    const record = {
      athlete_id: athlete.id,
      compagnie: defaults.compagnie || "SAA (Société Nationale d'Assurance)",
      numero_police: defaults.numero_police || ref,
      date_debut: defaults.date_debut || new Date().toISOString().split('T')[0],
      date_fin: defaults.date_fin || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      type_couverture: defaults.type_couverture || TYPES_COUVERTURE[0],
      montant: defaults.montant !== undefined ? defaults.montant : 1500,
      notes: defaults.notes || 'Souscription rapide individuelle'
    };
    return await saveAssurance(record, { silent: true });
  };

  // Trouver la police la plus récente d'un athlète (tri par date_fin DESC)
  const getAthleteAssurance = useCallback((athleteId) => {
    if (!athleteId) return null;
    const matches = assurances.filter((a) => String(a.athlete_id) === String(athleteId));
    if (matches.length === 0) return null;
    if (matches.length === 1) return matches[0];
    return [...matches].sort(
      (a, b) => new Date(b.date_fin || 0).getTime() - new Date(a.date_fin || 0).getTime()
    )[0];
  }, [assurances]);

  return {
    assurances,
    loading,
    isTableMissing,
    fetchAssurances,
    saveAssurance,
    batchSouscrire,
    deleteAssurance,
    batchDeleteAssurances,
    removeAthleteFromInsurance,
    quickInsureAthlete,
    getAthleteAssurance,
    calculateInsuranceStatus,
    sqlSetupScript: SQL_SETUP_SCRIPT
  };
}
