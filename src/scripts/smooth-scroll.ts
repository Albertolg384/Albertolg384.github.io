/**
 * Scroll suave con Lenis (como en la referencia).
 * - En la portada el scroll queda bloqueado mientras carga el retrato y se libera cuando
 *   el retrato avisa con el evento `portrait:ready` (o si falla).
 * - Si el usuario prefiere menos movimiento, se deja el scroll nativo.
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

let lenis: Lenis | null = null;

export function initSmoothScroll() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  lenis = new Lenis({
    autoRaf: true,
    lerp: 0.1, // suavizado exponencial por frame
  });

  // bloquear sólo en la portada, durante la carga del retrato
  if (document.querySelector('.portrait')) {
    lenis.stop();
    const release = () => lenis?.start();
    addEventListener('portrait:ready', release, { once: true });
    setTimeout(release, 12000); // por si algo falla, nunca dejar el scroll bloqueado
  }

  return lenis;
}

/** Desplaza hasta un elemento: suave (recorriendo todas las transiciones) o de golpe. */
export function scrollToElement(el: HTMLElement, immediate = false) {
  if (lenis) {
    lenis.start();
    lenis.scrollTo(el, {
      immediate,
      force: true,
      duration: 2.4,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
    });
  } else {
    el.scrollIntoView({ behavior: immediate ? 'instant' : 'smooth' });
  }
}
