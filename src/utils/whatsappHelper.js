/**
 * =====================================================
 * OVIA SPORT — Canal de Communication WhatsApp (Admin ↔ Parents)
 * =====================================================
 * Centralise :
 * - La gestion du numéro WhatsApp officiel du club (`club_settings`)
 * - La mise à jour automatique du téléphone parent sur la fiche athlète (`athletes`)
 * - L'édition et la sauvegarde persistante des modèles & messages générés (Supabase + Local)
 * - Les sujets rapides Parents -> Administration (FR / AR)
 */

import { supabase } from '../supabaseClient';
import { formatWhatsAppPhone, formatDA } from './formatters';

export const DEFAULT_CLUB_WHATSAPP = '213770719868';
const CLUB_WA_CACHE_KEY = 'ovia_club_whatsapp_number_v1';
const WA_SENT_HISTORY_KEY = 'ovia_whatsapp_sent_history_v1';
const WA_CUSTOM_TEMPLATES_KEY = 'ovia_whatsapp_custom_templates_v1';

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
 * Met à jour directement le numéro de téléphone WhatsApp du parent / de l'adhérent
 * dans la table `athletes` afin qu'il reste synchronisé partout sur la plateforme.
 */
export async function updateAthleteParentPhone(athleteId, rawPhone) {
  if (!athleteId) throw new Error('Athlète introuvable');
  const trimmed = String(rawPhone || '').trim();
  const formatted = formatWhatsAppPhone(trimmed);
  if (!formatted) {
    throw new Error('Numéro invalide (ex: 0555 12 34 56 ou +213...)');
  }

  const { error } = await supabase
    .from('athletes')
    .update({ telephone: trimmed })
    .eq('id', athleteId);

  if (error) throw error;

  return { raw: trimmed, formatted };
}

/**
 * Extrait et normalise le meilleur numéro WhatsApp parent/adhérent
 * Priorité : `telephone` (champ principal éditable sur la fiche) -> tuteur -> urgence
 */
export function getAthleteParentPhone(athlete) {
  if (!athlete) return null;
  const raw =
    athlete.telephone ||
    athlete.telephone_parent ||
    athlete.telephone_tuteur ||
    athlete.contact_urgence ||
    '';
  return formatWhatsAppPhone(raw);
}

/**
 * Retourne le numéro brut affichable pour édition dans le formulaire
 */
export function getAthleteRawPhone(athlete) {
  if (!athlete) return '';
  return (
    athlete.telephone ||
    athlete.telephone_parent ||
    athlete.telephone_tuteur ||
    athlete.contact_urgence ||
    ''
  );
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

const escapeRegExp = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const LEGACY_HARDCODED_NAME_RE = /\b(?:Ilyes\s+ZEMITI|ZEMITI\s+Ilyes)\b/gi;

/**
 * Répare automatiquement un modèle qui aurait stocké en dur "Ilyes ZEMITI"
 * au lieu des variables dynamiques `{prenom} {nom}`.
 */
function sanitizeTemplateText(text) {
  if (typeof text !== 'string' || !text) return text;
  return text.replace(LEGACY_HARDCODED_NAME_RE, '{prenom} {nom}');
}

function sanitizeTemplatesStore(store) {
  let repaired = false;
  const nextOverrides = {};
  for (const [k, val] of Object.entries(store?.overrides || {})) {
    const clean = sanitizeTemplateText(val);
    if (clean !== val) repaired = true;
    nextOverrides[k] = clean;
  }
  const nextCustomList = (Array.isArray(store?.customList) ? store.customList : []).map((item) => {
    const clean = sanitizeTemplateText(item?.text);
    if (clean !== item?.text) repaired = true;
    return { ...item, text: clean };
  });
  return { store: { overrides: nextOverrides, customList: nextCustomList }, repaired };
}

/**
 * Reconvertit les données nominatives d'un message prévisualisé (pour un athlète donné)
 * en variables dynamiques (`{prenom}`, `{nom}`, `{matricule}`, `{portal_url}`) avant
 * de sauvegarder le texte comme modèle réutilisable pour tous les membres.
 */
export function extractTemplateFromRenderedMessage(rawText, athlete, { portalUrl = '' } = {}) {
  let result = sanitizeTemplateText(String(rawText || '').trim());
  if (!result || !athlete) return result;

  const prenom = String(athlete.prenom || '').trim();
  const nom = String(athlete.nom || '').trim();

  if (prenom && nom) {
    const fullNameVariants = [
      `${escapeRegExp(prenom)}\\s+${escapeRegExp(nom)}`,
      `${escapeRegExp(nom)}\\s+${escapeRegExp(prenom)}`,
    ];
    fullNameVariants.forEach((pattern) => {
      result = result.replace(new RegExp(pattern, 'gi'), '{prenom} {nom}');
    });
  }

  const qr = String(athlete.token_qr || '').trim();
  if (qr.length >= 5) {
    result = result.replace(new RegExp(escapeRegExp(qr), 'g'), '{matricule}');
  }

  const cleanPortalUrl = String(portalUrl || '').trim();
  if (cleanPortalUrl) {
    result = result.replace(new RegExp(escapeRegExp(cleanPortalUrl), 'g'), '{portal_url}');
  }

  return result;
}

/**
 * Remplace les balises dynamiques ({prenom}, {nom}, {groupe}, {matricule}, {portal_url}, {montant})
 */
export function interpolateWhatsAppMessage(rawText, athlete, { montant = 3000, portalUrl = '' } = {}) {
  const grp = athlete?.groupes?.nom || athlete?.groupe || 'Section Natation';
  const cleanTemplate = sanitizeTemplateText(String(rawText || ''));
  return cleanTemplate
    .replace(/\{prenom\}/gi, athlete?.prenom || '')
    .replace(/\{nom\}/gi, (athlete?.nom || '').toUpperCase())
    .replace(/\{groupe\}/gi, grp)
    .replace(/\{matricule\}/gi, athlete?.token_qr || "Disponible à l'accueil")
    .replace(/\{portal_url\}/gi, portalUrl || 'https://ovia-sport-app.vercel.app/espace-membre')
    .replace(/\{montant\}/gi, formatDA(montant));
}

/**
 * Lecture synchrone (et auto-nettoyée) des modèles en cache localStorage
 */
export function getCachedWhatsAppTemplates() {
  try {
    const raw = localStorage.getItem(WA_CUSTOM_TEMPLATES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const { store, repaired } = sanitizeTemplatesStore(parsed);
        if (repaired) {
          localStorage.setItem(WA_CUSTOM_TEMPLATES_KEY, JSON.stringify(store));
        }
        return store;
      }
    }
  } catch {}
  return { overrides: {}, customList: [] };
}

