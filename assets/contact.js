(() => {
  'use strict';
  const dialog = document.querySelector('#contact-dialog');
  const form = dialog.querySelector('form');
  const message = form.querySelector('textarea');
  const channels = form.querySelector('fieldset');
  const reply = form.querySelector('#reply-to');
  const send = form.querySelector('#contact-submit');
  const waLink = form.querySelector('#whatsapp-open');
  const copy = form.querySelector('#contact-copy');
  const retry = form.querySelector('#contact-retry');
  const status = form.querySelector('#contact-status');
  const copied = form.querySelector('#copy-status');
  const container = form.querySelector('#turnstile-container');
  const prompts = {
    general: ['Consulta de proyecto', 'Hola, Frediian. Quisiera conversar sobre mi proyecto.'],
    web: ['Página web informativa', 'Hola, Frediian. Quisiera cotizar una página web informativa.'],
    ecommerce: ['Tienda en línea', 'Hola, Frediian. Quisiera cotizar una tienda en línea.'],
    android: ['Tienda con app Android', 'Hola, Frediian. Quisiera cotizar una tienda en línea con app Android.'],
    technical: ['Consultoría de TI', 'Hola, Frediian. Necesito asesoría en contratos, adquisiciones o procesos de TI.'],
  };

  let scriptReady;
  let widget;
  let token;
  let config;
  let session = 0;
  let intent;
  let channel;

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (scriptReady) return scriptReady;
    scriptReady = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      const timer = setTimeout(() => script.onerror(), 10000);
      script.onload = () => {
        clearTimeout(timer);
        if (window.turnstile) resolve();
        else script.onerror();
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        scriptReady = null;
        reject(new Error('Turnstile unavailable'));
      };
      document.head.appendChild(script);
    });
    return scriptReady;
  }

  function clearWhatsappLink() {
    if (!waLink) return;
    waLink.hidden = true;
    waLink.removeAttribute('href');
  }

  function resetWidget() {
    session++;
    token = '';
    send.disabled = true;
    clearWhatsappLink();
    if (widget !== undefined) window.turnstile.remove(widget);
    widget = undefined;
    container.hidden = true;
  }

  function unavailable() {
    resetWidget();
    channels.hidden = true;
    send.hidden = true;
    reply.disabled = reply.parentElement.hidden = true;
    retry.hidden = false;
    status.textContent = 'El contacto directo no está disponible por ahora. Puedes copiar tu mensaje para enviarlo más tarde.';
  }

  function selectChannel(value) {
    resetWidget();
    const current = session;
    channel = value;
    const mail = channel === 'email';
    reply.disabled = reply.parentElement.hidden = !mail;
    send.textContent = mail ? 'Enviar consulta' : 'Abrir WhatsApp';
    send.hidden = false;
    retry.hidden = true;
    status.textContent = mail ? 'Usaremos tu correo para responder a esta consulta.'
      : 'Podrás revisar tu mensaje antes de enviarlo en WhatsApp.';
    container.hidden = false;
    function challengeFailed() {
      if (current !== session) return;
      token = '';
      send.disabled = true;
      status.textContent = 'Vuelve a verificar la solicitud para continuar.';
      retry.hidden = false;
    }
    widget = window.turnstile.render(container, {
      sitekey: config.sitekey, action: 'contact_' + channel,
      theme: 'light', language: 'es', size: container.clientWidth < 300 ? 'compact' : 'flexible',
      'response-field': false,
      callback(value) {
        if (current !== session) return;
        token = value;
        send.disabled = !value;
        retry.hidden = true;
      },
      'error-callback': challengeFailed,
      'expired-callback': challengeFailed,
      'timeout-callback': challengeFailed,
    });
  }

  async function start() {
    resetWidget();
    const current = session;
    reply.disabled = reply.parentElement.hidden = true;
    channels.hidden = retry.hidden = send.hidden = true;
    channels.disabled = message.readOnly = false;
    status.textContent = 'Comprobando canales de contacto…';
    try {
      const result = await fetch('/api/contact/config.json', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (!result.ok) throw new Error();
      const data = await result.json();
      if (current !== session) return;
      if (!data.active || !data.sitekey || !(data.whatsapp || data.email)) return unavailable();
      await loadTurnstile();
      if (current !== session) return;
      config = data;
      const selected = data[channel] ? channel : data.whatsapp ? 'whatsapp' : 'email';
      for (const input of channels.querySelectorAll('input')) {
        input.disabled = !data[input.value];
        input.checked = input.value === selected;
      }
      channels.hidden = !(data.whatsapp && data.email);
      try { selectChannel(selected); } catch { unavailable(); }
    } catch {
      if (current === session) unavailable();
    }
  }

  document.querySelectorAll('[data-contact]').forEach(button => {
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.addEventListener('click', () => {
      form.reset();
      intent = button.dataset.contact;
      channel = 'whatsapp';
      dialog.querySelector('h2').textContent = prompts[intent][0];
      message.value = prompts[intent][1];
      copied.textContent = '';
      dialog.showModal();
      start();
    });
  });
  channels.addEventListener('change', event => {
    try { selectChannel(event.target.value); } catch { unavailable(); }
  });
  retry.addEventListener('click', start);
  dialog.querySelector('.share-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    resetWidget();
    form.reset();
    message.value = '';
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message.value);
      copied.textContent = 'Mensaje copiado.';
    } catch {
      message.focus();
      message.select();
      copied.textContent = 'Copia el texto seleccionado.';
    }
  });
  message.addEventListener('input', () => { copied.textContent = ''; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (send.hidden || send.disabled || !token) return;
    if (!message.value.trim()) {
      message.focus();
      status.textContent = 'Escribe tu consulta para continuar.';
      return;
    }
    const body = {intent, message: message.value, turnstileToken: token};
    if (channel === 'email') body.replyTo = reply.value.trim();
    resetWidget();
    const current = session;
    send.hidden = channels.disabled = message.readOnly = reply.disabled = true;
    status.textContent = channel === 'email' ? 'Enviando consulta…' : 'Preparando WhatsApp…';
    let failure = 'No se pudo confirmar la solicitud. Reintenta o copia el mensaje.';
    try {
      const response = await fetch('/api/contact/' + channel, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body), cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: AbortSignal.timeout(20000),
      });
      if (current !== session) return;
      if (!response.ok) {
        const reason = {
          400: 'Revisa que el mensaje y tu correo de respuesta sean válidos.',
          403: 'La verificación caducó. Vuelve a intentarlo.',
          404: 'El servicio de contacto no está disponible en este dominio.',
          413: 'El mensaje es demasiado largo. Acórtalo e inténtalo de nuevo.',
          429: 'Has alcanzado el límite de solicitudes. Espera un minuto.',
          502: 'El proveedor de correo rechazó el envío. Puedes probar con WhatsApp o copiar tu mensaje.',
          503: 'Este canal no está disponible en este momento. Puedes probar el otro canal o copiar tu mensaje.',
        };
        failure = reason[response.status] || failure;
        throw new Error();
      }
      const result = await response.json();
      if (current !== session) return;
      if (result.ok !== true) throw new Error();
      if (channel === 'email' && result.mode === 'sent') {
        status.textContent = 'Consulta enviada. Te responderemos al correo que indicaste.';
        channels.hidden = reply.parentElement.hidden = true;
        return;
      }
      if (channel !== 'whatsapp') throw new Error();
      const destination = new URL(result.url);
      if (destination.origin !== 'https://wa.me' || destination.username || destination.password
        || !/^\/[1-9]\d{7,14}$/.test(destination.pathname)) throw new Error();
      // Expose a direct user-tap link so mobile browsers (iOS Safari / WebViews) can always
      // open the native WhatsApp app or fall back to WhatsApp Web even if async redirect is blocked.
      if (waLink) {
        waLink.href = destination.href;
        waLink.hidden = false;
      }
      channels.disabled = message.readOnly = false;
      status.textContent = 'Si WhatsApp no se abre automáticamente, pulsa «Abrir WhatsApp» para continuar en la app o en WhatsApp Web.';
      location.assign(destination.href);
    } catch {
      if (current !== session) return;
      channels.disabled = message.readOnly = false;
      reply.disabled = channel !== 'email';
      retry.hidden = false;
      status.textContent = failure;
    }
  });
})();
