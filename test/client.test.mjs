// Offline tests: every request goes to a fake fetch, nothing leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Dotclone, {
  APIConnectionError,
  APIStatusError,
  APITimeoutError,
  AuthenticationError,
  BadRequestError,
  InsufficientCreditsError,
  InternalServerError,
  NotFoundError,
  RateLimitError,
} from '../dist/esm/index.js';

const KEY = 'sk_live_test_offline';

function json(status, body, headers = {}) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** A fake fetch that answers from `handler` and records every request. */
function fake(handler) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url);
    let body;
    if (typeof init.body === 'string') body = JSON.parse(init.body);
    else if (init.body instanceof FormData) body = init.body;
    const req = { url: u, method: init.method, headers: init.headers ?? {}, body, signal: init.signal };
    calls.push(req);
    return handler(req, calls.length);
  };
  return { fn, calls };
}

function client(handler, opts = {}) {
  const f = fake(handler);
  const c = new Dotclone({ apiKey: KEY, baseURL: 'https://api.test', maxRetries: 2, fetch: f.fn, ...opts });
  return { c, calls: f.calls };
}

test('needs a key, refuses a public key', () => {
  const saved = process.env.DOTCLONE_API_KEY;
  delete process.env.DOTCLONE_API_KEY;
  try {
    assert.throws(() => new Dotclone({ fetch: async () => json(200, {}) }), /No API key/);
    assert.throws(() => new Dotclone({ apiKey: 'pk_live_x', fetch: async () => json(200, {}) }), /public key/);
  } finally {
    if (saved !== undefined) process.env.DOTCLONE_API_KEY = saved;
  }
});

test('reads DOTCLONE_API_KEY and DOTCLONE_BASE_URL', async () => {
  process.env.DOTCLONE_API_KEY = KEY;
  process.env.DOTCLONE_BASE_URL = 'https://env.test/';
  try {
    const f = fake(() => json(200, []));
    const c = new Dotclone({ fetch: f.fn });
    await c.agents.list();
    assert.equal(f.calls[0].url.origin, 'https://env.test');
    assert.equal(f.calls[0].headers.Authorization, `Bearer ${KEY}`);
  } finally {
    delete process.env.DOTCLONE_API_KEY;
    delete process.env.DOTCLONE_BASE_URL;
  }
});

