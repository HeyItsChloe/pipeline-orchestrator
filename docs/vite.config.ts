import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// HashRouter site (per issue #286 - GitHub Pages project sites have no
// server-side rewrite for deep-linked client-side routes, so routing stays
// hash-based).
//
// Served as a GitHub Pages *project* site at
// https://heyitschloe.github.io/pipeline-orchestrator/ (no custom domain),
// so the production build needs base '/pipeline-orchestrator/' for asset
// URLs to resolve. Dev keeps '/'. Hand-owned override of the generator's '/'
// default; the generator only rewrites src/data/*.generated.* and content.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/pipeline-orchestrator/' : '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
}));
