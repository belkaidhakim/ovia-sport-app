-- ==============================================================================
-- OVIA SPORT — Script SQL v10 : Socle ERP Club Professionnel (Vague 2)
-- Catalogue de forfaits, reçus séquentiels légaux, clôture de caisse figée,
-- assiduité bi-quotidienne (anti-rebond 2h), gels/fermetures & annonces dynamiques
-- 100% idempotent — à exécuter dans Supabase SQL Editor après v9.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. CATALOGUE DE FORFAITS (public.forfaits)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.forfaits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  nom TEXT NOT NULL,
  duree_jours INT NOT NULL DEFAULT 30,
  quota_seances INT, -- NULL = illimité
  montant NUMERIC(10, 2) NOT NULL DEFAULT 0,
  categorie_type TEXT NOT NULL DEFAULT 'COTISATION'
    CHECK (categorie_type IN ('COTISATION', 'INSCRIPTION', 'STAGE', 'LICENCE', 'AUTRE')),
  est_actif BOOLEAN NOT NULL DEFAULT true,
  ordre INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.forfaits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads active forfaits" ON public.forfaits;
CREATE POLICY "Public reads active forfaits"
ON public.forfaits FOR SELECT
USING (est_actif = true OR public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff manages forfaits" ON public.forfaits;
CREATE POLICY "Staff manages forfaits"
ON public.forfaits FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

INSERT INTO public.forfaits (code, nom, duree_jours, quota_seances, montant, categorie_type, ordre)
VALUES
  ('MENSUEL_8',   'Mensuel 8 séances',         30,   8,  3000, 'COTISATION', 1),
  ('MENSUEL_12',  'Mensuel 12 séances',        30,  12,  4200, 'COTISATION', 2),
  ('TRIMESTRIEL', 'Trimestriel (3 mois)',      90,  24,  8500, 'COTISATION', 3),
  ('ANNUEL',      'Saison Annuelle (10 mois)', 300, NULL, 28000, 'COTISATION', 4),
  ('STAGE_VAC',   'Stage Vacances (15j)',      15,  10,  2500, 'STAGE',      5),
  ('LICENCE_FAN', 'Licence Fédérale FANA',     365, NULL, 1500, 'LICENCE',    6)
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. COMPTABILITÉ PROPRE : Colonnes étendues sur cotisations + reçus séquentiels
-- ------------------------------------------------------------------------------
ALTER TABLE public.cotisations
  ADD COLUMN IF NOT EXISTS forfait_id UUID REFERENCES public.forfaits(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS montant_brut NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS remise_taux NUMERIC(5, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remise_motif TEXT,
  ADD COLUMN IF NOT EXISTS numero_recu TEXT,
  ADD COLUMN IF NOT EXISTS reste_a_payer NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS type_operation TEXT DEFAULT 'PAIEMENT',
  ADD COLUMN IF NOT EXISTS cloture_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cotisations_numero_recu_unique
  ON public.cotisations (numero_recu)
  WHERE numero_recu IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.receipt_counters (
  year INT PRIMARY KEY,
  last_seq INT NOT NULL DEFAULT 0
);

ALTER TABLE public.receipt_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff reads receipt_counters" ON public.receipt_counters;
CREATE POLICY "Staff reads receipt_counters"
ON public.receipt_counters FOR SELECT
USING (public.is_active_staff(ARRAY['admin', 'secretaire']));

CREATE OR REPLACE FUNCTION public.trg_assign_receipt_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INT;
  v_seq INT;
BEGIN
  IF NEW.numero_recu IS NULL OR trim(NEW.numero_recu) = '' THEN
    v_year := EXTRACT(YEAR FROM COALESCE(NEW.date_paiement, NOW()))::INT;

    INSERT INTO public.receipt_counters (year, last_seq)
    VALUES (v_year, 1)
    ON CONFLICT (year) DO UPDATE
      SET last_seq = public.receipt_counters.last_seq + 1
    RETURNING last_seq INTO v_seq;

    NEW.numero_recu := 'REC-' || v_year::TEXT || '-' || LPAD(v_seq::TEXT, 4, '0');
  END IF;

  IF NEW.montant_brut IS NULL THEN
    NEW.montant_brut := NEW.montant_paye;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cotisations_receipt_number ON public.cotisations;
CREATE TRIGGER trg_cotisations_receipt_number
BEFORE INSERT ON public.cotisations
FOR EACH ROW
EXECUTE FUNCTION public.trg_assign_receipt_number();

-- ------------------------------------------------------------------------------
-- 3. CLÔTURE DE CAISSE JOURNALIÈRE FIGÉE (public.clotures_caisse)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clotures_caisse (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_cloture DATE NOT NULL,
  fond_caisse NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_theorique NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_especes_compte NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ecart NUMERIC(10, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  valide_par UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  valide_par_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.clotures_caisse ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manages clotures_caisse" ON public.clotures_caisse;
CREATE POLICY "Staff manages clotures_caisse"
ON public.clotures_caisse FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

-- ------------------------------------------------------------------------------
-- 4. ASSIDUITÉ AVANCÉE : Bi-quotidien (anti-rebond 2h), statuts, fermetures & gels
-- ------------------------------------------------------------------------------
-- Supprimer l'index unique journalier UTC qui bloquait les entraînements matin + soir
DROP INDEX IF EXISTS public.unique_presence_per_day;

ALTER TABLE public.presences
  ADD COLUMN IF NOT EXISTS statut TEXT NOT NULL DEFAULT 'PRESENT',
  ADD COLUMN IF NOT EXISTS motif TEXT;

CREATE INDEX IF NOT EXISTS idx_presences_athlete_datescan
  ON public.presences (athlete_id, date_scan DESC);

-- Périodes de fermeture club (vacances scolaires, Ramadan, maintenance bassin)
CREATE TABLE IF NOT EXISTS public.periodes_fermeture (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titre TEXT NOT NULL,
  date_debut DATE NOT NULL,
  date_fin DATE NOT NULL,
  type TEXT NOT NULL DEFAULT 'VACANCES'
    CHECK (type IN ('VACANCES', 'RAMADAN', 'TECHNIQUE', 'AUTRE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.periodes_fermeture ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads periodes_fermeture" ON public.periodes_fermeture;
CREATE POLICY "Public reads periodes_fermeture"
ON public.periodes_fermeture FOR SELECT
USING (true);

DROP POLICY IF EXISTS "Staff manages periodes_fermeture" ON public.periodes_fermeture;
CREATE POLICY "Staff manages periodes_fermeture"
ON public.periodes_fermeture FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

-- Gels / reports d'abonnement (maladie, blessure, fermeture bassin)
CREATE TABLE IF NOT EXISTS public.gels_abonnements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  date_debut DATE NOT NULL DEFAULT CURRENT_DATE,
  date_fin DATE NOT NULL,
  jours_reportes INT NOT NULL CHECK (jours_reportes > 0),
  motif TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.gels_abonnements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manages gels_abonnements" ON public.gels_abonnements;
CREATE POLICY "Staff manages gels_abonnements"
ON public.gels_abonnements FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

-- RPC : Gel / report d'abonnement atomique (prolonge la dernière cotisation)
DROP FUNCTION IF EXISTS public.rpc_freeze_subscription(UUID, INT, TEXT);
CREATE OR REPLACE FUNCTION public.rpc_freeze_subscription(
  p_athlete_id UUID,
  p_days INT,
  p_motif TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cotis_id UUID;
  v_old_end DATE;
  v_new_end DATE;
  v_email TEXT := 'Staff Club';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_staff(ARRAY['admin', 'secretaire']) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Action réservée à l''administration');
  END IF;

  IF p_days IS NULL OR p_days <= 0 OR p_days > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Nombre de jours invalide (1 à 180)');
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();

  SELECT id, periode_couverte_fin::DATE
  INTO v_cotis_id, v_old_end
  FROM public.cotisations
  WHERE athlete_id = p_athlete_id
    AND periode_couverte_fin IS NOT NULL
  ORDER BY periode_couverte_fin DESC
  LIMIT 1;

  IF v_cotis_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Aucune cotisation active trouvée pour cet athlète');
  END IF;

  v_new_end := GREATEST(v_old_end, CURRENT_DATE) + p_days;

  UPDATE public.cotisations
  SET periode_couverte_fin = v_new_end
  WHERE id = v_cotis_id;

  INSERT INTO public.gels_abonnements (athlete_id, date_debut, date_fin, jours_reportes, motif, created_by)
  VALUES (p_athlete_id, CURRENT_DATE, CURRENT_DATE + p_days, p_days, COALESCE(NULLIF(trim(p_motif), ''), 'Gel / report administratif'), auth.uid());

  BEGIN
    INSERT INTO public.audit_logs (user_id, user_email, module, action, entity_id, entity_label, details)
    VALUES (
      auth.uid(),
      COALESCE(v_email, 'Staff Club'),
      'FINANCES',
      'GEL_ABONNEMENT',
      p_athlete_id::TEXT,
      'Report +' || p_days || 'j',
      jsonb_build_object('jours_reportes', p_days, 'ancienne_fin', v_old_end, 'nouvelle_fin', v_new_end, 'motif', p_motif)
    );
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END;

  RETURN jsonb_build_object('success', true, 'old_end', v_old_end, 'new_end', v_new_end);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_freeze_subscription(UUID, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_freeze_subscription(UUID, INT, TEXT) TO authenticated;

-- Mise à jour de rpc_scanner_record_presence : anti-rebond 2h (autorise le bi-quotidien matin/soir !)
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
  v_recent_id UUID;
BEGIN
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

    BEGIN
      INSERT INTO public.audit_logs (
        user_id, user_email, module, action, entity_id, entity_label, details
      ) VALUES (
        auth.uid(),
        COALESCE(v_user_email, 'Borne Kiosque'),
        'SCANNER',
        'FORCE_ALLOW',
        v_athlete_id::text,
        v_athlete_label,
        jsonb_build_object('motif', v_motif, 'token_qr', p_token_qr, 'via_pin', (auth.uid() IS NULL))
      );
    EXCEPTION WHEN undefined_table THEN
      NULL;
    END;
  END IF;

  -- Anti-rebond 2 heures (remplace le blocage journalier UTC — autorise les entraînements bi-quotidiens)
  SELECT id INTO v_recent_id
  FROM public.presences
  WHERE athlete_id = v_athlete_id
    AND COALESCE(statut, 'PRESENT') = 'PRESENT'
    AND date_scan > (NOW() - INTERVAL '2 hours')
  LIMIT 1;

  IF v_recent_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'code', '23505', 'error', 'Déjà pointé il y a moins de 2 heures');
  END IF;

  INSERT INTO public.presences (athlete_id, date_scan, statut)
  VALUES (v_athlete_id, NOW(), 'PRESENT');

  RETURN jsonb_build_object('success', true, 'action', p_action);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_scanner_record_presence(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. ANNONCES DYNAMIQUES VERS LE PORTAIL ADHÉRENT (public.annonces)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.annonces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titre TEXT NOT NULL,
  contenu TEXT NOT NULL,
  categorie TEXT NOT NULL DEFAULT 'INFO'
    CHECK (categorie IN ('INFO', 'COMPETITION', 'FERMETURE', 'URGENT')),
  groupe_id UUID REFERENCES public.groupes(id) ON DELETE SET NULL, -- NULL = tous les groupes
  est_epinglee BOOLEAN NOT NULL DEFAULT false,
  est_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.annonces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff reads annonces" ON public.annonces;
CREATE POLICY "Staff reads annonces"
ON public.annonces FOR SELECT
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff manages annonces" ON public.annonces;
CREATE POLICY "Staff manages annonces"
ON public.annonces FOR ALL
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP FUNCTION IF EXISTS public.rpc_member_get_annonces(TEXT, DATE);
CREATE OR REPLACE FUNCTION public.rpc_member_get_annonces(
  p_token_qr TEXT,
  p_date_naissance DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_groupe_id UUID;
  v_valid BOOLEAN := false;
  v_result JSONB;
BEGIN
  IF p_token_qr IS NULL OR length(trim(p_token_qr)) < 4 OR p_date_naissance IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT true, groupe_id
  INTO v_valid, v_groupe_id
  FROM public.athletes
  WHERE lower(trim(COALESCE(token_qr, ''))) = lower(trim(p_token_qr))
    AND date_naissance = p_date_naissance
    AND COALESCE(est_actif, true) = true
  LIMIT 1;

  IF NOT COALESCE(v_valid, false) THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.est_epinglee DESC, a.created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT id, titre, contenu, categorie, groupe_id, est_epinglee, created_at
    FROM public.annonces
    WHERE est_active = true
      AND (groupe_id IS NULL OR groupe_id = v_groupe_id)
    ORDER BY est_epinglee DESC, created_at DESC
    LIMIT 10
  ) a;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rpc_member_get_annonces(TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_member_get_annonces(TEXT, DATE) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 6. HELPER PRÉPARATOIRE CLOISONNEMENT ENTRAÎNEUR PAR GROUPE
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_group_coach(p_groupe_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.groupes g
    WHERE g.id = p_groupe_id
      AND g.entraineur_id = auth.uid()
  );
$$;

-- Rechargement immédiat du cache schéma PostgREST
NOTIFY pgrst, 'reload schema';
