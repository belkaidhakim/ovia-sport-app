-- ==============================================================================
-- OVIA SPORT — Migration v6 : Durcissement Sécurité Consolidé (Audit v1.9.0)
-- ==============================================================================
-- À exécuter dans Supabase : Dashboard -> SQL Editor -> New Query -> Run
-- 100% idempotent : protège les données mineurs/médicales/financières,
-- révoque les lectures `anon` trop permissives, sécurise les fonctions
-- SECURITY DEFINER et les vues PostgreSQL.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ACTIVATION RLS SYSTÉMATIQUE SUR LES TABLES MÉTIER
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.cotisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.cartes_acces ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.presences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.inscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.groupes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.depenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.assurances ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.club_settings ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 2. RÉVOCATION DES LECTURES `anon` DIRECTES SUR DONNÉES SENSIBLES
--    (Le portail adhérent et la borne scanner passent par des RPC dédiées.)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow anon select for scanner on athletes" ON public.athletes;
DROP POLICY IF EXISTS "Allow anon select for scanner on cartes_acces" ON public.cartes_acces;
DROP POLICY IF EXISTS "Allow anon select for scanner on cotisations" ON public.cotisations;
DROP POLICY IF EXISTS "Allow anon insert for scanner on presences" ON public.presences;
DROP POLICY IF EXISTS "Enable insert for all users" ON public.presences;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.presences;

-- Politiques staff actif sur les tables métier (si non déjà définies)
DROP POLICY IF EXISTS "Staff actif lit athletes" ON public.athletes;
CREATE POLICY "Staff actif lit athletes"
ON public.athletes FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff gestion ecrit athletes" ON public.athletes;
CREATE POLICY "Staff gestion ecrit athletes"
ON public.athletes FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Staff actif lit cotisations" ON public.cotisations;
CREATE POLICY "Staff actif lit cotisations"
ON public.cotisations FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff gestion ecrit cotisations" ON public.cotisations;
CREATE POLICY "Staff gestion ecrit cotisations"
ON public.cotisations FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire']));

DROP POLICY IF EXISTS "Staff actif lit cartes_acces" ON public.cartes_acces;
CREATE POLICY "Staff actif lit cartes_acces"
ON public.cartes_acces FOR SELECT TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff actif ecrit cartes_acces" ON public.cartes_acces;
CREATE POLICY "Staff actif ecrit cartes_acces"
ON public.cartes_acces FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

DROP POLICY IF EXISTS "Staff actif gere presences" ON public.presences;
CREATE POLICY "Staff actif gere presences"
ON public.presences FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

-- Masquer scanner_pin de la lecture publique club_settings
DROP POLICY IF EXISTS "Public can read club_settings" ON public.club_settings;
DROP POLICY IF EXISTS "Public reads non-secret club_settings" ON public.club_settings;
CREATE POLICY "Public reads non-secret club_settings"
ON public.club_settings FOR SELECT
USING (
  key <> 'scanner_pin'
  OR public.is_active_staff(ARRAY['admin', 'secretaire'])
);

-- Restreindre écriture club_settings (incl. athlete_perfs_%) au staff actif uniquement
DROP POLICY IF EXISTS "Staff actif gere club_settings" ON public.club_settings;
CREATE POLICY "Staff actif gere club_settings"
ON public.club_settings FOR ALL TO authenticated
USING (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']))
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

-- Audit logs : insertion uniquement par staff actif (anti-forge)
DROP POLICY IF EXISTS "Users can insert audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Staff actif insere audit_logs" ON public.audit_logs;
CREATE POLICY "Staff actif insere audit_logs"
ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (public.is_active_staff(ARRAY['admin', 'secretaire', 'entraineur']));

-- ------------------------------------------------------------------------------
-- 3. DURCISSEMENT DE get_club_kpi_summary() (search_path + contrôle staff)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_club_kpi_summary'
  ) THEN
    REVOKE EXECUTE ON FUNCTION public.get_club_kpi_summary() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_club_kpi_summary() TO authenticated;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_club_kpi_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_actifs INT := 0;
  v_cartes_actives INT := 0;
  v_scans_jour INT := 0;
  v_decrochages INT := 0;
  v_revenus_mois NUMERIC := 0;
  v_depenses_mois NUMERIC := 0;
BEGIN
  IF NOT public.is_active_staff(ARRAY['admin', 'secretaire']) THEN
    RAISE EXCEPTION 'Accès refusé : rôle admin ou secrétaire actif requis.';
  END IF;

  SELECT COUNT(*) INTO v_total_actifs FROM public.athletes WHERE est_actif = true;
  SELECT COUNT(*) INTO v_cartes_actives FROM public.cartes_acces WHERE statut = 'ACTIVE';
  SELECT COUNT(DISTINCT athlete_id) INTO v_scans_jour FROM public.presences WHERE date_scan >= CURRENT_DATE;

  IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'v_athletes_decrochage') THEN
    SELECT COUNT(*) INTO v_decrochages FROM public.v_athletes_decrochage;
  END IF;

  SELECT COALESCE(SUM(montant_paye), 0) INTO v_revenus_mois
  FROM public.cotisations
  WHERE date_trunc('month', date_paiement) = date_trunc('month', NOW());

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'depenses'
  ) THEN
    SELECT COALESCE(SUM(montant), 0) INTO v_depenses_mois
    FROM public.depenses
    WHERE date_trunc('month', date_depense) = date_trunc('month', NOW());
  END IF;

  RETURN jsonb_build_object(
    'total_actifs', v_total_actifs,
    'cartes_actives', v_cartes_actives,
    'scans_jour', v_scans_jour,
    'decrochages_14j', v_decrochages,
    'revenus_mois', v_revenus_mois,
    'depenses_mois', v_depenses_mois,
    'solde_mois', v_revenus_mois - v_depenses_mois
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_club_kpi_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_club_kpi_summary() TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. VUES EN security_invoker = true (PostgreSQL 15+, respect RLS appelant)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'v_athletes_decrochage') THEN
    EXECUTE 'ALTER VIEW public.v_athletes_decrochage SET (security_invoker = true)';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'v_familles_fratries') THEN
    EXECUTE 'ALTER VIEW public.v_familles_fratries SET (security_invoker = true)';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. BUCKET PRIVÉ athlete-documents : S'assurer qu'il reste privé + MIME stricts
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'athlete-documents',
  'athlete-documents',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
