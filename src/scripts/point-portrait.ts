/**
 * Retrato de puntos WebGL (three.js) + historia al hacer scroll
 * --------------------------------------------------------------
 * - Descarga public/portrait.bin con progreso REAL (ReadableStream) y lo muestra en un anillo SVG.
 * - Al llegar al 100 %, cada punto sale de ese mismo anillo y vuela a su sitio.
 * - Al aterrizar, una banda diagonal de luz barre el busto una vez.
 * - El cursor es una luz y la cabeza gira para mirarlo.
 * - El busto ocupa el 90 % del alto de la pantalla y llega hasta el borde inferior.
 * - Al hacer scroll, los MISMOS puntos se transforman: retrato → globo → mapa de España →
 *   doble hélice (ADN) → vórtice → marco alrededor del contacto (ver shapes.ts).
 * - Polvo flotante de fondo + grano de película (CSS).
 */
import * as THREE from 'three';
import { buildShapes } from './shapes';

interface PortraitData {
  count: number;
  scale: number;
  positions: Int16Array;
  normals: Int8Array;
  tone: Uint8Array;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

const FOV = 30;
const CAM_DIST = 5;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth01 = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const lerp = THREE.MathUtils.lerp;

// ------------------------------------------------------------------ descarga con progreso real
async function download(url: string, expectedBytes: number, onProgress: (p: number) => void) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url}: ${res.status}`);
  const total = expectedBytes || Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) {
    const buf = await res.arrayBuffer();
    onProgress(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(clamp01(got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  onProgress(1);
  return out.buffer;
}

function parse(buffer: ArrayBuffer): PortraitData {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'DOT1') throw new Error('portrait.bin no válido');
  const count = view.getUint32(4, true);
  const scale = view.getFloat32(8, true);
  const positions = new Int16Array(buffer, 16, count * 3);
  const normals = new Int8Array(buffer, 16 + count * 6, count * 3);
  const tone = new Uint8Array(buffer, 16 + count * 9, count);
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3] * scale;
    const y = positions[i * 3 + 1] * scale;
    if (x < bounds.minX) bounds.minX = x;
    if (x > bounds.maxX) bounds.maxX = x;
    if (y < bounds.minY) bounds.minY = y;
    if (y > bounds.maxY) bounds.maxY = y;
  }
  return { count, scale, positions, normals, tone, bounds };
}

// ------------------------------------------------------------------ shaders
const dotsVertex = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform float uProgress;   // 0 = en el anillo, 1 = en su sitio
  uniform float uRing;       // radio del anillo en unidades de mundo
  uniform vec3  uRingCenter;
  uniform float uSize;       // tamaño base en px CSS
  uniform float uPortraitK;  // tamaño extra de los puntos del retrato (en móvil vertical el retrato es grande)
  uniform float uPixelRatio;
  uniform float uRefDist;    // distancia de referencia para la atenuación
  uniform float uShine;      // posición de la banda de luz (arriba → abajo)
  uniform vec3  uLight;      // luz del cursor (mundo)
  uniform float uLightOn;
  uniform float uToneMix;    // cuánto se nota el tono de la foto (pelo, cejas, barba)
  uniform float uMotion;     // 0 si prefers-reduced-motion
  uniform float uGain;       // brillo global
  uniform float uShapeK;     // compensa el brillo de las formas según el nº de puntos (ajustadas con 66k)

  // --- historia al hacer scroll
  uniform float uM1, uM2, uM3, uM4, uM5;   // retrato→globo→mapa→cinta→vórtice→marco
  uniform float uHw;                       // alto visible (mundo) a la distancia del plano z=0
  uniform float uWw;                       // ancho visible
  uniform float uTurb;                     // turbulencia por velocidad de scroll
  uniform vec3  uGlobeC;  uniform float uGlobeR;  uniform float uGlobeRot;
  uniform vec3  uMapC;    uniform float uMapS;    uniform vec2  uMapRot;
  uniform float uWaveY;   uniform float uWaveW;   uniform float uWaveA;  uniform float uWaveShift;
  uniform vec3  uSpiralC; uniform float uSpiralR; uniform float uSpiralSpin;
  uniform vec3  uRectC;   uniform vec2  uRectH;   uniform float uRectT;

  attribute float aTone;
  attribute vec3 aRand;
  attribute vec3 aGlobe;
  attribute vec3 aMap;
  attribute vec3 aWave;
  attribute vec3 aSpiral;
  attribute vec3 aRect;

  varying float vB;
  varying float vA;

  float hash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }

  // transición "en rodajas": cada banda horizontal empieza a su tiempo y se desliza de lado
  float sliceT(float m, float y, float seed) {
    float band = floor(y / uHw * 11.0);
    float start = hash(band * 1.31 + seed) * 0.45 + aRand.x * 0.08;
    return smoothstep(start, start + 0.45, m);
  }
  float sliceShift(float t, float y, float seed) {
    float band = floor(y / uHw * 11.0);
    return (hash(band * 7.7 + seed * 3.1) - 0.5) * uWw * 0.55 * sin(3.14159265 * t);
  }

  vec3 globePos(out vec3 n) {
    n = rotY(uGlobeRot) * rotX(0.35) * aGlobe;
    return uGlobeC + n * uGlobeR;
  }
  vec3 mapPos() {
    // relieve muy suave que ondula despacio
    float wave = sin(aMap.x * 3.0 + uTime * 0.6) * sin(aMap.y * 2.5 - uTime * 0.4) * 0.012 * uMotion;
    vec3 m = vec3(aMap.xy, (aRand.y - 0.5) * 0.01 + wave) * uMapS;
    return uMapC + rotY(uMapRot.x) * rotX(uMapRot.y) * m;
  }
  // doble hélice: dos hebras que giran alrededor del mismo eje, media vuelta desfasadas,
  // y peldaños que las unen pasando por el centro (como los pares de bases del ADN)
  vec3 wavePos(out float isRung) {
    float u = aWave.x;
    float v = aWave.y;
    float kind = floor(aWave.z);
    float j = fract(aWave.z);
    isRung = step(1.5, kind);
    float uu = u + uWaveShift;
    float env = 0.55 + 0.45 * sin(u * 3.14159265);
    float phi = uu * 6.2831853 * 1.1 + uTime * 0.35;
    vec2 c0 = vec2(sin(phi), cos(phi) * 0.6) * uWaveA * env;   // centro de la hebra 0 en (y, z)
    vec2 c1 = -c0;                                            // hebra 1: el punto opuesto
    float bw = uWaveA * 0.42 * env;
    vec2 yz;
    if (isRung > 0.5) {
      yz = mix(c0, c1, j) + vec2(v * 0.05, (j - 0.5) * 0.1) * bw;
    } else {
      vec2 c = kind < 0.5 ? c0 : c1;
      float tw = uu * 6.2831853 * 0.9 - uTime * 0.3 + kind * 1.9;
      yz = c + v * bw * vec2(cos(tw), sin(tw)) + vec2((j - 0.5) * 0.012, (j - 0.5) * 0.06);
    }
    vec3 p = vec3((u - 0.5) * uWaveW, yz);
    float c = cos(0.2), s = sin(0.2);
    p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    p.y += uWaveY;
    return p;
  }
  vec3 spiralPos() {
    float r = aSpiral.x;
    float th = aSpiral.y + r * 7.0 + uSpiralSpin / (0.35 + r);   // el giro se frena antes del contacto
    float R = uSpiralR * (0.06 + 0.94 * r);
    vec3 p = vec3(cos(th) * R, sin(th) * R, -(1.0 - r) * uSpiralR * 1.4);
    p += (aSpiral.z - 0.5) * uSpiralR * 0.05;
    return uSpiralC + rotY(0.45) * rotX(-0.25) * p;
  }
  // marco suave: los puntos recorren el perímetro (más o menos por igual en cada lado)
  // con una dispersión uniforme a ambos lados, así las esquinas quedan limpias
  vec3 rectPos() {
    float hx = uRectH.x, hy = uRectH.y;
    float per = 4.0 * (hx + hy);
    float top = mix(2.0 * hx / per, 0.25, 0.15);
    float side = mix(2.0 * hy / per, 0.25, 0.15);
    float t = fract(aRect.x + top * 0.5);   // la costura cae a mitad de un lado, no en una esquina
    vec2 p;
    if (t < top) p = vec2(mix(-hx, hx, t / top), hy);
    else if (t < top + side) p = vec2(hx, mix(hy, -hy, (t - top) / side));
    else if (t < 2.0 * top + side) p = vec2(mix(hx, -hx, (t - top - side) / top), -hy);
    else p = vec2(-hx, mix(-hy, hy, (t - 2.0 * top - side) / side));
    vec2 jit = vec2(aRect.z * 2.0 - 1.0, fract(aRect.z * 91.7 + aRect.y * 13.3) * 2.0 - 1.0);
    jit *= 1.0 + 0.12 * sin(uTime * 0.8 + aRect.x * 40.0) * uMotion;   // respira muy despacio
    return uRectC + vec3(p + jit * uRectT, jit.x * uRectT * 1.2);
  }
  void main() {
    vec3 p = position * uScale;
    vec3 n = normalize(normal);

    // respiración sutil a lo largo de la normal
    p += n * sin(uTime * 1.1 + aRand.x * 6.2831853) * 0.004 * uMotion;

    vec4 world = modelMatrix * vec4(p, 1.0);
    vec3 wn = normalize(mat3(modelMatrix) * n);

    // --- intro: ángulo de salida y retraso salen del MISMO número aleatorio
    float delay = aRand.x * 0.55;
    float t = clamp((uProgress - delay) / 0.45, 0.0, 1.0);
    float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
    float ang = aRand.x * 6.2831853 + 1.5707963;
    vec3 ringPos = uRingCenter + vec3(cos(ang), sin(ang), 0.0) * uRing * (1.0 + (aRand.y - 0.5) * 0.05);
    vec3 wp = mix(ringPos, world.xyz, e);
    wp.z += sin(e * 3.14159265) * (aRand.z - 0.5) * 1.4;   // arco en vuelo

    // --- sombreado: casi todo gris uniforme + luz principal + luz del cursor + borde
    vec3 viewDir = normalize(cameraPosition - wp);
    float facing = dot(wn, viewDir);
    float key = max(dot(wn, normalize(vec3(-0.55, 0.65, 0.75))), 0.0);
    vec3 toL = uLight - wp;
    float ld = length(toL);
    float lit = uLightOn * max(dot(wn, toL / ld), 0.0) * exp(-ld * ld * 1.6);
    float rim = pow(1.0 - max(facing, 0.0), 3.0);

    // base un 15 % más oscura; la luz del cursor (lit) no se toca, así destaca más al pasar
    float b = (0.3 + key * 0.14 + rim * 0.12) * 0.7 + lit * 1.5;
    b *= mix(0.55, 1.0, smoothstep(-0.3, 0.25, facing));
    b *= 0.7 + aRand.z * 0.5;
    // tono de la foto con contraste: así se leen ojos, cejas, barba y pelo
    float tone = smoothstep(0.08, 0.65, aTone);
    b *= mix(1.0, mix(0.2, 1.3, tone), uToneMix);
    b *= uGain;

    // --- barrido de luz diagonal (una sola vez)
    float s = p.y + p.x * 0.45;
    float d = s - uShine;
    float glow = exp(-d * d * 30.0);
    b += glow * 0.9;

    // en el anillo todos brillan igual
    b = mix(0.8, b, e);

    // ================================================================= historia al hacer scroll
    vec3 pos = wp;
    float var = 0.7 + aRand.z * 0.5;

    // 1) retrato → globo (en rodajas)
    vec3 gn;
    vec3 G = globePos(gn);
    float gFacing = dot(gn, normalize(cameraPosition - G));
    float bG = (0.3 + 0.55 * pow(1.0 - abs(gFacing), 2.0)) * mix(0.45, 1.0, step(0.0, gFacing)) * var * uGain;
    float t1 = sliceT(uM1, pos.y, 1.0);
    pos = mix(pos, G, t1);
    pos.x += sliceShift(t1, wp.y, 1.0);
    b = mix(b, bG, t1);

    // 2) globo → mapa de España (en rodajas)
    vec3 M = mapPos();
    float t2 = sliceT(uM2, pos.y, 2.0);
    float y2 = pos.y;
    pos = mix(pos, M, t2);
    pos.x += sliceShift(t2, y2, 2.0);
    float bMap = (0.36 + 0.34 * aMap.z) * (0.85 + aRand.z * 0.3);   // costa algo más brillante, poco ruido
    b = mix(b, bMap * uGain, t2);

    // 3) mapa → doble hélice (fluye de izquierda a derecha)
    float isRung;
    vec3 Wv = wavePos(isRung);
    float s3 = clamp(0.5 + pos.x / uWw, 0.0, 1.0) * 0.45 + aRand.y * 0.1;
    float t3 = smoothstep(s3, s3 + 0.45, uM3);
    pos = mix(pos, Wv, t3);
    pos.y += sin(3.14159265 * t3) * (aRand.z - 0.5) * uHw * 0.25;
    float bRung = 0.5 * (0.75 + 0.25 * sin(uTime * 2.0 - aWave.x * 60.0));   // un brillo recorre los peldaños
    b = mix(b, mix(0.55, bRung, isRung) * var * uGain, t3);

    // 4) cinta → vórtice
    vec3 S = spiralPos();
    float s4 = aRand.y * 0.4;
    float t4 = smoothstep(s4, s4 + 0.6, uM4);
    pos = mix(pos, S, t4);
    b = mix(b, (0.45 + 0.35 * aSpiral.x) * var * uGain, t4);

    // 5) vórtice → marco del contacto (lento y escalonado poco, para que sea suave)
    vec3 R = rectPos();
    float s5 = aRand.x * 0.25;
    float t5 = smoothstep(s5, s5 + 0.75, uM5);
    pos = mix(pos, R, t5);
    pos.z += sin(3.14159265 * t5) * (aRand.z - 0.5) * 0.35;
    b = mix(b, 0.3 * var * uGain, t5);

    // luz del cursor también sobre las otras formas
    float shapeMix = max(max(t1, t2), max(max(t3, t4), t5));
    b *= mix(1.0, uShapeK, shapeMix);
    vec2 dl = pos.xy - uLight.xy;
    b += shapeMix * uLightOn * exp(-dot(dl, dl) * 7.0) * 0.9;

    // turbulencia al hacer scroll rápido
    pos += (vec3(hash(aRand.x * 91.7), hash(aRand.y * 57.3), hash(aRand.z * 13.1)) - 0.5)
         * uTurb * uHw * 0.06 * sin(uTime * 3.0 + aRand.x * 20.0);

    vB = b;
    vA = mix(0.22, 1.0, e);

    vec4 mv = viewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float size = uSize * mix(uPortraitK, 1.0, shapeMix) * mix(1.0, 3.0, pow(aRand.y, 9.0)) * (1.0 + glow * 0.6);
    gl_PointSize = size * uPixelRatio * (uRefDist / -mv.z);
  }
`;

const dotsFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vB;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float a = exp(-r * r * 16.0);
    gl_FragColor = vec4(uColor * vB, a * vA);
  }
`;

const dustVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uOpacity;
  attribute vec3 aRand;
  varying float vA;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.05 + aRand.x * 30.0) * 0.4;
    p.y = mod(p.y + uTime * (0.015 + aRand.y * 0.03) + 3.0, 6.0) - 3.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (1.0 + aRand.z * 2.0) * uPixelRatio * (5.0 / -mv.z);
    vA = uOpacity * (0.08 + aRand.z * 0.25) * smoothstep(3.0, 2.2, abs(p.y));
  }
`;

const dustFragment = /* glsl */ `
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vec3(0.85), exp(-r * r * 12.0) * vA);
  }
`;

// ------------------------------------------------------------------ montaje
export async function initPortrait(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const loaderEl = root.querySelector<HTMLElement>('.loader')!;
  const ringEl = root.querySelector<SVGCircleElement>('.loader-progress')!;
  const valueEl = root.querySelector<HTMLElement>('.loader-value')!;
  const src = root.dataset.src!;
  const expected = Number(root.dataset.bytes || 0);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Comprobar WebGL antes de descargar nada
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  } catch {
    root.classList.add('no-webgl');
    dispatchEvent(new Event('portrait:ready'));
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // --- loader: anillo SVG con progreso real (suavizado para que se vea avanzar)
  const ringR = ringEl.r.baseVal.value;
  const circumference = 2 * Math.PI * ringR;
  ringEl.style.strokeDasharray = `${circumference}`;
  ringEl.style.strokeDashoffset = `${circumference}`;
  let realProgress = 0;
  let shownProgress = 0;
  let loaded = false;
  const loaderDone = new Promise<void>((resolve) => {
    const tick = () => {
      shownProgress += (realProgress - shownProgress) * (reducedMotion ? 1 : 0.12) + 0.002;
      shownProgress = Math.min(shownProgress, realProgress);
      ringEl.style.strokeDashoffset = `${circumference * (1 - shownProgress)}`;
      valueEl.textContent = String(Math.round(shownProgress * 100));
      if (loaded && shownProgress >= 0.999) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  let data: PortraitData;
  try {
    const buffer = await download(src, expected, (p) => (realProgress = p));
    data = parse(buffer);
    realProgress = 1;
    loaded = true;
    await loaderDone;
  } catch (err) {
    console.error(err);
    root.classList.add('no-webgl');
    dispatchEvent(new Event('portrait:ready'));
    return;
  }

  // --- escena
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.set(0, 0, CAM_DIST);
  camera.lookAt(0, 0, 0);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const bustH = data.bounds.maxY - data.bounds.minY;
  const bustCenterY = (data.bounds.maxY + data.bounds.minY) / 2;
  // ancho de la cabeza (orejas incluidas): puntos de la mitad superior del busto
  let headMin = Infinity;
  let headMax = -Infinity;
  for (let i = 0; i < data.count; i++) {
    if (data.positions[i * 3 + 1] * data.scale < data.bounds.minY + 0.5 * bustH) continue;
    const x = data.positions[i * 3] * data.scale;
    if (x < headMin) headMin = x;
    if (x > headMax) headMax = x;
  }
  const headW = headMax - headMin;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3, true));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3, true));
  geometry.setAttribute('aTone', new THREE.BufferAttribute(data.tone, 1, true));
  const rand = new Float32Array(data.count * 3);
  for (let i = 0; i < rand.length; i++) rand[i] = Math.random();
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
  const shapes = buildShapes(data.count);
  geometry.setAttribute('aGlobe', new THREE.BufferAttribute(shapes.globe, 3));
  geometry.setAttribute('aMap', new THREE.BufferAttribute(shapes.map, 3));
  geometry.setAttribute('aWave', new THREE.BufferAttribute(shapes.wave, 3));
  geometry.setAttribute('aSpiral', new THREE.BufferAttribute(shapes.spiral, 3));
  geometry.setAttribute('aRect', new THREE.BufferAttribute(shapes.rect, 3));

  const uniforms = {
    uTime: { value: 0 },
    uScale: { value: data.scale * 32767 },
    uProgress: { value: reducedMotion ? 1 : 0 },
    uRing: { value: 1 },
    uRingCenter: { value: new THREE.Vector3() },
    uSize: { value: 2 },
    uPortraitK: { value: 1 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uRefDist: { value: CAM_DIST },
    uShine: { value: 99 },
    uLight: { value: new THREE.Vector3(0, 0, 2) },
    uLightOn: { value: 0 },
    uToneMix: { value: 0.95 },
    uGain: { value: 1.7 },
    uShapeK: { value: 66000 / data.count },
    uMotion: { value: reducedMotion ? 0 : 1 },
    uColor: { value: new THREE.Color('#e4e1da') },
    // historia
    uM1: { value: 0 },
    uM2: { value: 0 },
    uM3: { value: 0 },
    uM4: { value: 0 },
    uM5: { value: 0 },
    uHw: { value: 1 },
    uWw: { value: 1 },
    uTurb: { value: 0 },
    uGlobeC: { value: new THREE.Vector3() },
    uGlobeR: { value: 1 },
    uGlobeRot: { value: 0 },
    uMapC: { value: new THREE.Vector3() },
    uMapS: { value: 1 },
    uMapRot: { value: new THREE.Vector2() },
    uWaveW: { value: 1 },
    uWaveA: { value: 0.3 },
    uWaveShift: { value: 0 },
    uWaveY: { value: 0 },
    uSpiralC: { value: new THREE.Vector3() },
    uSpiralR: { value: 1 },
    uSpiralSpin: { value: 0 },
    uRectC: { value: new THREE.Vector3() },
    uRectH: { value: new THREE.Vector2(1, 0.4) },
    uRectT: { value: 0.03 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: dotsVertex,
    fragmentShader: dotsFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const pivot = new THREE.Group(); // la cabeza gira alrededor de este punto
  points.position.y = -bustCenterY;
  pivot.add(points);
  scene.add(pivot);

  // --- polvo
  const DUST = 700;
  const dustPos = new Float32Array(DUST * 3);
  const dustRand = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 8;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 6;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 5 - 0.5;
    dustRand[i * 3] = Math.random();
    dustRand[i * 3 + 1] = Math.random();
    dustRand[i * 3 + 2] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aRand', new THREE.BufferAttribute(dustRand, 3));
  const dustUniforms = {
    uTime: { value: 0 },
    uPixelRatio: uniforms.uPixelRatio,
    uOpacity: { value: 0 },
  };
  const dust = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      vertexShader: dustVertex,
      fragmentShader: dustFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  dust.frustumCulled = false;
  scene.add(dust);

  // --- tamaño / encuadre
  let W = 1;
  let H = 1;
  let Hw = 1; // alto visible en el plano z = 0
  let Ww = 1;
  let wpp = 1; // unidades de mundo por píxel CSS
  let portraitScale = 1;
  let portraitBaseY = 0;
  const sections: Record<string, { top: number; height: number }> = {};
  const measureSections = () => {
    for (const id of ['statement', 'world', 'spain', 'how', 'works', 'closing', 'contact']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      sections[id] = { top: (r.top + scrollY) / H, height: r.height / H };
    }
  };
  const resize = () => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    Hw = 2 * CAM_DIST * tanHalf;
    Ww = Hw * camera.aspect;
    wpp = Hw / H;
    uniforms.uHw.value = Hw;
    uniforms.uWw.value = Ww;
    // busto: 90 % del alto y pegado al borde inferior. En pantallas estrechas (móvil en vertical)
    // manda la cabeza: ocupa como mucho el 95 % del ancho y los hombros se cortan por los lados
    portraitScale = Math.min((0.9 * Hw) / bustH, (0.95 * Ww) / headW);
    portraitBaseY = -Hw / 2 + (bustCenterY - data.bounds.minY) * portraitScale - Hw * 0.02;
    uniforms.uSize.value = THREE.MathUtils.clamp(Math.min(H, W * 1.3) / 430, 1.3, 3.2);
    // los puntos del retrato miden según lo grande que se ve el busto (px por unidad), no según el ancho:
    // así el brillo es el mismo en móvil vertical que en ordenador (en ordenador da justo el mismo valor)
    const portraitSize = THREE.MathUtils.clamp((portraitScale * (H / Hw)) / 178, 1.3, 3.2);
    uniforms.uPortraitK.value = portraitSize / uniforms.uSize.value;
    uniforms.uPixelRatio.value = renderer.getPixelRatio();
    // anillo SVG → mundo: 1 px = 2·dist·tan(fov/2)/alto unidades a la profundidad del busto
    const svg = ringEl.ownerSVGElement!;
    const svgBox = svg.getBoundingClientRect();
    if (svgBox.width) {
      const pxPerUnit = svgBox.width / svg.viewBox.baseVal.width;
      const canvasBox = canvas.getBoundingClientRect();
      const cxPx = svgBox.left + svgBox.width / 2 - canvasBox.left - W / 2;
      const cyPx = svgBox.top + svgBox.height / 2 - canvasBox.top - H / 2;
      uniforms.uRingCenter.value.set(cxPx * wpp, -cyPx * wpp, 0);
      uniforms.uRing.value = ringR * pxPerUnit * wpp;
    }
    measureSections();
  };
  resize();
  new ResizeObserver(resize).observe(canvas);
  new ResizeObserver(measureSections).observe(document.body);

  // --- cursor: luz + la cabeza lo mira
  const pointer = new THREE.Vector2(0, 0);
  let pointerActive = false;
  let lightTarget = 0;
  const lightPos = new THREE.Vector3(0, 0, 2);
  const lightGoal = new THREE.Vector3(0, 0, 2);
  const ndc = new THREE.Vector3();
  const aimAt = (clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    pointerActive = true;
    lightTarget = 1;
    // proyectar el cursor sobre un plano delante de la cara
    ndc.set(pointer.x, pointer.y, 0.5).unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    const planeZ = 0.55;
    const k = (planeZ - camera.position.z) / dir.z;
    lightGoal.copy(camera.position).addScaledVector(dir, k);
  };
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch') aimAt(e.clientX, e.clientY);
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => {
    pointerActive = false;
    lightTarget = 0;
  });
  // en táctil la cabeza sigue al dedo (también mientras se hace scroll); al soltar, la luz se apaga
  // y poco después la cabeza vuelve a su balanceo
  let releaseTimer = 0;
  const onTouch = (e: TouchEvent) => {
    const tp = e.touches[0];
    if (!tp) return;
    clearTimeout(releaseTimer);
    aimAt(tp.clientX, tp.clientY);
  };
  const onRelease = (e: TouchEvent) => {
    if (e.touches.length) return;
    lightTarget = 0;
    clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(() => (pointerActive = false), 1500);
  };
  window.addEventListener('touchstart', onTouch, { passive: true });
  window.addEventListener('touchmove', onTouch, { passive: true });
  window.addEventListener('touchend', onRelease, { passive: true });
  window.addEventListener('touchcancel', onRelease, { passive: true });

  // --- elementos HTML que acompañan a las formas
  const globeText = document.querySelector<HTMLElement>('[data-globe-text]');
  const spainLabel = document.querySelector<HTMLElement>('[data-spain-label]');
  const contactBox = document.querySelector<HTMLElement>('[data-contact-box]');
  const toScreen = (x: number, y: number) => [W / 2 + x / wpp, H / 2 - y / wpp];

  // --- traspaso del loader a WebGL
  loaderEl.classList.add('is-done');
  root.classList.add('is-ready');
  dispatchEvent(new Event('portrait:ready')); // libera el scroll (smooth-scroll.ts)
  const introStart = performance.now();
  const INTRO_MS = reducedMotion ? 0 : 2600;
  const SHINE_MS = 1700;

  const timer = new THREE.Timer();
  let yaw = 0;
  let pitch = 0;
  let lastScroll = scrollY;
  let turb = 0;
  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const t = timer.getElapsed();
    const since = performance.now() - introStart;

    uniforms.uTime.value = t;
    dustUniforms.uTime.value = t;

    if (!reducedMotion) {
      uniforms.uProgress.value = clamp01(since / INTRO_MS);
      const shineT = clamp01((since - INTRO_MS + 150) / SHINE_MS);
      // la banda va desde encima del pelo hasta debajo de los hombros
      uniforms.uShine.value =
        shineT <= 0 || shineT >= 1 ? 99 : THREE.MathUtils.lerp(data.bounds.maxY + 0.6, data.bounds.minY - 0.6, easeInOutCubic(shineT));
    }
    dustUniforms.uOpacity.value = clamp01((since - INTRO_MS * 0.6) / 1500);

    // ---------------------------------------------------------- historia según el scroll
    const yv = scrollY / H; // scroll en "pantallas" (alto estable del canvas)
    const sec = (id: string) => sections[id] ?? { top: 99, height: 1 };
    const st = sec('statement');
    const wo = sec('world');
    const sp = sec('spain');
    const how = sec('how');
    const works = sec('works');
    const closing = sec('closing');
    const contact = sec('contact');
    const m1 = smooth01((yv - st.top) / Math.max(wo.top - st.top, 0.01));
    const m2 = smooth01((yv - wo.top - 0.35) / Math.max(sp.top - wo.top - 0.35, 0.01));
    const m3 = smooth01((yv - sp.top - 0.45) / Math.max(how.top - sp.top - 0.45, 0.01));
    const slide = clamp01((yv - works.top) / Math.max(works.height - 1, 0.01));
    const m4 = smooth01((yv - (closing.top - 0.6)) / 0.9);
    // termina justo cuando el contacto queda centrado; empieza al acabar el vórtice
    const m5 = smooth01((yv - (contact.top - 1.3)) / 1.25);
    uniforms.uM1.value = m1;
    uniforms.uM2.value = m2;
    uniforms.uM3.value = m3;
    uniforms.uM4.value = m4;
    uniforms.uM5.value = m5;

    // turbulencia por velocidad de scroll
    const vel = Math.abs(scrollY - lastScroll) / Math.max(dt, 0.001);
    lastScroll = scrollY;
    turb += (clamp01(vel / 2400) - turb) * (1 - Math.exp(-dt / 0.15));
    uniforms.uTurb.value = reducedMotion ? 0 : turb;

    const wide = W >= H;
    // globo: entra por la derecha y se desplaza a la izquierda mientras gira
    const gx = lerp(0.13, -0.13, clamp01((yv - wo.top + 0.6) / 1.6)) * (wide ? Ww : 0.3 * Ww);
    const gR = Math.min(0.33 * Hw, 0.42 * Ww);
    uniforms.uGlobeC.value.set(gx, 0, 0);
    uniforms.uGlobeR.value = gR;
    uniforms.uGlobeRot.value = t * 0.25 + yv * 1.2;
    // mapa de España
    const mapS = Math.min((0.8 * Hw) / (2 / shapes.mapAspect), 0.45 * Ww);
    const my = (yv - sp.top) * 0.12 * Hw; // centrado en horizontal
    uniforms.uMapC.value.set(0, my, 0);
    uniforms.uMapS.value = mapS;
    uniforms.uMapRot.value.set(Math.sin(t * 0.3) * 0.08 + pointer.x * 0.08, -0.12 + pointer.y * 0.05);
    // cinta: cruza toda la pantalla; durante los trabajos se abre y se desplaza
    uniforms.uWaveW.value = Ww * 1.5;
    uniforms.uWaveY.value = wide ? 0 : 0.1 * Hw; // en vertical, por encima del texto
    uniforms.uWaveA.value = 0.17 * Hw * (1 + 1.1 * slide);
    uniforms.uWaveShift.value = slide * 1.4 + yv * 0.08;
    // vórtice
    uniforms.uSpiralC.value.set(wide ? -0.03 * Ww : 0, 0, 0);
    uniforms.uSpiralR.value = Math.min(0.4 * Hw, 0.45 * Ww);
    uniforms.uSpiralSpin.value += dt * 0.45 * (1 - m5) * (reducedMotion ? 0 : 1);
    // marco alrededor del bloque de contacto
    if (contactBox && m5 > 0) {
      const r = contactBox.getBoundingClientRect();
      const cx = (r.left + r.width / 2 - W / 2) * wpp;
      const cy = -(r.top + r.height / 2 - H / 2) * wpp;
      uniforms.uRectC.value.set(cx, cy, 0);
      uniforms.uRectH.value.set((r.width / 2) * wpp, (r.height / 2) * wpp);
      uniforms.uRectT.value = Math.min(Math.max(0.012 * Math.max(r.width, r.height), 0.009 * H), 0.02 * H) * wpp;
    }

    // HTML que acompaña: texto curvo del globo y etiqueta de España
    if (globeText) {
      const ready = clamp01((m1 - 0.85) / 0.15) * (1 - clamp01(m2 / 0.15));
      const [sx, sy] = toScreen(gx, 0);
      const d = (gR / wpp) * 2 * 1.12;
      globeText.style.opacity = ready.toFixed(3);
      globeText.style.width = globeText.style.height = `${d}px`;
      // tamaño de letra igual que el resto de textos (t-30): 1.5625vw en horizontal, 4.6875vw en vertical
      const fontPx = (wide ? 0.015625 : 0.046875) * W;
      globeText.style.setProperty('--ring-font', `${((fontPx * 200) / d).toFixed(2)}px`);
      // gira sola alrededor del globo: una vuelta cada 36 s (como la referencia)
      globeText.style.transform = `translate(${sx - d / 2}px, ${sy - d / 2}px) rotate(${reducedMotion ? 0 : (t * 10) % 360}deg)`;
    }
    if (spainLabel) {
      const ready = clamp01((m2 - 0.9) / 0.1) * (1 - clamp01((m3 - 0.05) / 0.2));
      const [sx, sy] = toScreen(shapes.madrid[0] * mapS, my + shapes.madrid[1] * mapS);
      spainLabel.style.opacity = ready.toFixed(3);
      spainLabel.style.transform = `translate(${sx}px, ${sy}px)`;
    }

    // ---------------------------------------------------------- retrato: encuadre + scroll del hero
    const T = clamp01(yv); // 0 → 1 durante la primera pantalla
    // en horizontal el retrato crece y se aparta a la derecha; en vertical baja un poco para dejar
    // sitio arriba al texto de presentación (si creciera y subiera, se lo taparía)
    const sc = portraitScale * (1 + (wide ? 0.2 : 0.06) * T);
    pivot.scale.setScalar(sc);
    pivot.position.set(T * (wide ? 0.2 : 0.05) * Ww, portraitBaseY + T * (wide ? 0.05 : -0.24) * Hw, 0);

    // mirar al cursor (o balanceo suave sin ratón)
    const intro = uniforms.uProgress.value;
    let yawGoal: number;
    let pitchGoal: number;
    if (pointerActive) {
      yawGoal = pointer.x * 0.42;
      pitchGoal = -pointer.y * 0.18;
    } else {
      yawGoal = reducedMotion ? 0 : Math.sin(t * 0.35) * 0.16;
      pitchGoal = reducedMotion ? 0 : Math.sin(t * 0.23) * 0.04;
    }
    const k = 1 - Math.exp(-dt * 3.2);
    yaw += (yawGoal * intro - yaw) * k;
    pitch += (pitchGoal * intro - pitch) * k;
    pivot.rotation.set(pitch, yaw - 0.6 * T, 0);

    lightPos.lerp(lightGoal, 1 - Math.exp(-dt * 10));
    uniforms.uLight.value.copy(lightPos);
    uniforms.uLightOn.value += (lightTarget * intro - uniforms.uLightOn.value) * (1 - Math.exp(-dt * 4));

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
