import { pipeline, env } from '@huggingface/transformers';
import sharp from 'sharp';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(process.argv[2] ?? path.join(ROOT, 'scripts/source/portrait.png'));
// 112k: el busto ocupa el 90 % del alto, así la cara mantiene la densidad de puntos
const COUNT = Number(process.argv[3] ?? 112000);
const OUT = path.join(ROOT, 'public/portrait.bin');
const PREVIEW_DIR = path.join(ROOT, 'scripts/.preview');

// --- Parámetros de forma (en unidades de mundo; el busto mide ~2.4 de alto) ---
const WORLD_HEIGHT = 2.4; // alto de la imagen en unidades 3D
const DEPTH_RANGE = 0.62; // profundidad de nariz a fondo de la máscara
const EDGE_ROLL = 0.3; // cuánto se curvan los bordes hacia atrás
const EDGE_RADIUS_PX = 45; // ancho (px) de la zona curvada del borde
const SMOOTH_PASSES = 3; // suavizado del mapa de profundidad

env.cacheDir = path.join(ROOT, 'scripts/.cache'); // el modelo (~100 MB) se guarda aquí la 1ª vez

const log = (...a) => console.log('[bake]', ...a);

// ---------------------------------------------------------------- 1. Imagen
const { data: rgb, info } = await sharp(SRC)
  .flatten({ background: '#ffffff' })
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
log(`imagen ${W}x${H}`);

// ---------------------------------------------------------------- 2. Profundidad
log('estimando profundidad con Depth Anything V2 (CPU)…');
const estimator = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', {
  dtype: 'fp32',
});
const { predicted_depth } = await estimator(SRC);
const [dh, dw] = predicted_depth.dims;
const raw = predicted_depth.data; // profundidad inversa relativa: mayor = más cerca

// Remuestreo bilineal al tamaño de la imagen (por si el modelo devuelve otra resolución)
const depth = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  const fy = ((y + 0.5) / H) * dh - 0.5;
  const y0 = Math.max(0, Math.floor(fy));
  const y1 = Math.min(dh - 1, y0 + 1);
  const ty = Math.min(1, Math.max(0, fy - y0));
  for (let x = 0; x < W; x++) {
    const fx = ((x + 0.5) / W) * dw - 0.5;
    const x0 = Math.max(0, Math.floor(fx));
    const x1 = Math.min(dw - 1, x0 + 1);
    const tx = Math.min(1, Math.max(0, fx - x0));
    const a = raw[y0 * dw + x0] * (1 - tx) + raw[y0 * dw + x1] * tx;
    const b = raw[y1 * dw + x0] * (1 - tx) + raw[y1 * dw + x1] * tx;
    depth[y * W + x] = a * (1 - ty) + b * ty;
  }
}
let dMin = Infinity;
let dMax = -Infinity;
for (const v of depth) {
  if (v < dMin) dMin = v;
  if (v > dMax) dMax = v;
}
for (let i = 0; i < depth.length; i++) depth[i] = (depth[i] - dMin) / (dMax - dMin);

// ---------------------------------------------------------------- 3. Máscara (Otsu + mayor componente)
function otsu(values) {
  const hist = new Float64Array(256);
  for (const v of values) hist[Math.min(255, Math.floor(v * 256))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = i;
    }
  }
  return (thr + 0.5) / 256;
}
const thr = otsu(depth);
let mask = new Uint8Array(W * H);
for (let i = 0; i < mask.length; i++) mask[i] = depth[i] > thr ? 1 : 0;

