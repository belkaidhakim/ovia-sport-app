import React, { Suspense, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { toast } from 'react-hot-toast';
import { App as CapacitorApp } from '@capacitor/app';
import { isNativeAndroid } from './utils/nativeBridge';
import ClubProAppShell from './components/ClubProAppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import ProtectedRoute from './guards/ProtectedRoute';
import { lazyRetry } from './utils/lazyRetry';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { WRITE_ROLES, ALL_ADMIN_ROLES } from './config/constants';

// ─── Importeurs réutilisables (lazy + préchargement silencieux) ───────────
const pageImporters = {
  Dashboard:           () => import('./pages/Dashboard'),
  CoachDashboard:      () => import('./pages/CoachDashboard'),
  CoachesManagement:   () => import('./pages/CoachesManagement'),
  AthletesList:        () => import('./pages/AthletesList'),
  AthleteForm:         () => import('./pages/AthleteForm'),
  FinancialDashboard:  () => import('./pages/FinancialDashboard'),
  Scanner:             () => import('./pages/Scanner'),
  GroupsManagement:    () => import('./pages/GroupsManagement'),
  Schedule:            () => import('./pages/Schedule'),
  SportsTracking:      () => import('./pages/SportsTracking'),
  InsuranceManagement: () => import('./pages/InsuranceManagement'),
  AlertsCenter:        () => import('./pages/AlertsCenter'),
  ArchivesManagement:  () => import('./pages/ArchivesManagement'),
  UsersManagement:     () => import('./pages/UsersManagement'),
  AdminProfile:        () => import('./pages/AdminProfile'),
};

// ─── Lazy loading des pages ────────────────────────────────────────────────
// lazyRetry évite les erreurs de hash périmé après un déploiement
const Dashboard            = lazyRetry(pageImporters.Dashboard);
const CoachDashboard       = lazyRetry(pageImporters.CoachDashboard);
const CoachesManagement    = lazyRetry(pageImporters.CoachesManagement);
const AthletesList         = lazyRetry(pageImporters.AthletesList);
const AthleteForm          = lazyRetry(pageImporters.AthleteForm);
const FinancialDashboard   = lazyRetry(pageImporters.FinancialDashboard);
const Scanner              = lazyRetry(pageImporters.Scanner);
const Login                = lazyRetry(() => import('./pages/Login'));
const ResetPassword        = lazyRetry(() => import('./pages/ResetPassword'));
const UpdatePassword       = lazyRetry(() => import('./pages/UpdatePassword'));
const UsersManagement      = lazyRetry(pageImporters.UsersManagement);
const GroupsManagement     = lazyRetry(pageImporters.GroupsManagement);
const PublicRegistration   = lazyRetry(() => import('./pages/PublicRegistration'));
const LandingPage          = lazyRetry(() => import('./pages/LandingPage'));
const MemberPortal         = lazyRetry(() => import('./pages/MemberPortal'));
const Schedule             = lazyRetry(pageImporters.Schedule);
const SportsTracking       = lazyRetry(pageImporters.SportsTracking);
const InsuranceManagement  = lazyRetry(pageImporters.InsuranceManagement);
const ArchivesManagement   = lazyRetry(pageImporters.ArchivesManagement);
const AlertsCenter         = lazyRetry(pageImporters.AlertsCenter);
const AdminProfile         = lazyRetry(pageImporters.AdminProfile);
const NotFound             = lazyRetry(() => import('./pages/NotFound'));

// ─── Loader léger intégré (garde la barre Android & Sidebar visibles) ─────
function ContentLoader() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[55vh] gap-3 text-slate-400">
      <div className="w-8 h-8 rounded-full border-[3px] border-blue-500/25 border-t-blue-500 animate-spin" />
      <span className="text-xs font-semibold tracking-wide">Chargement du module…</span>
    </div>
  );
}

