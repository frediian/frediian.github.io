import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/contact-worker/src/index.js';

const origin = 'https://frediian.dev';
const url = origin + '/api/contact/';
const headers = {origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.40'};
const body = {message: 'Consulta', intent: 'web', turnstileToken: 'sample'};
const emailBody = {...body, replyTo: 'visitor@example.org'};
const env = {
  CONTACT_LIMIT: {limit: async () => ({success: true})},
  TURNSTILE_SITE_KEY: 'publicKey',
  TURNSTILE_SECRET_KEY: 'secretKey',
  CONTACT_EMAIL: 'recipient@example.org',
  EMAIL_FROM: 'sender@example.org',
  RESEND_API_KEY: 'local-example',
  WHATSAPP_NUMBER: '1' + '202' + '555' + '0145',
};

function post(name, data = body, config = env, custom = {}) {
  return worker.fetch(new Request(url + name, {
    method: 'POST', headers: {...headers, ...custom}, body: JSON.stringify(data),
  }), config);
}

function mockedServices(t, verify = {}, status = 200) {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (destination, options) => {
    assert.equal(options.redirect, 'manual');
    if (destination === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      assert.equal(options.body.get('remoteip'), headers['cf-connecting-ip']);
      assert.equal(options.body.get('response'), body.turnstileToken);
      return Response.json({success:true, hostname:'frediian.dev', action:'contact_whatsapp', ...verify});
    }
    assert.equal(destination, 'https://api.resend.com/emails');
    sent.push(JSON.parse(options.body));
    return Response.json({}, {status});
  });
  return sent;
}

test('only public configuration is readable', async () => {
  const config = await worker.fetch(new Request(url + 'config.json'), env);
  assert.deepEqual(await config.json(), {active:true, sitekey:env.TURNSTILE_SITE_KEY, whatsapp:true, email:true});
  assert.match(config.headers.get('cache-control'), /no-store/);
  for (const key of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'CONTACT_LIMIT']) {
    const missing = {...env, [key]:undefined};
    const disabled = await worker.fetch(new Request(url + 'config.json'), missing);
    assert.deepEqual(await disabled.json(), {active:false});
    assert.equal((await post('whatsapp', body, missing)).status, 503);
  }
});

test('rejects unrelated origins, routes, methods and oversized inputs', async () => {
  assert.equal((await post('whatsapp', body, env, {origin:'https://example.net'})).status, 403);
  assert.equal((await post('whatsapp', body, env, {'content-type':'text/plain'})).status, 415);
  assert.equal((await post('whatsapp', {...body, message:'a'.repeat(1201)})).status, 400);
  assert.equal((await post('whatsapp', {...body, message:'á'.repeat(4500)})).status, 413);
  assert.equal((await post('whatsapp', {...body, turnstileToken:''})).status, 403);
  assert.equal((await post('email', {...body, replyTo:'invalid'})).status, 400);
  assert.equal((await post('email', {...body, replyTo:'v@example.org\r\nBcc:x@example.org'})).status, 400);
  assert.equal((await worker.fetch(new Request(url+'email'),env)).status, 405);
  assert.equal((await post('unknown')).status, 404);
});

test('rate limits requests before verification', async t => {
  const network = t.mock.method(globalThis,'fetch', () => { throw new Error(); });
  const limited = {...env,CONTACT_LIMIT:{limit:async()=>({success:false})}};
  assert.equal((await post('whatsapp',body,limited)).status,429);
  assert.equal((await post('email',emailBody,limited)).status,429);
  assert.equal(network.mock.callCount(), 0);
});

for (const invalid of [{success:false}, {hostname:'example.net'}, {action:'contact_email'}]) {
  test('requires a valid WhatsApp challenge ' + JSON.stringify(invalid), async t => {
    mockedServices(t, invalid);
    const response = await post('whatsapp');
    assert.equal(response.status,403);
    assert.deepEqual(await response.json(), {ok:false});
  });
}

test('returns a WhatsApp URL only on successful verification', async t => {
  mockedServices(t);
  const response = await post('whatsapp');
  assert.equal(response.status,200);
  const result = await response.json();
  assert.equal(result.url, 'https://wa.me/' + env.WHATSAPP_NUMBER + '?text=Consulta');
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('keeps the recipient fixed and private, and does not allow arbitrary headers', async t => {
  const sent = mockedServices(t, {action:'contact_email'});
  const response = await post('email',{...emailBody, to:'ignored@example.net', subject:'ignored'});
  assert.deepEqual(await response.json(), {ok:true, mode:'sent'});
  assert.equal(sent.length,1);
  assert.deepEqual(sent[0].to,[env.CONTACT_EMAIL]);
  assert.equal(sent[0].reply_to,emailBody.replyTo);
  assert.notEqual(sent[0].subject,'ignored');
});

test('no direct email fallback when a secret or provider is unavailable', async t => {
  const sent = mockedServices(t,{action:'contact_email'},502);
  for (const missing of ['RESEND_API_KEY','EMAIL_FROM','CONTACT_EMAIL']) {
    const response = await post('email',emailBody,{...env, [missing]:undefined});
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(), {ok:false});
  }
  assert.equal(sent.length,0);
  const failure = await post('email',emailBody);
  assert.equal(failure.status,502);
  assert.deepEqual(await failure.json(), {ok:false});
});

test('normalizes formatted WhatsApp numbers and encodes spaces as %20', async t => {
  mockedServices(t);
  const formatted = {...env, WHATSAPP_NUMBER: ' +1 (202) 555-0145 '};
  const response = await post('whatsapp', {...body, message: 'Hola quiero una web'}, formatted);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.url, 'https://wa.me/12025550145?text=Hola%20quiero%20una%20web');
});

test('rejects 3xx redirect responses from Turnstile and Resend', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302,
    headers: {Location: 'https://example.net/redirect'},
  }));
  const wa = await post('whatsapp');
  assert.equal(wa.status, 403);
  assert.deepEqual(await wa.json(), {ok: false});

  mockedServices(t, {action: 'contact_email'}, 302);
  const mail = await post('email', emailBody);
  assert.equal(mail.status, 502);
  assert.deepEqual(await mail.json(), {ok: false});
});

