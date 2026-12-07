import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build output goes directly into plugin/ui.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../plugin/ui',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/three/examples/') || id.includes('\\three\\examples\\')) return 'three-examples';
          if (id.includes('/three/') || id.includes('\\three\\')) return 'three-core';
          if (id.includes('@react-three') || id.includes('postprocessing')) return 'r3f';
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\') || id.includes('scheduler')) return 'react-vendor';
          if (id.includes('zustand')) return 'state';
        },
      },
    },
  },
  server: { port: 5173, open: true },
});
