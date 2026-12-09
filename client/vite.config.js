import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(clientDir, '..');

export default defineConfig({
  root: repoRoot,
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^react\\/jsx-runtime$/, replacement: path.join(clientDir, 'node_modules/react/jsx-runtime.js') },
      { find: /^react$/, replacement: path.join(clientDir, 'node_modules/react/index.js') },
      { find: /^react-dom\\/client$/, replacement: path.join(clientDir, 'node_modules/react-dom/client.js') },
      { find: /^react-dom$/, replacement: path.join(clientDir, 'node_modules/react-dom/index.js') }
    ]
  },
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
