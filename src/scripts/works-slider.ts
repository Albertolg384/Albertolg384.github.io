/**
 * Carrusel horizontal de trabajos: mientras la sección está fijada (sticky),
 * el scroll vertical desplaza las tarjetas de derecha a izquierda.
 * La altura de la sección se calcula para que el recorrido horizontal y el vertical coincidan.
 */
export function initWorksSlider() {
  const section = document.querySelector<HTMLElement>('[data-works]');
  const track = document.querySelector<HTMLElement>('[data-works-track]');
  if (!section || !track) return;

  // alto de pantalla estable: el del bloque sticky (100svh); innerHeight cambia en móvil al
  // esconderse la barra del navegador y haría saltar la página mientras haces scroll
  const pin = section.querySelector<HTMLElement>('.sticky') ?? section;
  let distance = 0;
  const layout = () => {
    distance = Math.max(0, track.scrollWidth - document.documentElement.clientWidth);
    section.style.height = `${pin.clientHeight + distance}px`;
  };
  layout();
  new ResizeObserver(layout).observe(track);

  const tick = () => {
    const top = section.getBoundingClientRect().top;
    const p = Math.min(1, Math.max(0, -top / Math.max(distance, 1)));
    track.style.transform = `translate3d(${-p * distance}px, 0, 0)`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
