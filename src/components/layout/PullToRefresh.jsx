import React, { useState, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { hapticTap } from '../../utils/nativeBridge';

const PULL_THRESHOLD = 72;
const MAX_PULL = 110;

/**
 * Composant natif mobile « Tirer pour actualiser » (Pull-to-Refresh)
 * Actif uniquement sur appareils tactiles (Android / iOS) lorsque la page est tout en haut (scrollY === 0).
 */
export default function PullToRefresh({ onRefresh, children }) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef(null);
  const thresholdReachedRef = useRef(false);

  const handleTouchStart = (e) => {
    if (refreshing) return;
    if (window.scrollY > 2) return;
    if (e.touches && e.touches.length === 1) {
      startYRef.current = e.touches[0].clientY;
      thresholdReachedRef.current = false;
    }
  };

  const handleTouchMove = (e) => {
    if (startYRef.current === null || refreshing) return;
    if (window.scrollY > 2) {
      startYRef.current = null;
      setPullDistance(0);
      return;
    }

    const currentY = e.touches[0].clientY;
    const diff = currentY - startYRef.current;

    if (diff > 10) {
      // Effet élastique naturel type Material 3
      const damped = Math.min(MAX_PULL, Math.round(Math.pow(diff - 10, 0.85)));
      setPullDistance(damped);

      if (damped >= PULL_THRESHOLD && !thresholdReachedRef.current) {
        thresholdReachedRef.current = true;
        hapticTap();
      }
    } else if (diff <= 0) {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = async () => {
    if (startYRef.current === null) return;
    const triggered = pullDistance >= PULL_THRESHOLD && !refreshing;
    startYRef.current = null;

    if (triggered) {
      setRefreshing(true);
      setPullDistance(54);
      try {
        if (typeof onRefresh === 'function') {
          await onRefresh();
        } else {
          window.location.reload();
        }
      } finally {
        setTimeout(() => {
          setRefreshing(false);
          setPullDistance(0);
        }, 450);
      }
    } else {
      setPullDistance(0);
    }
  };

  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative"
    >
      {/* Indicateur Material 3 Pull-to-Refresh */}
      {(pullDistance > 6 || refreshing) && (
        <div
          className="lg:hidden flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: `${pullDistance}px` }}
          aria-live="polite"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg text-xs font-bold text-slate-700 dark:text-sky-300">
            <RefreshCw
              className={`w-4 h-4 text-sky-500 ${refreshing ? 'animate-spin' : ''}`}
              style={!refreshing ? { transform: `rotate(${Math.round(progress * 270)}deg)` } : undefined}
            />
            <span>
              {refreshing
                ? 'Actualisation...'
                : progress >= 1
                  ? 'Relâcher pour actualiser'
                  : 'Tirer pour actualiser'}
            </span>
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
