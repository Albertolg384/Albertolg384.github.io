# Portfolio — albertolg384.github.io

Portfolio hecho con [Astro](https://astro.build) y **pnpm**, con un retrato 3D de ~112.000 puntos en WebGL (three.js).

**Inspired by** [ingrassiadaniel.it](https://www.ingrassiadaniel.it) (diseño, recorrido de la página y animaciones)
and [*"Made of dots: WebGL point cloud portrait"*](https://www.avivashishta.com/blog/made-of-dots-webgl-point-cloud-portrait)
(la técnica del retrato de nube de puntos). El código está escrito desde cero, con un pipeline **100 % gratuito y local**.

## Pipeline gratuito (en lugar de Codex + Higgsfield/Tripo)

| Artículo original | Aquí (gratis) |
| --- | --- |
| Foto ; busto de arcilla (Codex) | No hace falta: el mapa de profundidad ya es un "busto sin cara" |
| Busto ; modelo 3D (Higgsfield / Tripo) | **Depth Anything V2** (open source, Apache-2.0) en tu CPU con `@huggingface/transformers` |
| `MeshSurfaceSampler` | Muestreo ponderado por área 3D sobre el mapa de profundidad |
| Bake a binario (680 KB) | `public/portrait.bin` (≈645 KB: posiciones int16, normales int8, tono uint8) |

La foto original **no se publica**: sólo se sube el `.bin` con los puntos.

## Comandos

```sh
corepack pnpm install     # instala dependencias (pnpm vía corepack, incluido en Node)
corepack pnpm dev         # http://localhost:4321
corepack pnpm build       # genera dist/
corepack pnpm preview     # sirve dist/

corepack pnpm bake                      # regenera public/portrait.bin desde scripts/source/portrait.png
corepack pnpm bake otra-foto.png 80000  # otra foto y/o otro nº de puntos
corepack pnpm favicon                   # regenera los favicons redondos
```

> Si activas corepack (`corepack enable pnpm`, puede requerir terminal de administrador) puedes escribir `pnpm …` sin el prefijo.

La primera vez, `bake` descarga el modelo de profundidad (~100 MB) a `scripts/.cache/` (ignorado por git).
Tras el bake, revisa `scripts/.preview/front.png` y `turn.png`.

### Ajustes rápidos

- **Forma del busto** ; constantes al principio de `scripts/bake-portrait.mjs` (`DEPTH_RANGE`, `EDGE_ROLL`…).
- **Aspecto de los puntos** ; uniforms en `src/scripts/point-portrait.ts`: `uGain` (brillo), `uToneMix` (cuánto se ven ojos/cejas/barba), `uColor`, `uSize`.
- **Encuadre del favicon** ; `CENTER` y `RADIUS` en `scripts/make-favicon.mjs`.

## Seguridad (pnpm)

`pnpm-workspace.yaml`:
- `minimumReleaseAge: 4320` ; no instala versiones con menos de 3 días de antigüedad.
- `allowBuilds` ; los scripts de instalación están bloqueados y se aprueban uno a uno (ahora mismo ninguno se ejecuta).
- `pnpm-lock.yaml` + `--frozen-lockfile` en CI ; instalaciones reproducibles.

## Despliegue en GitHub Pages

1. Sube el código al repo `albertolg384.github.io` (rama `main`).
2. En el repo: **Settings ; Pages ; Build and deployment ; Source: GitHub Actions**.
3. Cada push a `main` ejecuta `.github/workflows/deploy.yml` y publica en https://albertolg384.github.io.

## Estructura

```
public/                  favicons, portrait.bin, site.webmanifest
  works/                 capturas de los proyectos (WebP, 16:9) y vídeo de IPOkemon (MP4 sin sonido)
  cv/                    CV en PDF (botón "Descargar CV")
scripts/
  bake-portrait.mjs      foto ; nube de puntos (Depth Anything V2)
  make-favicon.mjs       cómic ; favicons redondos
  source/portrait.png    foto de origen (IGNORADA por git)
src/
  components/PointPortrait.astro   canvas + loader SVG
  components/Nav.astro             menú principal y selector de idioma ES / EN
  components/Footer.astro          pie de página
  components/WorkMedia.astro       captura o vídeo de un proyecto, dentro de su marco
  site.ts                          TEXTOS del portfolio (proyectos, contacto…): edita aquí
  scripts/point-portrait.ts        three.js: retrato, intro, luz del cursor y transformaciones al hacer scroll
  scripts/shapes.ts                formas destino: globo, mapa de España, cinta, vórtice, marco
  scripts/reveal.ts                aparición de textos palabra a palabra
  scripts/works-slider.ts          carrusel horizontal de trabajos
  scripts/work-videos.ts           los vídeos de los proyectos se reproducen sólo mientras están en pantalla
  scripts/disintegrate.ts          el email se desintegra en partículas al pasar el ratón
  data/spain.json                  contorno de España (generado con `node scripts/make-spain.mjs`, Natural Earth, dominio público)
  scripts/custom-cursor.ts         cursor personalizado (punto + estela de 150 ms + aro sobre enlaces)
  scripts/smooth-scroll.ts         scroll suave con Lenis
  layouts/Base.astro               <head>, favicons, grano
  pages/index.astro, en/index.astro         portada (español en la raíz, inglés en /en/)
  views/                           contenido de cada página, compartido por los dos idiomas
  pages/sobre-mi.astro, en/about.astro      página Sobre mí (/sobre-mi/, /en/about/)
  pages/proyectos.astro, en/projects.astro  página de proyectos (/proyectos/, /en/projects/)
```

## Créditos y licencias

Licencia en dos partes (ver [`LICENSE`](LICENSE)):

- **El código es open source (MIT):** cualquiera puede usarlo, modificarlo y reutilizarlo.
- **La imagen y los datos personales del autor no:** `public/portrait.bin`, los favicons, la ilustración
  `Novela Gráfica - Cómic Americano.png`, el CV (`public/cv/`), las capturas y el vídeo de los
  proyectos (`public/works/`) y sus datos y textos de `src/site.ts` tienen todos los
  derechos reservados. Quien reutilice el código debe poner su propia foto (`pnpm bake`), su favicon
  (`pnpm favicon`) y sus textos.

Todo lo usado es gratuito y de licencia libre. Los avisos de lo que se publica con la web están en
[`public/licenses.txt`](public/licenses.txt) (se sirve en `/licenses.txt`), porque al compilar se eliminan
los comentarios de licencia del código.

- **Publicado con la web:** Inter Tight (SIL OFL 1.1), three.js, Lenis y Astro (MIT), world-atlas (ISC)
  con datos de Natural Earth (dominio público).
- **Logos de tecnologías** (`src/data/icons.ts`): Simple Icons (CC0, se incrustan al compilar) y dos de
  Devicon (MIT): C# y LinkedIn. El de WPF y el de descarga son propios. Las marcas son de sus propietarios.
- **Sólo herramientas locales, no se publican:** Depth Anything V2 Small y transformers.js (Apache-2.0),
  sharp (Apache-2.0), topojson-client (ISC). Lo que generan (`portrait.bin`, favicons, `spain.json`) es tuyo.
- Si añades una dependencia que acabe en la web, añade su licencia a `public/licenses.txt`.
