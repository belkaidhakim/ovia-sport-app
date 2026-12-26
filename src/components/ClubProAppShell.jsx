/**
 * =====================================================
 * OVIA SPORT — ClubProAppShell (Executive SaaS Layout)
 * =====================================================
 * Wrapper principal de l'interface admin :
 * - Sidebar rétractable (Mode étendu w-64 / Mode icônes w-20)
 * - Topbar avec Spotlight Universel (Ctrl + K) & Popover d'Alertes
 * - Bottom Tab Bar native sur mobile (Terrain / Bord de bassin)
 * - Tiroir latéral rapide AthleteQuickDrawer
 */

import React, { useState, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  ShieldCheck,
  Waves,
  QrCode,
  Timer,
  CreditCard,
  Settings,
  Bell,
  Search,
  Calendar,
  LogOut,
  X,
  Menu,
  Archive,
  UserCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  WifiOff,
  Sun,
  Moon,
  ChevronDown,
} from "lucide-react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import ConfirmModal from "./ConfirmModal";
import AthleteQuickDrawer from "./layout/AthleteQuickDrawer";
import CommandPaletteModal from "./layout/CommandPaletteModal";
import PullToRefresh from "./layout/PullToRefresh";
import { hapticTap } from "../utils/nativeBridge";
import {
  ROLE_LABELS,
  CURRENT_SEASON,
  CLUB_NAME,
  CLUB_SUBTITLE,
  SIDEBAR_REFRESH_INTERVAL,
  APP_EVENTS,
} from "../config/constants";
import { fetchSidebarCounts } from "../services/athletes.service";

