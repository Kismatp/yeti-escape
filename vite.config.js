import { defineConfig } from 'vite';

// base './' lets the build work under any address.
export default defineConfig({
  base: './',
  server: { port: 5179, proxy: { '/api': 'http://127.0.0.1:8788' } }, // the leaderboard: npm run scores
  build: { chunkSizeWarningLimit: 900 },
});
