import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';
import { Lock, Loader } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Field, Input, Button } from '../components/ui';
import { fetchAndValidateStaffProfile } from '../services/auth.service';
import { ROLES } from '../config/constants';

export default function UpdatePassword() {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    // Check if user is actually in a recovery session
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error('Session de réinitialisation invalide ou expirée.');
        navigate('/login');
      }
    };
    checkSession();
  }, [navigate]);

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!password || password.length < 8) {
      toast.error('Le mot de passe doit contenir au moins 8 caractères');
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.auth.updateUser({
      password: password
    });

    if (error) {
      toast.error(error.message);
      setLoading(false);
    } else {
      toast.success('Mot de passe mis à jour avec succès');
      const userId = data?.user?.id;
      if (userId) {
        const check = await fetchAndValidateStaffProfile(userId);
        if (check.valid && check.role === ROLES.ENTRAINEUR) {
          navigate('/scanner');
          return;
        }
      }
      navigate('/dashboard');
    }
  };

  return (
    <div className="min-h-screen safe-top safe-bottom bg-slate-50 dark:bg-[#090D16] flex items-center justify-center p-4 sm:p-6 transition-colors">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[400px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-soft p-6 sm:p-8"
      >
        <div className="mb-6">
          <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-1">
            Nouveau mot de passe
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-0 leading-relaxed">
            Choisissez un nouveau mot de passe fort pour votre compte Ovia Sport.
          </p>
        </div>

        <form onSubmit={handleUpdate} className="space-y-5">
          <Field label="Nouveau mot de passe" htmlFor="update-password">
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="update-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pl-10"
                disabled={loading}
              />
            </div>
          </Field>

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader className="w-4 h-4 animate-spin" />
                <span>Mise à jour…</span>
              </>
            ) : (
              'Mettre à jour'
            )}
          </Button>
        </form>
      </motion.div>
    </div>
  );
}
