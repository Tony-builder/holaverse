// Chỉ nạp bộ chữ Latin + tiếng Việt cho nhẹ.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/vietnamese-600.css';
import '@fontsource/baloo-2/vietnamese-800.css';
import '@fontsource/baloo-2/latin-ext-800.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/vietnamese-600.css';
import '@fontsource/nunito/vietnamese-800.css';
import './ui/styles.css';
import { loadWorld } from './world/load';
import { WorldModel } from './world/model';
import { Renderer } from './engine/renderer';
import { Input } from './ui/input';
import { App } from './ui/app';

const WORLD_PATH = 'worlds/hoalac/';

async function main() {
  const canvas = document.getElementById('world') as HTMLCanvasElement;
  const ui = document.getElementById('ui')!;
  ui.innerHTML = '<div class="loading"><div class="loading-card"><b>HolaVerse</b><span id="load-msg">Đang tải bản đồ Hòa Lạc…</span><i></i></div></div>';
  const msg = (m: string) => {
    const el = document.getElementById('load-msg');
    if (el) el.textContent = m;
  };
  const { data, edits } = await loadWorld(WORLD_PATH, msg);
  const world = new WorldModel(data, edits);
  const renderer = new Renderer(canvas, world);
  renderer.resize();
  window.addEventListener('resize', () => renderer.resize());
  const input = new Input(canvas, renderer);
  const app = new App(ui, world, renderer, input);
  app.start();
  // Lối tắt cho dev và kiểm thử tự động.
  (window as unknown as { holaverse: unknown }).holaverse = { world, renderer, input, app };
}

main().catch((err) => {
  console.error(err);
  const ui = document.getElementById('ui');
  if (ui) ui.innerHTML = `<div class="loading"><div class="loading-card"><b>Không tải được bản đồ</b><span>${String(err?.message ?? err)}</span></div></div>`;
});
