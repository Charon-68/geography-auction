import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';

const root = import.meta.dirname;

/** Writes sw.js with the list of this build's files, so a browser can keep a whole version of the app. */
function offlineWorker(): Plugin {
  return {
    name: 'offline-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Left out: letters no place name uses, fonts for old browsers, and Firestore, which needs a connection anyway.
      const built = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !/vietnamese|firestore|\.woff$/.test(f));
      const files = ['/', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png', ...built.sort().map((f) => `/${f}`)];
      const template = fs.readFileSync(path.join(root, 'src/sw.js'), 'utf8');
      const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
      const version = crypto.createHash('sha256').update(template + index + files.join()).digest('hex').slice(0, 12);
      const source = template.replace("'__VERSION__'", `'${version}'`).replace("'__FILES__'", JSON.stringify(files));
      this.emitFile({type: 'asset', fileName: 'sw.js', source});
    },
  };
}

export default defineConfig(() => {
  return {
    build: {outDir: 'dist/client', emptyOutDir: true},
    plugins: [
      react(),
      tailwindcss(),
      offlineWorker(),
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': root,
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
