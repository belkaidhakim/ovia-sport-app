/**
 * =====================================================
 * OVIA SPORT — Native Android Bridge (Capacitor 9)
 * =====================================================
 * Fournit des retours haptiques (vibrations natives) et le
 * maintien de l'écran allumé (Wake Lock) sur Android/PWA
 * sans jamais planter sur navigateur PC classique.
 */

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export const isNativePlatform = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const isNativeAndroid = () => {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
};

/** Vibration légère (tap bouton / tour chrono) */
export async function hapticTap() {
  try {
    if (isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(15);
    }
  } catch {
    // Ignore sur appareils sans vibreur
  }
}

/** Vibration nette de succès (Accès autorisé, pointage enregistré) */
export async function hapticSuccess() {
  try {
    if (isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([30, 40, 30]);
    }
  } catch {
    // Ignore
  }
}

/** Vibration d'avertissement (Tolérance / Essai) */
export async function hapticWarning() {
  try {
    if (isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Warning });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([50, 60, 50]);
    }
  } catch {
    // Ignore
  }
}

/** Vibration lourde d'alerte (Accès bloqué / Quota 8/8 épuisé) */
export async function hapticError() {
  try {
    if (isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Error });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([120, 70, 120]);
    }
  } catch {
    // Ignore
  }
}

// ─── Screen Wake Lock (Empêche la mise en veille au bord du bassin) ───
let currentWakeLock = null;

export async function acquireWakeLock() {
  try {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      currentWakeLock = await navigator.wakeLock.request('screen');
      return true;
    }
  } catch {
    // Certains environnements refusent le wake lock en arrière-plan
  }
  return false;
}

export async function releaseWakeLock() {
  try {
    if (currentWakeLock) {
      await currentWakeLock.release();
      currentWakeLock = null;
    }
  } catch {
    currentWakeLock = null;
  }
}
