/**
 * Formas a las que se transforman los puntos del retrato al hacer scroll.
 * Cada punto del retrato tiene una posición "de reposo" en cada forma; el shader
 * mezcla entre ellas según el scroll. Aquí sólo se generan los parámetros
 * (normalizados); la colocación en pantalla y la animación se hacen en el shader.
 *
 *  aGlobe  : vector unitario sobre la esfera (+ leve grosor)
 *  aMap    : (x, y) del mapa de España normalizado a [-1, 1], z = cercanía a la costa (1 = en la costa)
 *  aWave   : (u a lo largo, v a lo ancho, código): código 0..1 = hebra 0, 1..2 = hebra 1,
 *            2..3 = peldaño (escalón del ADN que une las dos hebras; la parte decimal es
 *            la posición a lo largo del peldaño)
 *  aSpiral : (radio 0..1, ángulo inicial, aleatorio)
 *  aRect   : (posición 0..1 en el perímetro, desvío gaussiano, aleatorio)
 */
import spain from '../data/spain.json';

export interface Shapes {
  globe: Float32Array;
  map: Float32Array;
  wave: Float32Array;
  spiral: Float32Array;
  rect: Float32Array;
  mapAspect: number; // ancho / alto del mapa
  madrid: [number, number];
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rasteriza el contorno de España: máscara + distancia (px) de cada píxel interior a la costa. */
function spainRaster(res: number) {
  const w = Math.round(res * (spain.width / Math.max(spain.width, spain.height)));
  const h = Math.round(res * (spain.height / Math.max(spain.width, spain.height)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  const toPx = (x: number, y: number): [number, number] => [
    ((x / spain.width) * 2 * 0.5 + 0.5) * w,
    (0.5 - (y / spain.height) * 2 * 0.5) * h,
  ];
  for (const ring of spain.rings as number[][][]) {
    ring.forEach(([x, y], i) => {
      const [px, py] = toPx(x, y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }
  ctx.fill('evenodd');
  const data = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  let area = 0;
  for (let i = 0; i < w * h; i++) {
    mask[i] = data[i * 4 + 3] > 127 ? 1 : 0;
    area += mask[i];
  }
  // distancia a la costa (chamfer 3-4, dos pasadas)
  const BIG = 1e6;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = mask[i] ? BIG : 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!dist[i]) continue;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + 3);
      if (y > 0) {
        d = Math.min(d, dist[i - w] + 3);
        if (x > 0) d = Math.min(d, dist[i - w - 1] + 4);
        if (x < w - 1) d = Math.min(d, dist[i - w + 1] + 4);
      }
      dist[i] = d;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!dist[i]) continue;
      let d = dist[i];
      if (x < w - 1) d = Math.min(d, dist[i + 1] + 3);
      if (y < h - 1) {
        d = Math.min(d, dist[i + w] + 3);
        if (x < w - 1) d = Math.min(d, dist[i + w + 1] + 4);
        if (x > 0) d = Math.min(d, dist[i + w - 1] + 4);
      }
      dist[i] = d;
    }
  for (let i = 0; i < w * h; i++) dist[i] /= 3;
  return { mask, dist, area, w, h };
}

const RUNGS = 34; // peldaños a lo largo de toda la hélice (~24 visibles en pantalla)
const RUNG_SHARE = 1 / 6;

export function buildShapes(count: number): Shapes {
  const rand = mulberry32(20260);
  const globe = new Float32Array(count * 3);
  const map = new Float32Array(count * 3);
  const wave = new Float32Array(count * 3);
  const spiral = new Float32Array(count * 3);
  const rect = new Float32Array(count * 3);

  // Mapa: muestreo ESTRATIFICADO (una celda de una rejilla fina por punto, en orden aleatorio)
  // → los puntos quedan repartidos de forma uniforme, sin grumos ni huecos.
  const { mask, dist, area, w, h } = spainRaster(1400);
  const halfW = spain.width / 2;
  const halfH = spain.height / 2;
  const cell = Math.sqrt(area / count);
  const cells: number[] = [];
  for (let cy = 0; cy < h; cy += cell)
    for (let cx = 0; cx < w; cx += cell) {
      const px = Math.min(w - 1, Math.floor(cx + cell / 2));
      const py = Math.min(h - 1, Math.floor(cy + cell / 2));
      if (mask[py * w + px]) cells.push(cx, cy);
    }
  const nCells = cells.length / 2;
  const order = new Uint32Array(nCells);
  for (let i = 0; i < nCells; i++) order[i] = i;
  for (let i = nCells - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const COAST_PX = 7; // ancho de la franja de costa que brilla un poco más

  for (let i = 0; i < count; i++) {
    const o = i * 3;

    // --- globo: reparto uniforme sobre la esfera, con un poco de grosor
    const z = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const thick = 1 + (rand() - 0.5) * 0.025;
    globe[o] = r * Math.cos(a) * thick;
    globe[o + 1] = z * thick;
    globe[o + 2] = r * Math.sin(a) * thick;

    // --- mapa de España: un punto al azar dentro de su celda (y dentro del contorno)
    const c = order[i % nCells] * 2;
    let px = cells[c] + cell / 2;
    let py = cells[c + 1] + cell / 2;
    for (let tries = 0; tries < 6; tries++) {
      const qx = cells[c] + rand() * cell;
      const qy = cells[c + 1] + rand() * cell;
      if (mask[Math.min(h - 1, qy | 0) * w + Math.min(w - 1, qx | 0)]) {
        px = qx;
        py = qy;
        break;
      }
    }
    const d = dist[Math.min(h - 1, py | 0) * w + Math.min(w - 1, px | 0)];
    map[o] = (px / w) * 2 * halfW - halfW;
    map[o + 1] = halfH - (py / h) * 2 * halfH;
    map[o + 2] = Math.max(0, 1 - d / COAST_PX);

    // --- doble hélice (ADN): 1 de cada 6 puntos forma los peldaños, repartidos en RUNGS posiciones fijas
    const v = (rand() + rand() + rand()) / 1.5 - 1; // ~gaussiana en [-1, 1]
    if (rand() < RUNG_SHARE) {
      const k = Math.floor(rand() * RUNGS);
      wave[o] = (k + 0.5 + (rand() - 0.5) * 0.18) / RUNGS;
      wave[o + 1] = v;
      wave[o + 2] = 2 + rand() * 0.999;
    } else {
      wave[o] = rand();
      wave[o + 1] = v;
      wave[o + 2] = (rand() < 0.5 ? 0 : 1) + rand() * 0.999;
    }

    // --- espiral / vórtice: más puntos hacia fuera, brazos en espiral
    spiral[o] = Math.sqrt(rand());
    spiral[o + 1] = rand() * Math.PI * 2;
    spiral[o + 2] = rand();

    // --- marco: posición en el perímetro + desvío gaussiano (borde difuso)
    const u1 = Math.max(rand(), 1e-6);
    const u2 = rand();
    const gauss = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    rect[o] = rand();
    rect[o + 1] = gauss;
    rect[o + 2] = rand();
  }

  return {
    globe,
    map,
    wave,
    spiral,
    rect,
    mapAspect: spain.width / spain.height,
    madrid: spain.madrid as [number, number],
  };
}
