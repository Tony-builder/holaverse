/**
 * Vẽ toà nhà dạng khối isometric từ viền chân đế bất kỳ:
 * tường (chỉ mặt quay về phía người xem), cửa sổ theo tầng, mái bằng có
 * bồn nước inox kiểu nhà Việt, hoặc mái dốc ngói đỏ cho nhà nhỏ hình chữ nhật.
 */
import type { Building, RoofStyle } from '../world/types';
import { centroid, pointInPolygon, bbox } from '../world/geom';
import { GLASS } from '../theme/palette';
import { KX, KY, KZ } from './iso';
import { buildingStyle, hashStr } from './ground';
import { renderSprite, scaleBucket, shade, SpriteCache, type Sprite } from './sprites';

/** Màu nhấn (dải trên cùng) cho công trình lớn, chọn theo id. */
const ACCENTS = ['#ff8a3d', '#3fbf6a', '#3f9be0', '#ffcc3d', '#e8577a', '#8a6be0'];

type P3 = (x: number, y: number, z: number) => [number, number];

interface Geo {
  pts: number[];
  n: number;
  roof: RoofStyle;
  /** Hình chữ nhật cho mái dốc: 4 góc theo thứ tự, cạnh 0–1 là cạnh dài. */
  rect?: number[];
  ridge: number;
}

const geoCache = new WeakMap<Building, Geo>();

function geometry(b: Building): Geo {
  let g = geoCache.get(b);
  if (g) return g;
  const pts = b.p.slice();
  const n = pts.length / 2;
  let roof: RoofStyle = b.r ?? 'flat';
  let rect: number[] | undefined;
  let ridge = 0;
  if (n === 4) {
    const L = (i: number) => Math.hypot(pts[((i + 1) % 4) * 2] - pts[i * 2], pts[((i + 1) % 4) * 2 + 1] - pts[i * 2 + 1]);
    const l0 = L(0);
    const l1 = L(1);
    // Gần chữ nhật: hai cạnh đối gần bằng nhau.
    const rectish = Math.abs(l0 - L(2)) < 0.15 * l0 && Math.abs(l1 - L(3)) < 0.15 * l1;
    if (rectish) {
      const start = l0 >= l1 ? 0 : 1;
      rect = [];
      for (let k = 0; k < 4; k++) rect.push(pts[((start + k) % 4) * 2], pts[((start + k) % 4) * 2 + 1]);
      const short = Math.min(l0, l1);
      const area = l0 * l1;
      if (!b.r) {
        const h = hashStr(b.id) % 100;
        const small = area < 260 && b.l <= 3;
        if ((b.t === 'house' || b.t === 'other' || b.t === 'religious' || b.t === 'shed' || b.t === 'school' || b.t === 'public') && small) roof = h < 55 ? 'gable' : h < 70 ? 'hip' : 'flat';
        if (b.t === 'religious') roof = 'hip';
        if ((b.t === 'industrial' || b.t === 'warehouse') && area > 300) roof = h < 60 ? 'gable' : 'flat';
      }
      ridge = Math.max(1.1, Math.min(4.5, short * (b.t === 'industrial' || b.t === 'warehouse' ? 0.16 : b.t === 'religious' ? 0.45 : 0.36)));
    }
  }
  if ((roof === 'gable' || roof === 'hip') && !rect) roof = 'flat';
  g = { pts, n, roof, rect, ridge };
  geoCache.set(b, g);
  return g;
}

