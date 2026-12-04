import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// PWA (manifest + service worker + FCM) is added by the pwa/push workstream (DESIGN §8).
export default defineConfig({
  plugins: [react()],
  base: '/',
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
