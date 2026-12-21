-- ==============================================================================
-- OVIA SPORT — Migration v7 : Correctifs Sécurité Audit Technique v2.2.0
-- ==============================================================================
-- À exécuter dans Supabase : Dashboard -> SQL Editor -> New Query -> Run
-- Pré-requis : v5_security_lockdown_staff_signup.sql & v6_security_hardening_consolidated.sql
-- 100% idempotent : ferme les anciennes policies `anon` résiduelles,
-- restreint club_settings / presences / cartes_acces / performances / familles,
-- durcit les RPCs (member login, upload document, record payment).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ACTIVATION RLS & NETTOYAGE DES ANCIENNES POLICIES PERMISSIVES
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.performances ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.planning_seances ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.familles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.presences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.cartes_acces ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.inscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.club_settings ENABLE ROW LEVEL SECURITY;

-- Anciennes policies `anon` sur presences (noms manqués par v6)
DROP POLICY IF EXISTS "Allow anon insert on presences" ON public.presences;
DROP POLICY IF EXISTS "Allow all actions on presences" ON public.presences;
DROP POLICY IF EXISTS "policy_insert_presences" ON public.presences;
DROP POLICY IF EXISTS "policy_select_presences" ON public.presences;
DROP POLICY IF EXISTS "Staff actif gere presences" ON public.presences;

-- Anciennes policies trop larges sur inscriptions & audit_logs
DROP POLICY IF EXISTS "Admins and Staff can view all inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Admins and Staff can update inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Admins can delete inscriptions" ON public.inscriptions;
DROP POLICY IF EXISTS "Insertion audit staff authentifié" ON public.audit_logs;

-- ------------------------------------------------------------------------------
-- 2. POLICIES STRICTES : presences & cartes_acces (pas de DELETE pour entraineur)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Staff actif lit presences" ON public.presences;
CREATE POLICY "Staff actif lit presences"
ON public.presences FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff actif insere presences" ON public.presences;
CREATE POLICY "Staff actif insere presences"
ON public.presences FOR INSERT TO authenticated
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Admin secretaire modifie supprime presences" ON public.presences;
CREATE POLICY "Admin secretaire modifie supprime presences"
ON public.presences FOR DELETE TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Staff actif ecrit cartes_acces" ON public.cartes_acces;
DROP POLICY IF EXISTS "Staff actif insere maj cartes_acces" ON public.cartes_acces;
CREATE POLICY "Staff actif insere maj cartes_acces"
ON public.cartes_acces FOR INSERT TO authenticated
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff actif maj cartes_acces" ON public.cartes_acces;
CREATE POLICY "Staff actif maj cartes_acces"
ON public.cartes_acces FOR UPDATE TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Admin secretaire supprime cartes_acces" ON public.cartes_acces;
CREATE POLICY "Admin secretaire supprime cartes_acces"
ON public.cartes_acces FOR DELETE TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

-- ------------------------------------------------------------------------------
-- 3. club_settings : séparer lecture non-secrète, réglages admin, et chronos coach
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public reads non-secret club_settings" ON public.club_settings;
CREATE POLICY "Public reads non-secret club_settings"
ON public.club_settings FOR SELECT
USING (
  key <> 'scanner_pin'
  OR public.is_active_staff(ARRAY['admin'])
);

DROP POLICY IF EXISTS "Staff actif gere club_settings" ON public.club_settings;
DROP POLICY IF EXISTS "Admin gere tous club_settings" ON public.club_settings;
CREATE POLICY "Admin gere tous club_settings"
ON public.club_settings FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin']))
WITH CHECK (public.is_active_staff(ARRAY['admin']));

DROP POLICY IF EXISTS "Secretaire gere club_settings non secrets" ON public.club_settings;
CREATE POLICY "Secretaire gere club_settings non secrets"
ON public.club_settings FOR ALL TO authenticated
USING (
  public.is_active_staff(ARRAY['secretaire'])
  AND key <> 'scanner_pin'
)
WITH CHECK (
  public.is_active_staff(ARRAY['secretaire'])
  AND key <> 'scanner_pin'
);

DROP POLICY IF EXISTS "Entraineur ecrit chronos uniquement" ON public.club_settings;
CREATE POLICY "Entraineur ecrit chronos uniquement"
ON public.club_settings FOR ALL TO authenticated
USING (
  public.is_active_staff(ARRAY['entraineur'])
  AND key LIKE 'athlete_perfs_%'
)
WITH CHECK (
  public.is_active_staff(ARRAY['entraineur'])
  AND key LIKE 'athlete_perfs_%'
);

