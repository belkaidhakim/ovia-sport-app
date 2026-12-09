-- ==============================================================================
-- OVIA SPORT — Migration v4 : Canal WhatsApp Club & Dépôt Documents Adhérents
-- ==============================================================================
-- À exécuter dans l'éditeur SQL de Supabase (Dashboard -> SQL Editor -> New Query).
-- 100% idempotent : préserve les données existantes et renforce la sécurité.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. COLONNES DOCUMENTS ADMINISTRATIFS SUR `athletes` (au cas où manquantes)
-- ------------------------------------------------------------------------------
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS photo TEXT,
  ADD COLUMN IF NOT EXISTS certificat_medical TEXT,
  ADD COLUMN IF NOT EXISTS extrait_naissance TEXT,
  ADD COLUMN IF NOT EXISTS autorisation_parentale TEXT,
  ADD COLUMN IF NOT EXISTS documents_updated_at TIMESTAMPTZ;

-- ------------------------------------------------------------------------------
-- 2. NUMÉRO WHATSAPP OFFICIEL DU CLUB DANS `club_settings`
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'club_settings'
  ) THEN
    INSERT INTO public.club_settings (key, value)
    VALUES ('club_whatsapp_number', '213770719868')
    ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. MISE À JOUR RPC LOGIN PORTAIL ADHÉRENT (inclut l'état des pièces du dossier)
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

GRANT EXECUTE ON FUNCTION public.rpc_member_portal_login(TEXT, DATE) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. RPC SÉCURISÉE : DÉPÔT DE DOCUMENT ADMINISTRATIF DEPUIS LE PORTAIL ADHÉRENT
-- ------------------------------------------------------------------------------
-- Vérifie l'identité stricte (athlete_id + token_qr ou date_naissance) et
-- n'autorise la mise à jour QUE des 4 colonnes de justificatifs autorisées.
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
  v_athlete RECORD;
  v_dob DATE := NULL;
  v_token TEXT := LOWER(TRIM(COALESCE(p_token_qr, '')));
BEGIN
  IF p_doc_type NOT IN ('photo', 'certificat_medical', 'extrait_naissance', 'autorisation_parentale') THEN
    RAISE EXCEPTION 'Type de document non autorisé : %', p_doc_type;
  END IF;

  IF p_doc_value IS NULL OR LENGTH(p_doc_value) = 0 THEN
    RAISE EXCEPTION 'Contenu du document vide';
  END IF;

  IF p_date_naissance IS NOT NULL AND LENGTH(TRIM(p_date_naissance)) >= 10 THEN
    BEGIN
      v_dob := LEFT(TRIM(p_date_naissance), 10)::DATE;
    EXCEPTION WHEN OTHERS THEN
      v_dob := NULL;
    END;
  END IF;

  -- Vérification d'identité robuste de l'adhérent (tolère casse du token & format ISO de date)
  SELECT id, nom, prenom, token_qr, date_naissance
  INTO v_athlete
  FROM public.athletes
  WHERE id = p_athlete_id
    AND COALESCE(est_actif, true) = true
    AND (
      (v_dob IS NOT NULL AND date_naissance = v_dob)
      OR (v_token <> '' AND LOWER(TRIM(COALESCE(token_qr, ''))) = v_token)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vérification adhérent refusée';
  END IF;

  IF p_doc_type = 'photo' THEN
    UPDATE public.athletes
    SET photo = p_doc_value, documents_updated_at = NOW()
    WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'certificat_medical' THEN
    UPDATE public.athletes
    SET certificat_medical = p_doc_value, documents_updated_at = NOW()
    WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'extrait_naissance' THEN
    UPDATE public.athletes
    SET extrait_naissance = p_doc_value, documents_updated_at = NOW()
    WHERE id = p_athlete_id;
  ELSIF p_doc_type = 'autorisation_parentale' THEN
    UPDATE public.athletes
    SET autorisation_parentale = p_doc_value, documents_updated_at = NOW()
    WHERE id = p_athlete_id;
  END IF;

  -- Traçabilité dans audit_logs si la table existe
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'audit_logs'
  ) THEN
    INSERT INTO public.audit_logs (
      user_email, module, action, entity_id, entity_label, details
    )
    VALUES (
      COALESCE(v_athlete.nom, '') || ' ' || COALESCE(v_athlete.prenom, '') || ' (Portail)',
      'DOCUMENTS',
      'DEPOT_DOCUMENT_ADHERENT',
      p_athlete_id::TEXT,
      p_doc_type,
      jsonb_build_object('doc_type', p_doc_type, 'source', 'member_portal')
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'doc_type', p_doc_type,
    'updated_at', NOW()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_member_upload_document(UUID, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
