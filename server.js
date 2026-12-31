/* Truck Share mockup: a small local server.   node server.js [--open]

   It does two things:
   1. serves the mockup's own files (index.html and assets/) at http://127.0.0.1:5178
   2. lets the 收单 box ("把消息变成订单") use OpenAI to read a message, with the API key kept here on the server side:
      the key lives in the .env file next to this script (or in the OPENAI_API_KEY environment variable), is used
      only for the calls made from this file, and is never sent to the browser.

   What goes to OpenAI: the one message the operator typed, which company and station the operator works at,
   today's date and the list of station codes (store: false).
   What does not: trips, loads, prices, customers' records. Space, route, time and fees are worked out by the
   mockup's own rules, not by the model.

   No dependencies: Node.js 18 or newer. Without a key everything still works; the box then uses the local rules. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const ENV_FILE = process.env.TRUCKSHARE_ENV_FILE || path.join(ROOT, '.env');     // the tests point this somewhere else
const HOST = '127.0.0.1';                      // this machine only
const PORT = Number(process.env.PORT) || 5178;
const DEFAULT_MODEL = 'gpt-6-luna';             // a small, fast model is enough to read one sentence; change it in .env
const DEFAULT_BASE = 'https://api.openai.com/v1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
                '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8' };

/* ------------------------------------------------------------- settings */
function readEnvFile() {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(ENV_FILE, 'utf8'); } catch (e) { return out; }
  text.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  return out;
}
function writeEnvFile(patch) {
  const cur = readEnvFile();
  Object.keys(patch).forEach((k) => { if (patch[k] == null || patch[k] === '') delete cur[k]; else cur[k] = String(patch[k]); });
  const body = '# Truck Share mockup: settings for the local server. This file stays on this machine and is not committed to git.\n' +
    Object.keys(cur).map((k) => k + '=' + cur[k]).join('\n') + '\n';
  fs.writeFileSync(ENV_FILE, body, { encoding: 'utf8', mode: 0o600 });
}
/* read on every request, so an edit to .env takes effect without a restart */
function config() {
  const f = readEnvFile();
  return {
    key: (process.env.OPENAI_API_KEY || f.OPENAI_API_KEY || '').trim(),
    model: (process.env.OPENAI_MODEL || f.OPENAI_MODEL || DEFAULT_MODEL).trim(),
    base: (process.env.OPENAI_BASE_URL || f.OPENAI_BASE_URL || DEFAULT_BASE).trim().replace(/\/+$/, ''),
    fromEnv: !!process.env.OPENAI_API_KEY
  };
}
function status() {
  const c = config();
  return { ok: true, configured: !!c.key, model: c.model, keyHint: c.key ? '…' + c.key.slice(-4) : '', fromEnv: c.fromEnv, custom: c.base !== DEFAULT_BASE };
}

/* -------------------------------------------------------------- OpenAI */
const NUL = (t) => ({ type: [t, 'null'] });
const SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    owner: { type: ['string', 'null'], enum: ['AGS', 'SPX', null], description: 'Whose freight it is. null when the text does not say.' },
    pallets: Object.assign(NUL('integer'), { description: 'Number of pallets / skids / 板 / 托.' }),
    weight_lbs: Object.assign(NUL('number'), { description: 'Total weight in pounds. Convert kilograms (x 2.2046).' }),
    origin: Object.assign(NUL('string'), { description: 'Station code the freight leaves from, from the list given.' }),
    destination: Object.assign(NUL('string'), { description: 'Station code the freight goes to, from the list given.' }),
    destination_unclear: { type: 'boolean', description: 'true when a destination is mentioned but not named, e.g. "某站".' },
    date: Object.assign(NUL('string'), { description: 'The day the freight is ready or should move, as YYYY-MM-DD.' }),
    ready_window: { type: ['string', 'null'], enum: ['am', 'pm', 'eve', null], description: 'Morning, afternoon or evening, when exactly one is chosen.' },
    ready_window_unclear: { type: 'boolean', description: 'true when several windows are listed as options and none is chosen.' },
    ready_time: Object.assign(NUL('string'), { description: 'Clock time the freight is ready, 24h HH:MM.' }),
    due_date: Object.assign(NUL('string'), { description: 'Latest delivery day, YYYY-MM-DD.' }),
    due_time: Object.assign(NUL('string'), { description: 'Latest delivery time, 24h HH:MM.' }),
    stackable: Object.assign(NUL('boolean'), { description: 'Whether the pallets may be stacked. null when not said.' }),
    pallet_type: { type: ['string', 'null'], enum: ['std', 'sq', 'eur', 'over', null], description: 'std 48x40, sq 48x48, eur euro pallet, over oversize.' },
    fragile: { type: 'boolean' },
    client: Object.assign(NUL('string'), { description: 'The customer the freight belongs to.' }),
    contact: Object.assign(NUL('string'), { description: 'The person to contact about this freight.' }),
    settle: { type: ['string', 'null'], enum: ['bill', 'pay', null], description: 'bill = the truck owner invoices; pay = pay the trucking company directly ("PAY trucker").' },
    settle_unclear: { type: 'boolean', description: 'true when both BILL and PAY trucker are listed and neither is chosen.' },
    bill_amount: NUL('number'),
    pay_amount: NUL('number'),
    notes: { type: 'array', items: { type: 'string' }, description: 'Up to 4 short notes in Simplified Chinese: assumptions made, or what the operator should confirm.' }
  }
};
SCHEMA.required = Object.keys(SCHEMA.properties);

