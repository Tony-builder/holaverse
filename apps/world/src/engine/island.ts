/**
 * Vẽ một khu như hòn đảo nổi kiểu game: trời và mây phía sau, vách đất nhiều lớp
 * dưới mép đảo (chỉ các mặt quay về phía người xem), mặt đất cắt theo viền đảo.
 *
 * Mọi hình được dựng sẵn một lần trong "toạ độ iso" (px ở zoom 1, chưa dịch camera)
 * nên mỗi khung hình chỉ cần đặt một phép biến đổi rồi tô vài Path2D.
 */
import { K } from '../world/kinds';
import { hash01, type WorldModel } from '../world/model';
import { ISLAND } from '../theme/palette';
import type { Camera } from './camera';
import { KX, KY, KZ } from './iso';

interface Cloud {
  x: number;
  y: number;
  z: number;
  r: number;
  puffs: [number, number, number][];
}

/** Lớp vách theo độ sâu: [đỉnh, đáy] tính bằng phần của độ sâu vách (âm = mét cố định). */
const BANDS: { top: number; bot: number; color: string }[] = [
  { top: -1.8, bot: 0.36, color: ISLAND.soil },
  { top: 0.36, bot: 0.68, color: ISLAND.soilDark },
  { top: 0.68, bot: 1, color: ISLAND.rock },
];
const SHADES = [1.06, 0.95, 0.84, 0.74];

export class IslandPainter {
  /** Viền đảo theo mét (dùng để cắt mặt đất). */
  readonly outline: Path2D;
  private faces: { path: Path2D; color: string }[] = [];
  private lip: { path: Path2D; color: string }[] = [];
  private rimLine = new Path2D();
  private clouds: Cloud[] = [];
  readonly depth: number;
  /** Hộp bao (toạ độ iso, zoom 1) của cả đảo kể cả vách, để camera vừa khung. */
  readonly isoBox: { x0: number; y0: number; x1: number; y1: number };

  constructor(readonly world: WorldModel, readonly poly: number[]) {
    const n = poly.length / 2;
    this.outline = new Path2D();
    for (let i = 0; i < n; i++) {
      if (i) this.outline.lineTo(poly[i * 2], poly[i * 2 + 1]);
      else this.outline.moveTo(poly[0], poly[1]);
    }
    this.outline.closePath();

    // Độ sâu vách: dày hơn ở giữa cạnh trước, có mũi nhọn lởm chởm ở đáy.
    const size = Math.max(world.width, world.height);
    this.depth = Math.max(28, Math.min(70, size * 0.03));
    // Đáy vách: lượn chậm theo chu vi, thêm vài mũi đá nhọn thõng xuống.
    const D: number[] = [];
    const spikes: { c: number; w: number; a: number }[] = [];
    for (let k = 0; k < Math.round(n / 9); k++) {
      spikes.push({ c: hash01(k, 1, 911) * n, w: 3 + hash01(k, 2, 912) * 7, a: 0.15 + hash01(k, 3, 913) * 0.45 });
    }
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      let f = 1 + 0.16 * Math.sin(t * 3 + 1.3) + 0.1 * Math.sin(t * 8 + 0.4) + 0.05 * Math.sin(t * 19 + 2.1);
      for (const sp of spikes) {
        let d = Math.abs(i - sp.c);
        d = Math.min(d, n - d);
        if (d < sp.w) f += sp.a * (1 - d / sp.w);
      }
      D.push(this.depth * f);
    }

