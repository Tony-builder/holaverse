/**
 * Vẽ lớp nền (mặt đất, nước, đường) cho một mảnh bản đồ, nhìn từ trên xuống.
 * Ảnh này sau đó được biến dạng thành isometric bằng một phép affine,
 * nên mọi thứ ở đây vẽ theo mét, không cần nghĩ về góc nhìn.
 */
import { KINDS, K } from '../world/kinds';
import { hash01, type WorldModel } from '../world/model';
import { bbox, type BBox } from '../world/geom';
import { GROUND, ROADS, SHORE, SHADOW, BUILDING, TREE, LANDMARKS } from '../theme/palette';
import type { Building, Road } from '../world/types';
import { addSmoothLoop, traceLoops } from './contour';
import { LEVELS } from './levels';

export const PAD = 3;

/** Thứ tự tô: loại tô sau đè lên loại tô trước. */
const PAINT_ORDER = [
  K.farmland, K.paddy, K.scrub, K.orchard, K.forest, K.wetland, K.restricted,
  K.residential, K.commercial, K.industrial, K.campus, K.cemetery, K.bare,
  K.park, K.plaza, K.parking, K.sport, K.water,
];

const ROAD_ORDER: Record<string, number> = {
  steps: 0, path: 1, footway: 2, track: 3, service: 4, residential: 5, unclassified: 5,
  tertiary: 6, secondary: 7, primary: 8, trunk: 9, motorway: 10,
};

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

const kindColor = KINDS.map((k) => GROUND[k.key]?.base ?? '#93cc45');
const kindRGB = kindColor.map((c) => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
});

// ---------- Ảnh toàn cảnh (mức 0) ----------

export function overviewRGB(kind: number): number[] {
  return kindRGB[kind] ?? kindRGB[1];
}

/** Ảnh 1 px / ô cho cả bản đồ, dùng khi zoom rất xa và làm nền dự phòng. */
export function bakeOverview(world: WorldModel, target?: HTMLCanvasElement): HTMLCanvasElement {
  const { cols, rows, cell } = world;
  const cvs = target ?? makeCanvas(cols, rows);
  const ctx = cvs.getContext('2d')!;
  const img = ctx.createImageData(cols, rows);
  const t = world.terrain;
  for (let i = 0; i < t.length; i++) {
    const c = kindRGB[t[i]] ?? kindRGB[1];
    // Rừng tối hơn chút, có đốm, cho giống tán cây khi nhìn xa.
    let f = 1;
    if (t[i] === K.forest) f = 0.82 + 0.16 * hash01(i, 3);
    else if (t[i] === K.residential) f = 0.97 + 0.05 * hash01(i, 5);
    img.data[i * 4] = c[0] * f;
    img.data[i * 4 + 1] = c[1] * f;
    img.data[i * 4 + 2] = c[2] * f;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Đường lớn và mái nhà vẽ đè, toạ độ mét → px (1 px = 1 ô).
  ctx.save();
  ctx.scale(1 / cell, 1 / cell);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const w of world.water) {
    ctx.strokeStyle = GROUND.water.base;
    ctx.lineWidth = Math.max(w.w, cell * 0.8);
    strokeFlat(ctx, w.p);
  }
  const roads = [...world.roads()].filter((r) => ROAD_ORDER[r.c] >= 5).sort((a, b) => ROAD_ORDER[a.c] - ROAD_ORDER[b.c]);
  for (const r of roads) {
    const s = r.u ? ROADS.unpaved : ROADS[r.c];
    ctx.strokeStyle = s.fill;
    ctx.lineWidth = Math.max(r.w, cell * (ROAD_ORDER[r.c] >= 8 ? 1.6 : 0.9));
    strokeFlat(ctx, r.p);
  }
  for (const b of world.buildings()) {
    ctx.fillStyle = buildingStyle(b).roof;
    fillFlat(ctx, b.p);
  }
  ctx.restore();
  return cvs;
}

// ---------- Mảnh chi tiết (mức 1+) ----------

export interface ChunkRect {
  level: number;
  cx: number;
  cy: number;
  /** Vùng mét mảnh này phủ (chưa tính lề). */
  x0: number;
  y0: number;
  size: number;
}

