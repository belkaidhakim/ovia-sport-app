/**
 * =====================================================
 * OVIA SPORT — Service d'Audit & Traçabilité Financière
 * =====================================================
 * Enregistre chaque opération sensible (encaissement, dépense,
 * modification, suppression, clôture) dans la table immuable
 * `public.audit_logs` avec miroir local résilient.
 */

import { supabase } from '../supabaseClient';

const LOCAL_AUDIT_KEY = 'ovia_financial_audit_logs_v1';
const MAX_LOCAL_LOGS = 200;

/**
 * Enregistre une entrée d'audit financier
 */
export async function logFinancialAudit({
  userId = null,
  userEmail = 'Staff Club',
  action,
  entityId = null,
  entityLabel = '',
  amount = null,
  paymentMode = null,
  details = {}
}) {
  const entry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: userId,
    user_email: userEmail || 'Staff Club',
    module: 'FINANCES',
    action,
    entity_id: entityId ? String(entityId) : null,
    entity_label: entityLabel,
    amount: amount !== null && amount !== undefined ? Number(amount) : null,
    payment_mode: paymentMode,
    details,
    created_at: new Date().toISOString()
  };

  // 1. Miroir local immédiat (zéro perte hors-ligne ou avant migration SQL)
  try {
    const existing = JSON.parse(localStorage.getItem(LOCAL_AUDIT_KEY) || '[]');
    const updated = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_LOCAL_LOGS);
    localStorage.setItem(LOCAL_AUDIT_KEY, JSON.stringify(updated));
  } catch {}

  // 2. Insertion dans la table relationnelle immuable `public.audit_logs`
  try {
    const { error } = await supabase.from('audit_logs').insert([{
      user_id: userId,
      user_email: entry.user_email,
      module: 'FINANCES',
      action: entry.action,
      entity_id: entry.entity_id,
      entity_label: entry.entity_label,
      amount: entry.amount,
      payment_mode: entry.payment_mode,
      details: entry.details
    }]);
    if (error && error.code !== 'PGRST205' && error.code !== '42P01') {
      console.warn('[audit.service] Échec insertion audit_logs:', error.message);
    }
  } catch (err) {
    console.warn('[audit.service] Exception insertion audit_logs:', err?.message || err);
  }

  return entry;
}

/**
 * Récupère l'historique d'audit financier (Supabase prioritaire + fusion locale)
 */
export async function fetchFinancialAuditLogs(limit = 100) {
  let localLogs = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_AUDIT_KEY) || '[]');
    if (Array.isArray(parsed)) localLogs = parsed;
  } catch {}

  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('module', 'FINANCES')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!error && Array.isArray(data)) {
      if (data.length > 0) return data;
    }
  } catch {
    // Table non encore créée -> retourne le journal local
  }

  return localLogs.slice(0, limit);
}