    const iso = (x: number, y: number, z = 0): [number, number] => [(x - y) * KX, (x + y) * KY - z * KZ];
    const bandPaths = BANDS.map(() => SHADES.map(() => new Path2D()));
    const lipPaths = new Map<string, Path2D>();
    const cell = world.cell;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = poly[i * 2];
      const ay = poly[i * 2 + 1];
      const bx = poly[j * 2];
      const by = poly[j * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-6) continue;
      // Đa giác đi theo chiều kim đồng hồ (y xuống): pháp tuyến ngoài = (dy, −dx).
      const nx = (by - ay) / len;
      const ny = -(bx - ax) / len;
      if (nx + ny <= 0.02) continue;
      const shade = Math.min(SHADES.length - 1, Math.max(0, Math.round(((nx - ny) * 0.5 + 0.5) * (SHADES.length - 1))));
      const quad = (path: Path2D, za0: number, za1: number, zb0: number, zb1: number) => {
        const p0 = iso(ax, ay, -za0);
        const p1 = iso(bx, by, -zb0);
        const p2 = iso(bx, by, -zb1);
        const p3 = iso(ax, ay, -za1);
        path.moveTo(p0[0], p0[1]);
        path.lineTo(p1[0], p1[1]);
        path.lineTo(p2[0], p2[1]);
        path.lineTo(p3[0], p3[1]);
        path.closePath();
      };
      const at = (f: number, d: number) => (f < 0 ? -f : f * d);
      BANDS.forEach((b, k) => quad(bandPaths[k][shade], at(b.top, D[i]), at(b.bot, D[i]) + 0.05, at(b.top, D[j]), at(b.bot, D[j]) + 0.05));
      // Mép trên theo loại đất ở mép: cỏ xanh, nước trong, đất cát.
      const mx = (ax + bx) / 2 - nx * 4;
      const my = (ay + by) / 2 - ny * 4;
      const kind = world.kindAtCell(Math.floor(mx / cell), Math.floor(my / cell));
      const lip = kind === K.water ? ISLAND.water : kind === K.bare || kind === K.plaza || kind === K.parking ? ISLAND.sand : kind === K.forest ? ISLAND.forest : ISLAND.grass;
      const depthLip = kind === K.water ? 4.5 : 1.8;
      const key = `${lip}|${shade}`;
      if (!lipPaths.has(key)) lipPaths.set(key, new Path2D());
      quad(lipPaths.get(key)!, 0, depthLip + 0.05, 0, depthLip + 0.05);
      const r0 = iso(ax, ay, -1.8);
      const r1 = iso(bx, by, -1.8);
      this.rimLine.moveTo(r0[0], r0[1]);
      this.rimLine.lineTo(r1[0], r1[1]);
    }
    BANDS.forEach((b, k) =>
      SHADES.forEach((f, s) => this.faces.push({ path: bandPaths[k][s], color: shadeHex(b.color, f) })),
    );
    for (const [key, path] of lipPaths) {
      const [color, s] = key.split('|');
      this.lip.push({ path, color: shadeHex(color, SHADES[Number(s)]) });
    }

    // Hộp bao iso.
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const [px, py] = iso(poly[i * 2], poly[i * 2 + 1]);
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py + D[i] * KZ);
    }
    this.isoBox = { x0, y0, x1, y1 };

    // Mây trôi bên dưới và quanh đảo.
    const W = world.width;
    const H = world.height;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + hash01(i, 1, 501) * 0.4;
      const ring = 0.62 + hash01(i, 2, 502) * 0.25;
      const r = Math.max(W, H) * (0.05 + hash01(i, 3, 503) * 0.05);
      const puffs: [number, number, number][] = [];
      const m = 4 + Math.floor(hash01(i, 4, 504) * 3);
      for (let k = 0; k < m; k++) {
        const u = (k / (m - 1) - 0.5) * 2;
        puffs.push([u * r * 1.1, -Math.abs(Math.cos(u * 1.3)) * r * 0.35 - hash01(i, k, 505) * r * 0.2, r * (0.45 + 0.35 * (1 - Math.abs(u)) + hash01(i, k, 506) * 0.15)]);
      }
      this.clouds.push({ x: W / 2 + Math.cos(a) * W * ring, y: H / 2 + Math.sin(a) * H * ring, z: -this.depth * (2.5 + hash01(i, 5, 507) * 3), r, puffs });
    }
    this.clouds.sort((p, q) => p.x + p.y - (q.x + q.y));
  }

  /** Trời: dải màu dọc theo màn hình. */
  drawSky(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, ISLAND.skyTop);
    g.addColorStop(0.55, ISLAND.skyMid);
    g.addColorStop(1, ISLAND.skyBottom);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  private isoMatrix(cam: Camera): [number, number, number, number, number, number] {
    const [, , , , e, f] = cam.groundMatrix();
    const s = cam.zoom * cam.dpr;
    return [s, 0, 0, s, e, f];
  }

  /** Mây và vách đất (vẽ trước mặt đất). */
  drawUnder(ctx: CanvasRenderingContext2D, cam: Camera) {
    ctx.setTransform(...this.isoMatrix(cam));
    for (const c of this.clouds) this.drawCloud(ctx, c);
    for (const f of this.faces) {
      ctx.fillStyle = f.color;
      ctx.fill(f.path);
    }
    ctx.strokeStyle = ISLAND.strata;
    ctx.lineWidth = 1.2 / cam.zoom;
    ctx.stroke(this.rimLine);
    for (const f of this.lip) {
      ctx.fillStyle = f.color;
      ctx.fill(f.path);
    }
  }

  private drawCloud(ctx: CanvasRenderingContext2D, c: Cloud) {
    const cx = (c.x - c.y) * KX;
    const cy = (c.x + c.y) * KY - c.z * KZ;
    ctx.fillStyle = ISLAND.cloudShade;
    ctx.beginPath();
    for (const [dx, dy, r] of c.puffs) {
      ctx.moveTo(cx + dx * KX + r * KX, cy + dy * KY + r * 0.25 * KY);
      ctx.ellipse(cx + dx * KX, cy + dy * KY + r * 0.25 * KY, r * KX, r * KX * 0.62, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = ISLAND.cloud;
    ctx.beginPath();
    for (const [dx, dy, r] of c.puffs) {
      ctx.moveTo(cx + dx * KX + r * KX, cy + dy * KY);
      ctx.ellipse(cx + dx * KX, cy + dy * KY, r * KX, r * KX * 0.62, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  /** Cắt vùng vẽ theo mặt đảo (gọi trong save/restore). */
  clip(ctx: CanvasRenderingContext2D, cam: Camera) {
    ctx.setTransform(...cam.groundMatrix());
    ctx.clip(this.outline);
  }

  /** Viền mảnh quanh mặt đảo cho rõ khối. */
  drawRim(ctx: CanvasRenderingContext2D, cam: Camera) {
    ctx.setTransform(...cam.groundMatrix());
    ctx.strokeStyle = ISLAND.edge;
    ctx.lineWidth = Math.max(0.6, 1.6 / (cam.zoom * cam.dpr * KX));
    ctx.stroke(this.outline);
  }

  /** Zoom để cả đảo vừa khung nhìn. */
  fitZoom(cam: Camera, margin = 0.9): number {
    const b = this.isoBox;
    return Math.min((cam.width * margin) / (b.x1 - b.x0), (cam.height * margin) / (b.y1 - b.y0));
  }

  /** Tâm (mét) để cả đảo kể cả vách nằm giữa màn hình. */
  fitCenter(): [number, number] {
    const b = this.isoBox;
    const ix = (b.x0 + b.x1) / 2;
    const iy = (b.y0 + b.y1) / 2;
    const a = ix / KX;
    const c = iy / KY;
    return [(a + c) / 2, (c - a) / 2];
  }
}

function shadeHex(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}
