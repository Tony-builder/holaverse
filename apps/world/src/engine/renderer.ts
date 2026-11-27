/**
 * Ghép một khung hình: trời/nền ngoài bản đồ → lớp nền (mảnh đã vẽ sẵn) →
 * cây và nhà (sắp theo chiều sâu) → lớp phủ (chọn, công cụ sửa) → nhãn.
 * Chỉ vẽ lại khi có thay đổi (camera, dữ liệu, hoạt cảnh).
 */
import type { WorldModel, Tree } from '../world/model';
import type { Building } from '../world/types';
import { bbox, pointInPolygon } from '../world/geom';
import { SKY, UI } from '../theme/palette';
import { Camera } from './camera';
import { KX, KY, KZ } from './iso';
import { LEVELS, pickLevel } from './levels';
import { GroundTiles } from './tiles';
import { SpriteCache } from './sprites';
import { treeSprite, TREE_HEIGHT, TREE_RADIUS } from './trees';
import { buildingSprite, topHeight } from './buildings';
import { depthOrder, type DepthItem } from './depth';
import { drawLabels, type PlacedLabel } from './labels';
import { IslandPainter } from './island';

export interface DrawnObject extends DepthItem {
  kind: 'building' | 'tree' | 'extra';
  id: string;
  b?: Building;
  t?: Tree;
  /** Vật thể của lớp ngoài (ví dụ công trình lớp 2): tự vẽ và tự kiểm tra bấm trúng. */
  draw?: (ctx: CanvasRenderingContext2D) => void;
  hit?: (sx: number, sy: number) => boolean;
}

/**
 * Lớp vật thể thêm vào (chưa phải dữ liệu của thế giới chính), ví dụ Xưởng
 * công trình vẽ lớp 2 lên bản đồ để căn vị trí. Thế giới chính hiện chưa dùng.
 */
export interface ExtraLayer {
  collect(cam: Camera, level: number): DrawnObject[];
}

export type Overlay = (ctx: CanvasRenderingContext2D, cam: Camera) => void;

export class Renderer {
  readonly cam = new Camera();
  readonly ctx: CanvasRenderingContext2D;
  readonly tiles: GroundTiles;
  private sprites = new SpriteCache(2500);
  private dirty = true;
  private raf = 0;
  /** Đối tượng đã vẽ ở khung trước, theo thứ tự vẽ (để chọn bằng chuột). */
  drawn: DrawnObject[] = [];
  labels: PlacedLabel[] = [];
  level = 0;
  selected: { kind: 'building' | 'tree' | 'place' | 'road'; id: string } | null = null;
  hover: { kind: 'building' | 'tree'; id: string } | null = null;
  /** Lớp phủ vẽ dưới cây/nhà (ở mặt đất) và trên cùng. */
  groundOverlays: Overlay[] = [];
  topOverlays: Overlay[] = [];
  showLabels = true;
  /** Lớp vật thể thêm vào, vẽ chung thứ tự sâu với cây và nhà. */
  extraLayers: ExtraLayer[] = [];
  /** Độ đậm của nhà và cây của thế giới (giảm để làm nền mờ). */
  worldAlpha = 1;
  /** id toà nhà không vẽ (ví dụ đã có công trình lớp 2 thay chỗ). */
  hidden = new Set<string>();
  /** Số cây tối đa vẽ dạng sprite trong một khung; quá thì tỉa bớt. */
  treeBudget = 5000;
  stats = { ms: 0, trees: 0, buildings: 0, level: 0, pending: 0 };
  /** Khu dạng đảo nổi (có viền đảo trong world.json); null là bản đồ chữ nhật như cũ. */
  readonly island: IslandPainter | null;
  onFrame?: () => void;
  private buildingRev = new Map<string, number>();

