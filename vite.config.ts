import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Colours from src/ui/theme.css: the app bar uses --c-surface, so the status bar and splash match it.
// index.html switches theme-color to the dark surface in dark mode.
const THEME = '#f8f9fc';
const BACKGROUND = '#f8f9fc';

export default defineConfig({
  plugins: [
    react(),
    // Installable app + offline + push (DESIGN §8). Custom service worker: src/pwa/sw.ts.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      // Registration happens in src/pwa/register.ts; UpdateToast asks before activating a new version.
      injectRegister: false,
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'favicon-48.png', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Camperwijzer',
        short_name: 'Camperwijzer',
        description: 'Checklists, handleidingen en landenregels voor onze camper',
        lang: 'nl',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: THEME,
        background_color: BACKGROUND,
        categories: ['travel'],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/pwa-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      injectManifest: {
        // App shell + all content (the JSON content is bundled into the JS).
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        globIgnores: ['404.html'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false, type: 'module' },
    }),
  ],
  base: '/',
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
