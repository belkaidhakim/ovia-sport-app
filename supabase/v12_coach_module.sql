-- ==============================================================================
-- OVIA SPORT — Script SQL v12 : Module Entraîneur & Cahier de Séances
-- 100% idempotent — à exécuter dans Supabase SQL Editor après v11.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. CAHIER DE SÉANCES D'ENTRAÎNEMENT (public.seances_entrainement)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seances_entrainement (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  groupe_id UUID REFERENCES public.groupes(id) ON DELETE SET NULL,
  coach_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  coach_nom TEXT,
  date_seance DATE NOT NULL DEFAULT CURRENT_DATE,
  heure_debut TIME,
  heure_fin TIME,
  theme TEXT NOT NULL DEFAULT 'Technique'
    CHECK (theme IN ('Technique', 'Endurance', 'Vitesse', 'École de Natation', 'Récupération', 'Test')),
  distance_metres INT NOT NULL DEFAULT 0 CHECK (distance_metres >= 0),
  contenu TEXT,
  remarques TEXT,
  statut TEXT NOT NULL DEFAULT 'REALISEE'
    CHECK (statut IN ('PLANIFIEE', 'REALISEE', 'ANNULEE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seances_entrainement_date
  ON public.seances_entrainement (date_seance DESC);

CREATE INDEX IF NOT EXISTS idx_seances_entrainement_coach
  ON public.seances_entrainement (coach_id, date_seance DESC);

ALTER TABLE public.seances_entrainement ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin manages all seances_entrainement" ON public.seances_entrainement;
CREATE POLICY "Admin manages all seances_entrainement"
ON public.seances_entrainement FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Coach reads seances_entrainement" ON public.seances_entrainement;
CREATE POLICY "Coach reads seances_entrainement"
ON public.seances_entrainement FOR SELECT
USING (
  public.is_active_staff(ARRAY['entraineur'])
  AND (coach_id = auth.uid() OR public.is_group_coach(groupe_id) OR groupe_id IS NULL)
);

DROP POLICY IF EXISTS "Coach creates own seances_entrainement" ON public.seances_entrainement;
CREATE POLICY "Coach creates own seances_entrainement"
ON public.seances_entrainement FOR INSERT
WITH CHECK (
  public.is_active_staff(ARRAY['entraineur'])
  AND coach_id = auth.uid()
);

DROP POLICY IF EXISTS "Coach updates own seances_entrainement" ON public.seances_entrainement;
CREATE POLICY "Coach updates own seances_entrainement"
ON public.seances_entrainement FOR UPDATE
USING (public.is_active_staff(ARRAY['entraineur']) AND coach_id = auth.uid())
WITH CHECK (public.is_active_staff(ARRAY['entraineur']) AND coach_id = auth.uid());

-- ------------------------------------------------------------------------------
-- 2. INDEX & OPTION DE CLOISONNEMENT RLS STRICT (désactivé par défaut)
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_groupes_entraineur_id
  ON public.groupes (entraineur_id);

-- NOTE : Par défaut, le mode "Mes groupes + bascule Remplacement" est géré côté UI
-- pour permettre à un coach remplaçant de pointer un autre groupe au bord du bassin.
-- Si vous souhaitez un cloisonnement SQL strict des athlètes par entraîneur, décommentez :
--
-- DROP POLICY IF EXISTS "Strict coach sees only assigned athletes" ON public.athletes;
-- CREATE POLICY "Strict coach sees only assigned athletes"
-- ON public.athletes FOR SELECT
-- USING (
--   public.is_active_staff(ARRAY['admin', 'secretaire'])
--   OR (public.is_active_staff(ARRAY['entraineur']) AND public.is_group_coach(groupe_id))
-- );

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
