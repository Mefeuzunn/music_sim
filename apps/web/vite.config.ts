import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-three': ['three'],
          'vendor-mediapipe': ['@mediapipe/tasks-vision'],
          'vendor-audio': ['smplr'],
          'vendor-react': ['react', 'react-dom', 'lucide-react'],
        },
      },
    },
  },
});
