(() => {
  'use strict';
  document.documentElement.classList.remove('no-js');

  const menuToggle = document.querySelector('.menu-toggle');
  const menu = document.querySelector('#main-menu');
  const closeMenu = () => {
    menuToggle.setAttribute('aria-expanded', 'false');
    menu.classList.remove('is-open');
  };
  menuToggle.addEventListener('click', () => {
    const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!expanded));
    menu.classList.toggle('is-open', !expanded);
  });
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      closeMenu();
      menuToggle.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.site-header')) closeMenu();
  });

  // Point only at the future professional domain. Until DNS is available
  // keep visitors on the commercial page instead of a browser error screen.
  const profile = document.querySelector('.profile-link');
  const profileStatus = document.querySelector('#profile-status');
  profile.addEventListener('click', async event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    if (profile.hasAttribute('aria-busy')) return;
    profile.setAttribute('aria-busy', 'true');
    profileStatus.textContent = 'Comprobando disponibilidad…';
    try {
      await fetch(profile.href, {
        method: 'HEAD', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(5000),
      });
      profileStatus.textContent = '';
      location.assign(profile.href);
    } catch {
      profileStatus.textContent = 'El perfil profesional aún no está disponible.';
    } finally {
      profile.removeAttribute('aria-busy');
    }
  });

  const sectionLinks = [...menu.querySelectorAll('a')].map(link => ({
    link, section: document.querySelector(link.hash),
  }));
  let currentLink;
  const updateNavigation = () => {
    const active = sectionLinks.filter(({ section }) => section && section.getBoundingClientRect().top <= 120).pop();
    if (active === currentLink) return;
    currentLink?.link.removeAttribute('aria-current');
    active?.link.setAttribute('aria-current', 'location');
    currentLink = active;
  };
  window.addEventListener('scroll', updateNavigation, { passive: true });
  window.addEventListener('resize', updateNavigation);
  updateNavigation();

  // Preserve links and QR codes that target services inside collapsed sections.
  const revealHashTarget = () => {
    let id;
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
    if (!id) return;
    const aliases = {
      'proyecto-proyectos-privados': 'casos', 'sobre-mi':'casos', metodo:'casos',
      control:'consultoria', 'tu-negocio':'productos', consultas:'contacto', cobertura:'contacto',
    };
    const target = document.getElementById(Object.hasOwn(aliases,id) ? aliases[id] : id);
    if (!target) return;
    if (target.matches('details')) target.open = true;
    let ancestor = target.parentElement;
    while (ancestor) {
      if (ancestor.matches('details')) ancestor.open = true;
      ancestor = ancestor.parentElement;
    }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
  };
  window.addEventListener('hashchange', revealHashTarget);
  revealHashTarget();
})();