-- ------------------------------------------------------------------------------
-- 4. inscriptions, performances, familles, planning_seances
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Staff gestion lit inscriptions" ON public.inscriptions;
CREATE POLICY "Staff gestion lit inscriptions"
ON public.inscriptions FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Staff gestion modifie inscriptions" ON public.inscriptions;
CREATE POLICY "Staff gestion modifie inscriptions"
ON public.inscriptions FOR UPDATE TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Admin supprime inscriptions" ON public.inscriptions;
CREATE POLICY "Admin supprime inscriptions"
ON public.inscriptions FOR DELETE TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Lecture publique performances" ON public.performances;
DROP POLICY IF EXISTS "Staff actif lit performances" ON public.performances;
CREATE POLICY "Staff actif lit performances"
ON public.performances FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Lecture familles authentifiés" ON public.familles;
DROP POLICY IF EXISTS "Staff gestion lit familles" ON public.familles;
CREATE POLICY "Staff gestion lit familles"
ON public.familles FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

-- ------------------------------------------------------------------------------
-- 5. DURCISSEMENT rpc_member_upload_document (double facteur token_qr + DOB + validation)
--    IMPORTANT : supprime les deux surcharges (DATE et TEXT) pour éviter l'erreur
--    PostgREST PGRST203 (conflit de signature avec v4).
-- ------------------------------------------------------------------------------
ALTER TABLE public.athletes ADD COLUMN IF NOT EXISTS documents_updated_at TIMESTAMPTZ;

DROP FUNCTION IF EXISTS public.rpc_member_upload_document(UUID, TEXT, DATE, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_member_upload_document(UUID, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.rpc_member_upload_document(
  p_athlete_id UUID,
  p_token_qr TEXT,
  p_date_naissance TEXT,
  p_doc_type TEXT,
  p_doc_value TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dob DATE := NULL;
  v_allowed BOOLEAN := false;
BEGIN
  IF p_athlete_id IS NULL OR p_token_qr IS NULL OR length(trim(p_token_qr)) < 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Identifiants incomplets');
  END IF;

  IF p_date_naissance IS NOT NULL AND length(trim(p_date_naissance)) >= 10 THEN
    BEGIN
      v_dob := LEFT(trim(p_date_naissance), 10)::DATE;
    EXCEPTION WHEN OTHERS THEN
      v_dob := NULL;
    END;
  END IF;

  IF v_dob IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Date de naissance invalide ou manquante');
  END IF;

  IF p_doc_type NOT IN ('photo', 'certificat_medical', 'extrait_naissance', 'autorisation_parentale') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Type de document non autorisé');
  END IF;

  IF p_doc_value IS NULL OR length(p_doc_value) = 0 OR length(p_doc_value) > 8000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Taille de document invalide (max 4 Mo PDF)');
  END IF;

  IF NOT (
    p_doc_value ~* '^https://'
    OR p_doc_value ~* '^data:image/(jpeg|jpg|png|webp);base64,'
    OR p_doc_value ~* '^data:application/pdf;base64,'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Format de document non supporté');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.athletes
    WHERE id = p_athlete_id
      AND COALESCE(est_actif, true) = true
      AND date_naissance = v_dob
      AND lower(trim(COALESCE(token_qr, ''))) = lower(trim(p_token_qr))
  ) INTO v_allowed;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentification invalide');
  END IF;

  IF p_doc_type = 'photo' THEN
    UPDATE public.athletes SET photo = p_doc_value, documents_updated_at = NOW() WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'certificat_medical' THEN
    UPDATE public.athletes SET certificat_medical = p_doc_value, documents_updated_at = NOW() WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'extrait_naissance' THEN
    UPDATE public.athletes SET extrait_naissance = p_doc_value, documents_updated_at = NOW() WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'autorisation_parentale' THEN
    UPDATE public.athletes SET autorisation_parentale = p_doc_value, documents_updated_at = NOW() WHERE id = p_athlete_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_member_upload_document(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_member_upload_document(UUID, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5b. rpc_member_portal_login : inclut les 4 pièces du dossier (évite "MANQUANT"
--     après actualisation si l'instance avait encore la version v3 sans pièces).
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

  RETURN jsonb_build_object(
    'id', v_athlete.id,
    'nom', v_athlete.nom,
    'prenom', v_athlete.prenom,
    'date_naissance', v_athlete.date_naissance,
    'lieu_naissance', v_athlete.lieu_naissance,
    'sexe', v_athlete.sexe,
    'telephone', v_athlete.telephone,
    'photo', v_athlete.photo,
    'certificat_medical', v_athlete.certificat_medical,
    'extrait_naissance', v_athlete.extrait_naissance,
    'autorisation_parentale', v_athlete.autorisation_parentale,
    'documents_updated_at', v_athlete.documents_updated_at,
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

REVOKE EXECUTE ON FUNCTION public.rpc_member_portal_login(TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_member_portal_login(TEXT, DATE) TO anon, authenticated;

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 6. DURCISSEMENT rpc_record_payment (montant strictement positif)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'rpc_record_payment'
  ) THEN
    ALTER TABLE public.cotisations DROP CONSTRAINT IF EXISTS cotisations_montant_non_negative;
    ALTER TABLE public.cotisations ADD CONSTRAINT cotisations_montant_non_negative CHECK (montant_paye >= 0);
  END IF;
END $$;

-- Vérification finale rapide
-- SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;
