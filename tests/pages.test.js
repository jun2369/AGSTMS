/* Every page, for every role: it must draw, and it must not show a role what that role may not see.
     node tests/pages.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const FILES = ['00-icons', '10-data', '20-engine', '30-store', '40-seed', '50-ui', '55-ai', '60-board', '61-trip', '62-forms', '63-work', '64-money', '65-bookings', '66-load', '67-photos', '68-labels', '69-mail', '90-app'];
const ROOT = path.join(__dirname, '..');
FILES.forEach((f) => require(path.join(ROOT, 'assets', 'js', f + '.js')));
require('./scenes.js');
const TS = globalThis.TS, S = TS.S, P = TS.P, E = TS.E, U = TS.U, A = TS.A, V = TS.V, H = TS.sceneHelp;

let passed = 0;
function ok(name, fn) {
  try { S.set(TS.seed()); fn(S.get()); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('  FAIL  ' + name + '\n        ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n        ') : e)); process.exitCode = 1; }
}
const LISTS = ['#/login', '#/home', '#/board', '#/inbound', '#/bookings', '#/plan', '#/plan?f=req', '#/trips', '#/requests', '#/tasks', '#/warehouse', '#/warehouse?f=stage', '#/warehouse?f=done', '#/billing', '#/billing?f=ledger', '#/billing?f=rule', '#/billing?f=openq', '#/cw', '#/alloc', '#/mail', '#/mail?f=who', '#/mail?f=out', '#/new', '#/trip/NOPE', '#/cw/NOPE', '#/alloc/NOPE'];
function pagesOf(id) { return ['', '/apply', '?f=route', '?f=cargo', '?f=photo', '?f=share', '?f=money', '?f=talk'].map((x) => '#/trip/' + id + x).concat(['#/warehouse?t=' + id, '#/warehouse?f=done&t=' + id, '#/edit/' + id, '#/cw/' + id, '#/alloc/' + id]); }
function text(html) { return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); }
let drawn = 0;
function draw(id, r) {
  const html = P.page(r);
  assert.ok(typeof html === 'string' && html.length > 40, id + ' ' + r + ' gave nothing');
  ['undefined', 'NaN', '[object'].forEach((w) => assert.ok(html.indexOf(w) < 0, id + ' ' + r + ' shows "' + w + '": ' + html.slice(Math.max(0, html.indexOf(w) - 90), html.indexOf(w) + 40)));
  drawn++;
  return html;
}
/* what a role can read anywhere */
function everything(id, trips) { S.setRole(id); return LISTS.concat([].concat.apply([], trips.map(pagesOf))).map((r) => draw(id, r)).join(' '); }

