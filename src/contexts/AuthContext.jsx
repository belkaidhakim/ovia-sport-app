/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../supabaseClient';
import { ROLES, STORAGE_KEYS } from '../config/constants';

const AuthContext = createContext({});

function BootSplash({ showOfflineHint, onBypass }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(ellipse 80% 50% at 50% 0%, #0c2340 0%, #070d17 70%, #030712 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1.25rem',
        padding: '1.5rem',
        color: '#f8fafc',
        fontFamily: "'Outfit', 'Inter', sans-serif",
      }}
    >
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img
          src="/logo.jpg"
          alt="OVIA SPORT"
          style={{
            width: '74px',
            height: '74px',
            borderRadius: '50%',
            border: '2px solid rgba(56, 189, 248, 0.5)',
            objectFit: 'cover',
            boxShadow: '0 0 30px rgba(14, 165, 233, 0.3)',
          }}
        />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '1.15rem', fontWeight: 900, letterSpacing: '0.12em' }}>OVIA SPORT</div>
        <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, letterSpacing: '0.14em', marginTop: '2px' }}>
          AQUATIC CLUB ERP
        </div>
      </div>
      <div
        style={{
          width: '32px',
          height: '32px',
          border: '3px solid rgba(56, 189, 248, 0.25)',
          borderTopColor: '#38bdf8',
          borderRadius: '50%',
          animation: 'oviaBootSpin 0.8s linear infinite',
        }}
      />
      {showOfflineHint && (
        <div style={{ textAlign: 'center', maxWidth: '300px', marginTop: '0.5rem' }}>
          <p style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.75rem' }}>
            Connexion lente ou réseau indisponible. Vous pouvez continuer en mode hors-ligne.
          </p>
          <button
            type="button"
            onClick={onBypass}
            style={{
              padding: '0.6rem 1.25rem',
              borderRadius: '12px',
              background: '#0ea5e9',
              color: '#fff',
              fontWeight: 800,
              fontSize: '0.8rem',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Continuer maintenant
          </button>
        </div>
      )}
      <style>{`@keyframes oviaBootSpin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null); // 'admin', 'secretaire', 'entraineur'
  const [loading, setLoading] = useState(true);
  const [showOfflineHint, setShowOfflineHint] = useState(false);

  useEffect(() => {
    let mounted = true;

    // Affiche une option de contournement si le boot réseau dépasse 5 secondes
    const slowTimer = setTimeout(() => {
      if (mounted) setShowOfflineHint(true);
    }, 5000);

    async function getSession() {
      try {
        const { data: { session: currentSession } } = await supabase.auth.getSession();

        if (mounted) {
          setSession(currentSession);
          setUser(currentSession?.user ?? null);
          if (currentSession?.user) {
            await fetchUserRole(currentSession.user.id);
          } else {
            setLoading(false);
          }
        }
      } catch (err) {
        console.warn('[AuthContext] getSession error:', err);
        if (mounted) setLoading(false);
      }
    }

    getSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        if (nextSession?.user) {
          await fetchUserRole(nextSession.user.id);
        } else {
          setRole(null);
          setLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      clearTimeout(slowTimer);
      subscription.unsubscribe();
    };
  }, []);

  async function fetchUserRole(userId) {
    try {
      // Récupération du rôle + vérification du statut actif/suspendu (avec repli si colonne absente)
      let profileData = null;
      let profileError = null;

      const fullRes = await supabase
        .from('profiles')
        .select('role, is_active, statut')
        .eq('id', userId)
        .single();

      if (fullRes.error && (fullRes.error.code === '42703' || fullRes.error.message?.includes('column'))) {
        const fallbackRes = await supabase
          .from('profiles')
          .select('role')
          .eq('id', userId)
          .single();
        profileData = fallbackRes.data;
        profileError = fallbackRes.error;
      } else {
        profileData = fullRes.data;
        profileError = fullRes.error;
      }

      if (profileError || !profileData) {
        console.error('[AuthContext] Profil utilisateur introuvable:', profileError?.message);
        setRole(null);
        setUser(null);
        setSession(null);
        await supabase.auth.signOut().catch(() => {});
        return;
      }

      // Blocage effectif des comptes suspendus ou non activés par l'administrateur
      const isSuspended =
        profileData.is_active === false ||
        profileData.statut === 'SUSPENDUE' ||
        profileData.role === 'inactif';

      if (isSuspended) {
        console.warn('[AuthContext] Compte staff suspendu ou en attente — déconnexion forcée.');
        setRole(null);
        setUser(null);
        setSession(null);
        toast.error("Accès bloqué : votre compte est en attente d'activation ou suspendu par l'administrateur.");
        await supabase.auth.signOut().catch(() => {});
        return;
      }

      const knownRoles = Object.values(ROLES);
      const userRole = profileData?.role;
      if (!knownRoles.includes(userRole)) {
        console.warn('[AuthContext] Rôle non autorisé — déconnexion forcée.');
        setRole(null);
        setUser(null);
        setSession(null);
        toast.error("Accès refusé : aucun rôle staff valide attribué à ce compte.");
        await supabase.auth.signOut().catch(() => {});
        return;
      }
      setRole(userRole);
    } catch (err) {
      console.error('[AuthContext] Erreur fetchUserRole:', err);
      setRole(null);
      setUser(null);
      setSession(null);
    } finally {
      setLoading(false);
    }
  }

  const signOut = async () => {
    setRole(null);
    setUser(null);
    setSession(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.CACHED_ATHLETES);
      if (typeof window !== 'undefined' && 'caches' in window) {
        caches.delete('supabase-cache').catch(() => {});
      }
    } catch {
      // ignore
    }
    await supabase.auth.signOut();
  };

  const value = {
    session,
    user,
    role,
    loading,
    signOut,
    /** Vérifie si l'utilisateur possède un des rôles donnés */
    hasRole: (roles) => Array.isArray(roles) ? roles.includes(role) : role === roles,
  };

  return (
    <AuthContext.Provider value={value}>
      {loading ? (
        <BootSplash
          showOfflineHint={showOfflineHint}
          onBypass={() => setLoading(false)}
        />
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
