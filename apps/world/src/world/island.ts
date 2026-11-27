/**
 * Hình đảo của một khu: hình chữ nhật bo góc, mép lượn nhẹ cho tự nhiên.
 * Khu được vẽ như một hòn đảo nổi; mọi thứ ngoài viền đảo bị cắt bỏ.
 */
import { pointInPolygon, type Flat } from './geom';

/**
 * Viền đảo trong khung [0, w] × [0, h] (mét), theo chiều kim đồng hồ (y hướng xuống).
 * @param corner bán kính bo góc
 * @param wobble độ lượn của mép (mép lùi vào tối đa chừng này mét)
 */
export function islandOutline(w: number, h: number, corner: number, seed = 1, wobble = 26, step = 6): Flat {
  const R = Math.max(0, Math.min(corner, w / 2, h / 2));
  // Đi quanh hình chữ nhật bo góc: [điểm, pháp tuyến ra ngoài].
  const pts: [number, number, number, number][] = [];
  const line = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i < n; i++) pts.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, nx, ny]);
  };
  const arc = (cx: number, cy: number, a0: number) => {
    const n = Math.max(2, Math.round(((Math.PI / 2) * R) / step));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((Math.PI / 2) * i) / n;
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
    }
  };
  line(R, 0, w - R, 0, 0, -1);
  arc(w - R, R, -Math.PI / 2);
  line(w, R, w, h - R, 1, 0);
  arc(w - R, h - R, 0);
  line(w - R, h, R, h, 0, 1);
  arc(R, h - R, Math.PI / 2);
  line(0, h - R, 0, R, -1, 0);
  arc(R, R, Math.PI);

  // Độ lượn tuần hoàn theo chu vi để vòng khép kín liền mạch.
  const total = pts.length;
  const rnd = mulberry(seed);
  const waves = [
    { k: Math.max(2, Math.round((total * step) / 420)), a: 0.45 },
    { k: Math.max(3, Math.round((total * step) / 170)), a: 0.32 },
    { k: Math.max(5, Math.round((total * step) / 70)), a: 0.18 },
  ].map((v) => ({ ...v, ph: rnd() * Math.PI * 2 }));
  const out: Flat = [];
  for (let i = 0; i < total; i++) {
    const t = (i / total) * Math.PI * 2;
    let f = 0.5;
    for (const v of waves) f += 0.5 * v.a * Math.sin(v.k * t + v.ph);
    f = Math.max(0, Math.min(1, f));
    const [x, y, nx, ny] = pts[i];
    out.push(Math.round((x - nx * wobble * f) * 10) / 10, Math.round((y - ny * wobble * f) * 10) / 10);
  }
  return out;
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cắt đường gấp khúc theo đa giác: trả về các đoạn nằm trong. */
export function clipPolyline(p: Flat, poly: Flat): Flat[] {
  const out: Flat[] = [];
  let cur: Flat | null = null;
  const n = poly.length;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i];
    const ay = p[i + 1];
    const bx = p[i + 2];
    const by = p[i + 3];
    const ts = [0, 1];
    const dx = bx - ax;
    const dy = by - ay;
    for (let j = 0, k = n - 2; j < n; k = j, j += 2) {
      const cx = poly[k];
      const cy = poly[k + 1];
      const ex = poly[j] - cx;
      const ey = poly[j + 1] - cy;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((cx - ax) * ey - (cy - ay) * ex) / den;
      const u = ((cx - ax) * dy - (cy - ay) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
    ts.sort((a, b) => a - b);
    for (let q = 0; q + 1 < ts.length; q++) {
      const t0 = ts[q];
      const t1 = ts[q + 1];
      if (t1 - t0 < 1e-9) continue;
      const tm = (t0 + t1) / 2;
      const x0 = ax + dx * t0;
      const y0 = ay + dy * t0;
      const x1 = ax + dx * t1;
      const y1 = ay + dy * t1;
      if (pointInPolygon(ax + dx * tm, ay + dy * tm, poly)) {
        if (!cur) {
          cur = [x0, y0];
          out.push(cur);
        }
        cur.push(x1, y1);
      } else cur = null;
    }
  }
  return out.filter((s) => s.length >= 4);
}

/** Cắt đa giác theo hình chữ nhật (Sutherland–Hodgman). */
export function clipPolygonRect(p: Flat, x0: number, y0: number, x1: number, y1: number): Flat {
  type Pt = [number, number];
  let pts: Pt[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  const edges: [(q: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(q) => q[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(q) => q[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(q) => q[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(q) => q[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [ins, cut] of edges) {
    const res: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      if (ins(b)) {
        if (!ins(a)) res.push(cut(a, b));
        res.push(b);
      } else if (ins(a)) res.push(cut(a, b));
    }
    pts = res;
    if (!pts.length) break;
  }
  return pts.flat();
}
