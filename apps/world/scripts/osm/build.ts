/**
 * Dựng dữ liệu thế giới từ file OpenStreetMap (định dạng JSON của Overpass).
 *
 *   npm run osm:build                 # đọc data/osm/*.json, ghi public/worlds/hoalac/
 *   npm run osm:build -- a.json b.json
 *
 * Kết quả: world.json, terrain.png, roads.json, buildings.json, places.json, water.json.
 * File edits.json (chỉnh tay của team) không bao giờ bị ghi đè.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { KINDS, K, hexToRgb } from '../../src/world/kinds';
import { frameForBBox, lonLatToXY } from '../../src/world/geo';
import { area, bbox, centroid, pointInPolygon, round1, simplify, simplifyRing, type Flat } from '../../src/world/geom';
import { fillRings, strokePolyline } from '../../src/world/raster';
import type { Building, Place, Road, Waterway, WorldMeta } from '../../src/world/types';
import { classifyArea, classifyBuilding, classifyRoad, classifyWaterway, poiGroup, type Tags } from './classify';
import { HOALAC } from './region';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '../..');
const outDir = join(appDir, 'public/worlds', HOALAC.id);
const CELL = 5;

interface OsmNode { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
interface LatLon { lat: number; lon: number }
interface OsmWay { type: 'way'; id: number; nodes?: number[]; geometry?: (LatLon | null)[]; tags?: Tags }
interface OsmMember { type: string; ref: number; role: string; geometry?: (LatLon | null)[] }
interface OsmRel { type: 'relation'; id: number; members: OsmMember[]; tags?: Tags }
type OsmEl = OsmNode | OsmWay | OsmRel;

// ---------- Đọc file ----------
const args = process.argv.slice(2).filter((a) => a.endsWith('.json'));
const dataDir = join(appDir, 'data/osm');
const inputs = args.length
  ? args
  : existsSync(dataDir)
    ? readdirSync(dataDir).filter((f) => f.endsWith('.json')).map((f) => join(dataDir, f))
    : [];
if (!inputs.length) {
  console.error('Không thấy file OSM. Chạy `npm run osm:fetch` hoặc chép file Overpass JSON vào apps/world/data/osm/.');
  process.exit(1);
}

const nodes = new Map<number, OsmNode>();
const ways = new Map<number, OsmWay>();
const rels = new Map<number, OsmRel>();
let osmTimestamp = '';
for (const f of inputs) {
  const j = JSON.parse(readFileSync(f, 'utf8')) as { elements: OsmEl[]; osm3s?: { timestamp_osm_base?: string } };
  osmTimestamp = j.osm3s?.timestamp_osm_base || osmTimestamp;
  for (const e of j.elements) {
    if (e.type === 'node') nodes.set(e.id, e);
    else if (e.type === 'way') {
      const old = ways.get(e.id);
      if (!old || (!old.geometry && e.geometry)) ways.set(e.id, e);
    } else if (e.type === 'relation') rels.set(e.id, e);
  }
  console.log(`Đọc ${f}: ${j.elements.length} phần tử`);
}

const [S, W, N, E] = HOALAC.bbox;
const frame = frameForBBox(S, W, N, E);
const cols = Math.ceil(frame.width / CELL);
const rows = Math.ceil(frame.height / CELL);
const WIDTH = cols * CELL;
const HEIGHT = rows * CELL;
console.log(`Lưới ${cols} × ${rows} ô (${(WIDTH / 1000).toFixed(2)} × ${(HEIGHT / 1000).toFixed(2)} km)`);

function project(ll: LatLon): [number, number] {
  return lonLatToXY(frame, ll.lon, ll.lat);
}

/** Toạ độ mét của một way; bỏ các điểm thiếu (ngoài vùng tải). */
function wayXY(w: OsmWay): Flat {
  const out: Flat = [];
  if (w.geometry) {
    for (const g of w.geometry) if (g) out.push(...project(g));
  } else if (w.nodes) {
    for (const id of w.nodes) {
      const n = nodes.get(id);
      if (n) out.push(...project(n));
    }
  }
  return out;
}

function memberXY(m: OsmMember): Flat {
  if (m.geometry) {
    const out: Flat = [];
    for (const g of m.geometry) if (g) out.push(...project(g));
    return out;
  }
  const w = ways.get(m.ref);
  return w ? wayXY(w) : [];
}

function isClosed(p: Flat): boolean {
  const n = p.length;
  return n >= 8 && Math.abs(p[0] - p[n - 2]) < 0.01 && Math.abs(p[1] - p[n - 1]) < 0.01;
}

