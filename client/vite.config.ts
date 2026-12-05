import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [
      'localhost:5173',
      'robyn-octennially-sustainedly.ngrok-free.dev',
      'whatsappcrm.intency.in',
    ],
  },
  base: '/',
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'vendor';
            }
            if (id.includes('socket.io-client')) {
              return 'socket';
            }
            if (id.includes('lucide-react')) {
              return 'icons';
            }
            if (id.includes('xlsx')) {
              return 'xlsx';
            }
            if (id.includes('@xyflow')) {
              return 'xyflow';
            }
          }
        },
      },
    },
  },
})
