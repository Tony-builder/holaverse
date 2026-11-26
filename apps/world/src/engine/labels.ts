/**
 * Nhãn địa danh: làng, khuôn viên trường, quán xá. Nhãn quan trọng xếp trước,
 * nhãn chồng lên nhãn đã đặt thì bỏ. Kiểu chữ dày, viền đậm như game.
 */
import type { Camera } from './camera';
import type { WorldModel } from '../world/model';
import type { Place } from '../world/types';
import { area } from '../world/geom';

/** Khuôn viên nhỏ (trường làng) hiện như ghim, không dùng băng rôn. */
const bigCampus = new WeakMap<Place, boolean>();
function isBigCampus(p: Place): boolean {
  let v = bigCampus.get(p);
  if (v === undefined) {
    v = p.k === 'campus' && (/FPT|Quốc gia|Công nghệ cao|Đổi mới|Học viện|Đại học/i.test(p.n) || (p.area ? area(p.area) > 150000 : false));
    bigCampus.set(p, v);
  }
  return v;
}

export const POI_ICON: Record<string, string> = {
  food: '🍜', shop: '🛒', school: '🎓', health: '💊', money: '💰', fuel: '⛽', worship: '🛕',
  gov: '🏛️', lodging: '🛏️', office: '💼', other: '📍',
};

export interface PlacedLabel {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const FONT = '"Baloo 2", "Nunito", system-ui, sans-serif';

function rank(p: Place): number {
  switch (p.k) {
    case 'campus':
      if (/FPT|Quốc gia|Công nghệ cao|Đổi mới/i.test(p.n)) return 0;
      return isBigCampus(p) ? 2 : 6;
    case 'town':
      return 1;
    case 'village':
      return 3;
    case 'landmark':
      return 2;
    case 'hamlet':
      return 5;
    default:
      return p.g === 'food' || p.g === 'shop' ? 6 : 7;
  }
}

function visibleAt(p: Place, zoom: number): boolean {
  const r = rank(p);
  if (r <= 1) return true;
  if (r === 2) return zoom > 0.07;
  if (r === 3) return zoom > 0.1;
  if (r === 5) return zoom > 0.22;
  return zoom > 0.42;
}

export function drawLabels(ctx: CanvasRenderingContext2D, cam: Camera, world: WorldModel, selectedId?: string): PlacedLabel[] {
  const vr = cam.visibleRect(200);
  const list = world.placeIndex.query(vr).filter((p) => visibleAt(p, cam.zoom));
  list.sort((a, b) => rank(a) - rank(b) || a.n.length - b.n.length);
  const placed: PlacedLabel[] = [];
  const dpr = cam.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const overlap = (a: PlacedLabel) => placed.some((b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);
  for (const p of list) {
    const [sx, sy] = cam.toScreen(p.x, p.y);
    if (sx < -200 || sy < -60 || sx > cam.width + 200 || sy > cam.height + 60) continue;
    const r = rank(p);
    const isPoi = p.k === 'poi' || (p.k === 'campus' && !isBigCampus(p));
    const size = isPoi ? 12.5 : r === 0 ? 19 : r <= 2 ? 16 : r === 3 ? 15 : 13;
    ctx.font = `800 ${size}px ${FONT}`;
    const text = p.n;
    const tw = ctx.measureText(text).width;
    const icon = isPoi ? POI_ICON[p.g ?? 'other'] ?? '📍' : '';
    const iw = icon ? size + 6 : 0;
    const banner = p.k === 'campus' && !isPoi;
    const w = tw + iw + (banner ? 22 : 8);
    const h = size + (banner ? 12 : 6);
    const lift = isPoi ? 14 : 0;
    const rect = { id: p.id, x0: sx - w / 2, y0: sy - lift - h / 2, x1: sx + w / 2, y1: sy - lift + h / 2 };
    if (overlap(rect)) continue;
    placed.push(rect);
    const cy = sy - lift;
    if (banner) {
      // Băng rôn kiểu game.
      const sel = p.id === selectedId;
      ctx.fillStyle = 'rgba(20,30,20,0.35)';
      roundRect(ctx, rect.x0 + 2, rect.y0 + 3, w, h, h / 2);
      ctx.fill();
      ctx.fillStyle = sel ? '#ffe14d' : /FPT/i.test(p.n) ? '#ff8a3d' : '#3f9be0';
      roundRect(ctx, rect.x0, rect.y0, w, h, h / 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2118';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      roundRect(ctx, rect.x0 + 4, rect.y0 + 3, w - 8, h * 0.38, h * 0.2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,33,24,0.9)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(text, sx, cy + 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, sx, cy + 1);
      continue;
    }
    if (isPoi) {
      // Ghim nhỏ.
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2118';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, cy + h / 2);
      ctx.stroke();
      ctx.fillStyle = '#fff8e6';
      roundRect(ctx, rect.x0, rect.y0, w, h, 7);
      ctx.fill();
      ctx.stroke();
      ctx.font = `${size}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      ctx.fillText(icon, rect.x0 + 4 + iw / 2 - 2, cy + 1);
      ctx.font = `800 ${size}px ${FONT}`;
      ctx.fillStyle = '#2b2118';
      ctx.fillText(text, rect.x0 + 4 + iw + tw / 2, cy + 1);
      continue;
    }
    ctx.strokeStyle = 'rgba(43,33,24,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeText(text, sx, cy);
    ctx.fillStyle = r <= 1 ? '#fff6c8' : '#ffffff';
    ctx.fillText(text, sx, cy);
  }
  return placed;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
