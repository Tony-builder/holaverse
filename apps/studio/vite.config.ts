import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Dùng chung dữ liệu bản đồ của thế giới (worlds/hoalac/…, layers/landmarks.json).
  publicDir: '../world/public',
  build: {
    target: 'es2022',
    assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? true : undefined),
    chunkSizeWarningLimit: 900,
  },
  server: { host: true, port: 5174, fs: { allow: ['..'] } },
});