// Quedarse con el componente conexo más grande y rellenar huecos
function largestComponent(m) {
  const label = new Int32Array(W * H);
  let best = 0;
  let bestSize = 0;
  let next = 0;
  const stack = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || label[i]) continue;
    next++;
    let size = 0;
    stack.push(i);
    label[i] = next;
    while (stack.length) {
      const j = stack.pop();
      size++;
      const x = j % W;
      const y = (j / W) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const k = ny * W + nx;
        if (m[k] && !label[k]) {
          label[k] = next;
          stack.push(k);
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = next;
    }
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = label[i] === best ? 1 : 0;
  return out;
}
function fillHoles(m) {
  // relleno desde los bordes por el fondo; lo que no se alcanza es interior
  const outside = new Uint8Array(W * H);
  const stack = [];
  const push = (x, y) => {
    const k = y * W + x;
    if (!m[k] && !outside[k]) {
      outside[k] = 1;
      stack.push(k);
    }
  };
  for (let x = 0; x < W; x++) {
    push(x, 0);
    push(x, H - 1);
  }
  for (let y = 0; y < H; y++) {
    push(0, y);
    push(W - 1, y);
  }
  while (stack.length) {
    const j = stack.pop();
    const x = j % W;
    const y = (j / W) | 0;
    if (x > 0) push(x - 1, y);
    if (x < W - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < H - 1) push(x, y + 1);
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = outside[i] ? 0 : 1;
  return out;
}
mask = fillHoles(largestComponent(mask));

// ---------------------------------------------------------------- 4. Distancia al borde (chamfer 3-4)
const dist = new Float32Array(W * H);
for (let i = 0; i < dist.length; i++) dist[i] = mask[i] ? 1e9 : 0;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!dist[i]) continue;
    let d = dist[i];
    if (x > 0) d = Math.min(d, dist[i - 1] + 1);
    if (y > 0) d = Math.min(d, dist[i - W] + 1);
    if (x > 0 && y > 0) d = Math.min(d, dist[i - W - 1] + 1.414);
    if (x < W - 1 && y > 0) d = Math.min(d, dist[i - W + 1] + 1.414);
    // los bordes de la imagen no cuentan como borde de la persona salvo arriba
    if (y === 0) d = Math.min(d, 1);
    dist[i] = d;
  }
for (let y = H - 1; y >= 0; y--)
  for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!dist[i]) continue;
    let d = dist[i];
    if (x < W - 1) d = Math.min(d, dist[i + 1] + 1);
    if (y < H - 1) d = Math.min(d, dist[i + W] + 1);
    if (x < W - 1 && y < H - 1) d = Math.min(d, dist[i + W + 1] + 1.414);
    if (x > 0 && y < H - 1) d = Math.min(d, dist[i + W - 1] + 1.414);
    dist[i] = d;
  }

// ---------------------------------------------------------------- 5. Campo Z suavizado + bordes curvados
const px = WORLD_HEIGHT / H; // unidades de mundo por píxel
let z = new Float32Array(W * H);
let inMin = Infinity;
let inMax = -Infinity;
for (let i = 0; i < z.length; i++)
  if (mask[i]) {
    if (depth[i] < inMin) inMin = depth[i];
    if (depth[i] > inMax) inMax = depth[i];
  }
for (let i = 0; i < z.length; i++) {
  if (!mask[i]) continue;
  const dn = (depth[i] - inMin) / (inMax - inMin);
  const t = Math.min(1, dist[i] / EDGE_RADIUS_PX); // 0 en el borde, 1 dentro
  const roll = EDGE_ROLL * (1 - Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)));
  z[i] = dn * DEPTH_RANGE - roll;
}
// Suavizado (box blur separable sólo dentro de la máscara); normales limpias
function blurMasked(src, r) {
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= W || !mask[i + k]) continue;
        s += src[i + k];
        n++;
      }
      tmp[i] = s / n;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= H || !mask[i + k * W]) continue;
        s += tmp[i + k * W];
        n++;
      }
      out[i] = s / n;
    }
  return out;
}
for (let p = 0; p < SMOOTH_PASSES; p++) z = blurMasked(z, 2);

// Normales a partir del gradiente
const nrm = new Float32Array(W * H * 3);
const at = (x, y) => {
  x = Math.min(W - 1, Math.max(0, x));
  y = Math.min(H - 1, Math.max(0, y));
  const i = y * W + x;
  return mask[i] ? z[i] : null;
};
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[i]) continue;
    const c = z[i];
    const l = at(x - 1, y) ?? c - EDGE_ROLL * 0.05;
    const r = at(x + 1, y) ?? c - EDGE_ROLL * 0.05;
    const u = at(x, y - 1) ?? c - EDGE_ROLL * 0.05;
    const d = at(x, y + 1) ?? c - EDGE_ROLL * 0.05;
    const dzdx = (r - l) / (2 * px);
    const dzdy = -(d - u) / (2 * px); // Y de imagen hacia abajo, Y de mundo hacia arriba
    let nx = -dzdx;
    let ny = -dzdy;
    let nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nrm[i * 3] = nx / len;
    nrm[i * 3 + 1] = ny / len;
    nrm[i * 3 + 2] = nz / len;
  }

