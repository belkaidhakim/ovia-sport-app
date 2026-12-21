-- ==============================================================================
-- OVIA SPORT — Script SQL v9 : Conformité Métier, Médicale & Traçabilité Terrain
-- Vague 1 issue de audit_metier_erp_natation.md (100% idempotent)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. COLONNES MANQUANTES : Conformité médicale, Licence FANA, Autorisation parentale
-- ------------------------------------------------------------------------------
ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS certificat_medical_date_expiration DATE,
  ADD COLUMN IF NOT EXISTS numero_licence TEXT;

ALTER TABLE public.inscriptions
  ADD COLUMN IF NOT EXISTS autorisation_parentale TEXT;

-- Index utile pour les alertes d'expiration médicale
CREATE INDEX IF NOT EXISTS idx_athletes_certif_expiry
  ON public.athletes (certificat_medical_date_expiration)
  WHERE est_actif = true;

-- ------------------------------------------------------------------------------
-- 2. PARAMÈTRE CLUB : Verrou médical strict (désactivé par défaut pour transition douce)
-- ------------------------------------------------------------------------------
INSERT INTO public.club_settings (key, value)
VALUES ('strict_medical_gate', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Autoriser la lecture de strict_medical_gate (donnée non sensible) par le kiosque scanner
DROP POLICY IF EXISTS "Public reads non-secret club_settings" ON public.club_settings;
CREATE POLICY "Public reads non-secret club_settings"
ON public.club_settings FOR SELECT
USING (
  key IN (
    'club_whatsapp_number',
    'tarification_club',
    'social_links',
    'inscriptions_ouvertes',
    'weekly_schedule',
    'strict_medical_gate'
  )
  OR public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur'])
);

-- ------------------------------------------------------------------------------
-- 3. RPC KIOSQUE SCANNER v9 : Ajout du motif obligatoire + journalisation audit_logs
--    IMPORTANT : On supprime l'ancienne signature 3 args pour éviter PGRST203 !
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_scanner_record_presence(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_scanner_record_presence(TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.rpc_scanner_record_presence(
  p_token_qr TEXT,
  p_pin TEXT DEFAULT NULL,
  p_action TEXT DEFAULT 'RECORD',
  p_motif TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed BOOLEAN := false;
  v_athlete_id UUID;
  v_athlete_label TEXT;
  v_user_email TEXT := 'Borne Kiosque';
  v_motif TEXT;
BEGIN
  -- 1. Vérifier autorisation : staff actif OU PIN borne correct
  IF auth.uid() IS NOT NULL AND public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']) THEN
    v_allowed := true;
    SELECT COALESCE(email, 'Staff Club') INTO v_user_email
    FROM auth.users
    WHERE id = auth.uid();
  ELSIF p_pin IS NOT NULL AND public.rpc_verify_scanner_pin(p_pin) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'Accès scanner non autorisé');
  END IF;

  SELECT id, TRIM(COALESCE(nom, '') || ' ' || COALESCE(prenom, ''))
  INTO v_athlete_id, v_athlete_label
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
    v_motif := COALESCE(NULLIF(trim(COALESCE(p_motif, '')), ''), 'Dérogation terrain (motif non précisé)');

    INSERT INTO public.cartes_acces (athlete_id, statut)
    VALUES (v_athlete_id, 'ACTIVE')
    ON CONFLICT (athlete_id) DO UPDATE SET statut = 'ACTIVE';

    -- Journalisation de la dérogation dans audit_logs (résiliente si table absente)
    BEGIN
      INSERT INTO public.audit_logs (
        user_id,
        user_email,
        module,
        action,
        entity_id,
        entity_label,
        details
      ) VALUES (
        auth.uid(),
        COALESCE(v_user_email, 'Borne Kiosque'),
        'SCANNER',
        'FORCE_ALLOW',
        v_athlete_id::text,
        v_athlete_label,
        jsonb_build_object(
          'motif', v_motif,
          'token_qr', p_token_qr,
          'via_pin', (auth.uid() IS NULL)
        )
      );
    EXCEPTION WHEN undefined_table THEN
      -- Table audit_logs pas encore déployée : ne bloque pas le passage terrain
      NULL;
    END;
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

REVOKE EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
