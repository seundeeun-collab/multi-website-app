import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({ plugins: [react(), tailwindcss()], build: { rollupOptions: { output: { manualChunks(id) { if (!id.includes('node_modules')) return; if (id.includes('@tonconnect')) return 'ton-connect'; if (id.includes('/@ston-fi/')) return 'stonfi-sdk'; if (id.includes('/@ton/core/') || id.includes('/@ton/crypto/')) return 'ton-core'; if (id.includes('/@ton/ton/')) return 'ton-client'; if (id.includes('/framer-motion/')) return 'motion'; if (id.includes('/react-dom/') || id.includes('/scheduler/') || id.includes('/react/')) return 'react-vendor'; } } } }, server: { port: 3000, strictPort: true, proxy: { '/api': 'http://localhost:3001', '/tonconnect-manifest.json': 'http://localhost:3001', '/health': 'http://localhost:3001' } } });