// ---------------------------------------------------------------- 6. Muestreo ponderado por área 3D
// bounding box de la máscara para centrar
let minX = W, maxX = 0, minY = H, maxY = 0;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    if (mask[y * W + x]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
const cx = (minX + maxX) / 2;
const cy = (minY + maxY) / 2;

const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const weights = new Float64Array(W * H);
let total = 0;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[i]) {
      weights[i] = total; // CDF monótona también fuera de la máscara
      continue;
    }
    const area = 1 / Math.max(0.45, nrm[i * 3 + 2]); // superficies inclinadas tienen más área real
    // desvanecer hombros/pecho para que el busto no acabe en un corte duro
    // el busto llega hasta el borde inferior de la pantalla: sólo se suaviza el último 2 %
    // y los laterales de los hombros, donde la foto se corta
    const fadeY = 1 - smoothstep(H * 0.98, H * 1.0, y);
    const fadeX = 1 - smoothstep(W * 0.36, W * 0.5, Math.abs(x - W / 2)) * smoothstep(H * 0.7, H * 0.9, y);
    // reparto: la cara se lleva la mayor parte de los puntos (rasgos nítidos); el pecho sigue
    // llegando hasta abajo pero más disperso (30 %), como una viñeta
    const focus =
      (1 - smoothstep(H * 0.74, H * 0.99, y)) *
      (1 - smoothstep(W * 0.3, W * 0.49, Math.abs(x - W / 2)) * smoothstep(H * 0.6, H * 0.85, y));
    const w = area * fadeY * fadeX * (0.3 + 0.7 * focus);
    total += w;
    weights[i] = total; // CDF acumulada
  }

// PRNG determinista (mismo resultado en cada bake)
let seed = 1337;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const search = (v) => {
  let lo = 0;
  let hi = weights.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (weights[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

// ---------------------------------------------------------------- tono de cada punto (con rasgos realzados)
// Luminancia de la foto + contraste local (más fuerte alrededor de la boca, para que se lean el bigote
// y la línea de los labios) + los labios, que en gris son casi igual de claros que la piel, se
// oscurecen según lo "rosados" que son: (R−G)+(B−G) separa labio de piel casi a la perfección.
// MOUTH: posición de la boca en la foto fuente, en fracción del ancho/alto (ajústala si cambias de foto).
const MOUTH = { x: 0.508, y: 0.573, rx: 0.131, ry: 0.064 };
const LIP_DARKEN = 10; // cuánto se oscurecen los labios (niveles de 0–255): tono medio, entre piel y bigote
const HAIR_DARKEN = 0.6; // cuánto más oscuro se vuelve el pelo del bigote/perilla (0 = nada)
const toneMap = new Float32Array(W * H);
{
  const N = W * H;
  const lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = 0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];
  // desenfoque de caja separable (radio 10 px) → media local
  const R = 10;
  const tmp = new Float32Array(N);
  const local = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    let sum = 0, cnt = 0;
    for (let x = -R; x < W + R; x++) {
      if (x + R < W) { sum += lum[y * W + x + R]; cnt++; }
      if (x - R - 1 >= 0) { sum -= lum[y * W + x - R - 1]; cnt--; }
      if (x >= 0 && x < W) tmp[y * W + x] = sum / cnt;
    }
  }
  for (let x = 0; x < W; x++) {
    let sum = 0, cnt = 0;
    for (let y = -R; y < H + R; y++) {
      if (y + R < H) { sum += tmp[(y + R) * W + x]; cnt++; }
      if (y - R - 1 >= 0) { sum -= tmp[(y - R - 1) * W + x]; cnt--; }
      if (y >= 0 && y < H) local[y * W + x] = sum / cnt;
    }
  }
  const mx = MOUTH.x * W, my = MOUTH.y * H, rx = MOUTH.rx * W, ry = MOUTH.ry * H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const mouth = Math.exp(-(((x - mx) / rx) ** 2 + ((y - my) / ry) ** 2));
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const lip = Math.min(1, Math.max(0, (r - g + (b - g) - 40) / 25));
      let l = lum[i] + (0.6 + 1.6 * mouth) * (lum[i] - local[i]);
      l -= mouth * lip * LIP_DARKEN;
      l -= mouth * (1 - lip) * Math.max(0, 125 - l) * HAIR_DARKEN; // pelo oscuro (no labio) → más oscuro
      toneMap[i] = Math.min(255, Math.max(0, l));
    }
}

