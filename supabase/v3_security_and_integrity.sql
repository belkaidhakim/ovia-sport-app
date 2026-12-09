-- ==============================================================================
-- OVIA SPORT — Migration v3 : Sécurité RLS, RPC Cloisonnées & Intégrité Métier
-- ==============================================================================
-- À exécuter dans l'éditeur SQL de Supabase (Dashboard -> SQL Editor -> New Query).
-- 100% idempotent : peut être exécuté plusieurs fois sans risque de perte de données.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. PRÉSERVATION DE L'HISTORIQUE DES PRÉSENCES (Fin du DELETE destructif)
-- ------------------------------------------------------------------------------
ALTER TABLE public.cartes_acces
  ADD COLUMN IF NOT EXISTS quota_reset_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_presences_athlete_date
  ON public.presences (athlete_id, date_scan DESC);

-- ------------------------------------------------------------------------------
-- 2. STATUT ACTIF / SUSPENDU DU STAFF SUR `profiles`
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS statut TEXT DEFAULT 'ACTIVE';

CREATE OR REPLACE FUNCTION public.is_active_staff(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = ANY(allowed_roles)
      AND COALESCE(p.is_active, true) = true
      AND COALESCE(p.statut, 'ACTIVE') <> 'SUSPENDUE'
  );
$$;

-- ------------------------------------------------------------------------------
-- 3. BUCKET PRIVÉ POUR LES JUSTIFICATIFS SENSIBLES (Certificats médicaux, ID mineurs)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'athlete-documents',
  'athlete-documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Staff actif peut lire documents privés" ON storage.objects;
CREATE POLICY "Staff actif peut lire documents privés"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'athlete-documents'
  AND public.is_active_staff(ARRAY['admin', 'secretaire'])
);

DROP POLICY IF EXISTS "Staff actif peut téléverser documents privés" ON storage.objects;
CREATE POLICY "Staff actif peut téléverser documents privés"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'athlete-documents'
  AND public.is_active_staff(ARRAY['admin', 'secretaire'])
);

DROP POLICY IF EXISTS "Staff actif peut supprimer documents privés" ON storage.objects;
CREATE POLICY "Staff actif peut supprimer documents privés"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'athlete-documents'
  AND public.is_active_staff(ARRAY['admin', 'secretaire'])
);

