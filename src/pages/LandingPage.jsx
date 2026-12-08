import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Trophy,
  Users,
  Activity,
  QrCode,
  ArrowRight,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  Timer,
  ChevronRight,
  Menu,
  X,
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
  UserPlus,
  HeartHandshake
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { supabase } from '../supabaseClient';
import { getSwimmingCategory } from '../utils/swimmingCategories';

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] } }
};

const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } }
};

export default function HomePage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [activeDigitalTab, setActiveDigitalTab] = useState('chronos'); // 'qr' | 'chronos' | 'famille'
  const [selectedProgramFilter, setSelectedProgramFilter] = useState('all'); // 'all' | 'apprentissage' | 'perfectionnement' | 'competition'
  const [birthYearInput, setBirthYearInput] = useState('2016');
  const [scrolled, setScrolled] = useState(false);
  const [liveClubStats, setLiveClubStats] = useState({
    groupesCount: 6,
    inscriptionsOpen: true
  });

  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const isNativeAndroid = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  // Effet de profondeur sur la navbar au scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Chargement léger d'informations live du club (groupes actifs & statut inscriptions)
  useEffect(() => {
    let active = true;
    const fetchPublicOverview = async () => {
      try {
        const [{ count }, { data: setting }] = await Promise.all([
          supabase.from('groupes').select('*', { count: 'exact', head: true }),
          supabase.from('club_settings').select('value').eq('key', 'inscriptions_ouvertes').maybeSingle()
        ]);
        if (!active) return;
        setLiveClubStats({
          groupesCount: count && count > 0 ? count : 6,
          inscriptionsOpen: setting?.value === undefined ? true : Boolean(setting.value)
        });
      } catch {
        // Garde les valeurs par défaut hors-ligne
      }
    };
    fetchPublicOverview();
    return () => { active = false; };
  }, []);

  // Calculateur interactif de catégorie FANA pour les parents
  const detectedCategory = useMemo(() => {
    const yr = parseInt(birthYearInput, 10);
    if (!yr || yr < 1950 || yr > new Date().getFullYear() - 3) return null;
    const cat = getSwimmingCategory(`${yr}-06-15`);
    let recommendedProg = 'apprentissage';
    let recommendedTitle = 'Apprentissage (École de Natation)';
    if (yr <= 2015 && yr >= 2012) {
      recommendedProg = 'competition';
      recommendedTitle = 'Pôle Compétition & Chronométrage';
    } else if (yr <= 2018 && yr >= 2015) {
      recommendedProg = 'perfectionnement';
      recommendedTitle = 'Perfectionnement (Technique 4 Nages)';
    } else if (yr < 2012) {
      recommendedProg = 'competition';
      recommendedTitle = 'Élite, Performance & Compétition';
    }
    return { ...cat, recommendedProg, recommendedTitle };
  }, [birthYearInput]);

  const faqItems = [
    {
      question: "Quelles sont les pièces obligatoires à fournir pour le dossier ?",
      answer: "Pour finaliser votre adhésion, vous devez fournir : 1 photo d'identité récente (smartphone accepté), un certificat médical officiel d'aptitude à la natation (ou formulaire du club téléchargeable en ligne), un extrait de naissance ou pièce d'identité, et le règlement de la licence/cotisation."
    },
    {
      question: "Comment se déroule la séance de test de niveau préalable ?",
      answer: "Dès votre pré-inscription validée, une évaluation aquatique de 15 minutes est organisée avec notre staff qualifié. Cette séance permet d'évaluer l'aisance technique, la flottaison et la respiration afin d'orienter l'enfant dans le groupe le plus stimulant et sécurisé."
    },
    {
      question: "Comment fonctionne la carte d'accès digitale QR Pass et le Compte Famille ?",
      answer: "Dès validation de votre dossier, votre Espace Adhérent génère un badge numérique individuel sécurisé. Si plusieurs enfants d'une même famille sont inscrits, un seul accès permet de suivre toute la fratrie et de bénéficier automatiquement des remises familiales (-10% dès le 2e enfant, -20% dès le 3e)."
    }
  ];

  const programmes = [
    {
      id: 'apprentissage',
      ageBadge: 'ENFANTS 5 - 7 ANS',
      subtitle: 'École de Natation',
      title: 'Apprentissage',
      desc: "Acquérir l'aisance aquatique en toute confiance, vaincre l'appréhension et maîtriser les bases techniques.",
      accent: 'cyan',
      featured: false,
      cta: 'Inscrire mon enfant',
      features: [
        'Familiarisation et sécurité aquatique complète',
        'Équilibre, flottaison ventrale et dorsale',
        'Respiration aquatique et immersion en douceur',
        'Initiation progressive aux mouvements de nage'
      ]
    },
    {
      id: 'perfectionnement',
      ageBadge: 'ENFANTS 8 - 10 ANS',
      subtitle: 'Technique 4 Nages',
      title: 'Perfectionnement',
      desc: 'Maîtrise des 4 nages (crawl, dos, brasse, papillon), perfectionnement des virages culbutes et endurance.',
      accent: 'blue',
      featured: true,
      cta: 'Rejoindre ce groupe',
      features: [
        'Correction biomécanique des 4 nages officielles',
        'Maîtrise des départs plongés et virages culbutes',
        "Développement de l'endurance aquatique et régularité",
        'Validation des paliers techniques & suivi chronos'
      ]
    },
    {
      id: 'competition',
      ageBadge: 'POUSSINS À SENIORS',
      subtitle: 'Pôle Compétition',
      title: 'Compétition & Élite',
      desc: "Filière sportive pour les nageurs motivés visant le chronomètre, l'exigence technique et les meetings officiels FAN.",
      accent: 'indigo',
      featured: false,
      cta: 'Intégrer le pôle Compétition',
      features: [
        'Entraînements dynamiques axés vitesse et explosivité',
        'Départs sur plots et chronométrage live bord de bassin',
        'Préparation physique adaptée et suivi des records (PB)',
        'Engagement aux meetings régionaux et nationaux'
      ]
    }
  ];

  const visibleProgrammes = selectedProgramFilter === 'all'
    ? programmes
    : programmes.filter(p => p.id === selectedProgramFilter);

  return (
    <div className={`min-h-screen font-sans transition-colors duration-300 selection:bg-cyan-500 selection:text-slate-950 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0 ${
      isDark ? 'bg-[#070b14] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
    }`}>

      {/* ==================== NAVBAR UNIFIÉE (PC & ANDROID SAFE-AREA) ==================== */}
      <header className={`fixed top-0 left-0 right-0 z-50 safe-top transition-all duration-300 ${
        scrolled
          ? isDark
            ? 'bg-slate-950/92 backdrop-blur-xl border-b border-slate-800/80 shadow-lg shadow-black/25'
            : 'bg-white/95 backdrop-blur-xl border-b border-slate-200/90 shadow-md'
          : isDark
            ? 'bg-slate-950/55 backdrop-blur-md border-b border-white/5'
            : 'bg-slate-950/45 backdrop-blur-md border-b border-white/10'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          {/* Logo officiel Ovia Sport */}
          <button
            type="button"
            className="flex items-center gap-2.5 sm:gap-3 cursor-pointer select-none bg-transparent border-0 p-0 text-left"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <img
              src="/logo.jpg"
              alt="Logo Ovia Sport"
              className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl object-cover border-2 border-cyan-400/70 shadow-lg shadow-cyan-500/20 bg-white shrink-0"
            />
            <div>
              <span className={`text-base sm:text-xl font-black tracking-wider block leading-none ${
                !scrolled || isDark ? 'text-white' : 'text-slate-900'
              }`}>
                OVIA <span className="text-cyan-400">SPORT</span>
              </span>
              <span className={`block text-[9px] sm:text-[10px] uppercase tracking-widest font-bold mt-0.5 ${
                !scrolled || isDark ? 'text-cyan-300/90' : 'text-cyan-700'
              }`}>
                Aquatic Club · Natation
              </span>
            </div>
          </button>

          {/* Liens Desktop */}
          <nav className={`hidden lg:flex items-center gap-7 text-sm font-semibold transition-colors ${
            !scrolled || isDark ? 'text-slate-200' : 'text-slate-700'
          }`}>
            <a href="#excellence" className="hover:text-cyan-400 transition-colors no-underline">Le Club</a>
            <a href="#programmes" className="hover:text-cyan-400 transition-colors no-underline">Filières & FANA</a>
            <a href="#digital" className="hover:text-cyan-400 transition-colors no-underline">Écosystème Digital</a>
            <a href="#infos-pratiques" className="hover:text-cyan-400 transition-colors no-underline">Bassin & FAQ</a>
          </nav>

          {/* Actions Desktop */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Changer le thème"
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition cursor-pointer ${
                !scrolled || isDark
                  ? 'border-white/15 bg-white/10 text-amber-300 hover:bg-white/20'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              to="/adherent"
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold transition no-underline flex items-center gap-1.5 ${
                !scrolled || isDark
                  ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-cyan-500 hover:text-cyan-700'
              }`}
            >
              <User className="w-3.5 h-3.5 text-cyan-400" />
              <span>Espace Membre</span>
            </Link>

            <Link
              to="/login"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold transition no-underline flex items-center gap-1.5 ${
                !scrolled || isDark
                  ? 'border-white/10 bg-slate-900/70 text-slate-300 hover:text-white hover:border-white/25'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
              }`}
              title="Connexion Staff & Direction"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Staff</span>
            </Link>

            <Link
              to="/inscription"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-cyan-500/25 transition no-underline"
            >
              <span>S'inscrire</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Actions Mobile / Android Header */}
          <div className="md:hidden flex items-center gap-2">
            <Link
              to="/login"
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border no-underline flex items-center gap-1 ${
                !scrolled || isDark
                  ? 'bg-white/10 border-white/15 text-white'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              <Lock className="w-3 h-3 text-cyan-400" />
              <span>Staff</span>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Changer le thème"
              className={`p-2 rounded-xl border transition cursor-pointer ${
                !scrolled || isDark
                  ? 'bg-white/10 border-white/15 text-amber-300'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Menu"
              className={`p-2 rounded-xl border transition cursor-pointer ${
                !scrolled || isDark
                  ? 'bg-white/10 border-white/15 text-white'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Tiroir Menu Mobile */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className={`md:hidden overflow-hidden border-t ${
                isDark ? 'bg-slate-950/98 border-slate-800 text-slate-200' : 'bg-white border-slate-200 text-slate-800 shadow-2xl'
              }`}
            >
              <div className="px-4 py-4 space-y-2">
                <a href="#excellence" onClick={() => setMobileMenuOpen(false)} className="block py-2.5 px-3 rounded-xl font-semibold text-sm hover:bg-cyan-500/10 no-underline text-inherit">Le Club & Standards</a>
                <a href="#programmes" onClick={() => setMobileMenuOpen(false)} className="block py-2.5 px-3 rounded-xl font-semibold text-sm hover:bg-cyan-500/10 no-underline text-inherit">Programmes & Calculateur FANA</a>
                <a href="#digital" onClick={() => setMobileMenuOpen(false)} className="block py-2.5 px-3 rounded-xl font-semibold text-sm hover:bg-cyan-500/10 no-underline text-inherit">Suivi Digital & QR Pass</a>
                <a href="#infos-pratiques" onClick={() => setMobileMenuOpen(false)} className="block py-2.5 px-3 rounded-xl font-semibold text-sm hover:bg-cyan-500/10 no-underline text-inherit">Bassin, Horaires & FAQ</a>

                <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2.5">
                  <Link
                    to="/adherent"
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-2.5 px-3 rounded-xl font-bold text-xs text-center border border-slate-300 dark:border-slate-700 no-underline text-inherit"
                  >
                    Espace Membre
                  </Link>
                  <Link
                    to="/inscription"
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-2.5 px-3 rounded-xl font-bold text-xs text-center bg-gradient-to-r from-cyan-500 to-blue-600 text-white no-underline"
                  >
                    S'inscrire →
                  </Link>
                </div>

                {!isNativeAndroid && (
                  <a
                    href="/downloads/Ovia-Sport.apk"
                    download="Ovia-Sport.apk"
                    onClick={() => setMobileMenuOpen(false)}
                    className="mt-2 w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 no-underline shadow-md"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Télécharger l'App Android (APK)</span>
                  </a>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ==================== HERO OLYMPIQUE SPLIT (PC) & APP-NATIVE (ANDROID) ==================== */}
      <section className="relative pt-28 pb-16 sm:pt-36 sm:pb-24 lg:pt-40 lg:pb-28 overflow-hidden bg-[#060b16] text-white">
        {/* Arrière-plan aquatique haute définition avec overlay dynamique */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-25 scale-105"
          style={{ backgroundImage: "url('https://images.unsplash.com/photo-1519315901367-f34ff9154487?q=80&w=2070&auto=format&fit=crop')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-slate-950/80 to-cyan-950/75" />

        {/* Halos aquatiques animés */}
        <motion.div
          animate={{ scale: [1, 1.12, 1], opacity: [0.22, 0.35, 0.22] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full bg-cyan-500/25 blur-[130px] pointer-events-none"
        />
        <motion.div
          animate={{ scale: [1.08, 0.96, 1.08], opacity: [0.18, 0.3, 0.18] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute bottom-0 right-0 w-[420px] h-[420px] rounded-full bg-blue-600/25 blur-[120px] pointer-events-none"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">

            {/* Colonne Gauche : Identité Club & Actions Principales */}
            <motion.div
              initial="hidden"
              animate="visible"
              variants={staggerContainer}
              className="lg:col-span-7 text-center lg:text-left"
            >
              {/* Pill Statut Saison Live */}
              <motion.div variants={fadeUp} className="inline-flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-6">
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[11px] font-extrabold uppercase tracking-wider backdrop-blur-md">
                  <span className={`w-2 h-2 rounded-full ${liveClubStats.inscriptionsOpen ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                  {liveClubStats.inscriptionsOpen ? 'Inscriptions Saison 2026/2027 Ouvertes' : 'Saison Sportive 2026/2027 en cours'}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-slate-300 text-[11px] font-bold">
                  <Waves className="w-3.5 h-3.5 text-sky-400" />
                  Bassin Couvert 28°C
                </span>
              </motion.div>

              {/* Titre Principal */}
              <motion.h1
                variants={fadeUp}
                className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08] text-white"
              >
                L'Excellence Aquatique <br className="hidden sm:block" />
                au service de{' '}
                <span className="bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-400 bg-clip-text text-transparent">
                  chaque nageur.
                </span>
              </motion.h1>

              <motion.p
                variants={fadeUp}
                className="mt-5 text-sm sm:text-lg text-slate-300 max-w-2xl mx-auto lg:mx-0 leading-relaxed"
              >
                De la première immersion en École de Natation jusqu'aux chronomètres des championnats, <strong className="text-white">Ovia Sport</strong> combine encadrement certifié, sécurité absolue et suivi numérique en temps réel (QR Pass, Chronos & Espace Famille).
              </motion.p>

              {/* Boutons CTA principaux (Harmonie PC + Mobile) */}
              <motion.div
                variants={fadeUp}
                className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3"
              >
                <Link
                  to="/inscription"
                  className="group inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-7 py-4 text-sm sm:text-base font-extrabold text-white shadow-xl shadow-cyan-500/25 transition-all hover:-translate-y-0.5 no-underline"
                >
                  <span>Rejoindre le Club</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>

                <Link
                  to="/adherent"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md px-6 py-4 text-sm sm:text-base font-bold text-white transition no-underline"
                >
                  <QrCode className="w-4 h-4 text-cyan-400" />
                  <span>Mon Espace Adhérent</span>
                </Link>

                {!isNativeAndroid && (
                  <a
                    href="/downloads/Ovia-Sport.apk"
                    download="Ovia-Sport.apk"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/40 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition-all hover:-translate-y-0.5 no-underline"
                    title="Installer l'application native Ovia Sport sur Android (mises à jour automatiques)"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>App Android</span>
                    <Download className="w-3.5 h-3.5 opacity-80" />
                  </a>
                )}
              </motion.div>

              {/* Tuiles d'accès rapide Style App Mobile (Affichées uniquement sur Smartphone/Android) */}
              <motion.div
                variants={fadeUp}
                className="mt-7 grid grid-cols-2 gap-2.5 md:hidden text-left"
              >
                <Link
                  to="/adherent"
                  className="p-3.5 rounded-2xl bg-white/8 border border-white/10 backdrop-blur-md flex items-center gap-3 no-underline text-white active:scale-95 transition"
                >
                  <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">Mon QR Pass</div>
                    <div className="text-[10px] text-slate-400 truncate">Badge & Chronos</div>
                  </div>
                </Link>

                <a
                  href="https://wa.me/213770719868?text=Bonjour%20Ovia%20Sport,%20je%20souhaite%20des%20renseignements."
                  target="_blank"
                  rel="noreferrer"
                  className="p-3.5 rounded-2xl bg-white/8 border border-white/10 backdrop-blur-md flex items-center gap-3 no-underline text-white active:scale-95 transition"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">Secrétariat</div>
                    <div className="text-[10px] text-slate-400 truncate">0770 71 98 68</div>
                  </div>
                </a>
              </motion.div>
            </motion.div>

            {/* Colonne Droite : Carte Live Interactive "OVIA PRO HUD" (PC & Tablette) */}
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
              className="lg:col-span-5"
            >
              <div className="relative rounded-3xl bg-slate-900/85 border border-white/15 backdrop-blur-xl p-5 sm:p-6 shadow-2xl shadow-cyan-950/50">
                {/* En-tête carte Live */}
                <div className="flex items-center justify-between pb-4 border-b border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
                      <Waves className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <span>Bassin Olympique · Live</span>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      </div>
                      <div className="text-[11px] text-slate-400">Eau chauffée 28.0°C · {liveClubStats.groupesCount} groupes actifs</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-black text-cyan-300 uppercase">
                    PRO ERP
                  </span>
                </div>

                {/* Aperçu 3 KPI visuels */}
                <div className="grid grid-cols-3 gap-2.5 my-4">
                  <div className="p-3 rounded-2xl bg-slate-950/80 border border-white/5 text-center">
                    <div className="text-lg sm:text-xl font-black text-cyan-400">4 Nages</div>
                    <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Méthode FAN</div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950/80 border border-white/5 text-center">
                    <div className="text-lg sm:text-xl font-black text-emerald-400">-20%</div>
                    <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Remise Fratrie</div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-950/80 border border-white/5 text-center">
                    <div className="text-lg sm:text-xl font-black text-white">100%</div>
                    <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Digital & QR</div>
                  </div>
                </div>

                {/* Mini-Calculateur Catégorie FANA Direct dans le Hero */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-500/10 to-indigo-500/10 border border-sky-400/25">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Simulateur Catégorie FANA
                    </span>
                    <span className="text-[10px] text-slate-400">Instantané</span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <label htmlFor="hero-birth-year" className="text-xs text-slate-300 font-semibold shrink-0">
                      Année de naissance :
                    </label>
                    <input
                      id="hero-birth-year"
                      type="number"
                      min="1960"
                      max="2023"
                      value={birthYearInput}
                      onChange={(e) => setBirthYearInput(e.target.value)}
                      className="w-24 px-3 py-1.5 rounded-xl bg-slate-950 border border-sky-500/40 text-white font-mono font-black text-sm text-center outline-none focus:border-cyan-400"
                    />
                  </div>

                  {detectedCategory ? (
                    <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase"
                            style={{ backgroundColor: detectedCategory.badgeBg, color: detectedCategory.color }}
                          >
                            {detectedCategory.catBadge}
                          </span>
                          <span className="text-xs font-bold text-white truncate">
                            {detectedCategory.age} ans
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 mt-1 truncate">
                          Filière conseillée : <strong className="text-cyan-300">{detectedCategory.recommendedTitle}</strong>
                        </div>
                      </div>
                      <Link
                        to={`/inscription?programme=${detectedCategory.recommendedProg}`}
                        className="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-[11px] shrink-0 no-underline transition"
                      >
                        Inscrire →
                      </Link>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-2 mb-0">
                      Saisissez une année entre 1960 et 2022 pour connaître la catégorie officielle.
                    </p>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ==================== BARRE DE CONFIANCE & PILLIERS (FLUIDE PC / MOBILE) ==================== */}
      <section id="excellence" className="py-16 sm:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={fadeUp}
          className="text-center max-w-3xl mx-auto mb-12 sm:mb-16"
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-600 dark:text-cyan-400 font-bold text-[11px] uppercase tracking-widest">
            <Award className="w-3.5 h-3.5" /> Standard Professionnel
          </span>
          <h2 className={`mt-3 text-2xl sm:text-4xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Pourquoi les familles choisissent Ovia Sport ?
          </h2>
          <p className={`mt-3 text-sm sm:text-base ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Une structure moderne pensée pour la sécurité des enfants, la performance des compétiteurs et la sérénité des parents.
          </p>
        </motion.div>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          variants={staggerContainer}
          className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {[
            {
              icon: Trophy,
              color: 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20',
              title: 'Compétition & Excellence',
              desc: 'Planification annuelle, préparation physique et engagements aux championnats régionaux et nationaux FAN.'
            },
            {
              icon: Users,
              color: 'bg-blue-500/10 text-blue-500 border-blue-500/20',
              title: 'Groupes Homogènes',
              desc: "Évaluation de niveau dès l'inscription et jauges strictes par couloir pour un apprentissage sûr et rapide."
            },
            {
              icon: Activity,
              color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
              title: 'Chronos & Courbes Live',
              desc: 'Chronométrage bord de bassin synchronisé automatiquement sur le profil de chaque nageur et parent.'
            },
            {
              icon: HeartHandshake,
              color: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
              title: 'Comptes Familles & Fratries',
              desc: 'Suivi unifié de tous vos enfants sur un seul espace avec remises automatiques (-10% et -20%).'
            }
          ].map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={i}
                variants={fadeUp}
                className={`p-6 rounded-3xl border transition-all group hover:-translate-y-1 ${
                  isDark
                    ? 'bg-slate-900/70 border-slate-800 hover:border-cyan-500/40'
                    : 'bg-white border-slate-200/90 hover:border-cyan-500/50 shadow-sm hover:shadow-xl'
                }`}
              >
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-5 group-hover:scale-110 transition-transform ${item.color}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className={`text-lg font-extrabold mb-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {item.title}
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {item.desc}
                </p>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      {/* ==================== PROGRAMMES INTERACTIFS (FILTRABLES PC & MOBILE) ==================== */}
      <section id="programmes" className={`py-16 sm:py-24 border-y transition-colors ${
        isDark ? 'bg-slate-900/35 border-slate-800/80' : 'bg-slate-100/70 border-slate-200'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-14">
            <div>
              <span className="text-cyan-500 font-bold text-xs uppercase tracking-widest">Filières de Formation</span>
              <h2 className={`mt-2 text-2xl sm:text-4xl font-black tracking-tight mb-0 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Nos Programmes d'Entraînement
              </h2>
            </div>

            {/* Filtre rapide par filière (super fluide sur Android & PC) */}
            <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-none">
              {[
                { id: 'all', label: 'Toutes les filières' },
                { id: 'apprentissage', label: '5 - 7 ans' },
                { id: 'perfectionnement', label: '8 - 10 ans' },
                { id: 'competition', label: 'Compétition' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedProgramFilter(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedProgramFilter === tab.id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`grid gap-6 ${visibleProgrammes.length === 1 ? 'max-w-xl mx-auto' : 'lg:grid-cols-3'}`}>
            {visibleProgrammes.map(prog => (
              <motion.div
                key={prog.id}
                layout
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-3xl p-7 sm:p-8 flex flex-col justify-between relative transition-all ${
                  prog.featured
                    ? isDark
                      ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-cyan-950/40 border-2 border-cyan-500/60 shadow-2xl shadow-cyan-500/10'
                      : 'bg-gradient-to-b from-white via-white to-cyan-50/70 border-2 border-cyan-500/60 shadow-xl shadow-cyan-500/15'
                    : isDark
                      ? 'bg-slate-900/90 border border-slate-800 hover:border-slate-700'
                      : 'bg-white border border-slate-200/90 shadow-md hover:shadow-xl'
                }`}
              >
                {prog.featured && (
                  <div className="absolute -top-3.5 right-6 px-3 py-1 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-md">
                    Le plus demandé
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
                      {prog.ageBadge}
                    </span>
                    <span className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {prog.subtitle}
                    </span>
                  </div>

                  <h3 className={`text-2xl font-black mb-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {prog.title}
                  </h3>
                  <p className={`text-sm mb-6 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {prog.desc}
                  </p>

                  <ul className={`space-y-3 text-sm mb-8 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {prog.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={`/inscription?programme=${prog.id}`}
                  className={`w-full py-3.5 rounded-2xl text-center font-extrabold text-sm transition flex items-center justify-center gap-2 no-underline ${
                    prog.featured
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/30'
                      : isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200'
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

      {/* ==================== ÉCOSYSTÈME DIGITAL INTERACTIF (3 APERÇUS LIVE) ==================== */}
      <section id="digital" className="py-16 sm:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`rounded-3xl border p-6 sm:p-10 lg:p-14 grid lg:grid-cols-12 gap-10 items-center transition-all ${
          isDark
            ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/60 border-slate-800 shadow-2xl'
            : 'bg-gradient-to-br from-white via-white to-sky-50 border-slate-200/90 shadow-xl'
        }`}>
          <div className="lg:col-span-6">
            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              TECHNOLOGIE OVIA SPORT
            </span>
            <h2 className={`mt-4 text-2xl sm:text-4xl font-black tracking-tight leading-tight ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              Votre club dans votre poche, sur PC et Android.
            </h2>
            <p className={`mt-3 text-sm sm:text-base leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Cliquez sur un module ci-dessous pour découvrir l'expérience digitale offerte gratuitement à chaque adhérent et parent :
            </p>

            {/* Sélecteur interactif 3 modules */}
            <div className="mt-6 space-y-3">
              {[
                {
                  id: 'chronos',
                  icon: Timer,
                  title: 'Chronos Officiels & Courbe de Progression',
                  desc: 'Records personnels (PB), temps 25m/50m et évolution graphique après chaque test au bassin.'
                },
                {
                  id: 'qr',
                  icon: QrCode,
                  title: 'Carte Digitale QR Pass (Mode Tourniquet)',
                  desc: "Passage sans contact à l'entrée, suivi du forfait de séances et reçus de cotisation en PDF."
                },
                {
                  id: 'famille',
                  icon: Users,
                  title: 'Compte Famille Multi-Enfants & Fratries',
                  desc: 'Un seul accès parent pour basculer entre vos enfants en 1 clic avec remises fratries automatiques.'
                }
              ].map((mod) => {
                const Icon = mod.icon;
                const active = activeDigitalTab === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setActiveDigitalTab(mod.id)}
                    className={`w-full p-4 rounded-2xl border text-left flex items-start gap-3.5 transition cursor-pointer ${
                      active
                        ? isDark
                          ? 'bg-cyan-500/10 border-cyan-500/50 shadow-md shadow-cyan-500/10'
                          : 'bg-sky-50 border-sky-400 shadow-sm'
                        : isDark
                          ? 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 transition ${
                      active
                        ? 'bg-cyan-500 text-slate-950'
                        : isDark ? 'bg-slate-800 text-cyan-400' : 'bg-sky-100 text-cyan-700'
                    }`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className={`text-sm font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {mod.title}
                      </h4>
                      <p className={`text-xs mb-0 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {mod.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Écran Interactif Dynamique (Mockup Mobile / Tablet Pro) */}
          <div className="lg:col-span-6">
            <div className="bg-slate-950 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                <div className="flex items-center gap-3">
                  <img
                    src="/logo.jpg"
                    alt="Ovia Sport"
                    className="w-10 h-10 rounded-xl object-cover border-2 border-cyan-400"
                  />
                  <div>
                    <p className="text-sm font-extrabold text-white mb-0 flex items-center gap-2">
                      <span>Espace Adhérent · Live</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    </p>
                    <p className="text-[11px] text-emerald-400 mb-0 flex items-center gap-1 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" /> Synchronisé PC & Android
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono bg-slate-900 px-2.5 py-1 rounded-lg text-cyan-400 border border-slate-800">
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
                    <div className="grid grid-cols-3 gap-2.5 mb-5">
                      <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
                        <p className="text-[10px] text-slate-400 mb-0">50m Nage Libre</p>
                        <p className="text-lg font-black text-white mt-0.5 mb-0">28.45s</p>
                        <span className="text-[10px] text-emerald-400 font-bold">-1.20s PB</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
                        <p className="text-[10px] text-slate-400 mb-0">Assiduité</p>
                        <p className="text-lg font-black text-cyan-400 mt-0.5 mb-0">96%</p>
                        <span className="text-[10px] text-slate-400">24/25 séances</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
                        <p className="text-[10px] text-slate-400 mb-0">Catégorie</p>
                        <p className="text-lg font-black text-white mt-0.5 mb-0">Benjamin</p>
                        <span className="text-[10px] text-cyan-400 font-bold">Qualifié FAN</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 mb-5">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="text-slate-400 flex items-center gap-1.5 font-medium">
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                          Progression 50m Nage Libre
                        </span>
                        <span className="font-mono text-[11px] text-emerald-400 font-bold">Record PB ⚡</span>
                      </div>
                      <svg viewBox="0 0 320 65" className="w-full h-16 overflow-visible">
                        <defs>
                          <linearGradient id="proSparklineGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
                          </linearGradient>
                          <linearGradient id="proSparklineStroke" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#38bdf8" />
                            <stop offset="60%" stopColor="#06b6d4" />
                            <stop offset="100%" stopColor="#10b981" />
                          </linearGradient>
                        </defs>
                        <line x1="10" y1="12" x2="310" y2="12" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                        <line x1="10" y1="36" x2="310" y2="36" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                        <line x1="10" y1="58" x2="310" y2="58" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                        <path d="M 15,52 Q 95,46 160,34 T 245,22 T 305,10 L 305,62 L 15,62 Z" fill="url(#proSparklineGrad)" />
                        <path d="M 15,52 Q 95,46 160,34 T 245,22 T 305,10" fill="none" stroke="url(#proSparklineStroke)" strokeWidth="3" strokeLinecap="round" />
                        <circle cx="15" cy="52" r="3.5" fill="#38bdf8" />
                        <circle cx="160" cy="34" r="3.5" fill="#06b6d4" />
                        <circle cx="245" cy="22" r="3.5" fill="#2dd4bf" />
                        <circle cx="305" cy="10" r="8" fill="#10b981" opacity="0.25" className="animate-ping" />
                        <circle cx="305" cy="10" r="4.5" fill="#10b981" />
                      </svg>
                      <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1.5">
                        <span>Nov (29.65s)</span>
                        <span>Déc (29.10s)</span>
                        <span>Jan (28.75s)</span>
                        <span className="text-emerald-400 font-bold">Fév (28.45s)</span>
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
                    className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-cyan-950/60 border border-cyan-500/30 mb-5 text-center"
                  >
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase mb-3">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Accès Bassin Autorisé
                    </span>
                    <div className="w-28 h-28 mx-auto rounded-2xl bg-white p-3 flex items-center justify-center shadow-lg mb-3">
                      <QrCode className="w-20 h-20 text-slate-950" />
                    </div>
                    <p className="text-sm font-black text-white mb-0.5">PASS NUMÉRIQUE WALLET</p>
                    <p className="text-xs text-slate-400 mb-0">
                      Mode Plein Écran haute luminosité pour un pointage instantané à la borne d'entrée.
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
                      { name: 'Yanis B.', group: 'Perfectionnement · 9 ans', badge: '1er enfant', color: 'text-sky-400 bg-sky-500/15' },
                      { name: 'Lina B.', group: 'Apprentissage · 6 ans', badge: '-10% Fratrie', color: 'text-emerald-400 bg-emerald-500/15' },
                      { name: 'Adam B.', group: 'Compétition · 12 ans', badge: '-20% Fratrie', color: 'text-amber-400 bg-amber-500/15' }
                    ].map((child, idx) => (
                      <div key={idx} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-cyan-300 font-black text-xs flex items-center justify-center">
                            {child.name[0]}
                          </div>
                          <div>
                            <div className="text-xs font-extrabold text-white">{child.name}</div>
                            <div className="text-[11px] text-slate-400">{child.group}</div>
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

              <Link
                to="/adherent"
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500/20 to-blue-600/20 hover:from-cyan-500/30 hover:to-blue-600/30 border border-cyan-500/40 text-center text-xs font-extrabold uppercase tracking-wider text-cyan-300 block transition no-underline"
              >
                Accéder à mon Espace Adhérent →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== INFOS PRATIQUES, BASSIN & FAQ ==================== */}
      <section id="infos-pratiques" className={`py-16 sm:py-24 border-t transition-colors ${
        isDark ? 'bg-slate-900/30 border-slate-800' : 'bg-slate-100/60 border-slate-200'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
            <span className="text-cyan-500 font-bold text-xs uppercase tracking-widest">Organisation & Démarches</span>
            <h2 className={`mt-2 text-2xl sm:text-4xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Bassin, Horaires & Questions Fréquentes
            </h2>
            <p className={`mt-3 text-sm sm:text-base ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Toutes les informations logistiques pour préparer votre rentrée aquatique au sein d'Ovia Sport.
            </p>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Carte Complexe Aquatique */}
            <div className={`lg:col-span-5 rounded-3xl border p-6 sm:p-8 transition-all ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 shadow-xl'
                : 'bg-white border-slate-200 shadow-lg'
            }`}>
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 rounded-2xl bg-cyan-500/10 text-cyan-500">
                  <Waves className="w-6 h-6" />
                </div>
                <div>
                  <h3 className={`text-lg sm:text-xl font-black mb-0 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Complexe Aquatique Olympique
                  </h3>
                  <p className="text-xs text-cyan-600 dark:text-cyan-400 font-semibold mb-0">
                    Bassin Couvert Chauffé 28°C
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-cyan-500 shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-bold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>Localisation du Complexe</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Cité Olympique, Avenue des Sports · Lignes d'eau réservées & Parking adhérents sécurisé.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-cyan-500 shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-bold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>Horaires d'Accueil Secrétariat</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Lundi au Samedi : 08h30 - 12h30 & 14h00 - 19h30. Fermé le Vendredi matin.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-cyan-500 shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-bold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>Hotline & Support WhatsApp</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Permanence téléphonique et WhatsApp directe au <strong>0770 71 98 68</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <p className={`font-bold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>Sécurité & Encadrement</p>
                    <p className={`text-xs mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Surveillance continue assurée par des Maîtres-Nageurs Sauveteurs et un staff certifié.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-7 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <a
                  href="https://wa.me/213770719868?text=Bonjour,%20je%20souhaite%20obtenir%20des%20renseignements%20pour%20une%20inscription%20au%20club%20Ovia%20Sport."
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-md shadow-emerald-600/20 no-underline"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Contacter le Secrétariat sur WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Accordéon FAQ */}
            <div className="lg:col-span-7 space-y-3">
              {faqItems.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                      isDark
                        ? 'bg-slate-900/60 border-slate-800'
                        : 'bg-white border-slate-200 shadow-sm'
                    } ${isOpen ? 'ring-1 ring-cyan-500/40' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                      className="w-full p-5 text-left flex items-center justify-between gap-4 cursor-pointer bg-transparent border-0"
                    >
                      <span className={`text-sm sm:text-base font-bold transition-colors ${
                        isOpen ? 'text-cyan-500' : isDark ? 'text-slate-200' : 'text-slate-800'
                      }`}>
                        {item.question}
                      </span>
                      <ChevronDown className={`w-5 h-5 shrink-0 text-cyan-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`} />
                    </button>

                    {isOpen && (
                      <div className={`px-5 pb-5 text-sm leading-relaxed border-t pt-3 ${
                        isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-100 text-slate-600'
                      }`}>
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Encart CTA final */}
              <div className={`p-5 rounded-2xl border border-dashed flex flex-col sm:flex-row items-center justify-between gap-4 mt-5 ${
                isDark ? 'border-cyan-500/30 bg-cyan-950/20' : 'border-cyan-500/40 bg-cyan-50/50'
              }`}>
                <div className="text-center sm:text-left">
                  <p className={`text-sm font-extrabold mb-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Prêt à démarrer l'aventure Ovia Sport ?
                  </p>
                  <p className={`text-xs mb-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Les places sont limitées par couloir pour garantir la qualité technique.
                  </p>
                </div>
                <Link
                  to="/inscription"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-6 py-3 text-xs font-extrabold text-white shadow-md shadow-cyan-500/25 transition shrink-0 no-underline"
                >
                  <span>Pré-inscription en ligne</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== FOOTER EXÉCUTIF ==================== */}
      <footer className={`border-t pt-14 pb-10 transition-colors ${
        isDark ? 'bg-slate-950 border-slate-900 text-slate-400' : 'bg-white border-slate-200 text-slate-600'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <img
                  src="/logo.jpg"
                  alt="Logo Ovia Sport"
                  className="w-10 h-10 rounded-xl object-cover border border-cyan-400/40"
                />
                <div>
                  <span className={`font-black tracking-wider text-base block ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    OVIA SPORT
                  </span>
                  <span className="text-[10px] text-cyan-600 dark:text-cyan-400 uppercase tracking-wider font-bold">
                    Club Sportif · Natation
                  </span>
                </div>
              </div>
              <p className="text-xs leading-relaxed mb-4">
                Académie d'excellence et club de natation professionnel. Formation technique, encadrement agréé et plateforme digitale PC & Android.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-cyan-500/10 text-cyan-500 border border-cyan-500/20">
                  Staff Agréé
                </span>
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-blue-500/10 text-blue-500 border border-blue-500/20">
                  Saison 2026/2027
                </span>
              </div>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Filières Aquatiques
              </h4>
              <ul className="space-y-2.5 text-xs list-none p-0 m-0">
                <li><Link to="/inscription?programme=apprentissage" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><ChevronRight className="w-3 h-3 text-cyan-500" /> Apprentissage (5 - 7 ans)</Link></li>
                <li><Link to="/inscription?programme=perfectionnement" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><ChevronRight className="w-3 h-3 text-cyan-500" /> Perfectionnement (8 - 10 ans)</Link></li>
                <li><Link to="/inscription?programme=competition" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><ChevronRight className="w-3 h-3 text-cyan-500" /> Pôle Compétition & Élite</Link></li>
                <li><a href="#infos-pratiques" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><ChevronRight className="w-3 h-3 text-cyan-500" /> Stages Intensifs Vacances</a></li>
              </ul>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Bassin & Secrétariat
              </h4>
              <ul className="space-y-2.5 text-xs list-none p-0 m-0">
                <li className="flex items-start gap-2"><MapPin className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" /><span>Complexe Aquatique Olympique, Cité Olympique</span></li>
                <li className="flex items-start gap-2"><Clock className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" /><span>Lun - Sam : 08h30 - 19h30</span></li>
                <li className="flex items-start gap-2"><Phone className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" /><span>0770 71 98 68 (WhatsApp & Appels)</span></li>
              </ul>
            </div>

            <div>
              <h4 className={`text-xs font-extrabold uppercase tracking-wider mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Espaces & Application
              </h4>
              <ul className="space-y-2.5 text-xs mb-4 list-none p-0 m-0">
                <li><Link to="/adherent" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><User className="w-3.5 h-3.5 text-cyan-500" /> Portail Adhérent & Familles</Link></li>
                <li><Link to="/inscription" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><ArrowRight className="w-3.5 h-3.5 text-cyan-500" /> Pré-inscriptions 2026 / 2027</Link></li>
                <li><Link to="/scanner" className="hover:text-cyan-500 transition flex items-center gap-1.5 no-underline text-inherit"><QrCode className="w-3.5 h-3.5 text-cyan-500" /> Scanner Terrain Entraîneurs</Link></li>
              </ul>

              <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <Link
                  to="/login"
                  className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-300 hover:text-cyan-500 transition no-underline"
                >
                  <span className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Espace Admin & Staff
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p className="mb-0">© 2026 Ovia Sport. Excellence, Rigueur & Performance Aquatique.</p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <span>Protection des données (Loi 18-07)</span>
              <span>Agrément Sportif Officiel</span>
            </div>
          </div>
        </div>
      </footer>

      {/* ==================== BARRE DOCK NATIVE MOBILE / ANDROID (SAFE-BOTTOM) ==================== */}
      <nav
        aria-label="Navigation rapide mobile"
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 safe-bottom border-t backdrop-blur-xl shadow-2xl ${
          isDark
            ? 'bg-slate-950/95 border-slate-800/90'
            : 'bg-white/95 border-slate-200'
        }`}
      >
        <div className="h-16 px-2 flex items-center justify-around">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 px-2.5 bg-transparent border-0 cursor-pointer ${
              isDark ? 'text-cyan-400' : 'text-blue-600'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-bold">Accueil</span>
          </button>

          <a
            href="#programmes"
            className={`flex flex-col items-center justify-center gap-0.5 py-1 px-2.5 no-underline ${
              isDark ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Filières</span>
          </a>

          <Link
            to="/inscription"
            className="flex flex-col items-center justify-center -mt-5 no-underline group"
          >
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-cyan-500/35 border-2 border-white dark:border-slate-950 group-active:scale-95 transition-transform">
              <UserPlus className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-extrabold text-cyan-600 dark:text-cyan-400 mt-0.5">
              S'inscrire
            </span>
          </Link>

          <Link
            to="/adherent"
            className={`flex flex-col items-center justify-center gap-0.5 py-1 px-2.5 no-underline ${
              isDark ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <QrCode className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Membre</span>
          </Link>

          <Link
            to="/login"
            className={`flex flex-col items-center justify-center gap-0.5 py-1 px-2.5 no-underline ${
              isDark ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <Lock className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Staff</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}

export { HomePage as LandingPage };
