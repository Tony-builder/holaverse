/**
 * Khung BẢN ĐỒ: thế giới Hòa Lạc (lớp nền) làm nền, công trình lớp 2 vẽ lên
 * đúng chỗ để căn vị trí và hướng. Toà OSM bị thay thì ẩn đi.
 * Mọi thứ chỉ nằm trong Xưởng; thế giới chính không bị đụng tới.
 */
import { Renderer, type DrawnObject, type ExtraLayer } from '../../world/src/engine/renderer';
import type { Camera } from '../../world/src/engine/camera';
import { Input, type ToolHandler } from '../../world/src/ui/input';
import { WorldModel } from '../../world/src/world/model';
import type { Building } from '../../world/src/world/types';
import { KZ } from '../../world/src/engine/iso';
import { drawLandmark, isoView, pickPart, type View } from '../../world/src/landmarks/render';
import { landmarkBBox, landmarkTop, partCorners } from '../../world/src/landmarks/geometry';
import type { Landmark } from '../../world/src/landmarks/types';

export type MapPick = { kind: 'landmark'; id: string; part: string | null } | { kind: 'building'; b: Building } | null;

export class MapView implements ExtraLayer {
  readonly r: Renderer;
  readonly input: Input;
  landmarks: Landmark[] = [];
  selectedId: string | null = null;
  selectedPart: string | null = null;
  /** Đang bật công cụ dời công trình. */
  private moving = false;
  private tool: ToolHandler;
  /** Toà OSM đang được chọn (chưa có công trình). */
  pickedBuilding: Building | null = null;
  onPick?: (p: MapPick) => void;
  onMove?: (lm: Landmark, done: boolean) => void;
  private drag: { lm: Landmark; x: number; y: number; sx: number; sy: number; moved: number } | null = null;

  constructor(readonly canvas: HTMLCanvasElement, readonly world: WorldModel) {
    this.r = new Renderer(canvas, world);
    this.r.extraLayers.push(this);
    this.input = new Input(canvas, this.r);
    this.input.onTap = (sx, sy) => this.tap(sx, sy);
    this.r.groundOverlays.push((ctx, cam) => this.drawFootprints(ctx, cam));
    this.r.topOverlays.push((ctx, cam) => this.drawPins(ctx, cam));
    this.tool = {
      down: (sx, sy) => this.down(sx, sy),
      move: (sx, sy) => this.dragMove(sx, sy),
      up: (sx, sy) => this.dragEnd(sx, sy),
    };
  }

  get isMoving(): boolean {
    return this.moving;
  }

  /** Bật/tắt công cụ dời: kéo công trình đang chọn để đổi vị trí. */
  setMoving(on: boolean) {
    this.moving = on;
    this.input.tool = on ? this.tool : null;
    this.canvas.classList.toggle('tool', on);
  }

  get selected(): Landmark | undefined {
    return this.landmarks.find((l) => l.id === this.selectedId);
  }

  setLandmarks(list: Landmark[]) {
    this.landmarks = list;
    const hide = new Set<string>();
    for (const l of list) for (const id of l.replaces) hide.add(id);
    this.r.hidden = hide;
    this.r.invalidate();
  }

