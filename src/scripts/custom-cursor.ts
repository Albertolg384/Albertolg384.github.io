/**
 * Cursor personalizado (mismo comportamiento que la referencia):
 *  - Cabeza: punto de 8 px con halo que sigue al ratón con suavizado (28 % por frame).
 *  - Estela: historial de los últimos 150 ms dibujado como una cinta que se afila
 *    (9 px junto a la cabeza → 1,5 px en la cola), degradado de transparente a blanco y halo de 10 px.
 *  - Sobre enlaces, botones o [data-cursor] la cabeza crece hasta un aro de 40 px.
 * Con ratón sustituye al cursor nativo; en táctil aparece bajo el dedo mientras se toca la pantalla.
 * Con "reducir movimiento" no se usa.
 */
const TRAIL_MS = 150; // duración de la estela
const FOLLOW = 0.28; // suavizado de la cabeza por frame
const MIN_STEP = 1.5; // px mínimos entre puntos del historial
const WIDTH_TAIL = 1.5; // grosor en la cola
const WIDTH_HEAD = 9; // grosor junto a la cabeza (1,5 + 7,5)

export function initCustomCursor(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas');
  const head = root.querySelector<HTMLElement>('.cursor-head');
  if (!canvas || !head || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.remove();
    return;
  }
  const ctx = canvas.getContext('2d')!;
  const html = document.documentElement;
  // con ratón se oculta el cursor nativo (ver global.css); en táctil no hay cursor que ocultar
  if (matchMedia('(pointer: fine) and (hover: hover)').matches) html.classList.add('has-custom-cursor');
  const color = getComputedStyle(root).getPropertyValue('--fg').trim() || '#f0f2f0';

  let dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
  };
  resize();
  addEventListener('resize', resize);

  const target = { x: 0, y: 0 };
  const pos = { x: 0, y: 0 };
  const trail: { x: number; y: number; t: number }[] = [];
  let started = false;

  const moveTo = (x: number, y: number, jump: boolean) => {
    target.x = x;
    target.y = y;
    if (!started || jump) {
      // primera vez (o un dedo nuevo): aparece ahí mismo, sin estela desde el sitio anterior
      started = true;
      pos.x = x;
      pos.y = y;
      trail.length = 0;
    }
    root.dataset.visible = 'true';
  };
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch') moveTo(e.clientX, e.clientY, false);
    },
    { passive: true },
  );

  // táctil: sigue al dedo (también durante el scroll) y se desvanece al soltar
  const onTouch = (e: TouchEvent) => {
    const tp = e.touches[0];
    if (tp) moveTo(tp.clientX, tp.clientY, e.type === 'touchstart');
  };
  const onRelease = (e: TouchEvent) => {
    if (!e.touches.length) {
      root.dataset.visible = 'false';
      root.dataset.hover = 'false';
    }
  };
  addEventListener('touchstart', onTouch, { passive: true });
  addEventListener('touchmove', onTouch, { passive: true });
  addEventListener('touchend', onRelease, { passive: true });
  addEventListener('touchcancel', onRelease, { passive: true });
  addEventListener(
    'pointerover',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('a, button, [data-cursor]');
      root.dataset.hover = el ? 'true' : 'false';
    },
    { passive: true },
  );
  html.addEventListener('pointerleave', () => (root.dataset.visible = 'false'));

  const draw = (now: number) => {
    requestAnimationFrame(draw);
    pos.x += (target.x - pos.x) * FOLLOW;
    pos.y += (target.y - pos.y) * FOLLOW;
    head.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;

    const last = trail[trail.length - 1];
    if (started && (!last || Math.hypot(pos.x - last.x, pos.y - last.y) >= MIN_STEP)) {
      trail.push({ x: pos.x, y: pos.y, t: now });
    }
    while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const n = trail.length;
    if (n < 3) return;

    // contorno de la cinta: a cada punto, medio grosor a cada lado de la dirección
    const left: { x: number; y: number }[] = [];
    const right: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
      const p = trail[i];
      const a = trail[Math.max(0, i - 1)];
      const b = trail[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const life = Math.min(1, Math.max(0, 1 - (now - p.t) / TRAIL_MS));
      const half = (WIDTH_TAIL + (WIDTH_HEAD - WIDTH_TAIL) * life) / 2;
      left.push({ x: p.x - dy * half, y: p.y + dx * half });
      right.push({ x: p.x + dy * half, y: p.y - dx * half });
    }
    const tail = trail[0];
    const tip = trail[n - 1];
    const grad = ctx.createLinearGradient(tail.x, tail.y, tip.x, tip.y);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, color);
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  };
  requestAnimationFrame(draw);
}
