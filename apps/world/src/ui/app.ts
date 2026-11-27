/**
 * Giao diện chính: thanh trên, minimap, nút lớn, chọn công trình và bảng thông tin.
 */
import { TREE_NAMES, WorldModel } from '../world/model';
import type { Building, Place, Road, ZoneEntry } from '../world/types';
import type { Renderer, DrawnObject } from '../engine/renderer';
import type { PlacedLabel } from '../engine/labels';
import { POI_ICON } from '../engine/labels';
import { KX, KY } from '../engine/iso';
import { area, bbox, centroid, distToPolyline, length } from '../world/geom';
import { xyToLonLat } from '../world/geo';
import { KINDS } from '../world/kinds';
import type { Input } from './input';
import { h, sheet, toast } from './dom';
import { Editor } from '../editor/editor';
import { lifetime } from './lifetime';

export const TYPE_NAME: Record<string, string> = {
  house: 'Nhà ở', apartments: 'Chung cư, nhà trọ', dormitory: 'Ký túc xá', school: 'Trường học', university: 'Giảng đường, toà trường',
  office: 'Văn phòng', commercial: 'Dịch vụ, quán', retail: 'Cửa hàng', industrial: 'Nhà xưởng', warehouse: 'Kho', religious: 'Đình, chùa',
  public: 'Công trình công cộng', hospital: 'Bệnh viện, trạm y tế', hotel: 'Khách sạn', shed: 'Lán, nhà phụ', other: 'Công trình',
};
export const ROAD_NAME: Record<string, string> = {
  motorway: 'Cao tốc', trunk: 'Đại lộ, quốc lộ', primary: 'Đường chính', secondary: 'Đường cấp 2', tertiary: 'Đường liên xã',
  residential: 'Đường khu dân cư', unclassified: 'Đường nhỏ', service: 'Đường nội bộ', track: 'Đường đất', path: 'Đường mòn',
  footway: 'Lối đi bộ', steps: 'Bậc thang',
};

/** Chữ trên huy hiệu của mỗi khu. */
const ZONE_BADGE: Record<string, string> = { fpt: 'FPT', vnu: 'VNU', hoalac: 'HL' };

export type Selection =
  | { kind: 'building'; id: string }
  | { kind: 'tree'; id: string; x: number; y: number; v: number }
  | { kind: 'place'; id: string }
  | { kind: 'road'; id: string };

export class App {
  sel: Selection | null = null;
  private selLabel = h('div', { class: 'sel-label' });
  private actions = h('div', { class: 'actions' });
  private minimap!: HTMLCanvasElement;
  private res: Record<string, HTMLElement> = {};
  private debugEl: HTMLElement | null = null;
  editor: Editor;
  private normalHud: HTMLElement[] = [];

  constructor(readonly root: HTMLElement, readonly world: WorldModel, readonly r: Renderer, readonly input: Input, readonly zones: ZoneEntry[] = []) {
    this.editor = new Editor(this);
  }

  start() {
    this.root.innerHTML = '';
    this.buildHud();
    const m = this.world.meta;
    const cam = this.r.cam;
    if (this.r.island) {
      // Mở đầu: thấy cả hòn đảo, rồi lướt vào khuôn viên chính.
      [cam.x, cam.y] = this.r.island.fitCenter();
      cam.zoom = this.r.island.fitZoom(cam);
      window.setTimeout(() => {
        if (!cam.animating) cam.flyTo(m.start.x, m.start.y, Math.max(cam.zoom * 2.4, 0.26), 2600);
      }, 900);
    } else {
      cam.x = m.start.x;
      cam.y = m.start.y;
      cam.zoom = 0.09;
      cam.flyTo(m.start.x, m.start.y, m.start.zoom, 2200);
    }
    this.input.onTap = (sx, sy) => this.tap(sx, sy);
    this.input.onHover = (sx, sy) => this.hoverAt(sx, sy);
    this.input.onCameraMove = () => this.drawMinimap();
    this.r.topOverlays.push((ctx, cam) => this.drawSelectionOverlay(ctx, cam));
    this.r.onFrame = () => this.frame();
    this.r.start();
    this.editor.restoreDraft();
    window.addEventListener('keydown', (e) => {
      if (e.key === '`' || e.key === 'F3') this.toggleDebug();
      if (e.key === 'Escape' && !this.editor.on) this.select(null);
    }, { signal: lifetime() });
    const params = new URLSearchParams(location.search);
    if (params.has('edit') || location.hash === '#edit') this.editor.toggle(true);
  }

