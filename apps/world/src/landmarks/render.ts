/**
 * Vẽ công trình nhiều khối theo phong cách cartoon của thế giới:
 * tường có mặt đứng (cửa sổ, kính, ô cờ cây xanh, lam, ban công…), mái
 * (tường chắn, vườn, pin mặt trời, dốc), biển tên, bóng đổ.
 *
 * Hàm vẽ nhận một "View" để dùng chung cho Xưởng (xoay 4 hướng) và thế giới
 * (camera isometric) mà không phụ thuộc vào camera nào.
 */
import { KX, KY, KZ } from '../engine/iso';
import { shade } from '../engine/sprites';
import { offsetPolygon } from '../engine/buildings';
import type { Landmark, Part } from './types';
import { partCorners, roofRise, type Pt, partOutline, ROUND_SIDES } from './geometry';

export interface View {
  /** Bản đồ (m) → hệ nhìn (m). Xoay góc nhìn bằng hàm này. */
  view(x: number, y: number): Pt;
  /** Hệ nhìn (m) + độ cao (m) → px trên canvas. */
  screen(vx: number, vy: number, z: number): Pt;
  /** px trên 1 m theo phương ngang ở mặt đất, để chọn độ chi tiết. */
  scale: number;
}

/** View isometric chuẩn: xoay `quarter` × 90° quanh (cx, cy), zoom `s`, tâm màn hình (ox, oy). */
export function isoView(cx: number, cy: number, quarter: number, s: number, ox: number, oy: number): View {
  const q = ((quarter % 4) + 4) % 4;
  return {
    view(x, y) {
      const dx = x - cx;
      const dy = y - cy;
      switch (q) {
        case 1:
          return [-dy, dx];
        case 2:
          return [-dx, -dy];
        case 3:
          return [dy, -dx];
        default:
          return [dx, dy];
      }
    },
    screen(vx, vy, z) {
      return [ox + (vx - vy) * KX * s, oy + (vx + vy) * KY * s - z * KZ * s];
    },
    scale: KX * s,
  };
}

const GLASS = '#8fd3ff';
const GREEN = ['#4caf3b', '#5cbf45', '#6cc94c', '#3e9e34'];

interface Geo {
  p: Part;
  /** Góc hộp bao khối trong hệ nhìn (A B C D). */
  c: Pt[];
  /** Đường bao chân khối trong hệ nhìn (4 góc, hoặc 24 cạnh với khối trụ). */
  o: Pt[];
  round: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
}

function geos(lm: Landmark, V: View): Geo[] {
  return lm.parts.map((p) => {
    const c = partCorners(lm, p).map(([x, y]) => V.view(x, y));
    const round = p.shape === 'round';
    const o = round ? partOutline(lm, p).map(([x, y]) => V.view(x, y)) : c;
    const xs = c.map((q) => q[0]);
    const ys = c.map((q) => q[1]);
    return { p, c, o, round, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), z0: p.z, z1: p.z + p.h };
  });
}

/** Thứ tự vẽ khối: khối sau/thấp trước, khối trước/cao sau (sắp topo, n nhỏ). */
function order(gs: Geo[]): Geo[] {
  const n = gs.length;
  const eps = 0.05;
  const before = (a: Geo, b: Geo): boolean | null => {
    const aBack = a.x1 <= b.x0 + eps || a.y1 <= b.y0 + eps;
    const bBack = b.x1 <= a.x0 + eps || b.y1 <= a.y0 + eps;
    if (aBack && !bBack) return true;
    if (bBack && !aBack) return false;
    if (a.z1 <= b.z0 + eps) return true;
    if (b.z1 <= a.z0 + eps) return false;
    if (aBack && bBack) return null;
    return a.x0 + a.x1 + a.y0 + a.y1 < b.x0 + b.x1 + b.y0 + b.y1;
  };
  const indeg = new Array(n).fill(0);
  const out: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const r = before(gs[i], gs[j]);
      if (r === null) continue;
      if (r) {
        out[i].push(j);
        indeg[j]++;
      } else {
        out[j].push(i);
        indeg[i]++;
      }
    }
  }
  const key = (g: Geo) => g.x0 + g.x1 + g.y0 + g.y1 + g.z0 * 0.01;
  const done = new Array(n).fill(false);
  const res: Geo[] = [];
  while (res.length < n) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || key(gs[i]) < key(gs[pick]))) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || key(gs[i]) < key(gs[pick]))) pick = i;
    done[pick] = true;
    res.push(gs[pick]);
    for (const j of out[pick]) indeg[j]--;
  }
  return res;
}

