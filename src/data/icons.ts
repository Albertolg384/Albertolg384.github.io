/**
 * Logos usados en la web (se incrustan como SVG al compilar: sin peticiones externas).
 *  - Simple Icons (CC0-1.0, https://simpleicons.org): casi todos.
 *  - Devicon (MIT, https://devicon.dev): C# y LinkedIn, que Simple Icons ya no incluye.
 *  - Propios: WPF (no tiene logo oficial: una ventana con </>) y el icono de descarga.
 * Los logos son marcas de sus respectivos propietarios; aquí sólo indican qué tecnologías uso.
 */
import {
  siArduino,
  siAstro,
  siC,
  siCss,
  siDocker,
  siDotnet,
  siFigma,
  siGit,
  siGithub,
  siHtml5,
  siJavascript,
  siMysql,
  siPostgresql,
  siPostman,
  siPrestashop,
  siPython,
  siSymfony,
  type SimpleIcon,
} from 'simple-icons';

export interface Icon {
  title: string;
  path: string;
  viewBox: string;
  color: string; // color de marca, aclarado si hace falta para leerse sobre el fondo oscuro
  evenOdd?: boolean;
}

const BG = '#0a0a0b'; // fondo de la web (global.css --> --bg)

// --- contraste: los colores de marca muy oscuros (GitHub, Symfony…) se aclaran hasta leerse sobre el fondo
const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const rgb = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function readable(hex: string, min = 3.5) {
  let c = rgb(hex);
  for (let i = 0; i < 20 && contrast(toHex(c), BG) < min; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return toHex(c);
}

const fromSimple = (si: SimpleIcon, title = si.title): Icon => ({
  title,
  path: si.path,
  viewBox: '0 0 24 24',
  color: readable(`#${si.hex}`),
});

const custom = (title: string, path: string, hex: string, viewBox = '0 0 24 24', evenOdd = false): Icon => ({
  title,
  path,
  viewBox,
  color: readable(hex),
  evenOdd,
});

export const icons = {
  html: fromSimple(siHtml5, 'HTML'),
  css: fromSimple(siCss),
  javascript: fromSimple(siJavascript),
  astro: fromSimple(siAstro),
  python: fromSimple(siPython),
  // Devicon csharp-plain (MIT)
  csharp: custom(
    'C#',
    'M117.5 33.5l.3-.2c-.6-1.1-1.5-2.1-2.4-2.6L67.1 2.9c-.8-.5-1.9-.7-3.1-.7-1.2 0-2.3.3-3.1.7l-48 27.9c-1.7 1-2.9 3.5-2.9 5.4v55.7c0 1.1.2 2.3.9 3.4l-.2.1c.5.8 1.2 1.5 1.9 1.9l48.2 27.9c.8.5 1.9.7 3.1.7 1.2 0 2.3-.3 3.1-.7l48-27.9c1.7-1 2.9-3.5 2.9-5.4V36.1c.1-.8 0-1.7-.4-2.6zm-53.5 70c-21.8 0-39.5-17.7-39.5-39.5S42.2 24.5 64 24.5c14.7 0 27.5 8.1 34.3 20l-13 7.5C81.1 44.5 73.1 39.5 64 39.5c-13.5 0-24.5 11-24.5 24.5s11 24.5 24.5 24.5c9.1 0 17.1-5 21.3-12.4l12.9 7.6c-6.8 11.8-19.6 19.8-34.2 19.8zM115 62h-3.2l-.9 4h4.1v5h-5l-1.2 6h-4.9l1.2-6h-3.8l-1.2 6h-4.8l1.2-6H94v-5h3.5l.9-4H94v-5h5.3l1.2-6h4.9l-1.2 6h3.8l1.2-6h4.8l-1.2 6h2.2v5zm-12.7 4h3.8l.9-4h-3.8z',
    '#9B4F96',
    '0 0 128 128',
  ),
  dotnet: fromSimple(siDotnet),
  // propio: ventana con barra de título y </> (WPF no tiene logo oficial)
  wpf: custom(
    'WPF',
    'M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 8v11h16V8zM5.6 4.6a.9.9 0 1 1 0 1.8a.9.9 0 1 1 0-1.8zM8.4 4.6a.9.9 0 1 1 0 1.8a.9.9 0 1 1 0-1.8zM10 10.5l-3 3 3 3 1-1-2-2 2-2zM14 10.5l3 3-3 3-1-1 2-2-2-2z',
    '#512BD4',
    '0 0 24 24',
    true,
  ),
  symfony: fromSimple(siSymfony),
  prestashop: fromSimple(siPrestashop),
  mysql: fromSimple(siMysql),
  postgresql: fromSimple(siPostgresql),
  c: fromSimple(siC),
  arduino: fromSimple(siArduino, 'Arduino (C++)'),
  git: fromSimple(siGit),
  github: fromSimple(siGithub),
  docker: fromSimple(siDocker),
  figma: fromSimple(siFigma),
  postman: fromSimple(siPostman),
  // Devicon linkedin-plain (MIT)
  linkedin: custom(
    'LinkedIn',
    'M116 3H12a8.91 8.91 0 00-9 8.8v104.42a8.91 8.91 0 009 8.78h104a8.93 8.93 0 009-8.81V11.77A8.93 8.93 0 00116 3zM39.17 107H21.06V48.73h18.11zm-9-66.21a10.5 10.5 0 1110.49-10.5 10.5 10.5 0 01-10.54 10.48zM107 107H88.89V78.65c0-6.75-.12-15.44-9.41-15.44s-10.87 7.36-10.87 15V107H50.53V48.73h17.36v8h.24c2.42-4.58 8.32-9.41 17.13-9.41C103.6 47.28 107 59.35 107 75z',
    '#0A66C2',
    '0 0 128 128',
  ),
  // propio: flecha hacia una bandeja
  download: custom('Download', 'M11 3h2v9.6l3.3-3.3 1.4 1.4-5.7 5.7-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v2H4z', '#f0f2f0'),
} satisfies Record<string, Icon>;

export type IconName = keyof typeof icons;
