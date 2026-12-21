-- ==============================================================================
-- OVIA SPORT — Migration v8 : Cohérence Schéma, Relations & RPCs (Audit SQL)
-- ==============================================================================
-- À exécuter dans Supabase : Dashboard -> SQL Editor -> New Query -> Run
-- Pré-requis : v5 -> v6 -> v7 (100% idempotent, ré-exécutable sans erreur)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. TABLE `public.assurances` (précédemment absente de supabase/*.sql)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assurances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  compagnie TEXT NOT NULL,
  numero_police TEXT NOT NULL,
  type_couverture TEXT DEFAULT 'RC + IA',
  date_debut DATE NOT NULL,
  date_fin DATE NOT NULL,
  montant NUMERIC(10, 2) DEFAULT 0,
  statut TEXT DEFAULT 'ACTIVE' CHECK (statut IN ('ACTIVE', 'EXPIREE', 'SUSPENDUE')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.assurances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read access for all users" ON public.assurances;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.assurances;
DROP POLICY IF EXISTS "Enable update for authenticated users" ON public.assurances;
DROP POLICY IF EXISTS "Enable delete for authenticated users" ON public.assurances;
DROP POLICY IF EXISTS "Staff actif lit assurances" ON public.assurances;
CREATE POLICY "Staff actif lit assurances"
ON public.assurances FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff gestion ecrit assurances" ON public.assurances;
CREATE POLICY "Staff gestion ecrit assurances"
ON public.assurances FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

CREATE INDEX IF NOT EXISTS idx_assurances_athlete_id ON public.assurances(athlete_id);
CREATE INDEX IF NOT EXISTS idx_assurances_date_fin ON public.assurances(date_fin DESC);

-- ------------------------------------------------------------------------------
-- 2. COLONNES MANQUANTES & CONTRAINTES DE RELATIONS
-- ------------------------------------------------------------------------------
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS groupe_sanguin TEXT,
  ADD COLUMN IF NOT EXISTS documents_updated_at TIMESTAMPTZ;

ALTER TABLE public.inscriptions
  ADD COLUMN IF NOT EXISTS filiere_souhaitee TEXT;

ALTER TABLE public.groupes
  ADD COLUMN IF NOT EXISTS bassin TEXT;

-- Permettre la suppression d'un utilisateur auth ayant traité une inscription
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT tc.constraint_name INTO v_conname
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'inscriptions'
    AND kcu.column_name = 'traite_par'
    AND tc.constraint_type = 'FOREIGN KEY'
  LIMIT 1;

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.inscriptions DROP CONSTRAINT %I', v_conname);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'inscriptions' AND column_name = 'traite_par'
  ) THEN
    ALTER TABLE public.inscriptions
      ADD CONSTRAINT inscriptions_traite_par_fkey
      FOREIGN KEY (traite_par) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Nettoyage des doublons journaliers existants (conserve le premier scan de la journée)
DELETE FROM public.presences p
USING (
  SELECT id
  FROM (
    SELECT
      id,
      ROW_NUMBER() OVER (
        PARTITION BY athlete_id, ((date_scan AT TIME ZONE 'UTC')::DATE)
        ORDER BY date_scan ASC, id ASC
      ) AS rn
    FROM public.presences
  ) ranked
  WHERE ranked.rn > 1
) dupes
WHERE p.id = dupes.id;

-- Contrainte anti-doublon journalier IMMUTABLE sur presences (remplace date_scan::DATE invalide)
DROP INDEX IF EXISTS public.unique_presence_per_day;
CREATE UNIQUE INDEX IF NOT EXISTS unique_presence_per_day
  ON public.presences (athlete_id, ((date_scan AT TIME ZONE 'UTC')::DATE));

-- ------------------------------------------------------------------------------
-- 3. NETTOYAGE DES 4 POLICIES RÉSIDUELLES AUX NOMS ERRONÉS DANS v7
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Lecture publique performances pour portail" ON public.performances;
DROP POLICY IF EXISTS "Lecture familles staff" ON public.familles;
DROP POLICY IF EXISTS "Only authorized staff can view inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Only authorized staff can update inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Only admins can delete inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Admins can update club_settings" ON public.club_settings;

-- Principe de moindre privilège : DELETE définitif sur inscriptions réservé à `admin`
DROP POLICY IF EXISTS "Admin supprime inscriptions" ON public.inscriptions;
CREATE POLICY "Admin supprime inscriptions"
ON public.inscriptions FOR DELETE TO authenticated
USING (public.is_active_staff(ARRAY['admin']));

-- Restreindre la lecture publique de club_settings aux seules clés non sensibles
DROP POLICY IF EXISTS "Public reads non-secret club_settings" ON public.club_settings;
CREATE POLICY "Public reads non-secret club_settings"
ON public.club_settings FOR SELECT
USING (
  key IN ('club_whatsapp_number', 'tarification_club', 'social_links', 'inscriptions_ouvertes', 'weekly_schedule')
  OR public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur'])
);

-- ------------------------------------------------------------------------------
-- 4. RPC KIOSQUE SCANNER : Pointage / Suspension / Passage exceptionnel
--    (Sécurisé par session staff active OU PIN borne validé côté serveur)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_scanner_record_presence(TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.rpc_scanner_record_presence(
  p_token_qr TEXT,
  p_pin TEXT DEFAULT NULL,
  p_action TEXT DEFAULT 'RECORD'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed BOOLEAN := false;
  v_athlete_id UUID;
BEGIN
  -- 1. Vérifier autorisation : staff actif OU PIN borne correct
  IF auth.uid() IS NOT NULL AND public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']) THEN
    v_allowed := true;
  ELSIF p_pin IS NOT NULL AND public.rpc_verify_scanner_pin(p_pin) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'Accès scanner non autorisé');
  END IF;

  SELECT id INTO v_athlete_id
  FROM public.athletes
  WHERE lower(trim(COALESCE(token_qr, ''))) = lower(trim(COALESCE(p_token_qr, '')))
    AND COALESCE(est_actif, true) = true
  LIMIT 1;

  IF v_athlete_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Badge introuvable ou inactif');
  END IF;

  IF p_action = 'SUSPEND' THEN
    UPDATE public.cartes_acces SET statut = 'SUSPENDUE' WHERE athlete_id = v_athlete_id;
    RETURN jsonb_build_object('success', true, 'action', 'SUSPEND');
  END IF;

  IF p_action = 'FORCE_ALLOW' THEN
    INSERT INTO public.cartes_acces (athlete_id, statut)
    VALUES (v_athlete_id, 'ACTIVE')
    ON CONFLICT (athlete_id) DO UPDATE SET statut = 'ACTIVE';
  END IF;

  BEGIN
    INSERT INTO public.presences (athlete_id, date_scan)
    VALUES (v_athlete_id, NOW());
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'code', '23505', 'error', 'Déjà pointé aujourd''hui');
  END;

  RETURN jsonb_build_object('success', true, 'action', p_action);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. RPC PORTAIL ADHÉRENT : Lecture sécurisée des 30 dernières présences
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_member_get_presences(TEXT, DATE);
CREATE OR REPLACE FUNCTION public.rpc_member_get_presences(
  p_token_qr TEXT,
  p_date_naissance DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_athlete_id UUID;
  v_presences JSONB;
BEGIN
  IF p_token_qr IS NULL OR length(trim(p_token_qr)) < 4 OR p_date_naissance IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT id INTO v_athlete_id
  FROM public.athletes
  WHERE lower(trim(COALESCE(token_qr, ''))) = lower(trim(p_token_qr))
    AND date_naissance = p_date_naissance
    AND COALESCE(est_actif, true) = true
  LIMIT 1;

  IF v_athlete_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.date_scan DESC), '[]'::jsonb)
  INTO v_presences
  FROM (
    SELECT id, athlete_id, date_scan
    FROM public.presences
    WHERE athlete_id = v_athlete_id
    ORDER BY date_scan DESC
    LIMIT 30
  ) p;

  RETURN v_presences;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_member_get_presences(TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_member_get_presences(TEXT, DATE) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 6. SYNCHRONISATION `athletes.groupe` <-> `groupes.nom`
-- ------------------------------------------------------------------------------
UPDATE public.athletes a
SET groupe = g.nom
FROM public.groupes g
WHERE a.groupe_id = g.id
  AND COALESCE(a.groupe, '') <> COALESCE(g.nom, '');

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
