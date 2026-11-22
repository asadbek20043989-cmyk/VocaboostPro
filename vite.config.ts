import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import fs from 'fs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // Service worker kesh nomiga build vaqtini yozadi: har yangi deployda eski kesh avtomatik almashadi
        name: 'sw-build-id',
        apply: 'build' as const,
        closeBundle() {
          const f = path.join(rootDir, 'dist', 'sw.js');
          try {
            fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/__BUILD_ID__/g, Date.now().toString(36)));
          } catch {
            /* dist/sw.js yo'q bo'lsa — e'tiborsiz */
          }
        },
      },
      {
        // og:image uchun to'liq manzil (Vercel build paytida domen beradi)
        name: 'site-url',
        transformIndexHtml: (html: string) => html.replace(/%SITE_URL%/g, (process.env.SITE_URL || process.env.URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/$/, '')),
      },
    ],
    resolve: {
      alias: {
        '@': rootDir,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