ok('every page draws for every role', (st) => {
  TS.ROLE_ORDER.forEach((id) => {
    everything(id, st.trips.map((t) => t.id));
    const role = S.role(), shell = P.header(role) + P.sidebar(role, '#/home') + P.bottomNav(role, role.home) + P.footer();
    assert.ok(shell.indexOf('undefined') < 0, 'shell for ' + id); assert.ok(P.page(role.home) !== null, 'the first page of ' + id);
  });
  assert.ok(P.guide().length > 500); assert.ok(P.page('#/nowhere') === null);
});
ok('and along every scene', () => {
  TS.scenes.forEach(([name]) => TS.playScene(name, (ids) => { const was = [S.get().role, S.get().acct]; TS.ROLE_ORDER.forEach((id) => { S.setRole(id); ['#/home', '#/inbound', '#/warehouse', '#/tasks'].concat([].concat.apply([], (ids || []).map(pagesOf))).forEach((r) => draw(id, r)); }); S.setRole(was[0], was[1]); }));
});
ok('there is no carrier, driver or partner role, and no page for one', () => {
  assert.deepStrictEqual(TS.ROLE_ORDER, ['ags_ops', 'ags_wh', 'ags_fin', 'spx_ops', 'spx_wh']);
  TS.ROLE_ORDER.forEach((id) => { S.setRole(id); const nav = P.sidebar(S.role(), '#/home') + P.bottomNav(S.role(), '#/home'); assert.ok(!/driver/.test(nav), id); });
});
ok('signing in: one Microsoft button and which demo account it is, no station, nothing to type', () => {
  V.login = null; const h = P.login();
  assert.strictEqual((h.match(/data-act="login-do"/g) || []).length, 1); assert.ok(/Sign in with Microsoft/.test(h)); assert.ok(h.includes('@agslogistics.com') && h.includes('@speedx.io'));
  assert.ok(!/<input/.test(h)); TS.BRANCH_ORDER.forEach((b) => assert.ok(!new RegExp('>' + b + '<').test(h), b));
  assert.strictEqual((h.match(/data-act="login-set"/g) || []).length, TS.ROLE_ORDER.length);
});
ok('the way through the work: each role gets its own pages, everybody gets the orders', () => {
  const nav = (id) => { S.setRole(id); return (P.sidebar(S.role(), S.role().home).match(/href="[^"]+"/g) || []).map((x) => x.slice(6, -1)); };
  TS.ROLE_ORDER.forEach((id) => assert.ok(nav(id).includes('#/inbound'), id + ' ' + nav(id)));
  assert.ok(nav('ags_wh').includes('#/warehouse') && !nav('ags_wh').includes('#/billing')); assert.ok(nav('ags_fin').includes('#/billing') && !nav('ags_fin').includes('#/plan'));
  TS.ROLE_ORDER.forEach((id) => { S.setRole(id); assert.strictEqual((P.sidebar(S.role(), S.role().home).match(/aria-current="page"/g) || []).length, 1, id); });
});
ok('Inbound Order: every role reads the same list, a line has who entered it (an e-mail) and its state; the tiles add up', (st) => {
  const lines = {};
  TS.ROLE_ORDER.forEach((id) => {
    S.setRole(id); const h = P.page('#/inbound'), rows = h.match(/<tr class="ord[\s\S]*?<\/tr>/g) || [];
    assert.strictEqual(rows.length, st.bookings.length, id);
    rows.forEach((r) => { assert.ok(/class="mail"[^>]*>demo\.\w+@/.test(r), text(r)); assert.ok(/class="prog /.test(r), text(r)); });
    lines[id] = rows.map((r) => r.match(/data-bk="([^"]+)"/)[1]).join();
    const n = (h.match(/class="(?:t-\w+)(?: on)?"[^>]*><b>(\d+)<\/b>/g) || []).map((x) => +x.match(/<b>(\d+)/)[1]); assert.strictEqual(n.length, 7); assert.strictEqual(n[0], n.slice(1).reduce((a, b) => a + b, 0));
  });
  assert.strictEqual(new Set(Object.values(lines)).size, 1);
});
ok('the list can be narrowed: by state, company, station, one\'s own, and by a word', (st) => {
  S.setRole('ags_ops'); const count = (f) => { const was = V.ord; V.ord = Object.assign({ st: '', co: '', hub: '', mine: false, q: '' }, f); const n = (P.page('#/inbound').match(/<tr class="ord/g) || []).length; V.ord = was; return n; };
  assert.strictEqual(count({ co: 'AGS' }) + count({ co: 'SPX' }), st.bookings.length); assert.ok(count({ hub: 'JFK' }) > 0 && count({ hub: 'JFK' }) < st.bookings.length);
  assert.strictEqual(count({ st: 'transit' }), st.bookings.filter((b) => S.bookingState(b).status === 'transit').length);
  assert.strictEqual(count({ mine: true }), st.bookings.filter((b) => b.by === S.role().person).length); assert.strictEqual(count({ q: 'ib-5249' }), 1); assert.strictEqual(count({ q: 'zzz' }), 0);
});
ok('SpeedX and the docks never read AGS clients, prices, costs or the CargoWise file', () => {
  TS.playScene('the whole way, AGS truck'); const st = S.get(), t = st.trips[st.trips.length - 1], secret = ['Sunrise Trading', '2,400', '4,650', 'Client is in a hurry', 'Net 30'];
  st.bookings.filter((b) => b.co === 'AGS' && b.client).forEach((b) => { if (secret.indexOf(b.client) < 0) secret.push(b.client); });
  const mine = text(everything('ags_ops', [t.id])); assert.ok(mine.includes('Sunrise Trading'), 'the check has something to look for');
  ['spx_ops', 'spx_wh', 'ags_wh'].forEach((id) => { const h = text(everything(id, st.trips.map((x) => x.id))); secret.forEach((w) => assert.ok(!h.includes(w), id + ' reads "' + w + '"')); });
  ['spx_ops', 'spx_wh', 'ags_wh'].forEach((id) => { S.setRole(id); const h = text(P.page('#/cw/' + t.id)); assert.ok(!/Consol\s+[A-Z]*\d/.test(h), id); });
});
ok('AGS does not read what SpeedX keeps to itself', () => {
  const b = H.order('spx_ops', { client: 'Northwind Test', bill: 731 }), t = H.truck('spx_ops', [b], { linehaul: 3917 }); H.share('spx_ops', t);
  ['ags_ops', 'ags_fin', 'ags_wh'].forEach((id) => { const h = text(everything(id, [t.id])); ['Northwind Test', '731', '3,917'].forEach((w) => assert.ok(!h.includes(w), id + ' reads "' + w + '"')); });
});
ok('the trip form has an origin and a destination and nothing to add in between', () => {
  S.setRole('ags_ops'); const h = P.page('#/new');
  assert.strictEqual((h.match(/data-k="origin"/g) || []).length, 1); assert.strictEqual((h.match(/data-k="dest"/g) || []).length, 1); assert.ok(!/加一站|再加|提货点/.test(h));
});
ok('the dock: one truck to a line with the one thing to do next, today in two numbers, a filter by step', () => {
  S.setRole('ags_wh'); const h = P.page('#/warehouse'), rows = h.match(/<tr class="run[ "][\s\S]*?<\/tr>/g) || [];
  assert.ok(rows.length >= 2); assert.strictEqual((h.match(/class="dayno"/g) || []).length, 2); assert.strictEqual((h.match(/data-act="dock-set"/g) || []).length, 2 + 6);
  rows.forEach((r) => assert.ok((r.match(/class="btn [^"]*primary/g) || []).length <= 1, text(r)));
  const open = P.page('#/warehouse?t=T-5242'); assert.ok(/label-open/.test(open) && /photo-open/.test(open) && /do-open/.test(open));
});
ok('labels: one sheet per pallet, both sizes from the same drawing, the barcode is Code 128', () => {
  const t = S.trip('T-5239'), l = P.labels(t); assert.strictEqual(l.length, 18); const h = P.labelSheet(t, l[0]);
  assert.ok(h.includes('AGS-1') && h.includes('ORD') && h.includes('JFK') && h.includes(t.id) && /IB-\d+/.test(h)); assert.deepStrictEqual(TS.LABEL_SIZES.map((x) => x[0]), ['4x6', '2x3']);
  const w = E.code128('T-5239-AGS-1'), n = 'T-5239-AGS-1'.length; assert.strictEqual(w.reduce((a, b) => a + b, 0), 11 * (n + 2) + 13, 'start, letters, check, stop'); assert.strictEqual(w.length % 2, 1);
  /* read it back: every letter is six widths of 11 */
  for (let i = 0; i < n + 2; i++) assert.strictEqual(w.slice(i * 6, i * 6 + 6).reduce((a, b) => a + b, 0), 11);
  assert.strictEqual(P.labels(t, 'SPX').length + P.labels(t, 'AGS').length, 18);
});
ok('photos: each step has its place, whoever is on the trip may add one, a sample says that it is one', () => {
  S.setRole('ags_ops'); const h = P.page('#/trip/T-5239?f=photo'); assert.strictEqual((h.match(/class="pstep"/g) || []).length, 4); assert.ok(/data-act="photo-open"/.test(h)); assert.ok(/示例照片/.test(h));
  S.setRole('ags_fin'); assert.ok(/class="pstep"/.test(P.page('#/trip/T-5239?f=photo')));
});
ok('Inbound Order: the next step stands in the line: find a truck, it has left, it is late; only for who may do it', (st) => {
  const acts = (r) => { S.setRole(r); const o = {}; (P.page('#/inbound').match(/<tr class="ord[\s\S]*?<\/tr>/g) || []).forEach((x) => { const m = x.match(/class="c-go">[\s\S]*?data-act="([\w-]+)"/); if (m) o[m[1]] = (o[m[1]] || 0) + 1; }); return o; };
  assert.deepStrictEqual(Object.keys(acts('ags_ops')).sort(), ['bk-open', 'delay-open']); assert.deepStrictEqual(Object.keys(acts('spx_ops')).sort(), ['bk-open', 'delay-open', 'wh-go-open']); assert.deepStrictEqual(acts('ags_fin'), {});
  assert.ok(Object.keys(acts('spx_wh')).includes('wh-go-open'));
});
ok('the e-mail of a truck that has left: written out with its time, the correction after it', () => {
  S.setRole('ags_ops'); const h = P.page('#/mail?f=out'); assert.ok(/Mid-mile ORD-JFK Departure Time \d\d\/\d\d\/\d{4} \d\d:\d\d \(Updated\)/.test(h)); assert.ok(h.indexOf('(Updated)') < h.lastIndexOf('Mid-mile ORD-JFK'), 'newest first');
  assert.ok(/收件人和上一封一样/.test(P.page('#/mail'))); assert.ok(/4 个收件人/.test(P.mailBox('delay', { trip: S.trip('T-5241') })) || /\d 个收件人/.test(P.mailBox('delay', { trip: S.trip('T-5241') })));
});
ok('e-mail settings: AGS operations change the rules, everybody else reads; nothing claims to have been sent', () => {
  S.setRole('ags_ops'); let h = P.page('#/mail'); assert.strictEqual((h.match(/data-in="mail-on"/g) || []).length, TS.MAILS.length); assert.ok(!/data-in="mail-on"[^>]*disabled/.test(h)); assert.ok(/还没有接通/.test(h));
  S.setRole('spx_ops'); h = P.page('#/mail'); assert.ok(!/data-act="mail-to"(?![^>]*disabled)/.test(h));
  S.setRole('ags_wh'); assert.ok(!/data-in="mail-on"/.test(P.page('#/mail')));
  S.setRole('ags_ops'); assert.ok(!/已发送/.test(P.page('#/mail?f=out')));
});
ok('the rule "按成本分摊" makes the ride fee the rider\'s share of the truck cost', () => {
  S.setRule({ mode: 'alloc' }); const t = S.trip('T-5237'), n = t.cargo.reduce((k, c) => k + E.loaded(c), 0), spx = t.cargo.filter((c) => c.owner === 'SPX').reduce((k, c) => k + E.loaded(c), 0);
  assert.ok(Math.abs(S.fee(t).amount - t.cost.linehaul * spx / n) < 1, S.fee(t).amount + '');
});
ok('the pages load every script that the checks load, and the shared copy calls no server', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), listed = (index.match(/assets\/js\/([\w-]+)\.js/g) || []).map((x) => x.replace('assets/js/', '').replace('.js', ''));
  assert.deepStrictEqual(listed.filter((x) => !/^45|^46/.test(x)), FILES);
  const demo = path.join(ROOT, 'share', 'TruckShare-Demo.html');
  if (fs.existsSync(demo)) { const h = fs.readFileSync(demo, 'utf8'); assert.ok(!/<script[^>]+src=|<link[^>]+href="(?!data:)/.test(h.replace(/<script>[\s\S]*?<\/script>/g, '')), 'one file'); }
});
console.log('\n' + passed + ' passed, ' + drawn + ' pages drawn');
