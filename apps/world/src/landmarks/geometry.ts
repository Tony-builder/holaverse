/**
 * Hình học của công trình: đổi khối từ trục riêng sang toạ độ bản đồ,
 * hộp bao, và dựng hình chữ nhật nhỏ nhất bao một chân đế OSM.
 */
import type { Landmark, Part } from './types';

export type Pt = [number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;

function rotate(x: number, y: number, deg: number): Pt {
  const a = rad(deg);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Từ trục công trình sang bản đồ (mét). */
export function toWorld(lm: Landmark, lx: number, ly: number): Pt {
  const [x, y] = rotate(lx, ly, lm.rot);
  return [lm.origin.x + x, lm.origin.y + y];
}

/** Từ bản đồ sang trục công trình. */
export function toLocal(lm: Landmark, wx: number, wy: number): Pt {
  return rotate(wx - lm.origin.x, wy - lm.origin.y, -lm.rot);
}

/**
 * 4 góc của khối trên bản đồ, theo thứ tự A(−w,−d) B(+w,−d) C(+w,+d) D(−w,+d) của khối.
 * Cạnh C→D là mặt trước (phía y dương của khối), nơi gắn biển tên.
 */
export function partCorners(lm: Landmark, p: Part): Pt[] {
  const hw = p.w / 2;
  const hd = p.d / 2;
  return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as Pt[]).map(([u, v]) => {
    const [lx, ly] = rotate(u, v, p.r);
    return toWorld(lm, p.x + lx, p.y + ly);
  });
}

/** Số cạnh dùng để vẽ khối trụ tròn. */
export const ROUND_SIDES = 24;

/**
 * Đường bao chân khối trên bản đồ: 4 góc với khối hộp, đa giác 24 cạnh với khối
 * trụ (bán trục w/2, d/2). Đỉnh của trụ lệch nửa bước để cạnh số ROUND_SIDES/4
 * nằm đúng mặt trước (phía y dương của khối).
 */
export function partOutline(lm: Landmark, p: Part): Pt[] {
  if (p.shape !== 'round') return partCorners(lm, p);
  const out: Pt[] = [];
  for (let k = 0; k < ROUND_SIDES; k++) {
    const t = ((k - 0.5) / ROUND_SIDES) * Math.PI * 2;
    const [lx, ly] = rotate((Math.cos(t) * p.w) / 2, (Math.sin(t) * p.d) / 2, p.r);
    out.push(toWorld(lm, p.x + lx, p.y + ly));
  }
  return out;
}

/**
 * Tách chân đế gần vuông góc (chữ L, U, T…) thành các hình chữ nhật theo trục
 * cho trước, để dựng toà OSM thành nhiều khối hộp đúng hình.
 * `poly`: [x0,y0,x1,y1,…] toạ độ bản đồ; trả về hình chữ nhật theo trục riêng
 * (tâm x, y; dài w theo x; sâu d theo y), gốc ở (cx, cy), xoay `deg`.
 * Cạnh xiên được xấp xỉ bằng bậc thang theo các mức y của đỉnh.
 */
export function rectParts(poly: number[], cx: number, cy: number, deg: number, minSize = 1.5): { x: number; y: number; w: number; d: number }[] {
  const pts: Pt[] = [];
  for (let i = 0; i < poly.length; i += 2) pts.push(rotate(poly[i] - cx, poly[i + 1] - cy, -deg));
  // Gom các mức y gần nhau (sai số vẽ tay trên OSM).
  const tol = 0.9;
  const ys = pts.map((q) => q[1]).sort((a, b) => a - b);
  const levels: number[] = [];
  for (const y of ys) if (!levels.length || y - levels[levels.length - 1] > tol) levels.push(y);
  const slabs: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (let i = 0; i + 1 < levels.length; i++) {
    const y0 = levels[i];
    const y1 = levels[i + 1];
    const ym = (y0 + y1) / 2;
    const xs: number[] = [];
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const [xa, ya] = pts[a];
      const [xb, yb] = pts[b];
      if (ya > ym !== yb > ym) xs.push(xa + ((ym - ya) * (xb - xa)) / (yb - ya));
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) slabs.push({ x0: xs[k], x1: xs[k + 1], y0, y1 });
  }
  // Nối các dải liền nhau cùng bề ngang thành một khối.
  const merged: typeof slabs = [];
  for (const s of slabs) {
    const m = merged.find((q) => Math.abs(q.y1 - s.y0) < 0.01 && Math.abs(q.x0 - s.x0) < tol && Math.abs(q.x1 - s.x1) < tol);
    if (m) m.y1 = s.y1;
    else merged.push({ ...s });
  }
  return merged
    .filter((q) => q.x1 - q.x0 >= minSize && q.y1 - q.y0 >= minSize)
    .map((q) => ({ x: (q.x0 + q.x1) / 2, y: (q.y0 + q.y1) / 2, w: q.x1 - q.x0, d: q.y1 - q.y0 }));
}

/** Chiều cao phần mái nhô lên trên tường. */
export function roofRise(p: Part): number {
  if (p.shape === 'round' && (p.roof === 'gable' || p.roof === 'hip')) return Math.max(1, Math.min(9, Math.min(p.w, p.d) * 0.18));
  if (p.roof === 'gable' || p.roof === 'hip') return Math.max(1, Math.min(5, Math.min(p.w, p.d) * 0.33));
  if (p.roof === 'garden') return 1.4;
  return 0.8;
}

export function landmarkBBox(lm: Landmark): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of lm.parts) {
    for (const [x, y] of partCorners(lm, p)) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  if (!lm.parts.length) return { x0: lm.origin.x - 1, y0: lm.origin.y - 1, x1: lm.origin.x + 1, y1: lm.origin.y + 1 };
  return { x0, y0, x1, y1 };
}

export function landmarkTop(lm: Landmark): number {
  let t = 0;
  for (const p of lm.parts) t = Math.max(t, p.z + p.h + roofRise(p));
  return t;
}

/** Hình chữ nhật xoay nhỏ nhất bao đa giác (chân đế OSM): tâm, dài, sâu, góc. */
export function minRect(poly: number[]): { cx: number; cy: number; w: number; d: number; deg: number } {
  const pts: Pt[] = [];
  for (let i = 0; i < poly.length; i += 2) pts.push([poly[i], poly[i + 1]]);
  const hull = convexHull(pts);
  let best = { area: Infinity, cx: 0, cy: 0, w: 0, d: 0, deg: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * c + y * s;
      const v = -x * s + y * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area) {
      const cu = (u0 + u1) / 2;
      const cv = (v0 + v1) / 2;
      best = { area, cx: cu * c - cv * s, cy: cu * s + cv * c, w: u1 - u0, d: v1 - v0, deg: (ang * 180) / Math.PI };
    }
  }
  let { w, d, deg } = best;
  if (d > w) {
    [w, d] = [d, w];
    deg += 90;
  }
  deg = ((((deg + 90) % 180) + 180) % 180) - 90;
  return { cx: best.cx, cy: best.cy, w, d, deg };
}

function convexHull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Điểm có nằm trong đa giác (mảng điểm) không. */
export function inPoly(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
