-- ==============================================================================
-- OVIA SPORT — Migration v5 : Verrouillage Inscription Staff & Durcissement RLS
-- ==============================================================================
-- À exécuter dans Supabase : Dashboard -> SQL Editor -> New Query -> Run
-- 100% idempotent : protège contre toute création de compte staff non autorisée,
-- même en appel direct sur l'API Supabase Auth.
-- ==============================================================================

-- 1. Colonnes de statut actif/suspendu sur public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS statut TEXT DEFAULT 'SUSPENDUE';

-- Préserve les comptes existants qui avaient déjà is_active NULL -> true (sauf inactifs explicites)
UPDATE public.profiles
SET
  is_active = CASE WHEN role = 'inactif' OR statut = 'SUSPENDUE' THEN false ELSE COALESCE(is_active, true) END,
  statut = CASE WHEN COALESCE(is_active, true) = false OR role = 'inactif' OR statut = 'SUSPENDUE' THEN 'SUSPENDUE' ELSE 'ACTIVE' END
WHERE is_active IS NULL OR statut IS NULL;

-- 2. Fonction helper de rôle actif (retourne NULL si compte suspendu ou en attente)
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND COALESCE(is_active, false) = true
    AND COALESCE(statut, 'SUSPENDUE') <> 'SUSPENDUE'
    AND role IN ('admin', 'secretaire', 'entraineur');
$$;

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
      AND COALESCE(p.is_active, false) = true
      AND COALESCE(p.statut, 'SUSPENDUE') <> 'SUSPENDUE'
  );
$$;

-- 3. Trigger sécurisé à l'inscription Auth :
--    Toute nouvelle inscription créée après l'admin initial est BLOQUÉE par défaut
--    (is_active = false, statut = 'SUSPENDUE') jusqu'à validation par un Admin
--    via UsersManagement ou Supabase Dashboard.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  has_any_active_admin BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'admin'
      AND COALESCE(is_active, true) = true
      AND COALESCE(statut, 'ACTIVE') <> 'SUSPENDUE'
  ) INTO has_any_active_admin;

  INSERT INTO public.profiles (id, email, role, is_active, statut)
  VALUES (
    NEW.id,
    NEW.email,
    CASE WHEN has_any_active_admin THEN 'entraineur' ELSE 'admin' END,
    CASE WHEN has_any_active_admin THEN false ELSE true END,
    CASE WHEN has_any_active_admin THEN 'SUSPENDUE' ELSE 'ACTIVE' END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Verrouillage RLS strict sur public.profiles (anti-escalade de privilèges)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT
USING (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT
USING (public.is_active_staff(ARRAY['admin']));

DROP POLICY IF EXISTS "Admins can insert profiles" ON public.profiles;
CREATE POLICY "Admins can insert profiles"
ON public.profiles FOR INSERT
WITH CHECK (public.is_active_staff(ARRAY['admin']));

DROP POLICY IF EXISTS "Admins can update roles" ON public.profiles;
CREATE POLICY "Admins can update roles"
ON public.profiles FOR UPDATE
USING (public.is_active_staff(ARRAY['admin']))
WITH CHECK (public.is_active_staff(ARRAY['admin']));

DROP POLICY IF EXISTS "Admins can delete profiles" ON public.profiles;
CREATE POLICY "Admins can delete profiles"
ON public.profiles FOR DELETE
USING (public.is_active_staff(ARRAY['admin']));
