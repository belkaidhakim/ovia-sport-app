import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Trophy,
  Users,
  Activity,
  QrCode,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Timer,
  ChevronRight,
  Sun,
  Moon,
  MapPin,
  Phone,
  Clock,
  ChevronDown,
  Sparkles,
  User,
  Waves,
  Lock,
  MessageCircle,
  ExternalLink,
  Smartphone,
  Download,
  Award,
  Home,
  Compass,
  HeartHandshake,
  Minus,
  Plus,
  Maximize2,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useTheme } from '../contexts/ThemeContext';
import { supabase } from '../supabaseClient';
import { getSwimmingCategory } from '../utils/swimmingCategories';
import { getSmartAccess } from '../utils/athleteHelpers';
import { hapticTap, hapticSuccess } from '../utils/nativeBridge';
import { DEFAULT_SOCIAL_LINKS } from '../config/constants';
import { fetchClubSocialLinks } from '../utils/socialHelper';
import SocialQrCards, { FacebookBrandIcon, InstagramBrandIcon } from '../components/SocialQrCards';

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
};

const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

/** Séparateur organique en vague aquatique multicouche */
function WaveDivider({ fillClass = 'fill-white dark:fill-[#070b14]', flip = false, bgClass = '' }) {
  return (
    <div className={`w-full overflow-hidden leading-none pointer-events-none select-none ${bgClass} ${flip ? 'rotate-180' : ''}`}>
      <svg
        viewBox="0 0 1440 72"
        preserveAspectRatio="none"
        className="w-full h-9 sm:h-14 block"
        aria-hidden="true"
      >
        <path
          d="M0,32 C240,72 480,4 720,34 C960,64 1200,12 1440,36 L1440,72 L0,72 Z"
          className={`${fillClass} opacity-35`}
        />
        <path
          d="M0,44 C300,10 600,72 920,36 C1160,10 1320,38 1440,48 L1440,72 L0,72 Z"
          className={fillClass}
        />
      </svg>
    </div>
  );
}

const SIMULATOR_MIN_YEAR = 1975;
const SIMULATOR_MAX_YEAR = 2022;
const QUICK_YEARS = [2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012, 2011, 2010, 2008];