function instructions(ctx) {
  return [
    'You read one freight request written by a logistics operator, in Chinese and/or English, and turn it into fields.',
    'Two companies share trucks: AGS and SpeedX (also written Speedx, SpeedS, SPX; return it as "SPX").',
    'The writer works for ' + ctx.co + ' at the ' + ctx.branch + ' station. Today is ' + ctx.today + '.',
    'Stations with warehouses (use these codes): ' + ctx.hubs.join(', ') + '. Delivery stations (use these codes): ' + ctx.stations.join(', ') + '.',
    'City names and misspellings map to the nearest code ("OOD" and "Chicago" mean ORD). If a place is not in the lists, return null for it.',
    'Rules:',
    '- Report only what the text says. Use null when it does not say. Never invent a number, a place, a date or a name.',
    '- A lane such as "Lane LAX to ORD" gives the origin and the destination.',
    '- In "SPEEDX : BILL / PAY trucker" the company is the other side of the payment, not the owner of the freight. When both BILL and PAY trucker are listed and neither is chosen, set settle to null and settle_unclear to true. An amount after BILL goes to bill_amount, an amount after PAY goes to pay_amount.',
    '- "Morning / afternoon / Evening" listed together is an unfilled choice: ready_window null, ready_window_unclear true.',
    '- A date such as 12/31 has no year: use the next time that date occurs, counted from today. Words such as 今晚, 明天, tonight, tomorrow are counted from today.',
    '- "明早 6 点前送到" is a delivery deadline (due_date, due_time), not a ready time.',
    '- notes: at most 4 short sentences in Simplified Chinese.'
  ].join('\n');
}