/** Chiều cao cao nhất (kể cả mái, bồn nước) để tính khung bao. */
export function topHeight(b: Building): number {
  const g = geometry(b);
  return b.h + (g.roof === 'flat' ? 2.2 : g.ridge);
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** Vẽ toà nhà bằng hàm chiếu P (m → px). s = px trên 1 m (để chọn độ chi tiết, nét viền). */
export function drawBuildingGeom(ctx: CanvasRenderingContext2D, b: Building, P: P3, s: number) {
  const g = geometry(b);
  const { pts, n } = g;
  const st = buildingStyle(b);
  const roofC = st.roof;
  const wallC = st.wall;
  const big = b.l >= 4 || b.t === 'university' || b.t === 'office' || b.t === 'dormitory' || b.t === 'apartments' || b.t === 'hospital' || b.t === 'school';
  const accent = st.accent ?? (big ? ACCENTS[hashStr(b.id) % ACCENTS.length] : undefined);
  const line = Math.max(0.6, Math.min(1.6, s * 0.06));
  const detail = s >= 2.2;
  const wallTop = b.h;

  // --- Tường: các cạnh có pháp tuyến ngoài hướng về người xem (+x, +y).
  const edges: { i: number; nx: number; ny: number; depth: number }[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[i * 2];
    const ay = pts[i * 2 + 1];
    const bx = pts[j * 2];
    const by = pts[j * 2 + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let nx = dy / len;
    let ny = -dx / len;
    if (pointInPolygon((ax + bx) / 2 + nx * 0.05, (ay + by) / 2 + ny * 0.05, pts)) {
      nx = -nx;
      ny = -ny;
    }
    if (nx + ny > 0.001) edges.push({ i, nx, ny, depth: ax + bx + ay + by });
  }
  edges.sort((p, q) => p.depth - q.depth);
  ctx.lineJoin = 'round';
  for (const e of edges) {
    const i = e.i;
    const j = (i + 1) % n;
    const ax = pts[i * 2];
    const ay = pts[i * 2 + 1];
    const bx = pts[j * 2];
    const by = pts[j * 2 + 1];
    // Ánh sáng từ tây bắc: tường quay nam (ny > 0) sáng, quay đông (nx > 0) tối.
    const t = (e.ny - e.nx) / (Math.abs(e.nx) + Math.abs(e.ny));
    const f = 0.84 + 0.16 * t;
    const q: [number, number][] = [P(ax, ay, 0), P(bx, by, 0), P(bx, by, wallTop), P(ax, ay, wallTop)];
    poly(ctx, q);
    ctx.fillStyle = shade(wallC.startsWith('#') ? wallC : '#ffffff', f);
    ctx.fill();
    // Chân tường.
    const base: [number, number][] = [P(ax, ay, 0), P(bx, by, 0), P(bx, by, 0.45), P(ax, ay, 0.45)];
    poly(ctx, base);
    ctx.fillStyle = shade('#b9a68a', f);
    ctx.fill();
    if (accent && wallTop > 4) {
      const band: [number, number][] = [P(ax, ay, wallTop - 0.9), P(bx, by, wallTop - 0.9), P(bx, by, wallTop), P(ax, ay, wallTop)];
      poly(ctx, band);
      ctx.fillStyle = shade(accent, f);
      ctx.fill();
    }
    if (detail) drawWindows(ctx, b, P, ax, ay, bx, by, f, accent);
    poly(ctx, q);
    ctx.strokeStyle = 'rgba(60,40,30,0.55)';
    ctx.lineWidth = line;
    ctx.stroke();
  }

  // --- Mái.
  if (g.roof === 'flat' || !g.rect) {
    const top = [] as [number, number][];
    for (let i = 0; i < n; i++) top.push(P(pts[i * 2], pts[i * 2 + 1], wallTop));
    poly(ctx, top);
    ctx.fillStyle = roofC;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,30,0.6)';
    ctx.lineWidth = line;
    ctx.stroke();
    if (s >= 1.6) {
      // Tường chắn mái: mép trên sáng, lòng mái thấp hơn 0,5 m nên lộ mặt trong tường chắn.
      const inner = offsetPolygon(pts, Math.min(0.9, Math.sqrt(area2(pts)) * 0.08));
      if (inner) {
        const wallTint = wallC.startsWith('#') ? wallC : '#ffffff';
        const rim: [number, number][] = [];
        const floor: [number, number][] = [];
        for (let i = 0; i < inner.length; i += 2) {
          rim.push(P(inner[i], inner[i + 1], wallTop));
          floor.push(P(inner[i], inner[i + 1], wallTop - 0.5));
        }
        poly(ctx, top);
        ctx.fillStyle = shade(wallTint, 1.02);
        ctx.fill();
        poly(ctx, top);
        ctx.strokeStyle = 'rgba(60,40,30,0.6)';
        ctx.lineWidth = line;
        ctx.stroke();
        poly(ctx, rim);
        ctx.fillStyle = shade(wallTint, 0.78);
        ctx.fill();
        poly(ctx, floor);
        ctx.fillStyle = roofC;
        ctx.fill();
        if (area2(pts) > 250) roofGrid(ctx, inner, P, wallTop - 0.5, roofC);
      }
      roofProps(ctx, b, P, pts, wallTop - 0.5, s);
    }
  } else {
    drawPitched(ctx, g, P, roofC, wallC, line, wallTop);
  }
}

function area2(p: number[]): number {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a / 2);
}

