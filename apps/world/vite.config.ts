import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  plugins: [
    {
      // Thế giới chỉ mở các khu trường (worlds/<khu>/); bản đồ Hòa Lạc đầy đủ là dữ liệu nguồn
      // để cắt khu và cho Xưởng công trình, không cần đóng gói vào bản build.
      name: 'bo-ban-do-hoa-lac-day-du',
      apply: 'build',
      closeBundle() {
        rmSync(fileURLToPath(new URL('./dist/worlds/hoalac', import.meta.url)), { recursive: true, force: true });
      },
    },
  ],
});
