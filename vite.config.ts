import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// IMPORTANT : "budget-app" doit être le nom exact de ton dépôt GitHub.
const BASE = '/budget-app/'

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt' : la nouvelle version est téléchargée en arrière-plan puis ATTEND
      // que l'utilisateur clique sur « Mettre à jour » (au lieu de s'activer seule).
      registerType: 'prompt',
      // L'enregistrement du Service Worker est fait par <UpdatePrompt /> (src/pwa).
      injectRegister: false,
      workbox: {
        // Fichiers mis en cache pour le hors ligne
        globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
        // Supprime les anciens caches de fichiers après la mise à jour.
        // Ne touche PAS à IndexedDB (tes données financières).
        cleanupOutdatedCaches: true,
        // Pas de skipWaiting / clientsClaim : c'est le bouton qui déclenche l'activation.
      },
      manifest: {
        name: 'Mes finances',
        short_name: 'Finances',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#14211c',
        theme_color: '#14211c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