async function post(cfg, pathName, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(cfg.base + pathName, {
      method: body ? 'POST' : 'GET', signal: ctrl.signal,
      headers: Object.assign({ Authorization: 'Bearer ' + cfg.key }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json: json };
  } finally { clearTimeout(timer); }
}
/* what went wrong, in words an operator can act on; never includes the key */
function explain(r, cfg) {
  const msg = r && r.json && r.json.error && (r.json.error.message || r.json.error.code) || '';
  const tail = msg ? '（OpenAI：' + String(msg).replace(/sk-[A-Za-z0-9_\-]+/g, 'sk-…').slice(0, 180) + '）' : '';
  if (!r) return '连不上 OpenAI，请检查网络或代理。';
  if (r.status === 401) return 'API Key 无效或已失效。' + tail;
  if (r.status === 403) return '这个 Key 没有权限使用该接口或该模型。' + tail;
  if (r.status === 404) return '模型 ' + cfg.model + ' 不存在，或这个 Key 无权使用它。请在「AI 设置」里改模型名。' + tail;
  if (r.status === 429) return '额度不足，或请求太频繁，请稍后再试。' + tail;
  if (r.status >= 500) return 'OpenAI 暂时不可用，请稍后再试。' + tail;
  return 'OpenAI 返回了错误 ' + r.status + '。' + tail;
}

/* Reads the sentence with the Responses API and a strict JSON schema; an account or gateway that only speaks
   Chat Completions is tried the older way. Returns { ok, fields } or { ok: false, error }. */
async function readSentence(cfg, text, ctx) {
  const sys = instructions(ctx);
  let r;
  try {
    r = await post(cfg, '/responses', { model: cfg.model, instructions: sys, input: text, store: false,
      text: { format: { type: 'json_schema', name: 'freight_request', strict: true, schema: SCHEMA } } });
  } catch (e) { return { ok: false, error: e && e.name === 'AbortError' ? 'OpenAI 超过 30 秒没有回应。' : explain(null, cfg) }; }

  let raw = null, refusal = null;
  if (r.status === 200 && r.json) {
    (r.json.output || []).forEach((item) => {
      if (item.type !== 'message') return;
      (item.content || []).forEach((c) => { if (c.type === 'output_text' && raw == null) raw = c.text; if (c.type === 'refusal') refusal = c.refusal; });
    });
    if (raw == null && typeof r.json.output_text === 'string') raw = r.json.output_text;
  } else if (r.status === 404 || r.status === 400 || r.status === 405) {
    /* no Responses endpoint here, or it did not accept the request: the same question through Chat Completions */
    let c;
    try {
      c = await post(cfg, '/chat/completions', { model: cfg.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: text }],
        response_format: { type: 'json_schema', json_schema: { name: 'freight_request', strict: true, schema: SCHEMA } } });
    } catch (e) { return { ok: false, error: explain(null, cfg) }; }
    if (c.status !== 200 || !c.json) return { ok: false, error: explain(c.status === 404 && r.status !== 404 ? r : c, cfg) };
    const m = c.json.choices && c.json.choices[0] && c.json.choices[0].message;
    raw = m && m.content; refusal = m && m.refusal;
  } else return { ok: false, error: explain(r, cfg) };

  if (refusal) return { ok: false, error: '模型没有处理这句话。' };
  let fields = null;
  try { fields = JSON.parse(raw); } catch (e) { fields = null; }
  if (!fields || typeof fields !== 'object') return { ok: false, error: '模型的回答不是预期的格式。' };
  return { ok: true, fields: fields };
}

/* ------------------------------------------------------------------ http */
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 16 * 1024) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
/* Only this machine's own page may call the API: the request has to come over loopback, be addressed to this server
   by its local name, and, when the browser says where the page came from, come from this server's own pages. That
   keeps another website open in the same browser from using the key or changing it. */
function allowed(req) {
  const from = req.socket.remoteAddress || '';
  if (['127.0.0.1', '::1', '::ffff:127.0.0.1'].indexOf(from) < 0) return false;
  const hosts = ['127.0.0.1:' + PORT, 'localhost:' + PORT];
  if (hosts.indexOf(String(req.headers.host || '').toLowerCase()) < 0) return false;
  const origin = req.headers.origin;
  if (origin && hosts.map((h) => 'http://' + h).indexOf(String(origin).toLowerCase()) < 0) return false;
  if (req.method !== 'GET' && !/^application\/json/i.test(String(req.headers['content-type'] || ''))) return false;
  return true;
}
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
const codes = (list, max) => (Array.isArray(list) ? list : []).filter((c) => /^[A-Z]{3}$/.test(String(c))).slice(0, max);

