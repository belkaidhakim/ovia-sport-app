/**
 * =====================================================
 * OVIA SPORT — Canal de Communication WhatsApp (Admin ↔ Parents)
 * =====================================================
 * Centralise :
 * - La gestion du numéro WhatsApp officiel du club (`club_settings`)
 * - L'extraction/normalisation du numéro parent (+213...)
 * - Les modèles de messages professionnels Administration -> Parents
 * - Les sujets rapides Parents -> Administration (FR / AR)
 */

import { supabase } from '../supabaseClient';
import { formatWhatsAppPhone, formatDA } from './formatters';

export const DEFAULT_CLUB_WHATSAPP = '213770719868';
const CLUB_WA_CACHE_KEY = 'ovia_club_whatsapp_number_v1';
const WA_SENT_HISTORY_KEY = 'ovia_whatsapp_sent_history_v1';

/**
 * Récupère le numéro WhatsApp officiel du club (Supabase `club_settings` + cache local)
 */
export async function fetchClubWhatsAppNumber() {
  let cached = DEFAULT_CLUB_WHATSAPP;
  try {
    const local = localStorage.getItem(CLUB_WA_CACHE_KEY);
    if (local) cached = local;
  } catch {}

  try {
    const { data, error } = await supabase
      .from('club_settings')
      .select('value')
      .eq('key', 'club_whatsapp_number')
      .maybeSingle();

    if (!error && data?.value) {
      const cleaned = formatWhatsAppPhone(String(data.value).replace(/"/g, '').trim());
      if (cleaned) {
        try {
          localStorage.setItem(CLUB_WA_CACHE_KEY, cleaned);
        } catch {}
        return cleaned;
      }
    }
  } catch {
    // Fallback silencieux sur le cache/défaut
  }

  return cached;
}

/**
 * Enregistre le numéro WhatsApp officiel du club dans `club_settings`
 */
export async function saveClubWhatsAppNumber(rawPhone) {
  const formatted = formatWhatsAppPhone(rawPhone);
  if (!formatted) {
    throw new Error('Numéro WhatsApp invalide (ex: 0555 12 34 56 ou +213...)');
  }

  const { error } = await supabase
    .from('club_settings')
    .upsert({ key: 'club_whatsapp_number', value: formatted }, { onConflict: 'key' });

  if (error) throw error;

  try {
    localStorage.setItem(CLUB_WA_CACHE_KEY, formatted);
  } catch {}

  return formatted;
}

/**
 * Extrait et normalise le meilleur numéro WhatsApp parent/adhérent
 */
export function getAthleteParentPhone(athlete) {
  if (!athlete) return null;
  const raw =
    athlete.telephone_parent ||
    athlete.telephone_tuteur ||
    athlete.contact_urgence ||
    athlete.telephone ||
    '';
  return formatWhatsAppPhone(raw);
}

/**
 * Construit une URL WhatsApp propre (compatible Desktop, Android Chrome & APK WebView)
 */
export function buildWhatsAppUrl(phone, message = '') {
  const cleaned = formatWhatsAppPhone(phone);
  if (!cleaned) return null;
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message || '')}`;
}

/**
 * Ouvre la conversation WhatsApp dans un nouvel onglet / app native Android
 */
export function openWhatsAppChat(phone, message = '') {
  const url = buildWhatsAppUrl(phone, message);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

/**
 * Journalise localement les derniers messages WhatsApp initiés par l'administration
 */
export function logWhatsAppDispatch({ athleteId, athleteName, phone, templateId }) {
  try {
    const existing = JSON.parse(localStorage.getItem(WA_SENT_HISTORY_KEY) || '[]');
    const entry = {
      id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      athleteId,
      athleteName,
      phone,
      templateId,
      sentAt: new Date().toISOString(),
    };
    localStorage.setItem(WA_SENT_HISTORY_KEY, JSON.stringify([entry, ...existing].slice(0, 60)));
  } catch {}
}

/**
 * Modèles de messages officiels : Administration -> Parents / Adhérents
 */
export const ADMIN_WHATSAPP_TEMPLATES = [
  {
    id: 'documents_manquants',
    label: 'Pièces administratives',
    badge: 'Dossier',
    color: '#0ea5e9',
    build: (athlete, { portalUrl }) => {
      const missing = [];
      if (!athlete?.photo) missing.push("photo d'identité");
      if (!athlete?.certificat_medical && !athlete?.certificat_medical_valide) missing.push('certificat médical');
      if (!athlete?.extrait_naissance) missing.push('extrait de naissance');
      const listStr =
        missing.length > 0
          ? missing.join(', ')
          : "pièces justificatives (photo d'identité, certificat médical, extrait de naissance)";

      return `Bonjour, c'est l'administration du club OVIA SPORT 🏊‍♂️.\n\nPour compléter le dossier officiel de ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()}, merci de nous transmettre : ${listStr}.\n\n📲 Vous pouvez charger vos documents directement depuis votre Espace Adhérent en 1 clic :\n${portalUrl}\n\nMerci pour votre collaboration !`;
    },
  },
  {
    id: 'relance_cotisation',
    label: 'Relance cotisation',
    badge: 'Finances',
    color: '#f59e0b',
    build: (athlete, { montant = 3000, portalUrl }) =>
      `Bonjour, c'est le secrétariat du club OVIA SPORT 🏊‍♂️.\n\nNous vous rappelons aimablement que la cotisation mensuelle (${formatDA(montant)}) de ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()} (${athlete?.groupes?.nom || athlete?.groupe || 'Section Natation'}) arrive à échéance / est à renouveler.\n\nMerci de régulariser au secrétariat afin de maintenir son badge d'accès actif.\n🔎 Suivi & reçus : ${portalUrl}\n\nSportivement, l'équipe OVIA SPORT.`,
  },
  {
    id: 'convocation_seance',
    label: 'Info / Convocation',
    badge: 'Sportif',
    color: '#6366f1',
    build: (athlete) =>
      `Bonjour, information importante du staff technique OVIA SPORT 🏊‍♂️.\n\nConcernant ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()} (Groupe ${athlete?.groupes?.nom || athlete?.groupe || 'Natation'}) : merci de bien vouloir confirmer sa présence pour la prochaine séance / compétition.\n\nN'hésitez pas à nous répondre directement sur ce fil WhatsApp. Sportivement !`,
  },
  {
    id: 'badge_pret',
    label: 'Badge & Portail prêts',
    badge: 'Accueil',
    color: '#10b981',
    build: (athlete, { portalUrl }) =>
      `Bienvenue chez OVIA SPORT 🌊 !\n\nLe dossier et le Badge d'Accès QR de ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()} sont désormais actifs.\n\n🆔 Matricule : ${athlete?.token_qr || 'Disponible à l\'accueil'}\n📲 Accédez à votre badge numérique, vos chronos et vos documents sur :\n${portalUrl}\n\nÀ très vite au bord du bassin !`,
  },
  {
    id: 'libre',
    label: 'Message libre',
    badge: 'Libre',
    color: '#64748b',
    build: (athlete) =>
      `Bonjour (Parent de ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()}),\n\nL'administration du club OVIA SPORT vous contacte concernant : `,
  },
];