test('refuses to run in a browser unless allowed', () => {
  globalThis.window = {};
  globalThis.document = {};
  try {
    assert.throws(() => new Dotclone({ apiKey: KEY, fetch: async () => json(200, {}) }), /browser/);
    assert.ok(new Dotclone({ apiKey: KEY, fetch: async () => json(200, {}), dangerouslyAllowBrowser: true }));
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('sends headers, path, query and JSON body', async () => {
  const { c, calls } = client(() => json(200, { id: 'call_1', status: 'queued' }));
  const call = await c.calls.create({ workflow_id: 'wf 1', to_number: '+14155551234', scheduled_at: new Date('2026-12-15T10:00:00Z') });
  assert.equal(call.id, 'call_1');
  const r = calls[0];
  assert.equal(r.method, 'POST');
  assert.equal(r.url.pathname, '/v1/calls/create');
  assert.equal(r.headers['Content-Type'], 'application/json');
  assert.match(r.headers['User-Agent'], /^dotclone-node\/\d/);
  assert.deepEqual(r.body, { workflow_id: 'wf 1', to_number: '+14155551234', scheduled_at: '2026-12-15T10:00:00.000Z' });

  await c.calls.list({ status: 'completed', page_size: 10, search: undefined });
  assert.equal(calls[1].url.search, '?status=completed&page_size=10');
});

test('ids are URL-escaped and required', async () => {
  const { c, calls } = client(() => json(200, {}));
  await c.agents.get('a/b?c');
  assert.equal(calls[0].url.pathname, '/v1/agents/a%2Fb%3Fc');
  assert.throws(() => c.agents.get(''), /id is required/);
});

test('unset fields are not sent', async () => {
  const { c, calls } = client(() => json(200, {}));
  await c.agents.update('a1', { agent_name: 'New', system_prompt: undefined });
  assert.deepEqual(calls[0].body, { agent_name: 'New' });
  await c.chats.end('s1');
  assert.deepEqual(calls[1].body, {});
});

test('errors by status, with the API message', async () => {
  const cases = [
    [400, { workflow_id: ['This field is required.'] }, BadRequestError, 'workflow_id: This field is required.'],
    [401, { detail: 'Invalid token.' }, AuthenticationError, 'Invalid token.'],
    [402, { error: 'Insufficient credits' }, InsufficientCreditsError, 'Insufficient credits'],
    [403, { error: 'Invalid or revoked API key' }, AuthenticationError, 'Invalid or revoked API key'],
    [404, { error: { message: 'Agent not found' } }, NotFoundError, 'Agent not found'],
    [500, '<html>oops</html>', InternalServerError, 'Dotclone API returned HTTP 500.'],
  ];
  for (const [status, body, Cls, message] of cases) {
    const { c } = client(() =>
      typeof body === 'string'
        ? new Response(body, { status, headers: { 'content-type': 'text/html', 'x-request-id': 'req_9' } })
        : json(status, body),
      { maxRetries: 0 },
    );
    await assert.rejects(c.agents.get('a1'), (e) => {
      assert.ok(e instanceof Cls, `${status} -> ${e.constructor.name}`);
      assert.ok(e instanceof APIStatusError);
      assert.equal(e.status, status);
      assert.equal(e.message, message);
      return true;
    });
  }
});

test('GET is retried on 503, then succeeds', async () => {
  const { c, calls } = client((req, n) => (n < 3 ? json(503, { error: 'busy' }, { 'retry-after': '0' }) : json(200, [])));
  assert.deepEqual(await c.agents.list(), []);
  assert.equal(calls.length, 3);
});

test('POST is never retried on 5xx or a network error (no double call)', async () => {
  const a = client(() => json(502, { error: 'bad gateway' }));
  await assert.rejects(a.c.calls.create({ workflow_id: 'w', to_number: '+1' }), InternalServerError);
  assert.equal(a.calls.length, 1);

  const b = client(() => { throw new TypeError('fetch failed'); });
  await assert.rejects(b.c.calls.create({ workflow_id: 'w', to_number: '+1' }), APIConnectionError);
  assert.equal(b.calls.length, 1);
});

test('POST is retried on 429 and the error tells how long to wait', async () => {
  const ok = client((req, n) => (n === 1 ? json(429, { error: 'slow down' }, { 'retry-after': '0' }) : json(200, { id: 'x' })));
  assert.equal((await ok.c.calls.create({ workflow_id: 'w', to_number: '+1' })).id, 'x');
  assert.equal(ok.calls.length, 2);

  const no = client(() => json(429, { error: 'slow down' }, { 'retry-after': '7' }), { maxRetries: 0 });
  await assert.rejects(no.c.agents.list(), (e) => e instanceof RateLimitError && e.retryAfter === 7);
});

test('GET network errors are retried, then reported', async () => {
  const { c, calls } = client(() => { throw new TypeError('fetch failed'); }, { maxRetries: 1 });
  await assert.rejects(c.agents.list(), (e) => e instanceof APIConnectionError && !(e instanceof APITimeoutError));
  assert.equal(calls.length, 2);
});

test('timeouts raise APITimeoutError', async () => {
  const hang = (req) => new Promise((_, reject) => req.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const { c } = client(hang, { timeout: 20, maxRetries: 0 });
  await assert.rejects(c.agents.list(), APITimeoutError);
});

test('a caller abort is passed through, not retried', async () => {
  const hang = (req) => new Promise((_, reject) => req.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const f = fake(hang);
  const c = new Dotclone({ apiKey: KEY, baseURL: 'https://api.test', fetch: f.fn });
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(new Error('stop')), 10);
  await assert.rejects(c.request('GET', '/v1/agents', { signal: ctrl.signal }), /stop/);
  assert.equal(f.calls.length, 1);
});

test('listAll walks every page (calls, chats)', async () => {
  const pages = { 1: [1, 2], 2: [3, 4], 3: [5] };
  const { c, calls } = client((req) => {
    const p = Number(req.url.searchParams.get('page'));
    return json(200, { count: 5, page: p, page_size: 2, total_pages: 3, results: pages[p] });
  });
  const seen = [];
  for await (const x of c.calls.listAll({ pageSize: 2, status: 'completed' })) seen.push(x);
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url.searchParams.get('status'), 'completed');

  const chats = client(() => json(200, { results: [] }));
  for await (const _ of chats.c.chats.listAll()) assert.fail('no items expected');
  assert.equal(chats.calls.length, 1);
});

test('campaigns.listAll pages with limit/offset', async () => {
  const { c, calls } = client((req) => {
    const off = Number(req.url.searchParams.get('offset'));
    return json(200, { campaigns: [{ id: `c${off}` }, { id: `c${off + 1}` }].slice(0, off >= 4 ? 1 : 2), total: 5 });
  });
  const ids = [];
  for await (const x of c.calls.campaigns.listAll({ pageSize: 2 })) ids.push(x.id);
  assert.deepEqual(ids, ['c0', 'c1', 'c2', 'c3', 'c4']);
  assert.deepEqual(calls.map((r) => r.url.searchParams.get('offset')), ['0', '2', '4']);
});

test('tts.generate merges setting shortcuts', async () => {
  const { c, calls } = client(() => json(200, { audio_url: 'https://cdn.test/a.mp3', tts_id: 1 }));
  await c.tts.generate({ text: 'Hi', voice_id: 'v1', speed: 1.1, settings: { stability: 0.4 } });
  assert.deepEqual(calls[0].body, { text: 'Hi', voice_id: 'v1', settings: { stability: 0.4, speed: 1.1 } });
});

test('tts.download never sends the API key and can save a file', async () => {
  const seen = [];
  const f = async (url, init = {}) => {
    seen.push({ url, headers: init.headers ?? {} });
    return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  };
  const c = new Dotclone({ apiKey: KEY, fetch: f });
  const dir = mkdtempSync(join(tmpdir(), 'dotclone-'));
  const path = join(dir, 'out.mp3');
  const data = await c.tts.download({ audio_url: 'https://cdn.test/a.mp3' }, path);
  assert.deepEqual([...data], [1, 2, 3]);
  assert.deepEqual([...readFileSync(path)], [1, 2, 3]);
  assert.equal(seen[0].headers.Authorization, undefined);
  await assert.rejects(c.tts.download({}), /No audio URL/);
});

test('voices.clone uploads paths, blobs and bytes as multipart', async () => {
  const { c, calls } = client(() => json(201, { voice_id: 'v9' }));
  const dir = mkdtempSync(join(tmpdir(), 'dotclone-'));
  const p = join(dir, 'me.wav');
  writeFileSync(p, new Uint8Array([9, 9]));
  const v = await c.voices.clone({
    name: 'Me',
    provider: 'elevenlabs',
    tags: ['calm', 'warm'],
    audio_files: [p, new Blob([new Uint8Array([1])], { type: 'audio/mpeg' }), { name: 'c.ogg', data: new Uint8Array([2]) }],
  });
  assert.equal(v.voice_id, 'v9');
  const form = calls[0].body;
  assert.ok(form instanceof FormData);
  assert.equal(calls[0].headers['Content-Type'], undefined, 'fetch sets the multipart boundary');
  assert.equal(form.get('name'), 'Me');
  assert.equal(form.get('tags'), 'calm,warm');
  const files = form.getAll('audio_files');
  assert.deepEqual(files.map((f) => f.name), ['me.wav', 'sample2.mp3', 'c.ogg']);
  assert.equal(files[0].type, 'audio/wav');
  assert.equal(files[2].type, 'audio/ogg');
  await assert.rejects(c.voices.clone({ name: 'x', provider: 'p', audio_files: [] }), /at least one/);
});

test('every resource method hits the documented endpoint', async () => {
  const { c, calls } = client(() => json(200, {}));
  const run = [
    [() => c.agents.list(), 'GET', '/v1/agents'],
    [() => c.agents.get('a'), 'GET', '/v1/agents/a'],
    [() => c.agents.create({ agent_name: 'x' }), 'POST', '/v1/agents'],
    [() => c.agents.update('a', {}), 'PUT', '/v1/agents/a'],
    [() => c.agents.delete('a'), 'DELETE', '/v1/agents/a'],
    [() => c.agents.publish('a', { phone_number_id: 'p' }), 'POST', '/v1/agents/a/publish'],
    [() => c.calls.create({ workflow_id: 'w', to_number: '+1' }), 'POST', '/v1/calls/create'],
    [() => c.calls.list(), 'GET', '/v1/calls'],
    [() => c.calls.get('k'), 'GET', '/v1/calls/k'],
    [() => c.calls.end('k'), 'POST', '/v1/calls/k/end'],
    [() => c.calls.delete('k'), 'DELETE', '/v1/calls/k'],
    [() => c.calls.stats(), 'GET', '/v1/calls/stats'],
    [() => c.calls.campaigns.list(), 'GET', '/v1/calls/campaigns'],
    [() => c.calls.campaigns.get('m'), 'GET', '/v1/calls/campaigns/m'],
    [() => c.calls.campaigns.create({ name: 'n', workflow_id: 'w', phone_numbers: ['+1'] }), 'POST', '/v1/calls/campaigns'],
    [() => c.calls.campaigns.update('m', { name: 'n2' }), 'PATCH', '/v1/calls/campaigns/m'],
    [() => c.calls.campaigns.delete('m'), 'DELETE', '/v1/calls/campaigns/m'],
    [() => c.calls.campaigns.start('m'), 'POST', '/v1/calls/campaigns/m/start'],
    [() => c.calls.campaigns.pause('m'), 'POST', '/v1/calls/campaigns/m/pause'],
    [() => c.calls.campaigns.cancel('m'), 'POST', '/v1/calls/campaigns/m/cancel'],
    [() => c.chats.start({ workflow_id: 'w' }), 'POST', '/v1/chats/start'],
    [() => c.chats.sendMessage('s', 'hi'), 'POST', '/v1/chats/s/message'],
    [() => c.chats.get('s'), 'GET', '/v1/chats/s'],
    [() => c.chats.end('s'), 'POST', '/v1/chats/s/end'],
    [() => c.chats.list(), 'GET', '/v1/chats'],
    [() => c.chats.stats(), 'GET', '/v1/chats/stats'],
    [() => c.phoneNumbers.list(), 'GET', '/v1/phone-numbers'],
    [() => c.phoneNumbers.get('n'), 'GET', '/v1/phone-numbers/n'],
    [() => c.phoneNumbers.update('n', { friendly_name: 'x' }), 'PATCH', '/v1/phone-numbers/n'],
    [() => c.phoneNumbers.delete('n'), 'DELETE', '/v1/phone-numbers/n'],
    [() => c.phoneNumbers.getForwarding('n'), 'GET', '/v1/phone-numbers/n/forwarding'],
    [() => c.phoneNumbers.setForwarding('n', { inbound_action: 'reject' }), 'PUT', '/v1/phone-numbers/n/forwarding'],
    [() => c.phoneNumbers.createSipTrunk({ phone_number: '+1', sip_uri: 'sip:x' }), 'POST', '/v1/phone-numbers/sip-trunk'],
    [() => c.phoneProviders.list(), 'GET', '/v1/phone-providers'],
    [() => c.phoneProviders.get('twilio'), 'GET', '/v1/phone-providers/twilio'],
    [() => c.tts.generate({ text: 't', voice_id: 'v' }), 'POST', '/v1/tts/generate'],
    [() => c.tts.multiVoice({ segments: [] }), 'POST', '/v1/tts/multi-voice'],
    [() => c.tts.preview({ voice_id: 'v' }), 'POST', '/v1/tts/preview'],
    [() => c.tts.enhance({ text: 't' }), 'POST', '/v1/tts/enhance'],
    [() => c.tts.status(5), 'GET', '/v1/tts/status/5'],
    [() => c.tts.voices(), 'GET', '/v1/tts/voices'],
    [() => c.tts.providers(), 'GET', '/v1/tts/providers'],
    [() => c.tts.modelSettings('m'), 'GET', '/v1/tts/model-settings/m'],
    [() => c.tts.userSettings(), 'GET', '/v1/tts/user-settings'],
    [() => c.tts.updateUserSettings({ provider: 'x' }), 'POST', '/v1/tts/user-settings'],
    [() => c.voices.list(), 'GET', '/v1/voices'],
    [() => c.voices.clone({ name: 'n', provider: 'p', audio_files: { name: 'a.mp3', data: new Uint8Array([1]) } }), 'POST', '/v1/voices/clone'],
    [() => c.voices.delete('v'), 'DELETE', '/v1/voices/v'],
    [() => c.voices.preview({ voice_id: 'v' }), 'POST', '/v1/agent/voices/preview'],
    [() => c.voices.cloneProviders(), 'GET', '/v1/agent/voices/clone-providers'],
  ];
  assert.equal(run.length, 50);
  for (const [fn, method, path] of run) {
    const before = calls.length;
    await fn();
    const r = calls[before];
    assert.equal(`${r.method} ${r.url.pathname}`, `${method} ${path}`);
  }
});