/** Ghép các đoạn way của một multipolygon thành các vòng khép kín. */
function assembleRings(segs: Flat[]): Flat[] {
  const rings: Flat[] = [];
  const pool = segs.filter((s) => s.length >= 4).map((s) => s.slice());
  const same = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) < 0.05 && Math.abs(ay - by) < 0.05;
  while (pool.length) {
    let ring = pool.pop()!;
    let guard = 0;
    while (!isClosed(ring) && guard++ < 10000) {
      const ex = ring[ring.length - 2];
      const ey = ring[ring.length - 1];
      let found = -1;
      let rev = false;
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        if (same(s[0], s[1], ex, ey)) { found = i; break; }
        if (same(s[s.length - 2], s[s.length - 1], ex, ey)) { found = i; rev = true; break; }
      }
      if (found < 0) break;
      let s = pool.splice(found, 1)[0];
      if (rev) {
        const r: Flat = [];
        for (let i = s.length - 2; i >= 0; i -= 2) r.push(s[i], s[i + 1]);
        s = r;
      }
      ring = ring.concat(s.slice(2));
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}

// ---------- 1. Mặt đất ----------
interface AreaItem { kind: number; layer: number; rings: Flat[]; size: number; tags: Tags; id: string }
const areas: AreaItem[] = [];
for (const w of ways.values()) {
  const t = w.tags;
  if (!t) continue;
  const rule = classifyArea(t);
  if (!rule) continue;
  const p = wayXY(w);
  if (!isClosed(p)) continue;
  areas.push({ kind: rule.kind, layer: rule.layer, rings: [p], size: area(p), tags: t, id: 'w' + w.id });
}
for (const r of rels.values()) {
  const t = r.tags;
  if (!t || t.type !== 'multipolygon') continue;
  const rule = classifyArea(t);
  if (!rule) continue;
  const rings = assembleRings(r.members.filter((m) => m.type === 'way').map(memberXY));
  if (!rings.length) continue;
  const size = rings.reduce((s, p) => s + area(p), 0);
  areas.push({ kind: rule.kind, layer: rule.layer, rings, size, tags: t, id: 'r' + r.id });
}
areas.sort((a, b) => a.layer - b.layer || b.size - a.size);

const terrain = new Uint8Array(cols * rows).fill(K.grass);

// Nền từ ảnh vệ tinh (ESA WorldCover) nếu đã chạy `npm run landcover`; OSM vẽ đè lên.
const lcPath = join(appDir, 'data/landcover', `${HOALAC.id}.bin`);
let landcover = false;
if (existsSync(lcPath)) {
  const lc = readFileSync(lcPath);
  if (lc.length === terrain.length) {
    for (let i = 0; i < lc.length; i++) if (lc[i]) terrain[i] = lc[i];
    landcover = true;
    console.log('Dùng lớp phủ ESA WorldCover làm nền');
  } else console.warn('Bỏ qua landcover: kích thước lưới không khớp, chạy lại `npm run landcover`');
}

// Ảnh vệ tinh coi mọi chỗ có nhà là "khu dân cư"; trong khuôn viên trường thì đổi
// thành khuôn viên khi tô vùng campus (lớp 0) ở dưới.
const kindCells = new Map<number, number>();
// Vùng quy hoạch rất rộng (Khu CNC, ĐHQG) phần lớn vẫn là đồi, rừng, ruộng: chỉ đổi
// chỗ ảnh vệ tinh thấy có nhà hoặc cỏ, giữ nguyên rừng, ruộng, nước bên trong.
const ZONE_AREA = 1_000_000;
const zoneReplace: Record<number, Set<number>> = {
  [K.campus]: new Set([K.residential, K.grass, K.scrub]),
  [K.industrial]: new Set([K.residential, K.grass, K.scrub]),
  [K.commercial]: new Set([K.residential, K.grass]),
  [K.residential]: new Set([K.grass, K.scrub, K.bare]),
};
for (const a of areas) {
  const zone = landcover && a.layer === 0 && a.size > ZONE_AREA ? zoneReplace[a.kind] : undefined;
  const n = fillRings(terrain, cols, rows, CELL, a.rings, a.kind, zone ? (old) => zone.has(old) : undefined);
  kindCells.set(a.kind, (kindCells.get(a.kind) ?? 0) + n);
}

// Sông, kênh rộng thì tô vào lưới (nước); suối nhỏ chỉ vẽ dạng đường.
const water: Waterway[] = [];
for (const w of ways.values()) {
  const t = w.tags;
  if (!t) continue;
  const rule = classifyWaterway(t);
  if (!rule) continue;
  const p = wayXY(w);
  if (p.length < 4) continue;
  if (t.tunnel === 'culvert') continue;
  if (rule.w >= 6) strokePolyline(terrain, cols, rows, CELL, p, rule.w, K.water);
  water.push({ id: 'w' + w.id, c: rule.c, w: rule.w, n: t.name, p: round1(simplify(p, 0.8)) });
}