/**
 * Sujets rapides prédéfinis : Parents / Adhérents -> Administration (FR & AR)
 */
export const PARENT_WHATSAPP_TOPICS = {
  fr: [
    {
      id: 'docs',
      label: 'J’ai chargé mes documents',
      emoji: '📎',
      build: (s, grp) =>
        `Bonjour l'administration OVIA SPORT,\nJe viens de charger des documents administratifs sur l'Espace Adhérent pour ${s.prenom} ${(s.nom || '').toUpperCase()} (Matricule : ${s.token_qr || s.id}, Groupe : ${grp}). Merci de bien vouloir valider le dossier.`,
    },
    {
      id: 'absence',
      label: 'Signaler une absence',
      emoji: '📅',
      build: (s, grp) =>
        `Bonjour l'administration OVIA SPORT,\nJe vous informe que ${s.prenom} ${(s.nom || '').toUpperCase()} (Groupe : ${grp}) sera absent(e) à la séance du : [préciser la date/motif]. Merci !`,
    },
    {
      id: 'cotisation',
      label: 'Question cotisation / reçu',
      emoji: '💳',
      build: (s, grp) =>
        `Bonjour l'administration OVIA SPORT,\nJ'ai une question concernant la cotisation / le renouvellement de ${s.prenom} ${(s.nom || '').toUpperCase()} (Matricule : ${s.token_qr || s.id}, Groupe : ${grp}).`,
    },
    {
      id: 'training',
      label: 'Horaires / Entraînement',
      emoji: '🏊',
      build: (s, grp) =>
        `Bonjour l'administration OVIA SPORT,\nJe souhaite obtenir une précision sur les horaires ou l'entraînement du groupe ${grp} pour ${s.prenom} ${(s.nom || '').toUpperCase()}.`,
    },
  ],
  ar: [
    {
      id: 'docs',
      label: 'قمت برفع الوثائق الإدارية',
      emoji: '📎',
      build: (s, grp) =>
        `السلام عليكم إدارة نادي OVIA SPORT،\nلقد قمت للتو برفع الوثائق الإدارية عبر فضاء المنخرط لصالح ${s.prenom} ${(s.nom || '').toUpperCase()} (رقم التسجيل: ${s.token_qr || s.id}، الفوج: ${grp}). يرجى تأكيد الملف.`,
    },
    {
      id: 'absence',
      label: 'الإبلاغ عن غياب',
      emoji: '📅',
      build: (s, grp) =>
        `السلام عليكم إدارة نادي OVIA SPORT،\nأعلمكم أن المنخرط ${s.prenom} ${(s.nom || '').toUpperCase()} (الفوج: ${grp}) سيتغيب عن حصة التدريب بتاريخ: [التاريخ والسبب]. شكراً لتفهمكم.`,
    },
    {
      id: 'cotisation',
      label: 'استفسار حول الاشتراك',
      emoji: '💳',
      build: (s, grp) =>
        `السلام عليكم إدارة نادي OVIA SPORT،\nلدي استفسار بخصوص اشتراك / تجديد اشتراك ${s.prenom} ${(s.nom || '').toUpperCase()} (رقم التسجيل: ${s.token_qr || s.id}، الفوج: ${grp}).`,
    },
    {
      id: 'training',
      label: 'استفسار حول التدريب والمواعيد',
      emoji: '🏊',
      build: (s, grp) =>
        `السلام عليكم إدارة نادي OVIA SPORT،\nأرغب في الاستفسار حول مواعيد أو تدريبات الفوج ${grp} للمنخرط ${s.prenom} ${(s.nom || '').toUpperCase()}.`,
    },
  ],
};
