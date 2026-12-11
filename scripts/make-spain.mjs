/**
 * make-spain.mjs — genera src/data/spain.json (contorno de España) a partir de
 * Natural Earth 1:10m (dominio público, paquete `world-atlas`).
 *
 * - Proyección equirectangular corregida a la latitud de España (cos 40°).
 * - Canarias se recolocan en un recuadro abajo a la izquierda, como en los mapas de España.
 * - Coordenadas normalizadas: el lado mayor del mapa mide 2 (de -1 a 1), Y hacia arriba.
 *
 * Uso: node scripts/make-spain.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { feature } from 'topojson-client';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topo = JSON.parse(await readFile(path.join(ROOT, 'node_modules/world-atlas/countries-10m.json'), 'utf8'));
const countries = feature(topo, topo.objects.countries);
const spain = countries.features.find((f) => f.id === '724' || f.properties?.name === 'Spain');
if (!spain) throw new Error('España no encontrada en world-atlas');

const LAT0 = 40;
const K = Math.cos((LAT0 * Math.PI) / 180);
const project = ([lon, lat]) => [lon * K, lat];

const polys = spain.geometry.type === 'Polygon' ? [spain.geometry.coordinates] : spain.geometry.coordinates;
let rings = [];
for (const poly of polys) for (const ring of poly) rings.push(ring);

// Ceuta y Melilla (en África, diminutas) fuera; Canarias aparte
const centroid = (r) => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);
const canary = rings.filter((r) => centroid(r)[1] < 30);
rings = rings.filter((r) => centroid(r)[1] >= 35.95); // fuera Ceuta, Melilla y Alborán (diminutas)

let main = rings.map((r) => r.map(project));
let can = canary.map((r) => r.map(project));

const bbox = (rs) => {
  let a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rs) for (const [x, y] of r) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
  return a;
};
const bm = bbox(main);
const bc = bbox(can);
// Canarias: recuadro bajo la esquina inferior izquierda de la península
const dx = bm[0] - bc[0];
const dy = bm[1] - 0.4 - bc[3];
can = can.map((r) => r.map(([x, y]) => [x + dx, y + dy]));

// Simplificación ligera (distancia mínima entre vértices)
const EPS = 0.012;
const simplify = (r) => {
  const out = [r[0]];
  for (const p of r) {
    const q = out[out.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= EPS) out.push(p);
  }
  return out.length >= 3 ? out : null;
};
const all = [...main, ...can].map(simplify).filter(Boolean);

// Normalizar a [-1, 1]
const b = bbox(all);
const cx = (b[0] + b[2]) / 2;
const cy = (b[1] + b[3]) / 2;
const s = 2 / Math.max(b[2] - b[0], b[3] - b[1]);
const norm = ([x, y]) => [+((x - cx) * s).toFixed(4), +((y - cy) * s).toFixed(4)];
const out = {
  source: 'Natural Earth 1:10m (dominio público) vía world-atlas',
  width: +((b[2] - b[0]) * s).toFixed(4),
  height: +((b[3] - b[1]) * s).toFixed(4),
  madrid: norm(project([-3.7038, 40.4168])),
  canaryBox: [norm([bc[0] + dx - 0.25, bc[1] + dy - 0.25]), norm([bc[2] + dx + 0.25, bc[3] + dy + 0.25])],
  rings: all.map((r) => r.map(norm)),
};
await mkdir(path.join(ROOT, 'src/data'), { recursive: true });
await writeFile(path.join(ROOT, 'src/data/spain.json'), JSON.stringify(out));
console.log(`[spain] ${out.rings.length} polígonos, ${out.rings.reduce((a, r) => a + r.length, 0)} vértices → src/data/spain.json`);
