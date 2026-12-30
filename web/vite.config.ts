// The Team page, built from web/ into public/app/. wrangler.toml runs this before a deploy; the Worker serves the page around it
// (src/teams-shell.js), so the two file names are fixed.
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: '../public/app',
    emptyOutDir: true,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: fileURLToPath(new URL('src/main.tsx', import.meta.url)), output: { entryFileNames: 'teams.js', chunkFileNames: 'teams-[name]-[hash].js', assetFileNames: 'teams[extname]' } },
  },
});
