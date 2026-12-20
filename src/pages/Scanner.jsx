import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Scanner as QRScanner } from '@yudiel/react-qr-scanner';
import { supabase } from '../supabaseClient';
import { 
  CheckCircle2, XCircle, Users, Wifi, WifiOff, Volume2, VolumeX, 
  RefreshCw, Sparkles, AlertTriangle, Maximize, Minimize,
  ShieldCheck, ShieldAlert, ArrowLeft, Lock
} from 'lucide-react';
import BadgeGenerator from '../components/BadgeGenerator';
import { soundController } from '../utils/audioFeedback';
import { calculateInsuranceStatus } from '../utils/insuranceHelpers';
import { safeJsonParse } from '../utils/csvHelper';
import { evaluateAthleteAccess } from '../utils/athleteHelpers';
import { invalidateAthletesCache } from '../hooks/useAthletes';
import { invalidateDashboardCache } from '../services/dashboard.service';
import { DEFAULT_SESSION_QUOTA } from '../config/constants';
import { useAuth } from '../contexts/AuthContext';
import { hapticSuccess, hapticWarning, hapticError, hapticTap, acquireWakeLock, releaseWakeLock } from '../utils/nativeBridge';
import toast from 'react-hot-toast';

const OFFLINE_QUEUE_KEY = 'scb_offline_presences_queue';
const ATHLETES_CACHE_KEY = 'scb_cached_athletes_v1';
const SCANNER_PIN_SESSION_KEY = 'ovia_scanner_kiosk_pin';

