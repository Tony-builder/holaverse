/**
 * Xưởng công trình: giao diện dựng lớp 2 (công trình chi tiết).
 *
 *   ┌ thanh trên: Dựng | Bản đồ · trạng thái lưu · hoàn tác · xuất / nhập ┐
 *   │ danh sách công trình │ khung vẽ (dựng 4 hướng / bản đồ) │ thuộc tính │
 *
 * Dữ liệu ở LandmarkStore (kho chung của team khi chạy trong Claude).
 * Không có gì ở đây ghi vào thế giới chính.
 */
import { h, sheet, toast, pickFile } from '../../world/src/ui/dom';
import { capability, saveFile } from '../../world/src/platform/claude';
import type { WorldModel } from '../../world/src/world/model';
import type { Building } from '../../world/src/world/types';
import { minRect, landmarkBBox } from '../../world/src/landmarks/geometry';
import {
  FACADES,
  ROOFS,
  SHAPES,
  STATUS_NAME,
  defaultPart,
  newPartId,
  parseLandmarksFile,
  type Facade,
  type Landmark,
  type LandmarkStatus,
  type Part,
  type Roof,
  type Shape,
} from '../../world/src/landmarks/types';
import { ModelView } from './model-view';
import { MapView, type MapPick } from './map-view';
import { History } from './history';
import type { LandmarkStore } from './store';

/* eslint-disable @typescript-eslint/no-explicit-any */
const FLOOR = 3.6;
const SEED_URL = 'worlds/hoalac/layers/landmarks.json';
const FPT_CENTER = { x: 6239, y: 4028 };
const autoH = (floors: number) => Math.round((floors * FLOOR + 0.8) * 10) / 10;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Tên hiển thị của các cụm công trình. */
const CLUSTER_NAME: Record<string, string> = { fpt: 'ĐH FPT', vnu: 'ĐHQG Hà Nội', khac: 'Khác' };

const SWATCH = {
  wall: ['#f6f5ef', '#fbf7ee', '#fff3e0', '#e9e4d8', '#c9ced3', '#6b7178', '#5b6168', '#d9b48a'],
  trim: ['#ff7a1a', '#ff8a3d', '#e8574a', '#3f9be0', '#3fae5a', '#3fb3a8', '#8a6be0', '#f2b705'],
  roof: ['#dfe4e8', '#c9ced3', '#b9c4cc', '#7f9bb3', '#c8553d', '#a0522d', '#5f6b75', '#e9e4d8'],
};

const TYPE_FACADE: Record<string, Facade> = {
  dormitory: 'balcony', apartments: 'balcony', commercial: 'shop', retail: 'shop', industrial: 'shed', warehouse: 'shed', shed: 'plain',
  hotel: 'balcony', office: 'grid', university: 'windows', school: 'windows', hospital: 'windows',
};
const TYPE_ROOF: Record<string, Roof> = { house: 'hip', religious: 'hip', industrial: 'gable', warehouse: 'gable', shed: 'gable' };

/** Biểu tượng SVG nhỏ (không phụ thuộc phông chữ có ký tự mũi tên hay không). */
const ICONS: Record<string, string> = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  ccw: 'M3 12a9 9 0 1 0 3-6.7M3 3v6h6',
  cw: 'M21 12a9 9 0 1 1-3-6.7M21 3v6h-6',
  move: 'M12 2v20M2 12h20M12 2l-3 3m3-3 3 3M12 22l-3-3m3 3 3-3M2 12l3-3m-3 3 3 3M22 12l-3-3m3 3-3 3',
  help: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
};
function icon(name: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] ?? '');
  svg.append(path);
  return svg;
}

function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'cong-trinh'
  );
}

function ago(t?: number): string {
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}

type Mode = 'model' | 'map';

export class Studio {
  mode: Mode = 'model';
  current: string | null = null;
  part: string | null = null;
  /** Bản đang kéo (chưa ghi). */
  private preview: Landmark | null = null;
  /** Toà OSM đang được chọn trên bản đồ. */
  private osm: Building | null = null;
  private replacePick = false;
  private dim = true;
  private filter = '';
  private assets: any = null;
  readonly hist = new History();

  private el: Record<string, HTMLElement> = {};
  private mv!: ModelView;
  private map!: MapView;
  private mapStarted = false;

  constructor(readonly root: HTMLElement, readonly world: WorldModel, readonly store: LandmarkStore) {}

  // ================= Khởi động =================
  start() {
    this.root.innerHTML = '';
    this.buildShell();
    this.mv = new ModelView(this.el.modelCanvas as HTMLCanvasElement, this.world);
    this.mv.onSelect = (id) => {
      this.part = id;
      this.refresh(false);
    };
    this.mv.onDrag = (lm, done) => this.dragged(lm, done, 'Dời khối');
    this.map = new MapView(this.el.mapCanvas as HTMLCanvasElement, this.world);
    this.map.r.worldAlpha = 0.6;
    this.map.onPick = (p) => this.mapPicked(p);
    this.map.onMove = (lm, done) => this.dragged(lm, done, 'Dời công trình');
    this.map.r.cam.x = FPT_CENTER.x;
    this.map.r.cam.y = FPT_CENTER.y;
    this.map.r.cam.zoom = 0.6;

    this.store.subscribe((ids, remote) => this.storeChanged(ids, remote));
    this.store.onState = () => this.renderSave();
    this.hist.onChange = () => this.renderTop();
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('beforeunload', (e) => {
      if (this.store.pending) e.preventDefault();
    });
    void capability('assets', 4000).then((a) => {
      this.assets = a;
      this.renderInspector();
    });

    const first = this.store.list().find((l) => l.id === 'fpt-alpha') ?? this.store.list()[0];
    if (first) this.select(first.id, null, true);
    this.setMode('model');
    this.renderAll();
  }

