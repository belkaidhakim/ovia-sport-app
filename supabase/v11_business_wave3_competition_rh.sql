-- ==============================================================================
-- OVIA SPORT — Script SQL v11 : Pédagogie ENF, Compétitions & Vacations Coachs
-- Vague 3 issue de audit_metier_erp_natation.md (100% idempotent)
-- À exécuter dans Supabase SQL Editor après v10.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. RÉFÉRENTIEL PÉDAGOGIQUE ENF / ÉCOLE DE NATATION
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enf_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  palier TEXT NOT NULL DEFAULT 'ECOLE',
  ordre INT NOT NULL DEFAULT 0
);

INSERT INTO public.enf_skills (code, label, palier, ordre)
VALUES
  ('FLOTTAISON',  'Flottaison',     'ECOLE', 1),
  ('RESPIRATION', 'Respiration',    'ECOLE', 2),
  ('PROPULSION',  'Propulsion',     'ECOLE', 3),
  ('DEPART',      'Plongeon Départ','PERF',  4),
  ('VIRAGE',      'Virage Culbute', 'PERF',  5),
  ('QUATRE_NAGES','4 Nages',        'COMP',  6)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.athlete_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  skill_code TEXT NOT NULL,
  statut TEXT NOT NULL DEFAULT 'EN_COURS'
    CHECK (statut IN ('A_ACQUERIR', 'EN_COURS', 'VALIDE')),
  valide_par UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  valide_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (athlete_id, skill_code)
);

ALTER TABLE public.enf_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff reads enf_skills" ON public.enf_skills;
CREATE POLICY "Staff reads enf_skills"
ON public.enf_skills FOR SELECT
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff manages athlete_skills" ON public.athlete_skills;
CREATE POLICY "Staff manages athlete_skills"
ON public.athlete_skills FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

-- ------------------------------------------------------------------------------
-- 2. MODULE COMPÉTITIONS / MEETINGS FANA
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nom TEXT NOT NULL,
  date_debut DATE NOT NULL,
  date_fin DATE,
  lieu TEXT,
  bassin TEXT NOT NULL DEFAULT '25m' CHECK (bassin IN ('25m', '50m')),
  niveau TEXT DEFAULT 'Ligue / Régional',
  statut TEXT NOT NULL DEFAULT 'A_VENIR' CHECK (statut IN ('A_VENIR', 'EN_COURS', 'TERMINE', 'ANNULE')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.competition_engagements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  temps_engagement TEXT,
  temps_realise TEXT,
  classement INT,
  points_aqua INT,
  statut TEXT NOT NULL DEFAULT 'ENGAGE' CHECK (statut IN ('ENGAGE', 'CONFIRME', 'ABSENT', 'DSQ')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_engagements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manages competitions" ON public.competitions;
CREATE POLICY "Staff manages competitions"
ON public.competitions FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff manages competition_engagements" ON public.competition_engagements;
CREATE POLICY "Staff manages competition_engagements"
ON public.competition_engagements FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

-- ------------------------------------------------------------------------------
-- 3. RH / POINTAGE DES VACATIONS ENTRAÎNEURS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vacations_coachs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  coach_nom TEXT NOT NULL,
  groupe_id UUID REFERENCES public.groupes(id) ON DELETE SET NULL,
  date_seance DATE NOT NULL DEFAULT CURRENT_DATE,
  duree_heures NUMERIC(4, 2) NOT NULL DEFAULT 1.5 CHECK (duree_heures > 0),
  taux_horaire NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (taux_horaire >= 0),
  montant_total NUMERIC(10, 2) GENERATED ALWAYS AS (duree_heures * taux_horaire) STORED,
  statut TEXT NOT NULL DEFAULT 'A_PAYER' CHECK (statut IN ('A_PAYER', 'PAYE')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.vacations_coachs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin manages vacations_coachs" ON public.vacations_coachs;
CREATE POLICY "Admin manages vacations_coachs"
ON public.vacations_coachs FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Coach reads own vacations" ON public.vacations_coachs;
CREATE POLICY "Coach reads own vacations"
ON public.vacations_coachs FOR SELECT
USING (coach_id = auth.uid());

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
