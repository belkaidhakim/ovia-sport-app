-- Create profiles table
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT NOT NULL,
  role TEXT CHECK (role IN ('admin', 'secretaire', 'entraineur')) DEFAULT 'entraineur',
  is_active BOOLEAN DEFAULT false,
  statut TEXT DEFAULT 'SUSPENDUE',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Turn on RLS for profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own profile
CREATE POLICY "Users can view their own profile" 
ON public.profiles FOR SELECT 
USING (auth.uid() = id);

-- Trigger to automatically create a profile when a new user signs up
-- Par sécurité, tout nouveau compte créé après l'administrateur initial est bloqué
-- par défaut (is_active = false, statut = 'SUSPENDUE') jusqu'à validation par l'Admin.
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS TRIGGER AS $$
DECLARE
  has_any_admin BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE role = 'admin' AND COALESCE(is_active, true) = true
  ) INTO has_any_admin;

  INSERT INTO public.profiles (id, email, role, is_active, statut)
  VALUES (
    NEW.id,
    NEW.email,
    CASE WHEN has_any_admin THEN 'entraineur' ELSE 'admin' END,
    CASE WHEN has_any_admin THEN false ELSE true END,
    CASE WHEN has_any_admin THEN 'SUSPENDUE' ELSE 'ACTIVE' END
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
