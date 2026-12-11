/**
 * Efecto "desintegrar" al pasar el ratón (como el email de la referencia):
 * el texto se borra de izquierda a derecha y del borde que avanza salen partículas
 * que se alejan ondulando y se apagan; al terminar, el texto vuelve desenfocado → nítido.
 *
 * Marcado:
 *   <a data-disintegrate data-duration="800" data-amount="20">
 *     <span class="dis-wrap"><span class="dis-el">texto</span></span>
 *     <canvas class="dis-canvas" aria-hidden="true"></canvas>
 *   </a>
 */
const PAD = 60; // margen del lienzo alrededor del texto, para que las partículas no se corten
const COOLDOWN_MS = 1000; // espera mínima entre dos desintegraciones
const SWAY = 50; // amplitud (px) del vaivén de cada partícula

interface Particle {
  x0: number;
  y0: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  size: number;
  life: number;
  death: number;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function setup(host: HTMLElement) {
  const wrap = host.querySelector<HTMLElement>('.dis-wrap');
  const el = host.querySelector<HTMLElement>('.dis-el');
  const canvas = host.querySelector<HTMLCanvasElement>('.dis-canvas');
  if (!wrap || !el || !canvas) return;
  const ctx = canvas.getContext('2d')!;
  const duration = Number(host.dataset.duration || 500);
  const amount = Number(host.dataset.amount || 3);

  let running = false;
  let lastEnd = -Infinity;

  const run = () => {
    if (running || performance.now() - lastEnd < COOLDOWN_MS) return;
    running = true;
    const box = wrap.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cw = box.width + PAD * 2;
    const ch = box.height + PAD * 2;
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#f0f2f0';
    const lifeFrames = (60 * duration) / 1000;
    const particles: Particle[] = [];
    const start = performance.now();
    let prev = 0;
    let last = start;
    let erased = false;

    const step = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      const p = easeInOutCubic(t);
      const k = Math.min((now - last) / (1000 / 60), 4); // frames de 60 Hz transcurridos: igual a cualquier tasa de refresco
      last = now;

      if (!erased) {
        // la "ventana" se desplaza a la derecha y el texto, en sentido contrario: se queda quieto y se recorta
        const pct = p * 101;
        wrap.style.transform = `translateX(${pct}%)`;
        el.style.transform = `translateX(${-pct}%)`;
        // partículas en el borde que va borrando (algo más adelantado si va rápido)
        const dp = p - prev;
        prev = p;
        if (t < 1) {
          // repartidas por todo el tramo borrado desde el frame anterior (algo adelantadas si va rápido)
          const from = PAD + box.width * (p - dp);
          const to = PAD + box.width * p + 100 * dp;
          let n = Math.floor(amount * (100 * dp + k));
          while (n-- > 0) {
            particles.push({
              x0: from + (to - from) * Math.random(),
              y0: PAD + box.height * Math.random(),
              x: 0,
              y: 0,
              angle: (Math.random() * 2 - 1) * Math.PI,
              speed: Math.random() * 4 - 2,
              size: 1 + Math.floor(Math.random() * 3),
              life: 0,
              death: lifeFrames - 20 + Math.random() * 40,
            });
          }
        }
      }

      // mover y dibujar
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      ctx.fillStyle = color;
      for (let i = particles.length - 1; i >= 0; i--) {
        const q = particles[i];
        if (q.life > q.death) {
          particles.splice(i, 1);
          continue;
        }
        q.x += q.speed * k;
        q.y = SWAY * Math.sin((q.life * 2 * Math.PI) / 100);
        q.life += k;
        ctx.save();
        ctx.translate(q.x0, q.y0);
        ctx.rotate(q.angle);
        ctx.globalAlpha = Math.max(0, 1 - q.life / q.death);
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // al terminar el borrado: el texto reaparece desenfocado → nítido
      if (t >= 1 && !erased) {
        erased = true;
        wrap.style.transition = 'none';
        wrap.style.transform = el.style.transform = '';
        wrap.style.opacity = '0';
        wrap.style.filter = 'blur(10px)';
        void wrap.offsetWidth; // aplica el estado inicial antes de animar
        wrap.style.transition = '';
        wrap.style.opacity = '1';
        wrap.style.filter = 'blur(0px)';
        setTimeout(() => {
          lastEnd = performance.now();
          running = false;
        }, 400);
      }

      if (t < 1 || particles.length) requestAnimationFrame(step);
      else ctx.clearRect(0, 0, cw, ch);
    };
    requestAnimationFrame(step);
  };

  host.addEventListener('pointerenter', run);
}

export function initDisintegrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll<HTMLElement>('[data-disintegrate]').forEach(setup);
}
