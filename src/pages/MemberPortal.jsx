import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { 
  LogOut, CreditCard, CheckCircle2, AlertTriangle, 
  User, Shield, ShieldCheck, Phone, Calendar, Megaphone,
  TrendingUp, Timer, Award, FileText, Waves, Download, 
  Maximize2, Copy, Check, Clock, Sparkles, RefreshCw, X,
  ArrowRight, Info, Flame, Smartphone, MessageCircle, Upload, Send, QrCode
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { 
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid 
} from 'recharts';
import jsPDF from 'jspdf';
import { getSwimmingCategory, getAthleteStoredPerformances, fetchAthleteCloudPerformances } from '../utils/swimmingCategories';
import { getCyclePresencesCount, getSmartAccess } from '../utils/athleteHelpers';
import { DEFAULT_SESSION_QUOTA } from '../config/constants';
import { formatDA } from '../utils/formatters';
import { loadClubLogoBase64 } from '../utils/pdfHelpers';
import { saveOrSharePdf } from '../utils/pdfExportHelper';
import { portalTranslations } from '../config/portalTranslations';
import MemberDocumentsSection from '../components/portal/MemberDocumentsSection';
import {
  DEFAULT_CLUB_WHATSAPP,
  fetchClubWhatsAppNumber,
  PARENT_WHATSAPP_TOPICS,
  openWhatsAppChat,
  buildWhatsAppUrl,
} from '../utils/whatsappHelper';
import { calculateAge } from '../utils/formatters';

const translations = portalTranslations;

export default function MemberPortal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsQrLaunch = searchParams.get('qr') === '1';
  const requestedTab = searchParams.get('tab');

  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem('ovs_member_lang') || 'fr';
    } catch {
      return 'fr';
    }
  });

  const t = translations[lang] || translations.fr;

  const handleLanguageChange = (newLang) => {
    setLang(newLang);
    try {
      localStorage.setItem('ovs_member_lang', newLang);
    } catch {}
  };

  const [session, setSession] = useState(() => {
    try {
      const stored = localStorage.getItem('member_session');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [loginData, setLoginData] = useState({ identifiant: '', date_naissance: '' });
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(() =>
    ['card', 'documents', 'performances', 'cotisations', 'annonces', 'info'].includes(requestedTab)
      ? requestedTab
      : 'card'
  );
  const [performances, setPerformances] = useState([]);
  const [presences, setPresences] = useState([]);
  const [familySiblings, setFamilySiblings] = useState([]);
  const [showFullscreenQR, setShowFullscreenQR] = useState(() => Boolean(wantsQrLaunch && session?.id));
  const [selectedPerfEvent, setSelectedPerfEvent] = useState('');
  const [copiedMatricule, setCopiedMatricule] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [clubWhatsapp, setClubWhatsapp] = useState(DEFAULT_CLUB_WHATSAPP);
  const [parentWaMessage, setParentWaMessage] = useState('');

  useEffect(() => {
    fetchClubWhatsAppNumber().then((num) => {
      if (num) setClubWhatsapp(num);
    });
    if (session?.id) {
      fetchAthleteData(session.id);
      loadPerformances(session.id);
      fetchPresences(session.id);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchFamilySiblings = async (athleteObj) => {
    if (!athleteObj?.id) return;
    try {
      const targetNom = (athleteObj.nom || '').trim();
      const targetPhone = (athleteObj.contact_urgence || athleteObj.telephone_tuteur || athleteObj.telephone || '').replace(/\D/g, '');
      if (!targetNom && !athleteObj.famille_id) {
        setFamilySiblings([]);
        return;
      }

      let query = supabase
        .from('athletes')
        .select(`*, cotisations (*), cartes_acces (*), groupes (*)`)
        .eq('est_actif', true);

      if (athleteObj.famille_id) {
        query = query.eq('famille_id', athleteObj.famille_id);
      } else {
        query = query.ilike('nom', targetNom);
      }

      const { data } = await query;
      if (Array.isArray(data) && data.length > 1) {
        const matchedSiblings = data.filter((a) => {
          if (a.id === athleteObj.id) return true;
          if (athleteObj.famille_id && a.famille_id === athleteObj.famille_id) return true;
          const sibPhone = (a.contact_urgence || a.telephone_tuteur || a.telephone || '').replace(/\D/g, '');
          if (targetPhone && targetPhone.length >= 8 && sibPhone && sibPhone.length >= 8) {
            return sibPhone.slice(-8) === targetPhone.slice(-8);
          }
          return false;
        });
        setFamilySiblings(matchedSiblings.length > 1 ? matchedSiblings : []);
      } else {
        setFamilySiblings([]);
      }
    } catch {
      setFamilySiblings([]);
    }
  };

  const handleSwitchSibling = (sibling) => {
    if (!sibling?.id || sibling.id === session?.id) return;
    setSession(sibling);
    localStorage.setItem('member_session', JSON.stringify(sibling));
    loadPerformances(sibling.id);
    fetchPresences(sibling.id);
    toast.success(`Profil basculé sur ${sibling.prenom} ${sibling.nom?.toUpperCase()}`, { icon: '👨‍👩‍👧‍👦' });
  };

  const fetchAthleteData = async (athleteId) => {
    try {
      setIsRefreshing(true);
      const { data, error } = await supabase
        .from('athletes')
        .select(`
          *,
          cotisations (*),
          cartes_acces (*),
          groupes (*)
        `)
        .eq('id', athleteId)
        .single();
      
      if (!error && data) {
        setSession(data);
        localStorage.setItem('member_session', JSON.stringify(data));
        fetchFamilySiblings(data);
      } else if (error && error.code === 'PGRST116') {
        handleLogout();
      }
    } catch (e) {
      console.error('fetchAthleteData error:', e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const fetchPresences = async (athleteId) => {
    try {
      const { data } = await supabase
        .from('presences')
        .select('*')
        .eq('athlete_id', athleteId)
        .order('date_scan', { ascending: false })
        .limit(30);
      setPresences(data || []);
    } catch (err) {
      console.warn('Presences fetch:', err);
    }
  };

  const loadPerformances = async (athleteId) => {
    try {
      const localPerfs = getAthleteStoredPerformances(athleteId);
      setPerformances(localPerfs);
      const syncedPerfs = await fetchAthleteCloudPerformances(athleteId);
      if (syncedPerfs) setPerformances(syncedPerfs);
    } catch {
      setPerformances([]);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      let matched = null;

      // 1. Connexion sécurisée via RPC PostgreSQL (zéro exposition anon SELECT *)
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('rpc_member_portal_login', {
          p_identifiant: String(loginData.identifiant || '').trim(),
          p_date_naissance: loginData.date_naissance,
        });
        if (!rpcErr && rpcData) {
          matched = rpcData;
        }
      } catch {
        // Fallback ci-dessous si la RPC v3 n'est pas encore déployée
      }

      // 2. Fallback rétro-compatible avant exécution de v3_security_and_integrity.sql
      if (!matched) {
        const { data, error } = await supabase
          .from('athletes')
          .select(`
            *,
            cotisations (*),
            cartes_acces (*),
            groupes (*)
          `)
          .eq('date_naissance', loginData.date_naissance);

        if (error) throw error;

        if (data && data.length > 0) {
          const queryClean = String(loginData.identifiant).trim().toLowerCase();
          const queryDigits = queryClean.replace(/\D/g, '');

          matched = data.find(a => {
            const qrToken = String(a.token_qr || '').trim().toLowerCase();
            const nom = String(a.nom || '').trim().toLowerCase();
            const prenom = String(a.prenom || '').trim().toLowerCase();
            const phone = String(a.telephone || '').replace(/\D/g, '');
            const phoneTuteur = String(a.telephone_tuteur || '').replace(/\D/g, '');

            if (qrToken && qrToken === queryClean) return true;
            if (queryDigits && queryDigits.length >= 8) {
              if (phone.includes(queryDigits) || queryDigits.includes(phone)) return true;
              if (phoneTuteur.includes(queryDigits) || queryDigits.includes(phoneTuteur)) return true;
            }
            if (nom === queryClean || prenom === queryClean) return true;
            if (`${nom} ${prenom}` === queryClean || `${prenom} ${nom}` === queryClean) return true;

            return false;
          }) || null;
        }
      }

      if (matched) {
        setSession(matched);
        localStorage.setItem('member_session', JSON.stringify(matched));
        loadPerformances(matched.id);
        fetchPresences(matched.id);
        fetchFamilySiblings(matched);
        if (wantsQrLaunch) {
          setShowFullscreenQR(true);
          setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('qr');
            return next;
          }, { replace: true });
        }
        toast.success(`${t.welcome} ${matched.prenom} !`);
      } else {
        toast.error(t.loginError);
      }
    } catch (err) {
      console.error(err);
      toast.error(t.loginError);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setSession(null);
    localStorage.removeItem('member_session');
    setPerformances([]);
    setPresences([]);
    toast.success(lang === 'ar' ? 'تم تسجيل الخروج' : 'Déconnexion réussie');
  };

  const handleCopyMatricule = () => {
    if (!session?.token_qr) return;
    navigator.clipboard.writeText(session.token_qr);
    setCopiedMatricule(true);
    toast.success(t.copied);
    setTimeout(() => setCopiedMatricule(false), 2000);
  };

  const handleDownloadReceipt = async (cotis) => {
    const toastId = toast.loading(lang === 'ar' ? 'جارٍ إنشاء الوصل...' : 'Génération du reçu...');
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const logoBase64 = await loadClubLogoBase64();
      const receiptNumber = `OVS-REC-${cotis.id ? cotis.id.substring(0, 8).toUpperCase() : Date.now().toString().slice(-6)}`;
      const datePaiementStr = cotis.date_paiement ? new Date(cotis.date_paiement).toLocaleDateString('fr-FR') : '-';
      const endDateStr = cotis.periode_couverte_fin ? new Date(cotis.periode_couverte_fin).toLocaleDateString('fr-FR') : '-';
      const athleteFullName = `${(session.nom || 'NOM').toUpperCase()} ${session.prenom || ''}`;

      doc.setFillColor(15, 23, 42); doc.rect(0, 0, 210, 6, 'F');
      doc.setFillColor(16, 185, 129); doc.rect(0, 6, 210, 2, 'F');
      if (logoBase64) doc.addImage(logoBase64, 'JPEG', 18, 14, 22, 22);

      doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(15, 23, 42);
      doc.text('OVIA SPORT CLUB', 45, 20);
      doc.setFontSize(9); doc.setTextColor(16, 185, 129);
      doc.text('REÇU OFFICIEL DE COTISATION ADHÉRENT', 45, 26);

      doc.setFillColor(248, 250, 252); doc.roundedRect(140, 13, 52, 24, 3, 3, 'F');
      doc.setFontSize(9); doc.setTextColor(15, 23, 42);
      doc.text(receiptNumber, 166, 21, { align: 'center' });
      doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(`Date : ${datePaiementStr}`, 166, 29, { align: 'center' });

      doc.setDrawColor(226, 232, 240); doc.line(18, 42, 192, 42);

      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text('ADHÉRENT BENEFICIAIRE :', 18, 52);
      doc.setFontSize(14); doc.setTextColor(15, 23, 42);
      doc.text(athleteFullName, 18, 60);

      doc.setFontSize(9); doc.setTextColor(100, 116, 139);
      doc.text(`Matricule : ${session.token_qr || session.id?.slice(0, 8) || '-'}`, 18, 67);
      doc.text(`Groupe : ${session.groupes?.nom || session.groupe || 'Membre Club'}`, 18, 73);

      doc.setFillColor(241, 245, 249); doc.roundedRect(18, 82, 174, 52, 4, 4, 'F');
      doc.setDrawColor(203, 213, 225); doc.roundedRect(18, 82, 174, 52, 4, 4, 'S');

      doc.setFontSize(11); doc.setTextColor(15, 23, 42);
      doc.text('DÉTAILS DU RÈGLEMENT', 24, 92);

      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text('Montant réglé :', 24, 102);
      doc.setFontSize(12); doc.setTextColor(16, 185, 129);
      doc.text(`${formatDA(cotis.montant_paye)}`, 75, 102);

      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text('Période couverte :', 24, 112);
      doc.setTextColor(15, 23, 42);
      doc.text(`Jusqu'au ${endDateStr}`, 75, 112);

      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text('Mode de paiement :', 24, 122);
      doc.setTextColor(15, 23, 42);
      doc.text(`${cotis.mode_paiement || 'Espèces'}`, 75, 122);

      doc.setFillColor(255, 255, 255); doc.roundedRect(110, 145, 82, 38, 3, 3, 'F');
      doc.setDrawColor(203, 213, 225); doc.roundedRect(110, 145, 82, 38, 3, 3, 'S');
      doc.setFontSize(8.5); doc.setTextColor(71, 85, 105);
      doc.text('Cachet numérique & Validation Ovia Sport', 115, 152);
      doc.setFontSize(7.5); doc.setTextColor(148, 163, 184);
      doc.text('Document généré via l\'Espace Adhérent officiel.', 115, 160);
      doc.text('Fait foi de paiement sous réserve d\'encaissement.', 115, 165);

      doc.setDrawColor(226, 232, 240); doc.line(18, 275, 192, 275);
      doc.setFontSize(7.5); doc.setTextColor(148, 163, 184);
      doc.text(`Document officiel Ovia Sport - Généré le ${new Date().toLocaleDateString('fr-FR')}`, 105, 282, { align: 'center' });

      await saveOrSharePdf(doc, `${receiptNumber}.pdf`);
      toast.success(lang === 'ar' ? 'تم تنزيل الوصل بنجاح !' : 'Reçu officiel téléchargé !', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('Erreur lors du téléchargement du reçu', { id: toastId });
    }
  };

  // Traitement intelligent des données
  const cotisationsList = useMemo(() => {
    if (!session?.cotisations || !Array.isArray(session.cotisations)) return [];
    return [...session.cotisations].sort((a, b) => new Date(b.date_paiement || 0) - new Date(a.date_paiement || 0));
  }, [session?.cotisations]);

  const latestCotis = useMemo(() => {
    if (cotisationsList.length === 0) return null;
    return [...cotisationsList].sort((a, b) => new Date(b.periode_couverte_fin || 0) - new Date(a.periode_couverte_fin || 0))[0];
  }, [cotisationsList]);

  const subscriptionStatus = useMemo(() => {
    if (!latestCotis?.periode_couverte_fin) {
      return {
        type: 'pending',
        label: t.statusPending,
        color: '#f59e0b',
        bg: 'rgba(245, 158, 11, 0.1)',
        border: 'rgba(245, 158, 11, 0.3)',
        daysText: '-',
        isOk: false,
        daysRemaining: -999
      };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(latestCotis.periode_couverte_fin);
    end.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24));

    if (diffDays >= 0) {
      const isNear = diffDays <= 7;
      return {
        type: isNear ? 'near' : 'active',
        label: t.statusActive,
        color: isNear ? '#f59e0b' : '#10b981',
        bg: isNear ? 'rgba(245, 158, 11, 0.1)' : 'rgba(16, 185, 129, 0.1)',
        border: isNear ? 'rgba(245, 158, 11, 0.3)' : 'rgba(16, 185, 129, 0.3)',
        daysText: `${diffDays} ${t.daysRemaining}`,
        isOk: true,
        daysRemaining: diffDays
      };
    } else {
      const pastDays = Math.abs(diffDays);
      return {
        type: 'expired',
        label: t.statusExpired,
        color: '#ef4444',
        bg: 'rgba(239, 68, 68, 0.1)',
        border: 'rgba(239, 68, 68, 0.3)',
        daysText: `${t.expiredSince} ${pastDays} ${t.days}`,
        isOk: false,
        daysRemaining: diffDays
      };
    }
  }, [latestCotis, t]);

  const categoryInfo = useMemo(() => {
    return session?.date_naissance ? getSwimmingCategory(session) : null;
  }, [session]);

  const medicalValid = Boolean(session?.certificat_medical_valide);
  const medicalUploadedPending = !medicalValid && Boolean(session?.certificat_medical);

  const cyclePresencesCount = useMemo(
    () => getCyclePresencesCount({ ...session, presences }),
    [session, presences]
  );
  const cycleAccessInfo = useMemo(
    () => getSmartAccess({ ...session, presences }),
    [session, presences]
  );
  const maxCycleSessions = DEFAULT_SESSION_QUOTA || 8;

  const groupInfo = useMemo(() => {
    if (session?.groupes) {
      return {
        nom: session.groupes.nom || 'Groupe Club',
        horaires: session.groupes.horaires || 'Séances régulières selon planning',
        entraineur: session.groupes.entraineur || 'Staff Technique Ovia Sport',
        bassin: session.groupes.bassin || 'Bassin Principal 50m'
      };
    }
    return {
      nom: session?.groupe || 'École de Natation / Loisir',
      horaires: 'Séances régulières selon planning',
      entraineur: 'Staff Technique Ovia Sport',
      bassin: 'Bassin Principal'
    };
  }, [session]);

  const thisMonthPresences = useMemo(() => {
    const curMonth = new Date().getMonth();
    const curYear = new Date().getFullYear();
    return presences.filter(p => {
      const d = new Date(p.date_scan);
      return d.getMonth() === curMonth && d.getFullYear() === curYear;
    }).length;
  }, [presences]);

  const availablePerfEvents = useMemo(() => {
    if (!Array.isArray(performances) || performances.length === 0) return [];
    const map = new Map();
    performances.forEach(p => {
      if (p?.event_id) {
        const existing = map.get(p.event_id);
        map.set(p.event_id, {
          id: p.event_id,
          label: p.event_label || p.event_id,
          count: (existing?.count || 0) + 1
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [performances]);

  const chartData = useMemo(() => {
    if (availablePerfEvents.length === 0) return [];
    const targetEventId = selectedPerfEvent && availablePerfEvents.some(e => e.id === selectedPerfEvent)
      ? selectedPerfEvent
      : availablePerfEvents[0].id;

    const perfs = performances
      .filter(p => p?.event_id === targetEventId)
      .sort((a, b) => new Date(a.date_perf || 0) - new Date(b.date_perf || 0));

    return perfs.map(p => {
      let dStr = '-';
      try {
        const d = new Date(p.date_perf);
        dStr = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      } catch {}
      return {
        date: dStr,
        temps: Number(p.seconds) || 0,
        chrono: String(p.chrono_str || '-'),
        label: String(p.event_label || targetEventId)
      };
    });
  }, [performances, availablePerfEvents, selectedPerfEvent]);

  const missingDocsCount = useMemo(() => {
    if (!session) return 0;
    const age = calculateAge(session.date_naissance);
    const isMinor = age !== null && age < 18;
    let missing = 0;
    if (!session.photo) missing++;
    if (!session.certificat_medical && !session.certificat_medical_valide) missing++;
    if (!session.extrait_naissance) missing++;
    if (isMinor && !session.autorisation_parentale) missing++;
    return missing;
  }, [session]);

  const whatsappRenewalLink = useMemo(() => {
    const message = `Bonjour Ovia Sport, je souhaite renouveler la cotisation de ${session?.prenom || ''} ${session?.nom || ''} (Matricule: ${session?.token_qr || '-'}). Pouvez-vous me confirmer les modalités ? Merci !`;
    return buildWhatsAppUrl(clubWhatsapp, message) || `https://wa.me/${DEFAULT_CLUB_WHATSAPP}`;
  }, [session, clubWhatsapp]);

  const whatsappLoginHelpLink = useMemo(() => {
    const message = "Bonjour, j'ai besoin d'aide pour accéder à l'espace adhérent Ovia Sport.";
    return buildWhatsAppUrl(clubWhatsapp, message) || `https://wa.me/${DEFAULT_CLUB_WHATSAPP}`;
  }, [clubWhatsapp]);

  // ==========================================
  // ÉCRAN 1 : CONNEXION ADHÉRENT MODERNE
  // ==========================================
  if (!session) {
    return (
      <div 
        className="min-h-screen flex flex-col justify-between font-sans relative overflow-hidden" 
        style={{
          background: 'radial-gradient(ellipse 90% 60% at 50% -10%, #0c2340 0%, #070d17 70%, #030712 100%)',
          color: '#f8fafc'
        }}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
      >
        {/* Cercles d'ambiance lumineux (Aquatic Glow) */}
        <div style={{ position: 'absolute', top: '-15%', left: '10%', width: '500px', height: '500px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(14, 165, 233, 0.18) 0%, transparent 70%)', filter: 'blur(60px)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: '-10%', right: '10%', width: '450px', height: '450px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(99, 102, 241, 0.15) 0%, transparent 70%)', filter: 'blur(60px)', pointerEvents: 'none' }} />

        {/* Top Navbar */}
        <header className="relative z-10 safe-top px-4 sm:px-6 py-4 sm:py-6 flex justify-between items-center max-w-6xl w-full mx-auto">
          <Link to="/" className="flex items-center gap-3 group text-decoration-none">
            <img
              src="/logo.jpg"
              alt="Ovia Sport"
              className="w-10 h-10 rounded-xl bg-white object-contain p-0.5 shadow-lg shadow-sky-500/20 border border-sky-400/40 group-hover:scale-105 transition-transform"
            />
            <div>
              <span className="font-extrabold text-lg tracking-wider text-white block leading-tight">OVIA SPORT</span>
              <span className="text-[10px] text-sky-400 font-bold tracking-widest block uppercase">Aquatic Club</span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {/* Lang Switch */}
            <div className="flex bg-white/10 backdrop-blur-md p-1 rounded-xl border border-white/15">
              <button 
                type="button"
                onClick={() => handleLanguageChange('fr')} 
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${lang === 'fr' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
              >
                FR
              </button>
              <button 
                type="button"
                onClick={() => handleLanguageChange('ar')} 
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${lang === 'ar' ? 'bg-sky-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
              >
                العربية
              </button>
            </div>

            <Link to="/" className="text-xs font-bold text-slate-300 hover:text-white px-3 py-1.5 rounded-xl border border-white/10 hover:border-white/20 transition-all hidden sm:inline-flex items-center gap-1.5">
              ← {lang === 'ar' ? 'الرئيسية' : 'Site public'}
            </Link>
          </div>
        </header>

        {/* Form Container */}
        <main className="relative z-10 flex-1 flex items-center justify-center p-4">
          <div 
            className="w-full max-w-md p-8 sm:p-10 rounded-3xl border border-white/15 shadow-2xl relative overflow-hidden"
            style={{
              background: 'rgba(15, 23, 42, 0.75)',
              backdropFilter: 'blur(20px)',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.7), 0 0 40px rgba(14, 165, 233, 0.1)'
            }}
          >
            {/* Header Badge */}
            <div className="text-center mb-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-widest mb-4 bg-sky-500/15 text-sky-400 border border-sky-500/30">
                <ShieldCheck size={14} />
                {t.portalBadge}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mb-2">
                {t.loginTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-xs mx-auto">
                {t.loginSubtitle}
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
              {/* Identifiant */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2 uppercase tracking-wider">
                  {t.identifiantLabel}
                </label>
                <div className="relative">
                  <div className={`absolute inset-y-0 ${lang === 'ar' ? 'right-0 pr-3.5' : 'left-0 pl-3.5'} flex items-center pointer-events-none text-slate-400`}>
                    <User size={18} />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder={t.identifiantPlaceholder}
                    value={loginData.identifiant}
                    onChange={(e) => setLoginData(prev => ({ ...prev, identifiant: e.target.value }))}
                    className={`w-full ${lang === 'ar' ? 'pr-11 pl-4' : 'pl-11 pr-4'} py-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-white placeholder-slate-500 text-sm font-medium focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 transition-all`}
                  />
                </div>
              </div>

              {/* Date de naissance */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2 uppercase tracking-wider">
                  {t.pinLabel}
                </label>
                <div className="relative">
                  <div className={`absolute inset-y-0 ${lang === 'ar' ? 'right-0 pr-3.5' : 'left-0 pl-3.5'} flex items-center pointer-events-none text-slate-400`}>
                    <Calendar size={18} />
                  </div>
                  <input
                    type="date"
                    required
                    value={loginData.date_naissance}
                    onChange={(e) => setLoginData(prev => ({ ...prev, date_naissance: e.target.value }))}
                    className={`w-full ${lang === 'ar' ? 'pr-11 pl-4' : 'pl-11 pr-4'} py-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-white text-sm font-medium focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 transition-all`}
                  />
                </div>
              </div>

              {/* Submit CTA */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 px-6 rounded-xl font-extrabold text-sm text-white flex items-center justify-center gap-2 transition-all hover:scale-[1.01] active:scale-[0.99] shadow-lg disabled:opacity-60 cursor-pointer"
                style={{
                  background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 50%, #38bdf8 100%)',
                  boxShadow: '0 10px 25px -5px rgba(14, 165, 233, 0.45)'
                }}
              >
                {loading ? (
                  <>
                    <RefreshCw size={18} className="animate-spin" />
                    <span>{lang === 'ar' ? 'جارٍ التحقق...' : 'Vérification en cours...'}</span>
                  </>
                ) : (
                  <>
                    <span>{t.loginBtn}</span>
                    <ArrowRight size={18} className={lang === 'ar' ? 'rotate-180' : ''} />
                  </>
                )}
              </button>
            </form>

            {/* Assistance WhatsApp */}
            <div className="mt-8 pt-6 border-t border-slate-800 text-center">
              <p className="text-xs text-slate-400 mb-2">{t.supportHelp}</p>
              <a 
                href={whatsappLoginHelpLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                <Phone size={14} />
                <span>{t.contactAdmin}</span>
              </a>
            </div>
          </div>
        </main>

        {/* Footer */}
        <footer className="relative z-10 p-4 text-center text-xs text-slate-500">
          Ovia Sport Aquatic Center © {new Date().getFullYear()} · Tous droits réservés
        </footer>
      </div>
    );
  }

  // ==========================================
  // ÉCRAN 2 : ESPACE ADHÉRENT CONNECTÉ (VIP)
  // ==========================================
  return (
    <div 
      className="min-h-screen font-sans pb-24 overflow-x-hidden"
      style={{
        background: '#070d17',
        color: '#f8fafc'
      }}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      {/* Glows d'ambiance */}
      <div style={{ position: 'fixed', top: '0', left: '20%', width: '600px', height: '400px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(14, 165, 233, 0.08) 0%, transparent 70%)', filter: 'blur(80px)', pointerEvents: 'none', zIndex: 0 }} />

      {/* STICKY TOP NAVBAR */}
      <header 
        className="sticky top-0 z-40 safe-top border-b backdrop-blur-xl"
        style={{
          backgroundColor: 'rgba(7, 13, 23, 0.85)',
          borderColor: 'rgba(255, 255, 255, 0.08)'
        }}
      >
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 text-decoration-none">
              <img
                src="/logo.jpg"
                alt="Ovia Sport"
                className="w-9 h-9 rounded-xl bg-white object-contain p-0.5 shadow-md shadow-sky-500/20 border border-sky-400/40"
              />
              <div>
                <span className="font-extrabold text-sm sm:text-base text-white block leading-none">OVIA SPORT</span>
                <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider block">Espace Adhérent</span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {/* Pill Adhérent Info */}
            <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-700/70">
              <div className="w-6 h-6 rounded-full overflow-hidden bg-sky-500 flex items-center justify-center text-xs font-bold text-white">
                {session.photo ? (
                  <img src={session.photo} alt={session.prenom} className="w-full h-full object-cover" />
                ) : (
                  <span>{session.prenom?.[0] || 'A'}</span>
                )}
              </div>
              <span className="text-xs font-bold text-white">
                {session.prenom} {session.nom?.toUpperCase()}
              </span>
              <span 
                className="w-2 h-2 rounded-full animate-pulse" 
                style={{ backgroundColor: subscriptionStatus.color }}
                title={subscriptionStatus.label}
              />
            </div>

            {/* Sync Refresh Button */}
            {!(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) && (
              <a
                href="/downloads/Ovia-Sport.apk"
                download="Ovia-Sport.apk"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-300 hover:text-white bg-emerald-500/15 hover:bg-emerald-600 border border-emerald-500/30 transition-all no-underline"
                title="Télécharger l'application Android Ovia Sport (APK)"
              >
                <Smartphone size={14} />
                <span className="hidden sm:inline">App Android</span>
              </a>
            )}

            <button
              onClick={() => {
                fetchAthleteData(session.id);
                fetchPresences(session.id);
                toast.success(lang === 'ar' ? 'تم تحديث البيانات' : 'Données actualisées !');
              }}
              disabled={isRefreshing}
              className="p-2 rounded-xl text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              title="Actualiser les informations"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin text-sky-400' : ''} />
            </button>

            {/* Language Switch */}
            <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => handleLanguageChange('fr')}
                className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all ${lang === 'fr' ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange('ar')}
                className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all ${lang === 'ar' ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                AR
              </button>
            </div>

            {/* Logout CTA */}
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-rose-400 hover:text-white bg-rose-500/10 hover:bg-rose-500 border border-rose-500/20 transition-all cursor-pointer"
              title={t.logout}
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">{t.logout}</span>
            </button>
          </div>
        </div>
      </header>

      {/* SÉLECTEUR COMPTE FAMILLE / FRATRIE (MULTI-ENFANTS EN 1 CLIC) */}
      {familySiblings.length > 1 && (
        <div className="relative z-10 max-w-6xl mx-auto px-4 pt-5">
          <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/25 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center text-sm shrink-0">
                👨‍👩‍👧‍👦
              </div>
              <div>
                <div className="text-xs font-extrabold text-white">
                  Compte Famille · {familySiblings.length} enfants inscrits
                </div>
                <div className="text-[11px] text-indigo-300/80">
                  Basculez d'un profil à l'autre en un clic (Remise fratrie active)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {familySiblings.map((sib, idx) => {
                const isCurrent = sib.id === session.id;
                const discountLabel = idx === 1 ? '-10%' : idx >= 2 ? '-20%' : null;
                return (
                  <button
                    key={sib.id}
                    type="button"
                    onClick={() => handleSwitchSibling(sib)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                      isCurrent
                        ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30 border border-sky-400'
                        : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 hover:border-sky-400/40'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white/15 flex items-center justify-center text-[10px] font-black">
                      {sib.prenom?.[0] || 'N'}
                    </span>
                    <span>{sib.prenom}</span>
                    {discountLabel && (
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                        isCurrent ? 'bg-white/20 text-white' : 'bg-emerald-500/20 text-emerald-400'
                      }`}>
                        {discountLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* HERO BANNER DE BIENVENUE */}
      <div className="relative z-10 max-w-6xl mx-auto px-4 pt-6">
        <div 
          className="p-6 sm:p-8 rounded-3xl border border-white/10 relative overflow-hidden"
          style={{
            background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.12) 0%, rgba(30, 41, 59, 0.6) 100%)',
            backdropFilter: 'blur(16px)'
          }}
        >
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider mb-2 bg-sky-500/15 text-sky-400 border border-sky-500/30">
                <Sparkles size={13} />
                {groupInfo.nom}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                {t.welcome}, {session.prenom} {session.nom?.toUpperCase()} 👋
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
                Retrouvez votre carte d'accès numérique, l'état de votre abonnement et le suivi de vos entraînements.
              </p>
            </div>

            {/* Statut Badge en grand */}
            <div 
              className="px-4 py-2.5 rounded-2xl border flex items-center gap-3 self-stretch sm:self-auto justify-between sm:justify-start"
              style={{
                backgroundColor: subscriptionStatus.bg,
                borderColor: subscriptionStatus.border
              }}
            >
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Statut Abonnement</span>
                <span className="text-sm font-extrabold block" style={{ color: subscriptionStatus.color }}>
                  {subscriptionStatus.label}
                </span>
              </div>
              <div 
                className="w-8 h-8 rounded-full flex items-center justify-center font-bold"
                style={{ backgroundColor: subscriptionStatus.color, color: '#ffffff' }}
              >
                {subscriptionStatus.isOk ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BARRE D'ONGLETS ERGONOMIQUE */}
      <div className="relative z-10 max-w-6xl mx-auto px-4 mt-6">
        <div className="flex gap-2 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('card')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'card' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Shield size={16} />
            <span>{t.tabCard}</span>
          </button>

          <button
            onClick={() => setActiveTab('documents')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'documents' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Upload size={16} />
            <span>{t.tabDocs}</span>
            {missingDocsCount > 0 && (
              <span className="text-[10px] font-black bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded-full">
                {missingDocsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('performances')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'performances' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Timer size={16} />
            <span>{t.tabPerfs}</span>
            {performances.length > 0 && (
              <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded-full">{performances.length}</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('cotisations')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'cotisations' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <CreditCard size={16} />
            <span>{t.tabPayments}</span>
            {cotisationsList.length > 0 && (
              <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded-full">{cotisationsList.length}</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('annonces')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'annonces' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Megaphone size={16} />
            <span>{t.tabClub}</span>
          </button>

          <button
            onClick={() => setActiveTab('info')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap cursor-pointer ${activeTab === 'info' ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
          >
            <Info size={16} />
            <span>{t.tabInfo}</span>
          </button>
        </div>
      </div>

      {/* CONTENU PRINCIPAL PAR ONGLET */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 mt-6">
        
        {/* ========================================================= */}
        {/* ONGLET 1 : MA CARTE VIP & STATUT & ASSIDUITÉ              */}
        {/* ========================================================= */}
        {activeTab === 'card' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* COLONNE GAUCHE : CARTE VIRTUELLE DE MEMBRE HOLOGRAPHIQUE (5 cols) */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              
              {/* LA CARTE VIP STYLE PHYSIQUE (Format CR80) */}
              <div 
                className="rounded-3xl p-4 sm:p-6 relative overflow-hidden border border-white/20 shadow-2xl transition-all"
                style={{
                  background: 'linear-gradient(135deg, #09152b 0%, #0f2b59 50%, #1e1b4b 100%)',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 30px rgba(14, 165, 233, 0.2)'
                }}
              >
                {/* Filigrane Holographique */}
                <div style={{ position: 'absolute', top: '-20%', right: '-20%', width: '220px', height: '220px', borderRadius: '50%', background: 'radial-gradient(circle, rgba(56, 189, 248, 0.25) 0%, transparent 70%)', filter: 'blur(30px)', pointerEvents: 'none' }} />
                
                {/* Header de la carte */}
                <div className="flex justify-between items-center gap-2 mb-5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img 
                      src="/logo.jpg" 
                      alt="Logo Ovia Sport" 
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 border-white/40 object-cover shadow-md shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-black text-white tracking-widest block truncate">OVIA SPORT</span>
                      <span className="text-[9px] text-sky-400 font-bold uppercase tracking-wider block truncate">Club Sportif Professionnel</span>
                    </div>
                  </div>

                  <span className="px-2 py-1 sm:px-2.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30 whitespace-nowrap shrink-0">
                    SECTION NATATION
                  </span>
                </div>

                {/* Corps de la carte */}
                <div className="flex gap-4 items-center mb-6">
                  {/* Photo Adhérent */}
                  <div className="w-20 h-24 rounded-2xl overflow-hidden bg-slate-800 border-2 border-white/30 flex-shrink-0 flex items-center justify-center shadow-lg">
                    {session.photo ? (
                      <img src={session.photo} alt={session.prenom} className="w-full h-full object-cover" />
                    ) : (
                      <User size={36} className="text-slate-500" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-black text-white leading-tight truncate">
                      {session.nom?.toUpperCase()}
                    </h2>
                    <p className="text-sm font-bold text-sky-400 truncate mb-2">
                      {session.prenom}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/30">
                        {groupInfo.nom}
                      </span>
                      {categoryInfo && (
                        <span 
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-md"
                          style={{ backgroundColor: categoryInfo.badgeBg, color: categoryInfo.color }}
                        >
                          {categoryInfo.catBadge || categoryInfo.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* QR Code & Matricule */}
                <div className="p-4 rounded-2xl bg-white flex items-center justify-between gap-4 shadow-inner">
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
                      {t.digitalBadge}
                    </span>
                    <strong className="text-xs font-mono font-black text-slate-900 block truncate">
                      {session.token_qr || `OVS-${session.id?.slice(0, 8)}`}
                    </strong>
                    <span className="text-[10px] font-semibold text-emerald-600 flex items-center gap-1 mt-1">
                      <ShieldCheck size={12} /> Prêt pour scanner d'accès
                    </span>
                  </div>

                  <div className="flex-shrink-0 p-1 bg-white rounded-lg">
                    <QRCodeSVG 
                      value={String(session.token_qr || session.id || 'OVS-MEMBER')} 
                      size={64} 
                      level="H" 
                      includeMargin={false} 
                      fgColor="#0f172a" 
                    />
                  </div>
                </div>

                {/* Footer Carte */}
                <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap justify-between items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="font-bold text-slate-300">CARTE OFFICIELLE OVIA SPORT</span>
                  <span className="whitespace-nowrap">{latestCotis ? `Valide : ${new Date(latestCotis.periode_couverte_fin).toLocaleDateString('fr-FR')}` : 'Saison 2026/2027'}</span>
                </div>
              </div>

              {/* ACTION SUR LE BADGE */}
              <button
                type="button"
                onClick={() => setShowFullscreenQR(true)}
                className="w-full p-3 rounded-2xl bg-slate-900 border border-slate-700 hover:border-sky-500 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Maximize2 size={15} className="text-sky-400" />
                <span>{t.fullscreenQR}</span>
              </button>

              {/* Bouton Copier Matricule */}
              <button
                type="button"
                onClick={handleCopyMatricule}
                className="p-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-slate-300 text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {copiedMatricule ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copiedMatricule ? t.copied : `${t.copyMatricule} (${session.token_qr})`}</span>
              </button>
            </div>

            {/* COLONNE DROITE : STATUTS, ALERTES, GROUPE & ASSIDUITÉ (7 cols) */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              
              {/* ALERTE INTELLIGENTE DE RENOUVELLEMENT (Si abonnement expiré ou bientôt expiré) */}
              {(!subscriptionStatus.isOk || subscriptionStatus.type === 'near') && (
                <div 
                  className="p-5 rounded-3xl border relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                  style={{
                    backgroundColor: subscriptionStatus.bg,
                    borderColor: subscriptionStatus.border
                  }}
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl text-white mt-0.5" style={{ backgroundColor: subscriptionStatus.color }}>
                      <Flame size={20} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-white">
                        {subscriptionStatus.type === 'expired' ? 'Abonnement arrivé à échéance' : 'Abonnement bientôt expiré'}
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {subscriptionStatus.type === 'expired' 
                          ? 'Renouvelez votre cotisation pour débloquer votre accès aux bassins sans interruption.'
                          : `Votre accès expire dans ${subscriptionStatus.daysRemaining} jour(s). Pensez à renouveler dès maintenant.`}
                      </p>
                    </div>
                  </div>

                  <a
                    href={whatsappRenewalLink}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs text-black bg-[#25D366] hover:bg-[#20bd5a] flex items-center justify-center gap-2 transition-all flex-shrink-0 shadow-md cursor-pointer"
                  >
                    <Phone size={14} />
                    <span>{t.renewCTA}</span>
                  </a>
                </div>
              )}

              {/* GRID KPIS : ABONNEMENT & MÉDICAL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* CARTE ABONNEMENT */}
                <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Validité Abonnement</span>
                      <strong className="text-lg font-black block mt-1" style={{ color: subscriptionStatus.color }}>
                        {subscriptionStatus.label}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl" style={{ backgroundColor: subscriptionStatus.bg, color: subscriptionStatus.color }}>
                      <Clock size={18} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>{t.validUntil} :</span>
                      <strong className="text-white font-mono">
                        {latestCotis ? new Date(latestCotis.periode_couverte_fin).toLocaleDateString('fr-FR') : '-'}
                      </strong>
                    </div>
                    <div className="text-[11px] text-slate-400 font-semibold">
                      {subscriptionStatus.daysText}
                    </div>
                  </div>
                </div>

                {/* CARTE CERTIFICAT MÉDICAL */}
                <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">{t.medicalCert}</span>
                      <strong
                        className={`text-lg font-black block mt-1 ${
                          medicalValid
                            ? 'text-emerald-400'
                            : medicalUploadedPending
                              ? 'text-sky-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {medicalValid
                          ? t.medicalValid
                          : medicalUploadedPending
                            ? (lang === 'ar' ? 'في انتظار تأكيد النادي' : 'Reçu · En vérification')
                            : t.medicalMissing}
                      </strong>
                    </div>
                    <div
                      className={`p-2 rounded-xl ${
                        medicalValid
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : medicalUploadedPending
                            ? 'bg-sky-500/10 text-sky-400'
                            : 'bg-amber-500/10 text-amber-400'
                      }`}
                    >
                      <FileText size={18} />
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 mt-2">
                    {medicalValid
                      ? t.medicalHintValid
                      : medicalUploadedPending
                        ? (lang === 'ar'
                            ? 'تم استلام الشهادة الطبية وهي قيد المراجعة من طرف الإدارة.'
                            : 'Pièce déposée avec succès, en cours de validation par le secrétariat.')
                        : t.medicalHintMissing}
                  </p>

                  <button
                    type="button"
                    onClick={() => setActiveTab('documents')}
                    className="mt-3 w-full py-2 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Upload size={13} />
                    <span>
                      {missingDocsCount > 0
                        ? (lang === 'ar' ? `رفع وثائقي (${missingDocsCount} ناقصة)` : `Charger mes pièces (${missingDocsCount} manquante${missingDocsCount > 1 ? 's' : ''})`)
                        : (lang === 'ar' ? 'إدارة ملفي الإداري' : 'Gérer mon dossier administratif')}
                    </span>
                  </button>
                </div>
              </div>

              {/* CARTE MON GROUPE & SÉANCES */}
              <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-400">
                    <Waves size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-white">{t.groupTitle}</h3>
                    <p className="text-xs text-slate-400">Détails de votre groupe d'entraînement</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Groupe</span>
                    <strong className="text-sm font-bold text-sky-400 block mt-1">{groupInfo.nom}</strong>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">{t.pool}</span>
                    <strong className="text-sm font-bold text-white block mt-1">{groupInfo.bassin}</strong>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">{t.coach}</span>
                    <strong className="text-sm font-bold text-white block mt-1">{groupInfo.entraineur}</strong>
                  </div>
                </div>

                <div className="mt-3 p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center gap-3">
                  <Calendar size={18} className="text-sky-400 flex-shrink-0" />
                  <div className="text-xs text-slate-300">
                    <strong className="text-white block font-bold mb-0.5">{t.schedules} :</strong>
                    {groupInfo.horaires}
                  </div>
                </div>
              </div>

              {/* ASSIDUITÉ & POINTAGE SÉANCES */}
              <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
                <div className="flex justify-between items-center mb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400">
                      <CheckCircle2 size={18} />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-white">{t.attendanceTitle}</h3>
                      <p className="text-xs text-slate-400">Scans enregistrés à l'entrée du bassin</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`px-3 py-1 rounded-xl text-xs font-black border ${
                        cyclePresencesCount >= maxCycleSessions
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                      }`}
                    >
                      {cyclePresencesCount}/{maxCycleSessions} {lang === 'ar' ? 'حصص في الباقة' : 'séances forfait'}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-black border border-emerald-500/30">
                      {thisMonthPresences} {t.thisMonth}
                    </span>
                  </div>
                </div>

                {/* Jauge de progression du forfait 8 séances (synchronisée avec le Scanner & Admin) */}
                <div className="mb-4 p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center justify-between text-xs font-bold mb-2">
                    <span className="text-slate-300">
                      {lang === 'ar' ? 'رصيد الحصص الحالية' : 'Forfait en cours'} :{' '}
                      <strong className="text-white">{cyclePresencesCount}/{maxCycleSessions}</strong>
                    </span>
                    <span
                      className={`text-[11px] font-extrabold ${
                        cycleAccessInfo.code === 'AUTORISE'
                          ? 'text-emerald-400'
                          : cycleAccessInfo.code === 'TOLERANCE'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {cycleAccessInfo.label} · {cycleAccessInfo.sublabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {Array.from({ length: maxCycleSessions }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-2 rounded-sm transition-all ${
                          idx < cyclePresencesCount
                            ? cyclePresencesCount >= maxCycleSessions
                              ? 'bg-rose-500'
                              : 'bg-sky-400'
                            : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {presences.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-white/5 text-xs text-slate-400 font-medium">
                    {t.noAttendance}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs text-slate-400 font-bold mb-2">
                      Dernières séances validées au scanner ({presences.length} au total) :
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {presences.slice(0, 6).map((item, idx) => (
                        <div key={item.id || idx} className="p-2.5 rounded-xl bg-white/5 border border-white/5 flex items-center gap-2">
                          <CheckCircle2 size={14} className="text-emerald-400 flex-shrink-0" />
                          <div className="text-xs truncate">
                            <span className="font-bold text-white block">
                              {new Date(item.date_scan).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {new Date(item.date_scan).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* ONGLET 2 : MES PERFORMANCES (CHRONOS & PB)                */}
        {/* ========================================================= */}
        {activeTab === 'performances' && (
          <div className="space-y-6">
            {/* Header PB */}
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h2 className="text-xl font-black text-white flex items-center gap-2">
                    <Timer size={22} className="text-sky-400" />
                    {t.perfTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    {t.perfSubtitle}
                  </p>
                </div>

                {categoryInfo && (
                  <span 
                    className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider"
                    style={{ backgroundColor: categoryInfo.badgeBg, color: categoryInfo.color }}
                  >
                    {categoryInfo.label}
                  </span>
                )}
              </div>

              {/* Cartes PB officielles */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { id: '50_NL', label: '50m Nage Libre', short: '50 NL' },
                  { id: '100_NL', label: '100m Nage Libre', short: '100 NL' },
                  { id: '50_DOS', label: '50m Dos', short: '50 DOS' },
                  { id: '50_PAP', label: '50m Papillon', short: '50 PAP' },
                ].map(ev => {
                  const perfs = performances.filter(p => p?.event_id === ev.id).sort((a,b) => (Number(a.seconds) || 0) - (Number(b.seconds) || 0));
                  const pb = perfs[0];
                  return (
                    <div key={ev.id} className="p-4 rounded-2xl bg-white/5 border border-white/5 flex flex-col justify-between">
                      <span className="text-xs font-bold text-slate-400">{ev.label}</span>
                      <div className="my-2">
                        <strong className="text-xl sm:text-2xl font-black text-emerald-400 block font-mono">
                          {pb ? pb.chrono_str : '--:--.--'}
                        </strong>
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-slate-500">
                        <span>{pb ? new Date(pb.date_perf).toLocaleDateString('fr-FR') : 'Non chronométré'}</span>
                        {pb && <span className="bg-emerald-500/20 text-emerald-400 font-extrabold px-1.5 py-0.5 rounded">PB</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Graphique de Progression avec sélecteur d'épreuve */}
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2 mb-0">
                  <TrendingUp size={18} className="text-sky-400" />
                  {t.chartTitle}
                </h3>

                {availablePerfEvents.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {availablePerfEvents.map((ev) => {
                      const isCurrent = (selectedPerfEvent || availablePerfEvents[0]?.id) === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedPerfEvent(ev.id)}
                          className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                            isCurrent
                              ? 'bg-sky-500 text-white shadow-sm'
                              : 'bg-white/5 text-slate-400 hover:text-white'
                          }`}
                        >
                          {ev.label} ({ev.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {chartData.length > 0 ? (
                <div>
                  <p className="text-xs text-slate-400 mb-6">
                    Évolution des chronos sur l'épreuve : <strong className="text-sky-400">{chartData[0].label}</strong>
                  </p>
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={chartData} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.05)" vertical={false} />
                      <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={['dataMin - 1', 'dataMax + 1']} />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: '#0f172a', 
                          border: '1px solid rgba(255,255,255,0.1)', 
                          borderRadius: '12px', 
                          color: '#fff',
                          fontSize: '12px' 
                        }} 
                      />
                      <Line 
                        type="monotone" 
                        dataKey="temps" 
                        stroke="#38bdf8" 
                        strokeWidth={3} 
                        dot={{ r: 5, fill: '#38bdf8' }} 
                        activeDot={{ r: 7 }} 
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="p-12 text-center rounded-2xl bg-white/5 border border-dashed border-slate-800 text-xs text-slate-400 font-medium">
                  {t.noPerfs}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* ONGLET 3 : MES COTISATIONS & REÇUS OFFICIELS              */}
        {/* ========================================================= */}
        {activeTab === 'cotisations' && (
          <div className="space-y-6">
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-6">
                <div>
                  <h2 className="text-xl font-black text-white flex items-center gap-2">
                    <CreditCard size={22} className="text-emerald-400" />
                    {t.paymentsTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    {t.paymentsSubtitle}
                  </p>
                </div>
              </div>

              {cotisationsList.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-white/5 border border-dashed border-slate-800 text-xs text-slate-400 font-medium">
                  {t.noPayments}
                </div>
              ) : (
                <div className="space-y-3">
                  {cotisationsList.map((cotis) => (
                    <div 
                      key={cotis.id || Math.random()} 
                      className="p-4 sm:p-5 rounded-2xl bg-white/5 border border-white/5 hover:border-slate-700 transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex flex-col items-center justify-center flex-shrink-0">
                          <span className="text-xs font-black uppercase">
                            {new Date(cotis.periode_couverte_fin).toLocaleDateString('fr-FR', { month: 'short' })}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(cotis.periode_couverte_fin).getFullYear()}
                          </span>
                        </div>

                        <div>
                          <strong className="text-sm font-extrabold text-white block">
                            Cotisation Ovia Sport · {formatDA(cotis.montant_paye)}
                          </strong>
                          <span className="text-xs text-slate-400 block mt-0.5">
                            {t.paidOn} : {new Date(cotis.date_paiement).toLocaleDateString('fr-FR')} · {t.coveredPeriod} : jusqu'au {new Date(cotis.periode_couverte_fin).toLocaleDateString('fr-FR')}
                          </span>
                          {cotis.mode_paiement && (
                            <span className="text-[10px] text-slate-400 bg-white/5 px-2 py-0.5 rounded mt-1 inline-block">
                              Mode : {cotis.mode_paiement}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                        <span className="text-xs font-extrabold text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-full border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle2 size={12} /> {t.paymentSettled}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(cotis)}
                          className="px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center gap-2 transition-all cursor-pointer"
                        >
                          <Download size={14} className="text-sky-400" />
                          <span>{t.receiptDownload}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* ONGLET 4 : ACTUALITÉS & VIE DU CLUB                       */}
        {/* ========================================================= */}
        {activeTab === 'annonces' && (
          <div className="space-y-4">
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 mb-6">
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Megaphone size={22} className="text-sky-400" />
                {t.newsTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                {t.newsSubtitle}
              </p>
            </div>

            {/* Annonce 1 */}
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-sky-500/30 relative overflow-hidden">
              <div className="flex items-start gap-4">
                <div className="p-3 bg-sky-500 text-white rounded-2xl shadow-lg shadow-sky-500/25 flex-shrink-0">
                  <Waves size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-sky-500/20 text-sky-400 border border-sky-500/30">
                      Entraînements
                    </span>
                    <span className="text-xs text-slate-400">Cette semaine</span>
                  </div>
                  <h3 className="text-base font-extrabold text-white">Nouveau système de contrôle d'accès numérique</h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                    Vous pouvez désormais présenter directement votre QR Code depuis cet espace adhérent sur votre téléphone devant la tablette à l'entrée du bassin pour enregistrer votre séance.
                  </p>
                </div>
              </div>
            </div>

            {/* Annonce 2 */}
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-amber-500/30 relative overflow-hidden">
              <div className="flex items-start gap-4">
                <div className="p-3 bg-amber-500 text-white rounded-2xl shadow-lg shadow-amber-500/25 flex-shrink-0">
                  <Award size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      Compétition
                    </span>
                    <span className="text-xs text-slate-400">À venir</span>
                  </div>
                  <h3 className="text-base font-extrabold text-white">Prochain Meeting & Convocations</h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                    Les athlètes présélectionnés pour la compétition régionale recevront leur convocation et leurs épreuves officielles prochainement. Consultez régulièrement l'onglet "Mes Chronos".
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* ONGLET 1B : MON DOSSIER & DÉPÔT DE DOCUMENTS              */}
        {/* ========================================================= */}
        {activeTab === 'documents' && (
          <MemberDocumentsSection
            session={session}
            lang={lang}
            clubWhatsapp={clubWhatsapp}
            groupName={groupInfo.nom}
            onSessionUpdated={(updated) => {
              setSession(updated);
              try {
                localStorage.setItem('member_session', JSON.stringify(updated));
              } catch {}
            }}
          />
        )}

        {/* ========================================================= */}
        {/* ONGLET 5 : HORAIRES & CONTACT WHATSAPP                    */}
        {/* ========================================================= */}
        {activeTab === 'info' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4">
              <h3 className="text-base font-black text-white flex items-center gap-2 m-0">
                <Clock size={18} className="text-sky-400" />
                {t.receptionHours}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed m-0">
                Le secrétariat et l'accueil du club sont à votre disposition pour le règlement des cotisations, le dépôt des justificatifs et toute question administrative.
              </p>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/5 text-xs text-slate-300 font-semibold">
                {t.receptionDetails}
              </div>
              <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-between gap-3">
                <div className="text-xs text-slate-200">
                  <strong className="block text-sky-400 mb-0.5">
                    {lang === 'ar' ? 'هل لديك وثائق لرفعها؟' : 'Des pièces à transmettre ?'}
                  </strong>
                  {lang === 'ar'
                    ? 'يمكنك إيداعها مباشرة في تبويب « ملفي والوثائق ».'
                    : 'Chargez photo, certificat médical ou extrait de naissance directement ici.'}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('documents')}
                  className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  {lang === 'ar' ? 'ملفي' : 'Mon dossier'}
                </button>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-slate-900/80 border border-emerald-500/30 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-white flex items-center gap-2 m-0">
                  <MessageCircle size={19} className="text-emerald-400" />
                  {t.emergencyContact}
                </h3>
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  +{clubWhatsapp}
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed m-0">
                {lang === 'ar'
                  ? 'اختر موضوعاً جاهزاً أو اكتب رسالتك للتواصل المباشر مع إدارة النادي عبر واتساب :'
                  : "Choisissez un sujet rapide ou rédigez votre message pour échanger directement avec l'administration du club :"}
              </p>

              {/* Sujets rapides Parents -> Administration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(PARENT_WHATSAPP_TOPICS[lang] || PARENT_WHATSAPP_TOPICS.fr).map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setParentWaMessage(topic.build(session, groupInfo.nom))}
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/40 text-left text-xs font-bold text-slate-200 flex items-center gap-2 transition cursor-pointer"
                  >
                    <span>{topic.emoji}</span>
                    <span className="truncate">{topic.label}</span>
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={parentWaMessage}
                onChange={(e) => setParentWaMessage(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'اكتب رسالتك للإدارة هنا...'
                    : "Écrivez votre message à l'administration ici (ou cliquez un sujet ci-dessus)..."
                }
                className="w-full p-3 rounded-2xl bg-slate-950/80 border border-slate-700 text-xs sm:text-sm text-white outline-none focus:border-emerald-500"
              />

              <button
                type="button"
                onClick={() => {
                  const textToSend =
                    parentWaMessage.trim() ||
                    `Bonjour l'administration OVIA SPORT, je vous contacte au sujet de ${session.prenom} ${(session.nom || '').toUpperCase()} (Matricule : ${session.token_qr || session.id}).`;
                  openWhatsAppChat(clubWhatsapp, textToSend);
                }}
                className="w-full p-3.5 rounded-2xl font-extrabold text-sm text-slate-950 bg-[#25D366] hover:bg-[#20bd5a] flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <Send size={17} />
                <span>{lang === 'ar' ? 'إرسال إلى الإدارة عبر واتساب' : "Envoyer à l'administration (WhatsApp)"}</span>
              </button>
            </div>
          </div>
        )}

      </main>

      {/* BOUTON FLOTTANT 1-TAP QR PASS TERRAIN (LUMINOSITÉ MAXIMALE) */}
      {!showFullscreenQR && (
        <button
          type="button"
          onClick={() => setShowFullscreenQR(true)}
          className="fixed left-4 bottom-5 z-40 min-h-[48px] px-4 py-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-xs flex items-center gap-2 shadow-2xl shadow-cyan-500/40 border border-white/25 cursor-pointer transition-transform active:scale-95"
          title="Ouvrir le QR Pass en plein écran"
        >
          <QrCode size={18} />
          <span>{lang === 'ar' ? 'بطاقة QR' : 'QR Pass'}</span>
        </button>
      )}

      {/* BOUTON FLOTTANT RAPIDE WHATSAPP ADMINISTRATION */}
      {!showFullscreenQR && activeTab !== 'info' && (
        <button
          type="button"
          onClick={() => setActiveTab('info')}
          className="fixed right-4 bottom-5 z-40 px-4 py-3 rounded-full bg-[#25D366] hover:bg-[#20bd5a] text-slate-950 font-black text-xs flex items-center gap-2 shadow-2xl shadow-emerald-500/35 cursor-pointer transition-transform active:scale-95"
          title={t.emergencyContact}
        >
          <MessageCircle size={18} />
          <span className="hidden sm:inline">{lang === 'ar' ? 'تواصل واتساب' : 'WhatsApp Club'}</span>
        </button>
      )}

      {/* ========================================================= */}
      {/* MODALE QR CODE GÉANT (MODE PASS WALLET HAUTE LUMINOSITÉ)  */}
      {/* ========================================================= */}
      {showFullscreenQR && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: '#ffffff',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
            color: '#0f172a'
          }}
        >
          <div className="w-full max-w-sm rounded-3xl text-center relative border-2 border-slate-200 shadow-2xl p-6 sm:p-8 bg-white">
            <button
              onClick={() => setShowFullscreenQR(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-500 hover:text-slate-900 bg-slate-100 transition-colors cursor-pointer"
              aria-label="Fermer"
            >
              <X size={20} />
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider mb-3">
              <Sparkles size={12} /> Mode Tourniquet · Contraste Maximal
            </div>

            <span className="text-[11px] font-black text-sky-600 uppercase tracking-widest block mb-0.5">
              OVIA SPORT · WALLET PASS
            </span>
            <h3 className="text-xl font-black text-slate-900 mb-0.5">
              {session.prenom} {session.nom?.toUpperCase()}
            </h3>
            <p className="text-xs text-slate-500 mb-5 font-semibold">
              {groupInfo.nom} {categoryInfo ? `· ${categoryInfo.label}` : ''}
            </p>

            {/* QR CODE HAUTE DÉFINITION SUR FOND BLANC PUR */}
            <div className="p-5 rounded-3xl bg-white border-2 border-slate-900 inline-block mb-4 shadow-md">
              <QRCodeSVG 
                value={String(session.token_qr || session.id || 'OVS-PASS')} 
                size={240} 
                level="H" 
                includeMargin={false} 
                fgColor="#000000" 
              />
            </div>

            <div className="flex items-center justify-center gap-2 mb-3">
              <span
                className="px-3 py-1 rounded-full text-xs font-extrabold"
                style={{ backgroundColor: subscriptionStatus.bg, color: subscriptionStatus.color, border: `1px solid ${subscriptionStatus.border}` }}
              >
                {subscriptionStatus.label} ({subscriptionStatus.daysText})
              </span>
            </div>

            <div className="font-mono text-xs font-black text-slate-700 bg-slate-100 py-2 px-3 rounded-xl mb-5">
              {session.token_qr || session.id}
            </div>

            <button
              type="button"
              onClick={() => setShowFullscreenQR(false)}
              className="w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
            >
              Quitter le mode plein écran
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
