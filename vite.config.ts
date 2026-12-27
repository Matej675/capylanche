import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Relative base: the same build works on GitHub Pages under any subpath.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'index.html'), controller: resolve(import.meta.dirname, 'controller.html') },
    },
  },
  server: { hmr: false, watch: { ignored: ['**/dist/**', '**/.shots/**', '**/tools/**', '**/docs/**'] } },
});