// ---------- 2. Đường ----------
const roads: Road[] = [];
for (const w of ways.values()) {
  const t = w.tags;
  if (!t) continue;
  const rule = classifyRoad(t);
  if (!rule) continue;
  const p = wayXY(w);
  if (p.length < 4) continue;
  const road: Road = { id: 'w' + w.id, c: rule.c, w: rule.w, p: round1(simplify(p, 0.6)) };
  if (t.name) road.n = t.name;
  if (rule.o) road.o = 1;
  if (rule.b) road.b = rule.b;
  if (rule.u) road.u = 1;
  roads.push(road);
}
const ROAD_ORDER = ['steps', 'path', 'footway', 'track', 'service', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
roads.sort((a, b) => ROAD_ORDER.indexOf(a.c) - ROAD_ORDER.indexOf(b.c));

// ---------- 3. Toà nhà ----------
const campusAreas = areas.filter((a) => a.kind === K.campus && a.tags.name);
const buildings: Building[] = [];
function pushBuilding(id: string, ringIn: Flat, t: Tags) {
  if (ringIn.length < 6) return;
  const ring = round1(simplifyRing(ringIn, 0.35));
  if (ring.length < 6) return;
  const a = area(ring);
  if (a < 6) return;
  const c = classifyBuilding(t, a);
  const [cx, cy] = centroid(ring);
  if (cx < 0 || cy < 0 || cx > WIDTH || cy > HEIGHT) return;
  if (c.t === 'other') {
    const ca = campusAreas.find((a) => a.rings.some((r) => pointInPolygon(cx, cy, r)));
    if (ca) {
      const uni = ca.tags.amenity === 'university' || ca.tags.amenity === 'college' || /Đại học|Học viện|Đổi mới/i.test(ca.tags.name ?? '');
      c.t = uni ? 'university' : 'school';
      if (!uni && !t['building:levels']) {
        c.l = Math.min(c.l, 3);
        c.h = Math.round((c.l * 3.3 + 1) * 10) / 10;
      }
    }
  }
  const b: Building = { id, t: c.t, l: c.l, h: c.h, p: ring };
  if (t.name) b.n = t.name;
  const keep: Record<string, string> = {};
  for (const k of ['building', 'amenity', 'shop', 'name', 'name:en', 'building:levels', 'height', 'roof:shape', 'roof:colour', 'building:colour', 'addr:street', 'addr:housenumber']) {
    if (t[k]) keep[k] = t[k];
  }
  if (Object.keys(keep).length) b.tags = keep;
  const rs = t['roof:shape'];
  if (rs === 'flat') b.r = 'flat';
  else if (rs === 'gabled') b.r = 'gable';
  else if (rs === 'hipped' || rs === 'pyramidal') b.r = 'hip';
  if (/^#[0-9a-f]{6}$/i.test(t['roof:colour'] || '')) b.roof = t['roof:colour'];
  if (/^#[0-9a-f]{6}$/i.test(t['building:colour'] || '')) b.wall = t['building:colour'];
  buildings.push(b);
}
for (const w of ways.values()) {
  const t = w.tags;
  if (!t || !t.building || t.building === 'no') continue;
  const p = wayXY(w);
  if (!isClosed(p)) continue;
  pushBuilding('w' + w.id, p, t);
}
for (const r of rels.values()) {
  const t = r.tags;
  if (!t || !t.building || t.building === 'no') continue;
  const rings = assembleRings(r.members.filter((m) => m.type === 'way' && m.role !== 'inner').map(memberXY));
  rings.sort((a, b) => area(b) - area(a));
  if (rings[0]) pushBuilding('r' + r.id, rings[0], t);
}

// ---------- 4. Địa danh ----------
const places: Place[] = [];
const PLACE_KIND: Record<string, Place['k']> = {
  town: 'town', suburb: 'town', village: 'village', quarter: 'village', hamlet: 'hamlet', neighbourhood: 'hamlet', isolated_dwelling: 'hamlet', locality: 'hamlet',
};
function inside(x: number, y: number) {
  return x >= 0 && y >= 0 && x <= WIDTH && y <= HEIGHT;
}
for (const n of nodes.values()) {
  const t = n.tags;
  if (!t || !t.name) continue;
  const [x, y] = project(n);
  if (!inside(x, y)) continue;
  if (t.place && PLACE_KIND[t.place]) {
    places.push({ id: 'n' + n.id, k: PLACE_KIND[t.place], n: t.name, x: Math.round(x), y: Math.round(y) });
    continue;
  }
  const g = poiGroup(t);
  if (g) places.push({ id: 'n' + n.id, k: 'poi', n: t.name, x: Math.round(x), y: Math.round(y), g });
}
for (const a of campusAreas) {
  const outer = a.rings.slice().sort((p, q) => area(q) - area(p))[0];
  const [x, y] = centroid(outer);
  if (!inside(x, y)) continue;
  places.push({ id: a.id, k: 'campus', n: a.tags.name, x: Math.round(x), y: Math.round(y), g: 'school', area: round1(simplifyRing(outer, 2)) });
}
// POI dạng vùng có tên (chợ, chùa, bệnh viện...) lấy tâm làm điểm.
for (const w of ways.values()) {
  const t = w.tags;
  if (!t || !t.name || t.building || t.highway) continue;
  const g = poiGroup(t);
  if (!g || g === 'school') continue;
  const p = wayXY(w);
  if (!isClosed(p)) continue;
  const [x, y] = centroid(p);
  if (inside(x, y)) places.push({ id: 'w' + w.id, k: 'poi', n: t.name, x: Math.round(x), y: Math.round(y), g });
}

// ---------- 5. Ghi file ----------
mkdirSync(outDir, { recursive: true });

const png = new PNG({ width: cols, height: rows, colorType: 2, inputHasAlpha: false });
const rgbOf = KINDS.map((k) => hexToRgb(k.keyColor));
for (let i = 0; i < terrain.length; i++) {
  const [r, g, b] = rgbOf[terrain[i]];
  png.data[i * 4] = r;
  png.data[i * 4 + 1] = g;
  png.data[i * 4 + 2] = b;
  png.data[i * 4 + 3] = 255;
}
writeFileSync(join(outDir, 'terrain.png'), PNG.sync.write(png, { colorType: 2 }));

const fpt = places.find((p) => p.k === 'campus' && /FPT/i.test(p.n));
const start = fpt ? { x: fpt.x, y: fpt.y } : (() => { const [x, y] = lonLatToXY(frame, HOALAC.start.lon, HOALAC.start.lat); return { x: Math.round(x), y: Math.round(y) }; })();

const meta: WorldMeta = {
  id: HOALAC.id,
  name: HOALAC.name,
  version: 1,
  origin: frame.origin,
  metersPerDegLat: Math.round(frame.metersPerDegLat * 1000) / 1000,
  metersPerDegLon: Math.round(frame.metersPerDegLon * 1000) / 1000,
  cellSize: CELL,
  cols,
  rows,
  start: { ...start, zoom: 0.55 },
  attribution: landcover
    ? '© OpenStreetMap contributors (ODbL) · ESA WorldCover 2021 (CC BY 4.0)'
    : '© OpenStreetMap contributors (ODbL)',
  source: { name: 'OpenStreetMap qua Overpass API', fetchedAt: osmTimestamp || new Date().toISOString(), bbox: HOALAC.bbox },
  files: {
    terrain: 'terrain.png',
    roads: 'roads.json',
    buildings: 'buildings.json',
    places: 'places.json',
    water: 'water.json',
    edits: 'edits.json',
  },
};
const json = (v: unknown) => JSON.stringify(v);
writeFileSync(join(outDir, 'world.json'), JSON.stringify(meta, null, 2) + '\n');
writeFileSync(join(outDir, 'roads.json'), json(roads));
writeFileSync(join(outDir, 'buildings.json'), json(buildings));
writeFileSync(join(outDir, 'places.json'), json(places));
writeFileSync(join(outDir, 'water.json'), json(water));
const editsPath = join(outDir, 'edits.json');
if (!existsSync(editsPath)) {
  writeFileSync(editsPath, JSON.stringify({ version: 1, world: HOALAC.id, terrain: [], roads: { add: [], remove: [], update: {} }, buildings: { add: [], remove: [], update: {} }, trees: { add: [], clear: [] }, places: { add: [], remove: [], update: {} } }, null, 2) + '\n');
}

// ---------- Thống kê ----------
const total = cols * rows;
console.log('\nMặt đất:');
const counts = new Map<number, number>();
for (const v of terrain) counts.set(v, (counts.get(v) ?? 0) + 1);
for (const k of KINDS) {
  const c = counts.get(k.id) ?? 0;
  if (c) console.log(`  ${k.name.padEnd(30)} ${((c / total) * 100).toFixed(1).padStart(5)}%  ${((c * CELL * CELL) / 1e6).toFixed(2)} km²`);
}
console.log(`\nĐường: ${roads.length}  Sông suối: ${water.length}  Toà nhà: ${buildings.length}  Địa danh: ${places.length}`);
console.log(`Khuôn viên có tên: ${campusAreas.map((a) => a.tags.name).join(', ') || '(không có)'}`);
console.log(`Điểm mở đầu: ${fpt ? fpt.n : 'mặc định'} (${start.x}, ${start.y})`);
const bb = bbox([0, 0, WIDTH, HEIGHT]);
console.log(`Đã ghi ${outDir} (${bb.x1} × ${bb.y1} m)`);
