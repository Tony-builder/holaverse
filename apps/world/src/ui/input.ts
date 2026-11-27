/**
 * Điều khiển camera bằng chuột, cảm ứng và bàn phím.
 * Kéo để di chuyển, cuộn hoặc chụm hai ngón để zoom, chạm để chọn.
 * Khi một công cụ sửa đang bật, thao tác kéo chuyển cho công cụ đó
 * (giữ Space hoặc dùng hai ngón để vẫn kéo bản đồ).
 */
import type { Renderer } from '../engine/renderer';
import { lifetime } from './lifetime';

export interface ToolHandler {
  /** Trả về true nếu công cụ nhận thao tác này (thay vì kéo bản đồ). */
  down(sx: number, sy: number, e: PointerEvent): boolean;
  move(sx: number, sy: number, e: PointerEvent): void;
  up(sx: number, sy: number, e: PointerEvent): void;
  hover?(sx: number, sy: number): void;
}

export class Input {
  tool: ToolHandler | null = null;
  onTap?: (sx: number, sy: number) => void;
  onHover?: (sx: number, sy: number) => void;
  onCameraMove?: () => void;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragging = false;
  private toolActive = false;
  private moved = 0;
  private last = { x: 0, y: 0, t: 0 };
  private vel = { x: 0, y: 0 };
  private pinch = 0;
  private space = false;
  private inertiaRaf = 0;

  constructor(private el: HTMLElement, private r: Renderer) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    el.addEventListener('dblclick', (e) => {
      if (this.tool) return;
      this.r.cam.flyTo(...this.r.cam.toWorld(e.offsetX, e.offsetY), this.r.cam.zoom * 2, 450);
      this.r.invalidate();
    });
    window.addEventListener('keydown', (e) => this.key(e, true), { signal: lifetime() });
    window.addEventListener('keyup', (e) => this.key(e, false), { signal: lifetime() });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.style.touchAction = 'none';
  }

  private pos(e: PointerEvent) {
    const rect = this.el.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private down(e: PointerEvent) {
    this.el.setPointerCapture(e.pointerId);
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    cancelAnimationFrame(this.inertiaRaf);
    if (this.pointers.size === 2) {
      // Chụm hai ngón: huỷ thao tác công cụ, chuyển sang zoom.
      if (this.toolActive) this.tool?.up(p.x, p.y, e);
      this.toolActive = false;
      const [a, b] = [...this.pointers.values()];
      this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      this.dragging = true;
      return;
    }
    this.moved = 0;
    this.last = { x: p.x, y: p.y, t: performance.now() };
    this.vel = { x: 0, y: 0 };
    if (this.tool && !this.space && e.button === 0 && this.tool.down(p.x, p.y, e)) {
      this.toolActive = true;
      return;
    }
    this.dragging = true;
  }

  private move(e: PointerEvent) {
    const p = this.pos(e);
    if (!this.pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') {
        this.tool?.hover?.(p.x, p.y);
        this.onHover?.(p.x, p.y);
      }
      return;
    }
    const prev = this.pointers.get(e.pointerId)!;
    this.pointers.set(e.pointerId, p);
    if (this.toolActive) {
      this.tool?.move(p.x, p.y, e);
      return;
    }
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      if (this.pinch > 0) this.r.cam.zoomAt(cx, cy, d / this.pinch);
      this.r.cam.panBy((p.x - prev.x) / 2, (p.y - prev.y) / 2);
      this.pinch = d;
      this.changed();
      return;
    }
    if (!this.dragging) return;
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    this.moved += Math.abs(dx) + Math.abs(dy);
    this.r.cam.panBy(dx, dy);
    const now = performance.now();
    const dt = Math.max(1, now - this.last.t);
    this.vel = { x: (dx / dt) * 16, y: (dy / dt) * 16 };
    this.last = { x: p.x, y: p.y, t: now };
    this.changed();
  }

  private up(e: PointerEvent) {
    const p = this.pos(e);
    const had = this.pointers.delete(e.pointerId);
    if (!had) return;
    if (this.toolActive) {
      this.toolActive = false;
      this.tool?.up(p.x, p.y, e);
      return;
    }
    if (this.pointers.size > 0) return;
    this.pinch = 0;
    const wasDrag = this.dragging;
    this.dragging = false;
    if (wasDrag && this.moved < 6) {
      this.onTap?.(p.x, p.y);
      return;
    }
    // Quán tính khi thả tay.
    if (performance.now() - this.last.t < 60 && Math.hypot(this.vel.x, this.vel.y) > 1) {
      const step = () => {
        this.vel.x *= 0.9;
        this.vel.y *= 0.9;
        this.r.cam.panBy(this.vel.x, this.vel.y);
        this.changed();
        if (Math.hypot(this.vel.x, this.vel.y) > 0.3) this.inertiaRaf = requestAnimationFrame(step);
      };
      this.inertiaRaf = requestAnimationFrame(step);
    }
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const rect = this.el.getBoundingClientRect();
    const k = e.ctrlKey ? 0.012 : 0.0018;
    const f = Math.exp(-e.deltaY * k);
    this.r.cam.zoomAt(e.clientX - rect.left, e.clientY - rect.top, f);
    this.changed();
  }

  private key(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.code === 'Space') {
      this.space = down;
      return;
    }
    if (!down) return;
    const cam = this.r.cam;
    const step = 80;
    switch (e.key) {
      case 'ArrowLeft': case 'a': cam.panBy(step, 0); break;
      case 'ArrowRight': case 'd': cam.panBy(-step, 0); break;
      case 'ArrowUp': case 'w': cam.panBy(0, step); break;
      case 'ArrowDown': case 's': cam.panBy(0, -step); break;
      case '+': case '=': cam.zoomAt(cam.width / 2, cam.height / 2, 1.25); break;
      case '-': case '_': cam.zoomAt(cam.width / 2, cam.height / 2, 0.8); break;
      default: return;
    }
    this.changed();
  }

  private changed() {
    this.r.invalidate();
    this.onCameraMove?.();
  }
}
