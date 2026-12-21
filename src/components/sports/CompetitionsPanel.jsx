import React, { useState, useEffect, useCallback } from 'react';
import { Trophy, Plus, Trash2, Calendar, MapPin, Users } from 'lucide-react';
import { Card, Button, Badge, Input, Select, EmptyState } from '../ui';
import { supabase } from '../../supabaseClient';
import { SWIMMING_EVENTS, parseTimeToSeconds } from '../../utils/swimmingCategories';
import { calculateAquaPoints } from '../../utils/aquaPoints';
import toast from 'react-hot-toast';

export default function CompetitionsPanel({ athletes = [] }) {
  const [competitions, setCompetitions] = useState([]);
  const [engagements, setEngagements] = useState([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [tableMissing, setTableMissing] = useState(false);

  const [newComp, setNewComp] = useState({
    nom: '',
    date_debut: new Date().toISOString().split('T')[0],
    lieu: '',
    bassin: '25m',
    niveau: 'Ligue / Régional',
  });
  const [newEng, setNewEng] = useState({
    athlete_id: '',
    event_id: '50_NL',
    temps_engagement: '',
    temps_realise: '',
  });

  const loadCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('*')
        .order('date_debut', { ascending: false });
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          setTableMissing(true);
          return;
        }
        throw error;
      }
      setTableMissing(false);
      setCompetitions(data || []);
      if (data?.length > 0 && !selectedCompId) {
        setSelectedCompId(data[0].id);
      }
    } catch (err) {
      console.warn('Competitions load warning:', err);
    }
  }, [selectedCompId]);

  const loadEngagements = useCallback(async (compId) => {
    if (!compId) {
      setEngagements([]);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('competition_engagements')
        .select('*')
        .eq('competition_id', compId)
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        setEngagements(data);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  useEffect(() => {
    if (selectedCompId) loadEngagements(selectedCompId);
  }, [selectedCompId, loadEngagements]);

  const handleAddComp = async (e) => {
    e.preventDefault();
    if (!newComp.nom.trim()) return;
    try {
      const { data, error } = await supabase
        .from('competitions')
        .insert([{ ...newComp, nom: newComp.nom.trim(), lieu: newComp.lieu.trim() || null }])
        .select()
        .single();
      if (error) throw error;
      toast.success('Compétition ajoutée !');
      setNewComp({ nom: '', date_debut: new Date().toISOString().split('T')[0], lieu: '', bassin: '25m', niveau: 'Ligue / Régional' });
      setCompetitions((prev) => [data, ...prev]);
      setSelectedCompId(data.id);
    } catch (err) {
      toast.error('Erreur ajout compétition : ' + (err?.message || 'Exécutez SQL v11'));
    }
  };

  const handleAddEngagement = async (e) => {
    e.preventDefault();
    if (!selectedCompId || !newEng.athlete_id) return;
    const comp = competitions.find((c) => c.id === selectedCompId);
    const ath = athletes.find((a) => String(a.id) === String(newEng.athlete_id));
    const sec = parseTimeToSeconds(newEng.temps_realise);
    const points = sec > 0 ? calculateAquaPoints({ eventId: newEng.event_id, seconds: sec, sexe: ath?.sexe, bassin: comp?.bassin || '25m' }) : null;

    try {
      const { data, error } = await supabase
        .from('competition_engagements')
        .insert([{
          competition_id: selectedCompId,
          athlete_id: newEng.athlete_id,
          event_id: newEng.event_id,
          temps_engagement: newEng.temps_engagement.trim() || null,
          temps_realise: newEng.temps_realise.trim() || null,
          points_aqua: points,
        }])
        .select()
        .single();
      if (error) throw error;
      setEngagements((prev) => [data, ...prev]);
      setNewEng({ athlete_id: '', event_id: newEng.event_id, temps_engagement: '', temps_realise: '' });
      toast.success(points ? `Engagé (${points} pts AQUA)` : 'Nageur engagé !');
    } catch (err) {
      toast.error('Erreur engagement : ' + (err?.message || 'inconnue'));
    }
  };

  const handleDeleteEngagement = async (id) => {
    try {
      await supabase.from('competition_engagements').delete().eq('id', id);
      setEngagements((prev) => prev.filter((item) => item.id !== id));
      toast.success('Engagement retiré');
    } catch {
      toast.error('Impossible de retirer cet engagement');
    }
  };

  if (tableMissing) {
    return (
      <Card>
        <EmptyState
          icon={Trophy}
          title="Module Compétitions prêt à activer"
          description="Exécutez le script supabase/v11_business_wave3_competition_rh.sql dans Supabase SQL Editor pour gérer les meetings FANA, engagements et points AQUA."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0 mb-3">
          <Trophy size={18} className="text-amber-500" /> Créer un Meeting / Compétition
        </h3>
        <form onSubmit={handleAddComp} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Nom de la compétition *</label>
            <Input value={newComp.nom} onChange={(e) => setNewComp((p) => ({ ...p, nom: e.target.value }))} placeholder="Ex: Meeting Régional Bouira" required />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Date</label>
            <Input type="date" value={newComp.date_debut} onChange={(e) => setNewComp((p) => ({ ...p, date_debut: e.target.value }))} required />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Bassin &amp; Lieu</label>
            <div className="flex gap-2">
              <Select value={newComp.bassin} onChange={(e) => setNewComp((p) => ({ ...p, bassin: e.target.value }))} className="w-24">
                <option value="25m">25m</option>
                <option value="50m">50m</option>
              </Select>
              <Input value={newComp.lieu} onChange={(e) => setNewComp((p) => ({ ...p, lieu: e.target.value }))} placeholder="OPOW" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full min-h-[42px]">
            <Plus size={15} /> Ajouter
          </Button>
        </form>
      </Card>

      {competitions.length === 0 ? (
        <Card>
          <EmptyState icon={Calendar} title="Aucune compétition planifiée" description="Ajoutez votre premier meeting ci-dessus pour engager vos nageurs." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="space-y-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 m-0 mb-2">Calendrier ({competitions.length})</h4>
            {competitions.map((comp) => (
              <button
                key={comp.id}
                type="button"
                onClick={() => setSelectedCompId(comp.id)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  selectedCompId === comp.id
                    ? 'bg-primary-50 dark:bg-primary-500/15 border-primary-400 text-slate-900 dark:text-white'
                    : 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="font-bold text-sm truncate">{comp.nom}</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-1">
                  <span className="inline-flex items-center gap-1"><Calendar size={11} /> {new Date(comp.date_debut).toLocaleDateString('fr-FR')}</span>
                  {comp.lieu && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {comp.lieu}</span>}
                  <Badge status="INFO">{comp.bassin}</Badge>
                </div>
              </button>
            ))}
          </Card>

          <Card className="lg:col-span-2 space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 m-0 flex items-center gap-1.5">
              <Users size={14} /> Engagements &amp; Résultats ({engagements.length})
            </h4>

            <form onSubmit={handleAddEngagement} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
              <div className="sm:col-span-2">
                <Select value={newEng.athlete_id} onChange={(e) => setNewEng((p) => ({ ...p, athlete_id: e.target.value }))} required>
                  <option value="">Sélectionner un nageur</option>
                  {athletes.map((a) => (
                    <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>
                  ))}
                </Select>
              </div>
              <Select value={newEng.event_id} onChange={(e) => setNewEng((p) => ({ ...p, event_id: e.target.value }))}>
                {SWIMMING_EVENTS.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.shortLabel}</option>
                ))}
              </Select>
              <Input value={newEng.temps_realise} onChange={(e) => setNewEng((p) => ({ ...p, temps_realise: e.target.value }))} placeholder="Chrono (ex: 31.45)" />
              <Button type="submit" variant="primary" className="min-h-[40px]">Engager</Button>
            </form>

            {engagements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Aucun nageur engagé sur cette compétition.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                      <th className="py-2 px-3">Nageur</th>
                      <th className="py-2 px-3">Épreuve</th>
                      <th className="py-2 px-3">Chrono</th>
                      <th className="py-2 px-3">AQUA Pts</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {engagements.map((eng) => {
                      const ath = athletes.find((a) => String(a.id) === String(eng.athlete_id));
                      const ev = SWIMMING_EVENTS.find((item) => item.id === eng.event_id);
                      return (
                        <tr key={eng.id}>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            {ath ? `${ath.nom} ${ath.prenom}` : eng.athlete_id}
                          </td>
                          <td className="py-2.5 px-3">{ev?.shortLabel || eng.event_id}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {eng.temps_realise || eng.temps_engagement || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold">
                            {eng.points_aqua ? <Badge status="INFO">{eng.points_aqua} pts</Badge> : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteEngagement(eng.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