// ─── Layout admin PERSISTANT (ne démonte jamais l'AppShell entre 2 onglets)
function PersistentAdminShell() {
  const { session } = useAuth();

  // Préchargement silencieux en arrière-plan des modules principaux sur mobile/Android
  useEffect(() => {
    if (!session) return undefined;
    const priorityOrder = [
      pageImporters.AthletesList,
      pageImporters.Dashboard,
      pageImporters.FinancialDashboard,
      pageImporters.InsuranceManagement,
      pageImporters.AlertsCenter,
      pageImporters.GroupsManagement,
      pageImporters.Schedule,
      pageImporters.SportsTracking,
      pageImporters.Scanner,
    ];

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      // Précharge par petits lots sans saturer le CPU mobile
      const prefetchNext = (idx) => {
        if (cancelled || idx >= priorityOrder.length) return;
        Promise.resolve()
          .then(() => priorityOrder[idx]())
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setTimeout(() => prefetchNext(idx + 1), 180);
          });
      };
      prefetchNext(0);
    }, 900);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session]);

  return (
    <ProtectedRoute allowedRoles={ALL_ADMIN_ROLES}>
      <ClubProAppShell>
        <Suspense fallback={<ContentLoader />}>
          <Outlet />
        </Suspense>
      </ClubProAppShell>
    </ProtectedRoute>
  );
}

// ─── Garde de rôle interne pour une page dans le Shell persistant ─────────
function RoleGuard({ allowedRoles, children }) {
  return <ProtectedRoute allowedRoles={allowedRoles}>{children}</ProtectedRoute>;
}

// ─── Loader de Suspense ───────────────────────────────────────────────────
function PageLoader() {
  return (
    <div style={{
      display: 'flex',
      height: '100vh',
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'column',
      gap: '1rem',
      background: '#070d1e',
      color: 'rgba(255,255,255,0.6)',
    }}>
      <div style={{
        width: 36, height: 36,
        border: '3px solid rgba(37,99,235,0.3)',
        borderTopColor: '#2563eb',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── Gestion native du bouton Retour Android (Capacitor) ──────────────────
function AndroidBackButtonHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  const lastBackPressRef = useRef(0);
  const pathnameRef = useRef(location.pathname);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    if (!isNativeAndroid()) return undefined;

    let disposed = false;
    let listenerHandle = null;
    const setupListener = async () => {
      try {
        const handle = await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
          // 1. Si une modale avec bouton de fermeture est ouverte, la fermer d'abord
          const closeBtn = document.querySelector('[aria-label="Fermer"]');
          if (closeBtn instanceof HTMLElement) {
            closeBtn.click();
            return;
          }

          // 2. Si on n'est pas sur un écran racine, revenir en arrière dans l'historique React
          const rootPaths = ['/', '/dashboard', '/coach', '/login'];
          if (!rootPaths.includes(pathnameRef.current) && (canGoBack || window.history.length > 1)) {
            navigate(-1);
            return;
          }

          // 3. Double-appui pour quitter proprement l'application sur un écran racine
          const now = Date.now();
          if (now - lastBackPressRef.current < 2000) {
            CapacitorApp.exitApp();
          } else {
            lastBackPressRef.current = now;
            toast('Appuyez encore une fois pour quitter OVIA SPORT', {
              id: 'android-exit-hint',
              duration: 1800,
              icon: '⬅️',
            });
          }
        });
        if (disposed) {
          handle?.remove?.();
        } else {
          listenerHandle = handle;
        }
      } catch {
        // Ignore hors environnement Capacitor
      }
    };

    setupListener();

    return () => {
      disposed = true;
      if (listenerHandle && typeof listenerHandle.remove === 'function') {
        listenerHandle.remove();
      }
    };
  }, [navigate]);

  return null;
}

