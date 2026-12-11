/** * Textos y datos del portfolio, en inglés y en español. Edita aquí sin tocar el resto del código.
 * (La estructura sigue la de ingrassiadaniel.it, con contenido propio.)
 *
 * * Idiomas: español (principal) en la raíz (/, /sobre-mi/, /proyectos/) e inglés bajo /en/
 * (/en/, /en/about/, /en/projects/). Las rutas de cada página están en `routes`.
 * Cada página detecta su idioma por la URL (langOf) y usa getSite(lang).
 */
import type { IconName } from './data/icons';

export type StackGroup = 'frontend' | 'backend' | 'data' | 'lowlevel' | 'tools';

export interface Work {
  title: string;
  year: string;
  accent: string; // color del marco de la tarjeta
}

export const languages = { es: 'Español', en: 'English' } as const;
export type Lang = keyof typeof languages;
export const defaultLang: Lang = 'es';

// --- Rutas de cada página en cada idioma (si cambias una, renombra también su archivo en src/pages/)
export const routes = {
  home: { es: '/', en: '/en/' },
  about: { es: '/sobre-mi/', en: '/en/about/' },
  projects: { es: '/proyectos/', en: '/en/projects/' },
} satisfies Record<string, Record<Lang, string>>;
export type Page = keyof typeof routes;

export interface NavItem {
  label: string;
  page: Page;
  hash?: string; // sección de la página (p. ej. 'contact')
}

// --- Común a los dos idiomas
const common = {
  name: 'Alberto Lillo García',
  email: 'alberto.lillo.garcia.work@gmail.com',
  year: '2026',

  // Enlaces de "Sobre mí". Si uno está vacío (o el PDF no existe en public/), su botón sale desactivado
  links: {
    github: 'https://github.com/albertolg384',
    linkedin: 'https://www.linkedin.com/in/alberto-lillo-garcia/',
    // de momento sólo hay CV en español: la versión inglesa enlaza el mismo PDF
    cv: { es: '/cv/alberto-lillo-garcia-cv-es.pdf', en: '/cv/alberto-lillo-garcia-cv-es.pdf' },
  },

  // Tecnologías y herramientas de "Sobre mí": cada grupo con sus logos (claves de src/data/icons.ts).
  // El título de cada grupo, en cada idioma, está en texts → tech.groups
  stack: [
    { id: 'frontend', items: ['html', 'css', 'javascript', 'astro'] },
    { id: 'backend', items: ['python', 'csharp', 'dotnet', 'wpf', 'symfony', 'prestashop'] },
    { id: 'data', items: ['mysql', 'postgresql'] },
    { id: 'lowlevel', items: ['c', 'arduino'] },
    { id: 'tools', items: ['git', 'github', 'docker', 'figma', 'postman'] },
  ] as { id: StackGroup; items: IconName[] }[],

  // TODO: sustituye estos marcadores por tus proyectos reales
  works: [
    { title: 'Project One', year: '2026', accent: '#7d2433' },
    { title: 'Project Two', year: '2026', accent: '#4a3426' },
    { title: 'Project Three', year: '2025', accent: '#25433a' },
    { title: 'Project Four', year: '2025', accent: '#30344d' },
    { title: 'Project Five', year: '2024', accent: '#5b4a2a' },
    { title: 'Project Six', year: '2024', accent: '#3d2a4a' },
  ] as Work[],
};