export function chunkRect(world: WorldModel, level: number, cx: number, cy: number): ChunkRect {
  const n = LEVELS[level].cells;
  const size = n * world.cell;
  return { level, cx, cy, x0: cx * size, y0: cy * size, size };
}

export function bakeChunk(world: WorldModel, ch: ChunkRect, reuse?: HTMLCanvasElement): HTMLCanvasElement {
  const L = LEVELS[ch.level];
  const r = L.r;
  const px = Math.ceil(ch.size * r) + PAD * 2;
  const cvs = reuse && reuse.width === px ? reuse : makeCanvas(px, px);
  const ctx = cvs.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, px, px);
  // Mét → px của mảnh.
  ctx.setTransform(r, 0, 0, r, PAD - ch.x0 * r, PAD - ch.y0 * r);
  const padM = PAD / r;
  const view: BBox = { x0: ch.x0 - padM, y0: ch.y0 - padM, x1: ch.x0 + ch.size + padM, y1: ch.y0 + ch.size + padM };

  drawTerrain(ctx, world, ch, r, L.details);
  drawWaterways(ctx, world, view, r, L.details);
  drawRoads(ctx, world, view, r, ch.level);
  if (!L.liveBuildings) drawFlatBuildings(ctx, world, view);
  else drawBuildingShadows(ctx, world, view);
  if (!L.liveTrees && ch.level >= 1) drawFlatTrees(ctx, world, view, r);
  else if (L.liveTrees) drawTreeShadows(ctx, world, view);
  return cvs;
}

function drawTerrain(ctx: CanvasRenderingContext2D, world: WorldModel, ch: ChunkRect, r: number, details: boolean) {
  const cell = world.cell;
  const n = LEVELS[ch.level].cells;
  const B = 5; // viền ô thêm quanh mảnh để viền vùng (đã làm mượt) liền mạch giữa các mảnh
  const c0 = ch.cx * n - B;
  const r0 = ch.cy * n - B;
  const w = n + B * 2;
  const h = n + B * 2;
  const kinds = new Uint8Array(w * h);
  const present = new Set<number>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = world.kindAtCell(c0 + x, r0 + y);
      kinds[y * w + x] = k === K.void ? K.grass : k;
      present.add(kinds[y * w + x]);
    }
  }
  // Nền cỏ.
  ctx.fillStyle = GROUND.grass.base;
  ctx.fillRect(c0 * cell, r0 * cell, w * cell, h * cell);

  if (ch.level === 0 || (ch.level === 1 && world.cols * world.rows > 1_500_000)) {
    // Xa trên bản đồ lớn: tô từng ô rồi để trình duyệt làm mềm, nhanh hơn dò viền.
    const tmp = makeCanvas(w, h);
    const tctx = tmp.getContext('2d')!;
    const img = tctx.createImageData(w, h);
    for (let i = 0; i < kinds.length; i++) {
      const c = kindRGB[kinds[i]];
      const f = kinds[i] === K.forest ? 0.85 + 0.13 * hash01(c0 + (i % w), r0 + ((i / w) | 0), 3) : 1;
      img.data[i * 4] = c[0] * f;
      img.data[i * 4 + 1] = c[1] * f;
      img.data[i * 4 + 2] = c[2] * f;
      img.data[i * 4 + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, c0 * cell, r0 * cell, w * cell, h * cell);
    return;
  }

  const ox = c0 * cell;
  const oy = r0 * cell;
  if (details) checker(ctx, world, kinds, w, h, c0, r0, K.grass, ch);
  if (details) grassDetails(ctx, kinds, w, h, c0, r0, cell, ch, K.grass);

  for (const kind of PAINT_ORDER) {
    if (!present.has(kind)) continue;
    const mask = new Uint8Array(w * h);
    let any = false;
    for (let i = 0; i < mask.length; i++)
      if (kinds[i] === kind) {
        mask[i] = 1;
        any = true;
      }
    if (!any) continue;
    const path = new Path2D();
    for (const loop of traceLoops(mask, w, h)) addSmoothLoop(path, loop, cell, ox, oy);
    const st = GROUND[KINDS[kind].key];
    if (kind === K.water) {
      drawWaterArea(ctx, path, kinds, w, h, c0, r0, cell, ch, details);
      continue;
    }
    ctx.fillStyle = st.base;
    ctx.fill(path);
    if (details || ch.level >= 1) {
      ctx.save();
      ctx.clip(path);
      if (KINDS[kind].checker && ch.level >= 2) checker(ctx, world, kinds, w, h, c0, r0, kind, ch);
      if (details) kindDetails(ctx, kind, kinds, w, h, c0, r0, cell, ch);
      else if (ch.level === 1 && (kind === K.forest || kind === K.orchard || kind === K.scrub)) canopy(ctx, kind, kinds, w, h, c0, r0, cell);
      ctx.restore();
      // Viền đậm nhẹ quanh vùng cho rõ khối, kiểu game.
      ctx.strokeStyle = st.detail;
      ctx.globalAlpha = kind === K.forest ? 0.5 : 0.28;
      ctx.lineWidth = Math.max(0.35, 1.2 / r);
      ctx.stroke(path);
      ctx.globalAlpha = 1;
    }
  }
}

