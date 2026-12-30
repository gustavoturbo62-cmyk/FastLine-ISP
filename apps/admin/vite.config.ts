import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          maplibre: ['maplibre-gl'],
          lucide: ['lucide-react'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/admin/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
