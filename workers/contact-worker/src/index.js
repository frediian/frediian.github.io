// Same-origin contact relay. Only the public widget key and channel availability
// can be read without a successful Turnstile check.
const ORIGIN = 'https://frediian.dev';
const PREFIX = '/api/contact/';
const BODY_LIMIT = 8192;
const SUBJECTS = {
  general: 'Consulta de proyecto',
  technical: 'Consultoría de TI',
  web: 'Página web informativa',
  ecommerce: 'Tienda en línea',
  android: 'Tienda con aplicación Android',
};

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

const fail = status => json({ok: false}, status);
const email = value => typeof value === 'string' && value.length <= 254
  && /^[^\s@<>(),;:"\x00-\x1F\x7F]+@[^\s@<>(),;:"\x00-\x1F\x7F]+\.[a-z]{2,}$/i.test(value);

function channels(env) {
  const whatsapp = /^[1-9][0-9]{7,14}$/.test(env.WHATSAPP_NUMBER || '');
  const mail = Boolean(env.RESEND_API_KEY && email(env.EMAIL_FROM) && email(env.CONTACT_EMAIL));
  if (!env.CONTACT_LIMIT || !env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY || !(whatsapp || mail)) {
    return {active: false};
  }
  return {active: true, sitekey: env.TURNSTILE_SITE_KEY, whatsapp, email: mail};
}

async function readBody(request) {
  const length = Number(request.headers.get('content-length'));
  if (length > BODY_LIMIT) throw new RangeError();
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0;
  let text = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) {
      await reader.cancel();
      throw new RangeError();
    }
    text += decoder.decode(value, {stream: true});
  }
  return JSON.parse(text + decoder.decode());
}

async function verify(secret, token, ip, channel) {
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({secret, response: token, remoteip: ip}),
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) return false;
  const data = await response.json();
  return data.success === true && data.hostname === 'frediian.dev'
    && data.action === 'contact_' + channel;
}

async function contact(request, env) {
  const {origin, pathname} = new URL(request.url);
  if (origin !== ORIGIN || !pathname.startsWith(PREFIX)) return fail(404);
  const channel = pathname.slice(PREFIX.length);
  const available = channels(env);
  if (channel === 'config.json' && request.method === 'GET') return json(available);
  if (!['whatsapp', 'email'].includes(channel)) return fail(404);
  if (request.method !== 'POST') return fail(405);
  if (request.headers.get('origin') !== ORIGIN) return fail(403);
  if (!available[channel]) return fail(503);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415);
  }
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return fail(403);
  const {success} = await env.CONTACT_LIMIT.limit({key: ip});
  if (!success) return fail(429);

  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return fail(error instanceof RangeError ? 413 : 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400);
  const {intent, message, replyTo, turnstileToken} = body;
  if (typeof intent !== 'string' || !Object.hasOwn(SUBJECTS, intent)) return fail(400);
  if (typeof message !== 'string' || !message.trim() || message.length > 1200) return fail(400);
  if (channel === 'email' && !email(replyTo)) return fail(400);
  if (typeof turnstileToken !== 'string' || !turnstileToken || turnstileToken.length > 2048) return fail(403);
  if (!await verify(env.TURNSTILE_SECRET_KEY, turnstileToken, ip, channel)) return fail(403);

  if (channel === 'whatsapp') {
    const url = new URL('https://wa.me/' + env.WHATSAPP_NUMBER);
    url.searchParams.set('text', message.trim());
    return json({ok: true, url: url.href});
  }

  // Never let the request select a recipient, sender or subject.
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json'},
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from: env.EMAIL_FROM, to: [env.CONTACT_EMAIL], reply_to: replyTo,
      subject: 'Frediian — ' + SUBJECTS[intent], text: message.trim(),
    }),
  });
  return result.ok ? json({ok: true, mode: 'sent'}) : fail(502);
}

export default {
  async fetch(request, env) {
    try {
      return await contact(request, env);
    } catch {
      return fail(503);
    }
  },
};