  private buildShell() {
    const tab = (mode: Mode, icon: string, label: string) =>
      h('button', { class: 'tab', 'data-mode': mode, onclick: () => this.setMode(mode) }, h('span', { class: 'e' }, icon), label);
    this.el.top = h('header', { class: 'topbar' },
      h('div', { class: 'brand' }, h('b', {}, 'Xưởng công trình'), h('small', {}, 'HolaVerse · Lớp 2 · chưa gộp vào thế giới')),
      h('nav', { class: 'tabs' }, tab('model', '🏗️', 'Dựng'), tab('map', '🗺️', 'Bản đồ')),
      (this.el.save = h('span', { class: 'save' })),
      h('div', { class: 'grow' }),
      (this.el.undo = h('button', { class: 'gbtn sm ghost icon', onclick: () => this.undo(), title: 'Hoàn tác (Ctrl+Z)', 'aria-label': 'Hoàn tác' }, icon('undo'))),
      (this.el.redo = h('button', { class: 'gbtn sm ghost icon', onclick: () => this.redo(), title: 'Làm lại (Ctrl+Shift+Z)', 'aria-label': 'Làm lại' }, icon('redo'))),
      h('button', { class: 'gbtn sm blue', onclick: () => this.openImport() }, 'Nhập file'),
      h('button', { class: 'gbtn sm orange', onclick: () => this.openExport() }, 'Xuất / Gộp'),
      h('button', { class: 'gbtn sm ghost icon', onclick: () => this.openHelp(), title: 'Hướng dẫn', 'aria-label': 'Hướng dẫn' }, icon('help')),
    );
    this.el.list = h('div', { class: 'lm-list' });
    this.el.counts = h('div', { class: 'counts' });
    const search = h('input', { type: 'search', placeholder: 'Tìm công trình…', class: 'search' }) as HTMLInputElement;
    search.addEventListener('input', () => {
      this.filter = search.value.trim().toLowerCase();
      this.renderList();
    });
    this.el.left = h('aside', { class: 'left panel' },
      h('div', { class: 'ph' }, h('h3', {}, 'Công trình'), h('button', { class: 'gbtn sm', onclick: () => this.newBlank() }, '+ Mới')),
      search,
      this.el.list,
      this.el.counts,
    );
    this.el.modelCanvas = h('canvas', { class: 'cv model' });
    this.el.mapCanvas = h('canvas', { class: 'cv map' });
    this.el.tools = h('div', { class: 'vtools' });
    this.el.empty = h('div', { class: 'empty' });
    this.el.refFloat = h('div', { class: 'ref-float', hidden: true });
    this.el.center = h('main', { class: 'center' }, this.el.modelCanvas, this.el.mapCanvas, this.el.tools, this.el.empty, this.el.refFloat);
    this.el.insp = h('div', { class: 'insp' });
    this.el.right = h('aside', { class: 'right panel' }, this.el.insp);
    this.root.append(h('div', { class: 'studio' }, this.el.top, this.el.left, this.el.center, this.el.right));
  }

  // ================= Trạng thái =================
  get lm(): Landmark | null {
    if (this.preview && this.preview.id === this.current) return this.preview;
    return this.current ? this.store.get(this.current) ?? null : null;
  }

  private get selPart(): Part | null {
    return this.lm?.parts.find((p) => p.id === this.part) ?? null;
  }

  select(id: string | null, part: string | null = null, fit = false) {
    this.current = id;
    this.part = part;
    this.preview = null;
    this.osm = null;
    this.map.pickedBuilding = null;
    if (id && fit) {
      const lm = this.store.get(id);
      if (lm) {
        this.mv.show(lm, true);
        if (this.mode === 'map') this.map.focus(lm);
      }
    }
    this.renderAll();
  }

  setMode(mode: Mode) {
    this.mode = mode;
    for (const b of this.el.top.querySelectorAll<HTMLElement>('.tab')) b.classList.toggle('on', b.dataset.mode === mode);
    this.el.modelCanvas.hidden = mode !== 'model';
    this.el.mapCanvas.hidden = mode !== 'map';
    if (mode === 'map') {
      this.map.r.resize();
      if (!this.mapStarted) {
        this.mapStarted = true;
        const lm = this.lm;
        if (lm) {
          const bb = landmarkBBox(lm);
          this.map.r.cam.x = (bb.x0 + bb.x1) / 2;
          this.map.r.cam.y = (bb.y0 + bb.y1) / 2;
        }
      }
      this.map.r.start();
    } else {
      this.map.r.stop();
      this.map.setMoving(false);
      this.replacePick = false;
      this.mv.resize();
    }
    this.refresh(false);
    this.renderTools();
  }

  private storeChanged(ids: string[] | null, remote: boolean) {
    if (this.current && !this.store.get(this.current)) {
      this.current = null;
      this.part = null;
    }
    if (remote && this.current && ids?.includes(this.current)) {
      const who = this.store.nameOf(this.store.metaOf(this.current).by);
      toast(this.root, `${who ? who[0].toUpperCase() + who.slice(1) : 'Team'} vừa sửa ${this.store.get(this.current)?.name ?? 'công trình này'}`);
    }
    if (!this.current && this.store.size) {
      const first = this.store.list()[0];
      this.current = first.id;
      this.mv.show(first, true);
    }
    this.renderAll();
  }

  /** Vẽ lại khung và (tuỳ chọn) bảng bên. */
  private refresh(panels = true) {
    const lm = this.lm;
    this.mv.selected = this.part;
    this.mv.ghosts = lm ? (lm.replaces.map((id) => this.world.getBuilding(id)).filter(Boolean) as Building[]) : [];
    this.mv.show(lm);
    const list = this.store.list().map((l) => (this.preview && l.id === this.preview.id ? this.preview : l));
    this.map.setLandmarks(list);
    this.map.selectedId = this.current;
    this.map.selectedPart = this.part;
    this.renderEmpty();
    if (panels) {
      this.renderList();
      this.renderInspector();
    } else {
      this.renderInspector();
      this.markList();
    }
  }

  private renderAll() {
    this.refresh(true);
    this.renderTop();
    this.renderSave();
    this.renderTools();
  }

  // ================= Sửa dữ liệu =================
  /** Sửa công trình đang chọn và ghi một bước hoàn tác. */
  change(label: string, fn: (lm: Landmark) => void, key?: string) {
    const cur = this.current ? this.store.get(this.current) : null;
    if (!cur) return;
    if (!this.store.canWrite) {
      toast(this.root, 'Bạn đang ở chế độ chỉ xem');
      return;
    }
    const before = structuredClone(cur);
    const after = structuredClone(cur);
    fn(after);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.preview = null;
    this.hist.push({ id: cur.id, before, after: structuredClone(after), label, key });
    this.store.put(after);
  }

  private editPart(label: string, fn: (p: Part, lm: Landmark) => void, key?: string) {
    const pid = this.part;
    if (!pid) return;
    this.change(label, (lm) => {
      const p = lm.parts.find((q) => q.id === pid);
      if (p) fn(p, lm);
    }, key ? `${pid}:${key}` : undefined);
  }

  /** Kéo trong khung (chưa ghi khi đang kéo, ghi một lần khi thả). */
  private dragged(lm: Landmark, done: boolean, label: string) {
    if (!done) {
      this.preview = lm;
      this.refresh(false);
      return;
    }
    const fin = structuredClone(lm);
    this.preview = null;
    this.change(label, (x) => {
      x.origin = fin.origin;
      x.parts = fin.parts;
    });
    this.refresh(false);
  }

  /** Thêm công trình mới (ghi bước hoàn tác). */
  private addLandmark(lm: Landmark, label: string) {
    if (!this.store.canWrite) {
      toast(this.root, 'Bạn đang ở chế độ chỉ xem');
      return;
    }
    let id = lm.id;
    let n = 2;
    while (this.store.get(id)) id = `${lm.id}-${n++}`;
    lm.id = id;
    this.hist.push({ id, before: null, after: structuredClone(lm), label });
    this.store.put(lm);
    this.select(id, lm.parts[0]?.id ?? null, true);
  }

  private removeLandmark(id: string) {
    const cur = this.store.get(id);
    if (!cur) return;
    this.hist.push({ id, before: structuredClone(cur), after: null, label: `Xoá ${cur.name}` });
    this.store.remove(id);
    toast(this.root, `Đã xoá ${cur.name}. Bấm ↶ để lấy lại.`);
  }

