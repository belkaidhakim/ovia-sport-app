-- ==============================================================================
-- OVIA SPORT — Script SQL v13 : Répertoire & Fiche Complète des Entraîneurs
-- Diplômes FANA/DJS, sauvetage BNSSA, secourisme PSC1, médical, contrat, RIB/CCP
-- 100% idempotent — à exécuter dans Supabase SQL Editor après v12.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.entraineurs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Identité & Contact
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL,
  sexe TEXT CHECK (sexe IS NULL OR sexe IN ('Homme', 'Femme')),
  date_naissance DATE,
  photo TEXT,
  telephone TEXT,
  email TEXT,
  adresse TEXT,
  wilaya TEXT,
  contact_urgence_nom TEXT,
  contact_urgence_tel TEXT,

  -- Statut & Contrat
  statut TEXT NOT NULL DEFAULT 'ACTIF'
    CHECK (statut IN ('ACTIF', 'EN_CONGE', 'INACTIF')),
  type_contrat TEXT NOT NULL DEFAULT 'VACATAIRE'
    CHECK (type_contrat IN ('CDI', 'CDD', 'VACATAIRE', 'BENEVOLE', 'STAGIAIRE')),
  specialite TEXT DEFAULT 'École de Natation',
  date_embauche DATE,
  taux_horaire NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (taux_horaire >= 0),
  salaire_mensuel NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (salaire_mensuel >= 0),
  rib_ccp TEXT,

  -- Diplômes FANA / DJS & Sécurité Bassin
  diplome_principal TEXT,
  numero_licence_fana TEXT,
  numero_carte_pro TEXT,
  bnssa_valide BOOLEAN NOT NULL DEFAULT false,
  bnssa_expiration DATE,
  secourisme_valide BOOLEAN NOT NULL DEFAULT false,
  secourisme_expiration DATE,
  certificat_medical_expiration DATE,
  justificatif_diplome TEXT,
  justificatif_secourisme TEXT,

  -- Compétences & Notes
  competences TEXT,
  notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entraineurs_user_id ON public.entraineurs (user_id);
CREATE INDEX IF NOT EXISTS idx_entraineurs_statut ON public.entraineurs (statut);

-- Trigger updated_at
CREATE OR REPLACE FUNCTION public.trg_set_entraineurs_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_entraineurs_updated_at ON public.entraineurs;
CREATE TRIGGER trg_entraineurs_updated_at
BEFORE UPDATE ON public.entraineurs
FOR EACH ROW
EXECUTE FUNCTION public.trg_set_entraineurs_updated_at();

-- Sécurité RLS
ALTER TABLE public.entraineurs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin manages all entraineurs" ON public.entraineurs;
CREATE POLICY "Admin manages all entraineurs"
ON public.entraineurs FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Coach reads own fiche entraineur" ON public.entraineurs;
CREATE POLICY "Coach reads own fiche entraineur"
ON public.entraineurs FOR SELECT
USING (user_id = auth.uid());

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
