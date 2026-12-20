import React, { useState } from 'react';
import { supabase } from '../supabaseClient';
import toast from 'react-hot-toast';
import { Mail, Loader, ArrowLeft } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Field, Input, Button } from '../components/ui';

export default function ResetPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleReset = async (e) => {
    e.preventDefault();
    if (!email) {
      toast.error('Veuillez entrer votre adresse email');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/update-password`,
    });

    if (error) {
      toast.error(error.message);
      setLoading(false);
    } else {
      toast.success('Un email de réinitialisation vous a été envoyé');
      navigate('/login');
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
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white no-underline transition mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Retour à la connexion</span>
        </Link>

        <div className="mb-6">
          <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-1">
            Mot de passe oublié
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-0 leading-relaxed">
            Entrez votre email pour recevoir un lien sécurisé de réinitialisation.
          </p>
        </div>

        <form onSubmit={handleReset} className="space-y-5">
          <Field label="Adresse Email" htmlFor="reset-email">
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@oviasport.com"
                className="pl-10"
                disabled={loading}
              />
            </div>
          </Field>

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader className="w-4 h-4 animate-spin" />
                <span>Envoi en cours…</span>
              </>
            ) : (
              'Envoyer le lien'
            )}
          </Button>
        </form>
      </motion.div>
    </div>
  );
}
