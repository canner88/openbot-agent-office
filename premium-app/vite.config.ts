import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, host: '127.0.0.1' },
  // Built into the plugin; the plugin server serves it at /premium/ and the user's own converted models at /models/.
  base: '/premium/',
  build: {
    outDir: '../plugin/ui-premium',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('three/examples')) return 'three-examples';
          if (id.includes('/three/') || id.includes('\\three\\')) return 'three-core';
          if (id.includes('@react-three') || id.includes('postprocessing') || id.includes('maath') || id.includes('three-stdlib') || id.includes('camera-controls')) return 'r3f';
          if (id.includes('motion')) return 'motion';
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\') || id.includes('scheduler')) return 'react-vendor';
          if (id.includes('zustand')) return 'state';
        },
      },
    },
  },
});
