import { useState, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { resetPresences } from '../services/finances.service';
import { emitAthletesUpdated } from './useAthletes';
import toast from 'react-hot-toast';

export function useCotisations() {
  const [cotisations, setCotisations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchCotisations = useCallback(async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('cotisations')
        .select(`
          *,
          athletes(id, nom, prenom, groupe, telephone, date_naissance, token_qr, groupes(nom))
        `)
        .order('date_paiement', { ascending: false });

      if (error) throw error;
      setCotisations(data || []);
      setError(null);
    } catch (err) {
      console.error('Erreur fetchCotisations:', err);
      setError(err.message);
      toast.error('Erreur lors du chargement des finances');
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteCotisation = async (id) => {
    try {
      const { error } = await supabase
        .from('cotisations')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setCotisations(prev => prev.filter(c => c.id !== id));
      emitAthletesUpdated();
      toast.success("Paiement supprimé");
      return true;
    } catch (err) {
      console.error('Erreur deleteCotisation:', err);
      toast.error("Erreur lors de la suppression");
      return false;
    }
  };

  const addCotisation = async (cotisData, { resetQuota = true } = {}) => {
    try {
      let { data, error } = await supabase
        .from('cotisations')
        .insert([cotisData])
        .select(`
          *,
          athletes(id, nom, prenom, groupe, telephone, date_naissance, token_qr, groupes(nom))
        `);

      // Repli résilient si la migration SQL v10 n'est pas encore déployée
      if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('column'))) {
        const legacyPayload = {
          athlete_id: cotisData.athlete_id,
          montant_paye: cotisData.montant_paye,
          mode_paiement: cotisData.mode_paiement,
          periode_couverte_fin: cotisData.periode_couverte_fin,
          ...(cotisData.date_paiement ? { date_paiement: cotisData.date_paiement } : {}),
        };
        const retry = await supabase
          .from('cotisations')
          .insert([legacyPayload])
          .select(`
            *,
            athletes(id, nom, prenom, groupe, telephone, date_naissance, token_qr, groupes(nom))
          `);
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      // Smart Access : Réactiver la carte d'accès + réinitialiser le quota 0/8 si souhaité
      if (cotisData.athlete_id) {
        try {
          const datePay = cotisData.date_paiement || new Date().toISOString().split('T')[0];
          const nowIso = new Date().toISOString();
          if (resetQuota) {
            await resetPresences(cotisData.athlete_id);
          }
          await supabase
            .from('cartes_acces')
            .update({
              statut: 'ACTIVE',
              date_dernier_paiement: datePay,
              ...(resetQuota ? { quota_reset_at: nowIso } : {}),
            })
            .eq('athlete_id', cotisData.athlete_id);
        } catch (e) {
          console.warn('Carte acces update non-bloquant:', e);
        }
      }

      if (data && data[0]) {
        setCotisations(prev => [data[0], ...prev]);
      } else {
        await fetchCotisations();
      }
      emitAthletesUpdated();
      toast.success(
        resetQuota
          ? "Paiement enregistré · Quota réinitialisé à 0/8 !"
          : "Paiement enregistré"
      );
      return true;
    } catch (err) {
      console.error('Erreur addCotisation:', err);
      toast.error("Erreur lors de l'enregistrement");
      return false;
    }
  };

  return {
    cotisations,
    loading,
    error,
    fetchCotisations,
    deleteCotisation,
    addCotisation
  };
}
