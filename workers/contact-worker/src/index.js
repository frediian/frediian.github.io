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

const clean = value => (typeof value === 'string' ? value.trim() : '');
const normalizePhone = value => clean(value).replace(/[\s+()-]+/g, '');

function channels(env) {
  const sitekey = clean(env.TURNSTILE_SITE_KEY);
  const secret = clean(env.TURNSTILE_SECRET_KEY);
  const wa = normalizePhone(env.WHATSAPP_NUMBER);
  const from = clean(env.EMAIL_FROM);
  const to = clean(env.CONTACT_EMAIL);
  const apiKey = clean(env.RESEND_API_KEY);
  const whatsapp = /^[1-9][0-9]{7,14}$/.test(wa);
  const mail = Boolean(apiKey && email(from) && email(to));
  if (!env.CONTACT_LIMIT || !secret || !sitekey || !(whatsapp || mail)) {
    return {active: false};
  }
  return {active: true, sitekey, whatsapp, email: mail};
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
    redirect: 'manual',
    signal: AbortSignal.timeout(7000),
  });
  if (response.type === 'opaqueredirect' || !response.ok) {
    console.error(JSON.stringify({stage: 'turnstile', status: response.status}));
    return false;
  }
  const data = await response.json();
  const valid = data.success === true && data.hostname === 'frediian.dev'
    && data.action === 'contact_' + channel;
  if (!valid) {
    console.warn(JSON.stringify({
      stage: 'turnstile_rejected',
      success: data.success === true,
      hostnameMatch: data.hostname === 'frediian.dev',
      actionMatch: data.action === 'contact_' + channel,
      errors: Array.isArray(data['error-codes']) ? data['error-codes'].slice(0, 5) : [],
    }));
  }
  return valid;
}

async function contact(request, env, ctx) {
  ctx.step = 'route';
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
  ctx.step = 'rate_limit';
  const {success} = await env.CONTACT_LIMIT.limit({key: ip});
  if (!success) return fail(429);

  ctx.step = 'read_body';
  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return fail(error instanceof RangeError ? 413 : 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400);
  const {intent, message, replyTo, turnstileToken} = body;
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  const trimmedReply = typeof replyTo === 'string' ? replyTo.trim() : '';
  if (typeof intent !== 'string' || !Object.hasOwn(SUBJECTS, intent)) return fail(400);
  if (typeof message !== 'string' || !trimmedMessage || message.length > 1200) return fail(400);
  if (channel === 'email' && !email(trimmedReply)) return fail(400);
  if (typeof turnstileToken !== 'string' || !turnstileToken || turnstileToken.length > 2048) return fail(403);
  ctx.step = 'turnstile_fetch';
  if (!await verify(clean(env.TURNSTILE_SECRET_KEY), turnstileToken, ip, channel)) return fail(403);

  if (channel === 'whatsapp') {
    // Encode spaces as %20 instead of '+' so both WhatsApp mobile apps and WhatsApp Web preserve text cleanly.
    ctx.step = 'whatsapp_url';
    const waNumber = normalizePhone(env.WHATSAPP_NUMBER);
    const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(trimmedMessage)}`;
    return json({ok: true, url});
  }

  // Never let the request select a recipient, sender or subject.
  ctx.step = 'resend_fetch';
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + clean(env.RESEND_API_KEY), 'Content-Type': 'application/json'},
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from: clean(env.EMAIL_FROM), to: [clean(env.CONTACT_EMAIL)], reply_to: trimmedReply,
      subject: 'Frediian — ' + SUBJECTS[intent], text: trimmedMessage,
    }),
  });
  if (result.type === 'opaqueredirect' || !result.ok) {
    console.error(JSON.stringify({stage: 'resend', status: result.status}));
    return fail(502);
  }
  return json({ok: true, mode: 'sent'});
}

export default {
  async fetch(request, env) {
    const ctx = {step: 'init'};
    try {
      return await contact(request, env, ctx);
    } catch (error) {
      console.error(JSON.stringify({stage: 'worker_error', step: ctx.step, type: error?.name || 'Error'}));
      return fail(503);
    }
  },
};
