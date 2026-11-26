// Chỉ nạp bộ chữ Latin + tiếng Việt cho nhẹ.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/vietnamese-600.css';
import '@fontsource/baloo-2/vietnamese-800.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/vietnamese-600.css';
import '@fontsource/nunito/vietnamese-800.css';
import '../../world/src/ui/styles.css';
import './styles.css';
import { loadWorld } from '../../world/src/world/load';
import { WorldModel } from '../../world/src/world/model';
import { LandmarkStore } from './store';
import { Studio } from './studio';

const WORLD_PATH = 'worlds/hoalac/';

async function main() {
  const root = document.getElementById('app')!;
  root.innerHTML = '<div class="loading"><div class="loading-card"><b>Xưởng công trình</b><span id="load-msg">Đang tải bản đồ Hòa Lạc…</span><i></i></div></div>';
  const msg = (m: string) => {
    const el = document.getElementById('load-msg');
    if (el) el.textContent = m;
  };
  const store = new LandmarkStore();
  const [{ data, edits }] = await Promise.all([loadWorld(WORLD_PATH, msg), store.open()]);
  // Lớp nền giống hệt thế giới chính (OSM + sửa của team trong repo).
  const world = new WorldModel(data, edits);
  const studio = new Studio(root, world, store);
  studio.start();
  // Lối tắt cho dev và kiểm thử tự động.
  (window as unknown as { studio: unknown }).studio = { world, store, studio };
}

main().catch((err) => {
  console.error(err);
  const root = document.getElementById('app');
  if (root) {
    root.innerHTML = '<div class="loading"><div class="loading-card"><b>Không mở được Xưởng</b><span></span></div></div>';
    const s = root.querySelector('span');
    if (s) s.textContent = String(err?.message ?? err);
  }
});
