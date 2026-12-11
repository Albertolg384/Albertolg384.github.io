import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(process.argv[2] ?? path.join(ROOT, 'Novela Gráfica - Cómic Americano.png'));
const PUB = path.join(ROOT, 'public');

// Encuadre de la cara (en píxeles de la imagen original 843x1264). Ajusta si cambias de imagen.
const CENTER = { x: 430, y: 445 };
const RADIUS = 345;

const crop = await sharp(SRC)
  .extract({
    left: CENTER.x - RADIUS,
    top: CENTER.y - RADIUS,
    width: RADIUS * 2,
    height: RADIUS * 2,
  })
  .resize(1024, 1024)
  .png()
  .toBuffer();

/** Imagen redonda de `size` px con transparencia fuera del círculo y un aro fino oscuro. */
async function round(size, { background } = {}) {
  const ring = Math.max(1, Math.round(size / 40));
  const r = size / 2;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`,
  );
  const outline = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${r}" cy="${r}" r="${r - ring / 2}" fill="none" stroke="#111" stroke-width="${ring}"/></svg>`,
  );
  let img = sharp(crop)
    .resize(size, size, { kernel: 'lanczos3' })
    .composite([
      { input: mask, blend: 'dest-in' },
      { input: outline, blend: 'over' },
    ]);
  if (background) {
    img = sharp(await img.png().toBuffer()).flatten({ background });
  }
  // paleta de 256 colores: misma calidad visual a una fracción del peso
  return img.png({ compressionLevel: 9, palette: size >= 128, quality: 90 }).toBuffer();
}

/** .ico con entradas PNG (soportado por todos los navegadores modernos). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

const sizes = [16, 32, 48];
const icoPngs = await Promise.all(sizes.map(async (size) => ({ size, data: await round(size) })));
await writeFile(path.join(PUB, 'favicon.ico'), ico(icoPngs));
await writeFile(path.join(PUB, 'favicon-32.png'), await round(32));
await writeFile(path.join(PUB, 'favicon-192.png'), await round(192));
await writeFile(path.join(PUB, 'favicon-512.png'), await round(512));
// iOS no respeta la transparencia: círculo sobre el color de fondo del sitio
await writeFile(path.join(PUB, 'apple-touch-icon.png'), await round(180, { background: '#0a0a0b' }));
console.log('[favicon] generados en public/');
