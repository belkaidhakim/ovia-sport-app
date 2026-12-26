import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Clock, Plus, CheckCircle2, Trash2, Wallet } from 'lucide-react';
import { Card, Button, Badge, Input, Select, EmptyState } from '../ui';
import { supabase } from '../../supabaseClient';
import { formatDA } from '../../utils/formatters';
import toast from 'react-hot-toast';

export default function CoachVacationsPanel({ groupes = [], readOnly = false, coachUserId = null }) {
  const [vacations, setVacations] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [form, setForm] = useState({
    coach_id: '',
    coach_nom: '',
    groupe_id: '',
    date_seance: new Date().toISOString().split('T')[0],
    duree_heures: '1.5',
    taux_horaire: '1000',
    notes: '',
  });

  useEffect(() => {
    if (readOnly) return;
    supabase
      .from('profiles')
      .select('id, email, role')
      .order('email')
      .then(({ data }) => {
        if (Array.isArray(data)) setProfiles(data);
      })
      .catch(() => {});
  }, [readOnly]);

  const loadVacations = useCallback(async () => {
    try {
      let query = supabase
        .from('vacations_coachs')
        .select('*')
        .order('date_seance', { ascending: false })
        .limit(100);
      if (readOnly && coachUserId) {
        query = query.eq('coach_id', coachUserId);
      }
      const { data, error } = await query;
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          setTableMissing(true);
          return;
        }
        throw error;
      }
      setTableMissing(false);
      setVacations(data || []);
    } catch (err) {
      console.warn('Vacations load warning:', err);
    }
  }, [readOnly, coachUserId]);

  useEffect(() => {
    loadVacations();
  }, [loadVacations]);

  const totals = useMemo(() => {
    const totalHours = vacations.reduce((sum, v) => sum + Number(v.duree_heures || 0), 0);
    const totalDue = vacations
      .filter((v) => v.statut !== 'PAYE')
      .reduce((sum, v) => sum + Number(v.montant_total || v.duree_heures * v.taux_horaire || 0), 0);
    const totalPaid = vacations
      .filter((v) => v.statut === 'PAYE')
      .reduce((sum, v) => sum + Number(v.montant_total || v.duree_heures * v.taux_horaire || 0), 0);
    return { totalHours, totalDue, totalPaid };
  }, [vacations]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.coach_nom.trim()) return;
    try {
      const { data, error } = await supabase
        .from('vacations_coachs')
        .insert([{
          coach_id: form.coach_id || null,
          coach_nom: form.coach_nom.trim(),
          groupe_id: form.groupe_id || null,
          date_seance: form.date_seance,
          duree_heures: Number(form.duree_heures) || 1.5,
          taux_horaire: Number(form.taux_horaire) || 0,
          notes: form.notes.trim() || null,
        }])
        .select()
        .single();
      if (error) throw error;
      setVacations((prev) => [data, ...prev]);
      setForm((p) => ({ ...p, notes: '' }));
      toast.success('Vacation coach enregistrée !');
    } catch (err) {
      toast.error('Erreur : ' + (err?.message || 'Exécutez SQL v11'));
    }
  };

  const handleMarkPaid = async (id) => {
    try {
      const { error } = await supabase.from('vacations_coachs').update({ statut: 'PAYE' }).eq('id', id);
      if (error) throw error;
      setVacations((prev) => prev.map((v) => (v.id === id ? { ...v, statut: 'PAYE' } : v)));
      toast.success('Vacation marquée comme payée');
    } catch {
      toast.error('Erreur mise à jour statut');
    }
  };

  const handleDelete = async (id) => {
    try {
      await supabase.from('vacations_coachs').delete().eq('id', id);
      setVacations((prev) => prev.filter((v) => v.id !== id));
      toast.success('Entrée supprimée');
    } catch {
      toast.error('Erreur suppression');
    }
  };

  if (tableMissing) {
    return (
      <Card>
        <EmptyState
          icon={Wallet}
          title="Module Vacations Coachs prêt à activer"
          description="Exécutez le script supabase/v11_business_wave3_competition_rh.sql dans Supabase SQL Editor pour pointer les heures assurées et suivre la paie des entraîneurs."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4">
          <div className="text-[11px] font-bold uppercase text-slate-500">Heures pointées</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">{totals.totalHours.toFixed(1)} h</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-bold uppercase text-amber-500">Reste à payer</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">{formatDA(totals.totalDue)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-bold uppercase text-emerald-500">Déjà payé</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">{formatDA(totals.totalPaid)}</div>
        </Card>
      </div>

      {!readOnly && (
        <Card>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0 mb-3">
            <Clock size={18} className="text-primary-500" /> Pointer une Séance / Vacation Entraîneur
          </h3>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end">
            <Select
              value={form.coach_id}
              onChange={(e) => {
                const prof = profiles.find((pr) => pr.id === e.target.value);
                setForm((p) => ({
                  ...p,
                  coach_id: e.target.value,
                  coach_nom: prof ? prof.email.split('@')[0] : p.coach_nom,
                }));
              }}
            >
              <option value="">Compte coach (lié)</option>
              {profiles.map((pr) => (
                <option key={pr.id} value={pr.id}>{pr.email} ({pr.role})</option>
              ))}
            </Select>
            <Input value={form.coach_nom} onChange={(e) => setForm((p) => ({ ...p, coach_nom: e.target.value }))} placeholder="Nom du coach *" required />
            <Select value={form.groupe_id} onChange={(e) => setForm((p) => ({ ...p, groupe_id: e.target.value }))}>
              <option value="">Groupe (optionnel)</option>
              {groupes.map((g) => (
                <option key={g.id} value={g.id}>{g.nom}</option>
              ))}
            </Select>
            <Input type="date" value={form.date_seance} onChange={(e) => setForm((p) => ({ ...p, date_seance: e.target.value }))} required />
            <Input type="number" step="0.25" min="0.25" value={form.duree_heures} onChange={(e) => setForm((p) => ({ ...p, duree_heures: e.target.value }))} placeholder="Heures" required />
            <Input type="number" step="50" min="0" value={form.taux_horaire} onChange={(e) => setForm((p) => ({ ...p, taux_horaire: e.target.value }))} placeholder="Taux DA/h" required />
            <Button type="submit" variant="primary" className="w-full min-h-[40px]"><Plus size={15} /> Pointer</Button>
          </form>
        </Card>
      )}

      <Card noPadding className="overflow-hidden">
        {vacations.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Aucune vacation enregistrée.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[650px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Entraîneur</th>
                  <th className="py-2.5 px-4">Groupe</th>
                  <th className="py-2.5 px-4">Durée</th>
                  <th className="py-2.5 px-4">Montant</th>
                  <th className="py-2.5 px-4">Statut</th>
                  {!readOnly && <th className="py-2.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {vacations.map((v) => {
                  const grp = groupes.find((g) => String(g.id) === String(v.groupe_id));
                  const total = Number(v.montant_total || v.duree_heures * v.taux_horaire || 0);
                  return (
                    <tr key={v.id}>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{new Date(v.date_seance).toLocaleDateString('fr-FR')}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{v.coach_nom}</td>
                      <td className="py-2.5 px-4">{grp?.nom || '-'}</td>
                      <td className="py-2.5 px-4 tabular-nums">{v.duree_heures} h</td>
                      <td className="py-2.5 px-4 font-bold tabular-nums text-slate-900 dark:text-white">{formatDA(total)}</td>
                      <td className="py-2.5 px-4">
                        <Badge status={v.statut === 'PAYE' ? 'SUCCESS' : 'WARNING'}>
                          {v.statut === 'PAYE' ? 'Payé' : 'À payer'}
                        </Badge>
                      </td>
                      {!readOnly && (
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {v.statut !== 'PAYE' && (
                              <button
                                type="button"
                                onClick={() => handleMarkPaid(v.id)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-500/10 border-0 bg-transparent cursor-pointer"
                                title="Marquer comme payé"
                              >
                                <CheckCircle2 size={15} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDelete(v.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer"
                              title="Supprimer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
