/**
 * Tải dữ liệu OpenStreetMap vùng Hòa Lạc từ Overpass API về data/osm/.
 *
 *   npm run osm:fetch               # tải cả nền (đường, nước, đất) và toà nhà
 *   npm run osm:fetch -- base       # chỉ nền
 *   npm run osm:fetch -- buildings  # chỉ toà nhà (chia ô cho máy chủ đỡ quá tải)
 *
 * Máy chủ Overpass công cộng hay quá tải: script tự thử lại và đổi máy chủ.
 * Dữ liệu OSM theo giấy phép ODbL: luôn ghi "© OpenStreetMap contributors".
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOALAC } from './region';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../data/osm');
const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
const UA = 'HolaVerse-map-builder/0.1 (+https://github.com/Tony-builder/holaverse)';

const [S, W, N, E] = HOALAC.bbox;
const bb = `${S},${W},${N},${E}`;

const BASE = `[out:json][timeout:600][maxsize:1073741824][bbox:${bb}];
(
 way["highway"]; way["waterway"]; way["natural"]; way["landuse"]; way["leisure"]; way["amenity"];
 way["railway"]; way["aeroway"]; way["man_made"]; way["place"]; way["tourism"];
 relation["type"="multipolygon"];
 node["place"]; node["amenity"]; node["shop"]; node["tourism"]; node["office"]; node["craft"]; node["natural"="tree"];
);
out body geom;`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function query(q: string, label: string): Promise<{ elements: { type: string; id: number }[]; osm3s?: unknown }> {
  for (let attempt = 0; attempt < 9; attempt++) {
    const ep = ENDPOINTS[attempt % ENDPOINTS.length];
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 300_000);
    try {
      process.stdout.write(`${label}: thử ${attempt + 1} tại ${new URL(ep).host}… `);
      const r = await fetch(ep, {
        method: 'POST',
        body: new URLSearchParams({ data: q }),
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: ac.signal,
      });
      const text = await r.text();
      if (r.ok && text.trimStart().startsWith('{')) {
        const j = JSON.parse(text);
        if (j.remark && /error|timed out/i.test(j.remark)) throw new Error(j.remark);
        console.log(`${j.elements.length} phần tử`);
        return j;
      }
      console.log(`lỗi ${r.status}`);
    } catch (e) {
      console.log(`lỗi ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error(`${label}: hết lượt thử`);
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const what = process.argv[2] ?? 'all';
  if (what === 'all' || what === 'base') {
    const j = await query(BASE, 'Nền');
    writeFileSync(join(outDir, 'hoalac-osm-base.json'), JSON.stringify(j));
  }
  if (what === 'all' || what === 'buildings') {
    const NX = 4;
    const NY = 3;
    const all = new Map<string, unknown>();
    let osm3s: unknown;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const t = [S + ((N - S) * j) / NY, W + ((E - W) * i) / NX, S + ((N - S) * (j + 1)) / NY, W + ((E - W) * (i + 1)) / NX].map((v) => v.toFixed(5)).join(',');
        const res = await query(`[out:json][timeout:240];(way["building"](${t});relation["building"](${t}););out body geom;`, `Toà nhà ô ${j * NX + i + 1}/${NX * NY}`);
        osm3s = res.osm3s;
        for (const e of res.elements) all.set(e.type + e.id, e);
      }
    }
    writeFileSync(join(outDir, 'hoalac-osm-buildings.json'), JSON.stringify({ version: 0.6, osm3s, elements: [...all.values()] }));
    console.log(`Toà nhà: ${all.size} phần tử`);
  }
  console.log(`Xong. Chạy tiếp: npm run osm:build`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