function poly(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

export interface DrawOptions {
  /** id khối đang chọn (viền vàng). */
  selected?: string | null;
  /** Vẽ bóng đổ dưới chân. */
  shadow?: boolean;
}

/** Vẽ cả công trình. */
export function drawLandmark(ctx: CanvasRenderingContext2D, lm: Landmark, V: View, opt: DrawOptions = {}) {
  const gs = geos(lm, V);
  if (opt.shadow !== false) drawShadow(ctx, gs, V);
  for (const g of order(gs)) drawPart(ctx, g, V);
  const sel = gs.find((g) => g.p.id === opt.selected);
  if (sel) outlinePart(ctx, sel, V);
}

function drawShadow(ctx: CanvasRenderingContext2D, gs: Geo[], V: View) {
  const path = new Path2D();
  const add = (pts: Pt[]) => {
    // Cùng chiều để phép tô nonzero hợp nhất các mảnh bóng.
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    const q = a >= 0 ? pts : pts.slice().reverse();
    path.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) path.lineTo(q[i][0], q[i][1]);
    path.closePath();
  };
  for (const g of gs) {
    const top = g.z1 + (g.p.roof === 'gable' || g.p.roof === 'hip' ? roofRise(g.p) * 0.6 : 0);
    const dx = top * 0.55;
    const dy = top * 0.18;
    const base = g.o.map(([x, y]) => V.screen(x, y, 0));
    const off = g.o.map(([x, y]) => V.screen(x + dx, y + dy, 0));
    add(base);
    add(off);
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length;
      add([base[i], base[j], off[j], off[i]]);
    }
  }
  ctx.fillStyle = 'rgba(28, 52, 18, 0.28)';
  ctx.fill(path, 'nonzero');
}

function outlinePart(ctx: CanvasRenderingContext2D, g: Geo, V: View) {
  const S = (q: Pt, z: number) => V.screen(q[0], q[1], z);
  ctx.save();
  ctx.strokeStyle = '#ffe14d';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 5]);
  poly(ctx, g.o.map((q) => S(q, g.z0)));
  ctx.stroke();
  poly(ctx, g.o.map((q) => S(q, g.z1)));
  ctx.stroke();
  ctx.beginPath();
  for (const q of g.round ? sideExtremes(g.o) : g.o) {
    const a = S(q, g.z0);
    const b = S(q, g.z1);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();
  ctx.restore();
}

interface Face {
  a: Pt;
  b: Pt;
  /** Chiều dài thật của mặt (m). */
  len: number;
  /** Hệ số sáng tối. */
  f: number;
  /** Mặt số mấy của khối: 0 sau, 1 phải, 2 trước, 3 trái. */
  idx: number;
}

/** Hai điểm trái/phải ngoài cùng của đường bao trên màn hình (viền đứng của khối trụ). */
function sideExtremes(o: Pt[]): Pt[] {
  let lo = o[0];
  let hi = o[0];
  for (const q of o) {
    if (q[0] - q[1] < lo[0] - lo[1]) lo = q;
    if (q[0] - q[1] > hi[0] - hi[1]) hi = q;
  }
  return [lo, hi];
}

