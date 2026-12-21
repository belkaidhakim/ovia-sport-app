import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Gérer automatiquement les mises à jour de déploiement (anti-boucle hors-ligne)
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    try {
      const last = Number(sessionStorage.getItem('ovia_last_preload_reload') || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem('ovia_last_preload_reload', String(Date.now()));
    } catch {
      return;
    }
    console.warn("Nouvelle version de l'application détectée (vite:preloadError), rechargement automatique...");
    window.location.reload();
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