/** Tán cây in phẳng cho rừng khi nhìn xa: các cụm tròn sáng tối như ảnh vệ tinh hoạt hình. */
function canopy(ctx: CanvasRenderingContext2D, kind: number, kinds: Uint8Array, w: number, h: number, c0: number, r0: number, cell: number) {
  const dens = kind === K.forest ? 1 : kind === K.orchard ? 0.5 : 0.25;
  const shades = kind === K.forest ? ['#3f8a33', '#4b9a3a', '#56a842', '#3a7f30'] : ['#5fae40', '#6cbc49', '#7cc653'];
  for (let si = 0; si < shades.length; si++) {
    ctx.fillStyle = shades[si];
    ctx.beginPath();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (kinds[y * w + x] !== kind) continue;
        const c = c0 + x;
        const r = r0 + y;
        if (hash01(c, r, 201) > dens || Math.floor(hash01(c, r, 202) * shades.length) !== si) continue;
        const cx = (c + 0.2 + hash01(c, r, 203) * 0.6) * cell;
        const cy = (r + 0.2 + hash01(c, r, 204) * 0.6) * cell;
        const rad = cell * (0.42 + hash01(c, r, 205) * 0.3);
        ctx.moveTo(cx + rad, cy);
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }
  // Điểm sáng phía tây bắc của tán.
  ctx.fillStyle = 'rgba(190, 235, 120, 0.35)';
  ctx.beginPath();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (kinds[y * w + x] !== kind) continue;
      const c = c0 + x;
      const r = r0 + y;
      if (hash01(c, r, 201) > dens * 0.6) continue;
      const cx = (c + 0.1 + hash01(c, r, 203) * 0.6) * cell;
      const cy = (r + 0.1 + hash01(c, r, 204) * 0.6) * cell;
      const rad = cell * 0.22;
      ctx.moveTo(cx + rad, cy);
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

/** Ô bàn cờ mờ kiểu Clash of Clans. */
function checker(ctx: CanvasRenderingContext2D, _world: WorldModel, kinds: Uint8Array, w: number, h: number, c0: number, r0: number, kind: number, ch: ChunkRect) {
  const st = GROUND[KINDS[kind].key];
  if (!st.alt) return;
  const cell = _world.cell;
  ctx.fillStyle = st.alt;
  const n = LEVELS[ch.level].cells;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (kinds[y * w + x] !== kind) continue;
      const c = c0 + x;
      const rr = r0 + y;
      if ((c + rr) & 1) continue;
      ctx.fillRect(c * cell, rr * cell, cell, cell);
    }
  }
  void n;
}

