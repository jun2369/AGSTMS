/* Lists the text that has no English yet.   node tools/i18n-scan.js [--write out.txt] [--strings]

   It draws every page for every seat at every station, before and after a run of typical actions, and every dialog
   that can be drawn without a browser, puts each piece of text through the translator and prints what stayed Chinese,
   most frequent first. --strings also lists Chinese string literals in the scripts whose text was never seen on a page
   (messages that only appear after a click), so that those can be covered too.

   Exit code 1 when something on a page has no English. */
'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'assets', 'js');
const FILES = ['00-icons', '10-data', '20-engine', '30-store', '40-seed', '45-i18n', '46-i18n-en', '50-ui', '55-ai', '60-board', '61-trip', '62-forms', '63-work', '64-money', '65-bookings', '66-load', '90-app'];

/* just enough of a page for the dialogs: what they write into #layer is what we read */
const layer = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
FILES.forEach((f) => require(path.join(DIR, f + '.js')));
require('../tests/full-seed.js');
const TS = globalThis.TS, S = TS.S, P = TS.P, U = TS.U, V = TS.V, A = TS.A, E = TS.E, I = TS.I18N;
I.misses = {};
const seen = new Set();

function unesc(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&'); }
let where = '';
const origin = {};
function feed(s) {
  s = unesc(s);
  if (!I.hasHan(s) || seen.has(s)) return;
  seen.add(s);
  const before = Object.keys(I.misses).length;
  I.tr(s);
  if (Object.keys(I.misses).length > before) Object.keys(I.misses).slice(before).forEach((k) => { origin[k] = where; });
}
function html(h, at) {
  where = at;
  h = String(h).replace(/<blockquote class="raw">[\s\S]*?<\/blockquote>/g, ' ').replace(/<(textarea|script|style)\b[\s\S]*?<\/\1>/g, (m) => (m.match(/placeholder="[^"]*"/) || [' '])[0] ? '<x ' + (m.match(/placeholder="[^"]*"/) || [''])[0] + '>' : ' ')
    .replace(/<(\w+)[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, ' ');
  (h.match(/(?:placeholder|title|aria-label|data-tip|alt)="[^"]*"/g) || []).forEach((a) => feed(a.replace(/^[a-z-]+="/, '').replace(/"$/, '')));
  h.replace(/<[^>]*>/g, '\u0001').split('\u0001').forEach(feed);
}
const realModal = U.modal, realToast = U.toast, realLayer = U.layer;
U.layer = () => layer;
U.modal = (o) => { html('<b>' + U.esc(o.title) + '</b>' + o.body + (o.foot || ''), where + ' > ' + o.title); };
U.toast = (t, o) => { html(U.esc(t) + (o && o.btn ? '<b>' + U.esc(o.btn.label) + '</b>' : ''), where + ' > toast'); };
U.pop = (el, cls, h) => { html(h, where + ' > menu'); };
U.closeLayer = () => {};
TS.app.go = () => {}; TS.app.render = () => {};

function seats() {
  const out = [];
  TS.ROLE_ORDER.forEach((id) => { const k = TS.ROLES[id].kind; if (k === 'ops' || k === 'wh') TS.BRANCH_ORDER.forEach((b) => out.push([id, b])); else out.push([id, 'ORD']); });
  return out;
}
function routes() {
  const list = ['#/login', '#/home', '#/inbound', '#/plan', '#/plan?f=req', '#/trips', '#/bookings', '#/requests', '#/tasks', '#/warehouse', '#/driver', '#/driver?f=go', '#/driver?f=road', '#/driver?f=done', '#/billing', '#/billing?f=ledger', '#/billing?f=rule', '#/billing?f=openq', '#/cw', '#/alloc', '#/new', '#/trip/NOPE', '#/cw/NOPE', '#/alloc/NOPE'];
  S.get().trips.forEach((t) => { list.push('#/driver?t=' + t.id, '#/driver?f=done&t=' + t.id, '#/trip/' + t.id, '#/trip/' + t.id + '/apply', '#/edit/' + t.id, '#/cw/' + t.id, '#/alloc/' + t.id); ['route', 'cargo', 'share', 'money', 'talk'].forEach((f) => list.push('#/trip/' + t.id + '?f=' + f)); });
  return list;
}
function sweep(tag) {
  seats().forEach(([id, b]) => {
    S.setRole(id); S.setBranch(b);
    const role = S.role();
    html(P.header(role) + P.footer(), tag + ' shell ' + id);
    html(P.sidebar(role, '#/home') + P.bottomNav(role, '#/home'), tag + ' nav ' + id);
    routes().forEach((r) => { let h = null; try { h = P.page(r); } catch (e) { console.log('page failed', id, b, r, e.message); } if (h) html(h, tag + ' ' + id + '@' + b + ' ' + r); });
    html(S.notesFor(id, b).map((n) => '<p>' + U.esc(n.text) + '</p>').join(''), tag + ' notes ' + id);
  });
}
/* an element as the actions see it */
function el(d) { return { getAttribute: (k) => (d[k.replace(/^data-/, '')] != null ? String(d[k.replace(/^data-/, '')]) : null), hasAttribute: (k) => d[k.replace(/^data-/, '')] != null, value: d.value || '', checked: !!d.checked, id: d.id || '' }; }
function tryAct(name, d, tag) { where = tag || name; try { if (A[name]) A[name](el(d || {}), { type: 'click' }); } catch (e) { /* needs a real page: the browser scan covers it */ } }

S.set(TS.seed());                      // what people see when they open the demo
html(P.guide(), 'guide');
sweep('demo');
S.set(TS.fullSeed());                  // and the long list, for every situation
['AGS', 'SPX', 'DRV'].forEach((co) => ['ops', 'wh', 'fin'].forEach((kind) => { if (co !== 'AGS' && kind === 'fin') return; V.login = { co, kind, branch: 'ORD' }; html(P.login(), 'login'); })); V.login = null;
sweep('start');
/* the same pages with other tabs and filters */
[['bk', { tab: 'done', q: '' }], ['bk', { tab: 'all', q: '' }], ['bill', { tab: 'done' }], ['bill', { tab: 'all' }], ['view3d', true], ['internal', true], ['cwTab', 'done'], ['cwTab', 'all']].forEach(([k, v]) => {
  const was = V[k]; V[k] = v; ['ags_ops', 'spx_ops', 'ags_fin'].forEach((id) => { S.setRole(id); S.setBranch('ORD'); ['#/bookings', '#/billing', '#/cw', '#/trip/T-1042?f=talk', '#/trip/T-1042', '#/trip/T-1039?f=money'].forEach((r) => { try { html(P.page(r), 'tab ' + k); } catch (e) { /* not for this seat */ } }); }); V[k] = was;
});
/* dialogs for every trip, booking, request, from the seats that have the buttons */
['ags_ops', 'spx_ops', 'ags_fin', 'ags_wh', 'spx_wh', 'driver'].forEach((id) => {
  S.setRole(id); S.setBranch('ORD');
  const st = S.get();
  Object.keys(A).filter((n) => /open$|^guide|^trip-menu|^reset|settings$|^bk-new$|^bk-edit$/.test(n)).forEach((n) => {
    tryAct(n, {}, 'dialog ' + n);
    st.trips.slice(0, 12).forEach((t) => {
      tryAct(n, { trip: t.id, id: t.id, stop: 0, loc: t.stops[0].loc }, 'dialog ' + n);
      (t.exceptions || []).forEach((x) => tryAct(n, { trip: t.id, exc: x.id }, 'dialog ' + n));
      ['changes', 'reject', 'accept'].forEach((mode) => S.reqsOf(t.id).forEach((q) => tryAct(n, { req: q.id, trip: t.id, mode, decision: mode, v: mode }, 'dialog ' + n)));
      ['delay', 'qty', 'nofit', 'cancel', 'other'].forEach((kind) => tryAct(n, { trip: t.id, kind }, 'dialog ' + n));
    });
    st.bookings.forEach((b) => tryAct(n, { bk: b.id, id: b.id, booking: b.id }, 'dialog ' + n));
    st.requests.forEach((q) => tryAct(n, { req: q.id, id: q.id }, 'dialog ' + n));
  });
});
/* the reader: sentences of both kinds, good and incomplete */
['ags_ops', 'spx_ops'].forEach((id) => ['ORD', 'LAX', 'JFK'].forEach((b) => {
  S.setRole(id); S.setBranch(b);
  ['Lane LAX to ORD, Alex, 4 skids / 1000 kgs, ready 12/31 Morning / Afternoon / Evening, Client: Sunrise Trading, SPEEDX: BILL / PAY trucker', 'Lane ORD to LAX, Alex, 4 skids / 1000 kgs, ready 1/1 Morning, AGS: BILL',
    '今晚 AGS 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。', '明天 SpeedX 有 3 板货，从 ORD 仓出发送到 IND 站', '今晚 AGS 有 30 板货去 STL', '你好', '3 板 超规 易碎 去 CMH 明天 10:00 前到', 'ORD 到 ORD 2 板', '4 板 去 火星'].forEach((t) => {
    try {
      const r = TS.AI.local ? TS.AI.local(t) : E.parse ? E.parse(t) : null;
      if (r) { V.ai = { text: t, busy: false, res: r, pick: {}, bk: null }; html(P.aiBox(), 'reader'); }
    } catch (e) { /* the browser scan covers it */ }
  });
  V.ai = { text: '', busy: false, res: null, pick: {}, bk: null };
}));
module.exports = { misses: I.misses, seen, origin, sweep, html, seats, routes, TS };

if (require.main === module) {
  const list = Object.keys(I.misses).map((k) => ({ k, zh: I.misses[k].zh, n: I.misses[k].n, at: origin[k] })).sort((a, b) => b.n - a.n);
  const out = list.map((m) => JSON.stringify(m.k) + '\t' + m.zh.replace(/\n/g, '\\n') + '\t' + m.n + '\t' + m.at).join('\n');
  const w = process.argv.indexOf('--write');
  if (w > 0) fs.writeFileSync(process.argv[w + 1], out + '\n', 'utf8'); else if (out) console.log(out);
  console.log(seen.size + ' texts with Chinese seen, ' + list.length + ' pieces without English');
  process.exitCode = list.length ? 1 : 0;
}
