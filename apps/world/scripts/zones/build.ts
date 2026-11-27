/**
 * Cắt bản đồ Hòa Lạc (lớp 1) thành các khu trường đại học nhỏ, mỗi khu một hòn đảo.
 *
 *   npm run zones:build
 *
 * Đọc public/worlds/hoalac/ (kết quả của osm:build), ghi public/worlds/<khu>/ và
 * public/worlds/index.json. Khu nào đã có edits.json thì giữ nguyên file đó.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { area, centroid, distToPolyline, pointInPolygon, round1, type Flat } from '../../src/world/geom';
import { clipPolygonRect, clipPolyline, islandOutline } from '../../src/world/island';
import type { Building, Place, Road, Waterway, WorldMeta, ZoneIndex } from '../../src/world/types';
import { DEFAULT_ZONE, PARENT, ZONES } from './zones';

const here = dirname(fileURLToPath(import.meta.url));
const worldsDir = resolve(here, '../../public/worlds');
const srcDir = join(worldsDir, PARENT);
const readJson = <T>(f: string): T => JSON.parse(readFileSync(join(srcDir, f), 'utf8')) as T;

const meta = readJson<WorldMeta>('world.json');
const roads = readJson<Road[]>(meta.files.roads);
const buildings = readJson<Building[]>(meta.files.buildings);
const places = readJson<Place[]>(meta.files.places);
const water = readJson<Waterway[]>(meta.files.water);
const terrain = PNG.sync.read(readFileSync(join(srcDir, meta.files.terrain)));
const CELL = meta.cellSize;

const index: ZoneIndex = { version: 1, default: DEFAULT_ZONE, zones: [] };

for (const z of ZONES) {
  const [X0, Y0, X1, Y1] = z.rect;
  if ([X0, Y0, X1, Y1].some((v) => v % CELL !== 0)) throw new Error(`Khung khu ${z.id} phải chia hết cho ${CELL} m`);
  const W = X1 - X0;
  const H = Y1 - Y0;
  const cols = W / CELL;
  const rows = H / CELL;
  const island = islandOutline(W, H, z.corner, z.seed);
  const inIsland = (x: number, y: number) => pointInPolygon(x, y, island);
  const shift = (p: Flat): Flat => p.map((v, i) => (i % 2 ? v - Y0 : v - X0));
  const near = (p: Flat) => {
    for (let i = 0; i < p.length; i += 2) if (p[i] > X0 - 50 && p[i] < X1 + 50 && p[i + 1] > Y0 - 50 && p[i + 1] < Y1 + 50) return true;
    return false;
  };

  // ---------- Mặt đất: ô có tâm ngoài đảo (cách mép hơn 4 m) thành "ngoài bản đồ". ----------
  const png = new PNG({ width: cols, height: rows, colorType: 2, inputHasAlpha: false });
  let land = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * CELL;
      const y = (r + 0.5) * CELL;
      const keep = inIsland(x, y) || distToPolyline(x, y, island.concat(island.slice(0, 2))) < 4;
      const si = ((Y0 / CELL + r) * terrain.width + X0 / CELL + c) * 4;
      const di = (r * cols + c) * 4;
      for (let k = 0; k < 3; k++) png.data[di + k] = keep ? terrain.data[si + k] : 0;
      png.data[di + 3] = 255;
      if (keep) land++;
    }
  }

  // ---------- Đường, sông suối: cắt theo viền đảo. ----------
  const outRoads: Road[] = [];
  for (const rd of roads) {
    if (!near(rd.p)) continue;
    const parts = clipPolyline(shift(rd.p), island);
    parts.forEach((p, i) => outRoads.push({ ...rd, id: parts.length > 1 ? `${rd.id}.${i + 1}` : rd.id, p: round1(p) }));
  }
  const outWater: Waterway[] = [];
  for (const w of water) {
    if (!near(w.p)) continue;
    const parts = clipPolyline(shift(w.p), island);
    parts.forEach((p, i) => outWater.push({ ...w, id: parts.length > 1 ? `${w.id}.${i + 1}` : w.id, p: round1(p) }));
  }

  // ---------- Toà nhà: giữ toà nằm trọn trong đảo, cách mép ít nhất 3 m. ----------
  const ring = island.concat(island.slice(0, 2));
  const outBuildings: Building[] = [];
  for (const b of buildings) {
    if (!near(b.p)) continue;
    const p = shift(b.p);
    let ok = true;
    for (let i = 0; i < p.length && ok; i += 2) ok = inIsland(p[i], p[i + 1]) && distToPolyline(p[i], p[i + 1], ring) >= 3;
    if (ok) outBuildings.push({ ...b, p: round1(p) });
  }

  // ---------- Địa danh ----------
  const outPlaces: Place[] = [];
  for (const pl of places) {
    const x = pl.x - X0;
    const y = pl.y - Y0;
    if (!inIsland(x, y)) continue;
    const q: Place = { ...pl, x: Math.round(x), y: Math.round(y) };
    if (pl.area) {
      const a = clipPolygonRect(shift(pl.area), 0, 0, W, H);
      if (a.length >= 6) q.area = round1(a);
      else delete q.area;
    }
    outPlaces.push(q);
  }

  // Điểm mở đầu: tâm khuôn viên chính của khu.
  const focus = places.find((p) => p.k === 'campus' && z.focus.test(p.n));
  let start = { x: W / 2, y: H / 2 };
  if (z.start) start = { x: z.start[0] - X0, y: z.start[1] - Y0 };
  else if (focus?.area) {
    const [cx, cy] = centroid(focus.area);
    if (inIsland(cx - X0, cy - Y0)) start = { x: cx - X0, y: cy - Y0 };
  } else if (focus && inIsland(focus.x - X0, focus.y - Y0)) start = { x: focus.x - X0, y: focus.y - Y0 };

  const zmeta: WorldMeta = {
    id: z.id,
    name: z.name,
    subtitle: z.subtitle,
    version: 1,
    origin: {
      lat: Math.round((meta.origin.lat - Y0 / meta.metersPerDegLat) * 1e7) / 1e7,
      lon: Math.round((meta.origin.lon + X0 / meta.metersPerDegLon) * 1e7) / 1e7,
    },
    metersPerDegLat: meta.metersPerDegLat,
    metersPerDegLon: meta.metersPerDegLon,
    cellSize: CELL,
    cols,
    rows,
    start: { x: Math.round(start.x), y: Math.round(start.y), zoom: 0.45 },
    attribution: meta.attribution,
    source: meta.source,
    files: { ...meta.files },
    parent: { id: PARENT, offset: { x: X0, y: Y0 } },
    island,
  };

  const outDir = join(worldsDir, z.id);
  mkdirSync(outDir, { recursive: true });
  const json = (v: unknown) => JSON.stringify(v);
  writeFileSync(join(outDir, 'world.json'), JSON.stringify(zmeta) + '\n');
  writeFileSync(join(outDir, meta.files.terrain), PNG.sync.write(png, { colorType: 2 }));
  writeFileSync(join(outDir, meta.files.roads), json(outRoads));
  writeFileSync(join(outDir, meta.files.buildings), json(outBuildings));
  writeFileSync(join(outDir, meta.files.places), json(outPlaces));
  writeFileSync(join(outDir, meta.files.water), json(outWater));
  const editsPath = join(outDir, meta.files.edits);
  if (!existsSync(editsPath)) {
    writeFileSync(editsPath, JSON.stringify({ version: 1, world: z.id, terrain: [], roads: { add: [], remove: [], update: {} }, buildings: { add: [], remove: [], update: {} }, trees: { add: [], clear: [] }, places: { add: [], remove: [], update: {} } }, null, 2) + '\n');
  }
  index.zones.push({ id: z.id, name: z.name, subtitle: z.subtitle, path: `${z.id}/`, width: W, height: H, buildings: outBuildings.length });
  const ha = Math.round(area(island) / 1e4);
  console.log(`${z.name}: ${(W / 1000).toFixed(2)} × ${(H / 1000).toFixed(2)} km, đảo ${ha} ha (${Math.round((land / (cols * rows)) * 100)}% ô) · ${outBuildings.length} nhà · ${outRoads.length} đường · ${outWater.length} suối · ${outPlaces.length} địa danh`);
}

writeFileSync(join(worldsDir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Đã ghi ${ZONES.length} khu vào ${worldsDir}`);
