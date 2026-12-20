import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

const cardVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
};

export function Card({ children, className = '', noPadding = false, ...props }) {
  return (
    <motion.div
      className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors ${noPadding ? 'p-0' : 'p-5 sm:p-6'} ${className}`}
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function StatCard({ icon, iconBg, iconColor, label, value, subtitle, glowColor }) {
  return (
    <Card className="flex flex-col gap-3 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-soft transition-all">
      <div className="flex justify-between items-center gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0">
          {label}
        </h3>
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: iconBg,
            color: iconColor,
            boxShadow: glowColor ? `0 0 0 1px ${glowColor}` : 'none',
          }}
        >
          {icon}
        </div>
      </div>
      <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums leading-none">
        {value}
      </div>
      {subtitle && (
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {subtitle}
        </div>
      )}
    </Card>
  );
}

export function Skeleton({ width = '100%', height = '20px', className = '', style = {} }) {
  return (
    <div
      className={`skeleton rounded-xl ${className}`}
      style={{ width, height, ...style }}
    />
  );
}

const BUTTON_VARIANTS = {
  primary: 'bg-primary-600 hover:bg-primary-700 text-white border border-primary-600 shadow-xs hover:shadow-glow-primary',
  secondary: 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xs',
  ghost: 'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent',
  danger: 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 shadow-xs',
  success: 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 shadow-xs',
};

const BUTTON_SIZES = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs',
  md: 'min-h-[40px] px-4 py-2 text-xs sm:text-sm',
  lg: 'min-h-[48px] px-5 py-2.5 text-sm',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}) {
  const variantCls = BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary;
  const sizeCls = BUTTON_SIZES[size] || BUTTON_SIZES.md;
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 ${variantCls} ${sizeCls} ${className}`}
      {...props}
    >
      {children}
    </motion.button>
  );
}

const BADGE_VARIANTS = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/12 dark:text-emerald-300 dark:border-emerald-500/25',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/12 dark:text-emerald-300 dark:border-emerald-500/25',
  SUSPENDUE: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25',
  SUSPENDED: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25',
  DANGER: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25',
  EXPIREE: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/25',
  EXPIRED: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/25',
  WARNING: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/25',
  INACTIVE: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  NEUTRAL: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  INFO: 'bg-primary-50 text-primary-700 border-primary-200/80 dark:bg-primary-500/12 dark:text-primary-300 dark:border-primary-500/25',
};

export function Badge({ children, status = 'default', dot = false, className = '', ...props }) {
  const normalized = String(status).toUpperCase();
  const variantCls = BADGE_VARIANTS[normalized] || BADGE_VARIANTS.ACTIVE;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${variantCls} ${className}`}
      {...props}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
      {children}
    </span>
  );
}

export function PageHeader({ eyebrow, eyebrowIcon: EyebrowIcon, title, subtitle, actions, className = '' }) {
  return (
    <div className={`flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80 ${className}`}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-50 dark:bg-primary-500/10 border border-primary-200/70 dark:border-primary-500/20 text-primary-700 dark:text-primary-300 text-[11px] font-semibold tracking-wide uppercase mb-2.5">
            {EyebrowIcon ? <EyebrowIcon className="w-3.5 h-3.5" /> : <span className="w-1.5 h-1.5 rounded-full bg-primary-600 dark:bg-primary-400" />}
            <span>{eyebrow}</span>
          </div>
        )}
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-0 leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 mb-0 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

export function Field({ label, hint, error, htmlFor, children, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400 m-0">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">{hint}</p>
      ) : null}
    </div>
  );
}

const INPUT_BASE =
  'w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 disabled:opacity-60 disabled:cursor-not-allowed';

export function Input({ className = '', ...props }) {
  return <input className={`${INPUT_BASE} ${className}`} {...props} />;
}

export function Select({ className = '', children, ...props }) {
  return <select className={`${INPUT_BASE} ${className}`} {...props}>{children}</select>;
}

export function Textarea({ className = '', rows = 3, ...props }) {
  return <textarea rows={rows} className={`${INPUT_BASE} min-h-[88px] ${className}`} {...props} />;
}

export function EmptyState({ icon: Icon, title, description, action, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 ${className}`}>
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">{title}</h3>
      {description && (
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mb-0">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Tabs({ items = [], activeId, onChange, className = '' }) {
  return (
    <div className={`inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto scrollbar-none max-w-full ${className}`}>
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer border-0 ${
              active
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'bg-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{item.label}</span>
            {item.count !== undefined && item.count !== null && (
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                active ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300' : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}>
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ isOpen, onClose, title, subtitle, maxWidth = 'max-w-lg', children, footer }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-elevated overflow-hidden`}
          >
            {(title || onClose) && (
              <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0">
                  {title && (
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-0 truncate">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                      {subtitle}
                    </p>
                  )}
                </div>
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fermer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-0 bg-transparent cursor-pointer transition shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            <div className="p-5 overflow-y-auto flex-1">{children}</div>
            {footer && (
              <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