const pos = new Float32Array(COUNT * 3);
const nor = new Float32Array(COUNT * 3);
const tone = new Uint8Array(COUNT);
let zMin = Infinity, zMax = -Infinity;
for (let n = 0; n < COUNT; n++) {
  const i = search(rand() * total);
  const x = i % W;
  const y = (i / W) | 0;
  const jx = rand() - 0.5;
  const jy = rand() - 0.5;
  // z con aproximación lineal dentro del píxel
  const zc = z[i];
  const zr = at(x + 1, y) ?? zc;
  const zd = at(x, y + 1) ?? zc;
  const zz = zc + (zr - zc) * jx + (zd - zc) * jy;
  pos[n * 3] = (x + 0.5 + jx - cx) * px;
  pos[n * 3 + 1] = -(y + 0.5 + jy - cy) * px;
  pos[n * 3 + 2] = zz;
  nor[n * 3] = nrm[i * 3];
  nor[n * 3 + 1] = nrm[i * 3 + 1];
  nor[n * 3 + 2] = nrm[i * 3 + 2];
  tone[n] = Math.round(toneMap[i]);
  if (zz < zMin) zMin = zz;
  if (zz > zMax) zMax = zz;
}
// centrar Z: el pivote de giro queda "dentro" de la cabeza
const zMid = zMin + (zMax - zMin) * 0.45;
for (let n = 0; n < COUNT; n++) pos[n * 3 + 2] -= zMid;

// ---------------------------------------------------------------- 7. Binario cuantizado
let maxAbs = 0;
for (const v of pos) maxAbs = Math.max(maxAbs, Math.abs(v));
const scale = maxAbs / 32767;
const HEADER = 16;
const buf = Buffer.alloc(HEADER + COUNT * 6 + COUNT * 3 + COUNT);
buf.write('DOT1', 0, 'ascii');
buf.writeUInt32LE(COUNT, 4);
buf.writeFloatLE(scale, 8);
buf.writeFloatLE(0, 12); // reservado
let o = HEADER;
for (let k = 0; k < COUNT * 3; k++, o += 2) buf.writeInt16LE(Math.round(pos[k] / scale), o);
for (let k = 0; k < COUNT * 3; k++, o += 1) buf.writeInt8(Math.max(-127, Math.min(127, Math.round(nor[k] * 127))), o);
for (let k = 0; k < COUNT; k++, o += 1) buf.writeUInt8(tone[k], o);
await writeFile(OUT, buf);
log(`escrito ${path.relative(ROOT, OUT)} — ${COUNT} puntos, ${(buf.length / 1024).toFixed(0)} KB`);

// ---------------------------------------------------------------- 8. Previsualización (para revisar sin navegador)
await mkdir(PREVIEW_DIR, { recursive: true });
async function preview(name, yaw) {
  const S = 700;
  const img = new Float32Array(S * S);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let n = 0; n < COUNT; n++) {
    const X = pos[n * 3] * c + pos[n * 3 + 2] * s;
    const Y = pos[n * 3 + 1];
    const NX = nor[n * 3] * c + nor[n * 3 + 2] * s;
    const NZ = -nor[n * 3] * s + nor[n * 3 + 2] * c;
    const u = Math.round(S / 2 + X * (S / 2.8));
    const v = Math.round(S / 2 - Y * (S / 2.8));
    if (u < 0 || v < 0 || u >= S || v >= S) continue;
    const b = 0.35 + 0.65 * Math.max(0, NZ * 0.8 + NX * -0.3);
    img[v * S + u] += b * 0.6;
  }
  const out = Buffer.alloc(S * S);
  for (let k = 0; k < img.length; k++) out[k] = Math.min(255, Math.round(img[k] * 255));
  await sharp(out, { raw: { width: S, height: S, channels: 1 } }).png().toFile(path.join(PREVIEW_DIR, name));
}
await preview('front.png', 0);
await preview('turn.png', 0.5);
log('previews en scripts/.preview/ (front.png, turn.png)');