// --- Textos de cada idioma
const texts = {
  en: {
    role: 'Computer Engineer',
    title: 'Alberto Lillo García - Computer Engineer',
    description: 'Portfolio of Alberto Lillo García, Computer Engineer.',
    locale: 'en_US', // para og:locale

    // Menú principal: `page` es una clave de `routes`. "Contact" lleva al "Get in touch" de la portada
    nav: [
      { label: 'About', page: 'about' },
      { label: 'Projects', page: 'projects' },
      { label: 'Contact', page: 'home', hash: 'contact' },
    ] as NavItem[],
    a11y: {
      home: 'home',
      menu: 'Main',
      language: 'Language',
      portrait: 'Portrait of Alberto Lillo García made of dots',
      noScript: 'Enable JavaScript to see the portrait.',
    },

    // Sección 2 (el retrato se aparta a la derecha)
    statement:
      'I build reliable, fast software from end to end. Systems, web and everything in between - with an engineer’s eye for detail.',

    // Sección 3 (globo): texto curvo arriba y abajo
    globeTop: 'Immediate Availability',
    globeBottom: 'For Everyone',

    // Sección 4 (mapa)
    basedIn: 'Based in Spain',

    // Sección 5 (cinta)
    howIWork:
      'I don’t just write code that works - I care about how it’s built, how fast it runs and how it feels to use, and I bring my own ideas wherever they genuinely make the product better.',

    // Sección 6 (trabajos)
    worksLabel: 'Some selected works',
    closing: 'And still working on plenty more.',

    // Sección 7 (contacto)
    contactLabel: 'Get in touch',

    // Página "About"
    // TODO: contenido pendiente
    about: {
      title: 'About me',
      // storytelling: párrafos justificados en dos columnas (el primero, el que engancha)
      story: [
        'My name is Alberto Lillo García, and I’ve been passionate about technology for as long as I can remember. So much so that, at the age of four, I broke my mother’s laptop: a Compaq Presario V3000 someone had given her, which to me was a window onto a world just waiting to be explored.',
        'Everything that fit on that screen fascinated me. I kept asking her to put on Purble Place and, carried away by so many stimuli, I wore it out without mercy: I kept opening programs and never shut any of them down. That model suffered from a factory defect that became widely known, which stopped it from giving off heat properly, and the solder joining the graphics chip to the motherboard ended up cracking. The repair set us back quite a bit, and the telling-off my mother gave me was not the kind you forget; yes, I still remember that telling-off from such an early age :).',
        'But that disaster turned out to be a blessing in disguise: it sparked something that has never died down, an innate need to figure out how things work on the inside, all their inner workings, so that everything runs as it should and nothing ends up like that Compaq...',
        'That passion grew up alongside me. Funnily enough, in high school, whenever the projector or a monitor played up and the technology teacher couldn’t be tracked down, even the teachers would come looking for me in class to see if I could sort things out; I was the one everybody turned to for anything computer-related. Another curious detail from back then is that I took up Arduino a term before the rest of my class, and it opened up a whole new universe for me: watching just a few simple lines of code power up a real circuit. Even today, every now and then, I go back to tinkering with it.',
        'Today, that same curiosity shapes the way I work. I like to break down every piece, from the operating system to the interface, to build software that is reliable, fast and carefully put together. I enjoy learning, I adapt easily, and I take on every project with the same enthusiasm I felt whenever I switched on that laptop.',
        'Away from the screen, you’ll find me working out at the gym, in the kitchen, or keeping my mind sharp over a chessboard, which, after all, is also about thinking things through before you make a move.',
      ],
      github: 'GitHub',
      linkedin: 'LinkedIn',
      cv: 'Download CV',
      soon: 'Coming soon',
    },

    // "Sobre mí" → datos rápidos, en filas como las tecnologías
    facts: {
      title: 'In a nutshell',
      achievements: {
        label: 'Achievements',
        items: [
          {
            title: '2nd place, 4th Digital Builders',
            detail: 'Team member · School of Computer Science (UCLM) × NTT DATA · 2026',
            link: 'https://esi.uclm.es/index.php/2026/11/23/digital-builders-2026-el-equipo-naranja-gana-la-cuarta-edicion-del-programa-de-la-esi-y-ntt-data/#:~:text=Alberto%20Lillo%20Garc%C3%ADa',
            linkLabel: 'Read the news',
          },
          {
            title: 'Mastermind.ac certification',
            detail: 'Operating-system-level programming in C',
            link: 'https://mastermind.ac/certificado/563c69532d244384bb4226c4a48e9d58',
            linkLabel: 'View certificate',
          },
        ],
      },
      strengths: {
        label: 'Strengths',
        items: ['Curious', 'Proactive', 'Adaptable', 'Versatile', 'Resilient', 'Committed', 'Responsible', 'Patient', 'Assertive', 'Team player'],
      },
      availability: {
        label: 'Availability',
        items: ['Available to start immediately', 'Willing to travel', 'Driving licence (B) and own vehicle'],
      },
    },

    // "Sobre mí" → tecnologías y herramientas (títulos; los logos de cada grupo están en common → stack)
    tech: {
      title: 'Technologies & tools',
      groups: {
        frontend: 'Frontend',
        backend: 'Backend & desktop',
        data: 'Databases',
        lowlevel: 'Low-level & embedded',
        tools: 'Tools',
      },
    },

    // Página "Projects": archivo con todos los proyectos
    // TODO: contenido pendiente (por ahora lista los mismos proyectos que el carrusel)
    projects: {
      title: 'Projects archive',
      intro: 'A complete archive of my projects is coming soon.',
    },
  },

  es: {
    role: 'Ingeniero Informático',
    title: 'Alberto Lillo García - Ingeniero Informático',
    description: 'Portfolio de Alberto Lillo García, Ingeniero Informático.',
    locale: 'es_ES',

    nav: [
      { label: 'Sobre mí', page: 'about' },
      { label: 'Proyectos', page: 'projects' },
      { label: 'Contacto', page: 'home', hash: 'contact' },
    ] as NavItem[],
    a11y: {
      home: 'inicio',
      menu: 'Principal',
      language: 'Idioma',
      portrait: 'Retrato de Alberto Lillo García hecho de puntos',
      noScript: 'Activa JavaScript para ver el retrato.',
    },

    statement:
      'Desarrollo software fiable y rápido de principio a fin. Sistemas, web y todo lo que hay entre medias, con ojo de ingeniero para el detalle.',

    globeTop: 'Disponibilidad Inmediata',
    globeBottom: 'Para todo el mundo',

    basedIn: 'Desde España',

    howIWork:
      'No me limito a escribir código que funcione: me importa cómo está hecho, lo rápido que va y lo agradable que es de usar, y aporto mis propias ideas siempre que de verdad mejoran el producto.',

    worksLabel: 'Algunos trabajos seleccionados',
    closing: 'Y trabajando en muchos más.',

    contactLabel: 'Hablemos',

    about: {
      title: 'Sobre mí',
      story: [
        'Me llamo Alberto Lillo García y la tecnología me apasiona desde que tengo memoria. Tanto es así que, con cuatro años, rompí el portátil de mi madre: un Compaq Presario V3000 que le habían regalado y que para mí era una ventana a un mundo por descubrir.',
        'Me fascinaba todo lo que cabía en aquella pantalla. Le pedía una y otra vez que me pusiera Purble Place y, entre tantos estímulos, lo exprimía sin piedad: abría programas sin parar y no cerraba ninguno. Aquel modelo arrastraba un defecto de fábrica que fue muy conocido, le impedía disipar bien el calor, y la soldadura que unía el chip de gráficos a la placa base terminó agrietándose. La reparación salió cara y la bronca de mi madre fue de las que no se olvidan; sí, tengo recuerdos de esa bronca a tan dicha temprana edad :).',
        'Pero de aquel desastre nació algo que nunca se ha apagado: la necesidad innata de entender cómo funcionan las cosas por dentro, sus entresijos, para que todo vaya como debe y nada acabe como aquel Compaq...',
        'Esa pasión creció conmigo. Algo gracioso es que en el instituto, cuando el proyector o algún monitor daban guerra y no localizaban al profesor de Tecnología, hasta venían los profesores a buscarme a clase para ver si podía solventar la situación; era aquel al que todos recurrían para cualquier cosa relacionada con la informática. Un detalle la verdad que curioso por entonces es cuando empecé con Arduino un trimestre antes que el resto de la clase y aquello me descubrió un universo nuevo: ver cómo simples pocas líneas de código cobraban vida en un circuito. Todavía hoy, de vez en cuando, vuelvo a cacharrear con él.',
        'Hoy esa misma curiosidad es mi forma de trabajar. Me gusta entender cada pieza, desde el sistema operativo hasta la interfaz, para construir software fiable, rápido y cuidado hasta el último detalle. Disfruto aprendiendo, me adapto con facilidad y afronto cada proyecto con el mismo entusiasmo con el que encendía aquel portátil.',
        'Lejos de la pantalla me encontrarás en el gimnasio, entre fogones o fortaleciendo la mente con el ajedrez, que, al fin y al cabo, también consiste en pensar antes de mover ficha.',
      ],
      github: 'GitHub',
      linkedin: 'LinkedIn',
      cv: 'Descargar CV',
      soon: 'Próximamente',
    },

    facts: {
      title: 'En pocas palabras',
      achievements: {
        label: 'Logros',
        items: [
          {
            title: '2.º puesto en la IV edición de Digital Builders',
            detail: 'Miembro del equipo · Escuela Superior de Informática (UCLM) × NTT DATA · 2026',
            link: 'https://esi.uclm.es/index.php/2026/11/23/digital-builders-2026-el-equipo-naranja-gana-la-cuarta-edicion-del-programa-de-la-esi-y-ntt-data/#:~:text=Alberto%20Lillo%20Garc%C3%ADa',
            linkLabel: 'Ver noticia',
          },
          {
            title: 'Certificación Mastermind.ac',
            detail: 'Programación a nivel de sistema operativo en C',
            link: 'https://mastermind.ac/certificado/563c69532d244384bb4226c4a48e9d58',
            linkLabel: 'Ver certificado',
          },
        ],
      },
      strengths: {
        label: 'Cómo soy',
        items: ['Curioso', 'Proactivo', 'Adaptable', 'Versátil', 'Resiliente', 'Comprometido', 'Responsable', 'Paciente', 'Asertivo', 'Trabajo en Equipo'],
      },
      availability: {
        label: 'Disponibilidad',
        items: ['Inmediata', 'Disponibilidad para viajar', 'Carné de conducir B y Vehículo Propio'],
      },
    },

    tech: {
      title: 'Tecnologías y herramientas',
      groups: {
        frontend: 'Frontend',
        backend: 'Backend y escritorio',
        data: 'Bases de datos',
        lowlevel: 'Bajo nivel y embebidos',
        tools: 'Herramientas',
      },
    },

    projects: {
      title: 'Archivo de proyectos',
      intro: 'Muy pronto, un archivo completo de mis proyectos.',
    },
  },
};

export const getSite = (lang: Lang) => ({ ...common, ...texts[lang], lang });
export type Site = ReturnType<typeof getSite>;

/** Idioma de una página según su URL (/en/… → inglés; el resto, español). */
export const langOf = (url: URL): Lang => (/^\/en(\/|$)/.test(url.pathname) ? 'en' : defaultLang);

/** Ruta de una página en un idioma: pathTo('es', 'about') → '/sobre-mi/'. */
export const pathTo = (lang: Lang, page: Page = 'home') => routes[page][lang];

/** Qué página es una ruta (con o sin barra final); si no se reconoce, la portada. */
export const pageOf = (pathname: string): Page => {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const found = (Object.keys(routes) as Page[]).find((k) => Object.values(routes[k]).includes(p));
  return found ?? 'home';
};

/** La misma página en otro idioma: /en/about/ → /sobre-mi/ y viceversa. */
export const translatePath = (pathname: string, to: Lang) => pathTo(to, pageOf(pathname));
;
