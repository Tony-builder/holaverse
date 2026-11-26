import { defineConfig } from 'vite';

export default defineConfig({
  // Đường dẫn tương đối để bản build chạy được ở mọi nơi (artifact, GitHub Pages, máy local).
  base: './',
  build: {
    target: 'es2022',
    // Nhúng phông chữ vào CSS để chạy được cả nơi chặn tải phông từ file riêng (artifact Claude).
    assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? true : undefined),
    chunkSizeWarningLimit: 900,
  },
  server: { host: true },
});
