import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(clientDir, '..');

export default defineConfig({
  root: repoRoot,
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    open: '/client/index.html'
  },
  build: {
    outDir: path.join(clientDir, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.join(clientDir, 'index.html')
    }
  }
});
