/* Checks the local server without touching OpenAI:  node tests/server.test.js
   A stand-in for the OpenAI API runs on this machine; the server is pointed at it, and at a throwaway settings file. */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const STUB_PORT = 5991, PORT = 5189;
const envFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'truckshare-')), 'test.env');
process.env.PORT = String(PORT);
process.env.TRUCKSHARE_ENV_FILE = envFile;
process.env.OPENAI_BASE_URL = 'http://127.0.0.1:' + STUB_PORT + '/v1';
delete process.env.OPENAI_API_KEY; delete process.env.OPENAI_MODEL;

const KEY = 'sk-test-0123456789abcdefghijWXYZ';
const FIELDS = { owner: null, pallets: 4, weight_lbs: 2204.6, origin: 'LAX', destination: 'ORD', destination_unclear: false, date: null, ready_window: null,
  ready_window_unclear: true, ready_time: null, due_date: null, due_time: null, stackable: null, pallet_type: null, fragile: false, client: 'Sunrise', contact: 'Alex',
  settle: null, settle_unclear: true, bill_amount: null, pay_amount: null, notes: ['备货时段和结算方式没有选定。'] };
const seen = [];
const stub = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = body ? JSON.parse(body) : null;
    seen.push({ url: req.url, auth: req.headers.authorization, body: json });
    const out = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.authorization !== 'Bearer ' + KEY) return out(401, { error: { message: 'Incorrect API key provided: ' + String(req.headers.authorization).slice(7) } });
    if (req.url.indexOf('/v1/models/') === 0) return req.url.endsWith('/no-such-model') ? out(404, { error: { message: 'The model does not exist' } }) : out(200, { id: 'x' });
    if (req.url === '/v1/responses') {
      if (json.model === 'chat-only') return out(404, { error: { message: 'Unknown endpoint' } });
      if (json.model === 'no-such-model') return out(404, { error: { message: 'The model does not exist' } });
      return out(200, { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(FIELDS) }] }] });
    }
    if (req.url === '/v1/chat/completions') {
      if (json.model === 'no-such-model') return out(404, { error: { message: 'The model does not exist' } });
      return out(200, { choices: [{ message: { content: JSON.stringify(Object.assign({}, FIELDS, { pallets: 7 })), refusal: null } }] });
    }
    out(404, { error: { message: 'nope' } });
  });
});

const { server } = require('../server.js');
function ask(method, url, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: PORT, path: url, method,
      headers: Object.assign(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}, headers || {}) }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch (e) { /* a file */ } resolve({ status: res.statusCode, type: res.headers['content-type'], json, text }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
let passed = 0;
async function ok(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + (e && e.message)); process.exitCode = 1; }
}
const LANE = 'Lane LAX to ORD ,, Alex  4 skids/ 1000 kgs  ready 12/31  Morning / afternoon / Evening  , Client : Sunrise   SPEEDX : BILL / PAY trucker';
const ctx = { text: LANE, co: 'AGS', branch: 'LAX', today: '2026-12-30', hubs: ['ORD', 'LAX'], stations: ['IND', 'STL'] };

