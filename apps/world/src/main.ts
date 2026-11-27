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
import { loadWorld, loadZoneIndex, pickZone, rememberZone } from './world/load';
import { endLifetime, lifetime } from './ui/lifetime';
import type { ZoneEntry } from './world/types';
import { WorldModel } from './world/model';
import { Renderer } from './engine/renderer';
import { Input } from './ui/input';
import { App } from './ui/app';

async function main() {
  const ui = document.getElementById('ui')!;
  const index = await loadZoneIndex('worlds/');
  const zones = index?.zones ?? [];

  const boot = async (zone: ZoneEntry | null) => {
    ui.innerHTML = `<div class="loading"><div class="loading-card"><b>HolaVerse</b><span id="load-msg">Đang tải ${zone?.name ?? 'bản đồ Hòa Lạc'}…</span><i></i></div></div>`;
    const msg = (m: string) => {
      const el = document.getElementById('load-msg');
      if (el) el.textContent = m;
    };
    const { data, edits } = await loadWorld(zone ? `worlds/${zone.path}` : 'worlds/hoalac/', msg);
    const canvas = document.getElementById('world') as HTMLCanvasElement;
    const world = new WorldModel(data, edits);
    const renderer = new Renderer(canvas, world);
    renderer.resize();
    window.addEventListener('resize', () => renderer.resize(), { signal: lifetime() });
    const input = new Input(canvas, renderer);
    const app = new App(ui, world, renderer, input, zones);
    app.onSwitchZone = (id) => {
      const next = zones.find((z) => z.id === id);
      if (!next) return;
      rememberZone(next.id);
      app.dispose();
      endLifetime();
      // Canvas mới: gỡ sạch trình nghe chuột, cảm ứng của khu cũ.
      const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
      canvas.replaceWith(fresh);
      boot(next).catch(fail);
    };
    app.start();
    // Lối tắt cho dev và kiểm thử tự động.
    (window as unknown as { holaverse: unknown }).holaverse = { world, renderer, input, app };
  };

  await boot(pickZone(index, location));
}

function fail(err: unknown) {
  console.error(err);
  const ui = document.getElementById('ui');
  const m = err instanceof Error ? err.message : String(err);
  if (ui) ui.innerHTML = `<div class="loading"><div class="loading-card"><b>Không tải được bản đồ</b><span>${m}</span></div></div>`;
}

main().catch(fail);