/**
 * Charge les modèles personnalisés/modifiés (Supabase `club_settings` + cache local)
 * Structure : { overrides: { [tplId]: string }, customList: [{ id, label, text, updatedAt }] }
 */
export async function fetchSavedWhatsAppTemplates() {
  const localData = getCachedWhatsAppTemplates();

  try {
    const { data, error } = await supabase
      .from('club_settings')
      .select('value')
      .eq('key', 'whatsapp_custom_templates')
      .maybeSingle();

    if (!error && data?.value) {
      const parsed =
        typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      if (parsed && typeof parsed === 'object') {
        const { store: merged, repaired } = sanitizeTemplatesStore(parsed);
        try {
          localStorage.setItem(WA_CUSTOM_TEMPLATES_KEY, JSON.stringify(merged));
        } catch {}
        // Répare automatiquement l'entrée Supabase dès qu'un admin authentifié charge le module
        if (repaired) {
          try {
            await supabase
              .from('club_settings')
              .upsert(
                { key: 'whatsapp_custom_templates', value: JSON.stringify(merged) },
                { onConflict: 'key' }
              );
          } catch {
            // Repli silencieux si non authentifié
          }
        }
        return merged;
      }
    }
  } catch {
    // Repli local silencieux
  }

  return localData;
}

/**
 * Enregistre les modèles personnalisés/modifiés dans `localStorage` ET Supabase `club_settings`
 */
export async function saveWhatsAppTemplates(payload) {
  const { store: normalized } = sanitizeTemplatesStore(payload);

  try {
    localStorage.setItem(WA_CUSTOM_TEMPLATES_KEY, JSON.stringify(normalized));
  } catch {}

  try {
    await supabase
      .from('club_settings')
      .upsert(
        { key: 'whatsapp_custom_templates', value: JSON.stringify(normalized) },
        { onConflict: 'key' }
      );
  } catch {
    // Sauvegarde locale déjà effectuée
  }

  return normalized;
}

/**
 * Lit l'historique des messages WhatsApp enregistrés/envoyés
 */
export function getWhatsAppHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(WA_SENT_HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Supprime un message de l'historique local
 */
export function deleteWhatsAppHistoryItem(id) {
  try {
    const next = getWhatsAppHistory().filter((item) => item.id !== id);
    localStorage.setItem(WA_SENT_HISTORY_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

/**
 * Enregistre un message envoyé ou sauvegardé dans l'historique (avec le texte complet)
 */
export function logWhatsAppDispatch({
  athleteId,
  athleteName,
  phone,
  templateId,
  message = '',
  status = 'sent', // 'sent' | 'saved'
}) {
  try {
    const existing = getWhatsAppHistory();
    const entry = {
      id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      athleteId,
      athleteName,
      phone,
      templateId,
      message,
      status,
      sentAt: new Date().toISOString(),
    };
    const updated = [entry, ...existing].slice(0, 80);
    localStorage.setItem(WA_SENT_HISTORY_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

/**
 * Modèles de messages officiels par défaut : Administration -> Parents / Adhérents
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
      `Bienvenue chez OVIA SPORT 🌊 !\n\nLe dossier et le Badge d'Accès QR de ${athlete?.prenom || ''} ${(athlete?.nom || '').toUpperCase()} sont désormais actifs.\n\n🆔 Matricule : ${athlete?.token_qr || "Disponible à l'accueil"}\n📲 Accédez à votre badge numérique, vos chronos et vos documents sur :\n${portalUrl}\n\nÀ très vite au bord du bassin !`,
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
