import React, { useState } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';
import { Lock, Mail, Loader, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ROLES } from '../config/constants';
import { fetchAndValidateStaffProfile } from '../services/auth.service';
import { Field, Input, Button } from '../components/ui';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error('Veuillez remplir tous les champs');
      return;
    }

    setLoading(true);
    const cleanEmail = (email || '').trim().toLowerCase();

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        console.error('[Login Error]', error);
        const msg = (error.message || '').toLowerCase();
        if (msg.includes('email not confirmed')) {
          toast.error("Votre adresse email n'a pas encore été confirmée par l'administrateur.", { duration: 7000 });
        } else if (msg.includes('invalid login credentials')) {
          toast.error('Identifiants incorrects. Vérifiez votre email et votre mot de passe.', { duration: 6000 });
        } else {
          toast.error(`Erreur de connexion : ${error.message}`);
        }
        setLoading(false);
        return;
      }

      const { data: { user: loggedUser } } = await supabase.auth.getUser();
      if (!loggedUser) {
        await supabase.auth.signOut().catch(() => {});
        toast.error('Session invalide. Veuillez réessayer.');
        setLoading(false);
        return;
      }

      const check = await fetchAndValidateStaffProfile(loggedUser.id);
      if (!check.valid) {
        await supabase.auth.signOut().catch(() => {});
        toast.error("Accès refusé : compte non autorisé ou désactivé. Contactez l'administrateur.", {
          id: 'auth-blocked-toast',
          duration: 7000,
        });
        setLoading(false);
        return;
      }

      toast.success('Connexion réussie');
      if (check.role === ROLES.ENTRAINEUR) {
        navigate('/scanner');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      console.error('[Login] Unexpected error:', err);
      toast.error('Erreur réseau lors de la connexion.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen safe-top safe-bottom bg-slate-50 dark:bg-[#090D16] flex flex-col items-center justify-center p-4 sm:p-6 transition-colors">
      <div className="w-full max-w-[400px]">
        <div className="mb-5 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white no-underline transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Retour au site</span>
          </Link>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Espace Staff
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-soft p-6 sm:p-8"
        >
          {/* Branding */}
          <div className="flex flex-col items-center text-center mb-7">
            <img
              src="/logo.jpg"
              alt="Logo Ovia Sport"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-xs bg-white mb-4"
            />
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-0.5">
              OVIA <span className="text-primary-600 dark:text-primary-400">SPORT</span>
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-0">
              Connectez-vous à votre espace de gestion
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <Field label="Adresse Email" htmlFor="login-email">
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@oviasport.com"
                  autoComplete="email"
                  className="pl-10"
                  disabled={loading}
                />
              </div>
            </Field>

            <Field label="Mot de passe" htmlFor="login-password">
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="pl-10"
                  disabled={loading}
                />
              </div>
              <div className="flex justify-end pt-1">
                <Link
                  to="/reset-password"
                  className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline no-underline"
                >
                  Mot de passe oublié ?
                </Link>
              </div>
            </Field>

            <Button type="submit" size="lg" className="w-full mt-2" disabled={loading}>
              {loading ? (
                <>
                  <Loader className="w-4 h-4 animate-spin" />
                  <span>Connexion en cours…</span>
                </>
              ) : (
                'Se connecter'
              )}
            </Button>
          </form>

          <div className="mt-6 rounded-xl bg-primary-50/70 dark:bg-primary-500/10 border border-primary-200/60 dark:border-primary-500/20 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
            <span>
              Accès strictement réservé au personnel autorisé. Les comptes staff sont créés uniquement par l&apos;administrateur.
            </span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