function drawPart(ctx: CanvasRenderingContext2D, g: Geo, V: View) {
  const { p } = g;
  const c = g.o;
  const n = c.length;
  const S = (q: Pt, z: number) => V.screen(q[0], q[1], z);
  const s = V.scale;
  const line = Math.max(0.6, Math.min(1.6, s * 0.06));
  let mx = 0;
  let my = 0;
  for (const q of c) {
    mx += q[0] / n;
    my += q[1] / n;
  }
  const faces: (Face & { depth: number })[] = [];
  for (let i = 0; i < n; i++) {
    const a = c[i];
    const b = c[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    let nx = dy / len;
    let ny = -dx / len;
    if (nx * ((a[0] + b[0]) / 2 - mx) + ny * ((a[1] + b[1]) / 2 - my) < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (nx + ny <= 0.001) continue;
    const t = (ny - nx) / (Math.abs(nx) + Math.abs(ny));
    faces.push({ a, b, len, f: 0.84 + 0.16 * t, idx: i, depth: a[0] + a[1] + b[0] + b[1] });
  }
  faces.sort((u, v) => u.depth - v.depth);
  ctx.lineJoin = 'round';
  for (const fc of faces) {
    const q: Pt[] = [S(fc.a, g.z0), S(fc.b, g.z0), S(fc.b, g.z1), S(fc.a, g.z1)];
    poly(ctx, q);
    ctx.fillStyle = shade(p.wall, fc.f);
    ctx.fill();
    if (g.z0 === 0) {
      poly(ctx, [S(fc.a, 0), S(fc.b, 0), S(fc.b, 0.45), S(fc.a, 0.45)]);
      ctx.fillStyle = shade('#b9a68a', fc.f);
      ctx.fill();
    }
    if (s >= 1.2) facade(ctx, p, fc, g, S, s);
    ctx.strokeStyle = 'rgba(60,40,30,0.55)';
    ctx.lineWidth = line;
    if (g.round) {
      // Trụ tròn: chỉ viền chân và đỉnh, không kẻ mép từng mặt.
      ctx.beginPath();
      ctx.moveTo(q[0][0], q[0][1]);
      ctx.lineTo(q[1][0], q[1][1]);
      ctx.moveTo(q[2][0], q[2][1]);
      ctx.lineTo(q[3][0], q[3][1]);
      ctx.stroke();
    } else {
      poly(ctx, q);
      ctx.stroke();
      if (fc.idx === 2 && p.sign && s >= 1.5) sign(ctx, p, fc, g, S);
    }
  }
  if (g.round && faces.length) {
    ctx.beginPath();
    for (const e of sideExtremes(c)) {
      const u = S(e, g.z0);
      const v = S(e, g.z1);
      ctx.moveTo(u[0], u[1]);
      ctx.lineTo(v[0], v[1]);
    }
    ctx.stroke();
    // Biển tên trên dây cung phía trước (qua 3 mặt giữa).
    const front = ROUND_SIDES / 4;
    const fc = faces.find((f) => f.idx === front);
    if (fc && p.sign && s >= 1.5) {
      const a = c[front - 1];
      const b = c[front + 2];
      sign(ctx, p, { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), f: fc.f, idx: 2 }, g, S);
    }
  }
  roof(ctx, g, S, s, line);
}

// ---------- Mặt đứng ----------

type SFn = (q: Pt, z: number) => Pt;

function facade(ctx: CanvasRenderingContext2D, p: Part, fc: Face, g: Geo, S: SFn, s: number) {
  const { a, b, len, f } = fc;
  const Q = (t: number, z: number): Pt => S([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], z);
  const quad = (t0: number, t1: number, z0: number, z1: number) => poly(ctx, [Q(t0, z0), Q(t1, z0), Q(t1, z1), Q(t0, z1)]);
  const z0 = g.z0 + (g.z0 === 0 ? 0.45 : 0);
  const z1 = g.z1 - (p.roof === 'gable' || p.roof === 'hip' ? 0.2 : 0.6);
  const floors = Math.max(1, p.floors);
  const fh = (z1 - z0) / floors;
  const glass = shade(GLASS, 0.8 + 0.25 * (f - 0.84));
  const darkGlass = shade('#5d86a6', f);
  const cell = (w: number) => Math.max(1, Math.round(len / w));
  const thin = Math.max(0.6, s * 0.05);

  const windows = (fromFloor = 0) => {
    const cols = cell(3.2);
    for (let fl = fromFloor; fl < floors; fl++) {
      const zb = z0 + fl * fh;
      const wh = Math.min(1.7, fh * 0.48);
      const zw = zb + fh * 0.3;
      for (let k = 0; k < cols; k++) {
        const tc = (k + 0.5) / cols;
        const hw = Math.min(0.75, (len / cols) * 0.28) / len;
        quad(tc - hw, tc + hw, zw, zw + wh);
        ctx.fillStyle = glass;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = thin;
        ctx.stroke();
      }
    }
  };
  const floorLines = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let fl = 1; fl < floors; fl++) {
      const z = z0 + fl * fh;
      const u = Q(0, z);
      const v = Q(1, z);
      ctx.moveTo(u[0], u[1]);
      ctx.lineTo(v[0], v[1]);
    }
    ctx.stroke();
  };

  switch (p.facade) {
    case 'windows':
      floorLines('rgba(120,90,60,0.22)', thin);
      windows();
      break;
    case 'glass': {
      quad(0.01, 0.99, z0 + 0.2, z1);
      ctx.fillStyle = glass;
      ctx.fill();
      // Dải sàn tối và đố kính.
      for (let fl = 1; fl < floors; fl++) {
        const z = z0 + fl * fh;
        quad(0.01, 0.99, z - 0.3, z + 0.1);
        ctx.fillStyle = shade('#3b5d78', f);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = thin;
      ctx.beginPath();
      const n = Math.max(2, Math.round(len / 1.6));
      for (let k = 1; k < n; k++) {
        const u = Q(k / n, z0 + 0.2);
        const v = Q(k / n, z1);
        ctx.moveTo(u[0], u[1]);
        ctx.lineTo(v[0], v[1]);
      }
      ctx.stroke();
      // Vệt phản chiếu.
      quad(0.08, 0.22, z0 + 0.2, z1);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fill();
      break;
    }
    case 'grid': {
      const cols = cell(3.6);
      for (let fl = 0; fl < floors; fl++) {
        const zb = z0 + fl * fh;
        for (let k = 0; k < cols; k++) {
          const t0 = (k + 0.12) / cols;
          const t1 = (k + 0.88) / cols;
          quad(t0, t1, zb + fh * 0.15, zb + fh * 0.85);
          ctx.fillStyle = darkGlass;
          ctx.fill();
          quad(t0, t0 + (t1 - t0) * 0.3, zb + fh * 0.15, zb + fh * 0.85);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fill();
        }
      }
      floorLines(shade(p.trim, f), Math.max(1, s * 0.12));
      break;
    }
    case 'green': {
      const cols = cell(3.2);
      for (let fl = 0; fl < floors; fl++) {
        const zb = z0 + fl * fh;
        for (let k = 0; k < cols; k++) {
          const t0 = (k + 0.06) / cols;
          const t1 = (k + 0.94) / cols;
          if ((k + fl) % 2 === 0) {
            // Hộp cây: thành hộp màu tường, cây bụi tràn ra.
            quad(t0, t1, zb + fh * 0.08, zb + fh * 0.92);
            ctx.fillStyle = shade('#cfd8c4', f * 0.92);
            ctx.fill();
            quad(t0, t1, zb + fh * 0.08, zb + fh * 0.4);
            ctx.fillStyle = shade(p.wall, f * 0.95);
            ctx.fill();
            const r = Math.max(1.2, Math.min(len / cols, fh) * 0.22 * s);
            for (let m = 0; m < 3; m++) {
              const [bx, by] = Q(t0 + ((t1 - t0) * (m + 0.5)) / 3, zb + fh * 0.46);
              ctx.beginPath();
              ctx.arc(bx, by - r * 0.3, r, 0, Math.PI * 2);
              ctx.fillStyle = shade(GREEN[(k + m + fl) % GREEN.length], f);
              ctx.fill();
            }
          } else {
            quad(t0, t1, zb + fh * 0.12, zb + fh * 0.88);
            ctx.fillStyle = glass;
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.95)';
            ctx.lineWidth = thin * 1.4;
            ctx.stroke();
          }
        }
      }
      break;
    }
    case 'checker': {
      // Ô vuông theo tầng; ô rỗng là cửa lùi sâu, có chậu cây và một cây nhỏ.
      const cols = Math.max(1, Math.round(len / Math.max(1, fh)));
      const cw = len / cols;
      const r = Math.max(1, Math.min(cw, fh) * 0.24 * s);
      for (let fl = 0; fl < floors; fl++) {
        const zb = z0 + fl * fh;
        for (let k = 0; k < cols; k++) {
          const t0 = k / cols;
          const t1 = (k + 1) / cols;
          if ((k + fl) % 2 === 1) {
            if ((k * 3 + fl * 5) % 7 === 0) {
              // Vài ô đặc có lỗ thoáng trang trí.
              ctx.fillStyle = shade('#9aa1a6', f);
              for (let a = 0; a < 3; a++) {
                for (let b = 0; b < 3; b++) {
                  quad(t0 + (t1 - t0) * (0.62 + a * 0.1), t0 + (t1 - t0) * (0.67 + a * 0.1), zb + fh * (0.58 + b * 0.1), zb + fh * (0.63 + b * 0.1));
                  ctx.fill();
                }
              }
            }
            continue;
          }
          const u0 = t0 + (t1 - t0) * 0.04;
          const u1 = t1 - (t1 - t0) * 0.04;
          // Lòng ô tối, mặt bên sáng hơn để thấy chiều sâu.
          quad(u0, u1, zb + fh * 0.07, zb + fh * 0.93);
          ctx.fillStyle = shade('#3e454c', f);
          ctx.fill();
          quad(u0, u0 + (u1 - u0) * 0.14, zb + fh * 0.07, zb + fh * 0.93);
          ctx.fillStyle = shade('#6b737a', f);
          ctx.fill();
          quad(u0, u1, zb + fh * 0.8, zb + fh * 0.93);
          ctx.fillStyle = shade('#2c3238', f);
          ctx.fill();
          quad(u0 + (u1 - u0) * 0.18, u1 - (u1 - u0) * 0.06, zb + fh * 0.2, zb + fh * 0.78);
          ctx.fillStyle = shade('#56697a', f * 0.95);
          ctx.fill();
          // Chậu và cây.
          quad(u0 + (u1 - u0) * 0.3, u1 - (u1 - u0) * 0.3, zb + fh * 0.07, zb + fh * 0.2);
          ctx.fillStyle = shade('#8c8f8a', f);
          ctx.fill();
          const [bx, by] = Q((t0 + t1) / 2, zb + fh * 0.2);
          const [tx, ty] = Q((t0 + t1) / 2, zb + fh * 0.5);
          ctx.strokeStyle = shade('#6b4a2b', f);
          ctx.lineWidth = Math.max(0.6, r * 0.18);
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          for (let m = 0; m < 3; m++) {
            const [cx, cy] = Q((t0 + t1) / 2 + ((m - 1) * (t1 - t0)) / 6, zb + fh * (0.56 + (m % 2) * 0.1));
            ctx.beginPath();
            ctx.arc(cx, cy, r * (m === 1 ? 1.05 : 0.8), 0, Math.PI * 2);
            ctx.fillStyle = shade(GREEN[(k + m + fl) % GREEN.length], f);
            ctx.fill();
          }
        }
      }
      break;
    }
    case 'louver': {
      quad(0.01, 0.99, z0 + 0.2, z1);
      ctx.fillStyle = darkGlass;
      ctx.fill();
      ctx.strokeStyle = shade(p.trim, f);
      ctx.lineWidth = Math.max(1, s * 0.28);
      ctx.beginPath();
      const n = Math.max(2, Math.round(len / 1.1));
      for (let k = 0; k <= n; k++) {
        const u = Q(k / n, z0 + 0.2);
        const v = Q(k / n, z1);
        ctx.moveTo(u[0], u[1]);
        ctx.lineTo(v[0], v[1]);
      }
      ctx.stroke();
      floorLines(shade(p.wall, f * 1.05), Math.max(1, s * 0.25));
      break;
    }
    case 'balcony': {
      const cols = cell(3.6);
      for (let fl = 0; fl < floors; fl++) {
        const zb = z0 + fl * fh;
        for (let k = 0; k < cols; k++) {
          const t0 = (k + 0.08) / cols;
          const t1 = (k + 0.92) / cols;
          const tc = (k + 0.5) / cols;
          quad(tc - 0.22 / cols, tc + 0.22 / cols, zb + fh * 0.12, zb + fh * 0.82);
          ctx.fillStyle = glass;
          ctx.fill();
          // Lan can.
          quad(t0, t1, zb + 0.05, zb + Math.min(1.1, fh * 0.36));
          ctx.fillStyle = (k + fl) % 3 === 0 ? shade(p.trim, f) : `rgba(255,255,255,${0.75 * f})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(90,70,50,0.35)';
          ctx.lineWidth = thin;
          ctx.stroke();
        }
      }
      floorLines('rgba(90,70,50,0.35)', Math.max(1, s * 0.12));
      break;
    }
    case 'shop': {
      quad(0.02, 0.98, z0 + 0.1, z0 + fh * 0.78);
      ctx.fillStyle = glass;
      ctx.fill();
      const n = Math.max(2, Math.round(len / 1));
      for (let k = 0; k < n; k++) {
        quad(k / n, (k + 1) / n, z0 + fh * 0.78, z0 + fh * 0.98);
        ctx.fillStyle = k % 2 ? '#ffffff' : shade(p.trim, f);
        ctx.fill();
      }
      windows(1);
      break;
    }
    case 'shed': {
      ctx.strokeStyle = 'rgba(80,90,100,0.18)';
      ctx.lineWidth = thin;
      ctx.beginPath();
      const n = Math.max(2, Math.round(len / 0.8));
      for (let k = 1; k < n; k++) {
        const u = Q(k / n, z0);
        const v = Q(k / n, z1);
        ctx.moveTo(u[0], u[1]);
        ctx.lineTo(v[0], v[1]);
      }
      ctx.stroke();
      const doors = Math.max(1, Math.floor(len / 15));
      for (let k = 0; k < doors; k++) {
        const tc = (k + 0.5) / doors;
        const hw = Math.min(2.5, len / doors / 3) / len;
        quad(tc - hw, tc + hw, z0, Math.min(z1 - 0.5, z0 + 4.5));
        ctx.fillStyle = shade('#9aa3ad', f);
        ctx.fill();
      }
      quad(0.03, 0.97, z1 - 1.2, z1 - 0.4);
      ctx.fillStyle = glass;
      ctx.fill();
      break;
    }
    case 'plain':
      break;
  }
  if (p.facade !== 'plain' && p.facade !== 'shed' && p.facade !== 'glass' && p.roof !== 'gable' && p.roof !== 'hip') {
    // Gờ mái màu nhấn.
    quad(0, 1, g.z1 - 0.45, g.z1);
    ctx.fillStyle = shade(p.trim, f);
    ctx.fill();
  }
}

function sign(ctx: CanvasRenderingContext2D, p: Part, fc: Face, g: Geo, S: SFn) {
  let { a, b } = fc;
  const z = g.z1 - 0.5;
  const dir = (from: Pt, to: Pt): Pt => {
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  };
  let u = dir(a, b);
  let p0 = S(a, z);
  let p1 = S([a[0] + u[0], a[1] + u[1]], z);
  if (p1[0] < p0[0]) {
    [a, b] = [b, a];
    u = dir(a, b);
    p0 = S(a, z);
    p1 = S([a[0] + u[0], a[1] + u[1]], z);
  }
  const ex: Pt = [p1[0] - p0[0], p1[1] - p0[1]];
  const down = S(a, z - 1);
  const ey: Pt = [down[0] - p0[0], down[1] - p0[1]];
  const sizeM = Math.max(0.8, Math.min(2.8, (g.z1 - g.z0) * 0.16, fc.len * 0.14));
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [ox, oy] = S(mid, z - sizeM * 0.75);
  ctx.save();
  const k = sizeM / 100;
  const m = new DOMMatrix([ex[0] * k, ex[1] * k, ey[0] * k, ey[1] * k, ox, oy]);
  ctx.setTransform(ctx.getTransform().multiply(m));
  ctx.font = '800 100px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(p.sign!).width;
  const maxW = (fc.len * 0.86) / k;
  if (w > maxW) {
    const f = maxW / w;
    ctx.scale(f, f);
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  ctx.strokeStyle = 'rgba(43,33,24,0.9)';
  ctx.strokeText(p.sign!, 0, 0);
  ctx.fillStyle = p.signColor ?? '#ffffff';
  ctx.fillText(p.sign!, 0, 0);
  ctx.restore();
}

// ---------- Mái ----------

function roof(ctx: CanvasRenderingContext2D, g: Geo, S: SFn, s: number, line: number) {
  const { p } = g;
  const c = g.o;
  const z = g.z1;
  if (p.roof === 'gable' || p.roof === 'hip') {
    if (g.round) cone(ctx, g, S, line);
    else pitched(ctx, g, S, line);
    return;
  }
  const top = c.map((q) => S(q, z));
  poly(ctx, top);
  ctx.fillStyle = p.roof === 'flat' ? p.roofColor : shade(p.wall, 1.03);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,30,0.6)';
  ctx.lineWidth = line;
  ctx.stroke();
  if (p.roof === 'flat' || s < 1) return;
  const flat: number[] = [];
  for (const q of c) flat.push(q[0], q[1]);
  const inset = Math.min(0.9, Math.min(p.w, p.d) * 0.08);
  const inner = offsetPolygon(flat, inset);
  if (!inner) return;
  const innerPts: Pt[] = [];
  for (let i = 0; i < inner.length; i += 2) innerPts.push([inner[i], inner[i + 1]]);
  const zf = z - 0.5;
  poly(ctx, innerPts.map((q) => S(q, z)));
  ctx.fillStyle = shade(p.wall, 0.78);
  ctx.fill();
  poly(ctx, innerPts.map((q) => S(q, zf)));
  ctx.fillStyle = p.roof === 'garden' ? '#86c95a' : p.roofColor;
  ctx.fill();

  // Lưới trong lòng mái: hàng pin, luống cây. Khối trụ: lưới theo hộp bao, cắt theo lòng mái tròn.
  let gridPts = innerPts;
  if (g.round) {
    const box: number[] = [];
    for (const q of g.c) box.push(q[0], q[1]);
    const ib = offsetPolygon(box, inset);
    if (!ib) return;
    gridPts = [];
    for (let i = 0; i < ib.length; i += 2) gridPts.push([ib[i], ib[i + 1]]);
    ctx.save();
    poly(ctx, innerPts.map((q) => S(q, zf)));
    ctx.clip();
  }
  const A = gridPts[0];
  const B = gridPts[1];
  const D = gridPts[3];
  const lu = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const lv = Math.hypot(D[0] - A[0], D[1] - A[1]);
  const at = (u: number, v: number): Pt => [A[0] + (B[0] - A[0]) * u + (D[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (D[1] - A[1]) * v];
  if (p.roof === 'solar') {
    const nu = Math.max(1, Math.floor(lu / 2.2));
    const nv = Math.max(1, Math.floor(lv / 1.6));
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const u0 = (i + 0.1) / nu;
        const u1 = (i + 0.9) / nu;
        const v0 = (j + 0.12) / nv;
        const v1 = (j + 0.88) / nv;
        poly(ctx, [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map((q) => S(q, zf + 0.3)));
        ctx.fillStyle = '#2f5c8f';
        ctx.fill();
        ctx.strokeStyle = 'rgba(190,220,255,0.6)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
  } else if (p.roof === 'garden') {
    const nu = Math.max(1, Math.round(lu / 3));
    const nv = Math.max(1, Math.round(lv / 3));
    const r = Math.max(1.2, 0.9 * s);
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        if ((i * 7 + j * 3) % 4 === 0) continue;
        const [bx, by] = S(at((i + 0.5) / nu, (j + 0.5) / nv), zf);
        ctx.beginPath();
        ctx.arc(bx, by - r * 0.5, r, 0, Math.PI * 2);
        ctx.fillStyle = GREEN[(i + j) % GREEN.length];
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,60,20,0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
  } else if (lu * lv > 150) {
    // Mái bằng lớn: vài cục điều hoà.
    for (let i = 0; i < 2; i++) {
      const q = at(0.25 + i * 0.4, 0.4);
      const [bx, by] = S(q, zf);
      const w = 1.4 * s;
      ctx.fillStyle = '#e4e8ec';
      ctx.fillRect(bx - w / 2, by - w * 0.9, w, w * 0.7);
      ctx.strokeStyle = 'rgba(60,70,80,0.5)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(bx - w / 2, by - w * 0.9, w, w * 0.7);
    }
  }
  if (g.round) ctx.restore();
}

/** Mái nón cho khối trụ: các mặt tam giác từ mép mái lên đỉnh giữa. */
function cone(ctx: CanvasRenderingContext2D, g: Geo, S: SFn, line: number) {
  const { p } = g;
  const o = g.o;
  const z = g.z1;
  const zr = z + roofRise(p);
  let cx = 0;
  let cy = 0;
  for (const q of o) {
    cx += q[0] / o.length;
    cy += q[1] / o.length;
  }
  const apex = S([cx, cy], zr);
  const tris = o.map((a, i) => {
    const b = o[(i + 1) % o.length];
    const mx = (a[0] + b[0]) / 2 - cx;
    const my = (a[1] + b[1]) / 2 - cy;
    const d = Math.hypot(mx, my) || 1;
    return { a, b, depth: a[0] + a[1] + b[0] + b[1], f: 0.86 + 0.16 * ((my - mx) / d) };
  });
  tris.sort((u, v) => u.depth - v.depth);
  for (const t of tris) {
    const pa = S(t.a, z);
    const pb = S(t.b, z);
    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
    ctx.lineTo(apex[0], apex[1]);
    ctx.closePath();
    ctx.fillStyle = shade(p.roofColor, t.f);
    ctx.fill();
    // Đường nếp mảnh để thấy mái gấp nếp.
    ctx.strokeStyle = shade(p.roofColor, t.f * 0.9);
    ctx.lineWidth = line * 0.6;
    ctx.stroke();
  }
  poly(ctx, o.map((q) => S(q, z)));
  ctx.strokeStyle = 'rgba(60,30,20,0.6)';
  ctx.lineWidth = line;
  ctx.stroke();
}

function pitched(ctx: CanvasRenderingContext2D, g: Geo, S: SFn, line: number) {
  const { p } = g;
  let [A, B, C, D] = g.c;
  // Nóc chạy dọc cạnh dài.
  if (Math.hypot(B[0] - A[0], B[1] - A[1]) < Math.hypot(C[0] - B[0], C[1] - B[1])) [A, B, C, D] = [B, C, D, A];
  const mid = (u: Pt, v: Pt): Pt => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
  let R1 = mid(D, A);
  let R2 = mid(B, C);
  if (p.roof === 'hip') {
    const len = Math.hypot(R2[0] - R1[0], R2[1] - R1[1]);
    const short = Math.hypot(D[0] - A[0], D[1] - A[1]);
    const k = Math.min(0.45, (short * 0.5) / len);
    const r1 = R1;
    R1 = [r1[0] + (R2[0] - r1[0]) * k, r1[1] + (R2[1] - r1[1]) * k];
    R2 = [R2[0] + (r1[0] - R2[0]) * k, R2[1] + (r1[1] - R2[1]) * k];
  }
  const z = g.z1;
  const zr = z + roofRise(p);
  const cx = (A[0] + C[0]) / 2;
  const cy = (A[1] + C[1]) / 2;
  const lit = (p1: Pt, p2: Pt) => {
    const mx = (p1[0] + p2[0]) / 2 - cx;
    const my = (p1[1] + p2[1]) / 2 - cy;
    const d = Math.hypot(mx, my) || 1;
    return 0.86 + 0.16 * ((my - mx) / d);
  };
  const dep = (...q: Pt[]) => q.reduce((s, r) => s + r[0] + r[1], 0) / q.length;
  const faces = [
    { pts: [S(A, z), S(B, z), S(R2, zr), S(R1, zr)], depth: dep(A, B), f: lit(A, B), gable: false },
    { pts: [S(C, z), S(D, z), S(R1, zr), S(R2, zr)], depth: dep(C, D), f: lit(C, D), gable: false },
    { pts: [S(B, z), S(C, z), S(R2, zr)], depth: dep(B, C), f: lit(B, C), gable: p.roof === 'gable' },
    { pts: [S(D, z), S(A, z), S(R1, zr)], depth: dep(D, A), f: lit(D, A), gable: p.roof === 'gable' },
  ].sort((u, v) => u.depth - v.depth);
  for (const fc of faces) {
    poly(ctx, fc.pts);
    ctx.fillStyle = fc.gable ? shade(p.wall, fc.f * 0.97) : shade(p.roofColor, fc.f);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,20,0.6)';
    ctx.lineWidth = line;
    ctx.stroke();
  }
  const r1 = S(R1, zr);
  const r2 = S(R2, zr);
  ctx.beginPath();
  ctx.moveTo(r1[0], r1[1]);
  ctx.lineTo(r2[0], r2[1]);
  ctx.strokeStyle = 'rgba(255,240,220,0.7)';
  ctx.lineWidth = line * 1.4;
  ctx.stroke();
}

/** Khối nào nằm dưới điểm màn hình (để chọn bằng chuột). Trả id khối trên cùng. */
export function pickPart(lm: Landmark, V: View, sx: number, sy: number): string | null {
  const gs = order(geos(lm, V));
  for (let i = gs.length - 1; i >= 0; i--) {
    const g = gs[i];
    const S = (q: Pt, z: number) => V.screen(q[0], q[1], z);
    const pts: Pt[] = [];
    for (const q of g.c) pts.push(S(q, g.z0));
    for (const q of g.c) pts.push(S(q, g.z1 + (g.p.roof === 'gable' || g.p.roof === 'hip' ? roofRise(g.p) : 0)));
    if (inHull(sx, sy, pts)) return g.p.id;
  }
  return null;
}

function inHull(x: number, y: number, pts: Pt[]): boolean {
  // Bao lồi của 8 đỉnh hình hộp trên màn hình.
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop();
    up.push(p[i]);
  }
  const h = lo.slice(0, -1).concat(up.slice(0, -1));
  for (let i = 0; i < h.length; i++) {
    const a = h[i];
    const b = h[(i + 1) % h.length];
    if (cross(a, b, [x, y]) < 0) return false;
  }
  return true;
}
