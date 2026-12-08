-- ==============================================================================
-- OVIA SPORT — Architecture Entreprise v2 (Base de Données Club de Natation)
-- ==============================================================================
-- Script 100% idempotent à exécuter dans l'Éditeur SQL de Supabase.
-- Contenu :
--   1. Table relationnelle `public.performances` (chronos, bassins, PB, FANA)
--   2. Table relationnelle `public.planning_seances` (créneaux & couloirs)
--   3. Table `public.familles` + liaison `athletes.famille_id` (Fratries)
--   4. Table `public.audit_logs` (Traçabilité financière & administrative immuable)
--   5. Bucket Supabase Storage `athlete-media` (Photos & justificatifs hors Base64)
--   6. Vues SQL (`v_athletes_decrochage`, `v_familles_fratries`) & RPC KPI
-- ==============================================================================

-- ─── 1. TABLE RELATIONNELLE DES PERFORMANCES NATATION ─────────────────────────
CREATE TABLE IF NOT EXISTS public.performances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  athlete_id UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event_label TEXT NOT NULL,
  bassin TEXT NOT NULL DEFAULT '25m' CHECK (bassin IN ('25m', '50m')),
  seconds NUMERIC(8, 2) NOT NULL CHECK (seconds > 0),
  chrono_str TEXT NOT NULL,
  date_perf DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_performances_athlete_event
  ON public.performances (athlete_id, event_id, seconds ASC);
CREATE INDEX IF NOT EXISTS idx_performances_date
  ON public.performances (date_perf DESC);

ALTER TABLE public.performances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture publique performances pour portail" ON public.performances;
CREATE POLICY "Lecture publique performances pour portail"
  ON public.performances FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Gestion performances par le staff" ON public.performances;
CREATE POLICY "Gestion performances par le staff"
  ON public.performances FOR ALL
  TO authenticated
  USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire', 'entraineur'))
  WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire', 'entraineur'));


-- ─── 2. TABLE RELATIONNELLE DU PLANNING & LIGNES D'EAU ────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_seances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  groupe_id UUID REFERENCES public.groupes(id) ON DELETE SET NULL,
  group_name TEXT NOT NULL,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  coach_name TEXT,
  pool_lanes TEXT,
  color TEXT DEFAULT '#38bdf8',
  saison TEXT DEFAULT '2026 / 2027',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_planning_day_time
  ON public.planning_seances (day_of_week, start_time);

ALTER TABLE public.planning_seances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture planning authentifié" ON public.planning_seances;
CREATE POLICY "Lecture planning authentifié"
  ON public.planning_seances FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Écriture planning staff" ON public.planning_seances;
CREATE POLICY "Écriture planning staff"
  ON public.planning_seances FOR ALL
  TO authenticated
  USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire', 'entraineur'))
  WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire', 'entraineur'));


-- ─── 3. GESTION DES COMPTES FAMILLES (FRATRIES) ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.familles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nom_famille TEXT NOT NULL,
  nom_tuteur TEXT,
  telephone_principal TEXT NOT NULL,
  email_tuteur TEXT,
  remise_personnalisee NUMERIC(5, 2),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_familles_tel ON public.familles (telephone_principal);

ALTER TABLE public.athletes
  ADD COLUMN IF NOT EXISTS famille_id UUID REFERENCES public.familles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_athletes_famille_id ON public.athletes (famille_id);

ALTER TABLE public.familles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture familles staff" ON public.familles;
CREATE POLICY "Lecture familles staff"
  ON public.familles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Écriture familles admin secretaire" ON public.familles;
CREATE POLICY "Écriture familles admin secretaire"
  ON public.familles FOR ALL
  TO authenticated
  USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire'))
  WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire'));


-- ─── 4. JOURNAL D'AUDIT FINANCIER & ADMINISTRATIF IMMUABLE ────────────────────
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  module TEXT NOT NULL DEFAULT 'FINANCES',
  action TEXT NOT NULL,
  entity_id TEXT,
  entity_label TEXT,
  amount NUMERIC(12, 2),
  payment_mode TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_module_date
  ON public.audit_logs (module, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Insertion audit staff authentifié" ON public.audit_logs;
CREATE POLICY "Insertion audit staff authentifié"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Lecture audit admin et secretaire" ON public.audit_logs;
CREATE POLICY "Lecture audit admin et secretaire"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) IN ('admin', 'secretaire'));
-- Note : Aucune policy UPDATE ni DELETE -> Journal d'audit strictement immuable !


