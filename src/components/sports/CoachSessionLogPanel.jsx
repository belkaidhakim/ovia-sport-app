import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BookOpen, Plus, Trash2, Waves, Calendar } from 'lucide-react';
import { Card, Button, Badge, Input, Select } from '../ui';
import { supabase } from '../../supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { SESSION_THEMES, computeWeeklySessionStats } from '../../utils/coachHelpers';
import toast from 'react-hot-toast';

const LOCAL_SESSIONS_KEY = 'ovia_coach_sessions_local_v1';

export default function CoachSessionLogPanel({ groupes = [], defaultGroupId = '' }) {
  const { user, role } = useAuth();
  const isStaffManager = role === 'admin' || role === 'secretaire';

  const [sessions, setSessions] = useState([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    groupe_id: defaultGroupId || '',
    date_seance: new Date().toISOString().split('T')[0],
    theme: 'Technique',
    distance_metres: '1500',
    contenu: '',
    remarques: '',
    statut: 'REALISEE',
  });

  useEffect(() => {
    if (defaultGroupId && !form.groupe_id) {
      setForm((p) => ({ ...p, groupe_id: defaultGroupId }));
    }
  }, [defaultGroupId, form.groupe_id]);

  const loadLocal = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_SESSIONS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadSessions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('seances_entrainement')
        .select('*')
        .order('date_seance', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(60);

      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          setTableMissing(true);
          setSessions(loadLocal());
          return;
        }
        throw error;
      }
      setTableMissing(false);
      setSessions(data || []);
    } catch {
      setSessions(loadLocal());
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const weeklyStats = useMemo(() => computeWeeklySessionStats(sessions), [sessions]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const coachNom = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Entraîneur';
    const payload = {
      groupe_id: form.groupe_id || null,
      coach_id: user?.id || null,
      coach_nom: coachNom,
      date_seance: form.date_seance,
      theme: form.theme,
      distance_metres: Math.max(0, Number(form.distance_metres) || 0),
      contenu: form.contenu.trim() || null,
      remarques: form.remarques.trim() || null,
      statut: form.statut,
    };

    try {
      if (tableMissing) {
        const localRow = { ...payload, id: `local-${Date.now()}`, created_at: new Date().toISOString() };
        const updated = [localRow, ...sessions];
        setSessions(updated);
        try { localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(updated.slice(0, 60))); } catch {}
        toast.success('Séance enregistrée en local (exécutez SQL v12 pour synchroniser)');
      } else {
        const { data, error } = await supabase
          .from('seances_entrainement')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        setSessions((prev) => [data, ...prev]);
        toast.success('Séance enregistrée dans le cahier !');
      }
      setForm((p) => ({ ...p, contenu: '', remarques: '' }));
    } catch (err) {
      toast.error('Erreur enregistrement : ' + (err?.message || 'inconnue'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!row?.id) return;
    if (String(row.id).startsWith('local-')) {
      const updated = sessions.filter((s) => s.id !== row.id);
      setSessions(updated);
      try { localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(updated)); } catch {}
      toast.success('Séance retirée');
      return;
    }
    try {
      const { error } = await supabase.from('seances_entrainement').delete().eq('id', row.id);
      if (error) throw error;
      setSessions((prev) => prev.filter((s) => s.id !== row.id));
      toast.success('Séance supprimée');
    } catch {
      toast.error('Suppression non autorisée');
    }
  };

  return (
    <div className="space-y-4">
      {/* Résumé 7 jours */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-aqua-500/15 text-aqua-600 dark:text-aqua-400 flex items-center justify-center shrink-0">
            <BookOpen size={19} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-500">Séances (7j)</div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{weeklyStats.count}</div>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
            <Waves size={19} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-500">Volume (7j)</div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{weeklyStats.totalKm} km</div>
          </div>
        </Card>
      </div>

      {tableMissing && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-semibold">
          Mode local actif : exécutez <code>supabase/v12_coach_module.sql</code> dans Supabase pour partager le cahier de séances dans le Cloud.
        </div>
      )}

      {/* Formulaire saisie rapide */}
      <Card>
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0 mb-3">
          <Plus size={18} className="text-primary-500" /> Consigner une séance d&apos;entraînement
        </h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Select
              value={form.groupe_id}
              onChange={(e) => setForm((p) => ({ ...p, groupe_id: e.target.value }))}
            >
              <option value="">Tous / Groupe libre</option>
              {groupes.map((g) => (
                <option key={g.id} value={g.id}>{g.nom}</option>
              ))}
            </Select>
            <Input
              type="date"
              value={form.date_seance}
              onChange={(e) => setForm((p) => ({ ...p, date_seance: e.target.value }))}
              required
            />
            <Select
              value={form.theme}
              onChange={(e) => setForm((p) => ({ ...p, theme: e.target.value }))}
            >
              {SESSION_THEMES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
            <Input
              type="number"
              min="0"
              step="50"
              value={form.distance_metres}
              onChange={(e) => setForm((p) => ({ ...p, distance_metres: e.target.value }))}
              placeholder="Distance (m)"
            />
          </div>

          <textarea
            rows={2}
            value={form.contenu}
            onChange={(e) => setForm((p) => ({ ...p, contenu: e.target.value }))}
            placeholder="Contenu de la séance (ex: 400m échauf · 8x50m Crawl éducatifs · 200m retour calme)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
          />

          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <Input
              value={form.remarques}
              onChange={(e) => setForm((p) => ({ ...p, remarques: e.target.value }))}
              placeholder="Remarques coach / ressenti du groupe (optionnel)"
              className="flex-1"
            />
            <Button type="submit" variant="primary" disabled={saving} className="min-h-[44px] shrink-0">
              {saving ? 'Enregistrement...' : 'Enregistrer la séance'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Historique */}
      <div className="space-y-2.5">
        {sessions.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            Aucune séance consignée pour le moment.
          </Card>
        ) : (
          sessions.map((s) => {
            const grp = groupes.find((g) => String(g.id) === String(s.groupe_id));
            const canDelete = isStaffManager || String(s.id).startsWith('local-');
            return (
              <Card key={s.id} className="p-4 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge status="INFO">{s.theme}</Badge>
                      {grp && <Badge status="NEUTRAL">{grp.nom}</Badge>}
                      <span className="text-xs font-mono font-bold text-aqua-600 dark:text-aqua-400">
                        {Number(s.distance_metres || 0).toLocaleString('fr-FR')} m
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} /> {new Date(s.date_seance).toLocaleDateString('fr-FR')}
                      </span>
                      {s.coach_nom && <span>· {s.coach_nom}</span>}
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(s)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer shrink-0"
                      title="Supprimer"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                {s.contenu && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 m-0 whitespace-pre-line">{s.contenu}</p>
                )}
                {s.remarques && (
                  <p className="text-xs italic text-slate-500 dark:text-slate-400 m-0">Note : {s.remarques}</p>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