export default function Scanner() {
  const { user, role } = useAuth();
  const isStaffLoggedIn = Boolean(user && role);

  const [kioskPin, setKioskPin] = useState(() => {
    try {
      return sessionStorage.getItem(SCANNER_PIN_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const isScannerAuthorized = isStaffLoggedIn || Boolean(kioskPin);

  const handleUnlockKiosk = async (e) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) return;
    setVerifyingPin(true);
    try {
      let valid = false;
      try {
        const { data, error } = await supabase.rpc('rpc_verify_scanner_pin', { p_pin: cleaned });
        if (!error && typeof data === 'boolean') {
          valid = data;
        } else {
          toast.error('Impossible de vérifier le code PIN (connexion requise).');
        }
      } catch {
        toast.error('Impossible de vérifier le code PIN (serveur injoignable).');
      }

      if (valid) {
        hapticSuccess();
        setKioskPin(cleaned);
        try { sessionStorage.setItem(SCANNER_PIN_SESSION_KEY, cleaned); } catch {}
        toast.success('Borne Scanner déverrouillée ✓');
      } else {
        hapticError();
        toast.error('Code PIN borne incorrect');
        setPinInput('');
      }
    } finally {
      setVerifyingPin(false);
    }
  };
  const [scanResult, setScanResult] = useState(null);
  const [athleteData, setAthleteData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [entryCount, setEntryCount] = useState(0);
  const [scanMode, setScanMode] = useState('pointage'); // 'pointage' ou 'verification'
  const [isKioskMode, setIsKioskMode] = useState(false);

  // État de connexion & file hors-ligne
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  
  // Préférences sonores et auto-reset
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoResetSeconds] = useState(4); // 0 = désactivé

  // Sauvegarder la file d'attente hors-ligne
  const saveOfflineQueue = (newQueue) => {
    setOfflineQueue(newQueue);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(newQueue));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }
  };

  // Mettre en cache les athlètes pour la validation hors-ligne
  const updateAthletesCache = useCallback(async () => {
    if (!navigator.onLine || !isScannerAuthorized) return;
    try {
      let res = await supabase
        .from('athletes')
        .select(`
          id, nom, prenom, photo, token_qr, est_actif, groupe,
          certificat_medical_valide,
          cartes_acces (statut, date_dernier_paiement, quota_reset_at),
          cotisations (periode_couverte_fin),
          presences (id, date_scan)
        `)
        .eq('est_actif', true);

      if (res.error && (res.error.code === '42703' || res.error.message?.includes('quota_reset_at'))) {
        res = await supabase
          .from('athletes')
          .select(`
            id, nom, prenom, photo, token_qr, est_actif, groupe,
            certificat_medical_valide,
            cartes_acces (statut, date_dernier_paiement),
            cotisations (periode_couverte_fin),
            presences (id, date_scan)
          `)
          .eq('est_actif', true);
      }

      if (!res.error && res.data) {
        localStorage.setItem(ATHLETES_CACHE_KEY, JSON.stringify(res.data));
      }

      // Synchronise également les assurances pour ne pas afficher faussement "Non couverte" sur le téléphone borne
      const { data: assData, error: assErr } = await supabase
        .from('assurances')
        .select('*')
        .order('date_fin', { ascending: false });
      if (!assErr && Array.isArray(assData)) {
        localStorage.setItem('ovia_assurances_data', JSON.stringify(assData));
      }
    } catch (e) {
      console.warn('Cache update failed:', e);
    }
  }, [isScannerAuthorized]);

  // Synchronisation des pointages hors-ligne vers Supabase
  const syncOfflinePresences = useCallback(async () => {
    const queue = safeJsonParse(localStorage.getItem(OFFLINE_QUEUE_KEY), []);
    if (!Array.isArray(queue) || queue.length === 0 || !navigator.onLine) return;

    const toastId = toast.loading(`Synchronisation de ${queue.length} pointage(s) hors-ligne...`);
    let successCount = 0;
    const remainingQueue = [];

    for (const item of queue) {
      try {
        const { error } = await supabase
          .from('presences')
          .insert([{ athlete_id: item.athlete_id, date_scan: item.date }]);

        if (!error || error.code === '23505') {
          successCount++;
        } else {
          remainingQueue.push(item);
        }
      } catch {
        remainingQueue.push(item);
      }
    }

    saveOfflineQueue(remainingQueue);
    if (successCount > 0) {
      invalidateAthletesCache();
      invalidateDashboardCache();
      toast.success(`${successCount} pointage(s) synchronisé(s) avec succès !`, { id: toastId });
    } else {
      toast.dismiss(toastId);
    }
  }, []);

  // Écoute des événements réseau
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success('Connexion rétablie !');
      syncOfflinePresences();
      updateAthletesCache();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast('Mode Hors-Ligne activé. Les scans seront enregistrés localement.', {
        icon: '📶',
        duration: 4000
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Maintien l'écran Android allumé pendant le pointage au bord du bassin
    acquireWakeLock();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') acquireWakeLock();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    updateAthletesCache();
    syncOfflinePresences();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseWakeLock();
    };
  }, [syncOfflinePresences, updateAthletesCache]);

  // Bascule Mode Kiosque (Plein Écran)
  const toggleKioskMode = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsKioskMode(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsKioskMode(false);
    }
  };

  // Détection du Scan QR
  const handleScan = async (detectedCodes) => {
    if (loading || scanResult || !detectedCodes || detectedCodes.length === 0) return;
    
    const decodedText = detectedCodes[0].rawValue;
    setScanResult(decodedText);
    setLoading(true);
    
    try {
      let athlete = null;

      // 1. Recherche en ligne si connecté (RPC sécurisée prioritaire + fallback)
      if (navigator.onLine) {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('rpc_scanner_lookup_token', {
            p_token_qr: decodedText,
            p_pin: kioskPin || null,
          });
          if (!rpcErr && rpcData) {
            athlete = rpcData;
          }
        } catch {
          // Fallback ci-dessous si RPC v3 non encore déployée
        }

        if (!athlete) {
          try {
            let res = await supabase
              .from('athletes')
              .select(`
                id, nom, prenom, photo, token_qr, est_actif, groupe,
                date_naissance, certificat_medical_valide,
                cartes_acces (statut, date_dernier_paiement, quota_reset_at),
                cotisations (periode_couverte_fin),
                groupes (nom),
                presences (id, date_scan)
              `)
              .eq('token_qr', decodedText)
              .eq('est_actif', true)
              .single();

            if (res.error && (res.error.code === '42703' || res.error.message?.includes('quota_reset_at'))) {
              res = await supabase
                .from('athletes')
                .select(`
                  id, nom, prenom, photo, token_qr, est_actif, groupe,
                  date_naissance, certificat_medical_valide,
                  cartes_acces (statut, date_dernier_paiement),
                  cotisations (periode_couverte_fin),
                  groupes (nom),
                  presences (id, date_scan)
                `)
                .eq('token_qr', decodedText)
                .eq('est_actif', true)
                .single();
            }

            if (!res.error && res.data) {
              athlete = res.data;
            }
          } catch (netErr) {
            console.warn('Network query failed, falling back to cache:', netErr);
          }
        }
      }

      // 2. Fallback cache local si hors-ligne ou erreur réseau
      if (!athlete) {
        try {
          const cached = JSON.parse(localStorage.getItem(ATHLETES_CACHE_KEY) || '[]');
          athlete = cached.find(a => a.token_qr === decodedText) || null;
        } catch (cacheErr) {
          console.warn('Cache lookup failed:', cacheErr);
        }
      }
        
      if (!athlete) {
        if (soundEnabled) soundController.playError();
        hapticError();
        setAthleteData({ error: 'Membre introuvable ou QR code invalide.' });
      } else {
        const evalResult = evaluateAthleteAccess(athlete);
        const presencesCount = evalResult.presencesCount;
        const maxSessions = evalResult.maxSessions || DEFAULT_SESSION_QUOTA || 8;
        const remainingSessions = evalResult.remainingSessions;
        const accessState = evalResult.scannerState; // 'AUTORISE' | 'TOLERANCE' | 'BLOQUE' | 'QUOTA_EXCEDE'
        const blockReason = evalResult.blockReason;
        let alreadyScanned = false;
        let presenceRecorded = false;

        // Mise à jour automatique de la carte en SUSPENDUE uniquement en mode pointage réel quand quota 8/8 atteint
        if (accessState === 'QUOTA_EXCEDE' && scanMode === 'pointage' && navigator.onLine) {
          try {
            const { error: cardErr } = await supabase
              .from('cartes_acces')
              .update({ statut: 'SUSPENDUE' })
              .eq('athlete_id', athlete.id);
            if (cardErr) {
              console.warn('[Scanner] Suspension carte quota échouée:', cardErr.message);
            }
          } catch (cardEx) {
            console.warn('[Scanner] Exception suspension carte:', cardEx);
          }
        }

        // ENREGISTREMENT DE LA PRÉSENCE SI AUTORISÉ OU TOLÉRÉ (en mode pointage)
        if (accessState === 'AUTORISE' || accessState === 'TOLERANCE') {
          if (scanMode === 'pointage') {
            const scanIso = new Date().toISOString();
            if (navigator.onLine) {
              const { error: insertError } = await supabase
                .from('presences')
                .insert([{ athlete_id: athlete.id, date_scan: scanIso }]);

              if (insertError) {
                if (insertError.code === '23505') {
                  alreadyScanned = true;
                } else {
                  toast.error("Erreur d'enregistrement: " + insertError.message);
                }
              } else {
                presenceRecorded = true;
                setEntryCount(prev => prev + 1);
              }
            } else {
              const newQueueItem = {
                athlete_id: athlete.id,
                nom: athlete.nom,
                prenom: athlete.prenom,
                date: scanIso
              };
              const updatedQueue = [...offlineQueue, newQueueItem];
              saveOfflineQueue(updatedQueue);
              presenceRecorded = true;
              setEntryCount(prev => prev + 1);
            }

            // Met à jour le cache local & invalide le cache Admin/Dashboard immédiatement
            if (presenceRecorded) {
              invalidateAthletesCache();
              invalidateDashboardCache();
              try {
                const cached = JSON.parse(localStorage.getItem(ATHLETES_CACHE_KEY) || '[]');
                const updatedCache = cached.map((item) =>
                  item.id === athlete.id
                    ? {
                        ...item,
                        presences: [...(item.presences || []), { id: `local-${Date.now()}`, date_scan: scanIso }],
                      }
                    : item
                );
                localStorage.setItem(ATHLETES_CACHE_KEY, JSON.stringify(updatedCache));
              } catch {
                // ignore cache sync error
              }
            }
          }

          // SIGNAL SONORE & VIBRATION HAPTIQUE ADAPTÉS
          if (alreadyScanned) {
            if (soundEnabled) soundController.playWarning();
            hapticWarning();
          } else if (accessState === 'TOLERANCE') {
            if (soundEnabled) soundController.playWarning();
            hapticWarning();
          } else {
            if (soundEnabled) soundController.playSuccess();
            hapticSuccess();
          }
        } else if (accessState === 'QUOTA_EXCEDE') {
          if (soundEnabled) soundController.playQuotaExceeded();
          hapticError();
        } else {
          if (soundEnabled) soundController.playError();
          hapticError();
        }

        const storedAssurances = safeJsonParse(localStorage.getItem('ovia_assurances_data'), []);
        const matchingAssurances = (Array.isArray(storedAssurances) ? storedAssurances : [])
          .filter(a => String(a.athlete_id) === String(athlete.id))
          .sort((a, b) => new Date(b.date_fin || 0) - new Date(a.date_fin || 0));
        const athleteAssurance = matchingAssurances[0] || null;
        const insuranceStatus = calculateInsuranceStatus(athleteAssurance);

        const nextConsumed = presenceRecorded ? presencesCount + 1 : presencesCount;
        const nextRemaining = presenceRecorded ? Math.max(0, remainingSessions - 1) : remainingSessions;

        setAthleteData({
          ...athlete,
          alreadyScanned,
          presenceRecorded,
          accessState,
          blockReason,
          presencesCount: nextConsumed,
          remainingSessions: nextRemaining,
          maxSessions,
          athleteAssurance,
          insuranceStatus
        });
      }
    } catch {
      if (soundEnabled) soundController.playError();
      hapticError();
      setAthleteData({ error: 'Erreur lors de la vérification du badge.' });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = useCallback(() => {
    setScanResult(null);
    setAthleteData(null);
  }, []);

  // Auto-reset après N secondes
  useEffect(() => {
    if (athleteData && autoResetSeconds > 0) {
      const timer = setTimeout(() => {
        handleReset();
      }, autoResetSeconds * 1000);
      return () => clearTimeout(timer);
    }
  }, [athleteData, autoResetSeconds, handleReset]);

  // RENDU DU RETOUR VISUEL PLEIN ÉCRAN (SMART ACCESS 3 ÉTATS - PHASE 2)
  const getStatusDisplay = () => {
    if (!athleteData) return null;
    
    // CAS 1 : ERREUR SCAN
    if (athleteData.error) {
      return (
        <div className="fixed inset-0 z-[100] overflow-y-auto px-4 py-6 text-white backdrop-blur-md flex flex-col items-center" style={{ backgroundColor: 'rgba(220, 38, 38, 0.97)' }}>
          <div className="my-auto w-full max-w-md flex flex-col items-center text-center">
            <XCircle size={72} className="mb-3 text-white" />
            <h2 className="font-black tracking-wide mb-2" style={{ fontSize: 'clamp(1.65rem, 6.5vw, 2.5rem)' }}>
              ACCÈS REFUSÉ
            </h2>
            <p className="text-base sm:text-xl opacity-95 mb-6">
              {athleteData.error}
            </p>
            <button
              className="btn w-full sm:w-auto"
              style={{ backgroundColor: 'white', color: '#dc2626', fontWeight: 800, padding: '0.9rem 2rem', fontSize: '1rem', borderRadius: '12px' }}
              onClick={handleReset}
            >
              Scanner un autre badge
            </button>
          </div>
        </div>
      );
    }

    const { accessState, blockReason, presencesCount, remainingSessions, alreadyScanned } = athleteData;

    // CAS 2 : 🔴 QUOTA ÉPUISÉ (8/8 SÉANCES TERMINÉES)
    if (accessState === 'QUOTA_EXCEDE') {
      return (
        <div className="fixed inset-0 z-[100] overflow-y-auto px-3.5 sm:px-6 py-5 text-white backdrop-blur-md flex flex-col items-center" style={{ backgroundColor: 'rgba(225, 29, 72, 0.97)' }}>
          <div className="my-auto w-full max-w-lg flex flex-col items-center text-center">
            <AlertTriangle size={64} className="mb-2 text-white animate-bounce" />
            <h2 className="font-black tracking-wide mb-2" style={{ fontSize: 'clamp(1.5rem, 6vw, 2.3rem)' }}>
              FORFAIT 8/8 ÉPUISÉ
            </h2>

            <div className="px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold mb-3.5 text-rose-100" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
              ⚠️ 8 séances sur 8 effectuées — Renouvellement requis
            </div>

            <div className="w-full max-w-[460px] my-1.5">
              <BadgeGenerator athlete={athleteData} showEndDate={true} />
            </div>

            <p className="max-w-md text-xs sm:text-sm mt-3 opacity-95">
              Le quota mensuel de ce membre est atteint. Merci de régulariser la nouvelle cotisation au secrétariat.
            </p>

            <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 justify-center w-full mt-4">
              <button
                className="btn w-full sm:w-auto"
                style={{ backgroundColor: 'white', color: '#e11d48', fontWeight: 800, padding: '0.85rem 1.75rem', fontSize: '0.95rem', borderRadius: '12px' }}
                onClick={handleReset}
              >
                Scanner Suivant ({autoResetSeconds > 0 ? `${autoResetSeconds}s` : 'Manuel'})
              </button>
              <button
                className="btn w-full sm:w-auto"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.2)', color: 'white', border: '1px solid rgba(255,255,255,0.4)', fontWeight: 800, padding: '0.85rem 1.4rem', fontSize: '0.92rem', borderRadius: '12px' }}
                onClick={async () => {
                  try {
                    toast.loading("Validation d'accès exceptionnelle...", { id: 'renew-scan' });
                    await supabase.from('cartes_acces').update({ statut: 'ACTIVE' }).eq('athlete_id', athleteData.id);
                    await supabase.from('presences').insert([{ athlete_id: athleteData.id }]);
                    invalidateAthletesCache();
                    invalidateDashboardCache();
                    if (soundEnabled) soundController.playSuccess();
                    toast.success("Séance exceptionnelle accordée !", { id: 'renew-scan' });
                    handleReset();
                  } catch (e) {
                    toast.error("Erreur: " + e.message, { id: 'renew-scan' });
                  }
                }}
              >
                ⚡ Accorder 1 séance exceptionnelle
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CAS 3 : 🟢 ACCÈS AUTORISÉ (COTISATION OK + SÉANCES RESTANTES)
    if (accessState === 'AUTORISE') {
      return (
        <div className="fixed inset-0 z-[100] overflow-y-auto px-3.5 sm:px-6 py-5 text-white backdrop-blur-md flex flex-col items-center" style={{ backgroundColor: 'rgba(16, 185, 129, 0.97)' }}>
          <div className="my-auto w-full max-w-lg flex flex-col items-center text-center">
            <CheckCircle2 size={64} className="mb-1.5 text-white" />
            <h2 className="font-black tracking-wide mb-2" style={{ fontSize: 'clamp(1.55rem, 6vw, 2.35rem)' }}>
              ACCÈS AUTORISÉ
            </h2>

            {alreadyScanned ? (
              <div className="px-4 py-1 rounded-full text-xs sm:text-sm font-extrabold mb-2 text-white" style={{ backgroundColor: 'rgba(245, 158, 11, 0.95)' }}>
                ⚠️ DÉJÀ POINTÉ AUJOURD&apos;HUI ({presencesCount}/{athleteData.maxSessions || 8})
              </div>
            ) : (
              <div className="px-4 py-1 rounded-full text-xs sm:text-sm font-extrabold mb-2 text-white" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
                🏊 Séances restantes : {remainingSessions}/{athleteData.maxSessions || 8}
              </div>
            )}

            {!isOnline && (
              <div className="px-3.5 py-1 rounded-full text-xs font-bold mb-2 text-white" style={{ backgroundColor: 'rgba(59, 130, 246, 0.9)' }}>
                📶 Enregistré hors-ligne (en attente de sync)
              </div>
            )}

            {/* Badge Statut Assurance */}
            {athleteData.insuranceStatus && (
              <div
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold mb-3 text-white"
                style={{
                  backgroundColor: athleteData.insuranceStatus.isCovered ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.35)',
                  border: `1px solid ${athleteData.insuranceStatus.isCovered ? 'rgba(16, 185, 129, 0.5)' : 'rgba(239, 68, 68, 0.6)'}`,
                }}
              >
                {athleteData.insuranceStatus.isCovered ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                <span>
                  {athleteData.insuranceStatus.isCovered
                    ? `Assurance : ${athleteData.athleteAssurance?.compagnie?.split('(')[0].trim() || 'À jour'} (${athleteData.insuranceStatus.daysLeft}j)`
                    : '⚠️ Assurance : Non couverte / Expirée'}
                </span>
              </div>
            )}

            <div className="w-full max-w-[460px] my-1.5">
              <BadgeGenerator athlete={athleteData} showEndDate={true} />
            </div>

            <button
              className="btn w-full sm:w-auto mt-4"
              style={{ backgroundColor: 'white', color: '#10b981', fontWeight: 800, padding: '0.85rem 2.25rem', fontSize: '1rem', borderRadius: '12px' }}
              onClick={handleReset}
            >
              Scanner Suivant ({autoResetSeconds > 0 ? `${autoResetSeconds}s` : 'Manuel'})
            </button>
          </div>
        </div>
      );
    }

    // CAS 4 : 🟠 TOLÉRANCE / ESSAI (COTISATION EN ATTENTE MAIS <= 2 SÉANCES)
    if (accessState === 'TOLERANCE') {
      return (
        <div className="fixed inset-0 z-[100] overflow-y-auto px-3.5 sm:px-6 py-5 text-white backdrop-blur-md flex flex-col items-center" style={{ backgroundColor: 'rgba(217, 119, 6, 0.97)' }}>
          <div className="my-auto w-full max-w-lg flex flex-col items-center text-center">
            <AlertTriangle size={64} className="mb-1.5 text-white" />
            <h2 className="font-black tracking-wide mb-2" style={{ fontSize: 'clamp(1.45rem, 5.8vw, 2.2rem)' }}>
              ACCÈS TOLÉRÉ (ESSAI)
            </h2>

            <div className="px-4 py-1 rounded-full text-xs sm:text-sm font-extrabold mb-2 text-white" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
              {alreadyScanned
                ? `⚠️ Déjà pointé (${presencesCount}/2 essais utilisés)`
                : `🟠 Séance d'essai ${Math.min(2, presencesCount)}/2 • Cotisation en attente`}
            </div>

            {/* Badge Statut Assurance */}
            {athleteData.insuranceStatus && (
              <div
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold mb-3 text-white"
                style={{
                  backgroundColor: athleteData.insuranceStatus.isCovered ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.35)',
                  border: `1px solid ${athleteData.insuranceStatus.isCovered ? 'rgba(16, 185, 129, 0.5)' : 'rgba(239, 68, 68, 0.6)'}`,
                }}
              >
                {athleteData.insuranceStatus.isCovered ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                <span>
                  {athleteData.insuranceStatus.isCovered
                    ? `Assurance : ${athleteData.athleteAssurance?.compagnie?.split('(')[0].trim() || 'À jour'} (${athleteData.insuranceStatus.daysLeft}j)`
                    : '⚠️ Assurance : Non couverte / Expirée'}
                </span>
              </div>
            )}

            <div className="w-full max-w-[460px] my-1.5">
              <BadgeGenerator athlete={athleteData} showEndDate={true} />
            </div>

            <div className="px-4 py-2.5 rounded-xl text-center max-w-md mt-3" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
              <p className="m-0 text-xs sm:text-sm font-bold text-amber-100">
                Rappel : Merci d'inviter l'adhérent à régulariser sa situation à l'accueil avant la 3ème séance.
              </p>
            </div>

            <button
              className="btn w-full sm:w-auto mt-4"
              style={{ backgroundColor: 'white', color: '#d97706', fontWeight: 800, padding: '0.85rem 2.25rem', fontSize: '1rem', borderRadius: '12px' }}
              onClick={handleReset}
            >
              Scanner Suivant ({autoResetSeconds > 0 ? `${autoResetSeconds}s` : 'Manuel'})
            </button>
          </div>
        </div>
      );
    }

    // CAS 5 : 🔴 ACCÈS BLOQUÉ (SUSPENDU, IMPAYÉ DÉPASSÉ OU SANS CERTIFICAT)
    return (
      <div className="fixed inset-0 z-[100] overflow-y-auto px-3.5 sm:px-6 py-5 text-white backdrop-blur-md flex flex-col items-center" style={{ backgroundColor: 'rgba(220, 38, 38, 0.97)' }}>
        <div className="my-auto w-full max-w-lg flex flex-col items-center text-center">
          <XCircle size={64} className="mb-1.5 text-white" />
          <h2 className="font-black tracking-wide mb-2" style={{ fontSize: 'clamp(1.55rem, 6vw, 2.35rem)' }}>
            ACCÈS BLOQUÉ
          </h2>

          <div className="px-4 py-2.5 rounded-xl text-center w-full max-w-md mb-3 border border-white/20" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <p className="m-0 text-xs sm:text-base font-extrabold text-red-200">
              MOTIF : {blockReason.toUpperCase()}
            </p>
          </div>

          <div className="w-full max-w-[460px] my-1.5">
            <BadgeGenerator athlete={athleteData} showEndDate={true} />
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 justify-center w-full mt-4">
            <button
              className="btn w-full sm:w-auto"
              style={{ backgroundColor: 'white', color: '#dc2626', fontWeight: 800, padding: '0.85rem 1.75rem', fontSize: '0.95rem', borderRadius: '12px' }}
              onClick={handleReset}
            >
              Scanner Suivant
            </button>
            <button
              className="btn w-full sm:w-auto"
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.2)', color: 'white', border: '1px solid rgba(255,255,255,0.4)', fontWeight: 800, padding: '0.85rem 1.4rem', fontSize: '0.92rem', borderRadius: '12px' }}
              onClick={async () => {
                try {
                  toast.loading("Déblocage d'accès en cours...", { id: 'unblock-scan' });
                  await supabase.from('cartes_acces').update({ statut: 'ACTIVE' }).eq('athlete_id', athleteData.id);
                  await supabase.from('presences').insert([{ athlete_id: athleteData.id }]);
                  invalidateAthletesCache();
                  invalidateDashboardCache();
                  if (soundEnabled) soundController.playSuccess();
                  toast.success("Passage exceptionnel accordé !", { id: 'unblock-scan' });
                  handleReset();
                } catch (e) {
                  toast.error("Erreur déblocage: " + e.message, { id: 'unblock-scan' });
                }
              }}
            >
              ⚡ Forcer le passage exceptionnel
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (!isScannerAuthorized) {
    return (
      <div
        className="safe-top safe-bottom min-h-screen flex items-center justify-center p-4"
        style={{ background: 'radial-gradient(ellipse 80% 50% at 50% 0%, #0c2340 0%, #090d16 70%)', color: 'white', fontFamily: 'Outfit, sans-serif' }}
      >
        <div className="w-full max-w-sm rounded-3xl p-6 border border-white/15 bg-slate-900/90 backdrop-blur-xl shadow-2xl text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center">
            <Lock size={26} />
          </div>
          <h1 className="text-xl font-black text-white m-0 mb-1">Borne Scanner Sécurisée</h1>
          <p className="text-xs text-slate-400 mb-5">
            Connectez-vous avec votre compte staff ou saisissez le code PIN de la borne d&apos;accueil.
          </p>
          <form onSubmit={handleUnlockKiosk} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Code PIN de la borne"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-center text-lg font-mono tracking-[0.35em] text-white outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={verifyingPin || !pinInput.trim()}
              onClick={() => hapticTap()}
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-extrabold text-sm cursor-pointer transition"
            >
              {verifyingPin ? 'Vérification...' : 'Déverrouiller le Scanner'}
            </button>
          </form>
          <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-xs">
            <Link to="/" className="text-slate-400 hover:text-white no-underline font-semibold">
              ← Accueil
            </Link>
            <Link to="/login" className="text-sky-400 hover:text-sky-300 no-underline font-bold">
              Connexion Staff →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="safe-bottom" style={{ minHeight: '100vh', backgroundColor: '#090d16', display: 'flex', flexDirection: 'column', color: 'white', fontFamily: 'Outfit, sans-serif' }}>
      
      {/* HEADER DU SCANNER AVEC STATUT RÉSEAU & COMMANDES */}
      <div className="safe-top" style={{ backgroundColor: '#0f172a', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <div style={{ padding: '0.85rem 1.25rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link
            to="/athletes"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.85rem',
              borderRadius: '10px',
              backgroundColor: 'rgba(255,255,255,0.08)',
              color: '#f8fafc',
              fontSize: '0.8rem',
              fontWeight: 800,
              textDecoration: 'none',
              border: '1px solid rgba(255,255,255,0.15)',
              transition: 'background 0.2s'
            }}
          >
            <ArrowLeft size={15} />
            <span>Menu Athlètes</span>
          </Link>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              Scanner de Contrôle Bassin
            </h1>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
              Pointage instantané & Smart Access Bassin
            </p>
          </div>
        </div>
        
        {/* BARRE D'OUTILS ET BADGES */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          {/* Badge Réseau / Mode Hors-Ligne */}
          <div 
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px', 
              padding: '0.35rem 0.75rem', 
              borderRadius: '9999px', 
              fontSize: '0.75rem', 
              fontWeight: 700,
              backgroundColor: isOnline ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              color: isOnline ? '#10b981' : '#ef4444',
              border: `1px solid ${isOnline ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
            }}
          >
            {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{isOnline ? 'En ligne' : 'Hors-Ligne'}</span>
          </div>

          {/* Pointages hors-ligne en attente */}
          {offlineQueue.length > 0 && (
            <button
              onClick={syncOfflinePresences}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 700,
                backgroundColor: 'rgba(59, 130, 246, 0.2)',
                color: '#60a5fa',
                border: '1px solid rgba(59, 130, 246, 0.4)',
                cursor: 'pointer'
              }}
              title="Cliquer pour forcer la synchronisation"
            >
              <RefreshCw size={13} />
              <span>{offlineQueue.length} en attente</span>
            </button>
          )}

          {/* Mode Toggle (Pointage / Vérification) */}
          <button
            onClick={() => setScanMode(prev => prev === 'pointage' ? 'verification' : 'pointage')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.35rem 0.85rem',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 800,
              backgroundColor: scanMode === 'pointage' ? 'rgba(139, 92, 246, 0.2)' : 'rgba(100, 116, 139, 0.2)',
              color: scanMode === 'pointage' ? '#a78bfa' : '#94a3b8',
              border: `1px solid ${scanMode === 'pointage' ? 'rgba(139, 92, 246, 0.4)' : 'rgba(100, 116, 139, 0.4)'}`,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
            title="Changer le mode de scan"
          >
            <Sparkles size={14} />
            <span>Mode {scanMode === 'pointage' ? 'Pointage' : 'Vérification'}</span>
          </button>

          {/* Bouton Mode Kiosque Plein Écran */}
          <button
            onClick={toggleKioskMode}
            style={{
              padding: '0.45rem',
              borderRadius: '8px',
              backgroundColor: isKioskMode ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255,255,255,0.08)',
              color: isKioskMode ? '#818cf8' : '#94a3b8',
              border: '1px solid rgba(255,255,255,0.1)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center'
            }}
            title={isKioskMode ? 'Quitter le mode Kiosque' : 'Activer le mode Kiosque (Tablette / Réception)'}
          >
            {isKioskMode ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>

          {/* Bouton Son On/Off */}
          <button
            onClick={() => setSoundEnabled(prev => !prev)}
            style={{
              padding: '0.45rem',
              borderRadius: '8px',
              backgroundColor: soundEnabled ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.08)',
              color: soundEnabled ? '#10b981' : '#94a3b8',
              border: '1px solid rgba(255,255,255,0.1)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center'
            }}
            title={soundEnabled ? 'Désactiver le son' : 'Activer le son'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          {/* Compteur d'entrées aujourd'hui */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: 'rgba(99, 102, 241, 0.18)', padding: '0.35rem 0.85rem', borderRadius: '9999px', color: '#818cf8', border: '1px solid rgba(99, 102, 241, 0.35)' }}>
            <Users size={16} />
            <span style={{ fontSize: '0.95rem', fontWeight: 800 }}>{entryCount} scan(s)</span>
          </div>
        </div>
        </div>
      </div>
      
      {/* ZONE DE SCANNER */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '1.5rem', maxWidth: '520px', margin: '0 auto', width: '100%' }}>
        {!scanResult && (
          <div style={{ width: '100%', borderRadius: '18px', overflow: 'hidden', border: '2px solid rgba(99, 102, 241, 0.4)', boxShadow: '0 20px 40px rgba(0,0,0,0.6)', backgroundColor: '#000' }}>
            <QRScanner onScan={handleScan} />
          </div>
        )}
        <p style={{ marginTop: '1.25rem', fontSize: '0.85rem', color: '#94a3b8', textAlign: 'center' }}>
          💡 Présentez le badge QR devant la caméra. La vérification Smart Access et les alertes de quota sont automatiques.
        </p>
      </div>
      
      {getStatusDisplay()}
    </div>
  );
}