  // ---------- HUD ----------
  private buildHud() {
    const m = this.world.meta;
    const fetched = new Date(m.source.fetchedAt);
    const tl = h('div', { class: 'hud-tl' },
      h('button', { class: 'place-card', title: 'Đổi khu', onclick: () => this.openRegions() },
        h('div', { class: 'lvl' }, ZONE_BADGE[m.id] ?? 'HL'),
        h('div', {}, h('div', { class: 'nm' }, m.name), h('div', { class: 'sub' }, m.subtitle ?? `Lớp nền · OSM ${fetched.toLocaleDateString('vi-VN')}`)),
      ),
      (this.minimap = h('canvas', { class: 'minimap', width: 360, height: 264, title: 'Bấm để bay tới' }) as HTMLCanvasElement),
    );
    this.minimap.addEventListener('click', (e) => {
      const rect = this.minimap.getBoundingClientRect();
      const [x, y] = this.minimapToWorld(((e.clientX - rect.left) / rect.width) * this.minimap.width, ((e.clientY - rect.top) / rect.height) * this.minimap.height);
      this.r.cam.flyTo(x, y, Math.max(this.r.cam.zoom, 0.35), 900);
    });

    const resItem = (key: string, icon: string, cls: string) => {
      const v = h('span', {}, '…');
      this.res[key] = v;
      return h('div', { class: `res ${cls}` }, v, h('div', { class: 'ic' }, icon));
    };
    const tr = h('div', { class: 'hud-tr' },
      resItem('b', '🏠', ''),
      resItem('r', '🛣️', 'blue'),
      resItem('f', '🌳', 'green'),
      resItem('p', '🎓', 'pink'),
    );
    const zoomIn = h('button', { class: 'gbtn blue round', title: 'Phóng to', onclick: () => this.zoomBy(1.6) }, '＋');
    const zoomOut = h('button', { class: 'gbtn blue round', title: 'Thu nhỏ', onclick: () => this.zoomBy(1 / 1.6) }, '－');
    const home = h('button', { class: 'gbtn gold round', title: 'Về khuôn viên chính', onclick: () => this.r.cam.flyTo(m.start.x, m.start.y, m.start.zoom, 1200) }, '🎯');
    const whole = this.r.island
      ? h('button', { class: 'gbtn green round', title: 'Xem cả khu', onclick: () => this.showWhole() }, '🏝️')
      : null;
    const right = h('div', { class: 'hud-r' }, zoomIn, zoomOut, home, whole);
    const regions = h('button', { class: 'gbtn orange big round-big', onclick: () => this.openRegions() }, h('div', {}, h('div', { class: 'e' }, '🗺️'), this.zones.length > 1 ? 'Đổi khu' : 'Khu vực'));
    const bl = h('div', { class: 'hud-bl' }, regions);
    const editBtn = h('button', { class: 'gbtn gold big', onclick: () => this.editor.toggle() }, h('div', {}, h('div', { class: 'e' }, '🛠️'), 'Sửa bản đồ'));
    this.editor.mainButton = editBtn;
    const br = h('div', { class: 'hud-br' }, editBtn);
    const attrib = h('div', { class: 'attrib' }, `${m.attribution} · HolaVerse`);
    this.normalHud = [tl, tr, right, bl];
    this.root.append(tl, tr, right, bl, br, attrib, this.selLabel);
    this.updateStats();
    let t = 0;
    this.world.onChange(() => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        this.updateStats();
        this.drawMinimap();
      }, 400);
    });
    requestAnimationFrame(() => this.drawMinimap());
  }

  /** Ẩn/hiện HUD thường (khi bật trình sửa). */
  setHudVisible(v: boolean) {
    for (const el of this.normalHud) el.style.display = v ? '' : 'none';
  }

  /** Bay ra xem trọn hòn đảo. */
  showWhole() {
    const isl = this.r.island;
    if (!isl) return;
    const [x, y] = isl.fitCenter();
    this.r.cam.flyTo(x, y, isl.fitZoom(this.r.cam), 1100);
  }

  /** Gọi khi người dùng chọn khu khác (main.ts nạp khu mới). */
  onSwitchZone?: (id: string) => void;

  /** Đổi sang khu khác: lưu bản nháp, dọn khu này rồi để main.ts nạp khu mới. */
  async switchZone(id: string) {
    if (id === this.world.meta.id || !this.onSwitchZone) return;
    toast(this.root, 'Đang bay sang khu khác…', 2500);
    await this.editor.flushAll();
    this.onSwitchZone(id);
  }

  /** Dọn khi đổi khu. */
  dispose() {
    this.editor.dispose();
    this.r.stop();
  }

  private zoomBy(f: number) {
    const c = this.r.cam;
    c.flyTo(c.x, c.y, c.zoom * f, 350);
  }

  updateStats() {
    let nb = 0;
    for (const _ of this.world.buildings()) nb++;
    let km = 0;
    for (const rd of this.world.roads()) km += length(rd.p);
    let forest = 0;
    const t = this.world.terrain;
    for (let i = 0; i < t.length; i++) if (t[i] === 4) forest++;
    let campus = 0;
    for (const p of this.world.places()) if (p.k === 'campus') campus++;
    this.res.b.innerHTML = `${nb.toLocaleString('vi-VN')}<small>nhà</small>`;
    this.res.r.innerHTML = `${Math.round(km / 1000).toLocaleString('vi-VN')}<small>km đường</small>`;
    this.res.f.innerHTML = `${Math.round((forest / t.length) * 100)}%<small>rừng</small>`;
    this.res.p.innerHTML = `${campus}<small>trường</small>`;
  }

  // ---------- Minimap (isometric) ----------
  private mm = { s: 1, ox: 0, oy: 0 };
  private drawMinimap() {
    const cvs = this.minimap;
    if (!cvs) return;
    const ctx = cvs.getContext('2d')!;
    const W = this.world.width;
    const H = this.world.height;
    const isoW = (W + H) * KX;
    const isoH = (W + H) * KY;
    const s = Math.min(cvs.width / isoW, cvs.height / isoH) * 0.96;
    const ox = cvs.width / 2 - ((W - H) / 2) * KX * s;
    const oy = cvs.height / 2 - ((W + H) / 2) * KY * s;
    this.mm = { s, ox, oy };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const isl = this.r.island;
    if (isl) {
      const g = ctx.createLinearGradient(0, 0, 0, cvs.height);
      g.addColorStop(0, '#9ed8f3');
      g.addColorStop(1, '#e3f4ee');
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#2b5a33';
    ctx.fillRect(0, 0, cvs.width, cvs.height);
    const cell = this.world.cell;
    ctx.save();
    if (isl) {
      ctx.setTransform(KX * s, KY * s, -KX * s, KY * s, ox, oy);
      // Vách đất mỏng cho minimap cũng thành hòn đảo.
      ctx.translate(4 / (KY * s), 4 / (KY * s));
      ctx.fillStyle = '#9c6a3e';
      ctx.fill(isl.outline);
      ctx.setTransform(KX * s, KY * s, -KX * s, KY * s, ox, oy);
      ctx.clip(isl.outline);
    }
    ctx.setTransform(KX * s * cell, KY * s * cell, -KX * s * cell, KY * s * cell, ox, oy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.r.tiles.overview, 0, 0);
    ctx.restore();
    // Khung nhìn hiện tại.
    const cam = this.r.cam;
    const pts = [cam.toWorld(0, 0), cam.toWorld(cam.width, 0), cam.toWorld(cam.width, cam.height), cam.toWorld(0, cam.height)];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const px = ox + (x - y) * KX * s;
      const py = oy + (x + y) * KY * s;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,225,77,0.18)';
    ctx.fill();
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  private minimapToWorld(px: number, py: number): [number, number] {
    const { s, ox, oy } = this.mm;
    const a = (px - ox) / (KX * s);
    const b = (py - oy) / (KY * s);
    return [(a + b) / 2, (b - a) / 2];
  }

  // ---------- Chọn ----------
  private tap(sx: number, sy: number) {
    if (this.editor.on && this.editor.handleTap(sx, sy)) return;
    const hit = this.r.pick(sx, sy);
    if (hit && 'kind' in hit) {
      const o = hit as DrawnObject;
      if (o.kind === 'building') this.select({ kind: 'building', id: o.id });
      else if (o.t) this.select({ kind: 'tree', id: o.id, x: o.t.x, y: o.t.y, v: o.t.v });
      return;
    }
    if (hit) {
      const l = hit as PlacedLabel;
      this.select({ kind: 'place', id: l.id });
      return;
    }
    // Đường dưới con trỏ.
    const [wx, wy] = this.r.cam.toWorld(sx, sy);
    const near = this.world.roadIndex.query({ x0: wx - 8, y0: wy - 8, x1: wx + 8, y1: wy + 8 });
    let best: Road | null = null;
    let bestD = Infinity;
    for (const rd of near) {
      const d = distToPolyline(wx, wy, rd.p) - rd.w / 2;
      if (d < bestD) {
        bestD = d;
        best = rd;
      }
    }
    const tol = Math.max(1.5, 10 / (this.r.cam.zoom * KX));
    if (best && bestD < tol) {
      this.select({ kind: 'road', id: best.id });
      return;
    }
    this.select(null);
  }

  private hoverAt(sx: number, sy: number) {
    if (this.editor.on && this.editor.tool !== 'select') {
      if (this.r.hover) {
        this.r.hover = null;
        this.r.invalidate();
      }
      return;
    }
    const hit = this.r.pick(sx, sy);
    const next = hit && 'kind' in hit && (hit as DrawnObject).kind === 'building' ? { kind: 'building' as const, id: (hit as DrawnObject).id } : null;
    if (next?.id !== this.r.hover?.id) {
      this.r.hover = next;
      this.r.invalidate();
    }
  }

  select(s: Selection | null) {
    this.sel = s;
    this.r.selected = s ? { kind: s.kind, id: s.id } : null;
    this.r.invalidate();
    this.renderActions();
    this.editor.onSelect(s);
  }

  /** Tên, dòng phụ và toạ độ màn hình cho nhãn của đối tượng đang chọn. */
  private selInfo(): { title: string; sub: string; at: [number, number] } | null {
    const s = this.sel;
    if (!s) return null;
    const cam = this.r.cam;
    if (s.kind === 'building') {
      const b = this.world.getBuilding(s.id);
      if (!b) return null;
      const [x, y] = this.r.buildingTop(b);
      if (WorldModel.isDecor(b.id)) return { title: 'Nhà dân', sub: `Minh hoạ · ${b.l} tầng`, at: [x, y - 10] };
      return { title: b.n || TYPE_NAME[b.t] || 'Công trình', sub: `${TYPE_NAME[b.t] ?? ''} · ${b.l} tầng`, at: [x, y - 10] };
    }
    if (s.kind === 'tree') {
      const [x, y] = cam.toScreen(s.x, s.y, 9);
      return { title: TREE_NAMES[s.v] ?? 'Cây', sub: 'Cây xanh', at: [x, y] };
    }
    if (s.kind === 'place') {
      const p = this.world.getPlace(s.id);
      if (!p) return null;
      const [x, y] = cam.toScreen(p.x, p.y);
      return { title: p.n, sub: placeSub(p), at: [x, y - 34] };
    }
    const rd = this.world.getRoad(s.id);
    if (!rd) return null;
    const mid = Math.floor(rd.p.length / 4) * 2;
    const [x, y] = cam.toScreen(rd.p[mid], rd.p[mid + 1]);
    return { title: rd.n || ROAD_NAME[rd.c], sub: `${ROAD_NAME[rd.c]} · rộng ${rd.w} m`, at: [x, y - 16] };
  }

  private frame() {
    const info = this.selInfo();
    if (!info) {
      this.selLabel.style.display = 'none';
    } else {
      this.selLabel.style.display = '';
      this.selLabel.style.left = `${info.at[0]}px`;
      this.selLabel.style.top = `${info.at[1]}px`;
      const key = info.title + info.sub;
      if (this.selLabel.dataset.k !== key) {
        this.selLabel.dataset.k = key;
        this.selLabel.innerHTML = '';
        this.selLabel.append(h('div', { class: 't' }, info.title), h('div', { class: 's' }, info.sub));
      }
    }
    if (this.debugEl) {
      const s = this.r.stats;
      const c = this.r.cam;
      this.debugEl.textContent = `frame ${s.ms.toFixed(1)} ms  level ${s.level}  pending ${s.pending}\ntrees ${s.trees}  buildings ${s.buildings}\nzoom ${c.zoom.toFixed(3)}  x ${c.x.toFixed(0)}  y ${c.y.toFixed(0)}`;
    }
  }

  private renderActions() {
    this.actions.remove();
    this.actions = h('div', { class: 'actions' });
    const s = this.sel;
    if (!s || this.editor.on) return;
    const act = (icon: string, label: string, cls: string, fn: () => void) => h('div', { class: 'act' }, h('button', { class: `gbtn ${cls}`, onclick: fn, 'aria-label': label }, icon), h('span', {}, label));
    const link = (icon: string, label: string, cls: string, href: string) =>
      h('div', { class: 'act' }, h('a', { class: `gbtn ${cls}`, href, target: '_blank', rel: 'noopener', 'aria-label': label, style: { width: '66px', height: '66px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '30px', padding: '0', textDecoration: 'none' } }, icon), h('span', {}, label));
    this.actions.append(
      act('ℹ️', 'Thông tin', 'blue', () => this.openInfo()),
      link('🧭', 'Chỉ đường', 'green', this.directionsUrl()),
      act('✏️', 'Sửa', 'gold', () => {
        this.editor.toggle(true);
        this.editor.onSelect(this.sel);
      }),
    );
    this.root.append(this.actions);
  }

  private selPoint(): [number, number] | null {
    const s = this.sel;
    if (!s) return null;
    if (s.kind === 'building') {
      const b = this.world.getBuilding(s.id);
      return b ? centroid(b.p) : null;
    }
    if (s.kind === 'tree') return [s.x, s.y];
    if (s.kind === 'place') {
      const p = this.world.getPlace(s.id);
      return p ? [p.x, p.y] : null;
    }
    const rd = this.world.getRoad(s.id);
    if (!rd) return null;
    const mid = Math.floor(rd.p.length / 4) * 2;
    return [rd.p[mid], rd.p[mid + 1]];
  }

  /** Link chỉ đường mở Google Maps (chỉ là liên kết, không lấy dữ liệu của Google). */
  private directionsUrl(): string {
    const pt = this.selPoint();
    if (!pt) return 'https://www.google.com/maps';
    const [lon, lat] = xyToLonLat(this.world.meta, pt[0], pt[1]);
    return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`;
  }

  openInfo() {
    const s = this.sel;
    if (!s) return;
    const pt = this.selPoint();
    const [lon, lat] = pt ? xyToLonLat(this.world.meta, pt[0], pt[1]) : [0, 0];
    const rows: [string, string][] = [];
    let title = 'Thông tin';
    const source = (id: string) => {
      if (id.startsWith('e-')) return 'Team HolaVerse thêm';
      const m = /^([wnr])(\d+)$/.exec(id);
      if (!m) return 'Tự sinh';
      const kind = { w: 'way', n: 'node', r: 'relation' }[m[1] as 'w' | 'n' | 'r'];
      return `OpenStreetMap ${kind}/${m[2]}`;
    };
    if (s.kind === 'building') {
      const b = this.world.getBuilding(s.id) as Building;
      title = b.n || TYPE_NAME[b.t];
      const a = area(b.p);
      rows.push(['Loại', TYPE_NAME[b.t] ?? b.t], ['Số tầng', String(b.l)], ['Chiều cao', `${b.h} m`], ['Diện tích đế', `${Math.round(a).toLocaleString('vi-VN')} m²`], ['Diện tích sàn', `~${Math.round(a * b.l).toLocaleString('vi-VN')} m²`]);
      if (b.tags) for (const [k, v] of Object.entries(b.tags)) if (k.startsWith('addr')) rows.push(['Địa chỉ', v]);
      if (WorldModel.isDecor(b.id)) {
        title = 'Nhà dân (minh hoạ)';
        rows.length = 0;
        rows.push(['Số tầng', String(b.l)], ['Nguồn', 'Tự sinh cho làng chưa có nhà trên OpenStreetMap'], ['Muốn sửa', 'Sửa bản đồ → chọn nhà → Biến thành nhà thật']);
      } else rows.push(['Nguồn', source(b.id)]);
    } else if (s.kind === 'place') {
      const p = this.world.getPlace(s.id) as Place;
      title = p.n;
      rows.push(['Loại', placeSub(p)]);
      if (p.area) rows.push(['Diện tích', `${(area(p.area) / 10000).toFixed(1)} ha`]);
      rows.push(['Nguồn', source(p.id)]);
    } else if (s.kind === 'road') {
      const rd = this.world.getRoad(s.id) as Road;
      title = rd.n || ROAD_NAME[rd.c];
      rows.push(['Cấp đường', ROAD_NAME[rd.c]], ['Bề rộng', `${rd.w} m`], ['Chiều dài', `${Math.round(length(rd.p)).toLocaleString('vi-VN')} m`]);
      if (rd.o) rows.push(['Chiều', 'Một chiều (nửa đường đôi)']);
      if (rd.u) rows.push(['Mặt đường', 'Đất, đá']);
      if (rd.b === 1) rows.push(['Công trình', 'Cầu']);
      rows.push(['Nguồn', source(rd.id)]);
    } else {
      title = TREE_NAMES[s.v];
      const kind = this.world.kindAt(s.x, s.y);
      rows.push(['Đất', KINDS[kind].name], ['Nguồn', s.id.startsWith('t') ? 'Team trồng' : 'Tự mọc theo loại đất']);
    }
    rows.push(['Toạ độ', `${lat.toFixed(6)}, ${lon.toFixed(6)}`]);
    const dl = h('dl', { class: 'kv' });
    for (const [k, v] of rows) dl.append(h('dt', {}, k), h('dd', {}, v));
    const osm = /^([wnr])(\d+)$/.exec(s.id);
    sheet(this.root, title, [
      dl,
      osm
        ? h('a', { class: 'gbtn ghost sm', href: `https://www.openstreetmap.org/${{ w: 'way', n: 'node', r: 'relation' }[osm[1] as 'w']}/${osm[2]}`, target: '_blank', rel: 'noopener', style: { justifySelf: 'start', textDecoration: 'none' } }, 'Xem trên OpenStreetMap ↗')
        : null,
    ]);
  }

  openRegions() {
    const places = [...this.world.places()];
    const campuses = places.filter((p) => p.k === 'campus').sort((a, b) => (/FPT/.test(b.n) ? 1 : 0) - (/FPT/.test(a.n) ? 1 : 0) || (b.area ? area(b.area) : 0) - (a.area ? area(a.area) : 0));
    const villages = places.filter((p) => p.k === 'town' || p.k === 'village').sort((a, b) => a.n.localeCompare(b.n, 'vi'));
    let close = () => {};
    const row = (p: Place, icon: string, zoom: number) =>
      h('button', {
        class: 'row',
        onclick: () => {
          close();
          this.r.cam.flyTo(p.x, p.y, zoom, 1400);
          this.select({ kind: 'place', id: p.id });
        },
      }, h('span', { class: 'em' }, icon), h('div', {}, p.n, h('small', {}, placeSub(p) + (p.area ? ` · ${(area(p.area) / 10000).toFixed(0)} ha` : ''))));
    const cur = this.world.meta.id;
    const zoneCards = this.zones.length > 1
      ? h('div', { class: 'zones' }, ...this.zones.map((z) =>
          h('button', {
            class: `zone${z.id === cur ? ' on' : ''}`,
            onclick: () => {
              if (z.id === cur) {
                close();
                this.showWhole();
              } else void this.switchZone(z.id);
            },
          },
          h('div', { class: 'zb' }, ZONE_BADGE[z.id] ?? '🎓'),
          h('div', {}, h('b', {}, z.name), h('small', {}, z.subtitle ?? ''), h('i', {}, `${(z.width / 1000).toFixed(1)} × ${(z.height / 1000).toFixed(1)} km · ${z.buildings} toà OSM${z.id === cur ? ' · đang xem' : ''}`)),
          )))
      : null;
    close = sheet(this.root, this.zones.length > 1 ? 'Các khu trường đại học' : 'Khu vực Hòa Lạc', [
      zoneCards ? h('div', { class: 'note' }, 'Mỗi khu là một hòn đảo riêng của thế giới. Chọn khu để chuyển tới.') : h('div', { class: 'note' }, 'Mỗi trường là một cụm của thế giới. Chọn để bay tới.'),
      zoneCards,
      campuses.length ? h('h3', { style: { margin: '6px 0 0', fontFamily: 'var(--font)' } }, zoneCards ? 'Trong khu này' : 'Trường') : null,
      h('div', { class: 'list' }, ...campuses.slice(0, 14).map((p) => row(p, /FPT/.test(p.n) ? '🟧' : '🎓', 0.5))),
      villages.length ? h('h3', { style: { margin: '6px 0 0', fontFamily: 'var(--font)' } }, 'Làng, xã') : null,
      h('div', { class: 'list' }, ...villages.map((p) => row(p, '🏡', 0.3))),
    ]);
  }

  private drawSelectionOverlay(ctx: CanvasRenderingContext2D, cam: Renderer['cam']) {
    const s = this.sel;
    if (!s) return;
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
    if (s.kind === 'road') {
      const rd = this.world.getRoad(s.id);
      if (!rd) return;
      ctx.beginPath();
      for (let i = 0; i < rd.p.length; i += 2) {
        const [x, y] = cam.toScreen(rd.p[i], rd.p[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(255,225,77,${0.45 + 0.3 * pulse})`;
      ctx.lineWidth = Math.max(5, rd.w * cam.zoom * KX * 1.2);
      ctx.stroke();
    } else if (s.kind === 'place') {
      const p = this.world.getPlace(s.id);
      if (!p?.area) return;
      ctx.beginPath();
      for (let i = 0; i < p.area.length; i += 2) {
        const [x, y] = cam.toScreen(p.area[i], p.area[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,225,77,0.10)';
      ctx.fill();
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -performance.now() / 40;
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (s.kind === 'building') {
      const b = this.world.getBuilding(s.id);
      if (!b) return;
      const bb = bbox(b.p);
      const pad = 2;
      const corners = [[bb.x0 - pad, bb.y0 - pad], [bb.x1 + pad, bb.y0 - pad], [bb.x1 + pad, bb.y1 + pad], [bb.x0 - pad, bb.y1 + pad]];
      ctx.beginPath();
      corners.forEach(([x, y], i) => {
        const [px, py] = cam.toScreen(x, y);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.closePath();
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private toggleDebug() {
    if (this.debugEl) {
      this.debugEl.remove();
      this.debugEl = null;
    } else {
      this.debugEl = h('div', { class: 'debug' });
      this.root.append(this.debugEl);
    }
  }

  toast(msg: string) {
    toast(this.root, msg);
  }
}

export function placeSub(p: Place): string {
  if (p.k === 'campus') return 'Khuôn viên trường';
  if (p.k === 'town') return 'Thị trấn, phường';
  if (p.k === 'village') return 'Làng, xã';
  if (p.k === 'hamlet') return 'Thôn, xóm';
  const g: Record<string, string> = { food: 'Ăn uống', shop: 'Mua sắm', school: 'Giáo dục', health: 'Y tế', money: 'Ngân hàng', fuel: 'Cây xăng', worship: 'Tâm linh', gov: 'Cơ quan', lodging: 'Lưu trú', office: 'Văn phòng', other: 'Địa điểm' };
  return `${POI_ICON[p.g ?? 'other'] ?? ''} ${g[p.g ?? 'other'] ?? 'Địa điểm'}`;
}