export default function ClubProAppShell({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const avatarMenuRef = useRef(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("ovia_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [counts, setCounts] = useState({ athletes: 0, inscriptions: 0, pendingCotis: 0 });
  const [pendingNotifications, setPendingNotifications] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const notifRef = useRef(null);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ovia_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  // ── Charger les compteurs sidebar (pause polling quand onglet masqué)
  useEffect(() => {
    let active = true;
    const loadCounts = async () => {
      try {
        const data = await fetchSidebarCounts();
        if (!active) return;
        setCounts(data);
        setPendingNotifications(role === "entraineur" ? false : (data.inscriptions > 0 || data.pendingCotis > 0));
      } catch (e) {
        console.warn("[AppShell] Counts fetch warning:", e);
      }
    };
    const onTick = () => {
      if (document.visibilityState === "visible") loadCounts();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") loadCounts();
    };
    loadCounts();
    const interval = setInterval(onTick, SIDEBAR_REFRESH_INTERVAL);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(APP_EVENTS.INSCRIPTIONS_UPDATED, loadCounts);
    window.addEventListener(APP_EVENTS.ATHLETES_UPDATED, loadCounts);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(APP_EVENTS.INSCRIPTIONS_UPDATED, loadCounts);
      window.removeEventListener(APP_EVENTS.ATHLETES_UPDATED, loadCounts);
    };
  }, [role]);

  // ── Raccourci Ctrl+K → ouverture Palette Spotlight ────────────────
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Fermer menus au changement de route ou clic extérieur ─────────
  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifPopoverOpen(false);
    setAvatarMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!notifPopoverOpen && !avatarMenuOpen) return;
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifPopoverOpen(false);
      }
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
        setAvatarMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [notifPopoverOpen, avatarMenuOpen]);

  // ── Lien actif ────────────────────────────────────────────────────
  const getActiveMenuId = () => {
    const path = location.pathname;
    const search = location.search;
    if (path === "/dashboard") return "dashboard";
    if (path === "/coach") return "coach";
    if (path === "/entraineurs") return "entraineurs";
    if (path === "/scanner") return "smart-access";
    if (path.startsWith("/athletes")) {
      if (search.includes("tab=inscriptions")) return "inscriptions";
      return "membres";
    }
    if (path === "/assurances") return "assurances";
    if (path === "/groupes") return "groupes";
    if (path === "/performances" || path === "/suivi-sportif") return "chronos";
    if (path === "/finances") return "cotisations";
    if (path === "/planning") return "planning";
    if (path === "/archives") return "archives";
    if (path === "/profil") return "profil";
    if (path === "/users") return "parametres";
    return "";
  };

  const activeMenu = getActiveMenuId();

  const isEntraineur = role === "entraineur";
  const isAdmin = role === "admin";

  // ── Définition du menu selon le rôle ──────────────────────────────
  const navigation = [
    {
      section: "PILOTAGE",
      items: [
        ...(isEntraineur ? [{ id: "coach", label: "Espace Entraîneur", icon: Waves, path: "/coach", badge: null }] : []),
        ...(!isEntraineur ? [{ id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, path: "/dashboard", badge: null }] : []),
        { id: "smart-access", label: "Smart Access (Scan)", icon: QrCode, path: "/scanner", badge: "Live" },
      ],
    },
    {
      section: "ACADÉMIE & MEMBRES",
      items: [
        { id: "membres", label: "Annuaire Athlètes", icon: Users, path: "/athletes", badge: counts.athletes ? String(counts.athletes) : null },
        ...(!isEntraineur ? [{ id: "inscriptions", label: "Demandes en ligne", icon: UserPlus, path: "/athletes?tab=inscriptions", badge: counts.inscriptions > 0 ? String(counts.inscriptions) : null, badgeHighlight: counts.inscriptions > 0 }] : []),
        ...(!isEntraineur ? [{ id: "assurances", label: "Médical & Assurances", icon: ShieldCheck, path: "/assurances", badge: null }] : []),
      ],
    },
    {
      section: "TECHNIQUE & BASSIN",
      items: [
        ...(!isEntraineur ? [{ id: "entraineurs", label: "Équipe Entraîneurs", icon: UserCheck, path: "/entraineurs", badge: null }] : []),
        ...(!isEntraineur ? [{ id: "groupes", label: "Groupes & Couloirs", icon: Waves, path: "/groupes", badge: null }] : []),
        { id: "chronos", label: "Chronos & Perfs", icon: Timer, path: "/performances", badge: null },
        { id: "planning", label: "Planning & Bassin", icon: Calendar, path: "/planning", badge: null },
        ...(isEntraineur ? [{ id: "alertes", label: "Alertes Terrain", icon: Bell, path: "/alertes", badge: null }] : []),
      ],
    },
    ...(!isEntraineur ? [{
      section: "FINANCES",
      items: [
        { id: "cotisations", label: "Cotisations & Caisse", icon: CreditCard, path: "/finances", badge: counts.pendingCotis > 0 ? `${counts.pendingCotis} att.` : null },
      ],
    }] : []),
    {
      section: "ADMINISTRATION",
      items: [
        ...(!isEntraineur ? [{ id: "archives", label: "Archives", icon: Archive, path: "/archives", badge: null }] : []),
        { id: "profil", label: "Mon Profil", icon: UserCheck, path: "/profil", badge: null },
        ...(isAdmin ? [{ id: "parametres", label: "Configuration Club", icon: Settings, path: "/users", badge: null }] : []),
      ],
    },
  ];

  // ── Infos utilisateur ─────────────────────────────────────────────
  const displayName = user?.email?.split("@")[0] || "Direction Sportive";
  const displayRole = ROLE_LABELS[role] || "Direction Sportive";
  const initials = displayName.slice(0, 2).toUpperCase();
  const totalAlertCount = (counts.inscriptions || 0) + (counts.pendingCotis || 0);

  const handleSignOut = () => {
    setShowSignOutModal(true);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex font-sans text-slate-900 dark:text-slate-100 transition-colors">

      {/* ── Overlay mobile ─────────────────────────────────────── */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 z-40 lg:hidden backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ══════════════════════════════════════════════════════════
          SIDEBAR (Rétractable sur Desktop w-64 <-> w-20)
      ══════════════════════════════════════════════════════════ */}
      <aside
        className={`fixed lg:sticky top-0 bottom-0 lg:h-screen left-0 z-50 safe-top safe-bottom ${
          sidebarCollapsed ? "lg:w-[72px]" : "lg:w-60"
        } w-64 bg-white dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 flex flex-col shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 select-none transform transition-all duration-200 ease-smooth ${
          mobileMenuOpen ? "translate-x-0 shadow-elevated" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Logo & Bouton Réduire */}
        <div className={`h-16 ${sidebarCollapsed ? "px-3 justify-center" : "px-4 justify-between"} flex items-center border-b border-slate-100 dark:border-slate-800/80`}>
          <Link
            to={isEntraineur ? "/coach" : "/dashboard"}
            className="flex items-center gap-2.5 no-underline min-w-0"
            title={`${CLUB_NAME} · ${CLUB_SUBTITLE}`}
          >
            <img
              src="/logo.jpg"
              alt={`Logo ${CLUB_NAME}`}
              className="w-8 h-8 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-xs"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-display font-extrabold text-slate-900 dark:text-white text-sm tracking-tight block leading-none truncate">
                  {CLUB_NAME}
                </span>
                <span className="text-[10px] text-aqua-600 dark:text-aqua-400 font-semibold uppercase tracking-wider truncate block mt-0.5">
                  {CLUB_SUBTITLE}
                </span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={toggleSidebarCollapse}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0 border-0 bg-transparent"
            title={sidebarCollapsed ? "Déployer le menu latéral" : "Réduire le menu en mode icônes"}
            aria-label="Basculer la largeur du menu"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>

          <button
            className="lg:hidden p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer border-0 bg-transparent"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fermer le menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Saison active */}
        {!sidebarCollapsed ? (
          <div className="px-3 py-3 border-b border-slate-100 dark:border-slate-800/70">
            <div className="bg-slate-50 dark:bg-slate-900/90 rounded-xl px-3 py-2 flex items-center justify-between border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-aqua-600 dark:text-aqua-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-semibold mb-0">Saison Active</p>
                  <p className="text-xs font-bold text-slate-900 dark:text-white tracking-tight tabular-nums mb-0">{CURRENT_SEASON}</p>
                </div>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Saison en cours" />
            </div>
          </div>
        ) : (
          <div className="py-3 border-b border-slate-100 dark:border-slate-800/70 flex justify-center" title={`Saison Active : ${CURRENT_SEASON}`}>
            <div className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center relative">
              <Calendar className="w-4 h-4 text-aqua-600 dark:text-aqua-400" />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 absolute top-1.5 right-1.5" />
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 px-2.5 py-4 space-y-5 overflow-y-auto" aria-label="Navigation principale">
          {navigation.map((group) => (
            <div key={group.section}>
              {!sidebarCollapsed && (
                <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.section}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeMenu === item.id;
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      title={sidebarCollapsed ? `${item.label}${item.badge ? ` (${item.badge})` : ""}` : undefined}
                      aria-current={isActive ? "page" : undefined}
                      className={`w-full flex items-center ${
                        sidebarCollapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                      } rounded-xl text-[13px] font-medium transition-all no-underline relative ${
                        isActive
                          ? "bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300 font-semibold"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100"
                      }`}
                    >
                      {isActive && !sidebarCollapsed && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-primary-600 dark:bg-primary-400" aria-hidden="true" />
                      )}
                      <div className="flex items-center gap-2.5 min-w-0">
                        {Icon && (
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? "text-primary-600 dark:text-primary-400" : "text-slate-400 dark:text-slate-500"
                            }`}
                          />
                        )}
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </div>
                      {!sidebarCollapsed && Boolean(item.badge) && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold tabular-nums shrink-0 ${
                            item.badgeHighlight
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                              : isActive
                              ? "bg-primary-600 text-white"
                              : item.badge === "Live"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/25"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {sidebarCollapsed && item.badge && item.badge !== "Live" && (
                        <span className="w-2 h-2 rounded-full bg-primary-600 dark:bg-primary-400 absolute top-1.5 right-1.5" />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Profil admin */}
        <div className={`p-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center ${sidebarCollapsed ? "flex-col gap-2" : "justify-between gap-2"}`}>
          <Link
            to="/profil"
            className="flex items-center gap-2.5 min-w-0 hover:opacity-85 transition group no-underline"
            title={`Mon Profil (${displayName})`}
          >
            <div className="w-8 h-8 rounded-full bg-primary-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
              {initials}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate leading-none mb-0">{displayName}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5 mb-0">{displayRole}</p>
              </div>
            )}
          </Link>
          <button
            onClick={handleSignOut}
            title="Se déconnecter"
            aria-label="Se déconnecter"
            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer border-0 bg-transparent shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* ══════════════════════════════════════════════════════════
          ZONE CENTRALE (TOPBAR + CONTENU + BOTTOM BAR MOBILE)
      ══════════════════════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-clip">

        {/* Topbar Exécutive Allégée (Mobile Material 3 & Desktop) */}
        <header className="safe-top bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20 shadow-xs">
          <div className="h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
              {/* Burger mobile (accès aux modules secondaires) */}
              <button
                className="lg:hidden min-w-[42px] min-h-[42px] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer shrink-0 border-0 bg-transparent"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Ouvrir le menu de navigation"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Marque compacte visible uniquement sur mobile */}
              <Link
                to={isEntraineur ? "/coach" : "/dashboard"}
                className="sm:hidden flex items-center gap-2 no-underline min-w-0"
              >
                <img
                  src="/logo.jpg"
                  alt={CLUB_NAME}
                  className="w-7 h-7 rounded-lg object-cover border border-cyan-500/40 bg-white shrink-0"
                />
                <span className="font-black text-sm tracking-wide text-slate-900 dark:text-white truncate">
                  OVIA <span className="text-cyan-600 dark:text-cyan-400">SPORT</span>
                </span>
              </Link>

              {/* Recherche Desktop (avec Ctrl+K masqué sur mobile) */}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="hidden sm:flex items-center justify-between flex-1 min-w-0 max-w-md px-3 py-2 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500/40 rounded-xl text-xs text-slate-500 dark:text-slate-400 transition cursor-pointer group"
                title="Rechercher un athlète ou une action"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0" />
                  <span className="truncate">Rechercher athlète ou action…</span>
                </span>
                <kbd className="hidden lg:inline-block text-[10px] font-bold text-slate-400 bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 shrink-0">
                  Ctrl K
                </kbd>
              </button>
            </div>

            {/* Actions rapides topbar : Recherche (mobile) · Cloche · Avatar (HA) */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Icône recherche mobile uniquement */}
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  setCommandPaletteOpen(true);
                }}
                aria-label="Rechercher"
                className="sm:hidden w-10 h-10 flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border-0 bg-transparent cursor-pointer transition"
              >
                <Search className="w-5 h-5" />
              </button>

              <Link
                to="/scanner"
                className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white transition shadow-xs hover:shadow-glow-primary cursor-pointer no-underline"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Scanner QR</span>
              </Link>

              {/* Cloche de Notifications avec Popover Interactif */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setAvatarMenuOpen(false);
                    setNotifPopoverOpen((prev) => !prev);
                  }}
                  className="relative w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full cursor-pointer transition border-0 bg-transparent"
                  title="Centre de notifications rapide"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {pendingNotifications && (
                    <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-2 right-2 animate-pulse" aria-hidden="true" />
                  )}
                </button>

                {notifPopoverOpen && (
                  <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50">
                  <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/60 dark:bg-slate-950/50">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white mb-0">
                        Notifications & Alertes
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-0">
                        Suivi opérationnel en temps réel
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      totalAlertCount > 0
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    }`}>
                      {totalAlertCount > 0 ? `${totalAlertCount} à traiter` : "Tout est à jour"}
                    </span>
                  </div>

                  <div className="p-3 space-y-2">
                    {/* Demandes d'inscription en ligne */}
                    <button
                      type="button"
                      onClick={() => {
                        setNotifPopoverOpen(false);
                        navigate("/athletes?tab=inscriptions");
                      }}
                      className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-sky-500/10 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-left transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                          <UserPlus className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Pré-inscriptions en ligne
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {counts.inscriptions > 0
                              ? `${counts.inscriptions} dossier(s) en attente de validation`
                              : "Aucune demande en attente"}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    {/* Cotisations à renouveler */}
                    <button
                      type="button"
                      onClick={() => {
                        setNotifPopoverOpen(false);
                        navigate("/alertes");
                      }}
                      className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-amber-500/10 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-left transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          counts.pendingCotis > 0 ? "bg-amber-500/15 text-amber-500" : "bg-emerald-500/15 text-emerald-500"
                        }`}>
                          {counts.pendingCotis > 0 ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Échéances de Cotisations
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {counts.pendingCotis > 0
                              ? `${counts.pendingCotis} cotisation(s) arrivée(s) à terme`
                              : "Toutes les cotisations sont à jour"}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </div>

                  <div className="p-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800">
                    <Link
                      to="/alertes"
                      onClick={() => setNotifPopoverOpen(false)}
                      className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 no-underline transition"
                    >
                      <span>Ouvrir le Centre d'Alertes complet</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
                )}
              </div>

              {/* Avatar Admin (HA) : Mode Sombre, Configuration Club, Archives, Profil & Déconnexion */}
              <div className="relative" ref={avatarMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setNotifPopoverOpen(false);
                    setAvatarMenuOpen((prev) => !prev);
                  }}
                  aria-label="Menu compte & réglages"
                  className="min-h-[40px] pl-1.5 pr-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#061836] to-cyan-600 text-white font-black text-[11px] flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-300 transition-transform ${avatarMenuOpen ? "rotate-180" : ""}`} />
                </button>

                {avatarMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50 p-1.5 space-y-1">
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-xs font-black text-slate-900 dark:text-white truncate">{displayName}</div>
                      <div className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 truncate">{displayRole}</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        toggleTheme();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer border-0 bg-transparent transition"
                    >
                      <span className="flex items-center gap-2">
                        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-600" />}
                        <span>{isDark ? "Passer en Mode Clair" : "Passer en Mode Sombre"}</span>
                      </span>
                    </button>

                    {isAdmin && (
                      <Link
                        to="/users"
                        onClick={() => setAvatarMenuOpen(false)}
                        className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 no-underline transition"
                      >
                        <Settings className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                        <span>Configuration Club</span>
                      </Link>
                    )}

                    {!isEntraineur && (
                      <Link
                        to="/archives"
                        onClick={() => setAvatarMenuOpen(false)}
                        className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 no-underline transition"
                      >
                        <Archive className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                        <span>Archives</span>
                      </Link>
                    )}

                    <Link
                      to="/profil"
                      onClick={() => setAvatarMenuOpen(false)}
                      className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 no-underline transition"
                    >
                      <UserCheck className="w-4 h-4 text-emerald-500" />
                      <span>Mon Profil</span>
                    </Link>

                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarMenuOpen(false);
                          handleSignOut();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer border-0 bg-transparent transition"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Se déconnecter</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Bandeau statut hors-ligne (Mobile / Terrain) */}
        {!isOnline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 py-1.5 flex items-center justify-center gap-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Mode Hors-Ligne · Données en cache affichées · Le Scanner QR reste opérationnel</span>
          </div>
        )}

        {/* Contenu de la page (dégagement Bottom Tab Bar + Safe Area Android + Pull-to-Refresh) */}
        <main className="flex-1 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0" id="main-content">
          <PullToRefresh
            onRefresh={async () => {
              window.location.reload();
            }}
          >
            {children}
          </PullToRefresh>
        </main>

        {/* ══════════════════════════════════════════════════════════
            BOTTOM NAVIGATION BAR MATERIAL 3 : 4 ONGLETS + FAB SCAN
            (Pilotage · Athlètes · [Scan FAB] · Bassin · Caisse)
        ══════════════════════════════════════════════════════════ */}
        <nav
          aria-label="Navigation mobile rapide"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80 px-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.45)]"
        >
          <div className="h-16 grid grid-cols-5 items-center">
            {/* 1. Pilotage / Coach */}
            <Link
              to={isEntraineur ? "/coach" : "/dashboard"}
              onClick={() => hapticTap()}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl no-underline transition active:scale-95 ${
                activeMenu === "dashboard" || (isEntraineur && activeMenu === "coach")
                  ? "text-primary-600 dark:text-primary-400 font-bold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <div
                className={`px-3 py-1 rounded-full transition-colors ${
                  activeMenu === "dashboard" || (isEntraineur && activeMenu === "coach")
                    ? "bg-primary-50 dark:bg-primary-500/15"
                    : ""
                }`}
              >
                {isEntraineur ? <Waves className="w-5 h-5" /> : <LayoutDashboard className="w-5 h-5" />}
              </div>
              <span className="text-[10px] leading-none">{isEntraineur ? "Coach" : "Pilotage"}</span>
            </Link>

            {/* 2. Athlètes */}
            <Link
              to="/athletes"
              onClick={() => hapticTap()}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl no-underline transition active:scale-95 ${
                activeMenu === "membres" || activeMenu === "inscriptions"
                  ? "text-primary-600 dark:text-primary-400 font-bold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <div
                className={`relative px-3 py-1 rounded-full transition-colors ${
                  activeMenu === "membres" || activeMenu === "inscriptions"
                    ? "bg-primary-50 dark:bg-primary-500/15"
                    : ""
                }`}
              >
                <Users className="w-5 h-5" />
                {counts.inscriptions > 0 && (
                  <span className="absolute -top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center">
                    {counts.inscriptions > 9 ? "9+" : counts.inscriptions}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none">Athlètes</span>
            </Link>

            {/* FAB Central : Scan (Smart Access) */}
            <Link
              to="/scanner"
              onClick={() => hapticTap()}
              className="flex flex-col items-center justify-center -mt-5 no-underline group"
              aria-label="Smart Access (Scan QR)"
            >
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-aqua-600 to-primary-600 text-white flex items-center justify-center shadow-glow-primary border-2 border-white dark:border-[#0B1120] group-active:scale-90 transition-transform">
                <QrCode className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-bold text-primary-600 dark:text-primary-400 mt-0.5 leading-none">
                Scan
              </span>
            </Link>

            {/* 3. Bassin (admin) ou Chronos (entraîneur) */}
            <Link
              to={isEntraineur ? "/performances" : "/groupes"}
              onClick={() => hapticTap()}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl no-underline transition active:scale-95 ${
                (!isEntraineur && (activeMenu === "groupes" || activeMenu === "planning")) || (isEntraineur && activeMenu === "chronos")
                  ? "text-primary-600 dark:text-primary-400 font-bold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <div
                className={`px-3 py-1 rounded-full transition-colors ${
                  (!isEntraineur && (activeMenu === "groupes" || activeMenu === "planning")) || (isEntraineur && activeMenu === "chronos")
                    ? "bg-primary-50 dark:bg-primary-500/15"
                    : ""
                }`}
              >
                {isEntraineur ? <Timer className="w-5 h-5" /> : <Waves className="w-5 h-5" />}
              </div>
              <span className="text-[10px] leading-none">{isEntraineur ? "Chronos" : "Bassin"}</span>
            </Link>

            {/* 4. Caisse (admin) ou Planning (entraîneur) */}
            <Link
              to={isEntraineur ? "/planning" : "/finances"}
              onClick={() => hapticTap()}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl no-underline transition active:scale-95 ${
                activeMenu === "cotisations" || (isEntraineur && activeMenu === "planning")
                  ? "text-primary-600 dark:text-primary-400 font-bold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <div
                className={`relative px-3 py-1 rounded-full transition-colors ${
                  activeMenu === "cotisations" || (isEntraineur && activeMenu === "planning")
                    ? "bg-primary-50 dark:bg-primary-500/15"
                    : ""
                }`}
              >
                {isEntraineur ? <Calendar className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
                {!isEntraineur && counts.pendingCotis > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-0.5 right-1.5" />
                )}
              </div>
              <span className="text-[10px] leading-none">{isEntraineur ? "Planning" : "Caisse"}</span>
            </Link>
          </div>
        </nav>
      </div>

      {/* ── Palette de commandes Spotlight (Ctrl + K) ───────────── */}
      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* ── Tiroir athlète (composant autonome) ─────────────────── */}
      <AthleteQuickDrawer />

      {/* ── Modale de confirmation déconnexion ──────────────────── */}
      <ConfirmModal
        isOpen={showSignOutModal}
        title="Déconnexion"
        message="Êtes-vous sûr de vouloir vous déconnecter de votre session OVIA SPORT ?"
        confirmText="Se déconnecter"
        cancelText="Annuler"
        confirmVariant="danger"
        icon={LogOut}
        onConfirm={() => {
          setShowSignOutModal(false);
          signOut();
        }}
        onCancel={() => setShowSignOutModal(false)}
      />
    </div>
  );
}
