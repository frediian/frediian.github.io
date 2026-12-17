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

  // Avoid a plaintext phone number and a crawlable contact href in the page.
  // This deters basic scrapers; any public WhatsApp destination can be decoded.
  const contactBytes = [98, 110, 100, 110, 111, 97, 111, 99, 96, 111, 97, 110];
  const contactMessages = {
    general: 'Hola, Freddy. Vi tu perfil en Frediian y me gustaría conversar contigo sobre ',
    project: 'Hola, Freddy. Quisiera conversar sobre una solución de software, arquitectura o IA para mi negocio. Necesito: ',
    control: 'Hola, Freddy. Quisiera centralizar usuarios, equipos y dispositivos de mi negocio. Me interesa Active Directory y la gestión móvil compatible.',
    budget: 'Hola, Freddy. Quisiera revisar el alcance de una solución según mi presupuesto y el tamaño de mi negocio. Mi presupuesto es: ',
    meeting: 'Hola, Freddy. Quisiera coordinar una reunión. Mi ciudad es: ',
    free: 'Hola, Freddy. Me interesan las recomendaciones gratuitas. Mi consulta es: ',
    technical: 'Hola, Freddy. Quisiera coordinar una consulta técnica con cita previa de USD 40 por 2 horas. Mi caso es: '
  };
  const contactStatus = document.querySelector('#contact-status');
  let statusTimer;
  document.querySelectorAll('[data-contact]').forEach((button) => {
    button.addEventListener('click', () => {
      const destination = contactBytes.map((byte) => String.fromCharCode(byte ^ 87)).join('');
      const url = new URL(destination, 'https://wa.me/');
      url.searchParams.set('text', contactMessages[button.dataset.contact] || contactMessages.general);
      const opened = window.open(url.href, '_blank', 'noopener,noreferrer');
      if (opened) opened.opener = null;
      contactStatus.textContent = 'Se solicitó abrir WhatsApp. Allí puedes enviar tu consulta y coordinar disponibilidad.';
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { contactStatus.textContent = ''; }, 7000);
    });
  });

  const backToTop = document.querySelector('.back-to-top');
  const sectionLinks = [...menu.querySelectorAll('a')].map(link => ({
    link, section: document.querySelector(link.hash)
  }));
  const solutions = document.querySelector('#soluciones');
  let currentLink;
  const updateNavigation = () => {
    backToTop.hidden = window.scrollY < solutions.offsetTop;
    const active = sectionLinks.filter(({section}) => section.getBoundingClientRect().top <= 120).pop();
    if (active === currentLink) return;
    currentLink?.link.removeAttribute('aria-current');
    active?.link.setAttribute('aria-current', 'location');
    currentLink = active;
  };
  window.addEventListener('scroll', updateNavigation, { passive: true });
  window.addEventListener('resize', updateNavigation);
  updateNavigation();
  document.querySelector('#current-year').textContent = new Date().getFullYear();

  // Preserve links and QR codes that target services inside collapsed sections.
  const revealHashTarget = () => {
    let id;
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
    if (!id) return;
    const target = document.getElementById(id);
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

  const video = document.querySelector('#profile-video');
  const videoToggle = document.querySelector('#video-toggle');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reducedData = navigator.connection?.saveData === true;
  let manuallyPaused = motionPreference.matches || reducedData;
  const updatePlaybackButton = () => {
    const playing = !video.paused;
    videoToggle.querySelector('.playback-symbol').textContent = playing ? 'Ⅱ' : '▷';
    videoToggle.querySelector('.playback-label').textContent = playing ? 'Pausar animación' : 'Reproducir animación';
  };
  const playVideo = () => {
    if (video.closest('details').open) video.play().catch(updatePlaybackButton);
  };
  videoToggle.hidden = false;
  video.addEventListener('play', updatePlaybackButton);
  video.addEventListener('pause', updatePlaybackButton);
  video.addEventListener('error', () => {
    videoToggle.hidden = true;
    video.poster = 'assets/frediian-poster.webp';
  });
  videoToggle.addEventListener('click', () => {
    if (video.paused) {
      manuallyPaused = false;
      playVideo();
    } else {
      manuallyPaused = true;
      video.pause();
    }
  });
  motionPreference.addEventListener('change', (event) => {
    if (event.matches) {
      manuallyPaused = true;
      video.pause();
    }
  });
  // Keep the animation from consuming resources off screen or in another tab.
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || document.hidden) video.pause();
    else if (!manuallyPaused) playVideo();
  }, { threshold: 0.1 });
  observer.observe(video);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause();
    else if (!manuallyPaused && video.getBoundingClientRect().bottom > 0 && video.getBoundingClientRect().top < window.innerHeight) playVideo();
  });
  updatePlaybackButton();
})();
