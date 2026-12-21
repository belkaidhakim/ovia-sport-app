import React, { useState, useEffect, useCallback } from 'react';
import { Megaphone, Plus, Trash2, Pin, CalendarOff } from 'lucide-react';
import { Card, Button, Badge, Input, Select, EmptyState } from '../ui';
import { supabase } from '../../supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export default function AnnouncementsClosuresPanel({ groupes = [] }) {
  const { user, role } = useAuth();
  const canManage = role === 'admin' || role === 'secretaire';

  const [annonces, setAnnonces] = useState([]);
  const [fermetures, setFermetures] = useState([]);
  const [tableMissing, setTableMissing] = useState(false);

  const [newAnnonce, setNewAnnonce] = useState({
    titre: '',
    contenu: '',
    categorie: 'INFO',
    groupe_id: '',
    est_epinglee: false,
  });

  const [newFermeture, setNewFermeture] = useState({
    titre: '',
    date_debut: new Date().toISOString().split('T')[0],
    date_fin: new Date().toISOString().split('T')[0],
    type: 'VACANCES',
  });

  const loadAll = useCallback(async () => {
    try {
      const [annRes, ferRes] = await Promise.all([
        supabase
          .from('annonces')
          .select('*')
          .order('est_epinglee', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('periodes_fermeture')
          .select('*')
          .order('date_debut', { ascending: false }),
      ]);

      if (
        annRes.error?.code === '42P01' ||
        annRes.error?.code === 'PGRST205' ||
        ferRes.error?.code === '42P01' ||
        ferRes.error?.code === 'PGRST205'
      ) {
        setTableMissing(true);
        return;
      }
      setTableMissing(false);
      if (!annRes.error && Array.isArray(annRes.data)) setAnnonces(annRes.data);
      if (!ferRes.error && Array.isArray(ferRes.data)) setFermetures(ferRes.data);
    } catch (err) {
      console.warn('AnnouncementsClosuresPanel load warning:', err);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddAnnonce = async (e) => {
    e.preventDefault();
    if (!newAnnonce.titre.trim() || !newAnnonce.contenu.trim()) return;
    try {
      const { data, error } = await supabase
        .from('annonces')
        .insert([{
          titre: newAnnonce.titre.trim(),
          contenu: newAnnonce.contenu.trim(),
          categorie: newAnnonce.categorie,
          groupe_id: newAnnonce.groupe_id || null,
          est_epinglee: Boolean(newAnnonce.est_epinglee),
          est_active: true,
          created_by: user?.id || null,
        }])
        .select()
        .single();
      if (error) throw error;
      setAnnonces((prev) => [data, ...prev]);
      setNewAnnonce({ titre: '', contenu: '', categorie: 'INFO', groupe_id: '', est_epinglee: false });
      toast.success('Annonce publiée sur le Portail Adhérent !');
    } catch (err) {
      toast.error('Erreur publication : ' + (err?.message || 'Exécutez SQL v10'));
    }
  };

  const handleTogglePin = async (ann) => {
    try {
      const next = !ann.est_epinglee;
      const { error } = await supabase.from('annonces').update({ est_epinglee: next }).eq('id', ann.id);
      if (error) throw error;
      setAnnonces((prev) =>
        prev
          .map((a) => (a.id === ann.id ? { ...a, est_epinglee: next } : a))
          .sort((a, b) => Number(b.est_epinglee) - Number(a.est_epinglee))
      );
    } catch {
      toast.error('Impossible de modifier cette annonce');
    }
  };

  const handleDeleteAnnonce = async (id) => {
    try {
      await supabase.from('annonces').delete().eq('id', id);
      setAnnonces((prev) => prev.filter((a) => a.id !== id));
      toast.success('Annonce supprimée');
    } catch {
      toast.error('Impossible de supprimer cette annonce');
    }
  };

  const handleAddFermeture = async (e) => {
    e.preventDefault();
    if (!newFermeture.titre.trim()) return;
    if (newFermeture.date_fin < newFermeture.date_debut) {
      toast.error('La date de fin doit être postérieure ou égale à la date de début.');
      return;
    }
    try {
      const { data, error } = await supabase
        .from('periodes_fermeture')
        .insert([{
          titre: newFermeture.titre.trim(),
          date_debut: newFermeture.date_debut,
          date_fin: newFermeture.date_fin,
          type: newFermeture.type,
        }])
        .select()
        .single();
      if (error) throw error;
      setFermetures((prev) => [data, ...prev]);
      setNewFermeture({
        titre: '',
        date_debut: new Date().toISOString().split('T')[0],
        date_fin: new Date().toISOString().split('T')[0],
        type: 'VACANCES',
      });
      toast.success('Période de fermeture ajoutée !');
    } catch (err) {
      toast.error('Erreur ajout fermeture : ' + (err?.message || 'Exécutez SQL v10'));
    }
  };

  const handleDeleteFermeture = async (id) => {
    try {
      await supabase.from('periodes_fermeture').delete().eq('id', id);
      setFermetures((prev) => prev.filter((f) => f.id !== id));
      toast.success('Période supprimée');
    } catch {
      toast.error('Impossible de supprimer');
    }
  };

  if (tableMissing) {
    return (
      <Card className="mt-6">
        <EmptyState
          icon={Megaphone}
          title="Annonces & Fermetures prêtes à activer"
          description="Exécutez le script supabase/v10_business_wave2_erp.sql dans Supabase SQL Editor pour publier des actualités vers le Portail Adhérent et planifier les vacances/fermetures."
        />
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
      {/* ANNONCES DYNAMIQUES PORTAIL ADHÉRENT */}
      <Card className="space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0">
            <Megaphone size={18} className="text-sky-500" /> Annonces Portail Adhérent ({annonces.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
            Visible instantanément dans l&apos;onglet « Club » de l&apos;espace famille.
          </p>
        </div>

        {canManage && (
          <form onSubmit={handleAddAnnonce} className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <Input
              value={newAnnonce.titre}
              onChange={(e) => setNewAnnonce((p) => ({ ...p, titre: e.target.value }))}
              placeholder="Titre de l'annonce *"
              required
            />
            <textarea
              rows={2}
              value={newAnnonce.contenu}
              onChange={(e) => setNewAnnonce((p) => ({ ...p, contenu: e.target.value }))}
              placeholder="Message court pour les parents et nageurs *"
              required
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={newAnnonce.categorie}
                onChange={(e) => setNewAnnonce((p) => ({ ...p, categorie: e.target.value }))}
              >
                <option value="INFO">Info Club</option>
                <option value="COMPETITION">Compétition</option>
                <option value="FERMETURE">Fermeture</option>
                <option value="URGENT">Urgent</option>
              </Select>
              <Select
                value={newAnnonce.groupe_id}
                onChange={(e) => setNewAnnonce((p) => ({ ...p, groupe_id: e.target.value }))}
              >
                <option value="">Tous les groupes</option>
                {groupes.map((g) => (
                  <option key={g.id} value={g.id}>{g.nom}</option>
                ))}
              </Select>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAnnonce.est_epinglee}
                  onChange={(e) => setNewAnnonce((p) => ({ ...p, est_epinglee: e.target.checked }))}
                  className="accent-sky-600"
                />
                Épingler en tête
              </label>
              <Button type="submit" variant="primary" size="sm">
                <Plus size={14} /> Publier
              </Button>
            </div>
          </form>
        )}

        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {annonces.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Aucune annonce personnalisée publiée.
            </div>
          ) : (
            annonces.map((ann) => {
              const grp = groupes.find((g) => String(g.id) === String(ann.groupe_id));
              return (
                <div key={ann.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge status={ann.categorie === 'URGENT' || ann.categorie === 'FERMETURE' ? 'DANGER' : ann.categorie === 'COMPETITION' ? 'WARNING' : 'INFO'}>
                          {ann.est_epinglee ? '📌 ' : ''}{ann.categorie}
                        </Badge>
                        {grp && <span className="text-[10px] font-bold text-slate-500">{grp.nom}</span>}
                      </div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white mt-1">{ann.titre}</div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(ann)}
                          className={`p-1.5 rounded-lg border-0 bg-transparent cursor-pointer ${ann.est_epinglee ? 'text-sky-500' : 'text-slate-400'}`}
                          title="Épingler / Désépingler"
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnonce(ann.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 m-0 whitespace-pre-line">{ann.contenu}</p>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* PÉRIODES DE FERMETURE / VACANCES CLUB */}
      <Card className="space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 m-0">
            <CalendarOff size={18} className="text-amber-500" /> Fermetures &amp; Vacances ({fermetures.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
            Vacances scolaires, Ramadan ou maintenance bassin pour éviter les faux décrochages.
          </p>
        </div>

        {canManage && (
          <form onSubmit={handleAddFermeture} className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                value={newFermeture.titre}
                onChange={(e) => setNewFermeture((p) => ({ ...p, titre: e.target.value }))}
                placeholder="Ex: Vidange bassin 25m *"
                required
              />
              <Select
                value={newFermeture.type}
                onChange={(e) => setNewFermeture((p) => ({ ...p, type: e.target.value }))}
              >
                <option value="VACANCES">Vacances scolaires</option>
                <option value="RAMADAN">Ramadan / Fête</option>
                <option value="TECHNIQUE">Maintenance bassin</option>
                <option value="AUTRE">Autre</option>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="date"
                value={newFermeture.date_debut}
                onChange={(e) => setNewFermeture((p) => ({ ...p, date_debut: e.target.value }))}
                required
              />
              <Input
                type="date"
                value={newFermeture.date_fin}
                onChange={(e) => setNewFermeture((p) => ({ ...p, date_fin: e.target.value }))}
                required
              />
            </div>
            <div className="flex justify-end pt-1">
              <Button type="submit" variant="secondary" size="sm">
                <Plus size={14} /> Ajouter la période
              </Button>
            </div>
          </form>
        )}

        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {fermetures.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              Aucune fermeture planifiée.
            </div>
          ) : (
            fermetures.map((f) => (
              <div key={f.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge status="WARNING">{f.type}</Badge>
                    <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{f.titre}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    Du {new Date(f.date_debut).toLocaleDateString('fr-FR')} au {new Date(f.date_fin).toLocaleDateString('fr-FR')}
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => handleDeleteFermeture(f.id)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border-0 bg-transparent cursor-pointer shrink-0"
                    title="Supprimer"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
