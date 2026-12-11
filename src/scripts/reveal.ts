/**
 * Aparición de textos palabra a palabra (desenfoque → nítido) al entrar en pantalla.
 * Uso: añade `data-reveal` a cualquier elemento de texto.
 */
export function initReveal() {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  for (const el of els) {
    const words = (el.textContent ?? '').trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent?.trim() ?? '');
    el.replaceChildren(
      ...words.flatMap((w, i) => {
        const span = document.createElement('span');
        span.className = 'word';
        span.textContent = w;
        span.style.setProperty('--i', String(i));
        span.setAttribute('aria-hidden', 'true');
        return i < words.length - 1 ? [span, document.createTextNode(' ')] : [span];
      }),
    );
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        e.target.classList.toggle('is-visible', e.isIntersecting);
      }
    },
    { rootMargin: '0px 0px -12% 0px' },
  );
  els.forEach((el) => io.observe(el));
}