  undo() {
    const s = this.hist.undo();
    if (!s) return;
    this.applyStep(s.id, s.before);
    toast(this.root, `Hoàn tác: ${s.label}`, 1600);
  }

  redo() {
    const s = this.hist.redo();
    if (!s) return;
    this.applyStep(s.id, s.after);
    toast(this.root, `Làm lại: ${s.label}`, 1600);
  }

  private applyStep(id: string, state: Landmark | null) {
    this.preview = null;
    if (state) {
      this.store.put(structuredClone(state));
      if (this.current !== id) this.select(id, null, true);
      else if (this.part && !state.parts.some((p) => p.id === this.part)) this.part = null;
    } else this.store.remove(id);
    this.renderAll();
  }

  private newBlank() {
    const c = this.mode === 'map' ? { x: this.map.r.cam.x, y: this.map.r.cam.y } : FPT_CENTER;
    const part = defaultPart({ name: 'Khối chính' });
    this.addLandmark(
      { id: 'moi', name: 'Công trình mới', cluster: 'fpt', replaces: [], origin: { x: r1(c.x), y: r1(c.y) }, rot: 0, parts: [part], status: 'draft' },
      'Thêm công trình',
    );
  }

  /** Dựng công trình từ chân đế một toà OSM: cùng chỗ, cùng hướng, cùng cỡ. */
  private fromBuilding(b: Building) {
    const r = minRect(b.p);
    let rot = r.deg;
    const fy = [-Math.sin((rot * Math.PI) / 180), Math.cos((rot * Math.PI) / 180)];
    if (fy[0] + fy[1] < 0) rot += 180;
    rot = Math.round(((((rot + 180) % 360) + 360) % 360) - 180);
    const floors = Math.max(1, b.l || Math.round(b.h / FLOOR) || 1);
    const name = b.n || 'Công trình mới';
    const part = defaultPart({
      name: 'Khối chính',
      w: r1(r.w),
      d: r1(r.d),
      floors,
      h: autoH(floors),
      facade: TYPE_FACADE[b.t] ?? 'windows',
      roof: TYPE_ROOF[b.t] ?? 'parapet',
      sign: b.n && b.n.length <= 16 ? b.n.toUpperCase() : undefined,
    });
    const near = this.store.list().find((l) => Math.hypot(l.origin.x - r.cx, l.origin.y - r.cy) < 900);
    this.addLandmark(
      { id: slug(b.n || b.id), name, cluster: near?.cluster ?? 'khac', replaces: [b.id], origin: { x: r1(r.cx), y: r1(r.cy) }, rot, parts: [part], status: 'draft' },
      `Dựng ${name}`,
    );
    this.osm = null;
    this.map.pickedBuilding = null;
  }

  private mapPicked(p: MapPick) {
    if (this.replacePick && this.current && p?.kind === 'building') {
      const id = p.b.id;
      const has = this.lm?.replaces.includes(id);
      this.change(has ? 'Bỏ toà OSM bị thay' : 'Thêm toà OSM bị thay', (lm) => {
        lm.replaces = has ? lm.replaces.filter((x) => x !== id) : [...lm.replaces, id];
      });
      toast(this.root, has ? 'Đã bỏ, toà OSM hiện lại' : 'Đã thêm: toà OSM này sẽ bị thay bởi công trình', 1800);
      return;
    }
    if (p?.kind === 'landmark') {
      const same = p.id === this.current;
      this.osm = null;
      this.map.pickedBuilding = null;
      if (same) {
        this.part = p.part;
        this.refresh(false);
      } else this.select(p.id, p.part);
      return;
    }
    if (p?.kind === 'building') {
      // Toà đã có công trình thay thì chọn công trình đó.
      const owner = this.store.list().find((l) => l.replaces.includes(p.b.id));
      if (owner) return this.select(owner.id);
      this.osm = p.b;
      this.map.pickedBuilding = p.b;
      this.map.r.invalidate();
      this.renderInspector();
      return;
    }
    this.osm = null;
    this.map.pickedBuilding = null;
    this.map.r.invalidate();
    this.renderInspector();
  }