  /** Bay tới công trình. */
  focus(lm: Landmark, zoom = 1.1) {
    const bb = landmarkBBox(lm);
    this.r.cam.flyTo((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, zoom, 700);
    this.r.invalidate();
  }

  // ---------- Lớp vẽ thêm ----------
  private devView(cam: Camera): View {
    return isoView(cam.x, cam.y, 0, cam.zoom * cam.dpr, (cam.width * cam.dpr) / 2, (cam.height * cam.dpr) / 2);
  }

  private cssView(cam: Camera): View {
    return isoView(cam.x, cam.y, 0, cam.zoom, cam.width / 2, cam.height / 2);
  }

  collect(cam: Camera): DrawnObject[] {
    const out: DrawnObject[] = [];
    const dev = this.devView(cam);
    const css = this.cssView(cam);
    for (const lm of this.landmarks) {
      const bb = landmarkBBox(lm);
      const top = landmarkTop(lm);
      const a = cam.toScreen(bb.x0, bb.y1);
      const b = cam.toScreen(bb.x1, bb.y0);
      const c = cam.toScreen(bb.x0, bb.y0);
      const d = cam.toScreen(bb.x1, bb.y1);
      const sel = lm.id === this.selectedId;
      out.push({
        kind: 'extra',
        id: lm.id,
        x0: bb.x0,
        y0: bb.y0,
        x1: bb.x1,
        y1: bb.y1,
        sx0: Math.min(a[0], b[0]),
        sx1: Math.max(a[0], b[0]),
        sy0: c[1] - top * KZ * cam.zoom - 6,
        sy1: d[1] + 2,
        big: true,
        draw: (ctx) => drawLandmark(ctx, lm, dev, { selected: sel ? this.selectedPart : null }),
        hit: (sx, sy) => pickPart(lm, css, sx, sy) !== null,
      });
    }
    return out;
  }

  /** Viền chân công trình đang chọn và chân toà OSM đang chọn, trên mặt đất. */
  private drawFootprints(ctx: CanvasRenderingContext2D, cam: Camera) {
    const lm = this.selected;
    ctx.lineJoin = 'round';
    if (lm) {
      ctx.fillStyle = 'rgba(255,216,74,0.25)';
      ctx.strokeStyle = '#ffd84a';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      for (const p of lm.parts) {
        if (p.z > 0.5) continue;
        const c = partCorners(lm, p).map(([x, y]) => cam.toScreen(x, y));
        ctx.beginPath();
        c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Chân toà OSM được thay (viền đỏ) để so.
      ctx.strokeStyle = 'rgba(217,72,59,0.95)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      for (const id of lm.replaces) {
        const b = this.world.getBuilding(id);
        if (!b) continue;
        ctx.beginPath();
        for (let i = 0; i < b.p.length; i += 2) {
          const [x, y] = cam.toScreen(b.p[i], b.p[i + 1]);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    const pb = this.pickedBuilding;
    if (pb) {
      ctx.beginPath();
      for (let i = 0; i < pb.p.length; i += 2) {
        const [x, y] = cam.toScreen(pb.p[i], pb.p[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(87,184,255,0.3)';
      ctx.fill();
      ctx.strokeStyle = '#1f6fb8';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  /** Ghim tên công trình (khi zoom xa thì chỉ còn ghim). */
  private drawPins(ctx: CanvasRenderingContext2D, cam: Camera) {
    const far = cam.pxPerMeter() < 2;
    ctx.font = '800 12px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lm of this.landmarks) {
      const sel = lm.id === this.selectedId;
      if (!far && !sel) continue;
      const top = landmarkTop(lm);
      const [x, y0] = cam.toScreen(lm.origin.x, lm.origin.y, far ? 0 : top + 4);
      const y = y0 - 6;
      const w = ctx.measureText(lm.name).width + 16;
      ctx.fillStyle = sel ? '#ffd84a' : 'rgba(255,248,230,0.95)';
      ctx.strokeStyle = '#2b2118';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 22, w, 20, 8);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 2.5);
      ctx.lineTo(x + 5, y - 2.5);
      ctx.lineTo(x, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2b2118';
      ctx.fillText(lm.name, x, y - 11.5);
    }
  }

  // ---------- Chọn, dời ----------
  private pickAt(sx: number, sy: number): MapPick {
    const css = this.cssView(this.r.cam);
    // Công trình trước (vẽ sau cùng → ưu tiên).
    for (let i = this.landmarks.length - 1; i >= 0; i--) {
      const lm = this.landmarks[i];
      const part = pickPart(lm, css, sx, sy);
      if (part) return { kind: 'landmark', id: lm.id, part };
    }
    const hit = this.r.pick(sx, sy);
    if (hit && 'kind' in hit && hit.kind === 'building' && hit.b && !WorldModel.isDecor(hit.id)) return { kind: 'building', b: hit.b };
    return null;
  }

  private tap(sx: number, sy: number) {
    const p = this.pickAt(sx, sy);
    this.onPick?.(p);
  }

  private down(sx: number, sy: number): boolean {
    if (!this.moving) return false;
    const lm = this.selected;
    if (!lm) return false;
    const p = this.pickAt(sx, sy);
    if (p?.kind !== 'landmark' || p.id !== lm.id) return false;
    const [x, y] = this.r.cam.toWorld(sx, sy);
    this.drag = { lm: structuredClone(lm), x, y, sx, sy, moved: 0 };
    return true;
  }

  private dragMove(sx: number, sy: number) {
    const d = this.drag;
    if (!d) return;
    d.moved = Math.max(d.moved, Math.abs(sx - d.sx) + Math.abs(sy - d.sy));
    if (d.moved < 4) return;
    const [x, y] = this.r.cam.toWorld(sx, sy);
    const next = structuredClone(d.lm);
    next.origin.x = Math.round((d.lm.origin.x + x - d.x) * 2) / 2;
    next.origin.y = Math.round((d.lm.origin.y + y - d.y) * 2) / 2;
    this.onMove?.(next, false);
  }

  private dragEnd(sx: number, sy: number) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.moved < 4) {
      this.tap(sx, sy);
      return;
    }
    const cur = this.selected;
    if (cur) this.onMove?.(cur, true);
  }
}