-- ------------------------------------------------------------------------------
-- 4. CODE PIN BORNE SCANNER (Stocké dans club_settings, vérifié côté serveur)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'club_settings'
  ) THEN
    INSERT INTO public.club_settings (key, value)
    VALUES ('scanner_pin', '2026')
    ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_verify_scanner_pin(p_pin TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected TEXT := '2026';
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'club_settings'
  ) THEN
    SELECT COALESCE(NULLIF(TRIM(value::TEXT), ''), '2026')
    INTO v_expected
    FROM public.club_settings
    WHERE key = 'scanner_pin'
    LIMIT 1;
    -- Nettoie d'éventuels guillemets JSON
    v_expected := TRIM(BOTH '"' FROM COALESCE(v_expected, '2026'));
  END IF;

  RETURN TRIM(COALESCE(p_pin, '')) = v_expected;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_verify_scanner_pin(TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. RPC SÉCURISÉE : CONNEXION PORTAIL ADHÉRENT (Zéro exposition anon SELECT *)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_member_portal_login(
  p_identifiant TEXT,
  p_date_naissance DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_query TEXT := LOWER(TRIM(COALESCE(p_identifiant, '')));
  v_digits TEXT := REGEXP_REPLACE(v_query, '\D', '', 'g');
  v_athlete RECORD;
  v_cotisations JSONB;
  v_cartes JSONB;
  v_groupe JSONB;
BEGIN
  IF v_query = '' OR p_date_naissance IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT a.*
  INTO v_athlete
  FROM public.athletes a
  WHERE a.date_naissance = p_date_naissance
    AND COALESCE(a.est_actif, true) = true
    AND (
      LOWER(TRIM(COALESCE(a.token_qr, ''))) = v_query
      OR LOWER(TRIM(COALESCE(a.nom, ''))) = v_query
      OR LOWER(TRIM(COALESCE(a.prenom, ''))) = v_query
      OR LOWER(TRIM(COALESCE(a.nom, '') || ' ' || COALESCE(a.prenom, ''))) = v_query
      OR LOWER(TRIM(COALESCE(a.prenom, '') || ' ' || COALESCE(a.nom, ''))) = v_query
      OR (
        LENGTH(v_digits) >= 8 AND (
          REGEXP_REPLACE(COALESCE(a.telephone, ''), '\D', '', 'g') LIKE '%' || v_digits || '%'
          OR v_digits LIKE '%' || NULLIF(REGEXP_REPLACE(COALESCE(a.telephone, ''), '\D', '', 'g'), '') || '%'
        )
      )
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.date_paiement DESC), '[]'::jsonb)
  INTO v_cotisations
  FROM public.cotisations c
  WHERE c.athlete_id = v_athlete.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(ca)), '[]'::jsonb)
  INTO v_cartes
  FROM public.cartes_acces ca
  WHERE ca.athlete_id = v_athlete.id;

  SELECT to_jsonb(g)
  INTO v_groupe
  FROM public.groupes g
  WHERE g.id = v_athlete.groupe_id;

  -- Retourne l'adhérent SANS les lourds justificatifs sensibles Base64
  RETURN jsonb_build_object(
    'id', v_athlete.id,
    'nom', v_athlete.nom,
    'prenom', v_athlete.prenom,
    'date_naissance', v_athlete.date_naissance,
    'lieu_naissance', v_athlete.lieu_naissance,
    'sexe', v_athlete.sexe,
    'telephone', v_athlete.telephone,
    'photo', v_athlete.photo,
    'token_qr', v_athlete.token_qr,
    'groupe', v_athlete.groupe,
    'groupe_id', v_athlete.groupe_id,
    'est_actif', v_athlete.est_actif,
    'certificat_medical_valide', v_athlete.certificat_medical_valide,
    'date_inscription', v_athlete.date_inscription,
    'cotisations', v_cotisations,
    'cartes_acces', v_cartes,
    'groupes', v_groupe
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_member_portal_login(TEXT, DATE) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 6. RPC SÉCURISÉE : SCANNER BORNE D'ENTRÉE (Recherche par QR + Pointage)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_scanner_lookup_token(
  p_token_qr TEXT,
  p_pin TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed BOOLEAN := false;
  v_athlete RECORD;
  v_cotisations JSONB;
  v_cartes JSONB;
  v_groupe JSONB;
  v_presences JSONB;
BEGIN
  -- Autorisé si staff authentifié actif OU PIN borne valide
  IF auth.uid() IS NOT NULL AND public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']) THEN
    v_allowed := true;
  ELSIF p_pin IS NOT NULL AND public.rpc_verify_scanner_pin(p_pin) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Accès scanner non autorisé (PIN requis)';
  END IF;

  SELECT a.*
  INTO v_athlete
  FROM public.athletes a
  WHERE a.token_qr = TRIM(p_token_qr)
    AND COALESCE(a.est_actif, true) = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('periode_couverte_fin', c.periode_couverte_fin)), '[]'::jsonb)
  INTO v_cotisations
  FROM public.cotisations c
  WHERE c.athlete_id = v_athlete.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'statut', ca.statut,
    'date_dernier_paiement', ca.date_dernier_paiement,
    'quota_reset_at', ca.quota_reset_at
  )), '[]'::jsonb)
  INTO v_cartes
  FROM public.cartes_acces ca
  WHERE ca.athlete_id = v_athlete.id;

  SELECT jsonb_build_object('nom', g.nom)
  INTO v_groupe
  FROM public.groupes g
  WHERE g.id = v_athlete.groupe_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'date_scan', p.date_scan)), '[]'::jsonb)
  INTO v_presences
  FROM public.presences p
  WHERE p.athlete_id = v_athlete.id;

  RETURN jsonb_build_object(
    'id', v_athlete.id,
    'nom', v_athlete.nom,
    'prenom', v_athlete.prenom,
    'date_naissance', v_athlete.date_naissance,
    'lieu_naissance', v_athlete.lieu_naissance,
    'sexe', v_athlete.sexe,
    'photo', v_athlete.photo,
    'token_qr', v_athlete.token_qr,
    'groupe', v_athlete.groupe,
    'groupe_id', v_athlete.groupe_id,
    'est_actif', v_athlete.est_actif,
    'certificat_medical_valide', v_athlete.certificat_medical_valide,
    'cotisations', v_cotisations,
    'cartes_acces', v_cartes,
    'groupes', v_groupe,
    'presences', v_presences
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_scanner_lookup_token(TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 7. RPC TRANSACTIONNELLE (ACID) : ENCAISSEMENT + RESET CYCLE + ACTIVATION + AUDIT
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_record_payment(
  p_athlete_id UUID,
  p_montant NUMERIC,
  p_mode_paiement TEXT DEFAULT 'Espèces',
  p_periode_fin DATE DEFAULT (CURRENT_DATE + INTERVAL '30 days')::DATE,
  p_reset_quota BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cotis RECORD;
  v_email TEXT;
BEGIN
  IF NOT public.is_active_staff(ARRAY['admin', 'secretaire']) THEN
    RAISE EXCEPTION 'Droits insuffisants pour enregistrer une cotisation';
  END IF;

  INSERT INTO public.cotisations (
    athlete_id,
    montant_paye,
    mode_paiement,
    date_paiement,
    periode_couverte_fin
  )
  VALUES (
    p_athlete_id,
    p_montant,
    COALESCE(p_mode_paiement, 'Espèces'),
    CURRENT_DATE,
    p_periode_fin
  )
  RETURNING * INTO v_cotis;

  UPDATE public.cartes_acces
  SET
    statut = 'ACTIVE',
    date_dernier_paiement = NOW(),
    quota_reset_at = CASE WHEN p_reset_quota THEN NOW() ELSE quota_reset_at END
  WHERE athlete_id = p_athlete_id;

  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid();

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'audit_logs'
  ) THEN
    INSERT INTO public.audit_logs (
      user_id, user_email, module, action, entity_id, amount, payment_mode, details
    )
    VALUES (
      auth.uid(),
      COALESCE(v_email, 'Staff'),
      'FINANCES',
      'ENCAISSEMENT_COTISATION',
      p_athlete_id::TEXT,
      p_montant,
      p_mode_paiement,
      jsonb_build_object('periode_fin', p_periode_fin, 'reset_quota', p_reset_quota)
    );
  END IF;

  RETURN to_jsonb(v_cotis);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_record_payment(UUID, NUMERIC, TEXT, DATE, BOOLEAN) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. VERROUILLAGE DES ANCIENNES POLITIQUES `anon SELECT *` (Option recommandée)
-- ------------------------------------------------------------------------------
-- Décommentez ces 3 lignes dès que l'application v1.5.0 est déployée sur Vercel
-- afin de couper 100% de l'accès direct anon sur les données athlètes/paiements :
--
-- DROP POLICY IF EXISTS "Allow anon select for scanner on athletes" ON public.athletes;
-- DROP POLICY IF EXISTS "Allow anon select for scanner on cartes_acces" ON public.cartes_acces;
-- DROP POLICY IF EXISTS "Allow anon select for scanner on cotisations" ON public.cotisations;
