import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5211, strictPort: true },
  preview: { port: 5212, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
    chunkSizeWarningLimit: 800,
  },
});
