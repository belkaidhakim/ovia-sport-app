import { useState, useCallback, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { STORAGE_KEYS, DEFAULT_COTISATION_MONTANT } from '../config/constants';
import { logFinancialAudit } from '../services/audit.service';
import toast from 'react-hot-toast';

export function useInscriptions() {
  const [inscriptions, setInscriptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isTableMissing, setIsTableMissing] = useState(false);

  const getLocalBackups = () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  };

  const fetchInscriptions = useCallback(async () => {
    try {
      setLoading(true);
      const localItems = getLocalBackups();
      
      let remoteData = null;
      let fetchError = null;

      // 1. Tenter avec la relation groupes
      const resWithGroup = await supabase
        .from('inscriptions')
        .select(`
          *,
          groupes (id, nom)
        `)
        .order('date_demande', { ascending: false });

      if (resWithGroup.error) {
        // Fallback sans jointure si la clé étrangère n'est pas configurée dans Supabase
        const resSimple = await supabase
          .from('inscriptions')
          .select('*')
          .order('date_demande', { ascending: false });
        
        remoteData = resSimple.data;
        fetchError = resSimple.error;
      } else {
        remoteData = resWithGroup.data;
      }

      if (fetchError) {
        if (fetchError.code === '42P01' || fetchError.message?.includes('relation "public.inscriptions" does not exist') || fetchError.message?.includes('not found')) {
          console.warn('Table inscriptions non encore créée dans Supabase.');
          setIsTableMissing(true);
        } else {
          console.warn('Erreur Supabase fetchInscriptions:', fetchError);
        }
        setInscriptions(localItems);
        setError(fetchError.message);
        return;
      }
      
      setIsTableMissing(false);
      // Fusionner les inscriptions Supabase et les inscriptions locales de secours
      const remoteMap = new Set((remoteData || []).map(d => d.numero_dossier));
      const unSyncedLocals = localItems.filter(l => !remoteMap.has(l.numero_dossier));
      setInscriptions([...unSyncedLocals, ...(remoteData || [])]);
      setError(null);
    } catch (err) {
      console.error('Erreur fetchInscriptions:', err);
      setError(err.message);
      setInscriptions(getLocalBackups());
    } finally {
      setLoading(false);
    }
  }, []);

  // Écouter les mises à jour locales et temps réel
  useEffect(() => {
    const handleLocalUpdate = () => {
      fetchInscriptions();
    };

    window.addEventListener('storage', handleLocalUpdate);
    window.addEventListener('scb_inscriptions_updated', handleLocalUpdate);

    // Abonnement temps réel Supabase (debouncé 350ms pour éviter les rafales de requêtes)
    let channel = null;
    let realtimeDebounce = null;
    const debouncedFetch = () => {
      if (realtimeDebounce) clearTimeout(realtimeDebounce);
      realtimeDebounce = setTimeout(() => {
        fetchInscriptions();
      }, 350);
    };
    try {
      channel = supabase
        .channel('realtime:inscriptions')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'inscriptions' }, debouncedFetch)
        .subscribe();
    } catch (e) {
      console.warn('Realtime subscription note:', e);
    }

    return () => {
      if (realtimeDebounce) clearTimeout(realtimeDebounce);
      window.removeEventListener('storage', handleLocalUpdate);
      window.removeEventListener('scb_inscriptions_updated', handleLocalUpdate);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [fetchInscriptions]);

  // Compteur de demandes en attente
  const pendingCount = inscriptions.filter(i => i.statut === 'EN_ATTENTE').length;

  // Insertion sécurisée d'un athlète avec repli si certaines colonnes n'existent pas dans Supabase
  const insertAthleteSafely = async (payload) => {
    let toInsert = { ...payload };
    let { data, error } = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();

    if (error && (error.message?.includes('column') || error.message?.includes('schema cache') || error.code === '42703')) {
      console.warn('Colonnes étendues non trouvées dans athletes, repli sur le schéma standard:', error.message);
      delete toInsert.nom_parent;
      delete toInsert.contact_urgence;
      delete toInsert.observations_medicales;
      delete toInsert.groupe_id;
      delete toInsert.certificat_medical;
      delete toInsert.autorisation_parentale;
      delete toInsert.extrait_naissance;
      if (error.message?.includes('lieu_naissance')) {
        delete toInsert.lieu_naissance;
      }

      let retry = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();
      if (retry.error && retry.error.message?.includes('column')) {
        delete toInsert.groupe;
        if (retry.error.message?.includes('lieu_naissance')) {
          delete toInsert.lieu_naissance;
        }
        retry = await supabase.from('athletes').insert([toInsert]).select().maybeSingle();
      }
      return retry;
    }

    return { data, error };
  };

  // Valider une inscription et créer l'athlète correspondant
  const validerInscription = async (inscription, paymentOptions = null) => {
    const toastId = toast.loading("Validation et intégration de l'athlète...");
    try {
      // 1. Générer token QR unique (CSPRNG)
      const token_qr = `OVS-${(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

      // 2. Préparer le payload athlète
      const athletePayload = {
        nom: (inscription.nom || '').trim().toUpperCase(),
        prenom: (inscription.prenom || '').trim(),
        date_naissance: inscription.date_naissance || null,
        lieu_naissance: inscription.lieu_naissance || null,
        sexe: inscription.sexe || null,
        telephone: inscription.telephone || null,
        nom_parent: inscription.nom_parent || null,
        contact_urgence: inscription.contact_urgence || inscription.telephone_parent || inscription.telephone || null,
        observations_medicales: inscription.observations_medicales || null,
        groupe_id: inscription.groupe_id || null,
        groupe: inscription.groupes?.nom || inscription.groupe_nom || null,
        certificat_medical_valide: false,
        photo: inscription.photo || null,
        certificat_medical: inscription.certificat_medical || null,
        autorisation_parentale: inscription.autorisation_parentale || null,
        extrait_naissance: inscription.extrait_naissance || null,
        token_qr: token_qr,
        est_actif: true
      };

      // Insertion résiliente
      const { data: newAthlete, error: athleteError } = await insertAthleteSafely(athletePayload);

      if (athleteError) throw athleteError;

      const createdAthlete = newAthlete || { ...athletePayload, id: `ath-${Date.now()}` };

      // 3. Si paiement enregistré lors de la validation
      if (paymentOptions && paymentOptions.isPaid) {
        try {
          const endDate = paymentOptions.periodeFin || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
          const amountPaid = Number(paymentOptions.montant) || DEFAULT_COTISATION_MONTANT;
          const paymentMode = paymentOptions.modePaiement || 'Espèces';
          const nowIso = new Date().toISOString();
          if (createdAthlete.id && !createdAthlete.id.toString().startsWith('ath-')) {
            await supabase.from('cotisations').insert([{
              athlete_id: createdAthlete.id,
              montant_paye: amountPaid,
              mode_paiement: paymentMode,
              periode_couverte_fin: endDate
            }]);

            await supabase.from('cartes_acces').upsert([{
              athlete_id: createdAthlete.id,
              statut: 'ACTIVE',
              date_dernier_paiement: nowIso,
              quota_reset_at: nowIso
            }], { onConflict: 'athlete_id' });

            await logFinancialAudit({
              action: 'CREATE_COTISATION',
              entityId: createdAthlete.id,
              entityLabel: `${athletePayload.nom} ${athletePayload.prenom}`,
              amount: amountPaid,
              paymentMode,
              details: {
                source: 'VALIDATION_INSCRIPTION',
                inscription_id: inscription.id,
                periode_couverte_fin: endDate
              }
            });
          }
        } catch (payErr) {
          console.warn('Erreur enregistrement paiement automatique:', payErr);
        }
      }

      // 4. Mettre à jour le statut dans inscriptions
      try {
        const { error: updateError } = await supabase
          .from('inscriptions')
          .update({
            statut: 'VALIDE',
            date_traitement: new Date().toISOString()
          })
          .eq('id', inscription.id);

        if (updateError) console.warn('Warning mise à jour statut inscription:', updateError);
      } catch (e) {
        console.warn('Supabase update warning:', e);
      }

      // Mettre à jour le stockage local si présent
      try {
        const stored = localStorage.getItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP);
        if (stored) {
          const list = JSON.parse(stored).map(item => 
            item.id === inscription.id || item.numero_dossier === inscription.numero_dossier 
              ? { ...item, statut: 'VALIDE', date_traitement: new Date().toISOString() } 
              : item
          );
          localStorage.setItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP, JSON.stringify(list));
        }
      } catch (e) {
        console.warn('Local update error:', e);
      }

      // 5. Mettre à jour l'état local
      setInscriptions(prev => prev.map(item => 
        item.id === inscription.id 
          ? { ...item, statut: 'VALIDE', date_traitement: new Date().toISOString() } 
          : item
      ));

      toast.dismiss(toastId);
      toast.success(`Inscription validée ! ${athletePayload.nom} ${athletePayload.prenom} a été ajouté aux athlètes.`);
      return { ...createdAthlete, cotisations: paymentOptions?.isPaid ? [{ periode_couverte_fin: paymentOptions.periodeFin }] : [] };
    } catch (err) {
      toast.dismiss(toastId);
      console.error('Erreur validation inscription:', err);
      toast.error('Erreur lors de la validation : ' + (err.message || 'Erreur inconnue'));
      return null;
    }
  };

  // Validation en masse
  const validerMultipleInscriptions = async (inscriptionsList) => {
    if (!inscriptionsList || inscriptionsList.length === 0) return 0;
    const toastId = toast.loading(`Validation de ${inscriptionsList.length} dossier(s) en cours...`);
    let validatedCount = 0;

    for (const item of inscriptionsList) {
      try {
        const token_qr = `OVS-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const athletePayload = {
          nom: (item.nom || '').trim().toUpperCase(),
          prenom: (item.prenom || '').trim(),
          date_naissance: item.date_naissance || null,
          lieu_naissance: item.lieu_naissance ? item.lieu_naissance.trim() : null,
          sexe: item.sexe || null,
          telephone: item.telephone || null,
          nom_parent: item.nom_parent || null,
          contact_urgence: item.contact_urgence || item.telephone_parent || item.telephone || null,
          observations_medicales: item.observations_medicales || null,
          groupe_id: item.groupe_id || null,
          groupe: item.groupes?.nom || item.groupe_nom || null,
          certificat_medical_valide: false,
          photo: item.photo || null,
          certificat_medical: item.certificat_medical || null,
          autorisation_parentale: item.autorisation_parentale || null,
          extrait_naissance: item.extrait_naissance || null,
          token_qr: token_qr,
          est_actif: true
        };

        const { error: insErr } = await insertAthleteSafely(athletePayload);
        if (!insErr) {
          try {
            await supabase.from('inscriptions').update({ statut: 'VALIDE', date_traitement: new Date().toISOString() }).eq('id', item.id);
          } catch {
            // ignore
          }
          validatedCount++;
        }
      } catch (err) {
        console.warn('Erreur validation item en lot:', err);
      }
    }

    fetchInscriptions();
    toast.dismiss(toastId);
    toast.success(`${validatedCount} dossier(s) validé(s) et intégrés avec succès !`);
    return validatedCount;
  };

  // Rejeter une inscription avec motif
  const rejeterInscription = async (inscriptionId, motifRejet) => {
    const toastId = toast.loading('Enregistrement du rejet...');
    try {
      const { error } = await supabase
        .from('inscriptions')
        .update({
          statut: 'REJETE',
          motif_rejet: motifRejet || 'Dossier non conforme',
          date_traitement: new Date().toISOString()
        })
        .eq('id', inscriptionId);

      if (error) throw error;

      setInscriptions(prev => prev.map(item => 
        item.id === inscriptionId 
          ? { ...item, statut: 'REJETE', motif_rejet: motifRejet, date_traitement: new Date().toISOString() } 
          : item
      ));

      toast.dismiss(toastId);
      toast.success('Demande d\'inscription rejetée.');
      return true;
    } catch (err) {
      toast.dismiss(toastId);
      console.error('Erreur rejet inscription:', err);
      toast.error('Erreur lors du rejet : ' + err.message);
      return false;
    }
  };

  // Supprimer une inscription (avec nettoyage Supabase et local)
  const deleteInscription = async (inscriptionId) => {
    try {
      if (!inscriptionId.toString().startsWith('local-')) {
        const { error } = await supabase
          .from('inscriptions')
          .delete()
          .eq('id', inscriptionId);
        if (error) console.warn('Supabase delete warning:', error);
      }

      // Supprimer du stockage local si présent
      try {
        const stored = localStorage.getItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP);
        if (stored) {
          const list = JSON.parse(stored).filter(item => item.id !== inscriptionId);
          localStorage.setItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP, JSON.stringify(list));
        }
      } catch (e) {
        console.warn('Local delete error:', e);
      }

      setInscriptions(prev => prev.filter(item => item.id !== inscriptionId));
      toast.success('Dossier d\'inscription supprimé.');
      return true;
    } catch (err) {
      console.error('Erreur suppression:', err);
      toast.error('Erreur lors de la suppression');
      return false;
    }
  };

  // Supprimer plusieurs inscriptions en lot
  const deleteMultipleInscriptions = async (inscriptionIds) => {
    if (!inscriptionIds || inscriptionIds.length === 0) return false;
    const toastId = toast.loading(`Suppression de ${inscriptionIds.length} dossier(s)...`);
    try {
      const remoteIds = inscriptionIds.filter(id => !id.toString().startsWith('local-'));
      if (remoteIds.length > 0) {
        const { error } = await supabase
          .from('inscriptions')
          .delete()
          .in('id', remoteIds);
        if (error) console.warn('Supabase bulk delete warning:', error);
      }

      try {
        const stored = localStorage.getItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP);
        if (stored) {
          const list = JSON.parse(stored).filter(item => !inscriptionIds.includes(item.id));
          localStorage.setItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP, JSON.stringify(list));
        }
      } catch (e) {
        console.warn('Local bulk delete error:', e);
      }

      setInscriptions(prev => prev.filter(item => !inscriptionIds.includes(item.id)));
      toast.dismiss(toastId);
      toast.success(`${inscriptionIds.length} dossier(s) supprimé(s) avec succès.`);
      return true;
    } catch (err) {
      toast.dismiss(toastId);
      console.error('Erreur bulk delete:', err);
      toast.error('Erreur lors de la suppression groupée');
      return false;
    }
  };

  // Ajouter une nouvelle demande d'inscription manuellement (par un administrateur)
  const ajouterInscription = async (payload) => {
    const toastId = toast.loading("Enregistrement de la demande d'inscription...");
    try {
      const numDossier = payload.numero_dossier || `OVS-${Date.now().toString().slice(-6)}`;
      const cleanPhone = (payload.telephone || '').replace(/\s+/g, '');
      const parentPhone = (payload.telephone_parent || cleanPhone).replace(/\s+/g, '');

      const basePayload = {
        numero_dossier: numDossier,
        nom: (payload.nom || '').trim().toUpperCase(),
        prenom: (payload.prenom || '').trim(),
        date_naissance: payload.date_naissance || null,
        lieu_naissance: payload.lieu_naissance || null,
        photo: payload.photo || null,
        certificat_medical: payload.certificat_medical || null,
        extrait_naissance: payload.extrait_naissance || null,
        autorisation_parentale: payload.autorisation_parentale || null,
        sexe: payload.sexe || 'Homme',
        telephone: cleanPhone,
        telephone_parent: parentPhone,
        observations_medicales: payload.observations_medicales || (payload.nom_parent ? `Tuteur légal: ${payload.nom_parent}` : null),
        groupe_nom: payload.groupe_nom || payload.categorie || null,
        groupe_id: payload.groupe_id || null,
        statut: 'EN_ATTENTE',
        date_demande: new Date().toISOString(),
        reglement_accepte: true,
        consentement_loi_18_07: true
      };

      let extendedPayload = {
        ...basePayload,
        nom_parent: payload.nom_parent || null,
        categorie: payload.categorie || payload.groupe_nom || null,
        contact_urgence: payload.contact_urgence || null,
        nom_contact_urgence: payload.nom_contact_urgence || null
      };

      let { data, error } = await supabase.from('inscriptions').insert([extendedPayload]).select().maybeSingle();

      if (error && (error.code === 'PGRST204' || error.message?.includes('column') || error.message?.includes('schema cache'))) {
        console.warn('Repli schéma standard Supabase pour ajout:', error.message);
        const retry = await supabase.from('inscriptions').insert([basePayload]).select().maybeSingle();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        console.warn("Avis insertion Supabase, stockage local de secours:", error);
        // Sauvegarde locale de secours
        const stored = localStorage.getItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP);
        const list = stored ? JSON.parse(stored) : [];
        const localItem = { ...basePayload, id: `local-${Date.now()}` };
        list.unshift(localItem);
        localStorage.setItem(STORAGE_KEYS.INSCRIPTIONS_BACKUP, JSON.stringify(list));
        data = localItem;
      }

      await fetchInscriptions();
      toast.dismiss(toastId);
      toast.success(`Dossier ${numDossier} ajouté avec succès !`);
      return { success: true, data };
    } catch (err) {
      toast.dismiss(toastId);
      console.error('Erreur ajouterInscription:', err);
      toast.error("Erreur lors de l'ajout : " + err.message);
      return { success: false, error: err };
    }
  };

  return {
    inscriptions,
    loading,
    error,
    pendingCount,
    isTableMissing,
    fetchInscriptions,
    ajouterInscription,
    validerInscription,
    validerMultipleInscriptions,
    rejeterInscription,
    deleteInscription,
    deleteMultipleInscriptions
  };
}