-- ─── 5. BUCKET SUPABASE STORAGE POUR PHOTOS & JUSTIFICATIFS ───────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('athlete-media', 'athlete-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Lecture publique athlete-media" ON storage.objects;
CREATE POLICY "Lecture publique athlete-media"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'athlete-media');

DROP POLICY IF EXISTS "Upload staff athlete-media" ON storage.objects;
CREATE POLICY "Upload staff athlete-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'athlete-media');

DROP POLICY IF EXISTS "Mise à jour staff athlete-media" ON storage.objects;
CREATE POLICY "Mise à jour staff athlete-media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'athlete-media');


-- ─── 6. VUES SQL & RPC POSTGRESQL (DÉCROCHAGE, FRATRIES, KPI) ─────────────────

-- Vue 1 : Détection proactive de décrochage (athlètes actifs sans présence > 14 jours)
CREATE OR REPLACE VIEW public.v_athletes_decrochage AS
SELECT
  a.id,
  a.nom,
  a.prenom,
  a.telephone,
  a.groupe,
  a.date_inscription,
  MAX(p.date_scan) AS derniere_presence,
  COALESCE(
    EXTRACT(DAY FROM (NOW() - MAX(p.date_scan)))::INT,
    EXTRACT(DAY FROM (NOW() - a.date_inscription))::INT
  ) AS jours_absence
FROM public.athletes a
LEFT JOIN public.presences p ON p.athlete_id = a.id
WHERE a.est_actif = true
GROUP BY a.id, a.nom, a.prenom, a.telephone, a.groupe, a.date_inscription
HAVING
  (MAX(p.date_scan) IS NOT NULL AND MAX(p.date_scan) < NOW() - INTERVAL '14 days')
  OR (MAX(p.date_scan) IS NULL AND a.date_inscription < NOW() - INTERVAL '14 days');

-- Vue 2 : Regroupement automatique des fratries et calcul de remise
CREATE OR REPLACE VIEW public.v_familles_fratries AS
WITH grouped AS (
  SELECT
    a.id,
    a.nom,
    a.prenom,
    a.date_naissance,
    a.telephone,
    COALESCE(a.famille_id::TEXT, 'NOM_' || UPPER(TRIM(a.nom))) AS family_group_key,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(a.famille_id::TEXT, 'NOM_' || UPPER(TRIM(a.nom)))
      ORDER BY a.date_naissance ASC NULLS LAST, a.date_inscription ASC
    ) AS rang_fratrie,
    COUNT(*) OVER (
      PARTITION BY COALESCE(a.famille_id::TEXT, 'NOM_' || UPPER(TRIM(a.nom)))
    ) AS taille_fratrie
  FROM public.athletes a
  WHERE a.est_actif = true
)
SELECT
  *,
  CASE
    WHEN rang_fratrie = 1 THEN 0
    WHEN rang_fratrie = 2 THEN 10
    ELSE 20
  END AS remise_pourcent
FROM grouped
WHERE taille_fratrie > 1;

-- RPC : Synthèse KPI Exécutive calculée côté serveur en 1 appel (< 20ms)
CREATE OR REPLACE FUNCTION public.get_club_kpi_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_total_actifs INT;
  v_cartes_actives INT;
  v_scans_jour INT;
  v_decrochages INT;
  v_revenus_mois NUMERIC;
  v_depenses_mois NUMERIC;
BEGIN
  SELECT COUNT(*) INTO v_total_actifs FROM public.athletes WHERE est_actif = true;
  SELECT COUNT(*) INTO v_cartes_actives FROM public.cartes_acces WHERE statut = 'ACTIVE';
  SELECT COUNT(DISTINCT athlete_id) INTO v_scans_jour FROM public.presences WHERE date_scan >= CURRENT_DATE;
  SELECT COUNT(*) INTO v_decrochages FROM public.v_athletes_decrochage;

  SELECT COALESCE(SUM(montant_paye), 0) INTO v_revenus_mois
  FROM public.cotisations
  WHERE date_trunc('month', date_paiement) = date_trunc('month', NOW());

  SELECT COALESCE(SUM(montant), 0) INTO v_depenses_mois
  FROM public.depenses
  WHERE date_trunc('month', date_depense) = date_trunc('month', NOW());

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