  // ================= Phím tắt =================
  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      if (typing) return;
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      if (typing) return;
      e.preventDefault();
      this.redo();
      return;
    }
    if (typing || mod) return;
    if (e.key === '1') this.setMode('model');
    else if (e.key === '2') this.setMode('map');
    else if (this.mode === 'model' && (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E')) {
      this.mv.rotate(e.key.toLowerCase() === 'q' ? -1 : 1);
      this.renderTools();
    }
    else if (e.key === 'Escape') {
      this.part = null;
      this.replacePick = false;
      this.map.setMoving(false);
      this.refresh(false);
      this.renderTools();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.part) {
      e.preventDefault();
      this.deletePart();
    } else if (this.part && this.mode === 'model' && e.key.startsWith('Arrow')) {
      // Nhích khối theo hướng màn hình.
      e.preventDefault();
      const step = e.shiftKey ? 5 : 0.5;
      const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key] ?? [0, 0];
      this.nudge(dir[0] * step, dir[1] * step);
    }
  }

  /** Nhích khối theo trục màn hình của khung dựng (đổi về trục công trình). */
  private nudge(sx: number, sy: number) {
    const lm = this.lm;
    if (!lm) return;
    // Màn hình phải = (+1,-1)/√2, xuống = (+1,+1)/√2 trong hệ nhìn; đổi về bản đồ rồi về trục công trình.
    const vx = (sx + sy) / Math.SQRT2;
    const vy = (sy - sx) / Math.SQRT2;
    const q = this.mv.quarter;
    const [mx, my] = q === 1 ? [vy, -vx] : q === 2 ? [-vx, -vy] : q === 3 ? [-vy, vx] : [vx, vy];
    const a = (-lm.rot * Math.PI) / 180;
    const lx = mx * Math.cos(a) - my * Math.sin(a);
    const ly = mx * Math.sin(a) + my * Math.cos(a);
    this.editPart('Nhích khối', (p) => {
      p.x = Math.round((p.x + lx) * 2) / 2;
      p.y = Math.round((p.y + ly) * 2) / 2;
    }, 'nudge');
  }

  // ================= Khối =================
  private addPart() {
    const lm = this.lm;
    if (!lm) return;
    const s = this.selPart;
    const p = defaultPart(s ? { ...s, id: newPartId(), name: 'Khối mới', x: r1(s.x + s.w / 2 + 6), sign: undefined } : { name: 'Khối mới' });
    this.change('Thêm khối', (x) => x.parts.push(p));
    this.part = p.id;
    this.refresh(false);
  }

  private duplicatePart() {
    const s = this.selPart;
    if (!s) return;
    const p = { ...structuredClone(s), id: newPartId(), name: `${s.name || 'Khối'} (bản sao)`, x: r1(s.x + 4), y: r1(s.y + 4) };
    this.change('Nhân bản khối', (x) => x.parts.push(p));
    this.part = p.id;
    this.refresh(false);
  }

  /** Thêm một tầng khối nhỏ hơn đặt lên trên khối đang chọn. */
  private stackPart() {
    const s = this.selPart;
    if (!s) return;
    const p = defaultPart({ ...s, id: newPartId(), name: 'Khối trên', z: r1(s.z + s.h), w: r1(s.w * 0.7), d: r1(s.d * 0.7), floors: 1, h: autoH(1), sign: undefined });
    this.change('Chồng khối', (x) => x.parts.push(p));
    this.part = p.id;
    this.refresh(false);
  }

  private deletePart() {
    const s = this.selPart;
    const lm = this.lm;
    if (!s || !lm) return;
    if (lm.parts.length <= 1) {
      toast(this.root, 'Công trình cần ít nhất một khối');
      return;
    }
    this.change('Xoá khối', (x) => (x.parts = x.parts.filter((p) => p.id !== s.id)));
    this.part = null;
    this.refresh(false);
  }

  // ================= Vẽ giao diện =================
  private renderTop() {
    (this.el.undo as HTMLButtonElement).disabled = !this.hist.canUndo;
    (this.el.redo as HTMLButtonElement).disabled = !this.hist.canRedo;
    this.el.undo.title = this.hist.canUndo ? `Hoàn tác: ${this.hist.peekUndo()} (Ctrl+Z)` : 'Hoàn tác';
    this.el.redo.title = this.hist.canRedo ? `Làm lại: ${this.hist.peekRedo()}` : 'Làm lại';
  }

  private renderSave() {
    const st = this.store.state;
    const map: Record<string, [string, string]> = {
      loading: ['…', 'Đang mở kho'],
      saved: ['✓', 'Đã lưu chung cho team'],
      saving: ['●', 'Đang lưu…'],
      local: ['💾', 'Lưu trên máy này'],
      error: ['!', 'Lỗi lưu, đang thử lại'],
      readonly: ['👁', 'Chỉ xem (không có quyền sửa)'],
      offline: ['!', 'Chưa kết nối được kho chung'],
    };
    const [ic, txt] = map[st] ?? ['', ''];
    this.el.save.className = `save ${st}`;
    this.el.save.replaceChildren(h('i', {}, ic), txt);
  }

  private listColor(lm: Landmark): string {
    return lm.parts[0]?.trim ?? '#ff8a3d';
  }

  private renderList() {
    const list = this.store.list();
    const groups = new Map<string, Landmark[]>();
    for (const lm of list) {
      if (this.filter && !`${lm.name} ${lm.id} ${lm.cluster}`.toLowerCase().includes(this.filter)) continue;
      const g = groups.get(lm.cluster) ?? [];
      g.push(lm);
      groups.set(lm.cluster, g);
    }
    const out: HTMLElement[] = [];
    for (const [cluster, items] of groups) {
      out.push(h('div', { class: 'grp' }, CLUSTER_NAME[cluster] ?? (cluster || 'Khác'), h('small', {}, String(items.length))));
      for (const lm of items) {
        const meta = this.store.metaOf(lm.id);
        const who = this.store.shared && meta.by ? ` · ${this.store.nameOf(meta.by)}` : '';
        out.push(
          h('button', { class: `lm-row${lm.id === this.current ? ' on' : ''}`, 'data-id': lm.id, onclick: () => this.select(lm.id, null, true) },
            h('i', { class: 'dot', style: { background: this.listColor(lm) } }),
            h('span', { class: 'nm' }, lm.name, h('small', {}, `${lm.parts.length} khối · ${ago(meta.at ?? lm.updatedAt) || 'bản phác'}${who}`)),
            h('em', { class: `st ${lm.status}` }, STATUS_NAME[lm.status]),
          ),
        );
      }
    }
    if (!out.length) out.push(h('p', { class: 'muted' }, this.store.size ? 'Không thấy công trình nào khớp.' : 'Chưa có công trình.'));
    this.el.list.replaceChildren(...out);
    const c = { draft: 0, review: 0, done: 0 };
    for (const lm of list) c[lm.status]++;
    this.el.counts.replaceChildren(
      h('span', { class: 'st draft' }, `${c.draft} nháp`),
      h('span', { class: 'st review' }, `${c.review} chờ duyệt`),
      h('span', { class: 'st done' }, `${c.done} đã duyệt`),
    );
  }

  private markList() {
    for (const b of this.el.list.querySelectorAll<HTMLElement>('.lm-row')) b.classList.toggle('on', b.dataset.id === this.current);
  }

  private renderEmpty() {
    const show = this.store.state !== 'loading' && this.store.size === 0;
    this.el.empty.hidden = !show;
    if (!show) return;
    this.el.empty.replaceChildren(
      h('div', { class: 'card' },
        h('h2', {}, 'Kho công trình đang trống'),
        h('p', {}, 'Nạp bản phác 15 toà của ĐH FPT (Alpha, Beta, Gamma, Delta, Epsilon, Dom A–H, 2 căng tin) dựng từ chân đế OpenStreetMap, hoặc tự tạo từ đầu.'),
        h('div', { class: 'btns' },
          h('button', { class: 'gbtn orange', onclick: () => void this.loadSeed() }, 'Nạp bản phác FPT'),
          h('button', { class: 'gbtn ghost', onclick: () => this.newBlank() }, 'Tạo công trình trống'),
        ),
      ),
    );
  }

  private async loadSeed() {
    try {
      const n = await this.store.loadSeed(SEED_URL);
      toast(this.root, `Đã nạp ${n} công trình phác thảo`);
      const first = this.store.get('fpt-alpha') ?? this.store.list()[0];
      if (first) this.select(first.id, null, true);
    } catch {
      toast(this.root, 'Không nạp được file bản phác');
    }
  }

  private renderTools() {
    const t: (HTMLElement | null)[] = [];
    if (this.mode === 'model') {
      t.push(
        h('button', { class: 'gbtn sm ghost icon', onclick: () => (this.mv.rotate(-1), this.renderTools()), title: 'Xoay góc nhìn (Q)', 'aria-label': 'Xoay trái' }, icon('ccw')),
        h('span', { class: 'dir' }, `Nhìn từ ${this.mv.direction}`),
        h('button', { class: 'gbtn sm ghost icon', onclick: () => (this.mv.rotate(1), this.renderTools()), title: 'Xoay góc nhìn (E)', 'aria-label': 'Xoay phải' }, icon('cw')),
        h('i', { class: 'vsep' }),
        h('button', { class: 'gbtn sm ghost', onclick: () => (this.mv.fit(), this.mv.redraw()) }, 'Vừa khung'),
        h('button', { class: 'gbtn sm ghost', onclick: () => this.setMode('map') }, 'Xem trên bản đồ'),
      );
    } else {
      const lm = this.lm;
      const moveBtn = h('button', { class: `gbtn sm ${this.map.isMoving ? 'gold on' : 'ghost'}`, disabled: !lm, onclick: () => {
        this.map.setMoving(!this.map.isMoving);
        this.replacePick = false;
        this.renderTools();
      } }, icon('move'), ' Dời');
      t.push(
        moveBtn,
        h('button', { class: 'gbtn sm ghost', disabled: !lm, onclick: () => this.change('Xoay công trình', (x) => (x.rot = ((x.rot - 15 + 540) % 360) - 180), 'rot'), title: 'Xoay −15°' }, icon('ccw'), ' 15°'),
        h('button', { class: 'gbtn sm ghost', disabled: !lm, onclick: () => this.change('Xoay công trình', (x) => (x.rot = ((x.rot + 15 + 540) % 360) - 180), 'rot'), title: 'Xoay +15°' }, icon('cw'), ' 15°'),
        h('i', { class: 'vsep' }),
        h('button', { class: `gbtn sm ${this.replacePick ? 'gold on' : 'ghost'}`, disabled: !lm, onclick: () => {
          this.replacePick = !this.replacePick;
          this.map.setMoving(false);
          this.renderTools();
          if (this.replacePick) toast(this.root, 'Bấm vào toà OSM để thêm/bỏ khỏi danh sách bị thay', 2600);
        } }, '⊘ Toà bị thay'),
        h('button', { class: `gbtn sm ${this.dim ? 'on ghost' : 'ghost'}`, onclick: () => {
          this.dim = !this.dim;
          this.map.r.worldAlpha = this.dim ? 0.6 : 1;
          this.map.r.invalidate();
          this.renderTools();
        } }, this.dim ? 'Nền mờ' : 'Nền rõ'),
        lm ? h('button', { class: 'gbtn sm ghost', onclick: () => this.map.focus(lm) }, 'Bay tới') : null,
        lm ? h('button', { class: 'gbtn sm ghost', onclick: () => this.setMode('model') }, 'Dựng chi tiết') : null,
      );
    }
    this.el.tools.replaceChildren(...t.filter((x): x is HTMLElement => !!x));
  }

  // ================= Bảng thuộc tính =================
  private renderInspector() {
    // Giữ con trỏ trong ô đang gõ khi vẽ lại.
    const act = document.activeElement as HTMLInputElement | null;
    const key = act?.dataset?.k;
    const selStart = act && 'selectionStart' in act ? act.selectionStart : null;
    const scroll = this.el.right.scrollTop;
    const body: (HTMLElement | null)[] = [];
    if (this.osm) body.push(this.osmCard(this.osm));
    const lm = this.lm;
    if (lm) {
      body.push(this.landmarkSection(lm));
      body.push(this.partsSection(lm));
      const p = this.selPart;
      if (p) body.push(this.partSection(p));
      body.push(this.refsSection(lm));
    } else if (!this.osm) {
      body.push(h('div', { class: 'sec' }, h('p', { class: 'muted' }, 'Chọn một công trình ở danh sách, hoặc bấm vào toà nhà trên bản đồ để dựng chi tiết cho toà đó.')));
    }
    this.el.insp.replaceChildren(...body.filter((x): x is HTMLElement => !!x));
    this.el.right.scrollTop = scroll;
    if (key) {
      const el = this.el.insp.querySelector<HTMLInputElement>(`[data-k="${key}"]`);
      if (el) {
        el.focus();
        try {
          if (selStart !== null && (el.type === 'text' || el.tagName === 'TEXTAREA')) el.setSelectionRange(selStart, selStart);
        } catch {
          /* ô số không có vùng chọn */
        }
      }
    }
  }

  private osmCard(b: Building): HTMLElement {
    return h('div', { class: 'sec osm' },
      h('h4', {}, 'Toà trên OpenStreetMap'),
      h('p', {}, h('b', {}, b.n || 'Toà chưa có tên'), h('br'), `${b.l || '?'} tầng · cao ~${Math.round(b.h)} m · mã ${b.id}`),
      h('button', { class: 'gbtn sm orange', onclick: () => this.fromBuilding(b) }, 'Dựng chi tiết toà này'),
      h('p', { class: 'muted' }, 'Tạo công trình lớp 2 cùng chỗ, cùng hướng và cỡ với chân đế OSM; toà OSM sẽ được ẩn trong Xưởng.'),
    );
  }

  private landmarkSection(lm: Landmark): HTMLElement {
    const meta = this.store.metaOf(lm.id);
    const seg = h('div', { class: 'seg3' },
      ...(['draft', 'review', 'done'] as LandmarkStatus[]).map((s) =>
        h('button', { class: `st ${s}${lm.status === s ? ' on' : ''}`, onclick: () => this.change('Đổi trạng thái', (x) => (x.status = s)) }, STATUS_NAME[s]),
      ),
    );
    const rotRange = h('input', { type: 'range', min: -180, max: 180, step: 1, value: lm.rot, 'data-k': 'rot-range' }) as HTMLInputElement;
    rotRange.addEventListener('input', () => {
      const pv = structuredClone(this.store.get(lm.id)!);
      pv.rot = Number(rotRange.value);
      this.preview = pv;
      this.refresh(false);
    });
    rotRange.addEventListener('change', () => this.change('Xoay công trình', (x) => (x.rot = Number(rotRange.value)), 'rot'));
    const del = h('button', { class: 'gbtn sm red' }, 'Xoá công trình');
    let armed = 0;
    del.addEventListener('click', () => {
      if (!armed) {
        del.textContent = 'Bấm lần nữa để xoá';
        armed = window.setTimeout(() => {
          armed = 0;
          del.textContent = 'Xoá công trình';
        }, 3000);
        return;
      }
      clearTimeout(armed);
      this.removeLandmark(lm.id);
    });
    const chips = lm.replaces.map((id) => {
      const b = this.world.getBuilding(id);
      return h('span', { class: 'chip' }, b?.n || id, h('button', { title: 'Bỏ', onclick: () => this.change('Bỏ toà OSM bị thay', (x) => (x.replaces = x.replaces.filter((y) => y !== id))) }, '✕'));
    });
    return h('div', { class: 'sec' },
      h('div', { class: 'sh' }, h('h3', {}, lm.name), h('small', {}, lm.id)),
      meta.at || lm.updatedAt ? h('p', { class: 'muted tight' }, `Sửa ${ago(meta.at ?? lm.updatedAt)}${meta.by ? ` bởi ${this.store.nameOf(meta.by)}` : ''}`) : null,
      this.text('Tên', 'lm-name', lm.name, (v) => this.change('Đổi tên', (x) => (x.name = v || x.name))),
      seg,
      h('div', { class: 'grid2' },
        this.num('Vị trí X (đông)', 'lm-x', lm.origin.x, 0.5, (v) => this.change('Dời công trình', (x) => (x.origin.x = v), 'ox'), 'm'),
        this.num('Vị trí Y (nam)', 'lm-y', lm.origin.y, 0.5, (v) => this.change('Dời công trình', (x) => (x.origin.y = v), 'oy'), 'm'),
      ),
      h('label', { class: 'f' }, h('span', {}, 'Hướng'), h('div', { class: 'rowf' }, rotRange,
        this.bare('lm-rot', lm.rot, 1, (v) => this.change('Xoay công trình', (x) => (x.rot = Math.max(-180, Math.min(180, v))), 'rot'), '°'))),
      h('div', { class: 'grid2' },
        this.text('Cụm', 'lm-cluster', lm.cluster, (v) => this.change('Đổi cụm', (x) => (x.cluster = slug(v || 'khac')))),
        h('label', { class: 'f' }, h('span', {}, 'Toà OSM bị thay'), h('div', { class: 'chips' }, ...(chips.length ? chips : [h('em', { class: 'muted' }, 'không có')]))),
      ),
      this.area('Ghi chú cho team', 'lm-note', lm.note ?? '', (v) => this.change('Sửa ghi chú', (x) => (x.note = v || undefined))),
      h('div', { class: 'btns' },
        h('button', { class: 'gbtn sm blue', onclick: () => this.duplicateLandmark(lm) }, 'Nhân bản'),
        h('button', { class: 'gbtn sm ghost', onclick: () => {
          this.setMode('map');
          this.replacePick = true;
          this.renderTools();
          this.map.focus(lm);
        } }, 'Chọn toà bị thay'),
        del,
      ),
    );
  }

  private duplicateLandmark(lm: Landmark) {
    const c = structuredClone(lm);
    c.id = `${lm.id}-ban-sao`;
    c.name = `${lm.name} (bản sao)`;
    c.origin = { x: lm.origin.x + 30, y: lm.origin.y + 30 };
    c.replaces = [];
    c.status = 'draft';
    for (const p of c.parts) p.id = newPartId();
    this.addLandmark(c, `Nhân bản ${lm.name}`);
  }

  private partsSection(lm: Landmark): HTMLElement {
    const rows = lm.parts.map((p, i) =>
      h('button', { class: `part-row${p.id === this.part ? ' on' : ''}`, onclick: () => {
        this.part = p.id === this.part ? null : p.id;
        this.refresh(false);
      } },
        h('i', { class: 'dot', style: { background: p.wall, borderColor: p.trim } }),
        h('span', {}, p.name || `Khối ${i + 1}`),
        h('small', {}, `${p.floors} tầng · ${r1(p.w)}×${r1(p.d)} m${p.z > 0 ? ` · cao ${r1(p.z)} m` : ''}`),
      ),
    );
    const s = this.selPart;
    return h('div', { class: 'sec' },
      h('div', { class: 'sh' }, h('h4', {}, `Khối (${lm.parts.length})`), h('small', {}, 'bấm vào khối trong khung để chọn')),
      h('div', { class: 'parts' }, ...rows),
      h('div', { class: 'btns' },
        h('button', { class: 'gbtn sm', onclick: () => this.addPart() }, '+ Khối'),
        h('button', { class: 'gbtn sm blue', disabled: !s, onclick: () => this.duplicatePart() }, 'Nhân bản'),
        h('button', { class: 'gbtn sm blue', disabled: !s, onclick: () => this.stackPart() }, 'Chồng lên trên'),
        h('button', { class: 'gbtn sm red', disabled: !s, onclick: () => this.deletePart() }, 'Xoá khối'),
      ),
    );
  }

  private partSection(p: Part): HTMLElement {
    const sel = <T extends string>(label: string, k: string, value: T, opts: { key: T; name: string }[], fn: (v: T) => void) => {
      const s = h('select', { 'data-k': k }, ...opts.map((o) => h('option', { value: o.key, selected: o.key === value }, o.name))) as HTMLSelectElement;
      s.addEventListener('change', () => fn(s.value as T));
      return h('label', { class: 'f' }, h('span', {}, label), s);
    };
    const floorsChange = (v: number) =>
      this.editPart('Đổi số tầng', (q) => {
        const f = Math.max(1, Math.min(80, Math.round(v)));
        if (Math.abs(q.h - autoH(q.floors)) < 0.11) q.h = autoH(f);
        q.floors = f;
      }, 'floors');
    return h('div', { class: 'sec part' },
      h('div', { class: 'sh' }, h('h4', {}, p.name || 'Khối'), h('small', {}, 'kéo để dời · phím mũi tên nhích 0,5 m')),
      this.text('Tên khối', 'p-name', p.name ?? '', (v) => this.editPart('Đổi tên khối', (q) => (q.name = v || undefined))),
      h('div', { class: 'grid2' },
        this.num('Tâm dọc', 'p-x', p.x, 0.5, (v) => this.editPart('Dời khối', (q) => (q.x = v), 'x'), 'm'),
        this.num('Tâm ngang', 'p-y', p.y, 0.5, (v) => this.editPart('Dời khối', (q) => (q.y = v), 'y'), 'm'),
        this.num(p.shape === 'round' ? 'Đường kính (dài)' : 'Dài', 'p-w', p.w, 0.5, (v) => this.editPart('Đổi cỡ khối', (q) => (q.w = Math.max(0.5, v)), 'w'), 'm'),
        this.num('Sâu', 'p-d', p.d, 0.5, (v) => this.editPart('Đổi cỡ khối', (q) => (q.d = Math.max(0.5, v)), 'd'), 'm'),
        this.num('Số tầng', 'p-floors', p.floors, 1, floorsChange),
        this.num('Cao tường', 'p-h', p.h, 0.1, (v) => this.editPart('Đổi chiều cao', (q) => (q.h = Math.max(0.3, v)), 'h'), 'm'),
        this.num('Đặt cao (chân)', 'p-z', p.z, 0.1, (v) => this.editPart('Đổi cao độ chân', (q) => (q.z = Math.max(0, v)), 'z'), 'm'),
        this.num('Xoay riêng', 'p-r', p.r, 1, (v) => this.editPart('Xoay khối', (q) => (q.r = v), 'r'), '°'),
      ),
      h('div', { class: 'grid2' },
        sel<Shape>('Hình khối', 'p-shape', p.shape ?? 'box', SHAPES, (v) => this.editPart('Đổi hình khối', (q) => {
          if (v === 'round') q.shape = 'round';
          else delete q.shape;
        })),
        sel('Mặt đứng', 'p-facade', p.facade, FACADES, (v) => this.editPart('Đổi mặt đứng', (q) => (q.facade = v))),
      ),
      sel('Mái', 'p-roof', p.roof, ROOFS, (v) => this.editPart('Đổi mái', (q) => (q.roof = v))),
      this.color('Màu tường', 'p-wall', p.wall, SWATCH.wall, (v) => this.editPart('Đổi màu tường', (q) => (q.wall = v), 'wall'), (v) => this.previewPart((q) => (q.wall = v))),
      this.color('Màu nhấn (viền, lam, ban công)', 'p-trim', p.trim, SWATCH.trim, (v) => this.editPart('Đổi màu nhấn', (q) => (q.trim = v), 'trim'), (v) => this.previewPart((q) => (q.trim = v))),
      this.color('Màu mái', 'p-roofc', p.roofColor, SWATCH.roof, (v) => this.editPart('Đổi màu mái', (q) => (q.roofColor = v), 'roofc'), (v) => this.previewPart((q) => (q.roofColor = v))),
      h('div', { class: 'grid2' },
        this.text('Biển tên (mặt trước)', 'p-sign', p.sign ?? '', (v) => this.editPart('Sửa biển tên', (q) => (q.sign = v ? v.slice(0, 40) : undefined))),
        this.colorOnly('Màu chữ', 'p-signc', p.signColor ?? '#ffffff', (v) => this.editPart('Đổi màu chữ', (q) => (q.signColor = v), 'signc')),
      ),
    );
  }

  /** Xem trước khi kéo bảng màu (chưa ghi). */
  private previewPart(fn: (p: Part) => void) {
    const base = this.current ? this.store.get(this.current) : null;
    if (!base || !this.part) return;
    const pv = structuredClone(base);
    const p = pv.parts.find((q) => q.id === this.part);
    if (!p) return;
    fn(p);
    this.preview = pv;
    this.mv.show(pv);
    this.map.setLandmarks(this.store.list().map((l) => (l.id === pv.id ? pv : l)));
  }

  private refsSection(lm: Landmark): HTMLElement {
    const mine = lm.refs ?? [];
    const shared = this.store.clusterRefs(lm.cluster);
    const thumb = (u: string, scope: 'lm' | 'cluster') => {
      const rm = h('button', { class: 'x', title: 'Bỏ ảnh khỏi danh sách', onclick: (e: Event) => {
        e.stopPropagation();
        if (scope === 'lm') this.change('Bỏ ảnh tham khảo', (x) => (x.refs = (x.refs ?? []).filter((r) => r !== u)));
        else this.store.setClusterRefs(lm.cluster, shared.filter((r) => r !== u));
      } }, '✕');
      if (u.startsWith('/_blob/')) return h('button', { class: 'thumb', onclick: () => this.showRef(u) }, h('img', { src: u, alt: 'Ảnh tham khảo', loading: 'lazy' }), rm);
      const a = h('a', { class: 'thumb link', href: u, target: '_blank', rel: 'noopener noreferrer' }, '🔗 ', new URL(u).hostname);
      a.append(rm);
      return a;
    };
    const upload = async (scope: 'lm' | 'cluster') => {
      if (!this.assets) return;
      const f = await pickFile('image/png,image/jpeg,image/webp,image/gif');
      if (!f) return;
      try {
        toast(this.root, 'Đang tải ảnh lên…', 1500);
        const r = await this.assets.upload(f);
        const url = `/_blob/${r.id}`;
        if (scope === 'lm') this.change('Thêm ảnh tham khảo', (x) => (x.refs = [...(x.refs ?? []), url].slice(0, 12)));
        else this.store.setClusterRefs(lm.cluster, [...this.store.clusterRefs(lm.cluster), url]);
      } catch (err: any) {
        toast(this.root, err?.code === 'too_large' ? 'Ảnh quá lớn (tối đa 20 MB)' : 'Không tải được ảnh lên');
      }
    };
    const link = h('input', { type: 'url', placeholder: 'Dán link ảnh https://…', 'data-k': 'ref-link' }) as HTMLInputElement;
    link.addEventListener('change', () => {
      const v = link.value.trim();
      if (!v.startsWith('https://')) return toast(this.root, 'Link cần bắt đầu bằng https://');
      this.change('Thêm link tham khảo', (x) => (x.refs = [...(x.refs ?? []), v].slice(0, 12)));
    });
    return h('div', { class: 'sec' },
      h('div', { class: 'sh' }, h('h4', {}, 'Ảnh tham khảo'), h('small', {}, 'bấm ảnh để đặt cạnh khung dựng')),
      h('div', { class: 'thumbs' }, ...mine.map((u) => thumb(u, 'lm'))),
      mine.length ? null : h('p', { class: 'muted tight' }, 'Chưa có ảnh riêng cho công trình này.'),
      shared.length ? h('div', { class: 'sh sub' }, h('small', {}, `Ảnh chung của cụm “${lm.cluster}”`)) : null,
      shared.length ? h('div', { class: 'thumbs' }, ...shared.map((u) => thumb(u, 'cluster'))) : null,
      this.assets
        ? h('div', { class: 'btns' },
            h('button', { class: 'gbtn sm blue', onclick: () => void upload('lm') }, 'Tải ảnh lên'),
            h('button', { class: 'gbtn sm ghost', onclick: () => void upload('cluster') }, 'Tải ảnh chung cho cụm'),
          )
        : h('p', { class: 'muted tight' }, this.store.shared ? 'Chỉ người có quyền sửa (Editor) mới tải ảnh lên được; vẫn dán link được.' : 'Tải ảnh lên có khi mở Xưởng trong Claude; ở máy thì dán link.'),
      link,
    );
  }

  /** Ảnh tham khảo nổi trên khung, kéo được, chỉnh độ trong. */
  private showRef(url: string) {
    const box = this.el.refFloat;
    box.hidden = false;
    const img = h('img', { src: url, alt: 'Ảnh tham khảo' });
    const op = h('input', { type: 'range', min: 20, max: 100, value: 100, title: 'Độ rõ' }) as HTMLInputElement;
    op.addEventListener('input', () => (img.style.opacity = String(Number(op.value) / 100)));
    let big = false;
    const head = h('div', { class: 'rh' },
      h('b', {}, 'Ảnh tham khảo'),
      op,
      h('button', { class: 'gbtn sm ghost', onclick: () => {
        big = !big;
        box.classList.toggle('big', big);
      } }, '⤢'),
      h('button', { class: 'gbtn sm red', onclick: () => (box.hidden = true) }, '✕'),
    );
    let drag: { x: number; y: number; l: number; t: number } | null = null;
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button,input')) return;
      head.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, l: box.offsetLeft, t: box.offsetTop };
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      box.style.left = `${drag.l + e.clientX - drag.x}px`;
      box.style.top = `${drag.t + e.clientY - drag.y}px`;
      box.style.right = 'auto';
    });
    head.addEventListener('pointerup', () => (drag = null));
    box.replaceChildren(head, img);
  }

  // ---------- Ô nhập ----------
  private text(label: string, k: string, value: string, fn: (v: string) => void): HTMLElement {
    const i = h('input', { type: 'text', value, 'data-k': k, maxlength: 80 }) as HTMLInputElement;
    i.addEventListener('change', () => fn(i.value.trim()));
    i.addEventListener('keydown', (e) => e.key === 'Enter' && i.blur());
    return h('label', { class: 'f' }, h('span', {}, label), i);
  }

  private area(label: string, k: string, value: string, fn: (v: string) => void): HTMLElement {
    const i = h('textarea', { rows: 3, 'data-k': k, maxlength: 2000 }) as HTMLTextAreaElement;
    i.value = value;
    i.addEventListener('change', () => fn(i.value.trim()));
    return h('label', { class: 'f' }, h('span', {}, label), i);
  }

  private bare(k: string, value: number, step: number, fn: (v: number) => void, unit?: string): HTMLElement {
    const i = h('input', { type: 'number', value: r1(value), step, 'data-k': k }) as HTMLInputElement;
    i.addEventListener('change', () => {
      const v = Number(i.value);
      if (Number.isFinite(v)) fn(r1(v));
    });
    return h('span', { class: 'numu' }, i, unit ? h('em', {}, unit) : null);
  }

  private num(label: string, k: string, value: number, step: number, fn: (v: number) => void, unit?: string): HTMLElement {
    return h('label', { class: 'f' }, h('span', {}, label), this.bare(k, value, step, fn, unit));
  }

  private colorOnly(label: string, k: string, value: string, fn: (v: string) => void): HTMLElement {
    const i = h('input', { type: 'color', value, 'data-k': k }) as HTMLInputElement;
    i.addEventListener('change', () => fn(i.value));
    return h('label', { class: 'f' }, h('span', {}, label), i);
  }

  private color(label: string, k: string, value: string, swatches: string[], fn: (v: string) => void, live: (v: string) => void): HTMLElement {
    const i = h('input', { type: 'color', value, 'data-k': k }) as HTMLInputElement;
    i.addEventListener('input', () => live(i.value));
    i.addEventListener('change', () => fn(i.value));
    return h('label', { class: 'f' }, h('span', {}, label),
      h('div', { class: 'cols' }, i,
        ...swatches.map((c) => h('button', { class: `cs${c.toLowerCase() === value.toLowerCase() ? ' on' : ''}`, style: { background: c }, title: c, onclick: (e: Event) => {
          e.preventDefault();
          fn(c);
        } })),
      ),
    );
  }

  // ================= Xuất, nhập, hướng dẫn =================
  private openExport() {
    const all = this.store.exportFile();
    const done = all.landmarks.filter((l) => l.status === 'done').length;
    let onlyDone = false;
    const cb = h('input', { type: 'checkbox' }) as HTMLInputElement;
    cb.addEventListener('change', () => (onlyDone = cb.checked));
    const file = () => {
      const f = this.store.exportFile();
      if (onlyDone) f.landmarks = f.landmarks.filter((l) => l.status === 'done');
      return JSON.stringify(f, null, 1) + '\n';
    };
    sheet(this.root, 'Xuất lớp công trình', [
      h('p', {}, `Kho có ${all.landmarks.length} công trình, ${done} đã duyệt. File xuất ra là `, h('code', {}, 'landmarks.json'), ' dùng chung định dạng với repo.'),
      h('label', { class: 'check' }, cb, ` Chỉ xuất công trình đã duyệt (${done})`),
      h('div', { class: 'btns' },
        h('button', { class: 'gbtn orange', onclick: async () => {
          const ok = await saveFile('landmarks.json', file());
          toast(this.root, ok ? 'Đã lưu landmarks.json' : 'Không lưu được file');
        } }, 'Tải landmarks.json'),
        h('button', { class: 'gbtn blue', onclick: async () => {
          try {
            await navigator.clipboard.writeText(file());
            toast(this.root, 'Đã sao chép JSON');
          } catch {
            toast(this.root, 'Trình duyệt chặn sao chép; dùng nút tải file');
          }
        } }, 'Sao chép JSON'),
      ),
      h('h3', {}, 'Gộp vào thế giới chính (khi team sẵn sàng)'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Duyệt từng công trình: đổi trạng thái sang ', h('b', {}, 'Đã duyệt'), ' khi đã đối chiếu ảnh 4 góc.'),
        h('li', {}, 'Tải file, thay vào ', h('code', {}, 'apps/world/public/worlds/hoalac/layers/landmarks.json'), ' trên một nhánh mới, mở Pull Request.'),
        h('li', {}, 'Bước gộp (việc riêng, làm sau): thế giới chính đọc file này, ẩn các toà OSM trong danh sách “bị thay” và vẽ công trình vào. Hiện thế giới chính CHƯA đọc lớp 2.'),
      ),
    ]);
  }

  private async openImport() {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    let file;
    try {
      file = parseLandmarksFile(JSON.parse(await f.text()), 'hoalac');
    } catch (err: any) {
      toast(this.root, `File không đọc được: ${String(err?.message ?? err).slice(0, 80)}`);
      return;
    }
    const n = file.landmarks.length;
    const close = sheet(this.root, 'Nhập file công trình', [
      h('p', {}, `File có ${n} công trình. Kho hiện có ${this.store.size}.`),
      h('div', { class: 'btns' },
        h('button', { class: 'gbtn blue', onclick: () => {
          for (const lm of file.landmarks) {
            const before = this.store.get(lm.id) ?? null;
            this.hist.push({ id: lm.id, before: before && structuredClone(before), after: structuredClone(lm), label: `Nhập ${lm.name}` });
          }
          for (const lm of file.landmarks) this.store.put(lm, false);
          this.renderAll();
          close();
          toast(this.root, `Đã gộp ${n} công trình (thêm mới hoặc cập nhật cùng mã)`);
        } }, 'Gộp: thêm và cập nhật'),
        h('button', { class: 'gbtn red', onclick: () => {
          this.store.replaceAll(file);
          close();
          toast(this.root, `Đã thay toàn bộ bằng ${n} công trình trong file`);
        } }, 'Thay toàn bộ kho'),
      ),
      h('p', { class: 'muted' }, '“Thay toàn bộ” xoá các công trình không có trong file (không hoàn tác được).'),
    ]);
  }

  private openHelp() {
    sheet(this.root, 'Dùng Xưởng công trình', [
      h('p', {}, 'Xưởng là nơi riêng để dựng lại các toà có kiến trúc riêng (Alpha, Beta, Dom…) thay cho hộp đơn giản của OpenStreetMap. Sửa ở đây ', h('b', {}, 'không'), ' làm thay đổi thế giới chính.'),
      h('ul', { class: 'steps' },
        h('li', {}, h('b', {}, 'Dựng'), ': xem công trình phóng to trên mảnh đất thật. Xoay góc nhìn bằng ⟲ ⟳ (phím Q, E). Bấm một khối để chọn, kéo khối đã chọn để dời, phím mũi tên nhích 0,5 m (Shift: 5 m).'),
        h('li', {}, h('b', {}, 'Khối'), ': công trình ghép từ nhiều khối hộp. Mỗi khối có cỡ, số tầng, mặt đứng (cửa sổ, kính, ô cờ cây xanh, lam, ban công…), mái, màu và biển tên. “Chồng lên trên” đặt khối mới lên đỉnh khối đang chọn.'),
        h('li', {}, h('b', {}, 'Bản đồ'), ': xem công trình đặt trong Hòa Lạc. “✋ Dời” để kéo cả công trình, ⟲/⟳ 15° để xoay. Bấm vào một toà OSM để dựng chi tiết cho toà đó; “⊘ Toà bị thay” để chọn những toà OSM sẽ bị ẩn.'),
        h('li', {}, h('b', {}, 'Ảnh tham khảo'), ': tải ảnh chụp 4 góc lên rồi bấm ảnh để đặt nổi cạnh khung, chỉnh độ trong để so.'),
        h('li', {}, h('b', {}, 'Trạng thái'), ': Nháp → Chờ duyệt → Đã duyệt. Chỉ công trình đã duyệt nên được gộp vào thế giới.'),
        h('li', {}, h('b', {}, 'Lưu'), this.store.shared ? ': mọi thay đổi tự lưu vào kho chung, cả team thấy ngay. Hai người sửa cùng một công trình thì bản ghi sau thắng, nên chia việc theo toà.' : ': đang chạy ở máy, thay đổi lưu trong trình duyệt này. Dùng “Xuất / Gộp” để lấy file.'),
        h('li', {}, 'Phím tắt: 1 Dựng · 2 Bản đồ · Ctrl+Z hoàn tác · Ctrl+Shift+Z làm lại · Delete xoá khối · Esc bỏ chọn.'),
      ),
    ]);
  }
}
