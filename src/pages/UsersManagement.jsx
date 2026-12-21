import React, { useState, useEffect } from 'react';
import { supabase, createNonPersistingClient } from '../supabaseClient';
import { Card, Badge, Skeleton, Button, PageHeader, Modal, Field, Input, Select, EmptyState } from '../components/ui';
import { Shield, ShieldAlert, User, UserPlus, Search, Filter, Loader, AlertTriangle, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

export default function UsersManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  
  // Modal Création Membre
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('entraineur');
  const [createLoading, setCreateLoading] = useState(false);

  // Modal Confirmation de Rôle (Sécurité tactile)
  const [confirmModal, setConfirmModal] = useState({ open: false, user: null, targetRole: '' });
  const [updateLoading, setUpdateLoading] = useState(false);

  const { user: currentUser } = useAuth();

  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) throw error;
      setUsers(data || []);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast.error('Erreur lors du chargement des utilisateurs');
    } finally {
      setLoading(false);
    }
  }

  // Ouvre la modale de confirmation au lieu d'appliquer immédiatement
  const requestRoleChange = (targetUser, targetRole) => {
    if (targetUser.id === currentUser?.id && targetRole !== 'admin') {
      toast.error("Vous ne pouvez pas retirer vos propres droits d'administrateur !");
      return;
    }
    if (targetUser.role === targetRole) return;

    setConfirmModal({
      open: true,
      user: targetUser,
      targetRole
    });
  };

  // Confirmation effective du changement de rôle
  const confirmRoleChange = async () => {
    if (!confirmModal.user || !confirmModal.targetRole) return;

    const { user: targetUser, targetRole } = confirmModal;

    try {
      setUpdateLoading(true);
      const { error } = await supabase
        .from('profiles')
        .update({ role: targetRole })
        .eq('id', targetUser.id);

      if (error) throw error;
      
      toast.success(`Rôle de ${targetUser.email} mis à jour : ${targetRole.toUpperCase()}`);
      setUsers(users.map(u => u.id === targetUser.id ? { ...u, role: targetRole } : u));
      setConfirmModal({ open: false, user: null, targetRole: '' });
    } catch (error) {
      console.error('Error updating role:', error);
      toast.error('Erreur lors de la mise à jour du rôle');
    } finally {
      setUpdateLoading(false);
    }
  };

  // Activation / Suspension du compte avec fallback résilient
  const toggleUserAccountStatus = async (targetUser) => {
    if (targetUser.id === currentUser?.id) {
      toast.error("Vous ne pouvez pas désactiver votre propre compte !");
      return;
    }

    const currentlyActive = targetUser.is_active !== false && targetUser.role !== 'inactif' && targetUser.statut !== 'SUSPENDUE';
    const nextActive = !currentlyActive;

    try {
      // 1. Tenter la mise à jour de 'is_active'
      let { error } = await supabase
        .from('profiles')
        .update({ is_active: nextActive })
        .eq('id', targetUser.id);

      // 2. Si la colonne is_active n'existe pas encore dans Supabase, tenter statut ou role
      if (error) {
        console.warn("Mise à jour is_active échouée, tentative fallback sur statut/role:", error.message);
        
        const resStatut = await supabase
          .from('profiles')
          .update({ statut: nextActive ? 'ACTIVE' : 'SUSPENDUE' })
          .eq('id', targetUser.id);

        if (resStatut.error) {
          const resRole = await supabase
            .from('profiles')
            .update({ role: nextActive ? (targetUser.previous_role || 'entraineur') : 'inactif' })
            .eq('id', targetUser.id);

          if (resRole.error) {
            throw error; // throw original error
          }
        }
      }

      toast.success(nextActive ? `Compte de ${targetUser.email} activé` : `Compte de ${targetUser.email} suspendu`);
      setUsers(users.map(u => u.id === targetUser.id ? { 
        ...u, 
        is_active: nextActive, 
        statut: nextActive ? 'ACTIVE' : 'SUSPENDUE',
        role: nextActive ? (u.role === 'inactif' ? 'entraineur' : u.role) : u.role
      } : u));
    } catch (err) {
      console.error('Error toggling user status:', err);
      toast.error("Erreur statut: " + (err.message || "Erreur Supabase"));
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    const cleanEmail = (newEmail || '').trim().toLowerCase();
    
    if (!cleanEmail || !newPassword) {
      toast.error("Veuillez remplir l'email et le mot de passe.");
      return;
    }

    if (newPassword.length < 8) {
      toast.error("Le mot de passe doit comporter au moins 8 caractères.");
      return;
    }

    try {
      setCreateLoading(true);
      // Utiliser un client sans persistance pour ne pas écraser la session de l'administrateur
      const tempClient = createNonPersistingClient();
      const { data: authData, error: authError } = await tempClient.auth.signUp({
        email: cleanEmail,
        password: newPassword,
      });

      if (authError) throw authError;

      // Supabase renvoie un tableau identities vide si le compte existe déjà
      if (authData?.user?.identities && authData.user.identities.length === 0) {
        toast.error("Un compte existe déjà avec cette adresse email.");
        setCreateLoading(false);
        return;
      }

      if (authData?.user) {
        const { error: profileError } = await supabase
          .from('profiles')
          .upsert({
            id: authData.user.id,
            email: cleanEmail,
            role: newRole,
            is_active: true,
            statut: 'ACTIVE'
          });

        if (profileError) {
          console.error("Mise à jour du profil:", profileError);
          toast.error(`Compte auth créé, mais échec d'enregistrement du profil : ${profileError.message}`);
          setCreateLoading(false);
          return;
        }
      }

      const isConfirmed = authData?.user?.email_confirmed_at || authData?.user?.confirmed_at || authData?.session;
      if (!isConfirmed) {
        toast.success(`Le compte ${cleanEmail} a été créé !`, { duration: 5000 });
        toast(
          () => (
            <div style={{ fontSize: '0.85rem', lineHeight: '1.4' }}>
              💡 <b>Important :</b> Si la confirmation email est activée sur Supabase, validez le compte dans <b>Supabase &gt; Authentication &gt; Users &gt; Confirm email</b> pour que l'entraîneur puisse se connecter immédiatement.
            </div>
          ),
          { duration: 10000, icon: '⚠️' }
        );
      } else {
        toast.success(`Le membre ${cleanEmail} a été ajouté avec succès !`);
      }

      setIsModalOpen(false);
      setNewEmail('');
      setNewPassword('');
      setNewRole('entraineur');
      fetchUsers();
    } catch (err) {
      toast.error(err.message || "Erreur lors de la création du membre.");
    } finally {
      setCreateLoading(false);
    }
  };

  // Utilisateurs filtrés
  const filteredUsers = users.filter(u => {
    const matchesSearch = (u.email || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const totalAdmins = users.filter(u => u.role === 'admin').length;
  const totalCoaches = users.filter(u => u.role === 'entraineur' || u.role === 'secretaire').length;
  const totalActiveAccounts = users.filter(u => u.is_active !== false && u.role !== 'inactif' && u.statut !== 'SUSPENDUE').length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        eyebrow="Administration & Contrôle d'Accès"
        eyebrowIcon={Shield}
        title="Gestion de l'Équipe & Rôles"
        subtitle="Supervisez les habilitations, la sécurité des sessions et les comptes du staff administratif et sportif."
        actions={
          <Button variant="primary" onClick={() => setIsModalOpen(true)}>
            <UserPlus size={18} /> Ajouter un membre
          </Button>
        }
      />

      {/* Cartes KPI d'Équipe */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-primary-50 dark:bg-primary-500/12 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{users.length}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Comptes Staff</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{totalAdmins}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Administrateurs</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-aqua-50 dark:bg-aqua-500/12 text-aqua-600 dark:text-aqua-400 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{totalCoaches}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Coachs & Secrétariat</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight tabular-nums">{totalActiveAccounts}</div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Accès actifs</div>
          </div>
        </div>
      </div>

      <Card>
        {/* Barre de Recherche et Filtres */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-5 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="relative flex-1 max-w-sm">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <Input
              type="text"
              placeholder="Rechercher par email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter size={16} className="text-slate-400 shrink-0" />
            <Select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-auto min-w-[200px]"
            >
              <option value="all">Tous les rôles ({users.length})</option>
              <option value="admin">Administrateurs ({users.filter(u => u.role === 'admin').length})</option>
              <option value="secretaire">Secrétaires ({users.filter(u => u.role === 'secretaire').length})</option>
              <option value="entraineur">Entraîneurs ({users.filter(u => u.role === 'entraineur').length})</option>
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton height="56px" />
            <Skeleton height="56px" />
            <Skeleton height="56px" />
          </div>
        ) : filteredUsers.length === 0 ? (
          <EmptyState
            icon={User}
            title="Aucun membre trouvé"
            description="Ajustez votre recherche ou ajoutez un nouveau membre à l'équipe."
            action={
              <Button variant="primary" size="sm" onClick={() => setIsModalOpen(true)}>
                <UserPlus size={15} /> Ajouter un membre
              </Button>
            }
          />
        ) : (
        <>
          {/* Version Desktop (Tableau) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4">Utilisateur (Email)</th>
                  <th className="py-3 px-4">Statut du Compte</th>
                  <th className="py-3 px-4">Rôle Actuel</th>
                  <th className="py-3 pl-4 text-right">Actions (Rôle)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredUsers.map(u => {
                  const isActive = u.is_active !== false && u.role !== 'inactif' && u.statut !== 'SUSPENDUE';
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <User size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                              <span className="truncate">{u.email}</span>
                              {isSelf && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-500/25">
                                  Vous
                                </span>
                              )}
                            </div>
                            {u.created_at && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Inscrit le {new Date(u.created_at).toLocaleDateString('fr-FR')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Statut de compte visuel */}
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => toggleUserAccountStatus(u)}
                          disabled={isSelf}
                          className={`bg-transparent border-0 p-0 ${isSelf ? 'cursor-default' : 'cursor-pointer hover:opacity-80 transition'}`}
                          title={isActive ? 'Cliquer pour suspendre' : 'Cliquer pour activer'}
                        >
                          <Badge status={isActive ? 'ACTIVE' : 'SUSPENDUE'} dot>
                            {isActive ? 'Compte Actif' : 'Compte Suspendu'}
                          </Badge>
                        </button>
                      </td>

                      {/* Rôle */}
                      <td className="py-3.5 px-4">
                        <Badge status={u.role === 'admin' ? 'INFO' : (u.role === 'secretaire' ? 'WARNING' : 'NEUTRAL')}>
                          {u.role === 'admin' && <Shield size={11} />}
                          {u.role ? u.role.toUpperCase() : 'MEMBRE'}
                        </Badge>
                      </td>

                      {/* Action rôle */}
                      <td className="py-3.5 pl-4 text-right">
                        <Select
                          className="w-auto min-w-[230px] ml-auto min-h-[38px] text-xs"
                          value={u.role || 'entraineur'}
                          onChange={(e) => requestRoleChange(u, e.target.value)}
                          disabled={isSelf}
                        >
                          <option value="admin">Administrateur (Tout accès)</option>
                          <option value="secretaire">Secrétaire (Athlètes & Finances)</option>
                          <option value="entraineur">Entraîneur (Scanner uniquement)</option>
                        </Select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Version Mobile (Cartes Tactiles) */}
          <div className="md:hidden space-y-3">
            {filteredUsers.map(u => {
              const isActive = u.is_active !== false && u.role !== 'inactif' && u.statut !== 'SUSPENDUE';
              const isSelf = u.id === currentUser?.id;
              return (
                <div
                  key={u.id}
                  className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <User size={16} />
                      </div>
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">{u.email}</span>
                    </div>
                    {isSelf && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300 shrink-0">
                        Vous
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleUserAccountStatus(u)}
                      disabled={isSelf}
                      className={`bg-transparent border-0 p-0 ${isSelf ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <Badge status={isActive ? 'ACTIVE' : 'SUSPENDUE'} dot>
                        {isActive ? 'Actif' : 'Suspendu'}
                      </Badge>
                    </button>

                    <Badge status={u.role === 'admin' ? 'INFO' : (u.role === 'secretaire' ? 'WARNING' : 'NEUTRAL')}>
                      {u.role === 'admin' && <Shield size={11} />}
                      {u.role ? u.role.toUpperCase() : 'MEMBRE'}
                    </Badge>
                  </div>

                  <Select
                    className="w-full min-h-[44px] text-xs font-medium"
                    value={u.role || 'entraineur'}
                    onChange={(e) => requestRoleChange(u, e.target.value)}
                    disabled={isSelf}
                  >
                    <option value="admin">Administrateur (Tout accès)</option>
                    <option value="secretaire">Secrétaire (Athlètes & Finances)</option>
                    <option value="entraineur">Entraîneur (Scanner uniquement)</option>
                  </Select>
                </div>
              );
            })}
          </div>
        </>
        )}
      </Card>

      {/* MODAL CONFIRMATION DE ROLES (Anti-erreur tactile) */}
      <Modal
        isOpen={confirmModal.open}
        onClose={() => setConfirmModal({ open: false, user: null, targetRole: '' })}
        title="Confirmer le changement de rôle"
        subtitle="Prévention des modifications accidentelles"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmModal({ open: false, user: null, targetRole: '' })}
              disabled={updateLoading}
            >
              Annuler
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={confirmRoleChange}
              disabled={updateLoading}
            >
              {updateLoading ? <Loader className="animate-spin" size={16} /> : <Shield size={16} />}
              Confirmer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-sm space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Utilisateur</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">{confirmModal.user?.email}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Rôle actuel</span>
              <span className="uppercase font-bold text-slate-700 dark:text-slate-200">{confirmModal.user?.role}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Nouveau rôle</span>
              <span className="uppercase font-bold text-primary-600 dark:text-primary-400">{confirmModal.targetRole}</span>
            </div>
          </div>

          {confirmModal.user?.role === 'admin' && confirmModal.targetRole !== 'admin' && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <span>
                <strong>Avertissement de sécurité :</strong> Vous êtes sur le point de <strong>retirer les privilèges d'Administrateur</strong> à cet utilisateur. Il n'aura plus accès à la gestion des membres ni à la suppression de données.
              </span>
            </div>
          )}
        </div>
      </Modal>

      {/* MODAL AJOUT D'UN MEMBRE */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Ajouter un membre à l'équipe"
        subtitle="Créez le compte d'accès pour un entraîneur, secrétaire ou administrateur."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <Field label="Adresse Email *" htmlFor="new-staff-email">
            <Input
              id="new-staff-email"
              type="email"
              required
              placeholder="exemple@oviasport.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              disabled={createLoading}
            />
          </Field>

          <Field label="Mot de passe initial *" htmlFor="new-staff-password" hint="Minimum 8 caractères">
            <Input
              id="new-staff-password"
              type="password"
              required
              minLength={8}
              placeholder="Au moins 8 caractères"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={createLoading}
            />
          </Field>

          <Field label="Rôle attribué *" htmlFor="new-staff-role">
            <Select
              id="new-staff-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              disabled={createLoading}
            >
              <option value="entraineur">Entraîneur (Accès Scanner uniquement)</option>
              <option value="secretaire">Secrétaire (Gestion Athlètes & Finances)</option>
              <option value="admin">Administrateur (Tout accès)</option>
            </Select>
          </Field>

          <div className="p-3.5 rounded-xl bg-primary-50/70 dark:bg-primary-500/10 border border-primary-200/70 dark:border-primary-500/20 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <strong>Important :</strong> Si l'entraîneur reçoit <em>« Identifiants incorrects »</em>, validez son compte via <strong>Confirm email</strong> dans Supabase (Authentication &gt; Users).
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)} disabled={createLoading}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={createLoading}>
              {createLoading ? <Loader className="animate-spin" size={16} /> : <UserPlus size={16} />}
              Créer le membre
            </Button>
          </div>
        </form>
      </Modal>

      <Card className="bg-primary-50/40 dark:bg-primary-500/5 border-primary-200/70 dark:border-primary-500/20">
        <div className="flex gap-3.5 items-start">
          <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
            <ShieldAlert size={20} />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-0">
              Rappel sur les permissions par rôle
            </h3>
            <ul className="m-0 pl-4 text-xs sm:text-sm text-slate-600 dark:text-slate-400 space-y-1">
              <li><strong className="text-slate-800 dark:text-slate-200">Administrateur :</strong> Accès total au système, y compris la gestion des utilisateurs et la suppression des athlètes.</li>
              <li><strong className="text-slate-800 dark:text-slate-200">Secrétaire :</strong> Gestion des athlètes et paiements. Pas d'accès à cette page de gestion d'équipe.</li>
              <li><strong className="text-slate-800 dark:text-slate-200">Entraîneur :</strong> Accès au Scanner QR uniquement pour vérifier les présences. Aucune visibilité financière.</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
}
