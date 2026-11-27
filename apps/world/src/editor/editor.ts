/**
 * Trình sửa bản đồ cho team: tô đất, vẽ đường, đặt nhà, trồng/dọn cây, xoá,
 * sửa thuộc tính. Mọi thay đổi vào "bản nháp" (tự lưu trên trình duyệt) và
 * xuất ra edits.json để đưa vào repo qua pull request.
 */
import type { App, Selection } from '../ui/app';
import { TYPE_NAME, ROAD_NAME } from '../ui/app';
import type { ToolHandler } from '../ui/input';
import type { Building, BuildingType, Place, Road, RoofStyle } from '../world/types';
import { KINDS, hexToRgb } from '../world/kinds';
import { GROUND } from '../theme/palette';
import { TREE_NAMES, TREE_VARIANTS, WorldModel, type Tree, type TreeV } from '../world/model';
import { bbox, centroid, distToPolyline, length, round1 } from '../world/geom';
import { countEdits, newId, parseEdits, type EditsFile } from '../world/edits';
import { decodeTerrainImage } from '../world/load';
import { KX } from '../engine/iso';
import type { DrawnObject } from '../engine/renderer';
import { h, sheet, pickFile } from '../ui/dom';
import { saveFile } from '../platform/claude';
import { TeamSync } from './team';
import { lifetime } from '../ui/lifetime';
import { History } from './history';
import { BUILDING_PRESETS, ROAD_PRESETS, ROOF_SWATCHES, WALL_SWATCHES, heightFor, rectFootprint } from './presets';

export type ToolName = 'select' | 'paint' | 'road' | 'building' | 'tree' | 'erase';

const TOOLS: { key: ToolName; icon: string; name: string; tip: string }[] = [
  { key: 'select', icon: '👆', name: 'Chọn', tip: 'Chọn để sửa thuộc tính; kéo nhà để dời chỗ' },
  { key: 'paint', icon: '🖌️', name: 'Tô đất', tip: 'Kéo để tô loại đất. Alt+bấm để hút màu' },
  { key: 'road', icon: '🛣️', name: 'Vẽ đường', tip: 'Bấm từng điểm, bấm đúp hoặc Enter để xong, Esc để huỷ' },
  { key: 'building', icon: '🏠', name: 'Đặt nhà', tip: 'Bấm để đặt. R để xoay. Tự bám theo đường gần nhất' },
  { key: 'tree', icon: '🌳', name: 'Cây', tip: 'Bấm để trồng; chế độ Dọn: kéo để dọn cây và nhà minh hoạ tự sinh' },
  { key: 'erase', icon: '🧹', name: 'Xoá', tip: 'Bấm vào nhà, đường, cây hoặc địa danh để xoá' },
];

const PAINT_KINDS = KINDS.filter((k) => k.id !== 0);

export class Editor {
  on = false;
  tool: ToolName = 'select';
  mainButton?: HTMLButtonElement;
  readonly history = new History();
  private ui: HTMLElement[] = [];
  private drawer = h('div', { class: 'ed-drawer' });
  private props: HTMLElement | null = null;
  private countEl = h('span', { class: 'count' });
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private toolBtns = new Map<ToolName, HTMLButtonElement>();
  private saveTimer = 0;
  readonly team: TeamSync;
  private teamEl = h('span', { class: 'count team' });

  // Trạng thái công cụ.
  paintKind = 1;
  brush = 3;
  roadPreset = 2;
  buildingPreset = 0;
  rotation = 0;
  autoAlign = true;
  treeVariant: TreeV = 0;
  treeMode: 'plant' | 'clear' = 'plant';
  private roadPts: number[] = [];
  private cursor: [number, number] | null = null;
  private stroke: { olds: Map<number, number>; news: Map<number, number>; last: [number, number] | null } | null = null;
  private clearStroke: { cells: Map<number, boolean> } | null = null;
  private moving: { id: string; start: [number, number]; orig: Building } | null = null;

  constructor(private app: App) {
    this.team = new TeamSync(app.world, (e) => {
      this.world.loadDraft(e);
      this.app.toast(`Đã mở bản nháp của bạn từ thiết bị khác (${countEdits(e).toLocaleString('vi-VN')} thay đổi)`);
    });
    this.team.onStatus = () => this.refreshBar();
    this.history.onChange = () => {
      this.refreshBar();
      this.scheduleSave();
    };
    app.r.groundOverlays.push((ctx) => this.drawOverlay(ctx));
    window.addEventListener('keydown', (e) => this.key(e), { signal: lifetime() });
  }

  /** Dọn khi đổi khu. */
  dispose() {
    clearTimeout(this.saveTimer);
    this.team.dispose();
  }

  private get world() {
    return this.app.world;
  }
  private get r() {
    return this.app.r;
  }

  // ---------- Bật / tắt ----------
  toggle(force?: boolean) {
    const next = force ?? !this.on;
    if (next === this.on) return;
    this.on = next;
    this.app.setHudVisible(!next);
    if (this.mainButton) {
      this.mainButton.innerHTML = '';
      this.mainButton.append(h('div', {}, h('div', { class: 'e' }, next ? '✅' : '🛠️'), next ? 'Xong' : 'Sửa bản đồ'));
      this.mainButton.classList.toggle('green', next);
      this.mainButton.classList.toggle('gold', !next);
    }
    for (const el of this.ui) el.remove();
    this.ui = [];
    this.props?.remove();
    this.props = null;
    if (next) {
      this.buildUi();
      this.setTool(this.tool);
      let seen = true;
      try {
        seen = !!localStorage.getItem('holaverse:help-seen');
        localStorage.setItem('holaverse:help-seen', '1');
      } catch {
        seen = false;
      }
      if (!seen) this.openHelp();
    } else {
      this.app.input.tool = null;
      this.r.canvas.classList.remove('tool');
      this.roadPts = [];
      this.cursor = null;
      this.flushSave();
    }
    this.app.select(this.app.sel);
    this.r.invalidate();
  }