async function api(req, res, url) {
  if (!allowed(req)) return send(res, 403, { ok: false, error: '只接受本机页面的请求。' });
  const route = req.method + ' ' + url;
  if (route === 'GET /api/ai/status') return send(res, 200, status());

  let body = {};
  if (req.method !== 'GET') { try { body = await readBody(req); } catch (e) { return send(res, 400, { ok: false, error: '请求内容无法读取。' }); } }

  if (route === 'POST /api/ai/key') {
    if (process.env.OPENAI_API_KEY) return send(res, 409, { ok: false, error: 'Key 来自系统环境变量 OPENAI_API_KEY，请在那里修改。' });
    const key = String(body.key || '').trim(), model = clean(body.model, 60).trim();
    const patch = {};
    if (key) {
      if (!/^[\x21-\x7e]{20,300}$/.test(key) || (config().base === DEFAULT_BASE && !/^sk-/.test(key))) return send(res, 400, { ok: false, error: '这不像是 OpenAI 的 API Key（应以 sk- 开头，中间没有空格）。' });
      patch.OPENAI_API_KEY = key;
    }
    if (model) { if (!/^[A-Za-z0-9._:\-]+$/.test(model)) return send(res, 400, { ok: false, error: '模型名只能包含字母、数字、点、横线。' }); patch.OPENAI_MODEL = model; }
    try { writeEnvFile(patch); } catch (e) { return send(res, 500, { ok: false, error: '写不进 .env 文件：' + clean(e.message, 120) }); }
    return send(res, 200, status());
  }
  if (route === 'DELETE /api/ai/key') {
    if (process.env.OPENAI_API_KEY) return send(res, 409, { ok: false, error: 'Key 来自系统环境变量 OPENAI_API_KEY，请在那里移除。' });
    try { writeEnvFile({ OPENAI_API_KEY: null }); } catch (e) { return send(res, 500, { ok: false, error: '改不了 .env 文件。' }); }
    return send(res, 200, status());
  }
  if (route === 'POST /api/ai/test') {
    const cfg = config();
    if (!cfg.key) return send(res, 200, { ok: false, error: '还没有配置 API Key。' });
    try {
      const r = await post(cfg, '/models/' + encodeURIComponent(cfg.model), null);
      return send(res, 200, r.status === 200 ? { ok: true, model: cfg.model } : { ok: false, error: explain(r, cfg) });
    } catch (e) { return send(res, 200, { ok: false, error: explain(null, cfg) }); }
  }
  if (route === 'POST /api/ai/parse') {
    const cfg = config();
    if (!cfg.key) return send(res, 200, { ok: false, error: '还没有配置 API Key。', configured: false });
    const text = clean(body.text, 1200).trim();
    if (!text) return send(res, 400, { ok: false, error: '没有内容。' });
    const ctx = { co: body.co === 'SPX' ? 'SpeedX' : 'AGS', branch: codes([body.branch], 1)[0] || 'ORD',
                  today: /^\d{4}-\d{2}-\d{2}$/.test(String(body.today)) ? String(body.today) : new Date().toISOString().slice(0, 10),
                  hubs: codes(body.hubs, 20), stations: codes(body.stations, 80) };
    const out = await readSentence(cfg, text, ctx);
    return send(res, 200, out.ok ? { ok: true, model: cfg.model, fields: out.fields } : out);
  }
  return send(res, 404, { ok: false, error: '没有这个接口。' });
}

/* the mockup's own files, and nothing else in this folder */
function serveFile(req, res, url) {
  let rel = decodeURIComponent(url.split('?')[0]);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  const inside = file === path.join(ROOT, 'index.html') || file.startsWith(path.join(ROOT, 'assets') + path.sep);
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!inside || !type) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  if (url.indexOf('/api/') === 0) {
    api(req, res, url.split('?')[0]).catch(() => { try { send(res, 500, { ok: false, error: '服务端出错了。' }); } catch (e) { /* already answered */ } });
  } else if (req.method === 'GET' || req.method === 'HEAD') serveFile(req, res, url);
  else { res.writeHead(405); res.end(); }
});

function openBrowser(link) {
  if (process.argv.indexOf('--open') < 0 || process.env.TRUCKSHARE_NO_OPEN) return;      // the switch is for checks: no window
  const cmd = process.platform === 'win32' ? 'start "" "' + link + '"' : process.platform === 'darwin' ? 'open "' + link + '"' : 'xdg-open "' + link + '"';
  require('child_process').exec(cmd, () => {});
}
if (require.main === module) {
  const link = 'http://' + HOST + ':' + PORT + '/';
  if (typeof fetch !== 'function') console.log('Note: this Node.js is older than 18, so the OpenAI connection is off. The mockup itself works.');
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') { console.log('Truck Share is already running at ' + link); openBrowser(link); setTimeout(() => process.exit(0), 800); }
    else { console.error(e.message); process.exit(1); }
  });
  server.listen(PORT, HOST, () => {
    const s = status();
    console.log('Truck Share mockup: ' + link);
    console.log(s.configured ? 'AI: OpenAI is connected (model ' + s.model + ', key ' + s.keyHint.replace('…', '...') + ').'
      : 'AI: no API key yet. The box uses local rules. Add a key in the page ("AI settings") or in the .env file.');
    console.log('Keep this window open while you use the mockup. Close it to stop.');
    openBrowser(link);
  });
}
module.exports = { server, SCHEMA, instructions, readSentence, config, status };