  constructor(readonly canvas: HTMLCanvasElement, readonly world: WorldModel) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.tiles = new GroundTiles(world);
    this.cam.boundsW = world.width;
    this.cam.boundsH = world.height;
    const isl = world.meta.island;
    this.island = isl && isl.length >= 6 ? new IslandPainter(world, isl) : null;
    if (this.island) this.cam.margin = Math.min(200, Math.max(world.width, world.height) * 0.08);
    world.onChange((changes) => {
      for (const c of changes) {
        if (c.kind === 'buildings') {
          for (const b of world.buildingIndex.query(c.rect)) this.buildingRev.set(b.id, (this.buildingRev.get(b.id) ?? 0) + 1);
          // Nhà vừa xoá: tăng rev theo id không còn trong chỉ mục là vô hại.
        }
      }
      this.invalidate();
    });
    if (/Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) this.treeBudget = 2500;
  }

  invalidate() {
    this.dirty = true;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cam.resize(w, h, dpr);
    if (this.island) this.cam.minZoom = Math.max(0.02, this.island.fitZoom(this.cam, 0.95) * 0.85);
    this.dirty = true;
  }

  start() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const moved = this.cam.tick(now);
      if (moved || this.dirty || this.tiles.pending > 0 || this.selected) this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  frame(now = performance.now()) {
    const t0 = performance.now();
    this.dirty = false;
    const { ctx, cam } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const isl = this.island;
    if (isl) {
      // Đảo nổi: trời, mây, vách đất, rồi mặt đất cắt theo viền đảo.
      isl.drawSky(ctx, W, H);
      isl.drawUnder(ctx, cam);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = SKY.outside;
      ctx.fillRect(0, 0, W, H);
      // Viền rừng tối quanh bản đồ cho cảm giác "làng" như game.
      const [a, b, c, d, e, f] = cam.groundMatrix();
      ctx.setTransform(a, b, c, d, e, f);
      ctx.fillStyle = '#356b3b';
      ctx.fillRect(-400, -400, this.world.width + 800, this.world.height + 800);
      ctx.fillStyle = '#2b5a33';
      ctx.fillRect(-60, -60, this.world.width + 120, this.world.height + 120);
    }

    this.level = pickLevel(cam.pxPerMeter());
    if (isl) {
      ctx.save();
      isl.clip(ctx, cam);
    }
    this.tiles.draw(ctx, cam, this.level);
    if (isl) {
      ctx.restore();
      isl.drawRim(ctx, cam);
    }

    // Lớp phủ mặt đất.
    for (const o of this.groundOverlays) {
      ctx.save();
      ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      o(ctx, cam);
      ctx.restore();
    }

    this.drawObjects(now);

    for (const o of this.topOverlays) {
      ctx.save();
      ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      o(ctx, cam);
      ctx.restore();
    }
    const selPlace = this.selected?.kind === 'place' ? this.selected.id : undefined;
    this.labels = this.showLabels ? drawLabels(ctx, cam, this.world, selPlace) : [];
    this.sprites.tick();
    this.stats = { ms: performance.now() - t0, trees: this.stats.trees, buildings: this.stats.buildings, level: this.level, pending: this.tiles.pending };
    this.onFrame?.();
  }

  private drawObjects(now: number) {
    const { ctx, cam, world } = this;
    const L = LEVELS[this.level];
    this.drawn = [];
    if (!L.liveBuildings) {
      this.stats.trees = 0;
      this.stats.buildings = 0;
      return;
    }
    const s = cam.zoom;
    const zd = cam.zoom * cam.dpr;
    const vr = cam.visibleRect(8);
    // Nhà cao ở phía nam/đông màn hình vẫn nhô lên trong khung: nới vùng tìm.
    const q = { x0: vr.x0, y0: vr.y0, x1: vr.x1 + 50, y1: vr.y1 + 50 };
    const items: DrawnObject[] = [];
    const vis = (it: DrawnObject) => it.sx1 >= 0 && it.sy1 >= 0 && it.sx0 <= cam.width && it.sy0 <= cam.height;

    for (const bld of world.buildingIndex.query(q)) {
      if (this.hidden.has(bld.id)) continue;
      const bb = bbox(bld.p);
      const top = topHeight(bld);
      let sx0 = Infinity;
      let sy0 = Infinity;
      let sx1 = -Infinity;
      let sy1 = -Infinity;
      for (let i = 0; i < bld.p.length; i += 2) {
        const [x, y] = cam.toScreen(bld.p[i], bld.p[i + 1]);
        sx0 = Math.min(sx0, x);
        sx1 = Math.max(sx1, x);
        sy1 = Math.max(sy1, y);
        sy0 = Math.min(sy0, y - top * KZ * s);
      }
      const it: DrawnObject = { kind: 'building', id: bld.id, b: bld, x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1, sx0, sy0, sx1, sy1, big: true };
      if (vis(it)) items.push(it);
    }

    let treeCount = 0;
    {
      const cell = world.cell;
      const c0 = Math.max(0, Math.floor(vr.x0 / cell));
      const c1 = Math.min(world.cols - 1, Math.floor((vr.x1 + 10) / cell));
      const r0 = Math.max(0, Math.floor(vr.y0 / cell));
      const r1 = Math.min(world.rows - 1, Math.floor((vr.y1 + 10) / cell));
      const trees: Tree[] = [];
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          // Bỏ nhanh ô ngoài màn hình (vùng nhìn là hình thoi trong hệ mét).
          const [sx, sy] = cam.toScreen((c + 0.5) * cell, (r + 0.5) * cell);
          if (sx < -40 || sx > cam.width + 40 || sy < -10 || sy > cam.height + 90) continue;
          const d = world.decorAt(c, r);
          if (d) {
            const bb = { x0: d.p[0], y0: d.p[1], x1: d.p[4], y1: d.p[5] };
            const top = topHeight(d) * KZ * s;
            const [ax] = cam.toScreen(bb.x0, bb.y1);
            const [bx] = cam.toScreen(bb.x1, bb.y0);
            const [, by] = cam.toScreen(bb.x1, bb.y1);
            items.push({ kind: 'building', id: d.id, b: d, ...bb, sx0: ax, sy0: by - (bb.x1 - bb.x0 + bb.y1 - bb.y0) * KY * s - top, sx1: bx, sy1: by, big: false });
          }
          if (L.liveTrees) world.treesInCell(c, r, trees);
        }
      }
      const keep = trees.length > this.treeBudget ? this.treeBudget / trees.length : 1;
      const grow = keep < 1 ? Math.min(1.5, 1 / Math.sqrt(keep)) : 1;
      for (const t of trees) {
        if (keep < 1 && !t.id.startsWith('t') && fract(t.x * 12.9898 + t.y * 78.233) > keep) continue;
        const [sx, sy] = cam.toScreen(t.x, t.y);
        const rad = TREE_RADIUS[t.v] * t.s * grow * 9 * s;
        const ht = TREE_HEIGHT[t.v] * t.s * grow * KZ * s;
        const it: DrawnObject = {
          kind: 'tree', id: t.id, t: grow !== 1 ? { ...t, s: t.s * grow } : t,
          x0: t.x - 0.6, y0: t.y - 0.6, x1: t.x + 0.6, y1: t.y + 0.6,
          sx0: sx - rad, sy0: sy - ht, sx1: sx + rad, sy1: sy + 4, big: false,
        };
        items.push(it);
        treeCount++;
      }
    }

    for (const layer of this.extraLayers) {
      for (const it of layer.collect(cam, this.level)) if (vis(it)) items.push(it);
    }

    const order = depthOrder(items);
    const sel = this.selected;
    const pulse = 0.55 + 0.45 * Math.sin(now / 180);
    for (const i of order) {
      const it = items[i];
      if (it.kind === 'extra') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        it.draw?.(ctx);
        this.drawn.push(it);
        continue;
      }
      ctx.globalAlpha = this.worldAlpha;
      if (it.kind === 'building') {
        const bld = it.b!;
        const sp = buildingSprite(this.sprites, bld, this.buildingRev.get(bld.id) ?? 0, zd);
        const k = zd / sp.scale;
        const [ax, ay] = cam.toScreen(sp.ox, sp.oy);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const isSel = sel?.kind === 'building' && sel.id === bld.id;
        const isHover = this.hover?.kind === 'building' && this.hover.id === bld.id;
        if (isSel || isHover) {
          ctx.shadowColor = isSel ? UI.select : 'rgba(255,255,255,0.9)';
          ctx.shadowBlur = (isSel ? 10 + 8 * pulse : 8) * cam.dpr;
        }
        ctx.drawImage(sp.cvs, ax * cam.dpr - sp.ax * k, ay * cam.dpr - sp.ay * k, sp.cvs.width * k, sp.cvs.height * k);
        if (isSel || isHover) {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
        }
      } else {
        const t = it.t!;
        const sp = treeSprite(this.sprites, t.v, t.s, zd);
        const k = zd / sp.scale;
        const [ax, ay] = cam.toScreen(t.x, t.y);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(sp.cvs, ax * cam.dpr - sp.ax * k, ay * cam.dpr - sp.ay * k, sp.cvs.width * k, sp.cvs.height * k);
      }
      this.drawn.push(it);
    }
    ctx.globalAlpha = 1;
    this.stats.trees = treeCount;
    this.stats.buildings = items.length - treeCount;
  }

  /** Tìm đối tượng dưới điểm màn hình (px CSS). */
  pick(sx: number, sy: number): DrawnObject | PlacedLabel | null {
    for (const l of this.labels) if (sx >= l.x0 && sx <= l.x1 && sy >= l.y0 && sy <= l.y1) return l;
    for (let i = this.drawn.length - 1; i >= 0; i--) {
      const it = this.drawn[i];
      if (sx < it.sx0 || sx > it.sx1 || sy < it.sy0 || sy > it.sy1) continue;
      if (it.kind === 'extra') {
        if (it.hit?.(sx, sy)) return it;
        continue;
      }
      if (it.kind === 'tree') {
        const t = it.t!;
        const [cx, cy] = this.cam.toScreen(t.x, t.y, TREE_HEIGHT[t.v] * t.s * 0.6);
        const r = TREE_RADIUS[t.v] * t.s * 9 * this.cam.zoom;
        if (Math.hypot(sx - cx, (sy - cy) * 0.8) <= r * 1.1) return it;
        continue;
      }
      if (this.hitBuilding(it.b!, sx, sy)) return it;
    }
    return null;
  }

  private hitBuilding(b: Building, sx: number, sy: number): boolean {
    const cam = this.cam;
    const h = topHeight(b);
    const ground: number[] = [];
    const roof: number[] = [];
    for (let i = 0; i < b.p.length; i += 2) {
      ground.push(...cam.toScreen(b.p[i], b.p[i + 1], 0));
      roof.push(...cam.toScreen(b.p[i], b.p[i + 1], h));
    }
    if (pointInPolygon(sx, sy, ground) || pointInPolygon(sx, sy, roof)) return true;
    // Các mặt tường.
    const n = b.p.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const quad = [ground[i * 2], ground[i * 2 + 1], ground[j * 2], ground[j * 2 + 1], roof[j * 2], roof[j * 2 + 1], roof[i * 2], roof[i * 2 + 1]];
      if (pointInPolygon(sx, sy, quad)) return true;
    }
    return false;
  }

  /** Vị trí màn hình của đỉnh toà nhà (để đặt nhãn tên khi chọn). */
  buildingTop(b: Building): [number, number] {
    const bb = bbox(b.p);
    return this.cam.toScreen((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, topHeight(b));
  }
}

function fract(v: number) {
  return v - Math.floor(v);
}

export { KX, KY };