  private buildUi() {
    const tools = h('div', { class: 'ed-tools' });
    for (const t of TOOLS) {
      const b = h('button', { class: 'gbtn blue tool', title: t.tip, onclick: () => this.setTool(t.key) }, h('div', {}, t.icon, h('small', {}, t.name)));
      this.toolBtns.set(t.key, b);
      tools.append(b);
    }
    this.undoBtn = h('button', { class: 'gbtn ghost sm', title: 'Hoàn tác (Ctrl+Z)', onclick: () => this.undo() }, '↶ Hoàn tác');
    this.redoBtn = h('button', { class: 'gbtn ghost sm', title: 'Làm lại (Ctrl+Y)', onclick: () => this.redo() }, '↷ Làm lại');
    const bar = h('div', { class: 'ed-bar' },
      this.countEl,
      this.teamEl,
      this.undoBtn,
      this.redoBtn,
      h('button', { class: 'gbtn green sm', onclick: () => this.openExport() }, '💾 Lưu file'),
      h('button', { class: 'gbtn blue sm', onclick: () => this.importEdits() }, '📂 Mở file'),
      h('button', { class: 'gbtn ghost sm', onclick: () => this.openTerrainPng() }, '🖼️ Ảnh đất'),
      h('button', { class: 'gbtn ghost sm', onclick: () => this.openHelp() }, '❓'),
    );
    this.ui.push(tools, bar, this.drawer);
    this.app.root.append(tools, bar, this.drawer);
    this.refreshBar();
  }

  setTool(t: ToolName) {
    if (this.tool === 'road' && t !== 'road') this.roadPts = [];
    this.tool = t;
    for (const [k, b] of this.toolBtns) b.classList.toggle('on', k === t);
    this.app.input.tool = t === 'select' ? this.selectHandler() : this.handler();
    this.r.canvas.classList.toggle('tool', t !== 'select');
    this.renderDrawer();
    this.r.invalidate();
  }

  private refreshBar() {
    if (!this.on) return;
    const n = countEdits(this.world.exportDraft());
    this.countEl.textContent = n ? `🛠️ Bản nháp: ${n.toLocaleString('vi-VN')} thay đổi` : '🛠️ Chưa có thay đổi';
    const t = this.team.status || this.team.summary();
    this.teamEl.textContent = t;
    this.teamEl.style.display = t ? '' : 'none';
    if (this.undoBtn) this.undoBtn.disabled = !this.history.canUndo;
    if (this.redoBtn) this.redoBtn.disabled = !this.history.canRedo;
  }

  // ---------- Ngăn kéo tuỳ chọn ----------
  private renderDrawer() {
    this.drawer.innerHTML = '';
    const inner = h('div', { class: 'inner' });
    const tip = TOOLS.find((t) => t.key === this.tool)!;
    switch (this.tool) {
      case 'select':
        inner.append(h('h4', {}, '👆 Chọn'), h('span', { class: 'hint' }, tip.tip));
        break;
      case 'paint': {
        inner.append(h('h4', {}, 'Cỡ cọ'), this.seg([1, 3, 5, 9, 15], this.brush, (v) => (this.brush = v), (v) => `${v}`), h('div', { class: 'sep' }));
        for (const k of PAINT_KINDS) {
          const color = k.key === 'water' ? GROUND.water.base : GROUND[k.key]?.base ?? k.keyColor;
          inner.append(h('button', { class: `sw ${k.id === this.paintKind ? 'on' : ''}`, title: k.name, onclick: () => { this.paintKind = k.id; this.renderDrawer(); } }, h('i', { style: { background: color } }), k.name));
        }
        break;
      }
      case 'road': {
        ROAD_PRESETS.forEach((p, i) => {
          inner.append(h('button', { class: `sw ${i === this.roadPreset ? 'on' : ''}`, onclick: () => { this.roadPreset = i; this.renderDrawer(); } }, h('i', { style: { background: p.color, height: `${Math.max(6, p.w * 1.6)}px`, alignSelf: 'center' } }), `${p.name} · ${p.w} m`));
        });
        inner.append(h('div', { class: 'sep' }),
          h('button', { class: 'gbtn green sm', onclick: () => this.finishRoad() }, '✓ Xong đường'),
          h('button', { class: 'gbtn red sm', onclick: () => { this.roadPts = []; this.r.invalidate(); } }, '✕ Huỷ'));
        break;
      }
      case 'building': {
        BUILDING_PRESETS.forEach((p, i) => {
          inner.append(h('button', { class: `sw ${i === this.buildingPreset ? 'on' : ''}`, title: `${p.w} × ${p.d} m, ${p.l} tầng`, onclick: () => { this.buildingPreset = i; this.renderDrawer(); } }, h('span', { class: 'em' }, p.icon), p.name));
        });
        inner.append(h('div', { class: 'sep' }),
          h('button', { class: 'gbtn blue sm', title: 'Xoay (R)', onclick: () => this.rotate(15) }, `⟳ ${this.rotation}°`),
          h('button', { class: `gbtn sm ${this.autoAlign ? 'green' : 'ghost'}`, onclick: () => { this.autoAlign = !this.autoAlign; this.renderDrawer(); } }, this.autoAlign ? '🧲 Bám đường: bật' : '🧲 Bám đường: tắt'));
        break;
      }
      case 'tree': {
        inner.append(this.seg(['plant', 'clear'], this.treeMode, (v) => (this.treeMode = v as 'plant' | 'clear'), (v) => (v === 'plant' ? '🌱 Trồng' : '🪓 Dọn')), h('div', { class: 'sep' }));
        if (this.treeMode === 'plant') {
          for (let v = 0; v < TREE_VARIANTS; v++) {
            inner.append(h('button', { class: `sw ${v === this.treeVariant ? 'on' : ''}`, onclick: () => { this.treeVariant = v as TreeV; this.renderDrawer(); } }, h('span', { class: 'em' }, ['🌳', '🌲', '🎄', '🌴', '🍌', '🌿', '🍊'][v]), TREE_NAMES[v]));
          }
        } else {
          inner.append(h('h4', {}, 'Cỡ cọ'), this.seg([1, 3, 5, 9], this.brush, (v) => (this.brush = v), (v) => `${v}`), h('span', { class: 'hint' }, 'Kéo để dọn cây và nhà minh hoạ tự sinh trong vùng cọ'));
        }
        break;
      }
      case 'erase':
        inner.append(h('h4', {}, '🧹 Xoá'), h('span', { class: 'hint' }, tip.tip));
        break;
    }
    this.drawer.append(inner);
  }