// ─── Routes de l'application ──────────────────────────────────────────────
function AppRoutes() {
  // Gestion des mises à jour PWA
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegistered: (r) => console.log('[PWA] Registered:', r),
    onRegisterError: (e) => console.warn('[PWA] Registration error:', e),
  });

  React.useEffect(() => {
    if (needRefresh) {
      toast(
        (t) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <span>🚀 Nouvelle version disponible !</span>
            <button
              className="btn btn-primary"
              onClick={() => { updateServiceWorker(true); toast.dismiss(t.id); }}
            >
              Mettre à jour
            </button>
          </div>
        ),
        { duration: Infinity, position: 'bottom-right' }
      );
    }
  }, [needRefresh, updateServiceWorker]);

  return (
    <Router>
      <AndroidBackButtonHandler />
      <Toaster
        position="top-center"
        containerStyle={{
          top: 'calc(0.75rem + env(safe-area-inset-top, 0px))',
        }}
        toastOptions={{
          style: {
            background: 'rgba(30, 41, 59, 0.9)',
            backdropFilter: 'blur(12px)',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '1rem',
            padding: '14px 18px',
            fontSize: '0.875rem',
          },
          success: { iconTheme: { primary: '#10b981', secondary: '#fff' } },
          error:   { iconTheme: { primary: '#f43f5e', secondary: '#fff' } },
        }}
      />

      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* ── Routes publiques sans layout ─────────────────────── */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/update-password" element={<UpdatePassword />} />
            <Route path="/admin" element={<Navigate to="/login" replace />} />

            {/* Portail public athlète */}
            <Route path="/espace-membre"   element={<MemberPortal />} />
            <Route path="/espace-adherent" element={<MemberPortal />} />
            <Route path="/adherent"        element={<MemberPortal />} />

            {/* Inscription publique (multi-alias) */}
            <Route path="/inscription"    element={<PublicRegistration />} />
            <Route path="/inscriptions"   element={<PublicRegistration />} />
            <Route path="/preinscription" element={<PublicRegistration />} />
            <Route path="/pre-inscription" element={<PublicRegistration />} />
            <Route path="/adhesion"       element={<PublicRegistration />} />

            {/* Scanner terrain (accès libre pour les agents) */}
            <Route path="/scanner" element={<Scanner />} />

            {/* ── Routes admin protégées avec AppShell PERSISTANT ──── */}
            <Route element={<PersistentAdminShell />}>
              <Route path="/dashboard" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><Dashboard /></RoleGuard>
              } />

              {/* Espace Entraîneur dédié */}
              <Route path="/coach" element={
                <RoleGuard allowedRoles={ALL_ADMIN_ROLES}><CoachDashboard /></RoleGuard>
              } />

              {/* Répertoire & Fiches Entraîneurs (Direction / Secrétariat) */}
              <Route path="/entraineurs" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><CoachesManagement /></RoleGuard>
              } />

              {/* Redirections vers onglet inscriptions */}
              <Route path="/inscriptions-en-attente" element={<Navigate to="/athletes?tab=inscriptions" replace />} />
              <Route path="/admin/inscriptions"      element={<Navigate to="/athletes?tab=inscriptions" replace />} />
              <Route path="/inscriptions-admin"      element={<Navigate to="/athletes?tab=inscriptions" replace />} />

              {/* Athlètes */}
              <Route path="/athletes" element={<AthletesList />} />
              <Route path="/athletes/new" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><AthleteForm /></RoleGuard>
              } />
              <Route path="/athletes/edit/:id" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><AthleteForm /></RoleGuard>
              } />
              <Route path="/athletes/:id" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><AthleteForm /></RoleGuard>
              } />

              {/* Suivi sportif */}
              <Route path="/performances" element={<SportsTracking />} />
              <Route path="/suivi-sportif" element={<Navigate to="/performances" replace />} />

              {/* Finances */}
              <Route path="/finances" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><FinancialDashboard /></RoleGuard>
              } />

              {/* Groupes */}
              <Route path="/groupes" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><GroupsManagement /></RoleGuard>
              } />

              {/* Assurances */}
              <Route path="/assurances" element={<InsuranceManagement />} />
              <Route path="/assurance" element={<Navigate to="/assurances" replace />} />

              {/* Archives */}
              <Route path="/archives" element={
                <RoleGuard allowedRoles={WRITE_ROLES}><ArchivesManagement /></RoleGuard>
              } />
              <Route path="/archive" element={<Navigate to="/archives" replace />} />

              {/* Planning */}
              <Route path="/planning" element={<Schedule />} />

              {/* Utilisateurs (admin uniquement) */}
              <Route path="/users" element={
                <RoleGuard allowedRoles={['admin']}><UsersManagement /></RoleGuard>
              } />

              {/* Centre d'alertes & notifications */}
              <Route path="/alertes" element={<AlertsCenter />} />

              {/* Profil & Sécurité administrateur */}
              <Route path="/profil" element={<AdminProfile />} />
            </Route>

            {/* Page 404 Personnalisée */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Router>
  );
}

// ─── Point d'entrée de l'application ─────────────────────────────────────
export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ThemeProvider>
  );
}
