import { supabase } from '../supabaseClient';
import { DEFAULT_SOCIAL_LINKS } from '../config/constants';

const SOCIAL_CACHE_KEY = 'ovia_club_social_links_v1';

/**
 * Normalise une URL de réseau social (ajout https:// ou préfixe Instagram pour @pseudo)
 */
export function normalizeSocialUrl(rawValue, platform) {
  const val = String(rawValue || '').replace(/"/g, '').trim();
  if (!val) return '';

  if (platform === 'instagram' && !val.includes('http') && !val.includes('instagram.com')) {
    const handle = val.replace(/^@+/, '').replace(/\/+$/, '');
    return handle ? `https://www.instagram.com/${handle}/` : '';
  }

  if (/^https?:\/\//i.test(val)) return val;
  return `https://${val.replace(/^\/+/, '')}`;
}

/**
 * Extrait un libellé court lisible pour une URL Instagram ou Facebook
 */
export function formatInstagramHandle(url) {
  try {
    const parsed = new URL(url);
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    return seg ? `@${seg}` : '@oviaswim';
  } catch {
    return '@oviaswim';
  }
}

/**
 * Récupère les liens Facebook & Instagram officiels du club (`club_settings` + cache local)
 */
export async function fetchClubSocialLinks() {
  let result = { ...DEFAULT_SOCIAL_LINKS };
  try {
    const cached = localStorage.getItem(SOCIAL_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.facebook) result.facebook = parsed.facebook;
      if (parsed?.instagram) result.instagram = parsed.instagram;
    }
  } catch {
    // Ignore cache parse issues
  }

  try {
    const { data, error } = await supabase
      .from('club_settings')
      .select('key, value')
      .in('key', ['club_facebook_url', 'club_instagram_url']);

    if (!error && Array.isArray(data) && data.length > 0) {
      const map = Object.fromEntries(data.map((row) => [row.key, row.value]));
      const fb = normalizeSocialUrl(map.club_facebook_url, 'facebook');
      const ig = normalizeSocialUrl(map.club_instagram_url, 'instagram');
      if (fb) result.facebook = fb;
      if (ig) result.instagram = ig;
      try {
        localStorage.setItem(SOCIAL_CACHE_KEY, JSON.stringify(result));
      } catch {
        // Ignore storage quota issues
      }
    }
  } catch {
    // Garde le fallback par défaut hors-ligne
  }

  return result;
}

/**
 * Enregistre les liens Facebook & Instagram dans `club_settings`
 */
export async function saveClubSocialLinks({ facebook, instagram }) {
  const normalizedFb = normalizeSocialUrl(facebook, 'facebook') || DEFAULT_SOCIAL_LINKS.facebook;
  const normalizedIg = normalizeSocialUrl(instagram, 'instagram') || DEFAULT_SOCIAL_LINKS.instagram;

  const { error } = await supabase
    .from('club_settings')
    .upsert(
      [
        { key: 'club_facebook_url', value: normalizedFb },
        { key: 'club_instagram_url', value: normalizedIg },
      ],
      { onConflict: 'key' }
    );

  if (error) throw error;

  const updated = { facebook: normalizedFb, instagram: normalizedIg };
  try {
    localStorage.setItem(SOCIAL_CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
  return updated;
}