  private seg<T extends string | number>(vals: T[], cur: T, set: (v: T) => void, label: (v: T) => string) {
    return h('div', { class: 'seg' }, ...vals.map((v) => h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); this.renderDrawer(); this.r.invalidate(); } }, label(v))));
  }

  // ---------- Bộ xử lý thao tác ----------
  private handler(): ToolHandler {
    return {
      down: (sx, sy, e) => this.down(sx, sy, e),
      move: (sx, sy) => this.dragMove(sx, sy),
      up: () => this.up(),
      hover: (sx, sy) => {
        this.cursor = this.r.cam.toWorld(sx, sy);
        this.r.invalidate();
      },
    };
  }

  private selectHandler(): ToolHandler {
    return {
      down: (sx, sy) => {
        const s = this.app.sel;
        if (s?.kind !== 'building') return false;
        const hit = this.r.pick(sx, sy);
        if (!hit || !('kind' in hit) || (hit as DrawnObject).id !== s.id) return false;
        const b = this.world.getBuilding(s.id);
        if (!b || WorldModel.isDecor(b.id)) return false;
        this.moving = { id: b.id, start: this.r.cam.toWorld(sx, sy), orig: b };
        return true;
      },
      move: (sx, sy) => {
        const m = this.moving;
        if (!m) return;
        const [x, y] = this.r.cam.toWorld(sx, sy);
        const dx = Math.round((x - m.start[0]) * 2) / 2;
        const dy = Math.round((y - m.start[1]) * 2) / 2;
        this.world.putBuilding({ ...m.orig, p: round1(m.orig.p.map((v, i) => v + (i % 2 ? dy : dx))) });
      },
      up: () => {
        const m = this.moving;
        this.moving = null;
        if (!m) return;
        const now = this.world.getBuilding(m.id)!;
        if (now === m.orig) return;
        this.history.push({ label: 'Dời nhà', undo: () => this.world.putBuilding(m.orig), redo: () => this.world.putBuilding(now) });
        this.renderProps();
      },
    };
  }

  /** Bấm (không kéo) khi đang sửa. Trả về true nếu trình sửa đã xử lý. */
  handleTap(sx: number, sy: number): boolean {
    if (this.tool === 'select') return false;
    // Các công cụ khác xử lý ngay ở down(); bấm ở đây là lúc đang giữ Space.
    void sx;
    void sy;
    return true;
  }

  private down(sx: number, sy: number, e: PointerEvent): boolean {
    const [x, y] = this.r.cam.toWorld(sx, sy);
    switch (this.tool) {
      case 'paint':
        if (e.altKey) {
          this.paintKind = this.world.kindAt(x, y) || 1;
          this.renderDrawer();
          return true;
        }
        this.stroke = { olds: new Map(), news: new Map(), last: null };
        this.paintAt(x, y);
        return true;
      case 'road': {
        const p = this.snapRoadPoint(x, y);
        const n = this.roadPts.length;
        if (n >= 2 && Math.hypot(this.roadPts[n - 2] - p[0], this.roadPts[n - 1] - p[1]) < 2.5) {
          this.finishRoad();
          return true;
        }
        this.roadPts.push(p[0], p[1]);
        this.r.invalidate();
        return true;
      }
      case 'building':
        this.placeBuilding(x, y);
        return true;
      case 'tree':
        if (this.treeMode === 'plant') {
          this.plantTree(x, y);
          return true;
        }
        this.clearStroke = { cells: new Map() };
        this.clearAt(x, y);
        return true;
      case 'erase':
        this.eraseAt(sx, sy);
        return true;
    }
    return false;
  }

  private dragMove(sx: number, sy: number) {
    const [x, y] = this.r.cam.toWorld(sx, sy);
    this.cursor = [x, y];
    if (this.stroke) this.paintAt(x, y);
    else if (this.clearStroke) this.clearAt(x, y);
  }

  private up() {
    if (this.stroke) {
      const s = this.stroke;
      this.stroke = null;
      if (s.news.size) {
        const olds = [...s.olds.entries()];
        const news = [...s.news.entries()];
        this.history.push({ label: 'Tô đất', undo: () => this.world.setCells(olds), redo: () => this.world.setCells(news) });
      }
    }
    if (this.clearStroke) {
      const c = this.clearStroke;
      this.clearStroke = null;
      const cells = [...c.cells.entries()];
      if (cells.length) {
        this.history.push({
          label: 'Dọn cây',
          undo: () => cells.forEach(([i, was]) => this.world.setTreeCleared(i, was)),
          redo: () => cells.forEach(([i]) => this.world.setTreeCleared(i, true)),
        });
      }
    }
  }

  private brushCells(x: number, y: number): number[] {
    const cell = this.world.cell;
    const c = Math.floor(x / cell);
    const r = Math.floor(y / cell);
    const half = Math.floor(this.brush / 2);
    const out: number[] = [];
    for (let dr = -half; dr <= half; dr++) {
      for (let dc = -half; dc <= half; dc++) {
        if (this.brush >= 5 && dr * dr + dc * dc > (half + 0.5) ** 2) continue;
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= this.world.cols || rr >= this.world.rows) continue;
        out.push(rr * this.world.cols + cc);
      }
    }
    return out;
  }

  private paintAt(x: number, y: number) {
    const s = this.stroke!;
    // Nội suy giữa hai lần di chuột để nét liền.
    const pts: [number, number][] = [];
    if (s.last) {
      const d = Math.hypot(x - s.last[0], y - s.last[1]);
      const n = Math.ceil(d / (this.world.cell * 0.7));
      for (let i = 1; i <= n; i++) pts.push([s.last[0] + ((x - s.last[0]) * i) / n, s.last[1] + ((y - s.last[1]) * i) / n]);
    } else pts.push([x, y]);
    s.last = [x, y];
    const changes: [number, number][] = [];
    for (const [px, py] of pts) {
      for (const idx of this.brushCells(px, py)) {
        if (s.news.has(idx)) continue;
        s.news.set(idx, this.paintKind);
        changes.push([idx, this.paintKind]);
      }
    }
    for (const [idx, old] of this.world.setCells(changes)) if (!s.olds.has(idx)) s.olds.set(idx, old);
    // Ô không đổi (đã đúng loại) thì bỏ khỏi danh sách "mới".
    for (const [idx] of changes) if (!s.olds.has(idx)) s.news.delete(idx);
  }

  private clearAt(x: number, y: number) {
    const c = this.clearStroke!;
    for (const idx of this.brushCells(x, y)) {
      if (c.cells.has(idx)) continue;
      c.cells.set(idx, this.world.setTreeCleared(idx, true));
    }
  }

  private snapRoadPoint(x: number, y: number): [number, number] {
    // Bám vào điểm đầu/cuối hoặc đỉnh của đường có sẵn trong 4 m.
    let best: [number, number] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    let bestD = 4;
    for (const rd of this.world.roadIndex.query({ x0: x - 6, y0: y - 6, x1: x + 6, y1: y + 6 })) {
      for (let i = 0; i < rd.p.length; i += 2) {
        const d = Math.hypot(rd.p[i] - x, rd.p[i + 1] - y);
        if (d < bestD) {
          bestD = d;
          best = [rd.p[i], rd.p[i + 1]];
        }
      }
    }
    return best;
  }

  finishRoad() {
    if (this.roadPts.length < 4) {
      this.roadPts = [];
      this.r.invalidate();
      return;
    }
    const p = ROAD_PRESETS[this.roadPreset];
    const road: Road = { id: newId(), c: p.c, w: p.w, p: round1(this.roadPts) };
    if (p.u) road.u = 1;
    this.roadPts = [];
    this.world.putRoad(road);
    this.history.push({ label: 'Vẽ đường', undo: () => this.world.deleteRoad(road.id), redo: () => this.world.putRoad(road) });
    this.app.toast(`Đã vẽ ${p.name.toLowerCase()} dài ${Math.round(length(road.p))} m`);
  }

  private alignAngle(x: number, y: number): number {
    if (!this.autoAlign) return this.rotation;
    let best: number | null = null;
    let bestD = 25;
    for (const rd of this.world.roadIndex.query({ x0: x - 25, y0: y - 25, x1: x + 25, y1: y + 25 })) {
      for (let i = 0; i + 3 < rd.p.length; i += 2) {
        const d = distToPolyline(x, y, rd.p.slice(i, i + 4));
        if (d < bestD) {
          bestD = d;
          best = (Math.atan2(rd.p[i + 3] - rd.p[i + 1], rd.p[i + 2] - rd.p[i]) * 180) / Math.PI;
        }
      }
    }
    return best === null ? this.rotation : best + this.rotation;
  }

  private ghostFootprint(x: number, y: number): number[] {
    const p = BUILDING_PRESETS[this.buildingPreset];
    const sx = Math.round(x * 2) / 2;
    const sy = Math.round(y * 2) / 2;
    return rectFootprint(sx, sy, p.w, p.d, this.alignAngle(x, y));
  }

  private placeBuilding(x: number, y: number) {
    const p = BUILDING_PRESETS[this.buildingPreset];
    const b: Building = { id: newId(), t: p.t, l: p.l, h: heightFor(p.t, p.l), p: this.ghostFootprint(x, y) };
    if (p.r) b.r = p.r;
    if (p.roof) b.roof = p.roof;
    if (p.wall) b.wall = p.wall;
    if (p.n) b.n = p.n;
    this.world.putBuilding(b);
    this.history.push({ label: 'Đặt nhà', undo: () => this.world.deleteBuilding(b.id), redo: () => this.world.putBuilding(b) });
  }

  private plantTree(x: number, y: number) {
    const t: Tree = { id: `t${Math.round(x * 10)},${Math.round(y * 10)}`, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, v: this.treeVariant, s: 1 };
    this.world.addTree(t);
    this.history.push({ label: 'Trồng cây', undo: () => this.world.removeTree(t.id), redo: () => this.world.addTree(t) });
  }

  private eraseAt(sx: number, sy: number) {
    const hit = this.r.pick(sx, sy);
    if (hit && 'kind' in hit) {
      const o = hit as DrawnObject;
      if (o.kind === 'building' && WorldModel.isDecor(o.id)) {
        this.clearDecor(o.id);
        return;
      }
      if (o.kind === 'building') {
        const old = this.world.deleteBuilding(o.id);
        if (old) this.history.push({ label: 'Xoá nhà', undo: () => this.world.putBuilding(old), redo: () => this.world.deleteBuilding(old.id) });
        return;
      }
      const t = o.t!;
      if (t.id.startsWith('t')) {
        const old = this.world.removeTree(t.id);
        if (old) this.history.push({ label: 'Xoá cây', undo: () => this.world.addTree(old), redo: () => this.world.removeTree(old.id) });
      } else {
        const idx = this.world.cellIndex(t.x, t.y);
        const was = this.world.setTreeCleared(idx, true);
        this.history.push({ label: 'Xoá cây', undo: () => this.world.setTreeCleared(idx, was), redo: () => this.world.setTreeCleared(idx, true) });
      }
      return;
    }
    if (hit) {
      const old = this.world.deletePlace(hit.id);
      if (old) this.history.push({ label: 'Xoá địa danh', undo: () => this.world.putPlace(old), redo: () => this.world.deletePlace(old.id) });
      return;
    }
    const [x, y] = this.r.cam.toWorld(sx, sy);
    let best: Road | null = null;
    let bestD = Infinity;
    for (const rd of this.world.roadIndex.query({ x0: x - 8, y0: y - 8, x1: x + 8, y1: y + 8 })) {
      const d = distToPolyline(x, y, rd.p) - rd.w / 2;
      if (d < bestD) {
        bestD = d;
        best = rd;
      }
    }
    if (best && bestD < Math.max(1.5, 10 / (this.r.cam.zoom * KX))) {
      const old = this.world.deleteRoad(best.id)!;
      this.history.push({ label: 'Xoá đường', undo: () => this.world.putRoad(old), redo: () => this.world.deleteRoad(old.id) });
    }
  }

  private rotate(deg: number) {
    this.rotation = (this.rotation + deg + 360) % 360;
    this.renderDrawer();
    this.r.invalidate();
  }

  undo() {
    const l = this.history.undo();
    if (l) this.app.toast(`Đã hoàn tác: ${l}`);
    this.renderProps();
  }

  redo() {
    const l = this.history.redo();
    if (l) this.app.toast(`Làm lại: ${l}`);
    this.renderProps();
  }

  private key(e: KeyboardEvent) {
    if (!this.on) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
    } else if (e.key === 'Enter' && this.tool === 'road') this.finishRoad();
    else if (e.key === 'Escape') {
      if (this.roadPts.length) this.roadPts = [];
      else this.app.select(null);
      this.r.invalidate();
    } else if ((e.key === 'r' || e.key === 'R') && this.tool === 'building') this.rotate(e.shiftKey ? -15 : 15);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && this.app.sel) this.deleteSelected();
    else {
      const n = Number(e.key);
      if (n >= 1 && n <= TOOLS.length && !mod) this.setTool(TOOLS[n - 1].key);
    }
  }

  // ---------- Lớp phủ: cọ, bóng nhà sắp đặt, đường đang vẽ ----------
  private drawOverlay(ctx: CanvasRenderingContext2D) {
    if (!this.on) return;
    const cam = this.r.cam;
    const P = (x: number, y: number) => cam.toScreen(x, y);
    const poly = (pts: number[]) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const [sx, sy] = P(pts[i], pts[i + 1]);
        if (i) ctx.lineTo(sx, sy);
        else ctx.moveTo(sx, sy);
      }
    };
    const cur = this.cursor;
    if ((this.tool === 'paint' || (this.tool === 'tree' && this.treeMode === 'clear')) && cur) {
      const cell = this.world.cell;
      ctx.fillStyle = this.tool === 'paint' ? hexA(GROUND[KINDS[this.paintKind].key]?.base ?? '#fff', 0.55) : 'rgba(255,90,60,0.35)';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      for (const idx of this.brushCells(cur[0], cur[1])) {
        const c = idx % this.world.cols;
        const r = (idx - c) / this.world.cols;
        poly([c * cell, r * cell, (c + 1) * cell, r * cell, (c + 1) * cell, (r + 1) * cell, c * cell, (r + 1) * cell]);
        ctx.closePath();
        ctx.fill();
      }
      const half = (this.brush / 2) * cell;
      const c0 = (Math.floor(cur[0] / cell) + 0.5) * cell;
      const r0 = (Math.floor(cur[1] / cell) + 0.5) * cell;
      poly([c0 - half, r0 - half, c0 + half, r0 - half, c0 + half, r0 + half, c0 - half, r0 + half]);
      ctx.closePath();
      ctx.stroke();
    }
    if (this.tool === 'building' && cur) {
      const fp = this.ghostFootprint(cur[0], cur[1]);
      const p = BUILDING_PRESETS[this.buildingPreset];
      poly(fp);
      ctx.closePath();
      ctx.fillStyle = 'rgba(126,217,87,0.45)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Khối mờ cho thấy chiều cao.
      const hpx = heightFor(p.t, p.l) * 7.2 * cam.zoom;
      ctx.save();
      ctx.translate(0, -hpx);
      poly(fp);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
    }
    if (this.tool === 'road' && (this.roadPts.length || cur)) {
      const pts = this.roadPts.slice();
      if (cur) pts.push(...this.snapRoadPoint(cur[0], cur[1]));
      const p = ROAD_PRESETS[this.roadPreset];
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      poly(pts);
      ctx.strokeStyle = 'rgba(43,33,24,0.8)';
      ctx.lineWidth = Math.max(4, (p.w + 1.4) * cam.zoom * KX);
      ctx.stroke();
      poly(pts);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(2.5, p.w * cam.zoom * KX);
      ctx.stroke();
      ctx.fillStyle = '#ffe14d';
      for (let i = 0; i < this.roadPts.length; i += 2) {
        const [sx, sy] = P(this.roadPts[i], this.roadPts[i + 1]);
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  // ---------- Thuộc tính đối tượng đang chọn ----------
  onSelect(s: Selection | null) {
    void s;
    this.renderProps();
  }

  private renderProps() {
    this.props?.remove();
    this.props = null;
    const s = this.app.sel;
    if (!this.on || !s) return;
    const panel = h('div', { class: 'props' });
    const field = (label: string, input: HTMLElement) => h('label', {}, label, input);
    if (s.kind === 'building' && WorldModel.isDecor(s.id)) {
      panel.append(
        h('h3', {}, 'Nhà dân (minh hoạ)'),
        h('div', { class: 'hint' }, 'Tự sinh cho làng chưa có nhà trên OpenStreetMap, giống cây tự mọc. Biến thành nhà thật để đặt tên (quán, nhà trọ…), đổi tầng, dời chỗ và lưu vào edits.json.'),
        h('button', { class: 'gbtn green sm', onclick: () => this.adoptDecor(s.id) }, '🏠 Biến thành nhà thật'),
        h('button', { class: 'gbtn red sm', onclick: () => this.deleteSelected() }, '🧹 Bỏ nhà này'),
      );
      this.props = panel;
      this.app.root.append(panel);
      return;
    }
    if (s.kind === 'building') {
      const b = this.world.getBuilding(s.id);
      if (!b) return;
      const update = (patch: Partial<Building>, label = 'Sửa nhà') => {
        const old = this.world.getBuilding(b.id)!;
        const next: Building = { ...old, ...patch };
        if (patch.l !== undefined && patch.h === undefined) next.h = heightFor(next.t, next.l);
        for (const k of Object.keys(next) as (keyof Building)[]) if (next[k] === undefined || next[k] === '') delete next[k];
        this.world.putBuilding(next);
        this.history.push({ label, undo: () => this.world.putBuilding(old), redo: () => this.world.putBuilding(next) });
        this.renderProps();
      };
      const name = h('input', { value: b.n ?? '', placeholder: 'Tên công trình' }) as HTMLInputElement;
      name.onchange = () => update({ n: name.value.trim() || undefined }, 'Đổi tên');
      const type = h('select', {}, ...Object.entries(TYPE_NAME).map(([k, v]) => h('option', { value: k, selected: k === b.t }, v))) as HTMLSelectElement;
      type.onchange = () => update({ t: type.value as BuildingType }, 'Đổi loại');
      const floors = h('input', { type: 'number', min: 1, max: 60, value: b.l }) as HTMLInputElement;
      floors.onchange = () => update({ l: Math.max(1, Math.min(60, Math.round(Number(floors.value) || 1))) }, 'Đổi số tầng');
      const roof = h('select', {}, ...[['', 'Tự chọn'], ['flat', 'Mái bằng'], ['gable', 'Mái dốc 2 mái'], ['hip', 'Mái dốc 4 mái']].map(([k, v]) => h('option', { value: k, selected: (b.r ?? '') === k }, v))) as HTMLSelectElement;
      roof.onchange = () => update({ r: (roof.value || undefined) as RoofStyle | undefined }, 'Đổi mái');
      const colors = (list: string[], cur: string | undefined, set: (c: string | undefined) => void) =>
        h('div', { class: 'colors' },
          h('button', { class: cur ? '' : 'on', title: 'Tự chọn', style: { background: 'repeating-linear-gradient(45deg,#fff 0 4px,#ddd 4px 8px)' }, onclick: () => set(undefined) }),
          ...list.map((c) => h('button', { class: c === cur ? 'on' : '', style: { background: c }, onclick: () => set(c) })));
      const bb = bbox(b.p);
      panel.append(
        h('h3', {}, b.n || TYPE_NAME[b.t]),
        h('div', { class: 'hint' }, `${(bb.x1 - bb.x0).toFixed(0)} × ${(bb.y1 - bb.y0).toFixed(0)} m · ${this.world.isFromOsm(b.id) ? 'từ OSM' : 'team thêm'}`),
        field('Tên', name),
        field('Loại', type),
        h('div', { class: 'two' }, field('Số tầng', floors), field('Kiểu mái', roof)),
        h('div', {}, 'Màu mái', colors(ROOF_SWATCHES, b.roof, (c) => update({ roof: c }, 'Đổi màu mái'))),
        h('div', {}, 'Màu tường', colors(WALL_SWATCHES, b.wall, (c) => update({ wall: c }, 'Đổi màu tường'))),
        h('div', { class: 'two' },
          h('button', { class: 'gbtn blue sm', onclick: () => update({ p: rotateFootprint(b.p, 90) }, 'Xoay nhà') }, '⟳ Xoay 90°'),
          h('button', { class: 'gbtn red sm', onclick: () => this.deleteSelected() }, '🗑️ Xoá')),
        h('div', { class: 'hint' }, 'Kéo nhà trên bản đồ để dời chỗ.'),
      );
    } else if (s.kind === 'road') {
      const rd = this.world.getRoad(s.id);
      if (!rd) return;
      const update = (patch: Partial<Road>, label = 'Sửa đường') => {
        const old = this.world.getRoad(rd.id)!;
        const next: Road = { ...old, ...patch };
        for (const k of Object.keys(next) as (keyof Road)[]) if (next[k] === undefined || next[k] === '') delete next[k];
        this.world.putRoad(next);
        this.history.push({ label, undo: () => this.world.putRoad(old), redo: () => this.world.putRoad(next) });
        this.renderProps();
      };
      const name = h('input', { value: rd.n ?? '', placeholder: 'Tên đường' }) as HTMLInputElement;
      name.onchange = () => update({ n: name.value.trim() || undefined }, 'Đổi tên đường');
      const cls = h('select', {}, ...Object.entries(ROAD_NAME).map(([k, v]) => h('option', { value: k, selected: k === rd.c }, v))) as HTMLSelectElement;
      cls.onchange = () => update({ c: cls.value as Road['c'] }, 'Đổi cấp đường');
      const width = h('input', { type: 'number', min: 1, max: 60, step: 0.5, value: rd.w }) as HTMLInputElement;
      width.onchange = () => update({ w: Math.max(1, Math.min(60, Number(width.value) || rd.w)) }, 'Đổi bề rộng');
      const dirt = h('input', { type: 'checkbox', checked: !!rd.u }) as HTMLInputElement;
      dirt.onchange = () => update({ u: dirt.checked ? 1 : undefined }, 'Đổi mặt đường');
      panel.append(
        h('h3', {}, rd.n || ROAD_NAME[rd.c]),
        h('div', { class: 'hint' }, `Dài ${Math.round(length(rd.p))} m · ${this.world.isFromOsm(rd.id) ? 'từ OSM' : 'team thêm'}`),
        field('Tên', name),
        h('div', { class: 'two' }, field('Cấp', cls), field('Rộng (m)', width)),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, dirt, 'Đường đất, chưa trải nhựa'),
        h('button', { class: 'gbtn red sm', onclick: () => this.deleteSelected() }, '🗑️ Xoá đường'),
      );
    } else if (s.kind === 'place') {
      const p = this.world.getPlace(s.id);
      if (!p) return;
      const name = h('input', { value: p.n }) as HTMLInputElement;
      name.onchange = () => {
        const old = this.world.getPlace(p.id)!;
        const next: Place = { ...old, n: name.value.trim() || old.n };
        this.world.putPlace(next);
        this.history.push({ label: 'Đổi tên địa danh', undo: () => this.world.putPlace(old), redo: () => this.world.putPlace(next) });
      };
      panel.append(h('h3', {}, p.n), field('Tên hiển thị', name), h('button', { class: 'gbtn red sm', onclick: () => this.deleteSelected() }, '🗑️ Xoá địa danh'));
    } else {
      panel.append(h('h3', {}, TREE_NAMES[s.v]), h('button', { class: 'gbtn red sm', onclick: () => this.deleteSelected() }, '🗑️ Xoá cây'));
    }
    this.props = panel;
    this.app.root.append(panel);
  }

  /** Bỏ nhà minh hoạ (và cây tự mọc) ở ô của nó. */
  private clearDecor(id: string) {
    const idx = Number(id.slice(1));
    const was = this.world.setTreeCleared(idx, true);
    this.history.push({ label: 'Bỏ nhà minh hoạ', undo: () => this.world.setTreeCleared(idx, was), redo: () => this.world.setTreeCleared(idx, true) });
  }

  /** Biến nhà minh hoạ thành nhà thật trong edits.json để đặt tên, sửa, dời. */
  private adoptDecor(id: string) {
    const d = this.world.getBuilding(id);
    if (!d) return;
    const idx = Number(id.slice(1));
    const real: Building = { ...d, id: newId() };
    const was = this.world.setTreeCleared(idx, true);
    this.world.putBuilding(real);
    this.history.push({
      label: 'Biến thành nhà thật',
      undo: () => {
        this.world.deleteBuilding(real.id);
        this.world.setTreeCleared(idx, was);
      },
      redo: () => {
        this.world.setTreeCleared(idx, true);
        this.world.putBuilding(real);
      },
    });
    this.app.select({ kind: 'building', id: real.id });
  }

  private deleteSelected() {
    const s = this.app.sel;
    if (!s) return;
    if (s.kind === 'building' && WorldModel.isDecor(s.id)) {
      this.clearDecor(s.id);
    } else if (s.kind === 'building') {
      const old = this.world.deleteBuilding(s.id);
      if (old) this.history.push({ label: 'Xoá nhà', undo: () => this.world.putBuilding(old), redo: () => this.world.deleteBuilding(old.id) });
    } else if (s.kind === 'road') {
      const old = this.world.deleteRoad(s.id);
      if (old) this.history.push({ label: 'Xoá đường', undo: () => this.world.putRoad(old), redo: () => this.world.deleteRoad(old.id) });
    } else if (s.kind === 'place') {
      const old = this.world.deletePlace(s.id);
      if (old) this.history.push({ label: 'Xoá địa danh', undo: () => this.world.putPlace(old), redo: () => this.world.deletePlace(old.id) });
    } else {
      if (s.id.startsWith('t')) {
        const old = this.world.removeTree(s.id);
        if (old) this.history.push({ label: 'Xoá cây', undo: () => this.world.addTree(old), redo: () => this.world.removeTree(old.id) });
      } else {
        const idx = this.world.cellIndex(s.x, s.y);
        const was = this.world.setTreeCleared(idx, true);
        this.history.push({ label: 'Xoá cây', undo: () => this.world.setTreeCleared(idx, was), redo: () => this.world.setTreeCleared(idx, true) });
      }
    }
    this.app.select(null);
  }

  // ---------- Lưu, xuất, nhập ----------
  private storageKey() {
    return `holaverse:${this.world.meta.id}:draft`;
  }

  private scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flushSave(), 600);
    this.team.schedulePush();
  }

  /** Lưu bản nháp vào máy và đẩy lên bản nháp chung ngay. */
  async flushAll() {
    this.flushSave();
    try {
      await Promise.race([this.team.flush(), new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* bản nháp vẫn còn trong máy */
    }
  }

  private flushSave() {
    clearTimeout(this.saveTimer);
    try {
      const d = this.world.exportDraft();
      if (countEdits(d)) localStorage.setItem(this.storageKey(), JSON.stringify(d));
      else localStorage.removeItem(this.storageKey());
    } catch (err) {
      console.warn('Không lưu được bản nháp', err);
    }
  }

  restoreDraft() {
    this.restoreLocal();
    void this.team.start();
  }

  private restoreLocal() {
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return;
      const d = parseEdits(JSON.parse(raw), this.world.meta.id);
      const n = countEdits(d);
      if (!n) return;
      this.world.loadDraft(d);
      this.app.toast(`Đã mở lại bản nháp của bạn (${n.toLocaleString('vi-VN')} thay đổi)`);
    } catch (err) {
      console.warn('Bản nháp hỏng, bỏ qua', err);
    }
  }

  private allEditsJson(): string {
    const e = this.world.exportAll();
    return JSON.stringify(e, null, 1).replace(/\n {2,}(-?[\d.]+)(,?)/g, ' $1$2').replace(/\[ (-?[\d.]+)/g, '[$1').replace(/(\d)\n \]/g, '$1]') + '\n';
  }

  openExport() {
    this.flushSave();
    const all = this.world.exportAll();
    const draft = this.world.exportDraft();
    const json = this.allEditsJson();
    const stat = (e: EditsFile) =>
      `${e.terrain.reduce((s, r) => s + r[2], 0).toLocaleString('vi-VN')} ô đất · ${e.buildings.add.length + Object.keys(e.buildings.update).length + e.buildings.remove.length} nhà · ${e.roads.add.length + Object.keys(e.roads.update).length + e.roads.remove.length} đường · ${e.trees.add.length + e.trees.clear.length} cây`;
    let close = () => {};
    close = sheet(this.app.root, 'Lưu thay đổi', [
      h('div', { class: 'note' }, h('b', {}, 'Bản nháp của bạn: '), stat(draft), h('br'), h('b', {}, 'Tổng sau khi gộp: '), stat(all)),
      h('div', {}, 'Bản nháp đã tự lưu trong trình duyệt này. Để cả team thấy, đưa file ', h('code', {}, 'edits.json'), ' vào repo:'),
      h('ol', { style: { margin: 0, paddingLeft: '20px', display: 'grid', gap: '4px' } },
        h('li', {}, 'Bấm "Tải edits.json".'),
        h('li', {}, 'Trên GitHub, mở ', h('code', {}, 'apps/world/public/worlds/hoalac/'), ', chọn ', h('b', {}, 'Add file → Upload files'), ', thả file vào (ghi đè file cũ).'),
        h('li', {}, 'Chọn "Create a new branch", đặt tên ', h('code', {}, 'feat/HV-xx-ten-viec'), ', mở pull request. Khi được duyệt và merge, mọi người tải lại trang là thấy.'),
      ),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'gbtn green', onclick: async () => { if (!(await saveFile('edits.json', json))) this.app.toast('Chưa lưu được file, dùng Chép JSON'); } }, '⬇️ Tải edits.json'),
        h('button', {
          class: 'gbtn blue',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(json);
              this.app.toast('Đã chép nội dung edits.json');
            } catch {
              this.app.toast('Trình duyệt chặn chép, hãy dùng Tải edits.json');
            }
          },
        }, '📋 Chép JSON'),
        this.confirmButton('🗑️ Bỏ bản nháp của tôi', '⚠️ Bấm lần nữa để bỏ', () => {
          this.world.resetDraft();
          this.history.clear();
          try {
            localStorage.removeItem(this.storageKey());
          } catch {
            /* không sao */
          }
          this.team.schedulePush();
          close();
          this.app.toast('Đã bỏ bản nháp');
        }),
      ),
      this.team.enabled ? this.teamPanel(() => close()) : null,
    ]);
  }

  /** Nút cần bấm hai lần để xác nhận (trong artifact không có hộp confirm). */
  private confirmButton(label: string, again: string, fn: () => void) {
    let armed = false;
    const b = h('button', { class: 'gbtn red' }, label) as HTMLButtonElement;
    b.onclick = () => {
      if (!armed) {
        armed = true;
        b.textContent = again;
        setTimeout(() => {
          armed = false;
          b.textContent = label;
        }, 4000);
        return;
      }
      fn();
    };
    return b;
  }

  private teamPanel(close: () => void) {
    const rows = this.team.members.filter((m) => m.n > 0);
    return h('div', { class: 'note' },
      h('b', {}, '👥 Bản nháp chung trong Claude'),
      h('div', {}, 'Mọi người mở link này đều thấy chỉnh sửa của nhau. Khi đã đưa edits.json vào repo, dọn bản nháp chung để bắt đầu đợt mới.'),
      h('ul', { style: { margin: '6px 0', paddingLeft: '18px' } }, ...(rows.length ? rows.map((m) => h('li', {}, `${this.team.nameOf(m.id)}: ${m.n.toLocaleString('vi-VN')} thay đổi · ${new Date(m.at).toLocaleString('vi-VN')}`)) : [h('li', {}, 'Chưa có ai')])),
      this.team.canTidy
        ? this.confirmButton('🧹 Dọn bản nháp chung', '⚠️ Bấm lần nữa để dọn', async () => {
            const ok = await this.team.clearAll();
            if (ok) {
              this.world.setShared(null);
              this.world.resetDraft();
              this.history.clear();
              close();
              this.app.toast('Đã dọn bản nháp chung');
            } else this.app.toast('Chưa dọn được, thử lại sau');
          })
        : null,
    );
  }

  async importEdits() {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const e = parseEdits(JSON.parse(await f.text()), this.world.meta.id);
      this.world.loadAll(e);
      this.history.clear();
      this.flushSave();
      this.app.toast(`Đã mở ${f.name}: ${countEdits(e).toLocaleString('vi-VN')} thay đổi`);
    } catch (err) {
      this.app.toast(`Không mở được file: ${(err as Error).message}`);
    }
  }

  private openTerrainPng() {
    const close = sheet(this.app.root, 'Sửa đất bằng ảnh', [
      h('div', {}, 'Tải ảnh đất hiện tại (mỗi điểm ảnh là một ô 5 m), tô lại bằng Photoshop hay Aseprite với đúng các màu dưới đây, rồi mở lại. Chỗ nào khác sẽ thành thay đổi trong bản nháp.'),
      h('div', { class: 'note' }, 'Tắt khử răng cưa (dùng Pencil, không dùng Brush mềm). Màu lệch sẽ tự lấy màu gần nhất.'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, ...PAINT_KINDS.map((k) => h('span', { class: 'sw', style: { width: '96px' } }, h('i', { style: { background: k.keyColor } }), `${k.name} ${k.keyColor}`))),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'gbtn green', onclick: () => this.exportTerrainPng() }, '⬇️ Tải ảnh đất'),
        h('button', {
          class: 'gbtn blue',
          onclick: async () => {
            close();
            await this.importTerrainPng();
          },
        }, '📂 Mở ảnh đã sửa'),
      ),
    ]);
  }

  private exportTerrainPng() {
    const { cols, rows } = this.world;
    const cvs = document.createElement('canvas');
    cvs.width = cols;
    cvs.height = rows;
    const ctx = cvs.getContext('2d')!;
    const img = ctx.createImageData(cols, rows);
    const rgb = KINDS.map((k) => hexToRgb(k.keyColor));
    const t = this.world.terrain;
    for (let i = 0; i < t.length; i++) {
      const c = rgb[t[i]];
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    cvs.toBlob((b) => b && void saveFile(`dat-${this.world.meta.id}.png`, b, 'image/png'), 'image/png');
  }

  private async importTerrainPng() {
    const f = await pickFile('image/png');
    if (!f) return;
    const bmp = await createImageBitmap(f);
    if (bmp.width !== this.world.cols || bmp.height !== this.world.rows) {
      this.app.toast(`Ảnh phải đúng ${this.world.cols} × ${this.world.rows} px (ảnh này ${bmp.width} × ${bmp.height}).`);
      return;
    }
    const next = decodeTerrainImage(bmp, this.world.cols, this.world.rows);
    const changes: [number, number][] = [];
    const t = this.world.terrain;
    for (let i = 0; i < next.length; i++) if (next[i] !== t[i] && next[i] !== 0) changes.push([i, next[i]]);
    if (!changes.length) {
      this.app.toast('Ảnh không có chỗ nào khác');
      return;
    }
    const olds = this.world.setCells(changes);
    this.history.push({ label: 'Nhập ảnh đất', undo: () => this.world.setCells(olds), redo: () => this.world.setCells(changes) });
    this.app.toast(`Đã nhập ${changes.length.toLocaleString('vi-VN')} ô đất`);
  }

  openHelp() {
    sheet(this.app.root, 'Hướng dẫn sửa bản đồ', [
      h('div', {}, 'Lớp nền lấy từ OpenStreetMap và ảnh vệ tinh. Bạn sửa ở đây, thay đổi nằm trong ', h('b', {}, 'bản nháp'), ' riêng, không đụng vào dữ liệu gốc.'),
      h('dl', { class: 'kv' },
        ...TOOLS.flatMap((t, i) => [h('dt', {}, `${t.icon} ${t.name} (${i + 1})`), h('dd', {}, t.tip)]),
        h('dt', {}, '↶ Hoàn tác'), h('dd', {}, 'Ctrl+Z, làm lại Ctrl+Y'),
        h('dt', {}, 'Kéo bản đồ'), h('dd', {}, 'Giữ Space rồi kéo, hoặc dùng hai ngón tay'),
        h('dt', {}, '💾 Lưu file'), h('dd', {}, 'Tải edits.json để đưa vào repo qua pull request'),
      ),
      h('div', { class: 'note' }, 'Bản nháp tự lưu trên trình duyệt này. Đổi máy hoặc xoá dữ liệu trình duyệt là mất, nên nhớ Lưu file khi xong việc.'),
    ]);
  }
}

function rotateFootprint(p: number[], deg: number): number[] {
  const [cx, cy] = centroid(p);
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i] - cx;
    const y = p[i + 1] - cy;
    out.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return round1(out);
}

function hexA(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
