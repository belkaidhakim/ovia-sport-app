import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../supabaseClient';
import { toast } from 'react-hot-toast';
import { 
  User, 
  Lock, 
  Shield, 
  Key, 
  CheckCircle2, 
  Mail, 
  Calendar, 
  Save, 
  Eye, 
  EyeOff,
  Sparkles,
  MessageCircle,
  QrCode,
  Download
} from 'lucide-react';
import { ROLE_LABELS, CLUB_NAME, DEFAULT_SOCIAL_LINKS } from '../config/constants';
import { fetchClubWhatsAppNumber, saveClubWhatsAppNumber } from '../utils/whatsappHelper';
import { fetchClubSocialLinks, saveClubSocialLinks } from '../utils/socialHelper';
import { exportClubBackupJson } from '../utils/backupHelper';

export default function AdminProfile() {
  const { user, role } = useAuth();
  
  // Password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);

  // Metadata state
  const [fullName, setFullName] = useState(user?.user_metadata?.full_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Paramètres Club : Canal WhatsApp & PIN Borne Scanner
  const canManageClubSettings = role === 'admin' || role === 'secretaire';
  const canManageScannerPin = role === 'admin';
  const [clubWhatsapp, setClubWhatsapp] = useState('');
  const [scannerPin, setScannerPin] = useState('');
  const [clubFacebook, setClubFacebook] = useState(DEFAULT_SOCIAL_LINKS.facebook);
  const [clubInstagram, setClubInstagram] = useState(DEFAULT_SOCIAL_LINKS.instagram);
  const [savingClubSettings, setSavingClubSettings] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const handleExportBackup = async () => {
    setExportingBackup(true);
    const toastId = toast.loading('Préparation de la sauvegarde complète...');
    try {
      const { filename, totalRows, warnings } = await exportClubBackupJson();
      toast.dismiss(toastId);
      if (warnings.length > 0) {
        toast.success(`Sauvegarde exportée (${totalRows} lignes, ${warnings.length} table(s) ignorée(s))`);
      } else {
        toast.success(`Sauvegarde ${filename} exportée (${totalRows} lignes) !`);
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Erreur export sauvegarde : ' + (err?.message || 'inconnue'));
    } finally {
      setExportingBackup(false);
    }
  };

  useEffect(() => {
    if (!canManageClubSettings) return;
    fetchClubWhatsAppNumber().then((num) => setClubWhatsapp(num || '')).catch(() => {});
    fetchClubSocialLinks()
      .then((links) => {
        if (links?.facebook) setClubFacebook(links.facebook);
        if (links?.instagram) setClubInstagram(links.instagram);
      })
      .catch(() => {});
    if (!canManageScannerPin) return;
    supabase
      .from('club_settings')
      .select('value')
      .eq('key', 'scanner_pin')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) setScannerPin(String(data.value).replace(/"/g, '').trim());
      })
      .catch(() => {});
  }, [canManageClubSettings, canManageScannerPin]);

  const handleSaveClubSettings = async (e) => {
    e.preventDefault();
    setSavingClubSettings(true);
    try {
      if (clubWhatsapp.trim()) {
        const savedPhone = await saveClubWhatsAppNumber(clubWhatsapp.trim());
        setClubWhatsapp(savedPhone);
      }
      if (canManageScannerPin && scannerPin.trim()) {
        const cleanPin = scannerPin.trim();
        if (!/^\d{6,10}$/.test(cleanPin)) {
          toast.error('Le code PIN de la borne doit contenir entre 6 et 10 chiffres.');
          setSavingClubSettings(false);
          return;
        }
        const { error: pinErr } = await supabase
          .from('club_settings')
          .upsert({ key: 'scanner_pin', value: cleanPin }, { onConflict: 'key' });
        if (pinErr) throw pinErr;
      }
      const savedSocial = await saveClubSocialLinks({
        facebook: clubFacebook,
        instagram: clubInstagram,
      });
      setClubFacebook(savedSocial.facebook);
      setClubInstagram(savedSocial.instagram);
      toast.success('Paramètres Club, Réseaux & Scanner enregistrés !');
    } catch (err) {
      toast.error(err.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingClubSettings(false);
    }
  };

  const displayRole = ROLE_LABELS[role] || role || 'Administrateur';
  const email = user?.email || 'Non renseigné';
  const createdAt = user?.created_at ? new Date(user.created_at).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }) : 'Récemment';

  const handleUpdatePassword = async (e) => {
    e.preventDefault();

    if (!newPassword || newPassword.length < 8) {
      toast.error('Le mot de passe doit comporter au moins 8 caractères.');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setLoadingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      toast.success('Mot de passe mis à jour avec succès !');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      console.error('Erreur mise à jour mot de passe:', err);
      toast.error(err.message || 'Impossible de mettre à jour le mot de passe.');
    } finally {
      setLoadingPassword(false);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: fullName.trim() }
      });

      if (error) throw error;
      toast.success('Profil mis à jour.');
    } catch (err) {
      console.error('Erreur mise à jour profil:', err);
      toast.error(err.message || 'Erreur lors de la mise à jour.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800/80">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-cyan-600 dark:text-cyan-400 text-xs font-bold uppercase tracking-wider mb-2">
            <Shield className="w-3.5 h-3.5" />
            Espace Sécurité & Profil
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Mon Profil Administrateur
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Gérez vos informations de compte, vos accès et vos identifiants de sécurité.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Colonne gauche : Carte Identité */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/10 rounded-full blur-2xl pointer-events-none" />

            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 p-0.5 shadow-lg shadow-blue-900/20 mb-4">
                <div className="w-full h-full bg-slate-900 rounded-[14px] flex items-center justify-center text-2xl font-black text-cyan-300">
                  {email.slice(0, 2).toUpperCase()}
                </div>
              </div>

              <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate max-w-full">
                {fullName || email.split('@')[0]}
              </h2>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-cyan-400 border border-blue-200 dark:border-blue-800/50 mt-2">
                <Sparkles className="w-3 h-3" />
                {displayRole}
              </span>
            </div>

            <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 space-y-3.5 text-xs">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  Email
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-200 truncate max-w-[160px]">
                  {email}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-slate-400" />
                  Organisation
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-200">
                  {CLUB_NAME}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Membre depuis
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-200">
                  {createdAt}
                </span>
              </div>
            </div>
          </div>

          {/* Statut de sécurité */}
          <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                Session Active Sécurisée
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400/80 mt-0.5 leading-relaxed">
                Votre compte bénéficie d'une authentification chiffrée SSL/TLS et de permissions restreintes conformes aux règles de gestion du club.
              </p>
            </div>
          </div>
        </div>

        {/* Colonne droite : Formulaires Modifier profil & Modifier mot de passe */}
        <div className="lg:col-span-2 space-y-6">
          {/* Informations personnelles */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <User className="w-5 h-5 text-blue-600 dark:text-cyan-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Informations du compte
              </h3>
            </div>

            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Nom d'affichage
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Hakim Belkaid"
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-blue-600 outline-none text-slate-900 dark:text-white transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Adresse email (non modifiable)
                </label>
                <input
                  type="email"
                  value={email}
                  disabled
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-slate-400 cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Pour changer d'adresse de contact principale, contactez l'administrateur système.
                </p>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-900/20 transition cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingProfile ? 'Enregistrement...' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>

          {/* Canal WhatsApp Officiel du Club & Code PIN Borne Scanner */}
          {canManageClubSettings && (
            <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/50 rounded-2xl p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-2">
                <MessageCircle className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Canal WhatsApp Officiel &amp; Borne Scanner
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
                Définissez le numéro WhatsApp sur lequel les parents vous contactent depuis le Portail Adhérent, ainsi que le code PIN de déverrouillage de la borne d&apos;accueil.
              </p>

              <form onSubmit={handleSaveClubSettings} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                      Numéro WhatsApp du Secrétariat
                    </label>
                    <input
                      type="tel"
                      value={clubWhatsapp}
                      onChange={(e) => setClubWhatsapp(e.target.value)}
                      placeholder="Ex: 0770 71 98 68"
                      className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-emerald-500 outline-none text-slate-900 dark:text-white transition"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Format algérien (05/06/07...) converti automatiquement en +213.
                    </p>
                  </div>

                  {canManageScannerPin && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-sky-500" /> Code PIN Borne Scanner
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        value={scannerPin}
                        onChange={(e) => setScannerPin(e.target.value)}
                        placeholder="6 à 10 chiffres (Admin uniquement)"
                        className="w-full px-3.5 py-2 rounded-xl text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-sky-500 outline-none text-slate-900 dark:text-white transition"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Utilisé sur la tablette d&apos;entrée lorsqu&apos;aucun compte staff n&apos;est connecté.
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                      Page Facebook (lien + QR Code)
                    </label>
                    <input
                      type="url"
                      value={clubFacebook}
                      onChange={(e) => setClubFacebook(e.target.value)}
                      placeholder="https://www.facebook.com/..."
                      className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-blue-500 outline-none text-slate-900 dark:text-white transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                      Compte Instagram (lien ou @pseudo + QR Code)
                    </label>
                    <input
                      type="text"
                      value={clubInstagram}
                      onChange={(e) => setClubInstagram(e.target.value)}
                      placeholder="https://www.instagram.com/oviaswim/"
                      className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-pink-500 outline-none text-slate-900 dark:text-white transition"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingClubSettings}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-900/20 transition cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingClubSettings ? 'Enregistrement...' : 'Enregistrer les paramètres du club'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Modification du mot de passe */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Key className="w-5 h-5 text-blue-600 dark:text-cyan-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Sécurité & Mot de passe
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              Choisissez un mot de passe fort contenant au moins 8 caractères pour protéger l'accès à la plateforme sportive.
            </p>

            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Nouveau mot de passe
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={8}
                    className="w-full pl-3.5 pr-10 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-blue-600 outline-none text-slate-900 dark:text-white transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Confirmer le nouveau mot de passe
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={8}
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-blue-600 outline-none text-slate-900 dark:text-white transition"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3 h-3" />
                  Chiffrement automatique Supabase Auth
                </span>
                <button
                  type="submit"
                  disabled={loadingPassword || !newPassword}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {loadingPassword ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                </button>
              </div>
            </form>
          </div>

          {canManageScannerPin && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Download className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Sauvegarde Globale du Club (JSON)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                  Exporte une copie de secours horodatée des athlètes, groupes, cotisations, dépenses, présences, assurances et paramètres (hors PIN &amp; mots de passe).
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exportingBackup}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {exportingBackup ? 'Export...' : 'Télécharger le Backup'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
