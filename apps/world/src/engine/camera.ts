import { KX, KY, KZ, isoToWorld } from './iso';

export const MIN_ZOOM = 0.045;
export const MAX_ZOOM = 2.2;

/**
 * Camera: tâm màn hình nhìn vào điểm (x, y) trên mặt đất, với mức zoom.
 * Kích thước tính theo px CSS; dpr để vẽ nét trên màn hình retina.
 */
export class Camera {
  x = 0;
  y = 0;
  zoom = 0.5;
  width = 1;
  height = 1;
  dpr = 1;
  /** Giới hạn thế giới (mét). */
  boundsW = 1;
  boundsH = 1;
  /** Cho tâm camera ra ngoài mép bản đồ tối đa chừng này mét. */
  margin = 200;
  minZoom = MIN_ZOOM;
  maxZoom = MAX_ZOOM;

  private anim: { fromX: number; fromY: number; fromZ: number; toX: number; toY: number; toZ: number; t0: number; dur: number } | null = null;

  resize(w: number, h: number, dpr: number) {
    this.width = w;
    this.height = h;
    this.dpr = dpr;
  }

  /** px CSS trên màn hình từ toạ độ thế giới. */
  toScreen(x: number, y: number, z = 0): [number, number] {
    const s = this.zoom;
    return [
      ((x - y) - (this.x - this.y)) * KX * s + this.width / 2,
      ((x + y) - (this.x + this.y)) * KY * s - z * KZ * s + this.height / 2,
    ];
  }

  /** Điểm trên mặt đất dưới vị trí màn hình (px CSS). */
  toWorld(sx: number, sy: number): [number, number] {
    const s = this.zoom;
    const ix = (sx - this.width / 2) / s + (this.x - this.y) * KX;
    const iy = (sy - this.height / 2) / s + (this.x + this.y) * KY;
    return isoToWorld(ix, iy);
  }

  /**
   * Ma trận affine (đã nhân dpr) biến mét mặt đất → px thiết bị,
   * dùng với ctx.setTransform để vẽ ảnh nền phẳng thành isometric.
   */
  groundMatrix(): [number, number, number, number, number, number] {
    const s = this.zoom * this.dpr;
    const a = KX * s;
    const b = KY * s;
    const c = -KX * s;
    const d = KY * s;
    const e = this.width * this.dpr / 2 - ((this.x - this.y) * KX) * s;
    const f = this.height * this.dpr / 2 - ((this.x + this.y) * KY) * s;
    return [a, b, c, d, e, f];
  }

  /** Hình chữ nhật (mét) bao phần mặt đất đang thấy, có nới thêm `pad` mét. */
  visibleRect(pad = 0): { x0: number; y0: number; x1: number; y1: number } {
    const pts = [
      this.toWorld(0, 0),
      this.toWorld(this.width, 0),
      this.toWorld(0, this.height),
      this.toWorld(this.width, this.height),
    ];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }

  /** Mật độ px thiết bị trên 1 m mặt đất (theo trục x). */
  pxPerMeter(): number {
    return Math.hypot(KX, KY) * this.zoom * this.dpr;
  }

  panBy(dxPx: number, dyPx: number) {
    const s = this.zoom;
    const a = dxPx / (KX * s); // Δ(x − y)
    const b = dyPx / (KY * s); // Δ(x + y)
    this.x -= (a + b) / 2;
    this.y -= (b - a) / 2;
    this.anim = null;
    this.clamp();
  }

  /** Zoom giữ nguyên điểm dưới con trỏ. */
  zoomAt(sx: number, sy: number, factor: number) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    const [nx, ny] = this.toWorld(sx, sy);
    this.x += wx - nx;
    this.y += wy - ny;
    this.anim = null;
    this.clamp();
  }

  clamp() {
    this.x = Math.max(-this.margin, Math.min(this.boundsW + this.margin, this.x));
    this.y = Math.max(-this.margin, Math.min(this.boundsH + this.margin, this.y));
  }

  flyTo(x: number, y: number, zoom = this.zoom, dur = 900) {
    this.anim = { fromX: this.x, fromY: this.y, fromZ: this.zoom, toX: x, toY: y, toZ: Math.max(this.minZoom, Math.min(this.maxZoom, zoom)), t0: performance.now(), dur };
  }

  /** Cập nhật hoạt cảnh; trả về true nếu camera vừa đổi. */
  tick(now: number): boolean {
    const a = this.anim;
    if (!a) return false;
    const t = Math.min(1, (now - a.t0) / a.dur);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    // Zoom theo thang log cho mượt; khi bay xa thì lùi ra rồi tiến vào.
    const dist = Math.hypot(a.toX - a.fromX, a.toY - a.fromY);
    const lz0 = Math.log(a.fromZ);
    const lz1 = Math.log(a.toZ);
    const dip = Math.min(1.6, dist / 2500);
    const lz = lz0 + (lz1 - lz0) * e - dip * Math.sin(Math.PI * e);
    this.zoom = Math.exp(lz);
    this.x = a.fromX + (a.toX - a.fromX) * e;
    this.y = a.fromY + (a.toY - a.fromY) * e;
    if (t >= 1) this.anim = null;
    return true;
  }

  get animating(): boolean {
    return this.anim !== null;
  }
}
