/**
 * Vídeos de los proyectos: se reproducen (sin sonido y en bucle) sólo mientras están cerca de la
 * pantalla, y se pausan al salir, para no gastar batería ni datos. Con "reducir movimiento"
 * activado en el sistema se queda la portada fija.
 */
export function initWorkVideos() {
  const videos = document.querySelectorAll<HTMLVideoElement>('video[data-work-video]');
  if (!videos.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const io = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const v = target as HTMLVideoElement;
        if (isIntersecting) {
          v.preload = 'auto';
          v.play().catch(() => {}); // el navegador puede negarse (ahorro de datos): queda la portada
        } else {
          v.pause();
        }
      }
    },
    // empieza a cargar un poco antes de entrar, como la referencia
    { rootMargin: '50% 50%' },
  );
  videos.forEach((v) => io.observe(v));
}