(async () => {
  await new Promise((r) => stub.listen(STUB_PORT, '127.0.0.1', r));
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  console.log('\nlocal server');
  await ok('the page, its scripts and its pictures are served', async () => {
    const page = await ask('GET', '/'), parts = page.text.match(/assets\/[^"' ]+/g);
    assert.strictEqual(page.status, 200); assert.ok(parts.length > 15, parts.length + ' files');
    for (const f of parts) assert.strictEqual((await ask('GET', '/' + f)).status, 200, f);
    for (const [f, type] of [['ags-logo-hd.png', 'image/png'], ['login-wide.webp', 'image/webp'], ['login-tall.webp', 'image/webp']]) {
      const r = await ask('GET', '/assets/img/' + f); assert.strictEqual(r.status, 200, f); assert.strictEqual(r.type, type);
    }
  });
  await ok('without a key the server says so and reads nothing', async () => {
    const s = await ask('GET', '/api/ai/status');
    assert.strictEqual(s.json.configured, false); assert.strictEqual(s.json.keyHint, '');
    const p = await ask('POST', '/api/ai/parse', ctx);
    assert.strictEqual(p.json.ok, false); assert.strictEqual(seen.length, 0);
  });
  await ok('a key is checked, kept in the settings file, and never sent back', async () => {
    assert.strictEqual((await ask('POST', '/api/ai/key', { key: 'abc' })).status, 400);
    assert.strictEqual((await ask('POST', '/api/ai/key', { key: 'sk-has space in it 1234567890' })).status, 400);
    const r = await ask('POST', '/api/ai/key', { key: KEY, model: 'gpt-test' });
    assert.strictEqual(r.json.configured, true); assert.strictEqual(r.json.model, 'gpt-test'); assert.strictEqual(r.json.keyHint, '…WXYZ');
    assert.ok(r.text.indexOf(KEY) < 0 && (await ask('GET', '/api/ai/status')).text.indexOf(KEY) < 0);
    assert.ok(fs.readFileSync(envFile, 'utf8').indexOf('OPENAI_API_KEY=' + KEY) >= 0);
    assert.strictEqual((await ask('POST', '/api/ai/test', {})).json.ok, true);
  });
  await ok('a sentence is read through the Responses API with a strict schema, and only the sentence goes out', async () => {
    seen.length = 0;
    const r = await ask('POST', '/api/ai/parse', ctx);
    assert.strictEqual(r.json.ok, true); assert.strictEqual(r.json.fields.pallets, 4); assert.strictEqual(r.json.model, 'gpt-test');
    assert.ok(r.text.indexOf(KEY) < 0);
    const call = seen[0];
    assert.strictEqual(call.url, '/v1/responses'); assert.strictEqual(call.auth, 'Bearer ' + KEY);
    assert.strictEqual(call.body.model, 'gpt-test'); assert.strictEqual(call.body.input, LANE); assert.strictEqual(call.body.store, false);
    const f = call.body.text.format;
    assert.strictEqual(f.type, 'json_schema'); assert.strictEqual(f.strict, true); assert.strictEqual(f.schema.additionalProperties, false);
    assert.deepStrictEqual(f.schema.required.slice().sort(), Object.keys(f.schema.properties).sort());
    assert.deepStrictEqual(Object.keys(call.body).sort(), ['input', 'instructions', 'model', 'store', 'text']);
    assert.ok(/LAX station/.test(call.body.instructions) && /2026-12-30/.test(call.body.instructions) && /IND, STL/.test(call.body.instructions));
  });
  await ok('where only Chat Completions exists the same question is asked that way; a wrong model is explained', async () => {
    await ask('POST', '/api/ai/key', { model: 'chat-only' });
    seen.length = 0;
    const r = await ask('POST', '/api/ai/parse', ctx);
    assert.strictEqual(r.json.ok, true); assert.strictEqual(r.json.fields.pallets, 7);
    assert.deepStrictEqual(seen.map((s) => s.url), ['/v1/responses', '/v1/chat/completions']);
    assert.strictEqual(seen[1].body.response_format.json_schema.strict, true);
    await ask('POST', '/api/ai/key', { model: 'no-such-model' });
    const bad = await ask('POST', '/api/ai/parse', ctx);
    assert.strictEqual(bad.json.ok, false); assert.ok(/no-such-model/.test(bad.json.error) && /AI 设置/.test(bad.json.error), bad.json.error);
    assert.strictEqual((await ask('POST', '/api/ai/test', {})).json.ok, false);
    await ask('POST', '/api/ai/key', { model: 'gpt-test' });
  });
  await ok('only this machine\'s own page may use the API', async () => {
    assert.strictEqual((await ask('POST', '/api/ai/parse', ctx, { Origin: 'http://evil.example' })).status, 403);
    assert.strictEqual((await ask('POST', '/api/ai/parse', ctx, { Host: 'evil.example' })).status, 403);
    assert.strictEqual((await ask('POST', '/api/ai/parse', ctx, { 'Content-Type': 'text/plain' })).status, 403);
    assert.strictEqual((await ask('POST', '/api/ai/key', { key: KEY }, { Origin: 'http://evil.example' })).status, 403);
    assert.strictEqual((await ask('POST', '/api/ai/parse', ctx, { Origin: 'http://localhost:' + PORT, Host: 'localhost:' + PORT })).status, 200);
  });
  await ok('the page\'s files are served; the settings file, the server and the tests are not', async () => {
    assert.strictEqual((await ask('GET', '/')).status, 200);
    assert.strictEqual((await ask('GET', '/assets/js/10-data.js')).status, 200);
    for (const u of ['/.env', '/server.js', '/tests/run.js', '/assets/../server.js', '/assets/%2e%2e/.env', '/README.md', '/.git/config']) {
      assert.strictEqual((await ask('GET', u)).status, 404, u);
    }
  });
  await ok('a wrong key is reported without repeating it; removing the key turns the connection off', async () => {
    await ask('POST', '/api/ai/key', { key: 'sk-wrong-0123456789abcdefghij0000' });
    const bad = await ask('POST', '/api/ai/parse', ctx);
    assert.strictEqual(bad.json.ok, false); assert.ok(/无效/.test(bad.json.error)); assert.ok(bad.text.indexOf('sk-wrong-0123456789') < 0, bad.text);
    const r = await ask('DELETE', '/api/ai/key', {});
    assert.strictEqual(r.json.configured, false); assert.ok(fs.readFileSync(envFile, 'utf8').indexOf('OPENAI_API_KEY') < 0);
  });
  console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', some FAILED' : ''));
  server.close(); stub.close();
  try { fs.rmSync(path.dirname(envFile), { recursive: true, force: true }); } catch (e) { /* temp folder */ }
})();