/** Thu đa giác vào trong `d` mét (nối các cạnh đã dịch). Trả null nếu đa giác quá nhỏ. */
export function offsetPolygon(p: number[], d: number): number[] | null {
  const n = p.length / 2;
  if (n < 3) return null;
  let sa = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) sa += p[j] * p[i + 1] - p[i] * p[j + 1];
  const sign = sa > 0 ? 1 : -1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const c = (i + 1) % n;
    const x = p[i * 2];
    const y = p[i * 2 + 1];
    // Pháp tuyến hướng vào trong của hai cạnh kề.
    const e1x = x - p[a * 2];
    const e1y = y - p[a * 2 + 1];
    const e2x = p[c * 2] - x;
    const e2y = p[c * 2 + 1] - y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;
    const n1x = (sign * -e1y) / l1;
    const n1y = (sign * e1x) / l1;
    const n2x = (sign * -e2y) / l2;
    const n2y = (sign * e2x) / l2;
    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;
    const cos = bx * n1x + by * n1y;
    const k = Math.min(3, 1 / Math.max(0.2, cos));
    out.push(x + bx * d * k, y + by * d * k);
  }
  return area2(out) > 1 ? out : null;
}

/** Ô gạch / tấm lợp trên mái bằng lớn. */
function roofGrid(ctx: CanvasRenderingContext2D, p: number[], P: P3, z: number, roofC: string) {
  const bb = bbox(p);
  const step = 3;
  ctx.save();
  const pts: [number, number][] = [];
  for (let i = 0; i < p.length; i += 2) pts.push(P(p[i], p[i + 1], z));
  poly(ctx, pts);
  ctx.clip();
  ctx.strokeStyle = shade(roofC.startsWith('#') ? roofC : '#cccccc', 0.86);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let x = Math.ceil(bb.x0 / step) * step; x < bb.x1; x += step) {
    const a = P(x, bb.y0, z);
    const c = P(x, bb.y1, z);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(c[0], c[1]);
  }
  for (let y = Math.ceil(bb.y0 / step) * step; y < bb.y1; y += step) {
    const a = P(bb.x0, y, z);
    const c = P(bb.x1, y, z);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(c[0], c[1]);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWindows(ctx: CanvasRenderingContext2D, b: Building, P: P3, ax: number, ay: number, bx: number, by: number, f: number, accent?: string) {
  const len = Math.hypot(bx - ax, by - ay);
  const floors = Math.max(1, b.l);
  const floorH = (b.h - 0.6) / floors;
  if (floorH < 1.8 || len < 2.2) return;
  const industrial = b.t === 'industrial' || b.t === 'warehouse' || b.t === 'shed';
  const step = industrial ? 6 : b.t === 'house' ? 2.6 : 3.2;
  const count = Math.max(1, Math.floor(len / step));
  const ww = industrial ? 2.4 : Math.min(1.5, (len / count) * 0.55);
  const wh = industrial ? Math.min(1.2, floorH * 0.25) : Math.min(1.6, floorH * 0.5);
  const lerp = (t: number, z: number) => P(ax + (bx - ax) * t, ay + (by - ay) * t, z);
  const glass = shade(GLASS.day, 0.82 + 0.25 * (f - 0.84));
  for (let fl = 0; fl < floors; fl++) {
    const z0 = 0.6 + fl * floorH + (industrial ? floorH * 0.6 : floorH * 0.28);
    if (z0 + wh > b.h - 0.3) break;
    for (let k = 0; k < count; k++) {
      const tc = (k + 0.5) / count;
      const half = ww / 2 / len;
      // Tầng trệt nhà ống: cửa cuốn rộng ở giữa mặt tiền.
      if (fl === 0 && b.t === 'house' && k === Math.floor(count / 2) && len < 9) {
        const dz = Math.min(2.6, floorH * 0.8);
        const q: [number, number][] = [lerp(tc - 0.3, 0.45), lerp(tc + 0.3, 0.45), lerp(tc + 0.3, 0.45 + dz), lerp(tc - 0.3, 0.45 + dz)];
        poly(ctx, q);
        ctx.fillStyle = shade('#9aa3ad', f);
        ctx.fill();
        continue;
      }
      const q: [number, number][] = [lerp(tc - half, z0), lerp(tc + half, z0), lerp(tc + half, z0 + wh), lerp(tc - half, z0 + wh)];
      poly(ctx, q);
      ctx.fillStyle = glass;
      ctx.fill();
      ctx.strokeStyle = accent && fl === floors - 1 ? accent : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // Đường chia tầng.
    if (fl > 0 && !industrial) {
      const z = 0.6 + fl * floorH;
      const a = lerp(0, z);
      const c = lerp(1, z);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.strokeStyle = 'rgba(120,90,60,0.25)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
}

function roofProps(ctx: CanvasRenderingContext2D, b: Building, P: P3, pts: number[], z: number, s: number) {
  const bb = bbox(pts);
  const area = (bb.x1 - bb.x0) * (bb.y1 - bb.y0);
  const h = hashStr(b.id);
  if (b.t === 'house' || b.t === 'apartments' || b.t === 'other' || b.t === 'dormitory') {
    // Bồn nước inox nằm ngang, đặc trưng mái nhà Việt.
    const [cx, cy] = centroid(pts);
    const tx = cx + (bb.x0 - cx) * 0.4;
    const ty = cy + (bb.y0 - cy) * 0.4;
    const r = 0.55;
    const l = 1.4;
    const p0 = P(tx - l / 2, ty, z + r + 0.4);
    const p1 = P(tx + l / 2, ty, z + r + 0.4);
    const rad = r * KZ * (s / KZ) * 1.25;
    ctx.fillStyle = '#7f8a96';
    const leg0 = P(tx, ty, z);
    ctx.fillRect(leg0[0] - rad * 0.6, leg0[1] - rad * 0.9, rad * 1.2, rad * 0.9);
    ctx.lineCap = 'round';
    ctx.strokeStyle = h % 3 === 0 ? '#5aa9e6' : '#d9dee3';
    ctx.lineWidth = rad * 2;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = rad * 0.6;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1] - rad * 0.5);
    ctx.lineTo(p1[0], p1[1] - rad * 0.5);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (area > 300) {
    // Cục điều hoà, lỗ thông gió.
    const k = 1 + (h % 3);
    for (let i = 0; i < k; i++) {
      const x = bb.x0 + (bb.x1 - bb.x0) * (0.25 + 0.25 * i);
      const y = bb.y0 + (bb.y1 - bb.y0) * (0.35 + 0.2 * ((h >> i) & 1));
      if (!pointInPolygon(x, y, pts)) continue;
      box(ctx, P, x, y, z, 1.6, 1.2, 1);
    }
  }
}

function box(ctx: CanvasRenderingContext2D, P: P3, x: number, y: number, z: number, w: number, d: number, h: number) {
  const a = P(x, y + d, z);
  const b2 = P(x + w, y + d, z);
  const c = P(x + w, y, z);
  const a2 = P(x, y + d, z + h);
  const b3 = P(x + w, y + d, z + h);
  const c3 = P(x + w, y, z + h);
  const t = P(x, y, z + h);
  poly(ctx, [a, b2, b3, a2]);
  ctx.fillStyle = '#dfe4e8';
  ctx.fill();
  poly(ctx, [b2, c, c3, b3]);
  ctx.fillStyle = '#b9c1c8';
  ctx.fill();
  poly(ctx, [a2, b3, c3, t]);
  ctx.fillStyle = '#f3f6f8';
  ctx.fill();
}

function drawPitched(ctx: CanvasRenderingContext2D, g: Geo, P: P3, roofC: string, wallC: string, line: number, z: number) {
  const r = g.rect!;
  const A = [r[0], r[1]];
  const B = [r[2], r[3]];
  const C = [r[4], r[5]];
  const D = [r[6], r[7]];
  // Đường nóc chạy dọc cạnh dài (A–B ∥ D–C), ở giữa hai cạnh dài.
  const mAD = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2];
  const mBC = [(B[0] + C[0]) / 2, (B[1] + C[1]) / 2];
  let R1 = mAD;
  let R2 = mBC;
  if (g.roof === 'hip') {
    const len = Math.hypot(mBC[0] - mAD[0], mBC[1] - mAD[1]);
    const short = Math.hypot(D[0] - A[0], D[1] - A[1]);
    const k = Math.min(0.45, (short * 0.5) / len);
    R1 = [mAD[0] + (mBC[0] - mAD[0]) * k, mAD[1] + (mBC[1] - mAD[1]) * k];
    R2 = [mBC[0] + (mAD[0] - mBC[0]) * k, mBC[1] + (mAD[1] - mBC[1]) * k];
  }
  const zr = z + g.ridge;
  const faces: { pts: [number, number][]; depth: number; f: number; gable?: boolean }[] = [];
  const dep = (...q: number[][]) => q.reduce((s, p) => s + p[0] + p[1], 0) / q.length;
  const lit = (p1: number[], p2: number[]) => {
    // Pháp tuyến hướng ra ngoài của mặt mái chứa cạnh p1–p2.
    const cx = (A[0] + C[0]) / 2;
    const cy = (A[1] + C[1]) / 2;
    const mx = (p1[0] + p2[0]) / 2 - cx;
    const my = (p1[1] + p2[1]) / 2 - cy;
    const d = Math.hypot(mx, my) || 1;
    return 0.86 + 0.16 * ((my - mx) / d);
  };
  faces.push({ pts: [P(A[0], A[1], z), P(B[0], B[1], z), P(R2[0], R2[1], zr), P(R1[0], R1[1], zr)], depth: dep(A, B), f: lit(A, B) });
  faces.push({ pts: [P(C[0], C[1], z), P(D[0], D[1], z), P(R1[0], R1[1], zr), P(R2[0], R2[1], zr)], depth: dep(C, D), f: lit(C, D) });
  faces.push({ pts: [P(B[0], B[1], z), P(C[0], C[1], z), P(R2[0], R2[1], zr)], depth: dep(B, C), f: lit(B, C), gable: g.roof === 'gable' });
  faces.push({ pts: [P(D[0], D[1], z), P(A[0], A[1], z), P(R1[0], R1[1], zr)], depth: dep(D, A), f: lit(D, A), gable: g.roof === 'gable' });
  faces.sort((p, q) => p.depth - q.depth);
  for (const fc of faces) {
    poly(ctx, fc.pts);
    ctx.fillStyle = fc.gable ? shade(wallC.startsWith('#') ? wallC : '#ffffff', fc.f * 0.97) : shade(roofC.startsWith('#') ? roofC : '#e0603c', fc.f);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,20,0.6)';
    ctx.lineWidth = line;
    ctx.stroke();
    if (!fc.gable && fc.pts.length === 4) {
      // Hàng ngói.
      ctx.save();
      poly(ctx, fc.pts);
      ctx.clip();
      ctx.strokeStyle = 'rgba(90,30,20,0.22)';
      ctx.lineWidth = Math.max(0.5, line * 0.7);
      const [p0, p1, p2, p3] = fc.pts;
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        ctx.beginPath();
        ctx.moveTo(p0[0] + (p3[0] - p0[0]) * t, p0[1] + (p3[1] - p0[1]) * t);
        ctx.lineTo(p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  // Nóc sáng.
  const r1 = P(R1[0], R1[1], zr);
  const r2 = P(R2[0], R2[1], zr);
  ctx.beginPath();
  ctx.moveTo(r1[0], r1[1]);
  ctx.lineTo(r2[0], r2[1]);
  ctx.strokeStyle = 'rgba(255,240,220,0.7)';
  ctx.lineWidth = line * 1.4;
  ctx.stroke();
}

/** Khung bao của toà nhà trên màn hình (px, so với điểm neo) ở hệ số s. */
function screenBox(b: Building, ox: number, oy: number, s: number) {
  const top = topHeight(b);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) {
    const dx = b.p[i] - ox;
    const dy = b.p[i + 1] - oy;
    const sx = (dx - dy) * KX * s;
    const sy = (dx + dy) * KY * s;
    x0 = Math.min(x0, sx);
    x1 = Math.max(x1, sx);
    y0 = Math.min(y0, sy - top * KZ * s);
    y1 = Math.max(y1, sy);
  }
  return { x0: Math.floor(x0) - 3, y0: Math.floor(y0) - 3, x1: Math.ceil(x1) + 3, y1: Math.ceil(y1) + 3 };
}

/** Sprite toà nhà ở mức zoom gần `zoomDpr`. Neo = điểm (ox, oy) của toà nhà ở mặt đất. */
export function buildingSprite(cache: SpriteCache, b: Building, rev: number, zoomDpr: number): Sprite & { ox: number; oy: number } {
  const scale = scaleBucket(zoomDpr);
  const bb = bbox(b.p);
  const ox = bb.x0;
  const oy = bb.y0;
  // Nhà minh hoạ giống nhau về hình thì dùng chung sprite.
  const key = /^d\d+$/.test(b.id)
    ? `dv${(bb.x1 - bb.x0).toFixed(1)}x${(bb.y1 - bb.y0).toFixed(1)}|${b.l}|${b.r}|${b.roof}|${b.wall}|${scale}`
    : `b${b.id}|${rev}|${scale}`;
  const sp = cache.get(key, () => {
    const box2 = screenBox(b, ox, oy, scale);
    const w = box2.x1 - box2.x0;
    const h = box2.y1 - box2.y0;
    return renderSprite(w, h, -box2.x0, -box2.y0, scale, (ctx) => {
      const P: P3 = (x, y, z) => [((x - ox) - (y - oy)) * KX * scale, ((x - ox) + (y - oy)) * KY * scale - z * KZ * scale];
      drawBuildingGeom(ctx, b, P, scale * KX);
    });
  });
  return { ...sp, ox, oy };
}
