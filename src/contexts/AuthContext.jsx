/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../supabaseClient';
import { STORAGE_KEYS } from '../config/constants';
import { fetchAndValidateStaffProfile } from '../services/auth.service';
import { clearAthletesMemoryCache } from '../hooks/useAthletes';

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
  const roleFetchRef = useRef({ userId: null, promise: null });

  useEffect(() => {
    let mounted = true;

    // Affiche une option de contournement si le boot réseau dépasse 5 secondes
    const slowTimer = setTimeout(() => {
      if (mounted) setShowOfflineHint(true);
    }, 5000);

    const resolveRole = (userId) => {
      if (roleFetchRef.current.userId === userId && roleFetchRef.current.promise) {
        return roleFetchRef.current.promise;
      }
      const p = fetchUserRole(userId).finally(() => {
        if (roleFetchRef.current.promise === p) {
          roleFetchRef.current = { userId: null, promise: null };
        }
      });
      roleFetchRef.current = { userId, promise: p };
      return p;
    };

    async function getSession() {
      try {
        const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) {
          console.warn('[AuthContext] getSession error:', sessionError.message);
        }

        if (mounted) {
          setSession(currentSession);
          setUser(currentSession?.user ?? null);
          if (currentSession?.user) {
            await resolveRole(currentSession.user.id);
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
      (_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        if (nextSession?.user) {
          // Diffère l'appel PostgREST hors du callback interne Supabase Auth (anti-deadlock v2)
          const uid = nextSession.user.id;
          setTimeout(() => {
            if (mounted) resolveRole(uid);
          }, 0);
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

  const activeUserIdRef = useRef(null);

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user?.id]);

  async function fetchUserRole(userId) {
    try {
      const check = await fetchAndValidateStaffProfile(userId);
      if (activeUserIdRef.current && activeUserIdRef.current !== userId) {
        return;
      }
      if (!check.valid) {
        setRole(null);
        setUser(null);
        setSession(null);
        if (check.reason === 'suspended') {
          toast.error("Accès bloqué : votre compte est en attente d'activation ou suspendu par l'administrateur.", {
            id: 'auth-blocked-toast',
          });
        } else if (check.reason === 'invalid_role') {
          toast.error('Accès refusé : aucun rôle staff valide attribué à ce compte.', {
            id: 'auth-blocked-toast',
          });
        }
        const { error: outErr } = await supabase.auth.signOut().catch((e) => ({ error: e }));
        if (outErr) console.warn('[AuthContext] signOut warning:', outErr);
        return;
      }
      setRole(check.role);
    } catch (err) {
      console.error('[AuthContext] Erreur fetchUserRole:', err);
      setRole(null);
      setUser(null);
      setSession(null);
    } finally {
      setLoading(false);
    }
  }

  const signOut = useCallback(async () => {
    setRole(null);
    setUser(null);
    setSession(null);
    clearAthletesMemoryCache();
    try {
      const keysToClear = [
        STORAGE_KEYS.CACHED_ATHLETES,
        'ovia_assurances_data',
        'local_inscriptions_backup',
        'ovia_financial_audit_logs_v1',
        'scb_weekly_schedule',
        'scb_club_pricing',
      ];
      keysToClear.forEach((k) => localStorage.removeItem(k));
      if (typeof window !== 'undefined' && 'caches' in window) {
        caches.delete('supabase-cache').catch(() => {});
      }
    } catch {
      // ignore
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) console.warn('[AuthContext] signOut error:', error.message);
    } catch (err) {
      console.warn('[AuthContext] signOut exception:', err?.message || err);
    }
  }, []);

  const value = useMemo(() => ({
    session,
    user,
    role,
    loading,
    signOut,
    /** Vérifie si l'utilisateur possède un des rôles donnés */
    hasRole: (roles) => Array.isArray(roles) ? roles.includes(role) : role === roles,
  }), [session, user, role, loading, signOut]);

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