export default function HomePage() {
  const navigate = useNavigate();
  const programsSliderRef = useRef(null);

  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [activeDigitalTab, setActiveDigitalTab] = useState('chronos'); // 'chronos' | 'qr' | 'famille'
  const [selectedProgramFilter, setSelectedProgramFilter] = useState('all'); // 'all' | 'apprentissage' | 'perfectionnement' | 'competition'
  const [activeProgramSlide, setActiveProgramSlide] = useState(0);
  const [birthYear, setBirthYear] = useState(2016);
  const [scrolled, setScrolled] = useState(false);
  const [activeNavTab, setActiveNavTab] = useState('accueil'); // 'accueil' | 'filieres'
  const [showApkBanner, setShowApkBanner] = useState(true);
  const [qrPassModalOpen, setQrPassModalOpen] = useState(false);

  const [liveClubStats, setLiveClubStats] = useState({
    groupesCount: 6,
    inscriptionsOpen: true,
  });
  const [socialLinks, setSocialLinks] = useState(DEFAULT_SOCIAL_LINKS);

  // Lecture directe de la session adhérent mémorisée pour ouverture QR Pass 1-tap bord de bassin
  const [savedMember] = useState(() => {
    try {
      const raw = localStorage.getItem('member_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const isNativeAndroid = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 18);
      const progEl = document.getElementById('programmes');
      if (progEl) {
        const top = progEl.getBoundingClientRect().top;
        setActiveNavTab(top <= 220 ? 'filieres' : 'accueil');
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    const fetchPublicOverview = async () => {
      try {
        const [{ count }, { data: setting }] = await Promise.all([
          supabase.from('groupes').select('*', { count: 'exact', head: true }),
          supabase.from('club_settings').select('value').eq('key', 'inscriptions_ouvertes').maybeSingle(),
        ]);
        if (!active) return;
        setLiveClubStats({
          groupesCount: count && count > 0 ? count : 6,
          inscriptionsOpen:
            setting?.value === undefined
              ? true
              : typeof setting.value === 'object' && setting.value !== null
                ? setting.value.is_open !== false
                : Boolean(setting.value),
        });
      } catch {
        // Garde les valeurs par défaut hors-ligne
      }
    };
    fetchPublicOverview();
    fetchClubSocialLinks()
      .then((links) => {
        if (active && links) setSocialLinks(links);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const detectedCategory = useMemo(() => {
    const yr = Number(birthYear);
    if (!yr || yr < SIMULATOR_MIN_YEAR || yr > SIMULATOR_MAX_YEAR) return null;
    const cat = getSwimmingCategory(`${yr}-06-15`);
    let recommendedProg = 'apprentissage';
    let recommendedTitle = 'Apprentissage (École de Natation)';
    if (yr >= 2018) {
      recommendedProg = 'apprentissage';
      recommendedTitle = 'Apprentissage (École de Natation · 9 ans et moins)';
    } else if (yr >= 2015) {
      recommendedProg = 'perfectionnement';
      recommendedTitle = 'Perfectionnement (Technique 4 Nages)';
    } else if (yr >= 2013) {
      recommendedProg = 'competition';
      recommendedTitle = 'Pôle Compétition & Chronométrage';
    } else {
      recommendedProg = 'competition';
      recommendedTitle = 'Élite, Performance & Compétition';
    }
    return { ...cat, recommendedProg, recommendedTitle };
  }, [birthYear]);

  const savedMemberAccess = useMemo(() => {
    if (!savedMember) return null;
    return getSmartAccess(savedMember);
  }, [savedMember]);

  const handleAdjustBirthYear = (deltaOrYear, isAbsolute = false) => {
    hapticTap();
    setBirthYear((prev) => {
      const target = isAbsolute ? deltaOrYear : prev + deltaOrYear;
      return Math.max(SIMULATOR_MIN_YEAR, Math.min(SIMULATOR_MAX_YEAR, target));
    });
  };

  const handleQrPassOneTap = () => {
    hapticSuccess();
    setQrPassModalOpen(true);
  };

  const handleScrollToSection = (sectionId, navKey) => {
    hapticTap();
    setActiveNavTab(navKey);
    if (sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const faqItems = [
    {
      question: 'Quelles sont les pièces obligatoires à fournir pour le dossier ?',
      answer:
        "Pour finaliser votre adhésion, vous devez fournir : 1 photo d'identité récente (smartphone accepté), un certificat médical officiel d'aptitude à la natation, un extrait de naissance ou pièce d'identité, l'autorisation parentale et le règlement de la cotisation.",
    },
    {
      question: 'Comment se déroule la séance de test de niveau préalable ?',
      answer:
        "Dès votre pré-inscription validée, une évaluation aquatique de 15 minutes est organisée avec notre staff qualifié afin d'évaluer l'aisance, la flottaison et la respiration pour orienter l'enfant dans le couloir adapté.",
    },
    {
      question: "Comment fonctionne la carte d'accès digitale QR Pass et le Compte Famille ?",
      answer:
        "Votre Espace Adhérent génère un Pass QR haute luminosité pour le passage au bassin. Si plusieurs enfants sont inscrits, un seul accès parent regroupe toute la fratrie avec remises automatiques (-10% dès le 2e enfant, -20% dès le 3e).",
    },
  ];

  const programmes = [
    {
      id: 'apprentissage',
      ageBadge: 'ENFANTS 5 - 7 ANS',
      subtitle: 'École de Natation',
      title: 'Apprentissage',
      desc: "Acquérir l'aisance aquatique en toute confiance, vaincre l'appréhension et maîtriser les bases techniques.",
      featured: false,
      cta: 'Inscrire mon enfant',
      features: [
        'Familiarisation et sécurité aquatique complète',
        'Équilibre, flottaison ventrale et dorsale',
        'Respiration aquatique et immersion en douceur',
        'Initiation progressive aux mouvements de nage',
      ],
    },
    {
      id: 'perfectionnement',
      ageBadge: 'ENFANTS 8 - 10 ANS',
      subtitle: 'Technique 4 Nages',
      title: 'Perfectionnement',
      desc: 'Maîtrise des 4 nages (crawl, dos, brasse, papillon), perfectionnement des virages culbutes et endurance.',
      featured: true,
      cta: 'Rejoindre ce groupe',
      features: [
        'Correction biomécanique des 4 nages officielles',
        'Maîtrise des départs plongés et virages culbutes',
        "Développement de l'endurance aquatique et régularité",
        'Validation des paliers techniques & suivi chronos',
      ],
    },
    {
      id: 'competition',
      ageBadge: 'POUSSINS À SENIORS',
      subtitle: 'Pôle Compétition',
      title: 'Compétition & Élite',
      desc: "Filière sportive pour les nageurs motivés visant le chronomètre, l'exigence technique et les meetings officiels FAN.",
      featured: false,
      cta: 'Intégrer le pôle Compétition',
      features: [
        'Entraînements dynamiques axés vitesse et explosivité',
        'Départs sur plots et chronométrage live bord de bassin',
        'Préparation physique adaptée et suivi des records (PB)',
        'Engagement aux meetings régionaux et nationaux',
      ],
    },
  ];

  const visibleProgrammes =
    selectedProgramFilter === 'all'
      ? programmes
      : programmes.filter((p) => p.id === selectedProgramFilter);

  const handleSelectProgramFilter = (filterId) => {
    hapticTap();
    setSelectedProgramFilter(filterId);
    if (filterId !== 'all' && programsSliderRef.current) {
      programsSliderRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
    setActiveProgramSlide(0);
  };

  const handleProgramsScroll = () => {
    const el = programsSliderRef.current;
    if (!el || visibleProgrammes.length <= 1) return;
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width || 300;
    const idx = Math.round(el.scrollLeft / (cardWidth + 16));
    setActiveProgramSlide(Math.max(0, Math.min(visibleProgrammes.length - 1, idx)));
  };

  return (
    <div
      className={`min-h-screen font-sans transition-colors duration-300 selection:bg-cyan-500 selection:text-slate-950 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0 ${
        isDark
          ? 'bg-[#070b14] text-slate-100'
          : 'bg-white text-[#071a38]'
      }`}
    >
      {/* ==================== TOP APP BAR ÉPURÉE (MATERIAL 3 MOBILE + DESKTOP) ==================== */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 safe-top transition-all duration-300 ${
          scrolled
            ? isDark
              ? 'bg-[#061024]/95 backdrop-blur-xl border-b border-cyan-500/20 shadow-lg shadow-black/30'
              : 'bg-white/95 backdrop-blur-xl border-b border-cyan-600/20 shadow-md shadow-cyan-950/5'
            : isDark
              ? 'bg-[#061024]/45 backdrop-blur-md border-b border-white/10'
              : 'bg-[#071a38]/55 backdrop-blur-md border-b border-white/15'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          {/* Logo officiel Ovia Sport à gauche */}
          <button
            type="button"
            onClick={() => handleScrollToSection('top', 'accueil')}
            className="flex items-center gap-2.5 sm:gap-3 cursor-pointer select-none bg-transparent border-0 p-0 text-left min-h-[48px]"
          >
            <img
              src="/logo.jpg"
              alt="Logo Ovia Sport"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border-2 border-cyan-400/80 shadow-lg shadow-cyan-500/20 bg-white shrink-0"
            />
            <div>
              <span
                className={`text-base sm:text-xl font-black tracking-wider block leading-none ${
                  !scrolled || isDark ? 'text-white' : 'text-[#071a38]'
                }`}
              >
                OVIA <span className={!scrolled || isDark ? 'text-cyan-400' : 'text-[#0891b2]'}>SPORT</span>
              </span>
              <span
                className={`block text-[9px] sm:text-[10px] uppercase tracking-widest font-bold mt-0.5 ${
                  !scrolled || isDark ? 'text-cyan-300/90' : 'text-[#0891b2]'
                }`}
              >
                Club Connecté · Natation
              </span>
            </div>
          </button>

          {/* Liens Desktop */}
          <nav
            className={`hidden lg:flex items-center gap-7 text-sm font-semibold transition-colors ${
              !scrolled || isDark ? 'text-slate-200' : 'text-[#071a38]'
            }`}
          >
            <a href="#excellence" className="hover:text-cyan-500 transition-colors no-underline text-inherit">
              Le Club
            </a>
            <a href="#programmes" className="hover:text-cyan-500 transition-colors no-underline text-inherit">
              Filières &amp; FANA
            </a>
            <a href="#digital" className="hover:text-cyan-500 transition-colors no-underline text-inherit">
              Mode Terrain &amp; Chronos
            </a>
            <a href="#infos-pratiques" className="hover:text-cyan-500 transition-colors no-underline text-inherit">
              Bassin &amp; FAQ
            </a>
          </nav>

          {/* Actions Desktop (>= lg) */}
          <div className="hidden lg:flex items-center gap-2 lg:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                toggleTheme();
              }}
              aria-label={isDark ? 'Passer en Mode Clair Extérieur' : 'Passer en Mode Nuit'}
              title={isDark ? 'Mode Clair Extérieur (Soleil / Piscine)' : 'Mode Nuit'}
              className={`min-h-[42px] px-2.5 lg:px-3 rounded-xl border transition cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0 ${
                !scrolled || isDark
                  ? 'border-white/20 bg-white/10 text-amber-300 hover:bg-white/20'
                  : 'border-cyan-600/30 bg-cyan-50 text-[#071a38] hover:bg-cyan-100'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4 text-[#0891b2]" />}
              <span className="hidden xl:inline">{isDark ? 'Extérieur' : 'Nuit'}</span>
            </button>

            <button
              type="button"
              onClick={handleQrPassOneTap}
              className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                !scrolled || isDark
                  ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  : 'border-[#0891b2]/40 bg-[#ecfeff] text-[#071a38] hover:bg-cyan-100'
              }`}
              title="Accès rapide QR Pass Bord de Bassin"
            >
              <QrCode className="w-4 h-4 text-cyan-500" />
              <span>QR Pass</span>
            </button>

            <Link
              to="/adherent"
              className={`min-h-[42px] rounded-xl border px-3 lg:px-3.5 text-xs font-bold transition no-underline flex items-center gap-1.5 shrink-0 ${
                !scrolled || isDark
                  ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  : 'border-slate-300 bg-white text-[#071a38] hover:border-[#0891b2] hover:text-[#0891b2]'
              }`}
            >
              <User className="w-3.5 h-3.5 text-cyan-500" />
              <span>Espace Membre</span>
            </Link>

            <Link
              to="/login"
              className={`min-h-[42px] rounded-xl border px-2.5 lg:px-3 text-xs font-bold transition no-underline flex items-center gap-1.5 shrink-0 ${
                !scrolled || isDark
                  ? 'border-white/15 bg-slate-900/60 text-slate-300 hover:text-white'
                  : 'border-slate-200 bg-slate-50 text-[#071a38]/80 hover:text-[#071a38]'
              }`}
              title="Accès Staff & Direction"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Staff</span>
            </Link>

            <Link
              to="/inscription"
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-4 lg:px-5 text-xs font-extrabold text-white shadow-lg shadow-cyan-500/25 transition no-underline shrink-0"
            >
              <span>S&apos;inscrire</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Top App Bar Épurée Mobile & Tablette (< lg) : UNIQUEMENT Mode Clair/Sombre + Accès Staff discret */}
          <div className="lg:hidden flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                toggleTheme();
              }}
              aria-label={isDark ? 'Activer le mode clair extérieur' : 'Activer le mode sombre'}
              className={`min-w-[48px] min-h-[48px] px-2.5 rounded-2xl border backdrop-blur-md transition cursor-pointer flex items-center justify-center ${
                !scrolled || isDark
                  ? 'bg-white/10 border-cyan-400/30 text-amber-300'
                  : 'bg-cyan-50 border-cyan-600/30 text-[#071a38]'
              }`}
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5 text-[#0891b2]" />}
            </button>

            <Link
              to="/login"
              aria-label="Accès Staff & Direction"
              className={`min-h-[48px] px-3 rounded-2xl border backdrop-blur-md transition no-underline flex items-center gap-1.5 text-xs font-bold ${
                !scrolled || isDark
                  ? 'bg-white/10 border-white/15 text-slate-200 hover:text-white'
                  : 'bg-slate-100 border-slate-300 text-[#071a38]'
              }`}
            >
              <Lock className="w-3.5 h-3.5 opacity-80" />
              <span>Staff</span>
            </Link>
          </div>
        </div>
      </header>

      {/* ==================== HERO IMMERSIF AQUATIQUE & VERRE ==================== */}
      <section className="relative pt-24 pb-16 sm:pt-32 sm:pb-24 lg:pt-36 lg:pb-28 overflow-hidden bg-[#051024] text-white">
        {/* Photo piscine locale haute netteté + reflets de surface + dégradé bleu marine semi-transparent */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40 scale-105"
          style={{ backgroundImage: "url('/hero-bg.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#040d21]/95 via-[#071a38]/85 to-[#06324d]/80" />

        {/* Reflets aquatiques & caustics doux animés */}
        <motion.div
          animate={{ x: [-15, 20, -15], y: [-10, 12, -10], opacity: [0.18, 0.34, 0.18] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full bg-cyan-400/25 blur-[130px] pointer-events-none"
        />
        <motion.div
          animate={{ x: [20, -15, 20], y: [10, -15, 10], opacity: [0.15, 0.28, 0.15] }}
          transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute bottom-6 right-0 w-[440px] h-[440px] rounded-full bg-sky-500/25 blur-[120px] pointer-events-none"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Colonne Gauche : Identité Club + UN SEUL CTA FORT */}
            <motion.div
              initial="hidden"
              animate="visible"
              variants={staggerContainer}
              className="lg:col-span-7 min-w-0 w-full text-center lg:text-left"
            >
              {/* Pills Statut Bassin */}
              <motion.div
                variants={fadeUp}
                className="inline-flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-5"
              >
                <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-cyan-500/15 border border-cyan-300/35 text-cyan-200 text-[11px] font-extrabold uppercase tracking-wider backdrop-blur-md">
                  <span className="relative flex h-2.5 w-2.5">
                    <span
                      className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                        liveClubStats.inscriptionsOpen ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span
                      className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                        liveClubStats.inscriptionsOpen ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  </span>
                  {liveClubStats.inscriptionsOpen
                    ? 'Inscriptions 2026 / 2027 Ouvertes'
                    : 'Saison 2026 / 2027 en cours'}
                </span>

                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 border border-cyan-300/20 text-cyan-100 text-[11px] font-bold backdrop-blur-md">
                  <Waves className="w-3.5 h-3.5 text-cyan-300" />
                  Bassin Couvert 28.0°C
                </span>
              </motion.div>

              <motion.h1
                variants={fadeUp}
                className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08] text-white"
              >
                L&apos;Excellence Aquatique{' '}
                <br className="hidden sm:block" />
                au service de{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-sky-300 to-teal-300 bg-clip-text text-transparent">
                  chaque nageur.
                </span>
              </motion.h1>

              <motion.p
                variants={fadeUp}
                className="mt-4 sm:mt-5 text-sm sm:text-lg text-slate-200 max-w-2xl mx-auto lg:mx-0 leading-relaxed"
              >
                De l&apos;École de Natation jusqu&apos;aux chronomètres des championnats,{' '}
                <strong className="text-white">Ovia Sport</strong> réunit encadrement certifié, sécurité bassin et suivi connecté (QR Pass, Chronos &amp; Espace Famille).
              </motion.p>

              {/* UN SEUL CTA PRINCIPAL FORT (Zone tactile >= 52px) */}
              <motion.div
                variants={fadeUp}
                className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3"
              >
                <Link
                  to="/inscription"
                  className="group min-h-[54px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-cyan-500 to-blue-600 hover:from-cyan-300 hover:to-blue-500 px-8 py-3.5 text-base font-black text-slate-950 shadow-xl shadow-cyan-500/30 transition-all active:scale-[0.98] hover:-translate-y-0.5 no-underline"
                >
                  <span>S&apos;inscrire 2026 / 2027</span>
                  <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
                </Link>

                {/* Bouton discret d'accès direct QR Pass uniquement sur écrans >= md (sur mobile, il est au centre de la Bottom Bar) */}
                <button
                  type="button"
                  onClick={handleQrPassOneTap}
                  className="hidden sm:inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-cyan-300/30 backdrop-blur-md px-5 py-3.5 text-sm font-bold text-white transition cursor-pointer"
                >
                  <QrCode className="w-4 h-4 text-cyan-300" />
                  <span>Ouvrir mon QR Pass</span>
                </button>
              </motion.div>
            </motion.div>

            {/* Colonne Droite : Carte Bassin Live + Simulateur FANA Tactile (Effet Eau & Verre) */}
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1], delay: 0.12 }}
              className="lg:col-span-5 min-w-0 w-full"
            >
              <div className="relative w-full max-w-full overflow-hidden rounded-3xl bg-slate-900/55 border border-cyan-400/30 backdrop-blur-xl p-4 sm:p-6 shadow-2xl shadow-cyan-950/60 ring-1 ring-white/10">
                {/* En-tête Bassin Live */}
                <div className="flex items-center justify-between pb-4 border-b border-cyan-300/15">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 shrink-0">
                      <Waves className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2">
                        <span className="truncate">Complexe Aquatique</span>
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
                        </span>
                      </div>
                      <div className="text-[11px] text-cyan-100/80 font-medium truncate">
                        Eau chauffée 28.0°C · {liveClubStats.groupesCount} groupes actifs
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-cyan-400/15 border border-cyan-300/35 text-[10px] font-black text-cyan-300 uppercase tracking-wider shrink-0">
                    Bassin Live
                  </span>
                </div>

                {/* 3 Repères Visuels Eau & Verre */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 my-4">
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-white/5 border border-cyan-300/15 backdrop-blur-md text-center min-w-0">
                    <div className="text-sm sm:text-lg font-black text-cyan-300">4 Nages</div>
                    <div className="text-[10px] text-slate-300 font-semibold mt-0.5 truncate">Grille FAN</div>
                  </div>
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-white/5 border border-cyan-300/15 backdrop-blur-md text-center min-w-0">
                    <div className="text-sm sm:text-lg font-black text-emerald-300">-20%</div>
                    <div className="text-[10px] text-slate-300 font-semibold mt-0.5 truncate">Remise Fratrie</div>
                  </div>
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-white/5 border border-cyan-300/15 backdrop-blur-md text-center min-w-0">
                    <div className="text-sm sm:text-lg font-black text-white">QR Pass</div>
                    <div className="text-[10px] text-slate-300 font-semibold mt-0.5 truncate">Accès Bassin</div>
                  </div>
                </div>

                {/* Simulateur Catégorie FANA 100% TACTILE (- / + et molette rapide) */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-cyan-950/45 border border-cyan-400/30 backdrop-blur-lg min-w-0 w-full max-w-full overflow-hidden">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Simulateur Catégorie FANA
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-cyan-200 font-bold">
                      Tactile
                    </span>
                  </div>

                  {/* Stepper Tactile - / Année / + (zone tactile >= 48px) */}
                  <div className="flex items-center justify-between gap-2 bg-slate-950/70 p-1.5 rounded-2xl border border-cyan-400/25">
                    <button
                      type="button"
                      onClick={() => handleAdjustBirthYear(-1)}
                      disabled={birthYear <= SIMULATOR_MIN_YEAR}
                      aria-label="Année précédente"
                      className="min-w-[48px] min-h-[48px] rounded-xl bg-white/10 hover:bg-cyan-500/25 active:scale-95 text-white flex items-center justify-center border border-white/10 cursor-pointer disabled:opacity-35 transition"
                    >
                      <Minus className="w-5 h-5" />
                    </button>

                    <div className="text-center flex-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                        Année de naissance
                      </div>
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={birthYear}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.16 }}
                          className="text-2xl font-mono font-black text-white leading-tight"
                        >
                          {birthYear}
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdjustBirthYear(1)}
                      disabled={birthYear >= SIMULATOR_MAX_YEAR}
                      aria-label="Année suivante"
                      className="min-w-[48px] min-h-[48px] rounded-xl bg-white/10 hover:bg-cyan-500/25 active:scale-95 text-white flex items-center justify-center border border-white/10 cursor-pointer disabled:opacity-35 transition"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Molette défilante rapide des années (pouce) */}
                  <div className="w-full max-w-full flex items-center gap-1.5 overflow-x-auto scrollbar-none py-2 mt-1.5">
                    {QUICK_YEARS.map((yr) => {
                      const activeYr = Number(birthYear) === yr;
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => handleAdjustBirthYear(yr, true)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-mono font-extrabold shrink-0 transition cursor-pointer border ${
                            activeYr
                              ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-sm'
                              : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          {yr}
                        </button>
                      );
                    })}
                  </div>

                  {/* Résultat instantané animé */}
                  {detectedCategory && (
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={detectedCategory.catBadge}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="mt-2 pt-3 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase"
                              style={{ backgroundColor: detectedCategory.badgeBg, color: detectedCategory.color }}
                            >
                              {detectedCategory.catBadge}
                            </span>
                            <span className="text-xs font-bold text-white">
                              {detectedCategory.age} ans
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-200 mt-1 leading-snug">
                            Filière conseillée :{' '}
                            <strong className="text-cyan-300">{detectedCategory.recommendedTitle}</strong>
                          </div>
                        </div>

                        <Link
                          to={`/inscription?programme=${detectedCategory.recommendedProg}`}
                          className="min-h-[48px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs inline-flex items-center justify-center shrink-0 no-underline transition active:scale-95"
                        >
                          Choisir →
                        </Link>
                      </motion.div>
                    </AnimatePresence>
                  )}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Bannière Intelligente APK Android dédiée (hors Hero pile, fermable) */}
          {!isNativeAndroid && showApkBanner && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="mt-8 rounded-2xl bg-slate-900/75 border border-emerald-400/35 backdrop-blur-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-extrabold text-white m-0 leading-snug">
                    Application Android Ovia Sport (Mode Terrain &amp; QR Pass)
                  </p>
                  <p className="text-[11px] text-emerald-200/80 m-0 leading-snug mt-0.5">
                    Accès direct bord de bassin · Mises à jour automatiques
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:ml-auto shrink-0">
                <a
                  href="/downloads/Ovia-Sport.apk"
                  download="Ovia-Sport.apk"
                  className="min-h-[48px] flex-1 sm:flex-initial px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 no-underline transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger APK</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowApkBanner(false)}
                  aria-label="Masquer la bannière"
                  className="min-w-[44px] min-h-[48px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </div>

        {/* Séparateur Vague fluide vers Section Club */}
        <div className="absolute bottom-0 inset-x-0">
          <WaveDivider fillClass={isDark ? 'fill-[#070b14]' : 'fill-white'} />
        </div>
      </section>

      {/* ==================== PILLIERS & VALEURS (CONTRASTE EXTÉRIEUR OPTIMISÉ) ==================== */}
      <section id="excellence" className="py-14 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={fadeUp}
          className="text-center max-w-3xl mx-auto mb-10 sm:mb-14"
        >
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-bold text-[11px] uppercase tracking-widest border ${
              isDark
                ? 'bg-cyan-500/10 border-cyan-500/25 text-cyan-300'
                : 'bg-[#ecfeff] border-[#0891b2]/30 text-[#0891b2]'
            }`}
          >
            <Award className="w-3.5 h-3.5" /> Standard Club Professionnel
          </span>
          <h2
            className={`mt-3 text-2xl sm:text-4xl font-black tracking-tight ${
              isDark ? 'text-white' : 'text-[#071a38]'
            }`}
          >
            Pourquoi les familles choisissent Ovia Sport ?
          </h2>
          <p className={`mt-2.5 text-sm sm:text-base ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
            Sécurité bassin certifiée, suivi chronométrique réel et confort parent au bord de l&apos;eau.
          </p>
        </motion.div>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          variants={staggerContainer}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {[
            {
              icon: Trophy,
              color: isDark
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/30',
              title: 'Compétition & Excellence',
              desc: 'Planification annuelle, préparation physique et engagements aux championnats FAN.',
            },
            {
              icon: Users,
              color: isDark
                ? 'bg-blue-500/15 text-blue-300 border-blue-400/30'
                : 'bg-sky-50 text-[#0284c7] border-sky-300',
              title: 'Groupes Homogènes',
              desc: 'Évaluation de niveau dès l’inscription et jauges maîtrisées par couloir.',
            },
            {
              icon: Activity,
              color: isDark
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                : 'bg-emerald-50 text-emerald-700 border-emerald-300',
              title: 'Chronos & Courbes Live',
              desc: 'Chronométrage bord de bassin synchronisé en direct sur le profil nageur.',
            },
            {
              icon: HeartHandshake,
              color: isDark
                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
                : 'bg-cyan-50 text-[#071a38] border-cyan-300',
              title: 'Comptes Familles & Fratries',
              desc: 'Un seul accès parent pour tous vos enfants avec remises automatiques (-10% / -20%).',
            },
          ].map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={i}
                variants={fadeUp}
                className={`p-6 rounded-3xl border transition-all group hover:-translate-y-1 ${
                  isDark
                    ? 'bg-slate-900/70 border-cyan-500/15 backdrop-blur-md hover:border-cyan-400/40'
                    : 'bg-white border-cyan-600/20 shadow-sm hover:shadow-xl hover:border-[#0891b2]/50'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-4 group-hover:scale-105 transition-transform ${item.color}`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className={`text-lg font-extrabold mb-1.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                  {item.title}
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                  {item.desc}
                </p>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      {/* Vague douce vers Filières */}
      <WaveDivider
        fillClass={isDark ? 'fill-[#0b1326]' : 'fill-[#f0f9ff]'}
        bgClass={isDark ? 'bg-[#070b14]' : 'bg-white'}
      />

      {/* ==================== FILIÈRES EN CARTES SWIPABLES (MOBILE) & GRILLE (PC) ==================== */}
      <section
        id="programmes"
        className={`py-14 sm:py-20 transition-colors ${
          isDark ? 'bg-[#0b1326]' : 'bg-[#f0f9ff]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-8 sm:mb-12">
            <div className="min-w-0">
              <span className={`font-extrabold text-xs uppercase tracking-widest ${isDark ? 'text-cyan-400' : 'text-[#0891b2]'}`}>
                Filières de Formation
              </span>
              <h2 className={`mt-1.5 text-2xl sm:text-4xl font-black tracking-tight mb-0 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                Nos Programmes d&apos;Entraînement
              </h2>
              <p className={`md:hidden text-xs mt-1.5 mb-0 font-semibold ${isDark ? 'text-cyan-300/80' : 'text-[#0891b2]'}`}>
                Faites glisser horizontalement ou filtrez par âge →
              </p>
            </div>

            {/* Puces de filtre rapides tactiles >= 48px */}
            <div
              className={`max-w-full flex items-center gap-1.5 p-1.5 rounded-2xl border overflow-x-auto scrollbar-none ${
                isDark
                  ? 'bg-slate-900/90 border-cyan-500/20'
                  : 'bg-white border-cyan-600/25 shadow-sm'
              }`}
            >
              {[
                { id: 'all', label: 'Toutes' },
                { id: 'apprentissage', label: '5-7 ans' },
                { id: 'perfectionnement', label: '8-10 ans' },
                { id: 'competition', label: 'Compétition' },
              ].map((tab) => {
                const active = selectedProgramFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectProgramFilter(tab.id)}
                    className={`min-h-[48px] px-4 rounded-xl text-xs font-extrabold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#0891b2] to-blue-600 text-white shadow-sm'
                        : isDark
                          ? 'text-slate-300 hover:text-white'
                          : 'text-[#071a38] hover:bg-cyan-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile (< md) : Carrousel Horizontal Swipable du doigt */}
          <div className="md:hidden">
            <div
              ref={programsSliderRef}
              onScroll={handleProgramsScroll}
              className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-3 -mx-4 px-4 scrollbar-none"
            >
              {visibleProgrammes.map((prog) => (
                <div
                  key={`mobile-${prog.id}`}
                  className={`snap-center shrink-0 ${
                    visibleProgrammes.length === 1 ? 'w-full' : 'w-[86vw] max-w-[360px]'
                  } rounded-3xl p-6 flex flex-col justify-between relative ${
                    prog.featured
                      ? isDark
                        ? 'bg-gradient-to-b from-slate-900 to-cyan-950/60 border-2 border-cyan-400/60 shadow-xl'
                        : 'bg-white border-2 border-[#0891b2] shadow-lg shadow-cyan-900/10'
                      : isDark
                        ? 'bg-slate-900/90 border border-cyan-500/20'
                        : 'bg-white border border-cyan-600/25 shadow-sm'
                  }`}
                >
                  {prog.featured && (
                    <div className="inline-flex self-start mb-3 px-3 py-1 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-[10px] uppercase tracking-wider">
                      Le plus demandé
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                          isDark
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                            : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/30'
                        }`}
                      >
                        {prog.ageBadge}
                      </span>
                      <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                        {prog.subtitle}
                      </span>
                    </div>

                    <h3 className={`text-xl font-black mb-2 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                      {prog.title}
                    </h3>
                    <p className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      {prog.desc}
                    </p>

                    <ul className={`space-y-2.5 text-xs mb-6 list-none p-0 ${isDark ? 'text-slate-200' : 'text-[#071a38]'}`}>
                      {prog.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#0891b2] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={`/inscription?programme=${prog.id}`}
                    className={`min-h-[48px] w-full rounded-2xl text-center font-extrabold text-sm flex items-center justify-center gap-2 no-underline transition ${
                      prog.featured
                        ? 'bg-gradient-to-r from-[#0891b2] to-blue-600 text-white shadow-md'
                        : isDark
                          ? 'bg-slate-800 text-white border border-white/10'
                          : 'bg-[#ecfeff] text-[#071a38] border border-[#0891b2]/35'
                    }`}
                  >
                    <span>{prog.cta}</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              ))}
            </div>

            {visibleProgrammes.length > 1 && (
              <div className="flex items-center justify-center gap-2 mt-2">
                {visibleProgrammes.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Afficher ${p.title}`}
                    onClick={() => {
                      hapticTap();
                      const el = programsSliderRef.current;
                      if (el) {
                        const cardW = el.firstElementChild?.getBoundingClientRect().width || 300;
                        el.scrollTo({ left: idx * (cardW + 16), behavior: 'smooth' });
                      }
                      setActiveProgramSlide(idx);
                    }}
                    className={`h-2.5 rounded-full transition-all border-0 cursor-pointer ${
                      activeProgramSlide === idx
                        ? 'w-7 bg-[#0891b2]'
                        : isDark
                          ? 'w-2.5 bg-slate-700'
                          : 'w-2.5 bg-cyan-200'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Desktop (>= md) : Grille 2 cols Tablette, 3 cols PC */}
          <div className={`hidden md:grid gap-6 ${visibleProgrammes.length === 1 ? 'max-w-xl mx-auto' : 'md:grid-cols-2 lg:grid-cols-3'}`}>
            {visibleProgrammes.map((prog) => (
              <motion.div
                key={`desktop-${prog.id}`}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-3xl p-7 flex flex-col justify-between relative transition-all ${
                  prog.featured
                    ? isDark
                      ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-cyan-950/50 border-2 border-cyan-400/60 shadow-2xl shadow-cyan-500/10'
                      : 'bg-white border-2 border-[#0891b2] shadow-xl shadow-cyan-900/10'
                    : isDark
                      ? 'bg-slate-900/90 border border-cyan-500/20 hover:border-cyan-400/40'
                      : 'bg-white border border-cyan-600/20 shadow-md hover:shadow-xl'
                }`}
              >
                {prog.featured && (
                  <div className="absolute -top-3.5 right-6 px-3 py-1 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-md">
                    Le plus demandé
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                        isDark
                          ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/25'
                          : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/30'
                      }`}
                    >
                      {prog.ageBadge}
                    </span>
                    <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      {prog.subtitle}
                    </span>
                  </div>

                  <h3 className={`text-2xl font-black mb-2 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                    {prog.title}
                  </h3>
                  <p className={`text-sm mb-6 leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                    {prog.desc}
                  </p>

                  <ul className={`space-y-3 text-sm mb-8 list-none p-0 ${isDark ? 'text-slate-200' : 'text-[#071a38]'}`}>
                    {prog.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#0891b2] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={`/inscription?programme=${prog.id}`}
                  className={`min-h-[48px] w-full rounded-2xl text-center font-extrabold text-sm transition flex items-center justify-center gap-2 no-underline ${
                    prog.featured
                      ? 'bg-gradient-to-r from-[#0891b2] to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/25'
                      : isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-white'
                        : 'bg-[#ecfeff] hover:bg-cyan-100 text-[#071a38] border border-[#0891b2]/35'
                  }`}
                >
                  <span>{prog.cta}</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Vague douce vers Écosystème Mode Terrain */}
      <WaveDivider
        fillClass={isDark ? 'fill-[#070b14]' : 'fill-white'}
        bgClass={isDark ? 'bg-[#0b1326]' : 'bg-[#f0f9ff]'}
      />

      {/* ==================== MODE TERRAIN & CHRONOS ANIMÉS ==================== */}
      <section id="digital" className="py-14 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className={`rounded-3xl border p-5 sm:p-10 lg:p-14 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center transition-all backdrop-blur-xl ${
            isDark
              ? 'bg-gradient-to-br from-slate-900/90 via-slate-900/80 to-cyan-950/50 border-cyan-400/25 shadow-2xl'
              : 'bg-gradient-to-br from-white via-[#f8fdff] to-[#ecfeff] border-cyan-600/25 shadow-xl shadow-cyan-950/5'
          }`}
        >
          <div className="lg:col-span-6 min-w-0 w-full">
            <span
              className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border inline-block ${
                isDark
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                  : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/35'
              }`}
            >
              Mode Terrain · Club Connecté
            </span>
            <h2
              className={`mt-4 text-2xl sm:text-4xl font-black tracking-tight leading-tight ${
                isDark ? 'text-white' : 'text-[#071a38]'
              }`}
            >
              QR Pass &amp; Chronos lisibles jusque sur le bord du bassin.
            </h2>
            <p className={`mt-3 text-sm sm:text-base leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
              Une interface optimisée plein soleil en Mode Clair et accès instantané à votre Pass d&apos;entrée et vos records :
            </p>

            {/* Sélecteur 3 modules (>= 48px tactile) */}
            <div className="mt-6 space-y-3">
              {[
                {
                  id: 'chronos',
                  icon: Timer,
                  title: 'Chronos Officiels & Courbe 50m Nage Libre',
                  desc: 'Tracé de progression, records personnels (PB) et évolution après chaque test au bassin.',
                },
                {
                  id: 'qr',
                  icon: QrCode,
                  title: 'QR Pass Plein Écran (Luminosité Maximale)',
                  desc: 'Ouverture en 1 tap depuis la barre du bas pour un pointage rapide à l’entrée de la piscine.',
                },
                {
                  id: 'famille',
                  icon: Users,
                  title: 'Profil Famille Multi-Enfants & Fratries',
                  desc: 'Un seul compte parent pour suivre tous vos enfants avec remises fratrie automatiques.',
                },
              ].map((mod) => {
                const Icon = mod.icon;
                const active = activeDigitalTab === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setActiveDigitalTab(mod.id);
                    }}
                    className={`min-h-[60px] w-full p-4 rounded-2xl border text-left flex items-start gap-3.5 transition cursor-pointer ${
                      active
                        ? isDark
                          ? 'bg-cyan-500/15 border-cyan-400/60 shadow-md shadow-cyan-500/10'
                          : 'bg-[#ecfeff] border-[#0891b2] shadow-sm'
                        : isDark
                          ? 'bg-slate-950/50 border-slate-800 hover:border-cyan-500/35'
                          : 'bg-white border-slate-200 hover:border-[#0891b2]/45'
                    }`}
                  >
                    <div
                      className={`p-2.5 rounded-xl shrink-0 transition ${
                        active
                          ? 'bg-[#0891b2] text-white'
                          : isDark
                            ? 'bg-slate-800 text-cyan-400'
                            : 'bg-cyan-50 text-[#0891b2]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className={`text-sm font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                        {mod.title}
                      </h4>
                      <p className={`text-xs mb-0 leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                        {mod.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Écran Interactif Dynamique (s'adapte en Mode Clair haute lisibilité extérieur) */}
          <div className="lg:col-span-6 min-w-0 w-full">
            <div
              className={`rounded-3xl p-5 sm:p-7 shadow-2xl border backdrop-blur-xl transition-colors ${
                isDark
                  ? 'bg-slate-950/90 border-cyan-400/30 text-slate-100'
                  : 'bg-white border-2 border-[#0891b2]/40 text-[#071a38]'
              }`}
            >
              <div
                className={`flex items-center justify-between pb-4 border-b mb-5 ${
                  isDark ? 'border-slate-800' : 'border-cyan-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <img
                    src="/logo.jpg"
                    alt="Ovia Sport"
                    className="w-10 h-10 rounded-xl object-cover border-2 border-cyan-400"
                  />
                  <div>
                    <p className={`text-sm font-black mb-0 flex items-center gap-2 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                      <span>Mode Terrain · Live</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    </p>
                    <p className={`text-[11px] mb-0 flex items-center gap-1 font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      <ShieldCheck className="w-3.5 h-3.5" /> Haute lisibilité bord de bassin
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-mono font-black px-2.5 py-1 rounded-lg border ${
                    isDark
                      ? 'bg-slate-900 text-cyan-300 border-slate-700'
                      : 'bg-[#ecfeff] text-[#0891b2] border-[#0891b2]/30'
                  }`}
                >
                  2026 / 2027
                </span>
              </div>

              <AnimatePresence mode="wait">
                {activeDigitalTab === 'chronos' && (
                  <motion.div
                    key="chronos"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                  >
                    <div className="grid grid-cols-3 gap-2 sm:gap-2.5 mb-5">
                      <div
                        className={`p-2.5 sm:p-3 rounded-2xl border ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-[#f0f9ff] border-cyan-200'
                        }`}
                      >
                        <p className={`text-[10px] mb-0 truncate font-bold ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>50m NL</p>
                        <p className={`text-sm sm:text-lg font-black mt-0.5 mb-0 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>28.45s</p>
                        <span className={`text-[10px] font-extrabold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>-1.20s PB</span>
                      </div>
                      <div
                        className={`p-2.5 sm:p-3 rounded-2xl border ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-[#f0f9ff] border-cyan-200'
                        }`}
                      >
                        <p className={`text-[10px] mb-0 truncate font-bold ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>Assiduité</p>
                        <p className={`text-sm sm:text-lg font-black mt-0.5 mb-0 ${isDark ? 'text-cyan-400' : 'text-[#0891b2]'}`}>96%</p>
                        <span className={`text-[10px] truncate block font-semibold ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>24/25 séan.</span>
                      </div>
                      <div
                        className={`p-2.5 sm:p-3 rounded-2xl border ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-[#f0f9ff] border-cyan-200'
                        }`}
                      >
                        <p className={`text-[10px] mb-0 truncate font-bold ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>Catégorie</p>
                        <p className={`text-sm sm:text-lg font-black mt-0.5 mb-0 truncate ${isDark ? 'text-white' : 'text-[#071a38]'}`}>Benjamins</p>
                        <span className={`text-[10px] font-extrabold truncate block ${isDark ? 'text-cyan-400' : 'text-[#0891b2]'}`}>FAN</span>
                      </div>
                    </div>

                    {/* Courbe 50m Nage Libre avec Tracé Animé Progressif au viewport */}
                    <div
                      className={`p-4 rounded-2xl border mb-5 ${
                        isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-cyan-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className={`flex items-center gap-1.5 font-extrabold ${isDark ? 'text-slate-200' : 'text-[#071a38]'}`}>
                          <Sparkles className="w-3.5 h-3.5 text-[#0891b2]" />
                          Progression 50m Nage Libre
                        </span>
                        <span className={`font-mono text-[11px] font-black ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                          Record PB ⚡
                        </span>
                      </div>
                      <svg viewBox="0 0 320 65" className="w-full h-16 overflow-visible">
                        <defs>
                          <linearGradient id="proSparklineGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#0891b2" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#0891b2" stopOpacity="0.0" />
                          </linearGradient>
                          <linearGradient id="proSparklineStroke" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#0284c7" />
                            <stop offset="60%" stopColor="#06b6d4" />
                            <stop offset="100%" stopColor="#10b981" />
                          </linearGradient>
                        </defs>
                        <line
                          x1="10"
                          y1="12"
                          x2="310"
                          y2="12"
                          stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(8,145,178,0.16)'}
                          strokeDasharray="3 3"
                        />
                        <line
                          x1="10"
                          y1="36"
                          x2="310"
                          y2="36"
                          stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(8,145,178,0.16)'}
                          strokeDasharray="3 3"
                        />
                        <line
                          x1="10"
                          y1="58"
                          x2="310"
                          y2="58"
                          stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(8,145,178,0.16)'}
                          strokeDasharray="3 3"
                        />
                        <motion.path
                          d="M 15,52 Q 95,46 160,34 T 245,22 T 305,10 L 305,62 L 15,62 Z"
                          fill="url(#proSparklineGrad)"
                          initial={{ opacity: 0 }}
                          whileInView={{ opacity: 1 }}
                          viewport={{ once: false, amount: 0.4 }}
                          transition={{ duration: 0.9, delay: 0.2 }}
                        />
                        <motion.path
                          d="M 15,52 Q 95,46 160,34 T 245,22 T 305,10"
                          fill="none"
                          stroke="url(#proSparklineStroke)"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          initial={{ pathLength: 0 }}
                          whileInView={{ pathLength: 1 }}
                          viewport={{ once: false, amount: 0.4 }}
                          transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
                        />
                        <circle cx="15" cy="52" r="3.5" fill="#0284c7" />
                        <circle cx="160" cy="34" r="3.5" fill="#06b6d4" />
                        <circle cx="245" cy="22" r="3.5" fill="#14b8a6" />
                        <circle cx="305" cy="10" r="8" fill="#10b981" opacity="0.25" className="animate-ping" />
                        <circle cx="305" cy="10" r="4.5" fill="#10b981" />
                      </svg>
                      <div className={`flex justify-between text-[10px] font-mono font-bold mt-1.5 ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>
                        <span>Nov (29.65s)</span>
                        <span>Déc (29.10s)</span>
                        <span>Jan (28.75s)</span>
                        <span className={isDark ? 'text-emerald-400 font-black' : 'text-emerald-700 font-black'}>
                          Fév (28.45s)
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeDigitalTab === 'qr' && (
                  <motion.div
                    key="qr"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className={`p-5 rounded-2xl border mb-5 text-center ${
                      isDark
                        ? 'bg-gradient-to-br from-slate-900 to-cyan-950/60 border-cyan-500/30'
                        : 'bg-[#ecfeff] border-[#0891b2]/40'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-500 text-[10px] font-black uppercase mb-3">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Contraste Maximal Terrain
                    </span>
                    <div className="w-28 h-28 mx-auto rounded-2xl bg-white p-3 flex items-center justify-center shadow-lg border-2 border-[#071a38] mb-3">
                      <QrCode className="w-20 h-20 text-[#071a38]" />
                    </div>
                    <p className={`text-sm font-black mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                      QR PASS PLEIN ÉCRAN
                    </p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      Ouverture instantanée en 1 tap depuis le bouton central en bas de l&apos;écran.
                    </p>
                  </motion.div>
                )}

                {activeDigitalTab === 'famille' && (
                  <motion.div
                    key="famille"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-2.5 mb-5"
                  >
                    {[
                      { name: 'Yanis B.', group: 'Perfectionnement · 9 ans', badge: '1er enfant', color: 'text-[#0891b2] bg-cyan-500/15' },
                      { name: 'Lina B.', group: 'Apprentissage · 6 ans', badge: '-10% Fratrie', color: 'text-emerald-600 bg-emerald-500/15' },
                      { name: 'Adam B.', group: 'Compétition · 12 ans', badge: '-20% Fratrie', color: 'text-amber-600 bg-amber-500/15' },
                    ].map((child, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-[#f8fdff] border-cyan-200'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-[#0891b2] font-black text-xs flex items-center justify-center">
                            {child.name[0]}
                          </div>
                          <div>
                            <div className={`text-xs font-extrabold ${isDark ? 'text-white' : 'text-[#071a38]'}`}>{child.name}</div>
                            <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-[#1e3a5f]'}`}>{child.group}</div>
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${child.color}`}>
                          {child.badge}
                        </span>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={handleQrPassOneTap}
                className={`min-h-[48px] w-full rounded-2xl font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer ${
                  isDark
                    ? 'bg-gradient-to-r from-cyan-500/25 to-blue-600/25 hover:from-cyan-500/35 hover:to-blue-600/35 border border-cyan-400/40 text-cyan-200'
                    : 'bg-gradient-to-r from-[#0891b2] to-blue-600 hover:from-cyan-600 hover:to-blue-500 text-white shadow-md'
                }`}
              >
                <Maximize2 className="w-4 h-4" />
                <span>Tester le Mode QR Pass 1-Tap</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Vague douce vers Infos Pratiques & FAQ */}
      <WaveDivider
        fillClass={isDark ? 'fill-[#0b1326]' : 'fill-[#f0f9ff]'}
        bgClass={isDark ? 'bg-[#070b14]' : 'bg-white'}
      />

      {/* ==================== INFOS PRATIQUES, BASSIN & FAQ ==================== */}
      <section
        id="infos-pratiques"
        className={`py-14 sm:py-20 transition-colors ${isDark ? 'bg-[#0b1326]' : 'bg-[#f0f9ff]'}`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14">
            <span className={`font-extrabold text-xs uppercase tracking-widest ${isDark ? 'text-cyan-400' : 'text-[#0891b2]'}`}>
              Organisation &amp; Démarches
            </span>
            <h2 className={`mt-2 text-2xl sm:text-4xl font-black tracking-tight ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
              Bassin, Horaires &amp; Questions Fréquentes
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Carte Complexe Aquatique */}
            <div
              className={`lg:col-span-5 min-w-0 w-full rounded-3xl border p-6 sm:p-8 backdrop-blur-lg transition-all ${
                isDark
                  ? 'bg-slate-900/80 border-cyan-500/20 shadow-xl'
                  : 'bg-white border-cyan-600/25 shadow-lg'
              }`}
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 rounded-2xl bg-cyan-500/15 text-[#0891b2]">
                  <Waves className="w-6 h-6" />
                </div>
                <div>
                  <h3 className={`text-lg sm:text-xl font-black mb-0 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                    Complexe Aquatique Olympique
                  </h3>
                  <p className={`text-xs font-bold mb-0 ${isDark ? 'text-cyan-400' : 'text-[#0891b2]'}`}>
                    Bassin Couvert Chauffé 28.0°C
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#0891b2] shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>Localisation du Complexe</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      Cité Olympique, Avenue des Sports · Lignes d&apos;eau réservées &amp; Parking sécurisé.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#0891b2] shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>Horaires d&apos;Accueil Secrétariat</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      Lundi au Samedi : 08h30 - 12h30 &amp; 14h00 - 19h30.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-[#0891b2] shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>Hotline &amp; Support WhatsApp</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      Permanence WhatsApp directe au <strong>0770 71 98 68</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>Sécurité &amp; Encadrement</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                      Surveillance continue par Maîtres-Nageurs Sauveteurs et staff certifié.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-7 pt-6 border-t border-cyan-500/20">
                <a
                  href="https://wa.me/213770719868?text=Bonjour,%20je%20souhaite%20obtenir%20des%20renseignements%20pour%20une%20inscription%20au%20club%20Ovia%20Sport."
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[48px] w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-md shadow-emerald-600/20 no-underline"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Contacter le Secrétariat sur WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Accordéon FAQ (boutons >= 48px) */}
            <div className="lg:col-span-7 min-w-0 w-full space-y-3">
              {faqItems.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                      isDark
                        ? 'bg-slate-900/75 border-slate-800'
                        : 'bg-white border-cyan-600/20 shadow-sm'
                    } ${isOpen ? 'ring-1 ring-[#0891b2]/50' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        setOpenFaqIndex(isOpen ? -1 : idx);
                      }}
                      className="min-h-[56px] w-full p-5 text-left flex items-center justify-between gap-4 cursor-pointer bg-transparent border-0"
                    >
                      <span
                        className={`text-sm sm:text-base font-extrabold transition-colors ${
                          isOpen
                            ? isDark ? 'text-cyan-400' : 'text-[#0891b2]'
                            : isDark ? 'text-slate-100' : 'text-[#071a38]'
                        }`}
                      >
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 shrink-0 text-[#0891b2] transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div
                        className={`px-5 pb-5 text-sm leading-relaxed border-t pt-3 ${
                          isDark ? 'border-slate-800 text-slate-300' : 'border-cyan-100 text-[#1e3a5f]'
                        }`}
                      >
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}

              <div
                className={`p-5 rounded-2xl border border-dashed flex flex-col sm:flex-row items-center justify-between gap-4 mt-5 ${
                  isDark ? 'border-cyan-500/35 bg-cyan-950/25' : 'border-[#0891b2]/45 bg-white'
                }`}
              >
                <div className="text-center sm:text-left">
                  <p className={`text-sm font-black mb-0.5 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                    Prêt à démarrer l&apos;aventure Ovia Sport ?
                  </p>
                  <p className={`text-xs mb-0 ${isDark ? 'text-slate-300' : 'text-[#1e3a5f]'}`}>
                    Les places sont limitées par couloir pour garantir la qualité technique.
                  </p>
                </div>
                <Link
                  to="/inscription"
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0891b2] to-blue-600 hover:from-cyan-500 hover:to-blue-500 px-6 text-xs font-extrabold text-white shadow-md transition shrink-0 no-underline"
                >
                  <span>S&apos;inscrire en ligne</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Réseaux Sociaux Officiels Facebook & Instagram avec QR Codes */}
          <div id="reseaux-sociaux" className="mt-10 sm:mt-12">
            <SocialQrCards socialLinks={socialLinks} isDark={isDark} />
          </div>
        </div>
      </section>

      {/* ==================== FOOTER EXÉCUTIF ==================== */}
      <footer
        className={`border-t pt-12 pb-10 transition-colors ${
          isDark ? 'bg-slate-950 border-slate-900 text-slate-400' : 'bg-white border-cyan-100 text-[#1e3a5f]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pb-8 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <img
                  src="/logo.jpg"
                  alt="Logo Ovia Sport"
                  className="w-10 h-10 rounded-xl object-cover border border-cyan-400/40"
                />
                <div>
                  <span className={`font-black tracking-wider text-base block ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                    OVIA SPORT
                  </span>
                  <span className="text-[10px] text-[#0891b2] uppercase tracking-wider font-extrabold">
                    Club Connecté · Natation
                  </span>
                </div>
              </div>
              <p className="text-xs leading-relaxed mb-0">
                Académie de natation professionnelle : formation, chronométrage en direct et pass numérique bord de bassin.
              </p>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-3 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                Filières Aquatiques
              </h4>
              <ul className="space-y-2 text-xs list-none p-0 m-0">
                <li>
                  <Link to="/inscription?programme=apprentissage" className="hover:text-[#0891b2] transition flex items-center gap-1.5 no-underline text-inherit">
                    <ChevronRight className="w-3 h-3 text-[#0891b2]" /> Apprentissage (5 - 7 ans)
                  </Link>
                </li>
                <li>
                  <Link to="/inscription?programme=perfectionnement" className="hover:text-[#0891b2] transition flex items-center gap-1.5 no-underline text-inherit">
                    <ChevronRight className="w-3 h-3 text-[#0891b2]" /> Perfectionnement (8 - 10 ans)
                  </Link>
                </li>
                <li>
                  <Link to="/inscription?programme=competition" className="hover:text-[#0891b2] transition flex items-center gap-1.5 no-underline text-inherit">
                    <ChevronRight className="w-3 h-3 text-[#0891b2]" /> Pôle Compétition &amp; Élite
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-3 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                Bassin &amp; Secrétariat
              </h4>
              <ul className="space-y-2 text-xs list-none p-0 m-0">
                <li className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#0891b2] shrink-0 mt-0.5" />
                  <span>Complexe Aquatique Olympique</span>
                </li>
                <li className="flex items-start gap-2">
                  <Clock className="w-4 h-4 text-[#0891b2] shrink-0 mt-0.5" />
                  <span>Lun - Sam : 08h30 - 19h30</span>
                </li>
                <li className="flex items-start gap-2">
                  <Phone className="w-4 h-4 text-[#0891b2] shrink-0 mt-0.5" />
                  <span>0770 71 98 68 (WhatsApp)</span>
                </li>
              </ul>
              <div className="flex items-center gap-2 mt-4">
                <a
                  href={socialLinks.facebook}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Page Facebook Ôvia Swim"
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 no-underline transition ${
                    isDark
                      ? 'bg-slate-900 border-slate-800 text-sky-300 hover:border-[#1877F2]'
                      : 'bg-[#f8fdff] border-cyan-200 text-[#1877F2] hover:border-[#1877F2]'
                  }`}
                >
                  <FacebookBrandIcon className="w-3.5 h-3.5" />
                  <span>Facebook</span>
                </a>
                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Page Instagram @oviaswim"
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 no-underline transition ${
                    isDark
                      ? 'bg-slate-900 border-slate-800 text-pink-300 hover:border-pink-400'
                      : 'bg-[#f8fdff] border-cyan-200 text-[#dd2a7b] hover:border-pink-400'
                  }`}
                >
                  <InstagramBrandIcon className="w-3.5 h-3.5" />
                  <span>Instagram</span>
                </a>
              </div>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-3 ${isDark ? 'text-white' : 'text-[#071a38]'}`}>
                Espaces &amp; Terrain
              </h4>
              <ul className="space-y-2 text-xs mb-3 list-none p-0 m-0">
                <li>
                  <Link to="/adherent" className="hover:text-[#0891b2] transition flex items-center gap-1.5 no-underline text-inherit">
                    <User className="w-3.5 h-3.5 text-[#0891b2]" /> Profil Adhérent &amp; Famille
                  </Link>
                </li>
                <li>
                  <Link to="/scanner" className="hover:text-[#0891b2] transition flex items-center gap-1.5 no-underline text-inherit">
                    <QrCode className="w-3.5 h-3.5 text-[#0891b2]" /> Scanner Entraîneurs
                  </Link>
                </li>
              </ul>
              <Link
                to="/login"
                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold transition no-underline ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                    : 'bg-[#f8fdff] border-cyan-200 text-[#071a38] hover:border-[#0891b2]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" /> Administration Staff
                </span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs opacity-80">
            <p className="mb-0">© 2026 Ovia Sport · Club de Natation Connecté.</p>
            <span>Protection des données (Loi 18-07) · Agrément Sportif</span>
          </div>
        </div>
      </footer>

      {/* ==================== BOTTOM NAVIGATION BAR MATERIAL 3 (MOBILE & TABLETTE < lg) ==================== */}
      <nav
        aria-label="Navigation mobile Material 3"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-40 safe-bottom border-t backdrop-blur-xl shadow-2xl ${
          isDark
            ? 'bg-[#071226]/95 border-cyan-500/25'
            : 'bg-white/95 border-[#0891b2]/25'
        }`}
      >
        <div className="h-[68px] px-2 grid grid-cols-4 items-center gap-1">
          {/* 1. Accueil */}
          <button
            type="button"
            onClick={() => handleScrollToSection('top', 'accueil')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-transparent border-0 cursor-pointer transition ${
              activeNavTab === 'accueil'
                ? isDark ? 'text-cyan-300' : 'text-[#0891b2]'
                : isDark ? 'text-slate-400' : 'text-[#1e3a5f]'
            }`}
          >
            <div
              className={`px-3.5 py-1 rounded-full transition ${
                activeNavTab === 'accueil'
                  ? isDark ? 'bg-cyan-400/20' : 'bg-cyan-500/15'
                  : ''
              }`}
            >
              <Home className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-extrabold leading-none">Accueil</span>
          </button>

          {/* 2. Filières */}
          <button
            type="button"
            onClick={() => handleScrollToSection('programmes', 'filieres')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl bg-transparent border-0 cursor-pointer transition ${
              activeNavTab === 'filieres'
                ? isDark ? 'text-cyan-300' : 'text-[#0891b2]'
                : isDark ? 'text-slate-400' : 'text-[#1e3a5f]'
            }`}
          >
            <div
              className={`px-3.5 py-1 rounded-full transition ${
                activeNavTab === 'filieres'
                  ? isDark ? 'bg-cyan-400/20' : 'bg-cyan-500/15'
                  : ''
              }`}
            >
              <Compass className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-extrabold leading-none">Filières</span>
          </button>

          {/* 3. QR Pass (MIS EN AVANT POUR LE PASSAGE AU BASSIN — 1 TAP) */}
          <button
            type="button"
            onClick={handleQrPassOneTap}
            className="min-h-[54px] flex flex-col items-center justify-center -mt-3 bg-transparent border-0 cursor-pointer group"
          >
            <div className="w-14 h-11 rounded-2xl bg-gradient-to-tr from-[#0891b2] via-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-cyan-500/40 ring-2 ring-white dark:ring-[#071226] group-active:scale-95 transition-transform">
              <QrCode className="w-5 h-5" />
            </div>
            <span className={`text-[10px] font-black mt-0.5 leading-none ${isDark ? 'text-cyan-300' : 'text-[#0891b2]'}`}>
              QR Pass
            </span>
          </button>

          {/* 4. Profil / Famille */}
          <Link
            to="/adherent"
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl no-underline transition ${
              isDark ? 'text-slate-300 hover:text-cyan-300' : 'text-[#071a38] hover:text-[#0891b2]'
            }`}
          >
            <div className="px-3.5 py-1 rounded-full">
              <User className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-extrabold leading-none">Profil / Famille</span>
          </Link>
        </div>
      </nav>

      {/* ==================== MODALE QR PASS TERRAIN 1-TAP (LUMINOSITÉ MAXIMALE) ==================== */}
      <AnimatePresence>
        {qrPassModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-white text-[#071a38] flex flex-col items-center justify-center p-4"
          >
            <div className="w-full max-w-sm rounded-3xl border-2 border-[#071a38]/15 shadow-2xl p-6 bg-white text-center relative">
              <button
                type="button"
                onClick={() => setQrPassModalOpen(false)}
                aria-label="Fermer QR Pass"
                className="min-w-[48px] min-h-[48px] absolute top-3 right-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#071a38] flex items-center justify-center border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-50 text-[#0891b2] border border-[#0891b2]/30 text-[10px] font-black uppercase tracking-wider mb-3">
                <Sparkles className="w-3.5 h-3.5" /> Mode Terrain · Contraste Maximal
              </div>

              {savedMember ? (
                <>
                  <h3 className="text-xl font-black text-[#071a38] mb-0.5">
                    {savedMember.prenom} {savedMember.nom?.toUpperCase()}
                  </h3>
                  <p className="text-xs font-bold text-[#0891b2] mb-4">
                    {savedMember.groupes?.nom || savedMember.groupe || 'Section Natation'}
                  </p>

                  {/* QR Code HD sur fond blanc pur */}
                  <div className="p-4 rounded-3xl bg-white border-2 border-[#071a38] inline-block mb-4 shadow-md">
                    <QRCodeSVG
                      value={String(savedMember.token_qr || savedMember.id || 'OVS-PASS')}
                      size={220}
                      level="H"
                      includeMargin={false}
                      fgColor="#000000"
                    />
                  </div>

                  {savedMemberAccess && (
                    <div className="mb-3">
                      <span
                        className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-black border"
                        style={{
                          backgroundColor: savedMemberAccess.badgeBg,
                          color: savedMemberAccess.color,
                          borderColor: savedMemberAccess.border,
                        }}
                      >
                        {savedMemberAccess.label} · {savedMemberAccess.sublabel}
                      </span>
                    </div>
                  )}

                  <div className="font-mono text-xs font-black text-[#071a38] bg-slate-100 py-2 px-3 rounded-xl mb-4">
                    {savedMember.token_qr || savedMember.id}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQrPassModalOpen(false);
                        navigate('/adherent?tab=performances');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl bg-[#ecfeff] border border-[#0891b2]/40 text-[#071a38] font-extrabold text-xs cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Timer className="w-4 h-4 text-[#0891b2]" /> Mes Chronos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQrPassModalOpen(false);
                        navigate('/adherent');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl bg-[#071a38] text-white font-extrabold text-xs cursor-pointer flex items-center justify-center gap-1.5 border-0"
                    >
                      <User className="w-4 h-4 text-cyan-400" /> Mon Profil
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 mx-auto rounded-3xl bg-[#ecfeff] border-2 border-[#0891b2]/40 flex items-center justify-center text-[#0891b2] mb-4">
                    <QrCode className="w-10 h-10" />
                  </div>
                  <h3 className="text-xl font-black text-[#071a38] mb-2">
                    Pass d&apos;Accès Bassin (QR Pass)
                  </h3>
                  <p className="text-xs sm:text-sm text-[#1e3a5f] leading-relaxed mb-5">
                    Connectez-vous une seule fois avec votre numéro et date de naissance : votre QR Pass s&apos;ouvrira ensuite ici en <strong>1 tap</strong> devant la borne d&apos;entrée.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQrPassModalOpen(false);
                      navigate('/adherent?qr=1');
                    }}
                    className="min-h-[50px] w-full rounded-2xl bg-gradient-to-r from-[#0891b2] to-blue-600 text-white font-black text-sm cursor-pointer border-0 flex items-center justify-center gap-2 shadow-lg"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Activer mon QR Pass maintenant</span>
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export { HomePage as LandingPage };