function grassDetails(ctx: CanvasRenderingContext2D, kinds: Uint8Array, w: number, h: number, c0: number, r0: number, cell: number, ch: ChunkRect, kind: number) {
  const st = GROUND.grass;
  ctx.strokeStyle = st.detail;
  ctx.lineWidth = 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (kinds[y * w + x] !== kind) continue;
      const c = c0 + x;
      const r = r0 + y;
      const m = ch.level >= 4 ? 3 : 1;
      for (let i = 0; i < m; i++) {
        if (hash01(c, r, 50 + i) > 0.55) continue;
        const tx = (c + 0.15 + hash01(c, r, 60 + i) * 0.7) * cell;
        const ty = (r + 0.15 + hash01(c, r, 70 + i) * 0.7) * cell;
        tuft(ctx, tx, ty, 0.5);
      }
    }
  }
  ctx.stroke();
  // Hoa nhỏ.
  ctx.fillStyle = st.accent!;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (kinds[y * w + x] !== kind) continue;
      const c = c0 + x;
      const r = r0 + y;
      if (hash01(c, r, 80) > 0.08) continue;
      dots(ctx, (c + 0.5) * cell, (r + 0.5) * cell, 3, 0.28, c, r);
    }
  }
}

function tuft(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.moveTo(x - s, y - s * 0.2);
  ctx.lineTo(x - s * 0.2, y + s);
  ctx.moveTo(x, y - s * 0.8);
  ctx.lineTo(x, y + s);
  ctx.moveTo(x + s, y - s * 0.2);
  ctx.lineTo(x + s * 0.2, y + s);
}

function dots(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, rad: number, c: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = hash01(c, r, 90 + i) * Math.PI * 2;
    const d = 0.6 + hash01(c, r, 95 + i) * 0.9;
    ctx.moveTo(x + Math.cos(a) * d + rad, y + Math.sin(a) * d);
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rad, 0, Math.PI * 2);
  }
  ctx.fill();
}

function kindDetails(ctx: CanvasRenderingContext2D, kind: number, kinds: Uint8Array, w: number, h: number, c0: number, r0: number, cell: number, ch: ChunkRect) {
  const st = GROUND[KINDS[kind].key];
  const each = (fn: (c: number, r: number) => void) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (kinds[y * w + x] === kind) fn(c0 + x, r0 + y);
  };
  switch (kind) {
    case K.paddy: {
      // Thửa ruộng 3×2 ô, bờ ruộng sáng màu, vài thửa ngập nước loang loáng.
      ctx.fillStyle = st.accent!;
      ctx.globalAlpha = 0.35;
      each((c, r) => {
        const pc = Math.floor((c + (r % 7)) / 3);
        const pr = Math.floor(r / 2);
        if (hash01(pc, pr, 5) < 0.3) ctx.fillRect(c * cell, r * cell, cell, cell);
      });
      ctx.globalAlpha = 1;
      // Hàng lúa.
      ctx.strokeStyle = '#8fc845';
      ctx.lineWidth = 0.25;
      ctx.beginPath();
      each((c, r) => {
        for (let i = 1; i < 5; i++) {
          ctx.moveTo(c * cell + 0.3, r * cell + i * cell * 0.2);
          ctx.lineTo((c + 1) * cell - 0.3, r * cell + i * cell * 0.2);
        }
      });
      ctx.setLineDash([0.5, 0.45]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Bờ ruộng.
      ctx.strokeStyle = st.detail;
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      each((c, r) => {
        const off = r % 7;
        if ((c + off) % 3 === 0) {
          ctx.moveTo(c * cell, r * cell);
          ctx.lineTo(c * cell, (r + 1) * cell);
        }
        if (r % 2 === 0) {
          ctx.moveTo(c * cell, r * cell);
          ctx.lineTo((c + 1) * cell, r * cell);
        }
      });
      ctx.stroke();
      break;
    }
    case K.farmland: {
      ctx.strokeStyle = st.detail;
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      each((c, r) => {
        for (let i = 0; i < 4; i++) {
          ctx.moveTo(c * cell + i * 1.25 + 0.6, r * cell);
          ctx.lineTo(c * cell + i * 1.25 + 0.6, (r + 1) * cell);
        }
      });
      ctx.stroke();
      break;
    }
    case K.forest:
    case K.orchard:
    case K.restricted: {
      ctx.fillStyle = st.detail;
      ctx.globalAlpha = 0.6;
      each((c, r) => {
        if (hash01(c, r, 13) < 0.5) {
          ctx.beginPath();
          ctx.ellipse((c + hash01(c, r, 14)) * cell, (r + hash01(c, r, 15)) * cell, 1.6, 1.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
      break;
    }
    case K.residential:
    case K.commercial: {
      // Sân gạch.
      ctx.strokeStyle = st.detail;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      each((c, r) => {
        if (hash01(c, r, 17) > 0.35) return;
        for (let i = 1; i < 4; i++) {
          ctx.moveTo(c * cell, r * cell + i * 1.25);
          ctx.lineTo((c + 1) * cell, r * cell + i * 1.25);
          ctx.moveTo(c * cell + i * 1.25, r * cell);
          ctx.lineTo(c * cell + i * 1.25, (r + 1) * cell);
        }
      });
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case K.campus:
    case K.park: {
      grassDetails(ctx, kinds, w, h, c0, r0, cell, ch, kind);
      if (kind === K.park) {
        ctx.fillStyle = st.accent!;
        each((c, r) => {
          if (hash01(c, r, 81) < 0.12) dots(ctx, (c + 0.5) * cell, (r + 0.5) * cell, 5, 0.3, c, r);
        });
      }
      break;
    }
    case K.sport: {
      ctx.fillStyle = st.alt!;
      each((c, r) => {
        if (r % 2 === 0) ctx.fillRect(c * cell, r * cell, cell, cell);
      });
      break;
    }
    case K.industrial:
    case K.parking:
    case K.plaza: {
      ctx.strokeStyle = st.detail;
      ctx.lineWidth = kind === K.parking ? 0.18 : 0.12;
      ctx.globalAlpha = kind === K.parking ? 0.9 : 0.5;
      ctx.beginPath();
      each((c, r) => {
        if (kind === K.parking) {
          for (let i = 0; i <= 2; i++) {
            ctx.moveTo(c * cell + i * 2.5, r * cell + 0.3);
            ctx.lineTo(c * cell + i * 2.5, r * cell + 2.2);
          }
          return;
        }
        ctx.rect(c * cell, r * cell, cell, cell);
        if (kind === K.plaza) {
          ctx.moveTo(c * cell + 2.5, r * cell);
          ctx.lineTo(c * cell + 2.5, (r + 1) * cell);
          ctx.moveTo(c * cell, r * cell + 2.5);
          ctx.lineTo((c + 1) * cell, r * cell + 2.5);
        }
      });
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case K.bare: {
      ctx.fillStyle = st.detail;
      each((c, r) => dots(ctx, (c + 0.5) * cell, (r + 0.5) * cell, 4, 0.22, c, r));
      ctx.fillStyle = st.accent!;
      each((c, r) => dots(ctx, (c + 0.3) * cell, (r + 0.6) * cell, 2, 0.3, r, c));
      break;
    }
    case K.wetland: {
      ctx.strokeStyle = st.detail;
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      each((c, r) => {
        if (hash01(c, r, 33) < 0.6) tuft(ctx, (c + 0.5) * cell, (r + 0.5) * cell, 0.8);
      });
      ctx.stroke();
      break;
    }
    case K.cemetery: {
      each((c, r) => {
        if (hash01(c, r, 41) > 0.5) return;
        const x = (c + 0.3) * cell;
        const y = (r + 0.3) * cell;
        ctx.fillStyle = '#8f8a7f';
        ctx.fillRect(x + 0.2, y + 0.2, 1.6, 1.1);
        ctx.fillStyle = hash01(c, r, 42) < 0.5 ? st.accent! : '#f2c46b';
        ctx.fillRect(x, y, 1.6, 1.1);
      });
      break;
    }
  }
}

function drawWaterArea(ctx: CanvasRenderingContext2D, path: Path2D, kinds: Uint8Array, w: number, h: number, c0: number, r0: number, cell: number, ch: ChunkRect, details: boolean) {
  const st = GROUND.water;
  // Bờ cát.
  ctx.lineJoin = 'round';
  ctx.strokeStyle = SHORE.sand;
  ctx.lineWidth = 2.4;
  ctx.stroke(path);
  ctx.fillStyle = st.base;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  // Vùng sâu ở giữa: các ô cách bờ ≥ 2 ô.
  ctx.fillStyle = SHORE.deep;
  ctx.globalAlpha = 0.35;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      let deep = true;
      for (let dy = -2; dy <= 2 && deep; dy++) for (let dx = -2; dx <= 2 && deep; dx++) if (kinds[(y + dy) * w + x + dx] !== K.water) deep = false;
      if (deep) {
        ctx.beginPath();
        ctx.arc((c0 + x + 0.5) * cell, (r0 + y + 0.5) * cell, cell * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  // Viền sáng ven bờ.
  ctx.strokeStyle = st.detail;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2.2;
  ctx.stroke(path);
  ctx.strokeStyle = SHORE.foam;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 0.55;
  ctx.stroke(path);
  ctx.globalAlpha = 1;
  if (details) {
    // Gợn sóng.
    ctx.strokeStyle = st.accent!;
    ctx.lineWidth = 0.28;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (kinds[y * w + x] !== K.water) continue;
        const c = c0 + x;
        const r = r0 + y;
        if (hash01(c, r, 61) > 0.3) continue;
        const wx = (c + 0.2 + hash01(c, r, 62) * 0.6) * cell;
        const wy = (r + 0.2 + hash01(c, r, 63) * 0.6) * cell;
        ctx.moveTo(wx - 0.9, wy);
        ctx.quadraticCurveTo(wx - 0.45, wy - 0.45, wx, wy);
        ctx.quadraticCurveTo(wx + 0.45, wy + 0.45, wx + 0.9, wy);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  void ch;
}

function drawWaterways(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox, r: number, details: boolean) {
  const list = world.waterIndex.query(view);
  if (!list.length) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const w of list) {
    ctx.strokeStyle = SHORE.sand;
    ctx.lineWidth = Math.max(w.w + 1.4, 2.2 / r);
    strokeFlat(ctx, w.p);
  }
  for (const w of list) {
    ctx.strokeStyle = GROUND.water.base;
    ctx.lineWidth = Math.max(w.w, 1.4 / r);
    strokeFlat(ctx, w.p);
    if (details && w.w >= 2) {
      ctx.strokeStyle = GROUND.water.detail;
      ctx.lineWidth = Math.max(0.3, w.w * 0.18);
      ctx.globalAlpha = 0.6;
      strokeFlat(ctx, w.p);
      ctx.globalAlpha = 1;
    }
  }
}

function roadStyle(rd: Road) {
  return rd.u && rd.c !== 'path' && rd.c !== 'footway' && rd.c !== 'steps' ? ROADS.unpaved : ROADS[rd.c] ?? ROADS.residential;
}

function drawRoads(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox, r: number, level: number) {
  let list = world.roadIndex.query(view);
  if (!list.length) return;
  const minRank = level <= 1 ? 4 : 0;
  list = list.filter((rd) => (ROAD_ORDER[rd.c] ?? 5) >= minRank);
  list.sort((a, b) => (a.b === 1 ? 1 : 0) - (b.b === 1 ? 1 : 0) || (ROAD_ORDER[a.c] ?? 5) - (ROAD_ORDER[b.c] ?? 5));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const details = LEVELS[level].details;
  const width = (rd: Road) => Math.max(rd.w, roadStyle(rd).minPx / r);
  // Vẽ theo nhóm: cầu sau cùng để đè lên đường bên dưới.
  const groups = [list.filter((x) => x.b !== 1), list.filter((x) => x.b === 1)];
  for (const g of groups) {
    if (!g.length) continue;
    if (g[0].b === 1) {
      ctx.strokeStyle = 'rgba(20,40,30,0.25)';
      for (const rd of g) {
        ctx.lineWidth = width(rd) + 3;
        ctx.save();
        ctx.translate(1.6, 1.2);
        strokeFlat(ctx, rd.p);
        ctx.restore();
      }
    }
    for (const rd of g) {
      const s = roadStyle(rd);
      ctx.strokeStyle = rd.b === 1 ? '#4a5260' : s.edge;
      const extra = ROAD_ORDER[rd.c] >= 6 ? 1.6 : ROAD_ORDER[rd.c] >= 3 ? 0.9 : 0.5;
      ctx.lineWidth = width(rd) + Math.max(extra, 1.2 / r);
      strokeFlat(ctx, rd.p);
    }
    for (const rd of g) {
      const s = roadStyle(rd);
      ctx.strokeStyle = s.fill;
      ctx.lineWidth = width(rd);
      strokeFlat(ctx, rd.p);
    }
    if (!details) continue;
    // Vỉa hè sáng hai bên đường lớn.
    for (const rd of g) {
      if ((ROAD_ORDER[rd.c] ?? 0) < 6 || rd.u) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = rd.w - 0.6;
      strokeFlat(ctx, rd.p);
      ctx.strokeStyle = ROADS[rd.c].fill;
      ctx.lineWidth = rd.w - 1.2;
      strokeFlat(ctx, rd.p);
    }
    // Vạch kẻ.
    for (const rd of g) {
      const s = roadStyle(rd);
      if (!s.line || rd.u) continue;
      if (rd.w < 5.5) continue;
      ctx.strokeStyle = s.line;
      ctx.lineWidth = 0.22;
      ctx.globalAlpha = 0.9;
      ctx.setLineDash([2.6, 3.4]);
      strokeFlat(ctx, rd.p);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }
}

/** Nhà minh hoạ trong vùng (tự sinh theo ô). */
function decorIn(world: WorldModel, view: BBox): Building[] {
  const cell = world.cell;
  const out: Building[] = [];
  const c0 = Math.max(0, Math.floor(view.x0 / cell));
  const c1 = Math.min(world.cols - 1, Math.floor(view.x1 / cell));
  const r0 = Math.max(0, Math.floor(view.y0 / cell));
  const r1 = Math.min(world.rows - 1, Math.floor(view.y1 / cell));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (!KINDS[world.kindAtCell(c, r)]?.houses) continue;
      const d = world.decorAt(c, r);
      if (d) out.push(d);
    }
  }
  return out;
}

/** Ở mức xa: in mái nhà phẳng xuống nền. */
function drawFlatBuildings(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox) {
  const list = world.buildingIndex.query(view).concat(decorIn(world, view));
  for (const b of list) {
    ctx.fillStyle = 'rgba(40,40,30,0.35)';
    ctx.save();
    ctx.translate(Math.min(6, b.h * 0.35), Math.min(2, b.h * 0.12));
    fillFlat(ctx, b.p);
    ctx.restore();
    ctx.fillStyle = buildingStyle(b).roof;
    fillFlat(ctx, b.p);
  }
}

/** Bóng nhà đổ về phía đông nam. */
function drawBuildingShadows(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox) {
  const list = world.buildingIndex.query({ x0: view.x0 - 40, y0: view.y0 - 20, x1: view.x1, y1: view.y1 }).concat(decorIn(world, { x0: view.x0 - 12, y0: view.y0 - 6, x1: view.x1, y1: view.y1 }));
  if (!list.length) return;
  ctx.fillStyle = SHADOW;
  const path = new Path2D();
  for (const b of list) {
    const dx = b.h * 0.55;
    const dy = b.h * 0.18;
    const p = b.p;
    const n = p.length / 2;
    const ring = (ox: number, oy: number) => {
      // Đảm bảo cùng chiều để phép tô nonzero hợp nhất được.
      const pts: number[] = [];
      for (let i = 0; i < n; i++) pts.push(p[i * 2] + ox, p[i * 2 + 1] + oy);
      return orient(pts);
    };
    addFlat(path, ring(0, 0));
    addFlat(path, ring(dx, dy));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const q = orient([p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], p[j * 2] + dx, p[j * 2 + 1] + dy, p[i * 2] + dx, p[i * 2 + 1] + dy]);
      addFlat(path, q);
    }
  }
  ctx.fill(path, 'nonzero');
}

function drawTreeShadows(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox) {
  const cell = world.cell;
  const c0 = Math.floor((view.x0 - 6) / cell);
  const c1 = Math.floor(view.x1 / cell);
  const r0 = Math.floor((view.y0 - 3) / cell);
  const r1 = Math.floor(view.y1 / cell);
  const path = new Path2D();
  const trees: ReturnType<WorldModel['treesInCell']> = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) world.treesInCell(c, r, trees);
  for (const t of trees) {
    const rad = t.v === 5 ? 1.3 : t.v === 3 ? 1.5 : t.v === 2 ? 1.7 : 2.1;
    const s = t.s * rad;
    const cx = t.x + s * 0.75;
    const cy = t.y + s * 0.05;
    path.moveTo(cx + s * 1.35, cy);
    path.ellipse(cx, cy, s * 1.35, s * 0.95, 0.5, 0, Math.PI * 2);
  }
  ctx.fillStyle = SHADOW;
  ctx.fill(path, 'nonzero');
}

/** Ở mức trung bình: tán cây in phẳng (đốm tròn có sáng tối). */
function drawFlatTrees(ctx: CanvasRenderingContext2D, world: WorldModel, view: BBox, r: number) {
  if (r < 1) return;
  const cell = world.cell;
  const c0 = Math.floor(view.x0 / cell);
  const c1 = Math.floor(view.x1 / cell);
  const r0 = Math.floor(view.y0 / cell);
  const r1 = Math.floor(view.y1 / cell);
  const trees: ReturnType<WorldModel['treesInCell']> = [];
  for (let rr = r0; rr <= r1; rr++) for (let c = c0; c <= c1; c++) world.treesInCell(c, rr, trees);
  const shadow = new Path2D();
  const dark = new Path2D();
  const light = new Path2D();
  for (const t of trees) {
    const s = 2.4 * t.s;
    shadow.moveTo(t.x + 1.2 + s, t.y + 0.9);
    shadow.arc(t.x + 1.2, t.y + 0.9, s, 0, Math.PI * 2);
    dark.moveTo(t.x + s, t.y);
    dark.arc(t.x, t.y, s, 0, Math.PI * 2);
    light.moveTo(t.x - 0.5 + s * 0.6, t.y - 0.6);
    light.arc(t.x - 0.5, t.y - 0.6, s * 0.6, 0, Math.PI * 2);
  }
  ctx.fillStyle = SHADOW;
  ctx.fill(shadow);
  ctx.fillStyle = TREE.leafDark;
  ctx.fill(dark);
  ctx.fillStyle = TREE.leaf[1];
  ctx.fill(light);
}

// ---------- Tiện ích ----------

export function strokeFlat(ctx: CanvasRenderingContext2D, p: number[]) {
  if (p.length < 4) return;
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.stroke();
}

export function fillFlat(ctx: CanvasRenderingContext2D, p: number[]) {
  if (p.length < 6) return;
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function addFlat(path: Path2D, p: number[]) {
  path.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
  path.closePath();
}

function orient(p: number[]): number[] {
  let a = 0;
  const n = p.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  if (a >= 0) return p;
  const out: number[] = [];
  for (let i = n - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}

/** Màu mái, tường, dải nhấn của một toà nhà: màu team chọn > màu công trình nổi bật > bảng màu theo loại. */
export function buildingStyle(b: { id: string; t: string; n?: string; roof?: string; wall?: string }): { roof: string; wall: string; accent?: string } {
  const lm = b.n ? LANDMARKS.find((l) => l.match.test(b.n!)) : undefined;
  return { roof: b.roof ?? lm?.roof ?? roofColor(b.id, b.t), wall: b.wall ?? lm?.wall ?? wallColor(b.id, b.t), accent: lm?.accent };
}

/** Chọn màu mái cố định theo id để nhà không đổi màu mỗi lần tải. */
export function roofColor(id: string, type: string, override?: string): string {
  if (override) return override;
  const pal = BUILDING[type] ?? BUILDING.other;
  return pal.roof[hashStr(id) % pal.roof.length];
}

export function wallColor(id: string, type: string, override?: string): string {
  if (override) return override;
  const pal = BUILDING[type] ?? BUILDING.other;
  return pal.wall[(hashStr(id) >>> 3) % pal.wall.length];
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rectOfBuilding(p: number[]): BBox {
  return bbox(p);
}
