/* Lists the text that has no English yet.   node tools/i18n-scan.js [--write out.txt]

   It draws every page for every role, first as the demo opens and then along the scenes of tests/scenes.js, opens every
   dialog that can be drawn without a browser, puts each piece of text through the translator and prints what stayed
   Chinese, most frequent first. Exit code 1 when something has no English. */
'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'assets', 'js');
const FILES = ['00-icons', '10-data', '20-engine', '30-store', '40-seed', '45-i18n', '46-i18n-en', '50-ui', '55-ai', '60-board', '61-trip', '62-forms', '63-work', '64-money', '65-bookings', '66-load', '67-photos', '68-labels', '69-mail', '90-app'];
FILES.forEach((f) => require(path.join(DIR, f + '.js')));
require('../tests/scenes.js');
const TS = globalThis.TS, S = TS.S, P = TS.P, U = TS.U, V = TS.V, A = TS.A, I = TS.I18N;
I.misses = {};
const seen = new Set(), origin = {};
let where = '';

function unesc(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&'); }
function feed(s) {
  s = unesc(s);
  if (!I.hasHan(s) || seen.has(s)) return;
  seen.add(s);
  const before = Object.keys(I.misses).length;
  I.tr(s);
  if (Object.keys(I.misses).length > before) Object.keys(I.misses).slice(before).forEach((k) => { origin[k] = where; });
}
const drawn = new Set();
function html(h, at) {
  h = String(h);
  if (drawn.has(h)) return;                        // the same page again
  drawn.add(h);
  where = at;
  h = h.replace(/<blockquote class="raw">[\s\S]*?<\/blockquote>/g, ' ').replace(/<(textarea|script|style)\b[\s\S]*?<\/\1>/g, (m) => '<x ' + (m.match(/placeholder="[^"]*"/) || [''])[0] + '>')
    .replace(/<(\w+)[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, ' ');
  (h.match(/(?:placeholder|title|aria-label|data-tip|alt)="[^"]*"/g) || []).forEach((a) => feed(a.replace(/^[a-z-]+="/, '').replace(/"$/, '')));
  h.replace(/<[^>]*>/g, '\u0001').split('\u0001').forEach(feed);
}
const layer = { set innerHTML(h) { html(h, where + ' > layer'); }, get innerHTML() { return ''; }, querySelector: () => null, querySelectorAll: () => [] };
U.layer = () => layer;
U.modal = (o) => { html('<b>' + U.esc(o.title) + '</b>' + o.body + (o.foot || ''), where + ' > ' + o.title); };
U.toast = (t, o) => { html(U.esc(t) + (o && o.btn ? '<b>' + U.esc(o.btn.label) + '</b>' : ''), where + ' > toast'); };
U.pop = (el, cls, h) => { html(h, where + ' > menu'); };
U.closeLayer = () => {};
TS.app.go = () => {}; TS.app.render = () => {};

const LISTS = ['#/home', '#/inbound', '#/plan', '#/plan?f=req', '#/trips', '#/requests', '#/tasks', '#/warehouse', '#/warehouse?f=stage', '#/warehouse?f=done', '#/billing', '#/billing?f=ledger', '#/billing?f=rule', '#/billing?f=openq', '#/cw', '#/alloc', '#/mail', '#/mail?f=who', '#/mail?f=out', '#/new', '#/trip/NOPE', '#/cw/NOPE', '#/alloc/NOPE'];
function pagesOf(id) { return ['', '/apply', '?f=route', '?f=cargo', '?f=photo', '?f=share', '?f=money', '?f=talk'].map((x) => '#/trip/' + id + x).concat(['#/warehouse?t=' + id, '#/warehouse?f=done&t=' + id, '#/edit/' + id, '#/cw/' + id, '#/alloc/' + id]); }
/* an element as the actions see it */
function el(d) { return { tagName: d.tagName || 'BUTTON', getAttribute: (k) => (d[k.replace(/^data-/, '')] != null ? String(d[k.replace(/^data-/, '')]) : null), hasAttribute: (k) => d[k.replace(/^data-/, '')] != null, value: d.value || '', checked: !!d.checked, id: d.id || '' }; }
function tryAct(name, d) { where = 'dialog ' + name; try { A[name](el(d || {}), { type: 'click' }); } catch (e) { /* needs a real page */ } }
const DIALOGS = Object.keys(A).filter((n) => /open$|^trip-menu|settings$|^bk-new$|^bk-edit$|^photo-view$/.test(n));

function look(tag, ids, lists) {
  const st = S.get(), was = [st.role, st.acct];
  TS.ROLE_ORDER.forEach((id) => {
    S.setRole(id);
    const role = S.role();
    html(P.header(role) + P.sidebar(role, role.home) + P.bottomNav(role, role.home) + P.footer(), tag + ' shell ' + id);
    (lists || LISTS).concat([].concat.apply([], ids.map(pagesOf))).forEach((r) => { let h; try { h = P.page(r); } catch (e) { console.log('page failed', id, r, e.message); process.exitCode = 1; return; } if (h) html(h, tag + ' ' + id + ' ' + r); });
    html(S.notesFor(id).map((n) => '<p>' + U.esc(n.text) + '</p>').join(''), tag + ' notes ' + id);
    DIALOGS.forEach((n) => {
      tryAct(n, {});
      ids.forEach((t) => {
        const trip = S.trip(t);
        if (!trip) return;
        tryAct(n, { trip: t, id: t, v: 'load', phase: 'load' });
        (trip.exceptions || []).forEach((x) => tryAct(n, { trip: t, exc: x.id }));
        (trip.photos || []).slice(0, 1).forEach((p) => tryAct(n, { trip: t, id: p.id }));
        S.reqsOf(t).forEach((q) => ['changes', 'reject', 'accept'].forEach((m) => tryAct(n, { trip: t, req: q.id, mode: m, decision: m, v: m, d: m })));
        ['delay', 'qty', 'nofit', 'damage', 'other'].forEach((kind) => tryAct(n, { trip: t, kind }));
      });
    });
  });
  S.setRole(was[0], was[1]);
}

S.set(TS.seed());
html(P.guide(), 'guide');
TS.ROLE_ORDER.forEach((role) => { V.login = { role, open: true }; html(P.login(), 'login'); }); V.login = null;
look('demo', S.get().trips.map((t) => t.id));
/* every order and every e-mail rule in its dialog, the order list with each filter */
['ags_ops', 'spx_ops', 'ags_wh', 'ags_fin'].forEach((id) => {
  S.setRole(id);
  S.get().bookings.forEach((b) => ['bk-open', 'bk-edit'].forEach((n) => tryAct(n, { bk: b.id })));
  TS.MAILS.forEach((m) => tryAct('mail-open', { id: m.id }));
  [{ st: 'loaded', co: 'AGS' }, { q: 'zzz' }, { hub: 'ORD', mine: true }].forEach((f) => { const was = V.ord; V.ord = Object.assign({}, was, f); html(P.page('#/inbound'), 'filter'); V.ord = was; });
  [['bill', { tab: 'done' }], ['bill', { tab: 'all' }], ['view3d', true], ['internal', true], ['cwTab', 'done'], ['cwTab', 'all']].forEach(([k, v]) => {
    const was = V[k]; V[k] = v; ['#/billing', '#/cw', '#/trip/T-5242?f=talk', '#/trip/T-5244', '#/trip/T-5237?f=money', '#/new'].forEach((r) => html(P.page(r), 'tab ' + k)); V[k] = was;
  });
});
/* a request filled in in every way the verdict can fall out */
const free = S.get().trips.filter((t) => t.status === 'open');
free.forEach((t) => {
  const mine = TS.other(t.owner), base = { pallets: 3, ptype: 'std', stackable: false, h: '', weight: '', from: TS.whOf(mine, 'ORD'), to: TS.whOf(mine, 'LAX'), day: 0, readyAt: t.stops[0].arrive - 60, win: '', dueBy: null, fragile: false, client: '', contact: '', settle: 'bill', quote: '', bill: '', ref: '', desc: '', note: '' };
  S.setRole(TS.opsRole(mine));
  [{}, { pallets: 40 }, { pallets: 15 }, { weight: 60000 }, { weight: 30000 }, { h: 140 }, { h: 100, stackable: true }, { ptype: 'over' }, { fragile: true }, { readyAt: t.stops[0].depart + 30 }, { readyAt: t.stops[0].depart - 5 }, { readyAt: null }, { dueBy: 60 }, { dueBy: t.stops[1].arrive + 20 },
    { to: 'ST_DEN' }, { from: TS.whOf(mine, 'JFK') }, { from: TS.whOf(mine, 'DFW'), to: TS.whOf(mine, 'ATL') }, { day: 3 }, { settle: 'pay' }, { win: 'am' }, { win: 'eve' }, { pallets: 0 }].forEach((x) => {
    V.apply = { trip: t.id, booking: null, c: Object.assign({}, base, x) }; html(P.page('#/trip/' + t.id + '/apply'), 'apply ' + JSON.stringify(x));
  });
  V.apply = null;
});
/* the reader of messages: complete, incomplete, impossible */
['ags_ops', 'spx_ops'].forEach((id) => {
  S.setRole(id);
  ['Lane LAX to ORD, Alex, 4 skids / 1000 kgs, ready 12/31 Morning / Afternoon / Evening, Client: Sunrise Trading, SPEEDX: BILL / PAY trucker', 'Lane ORD to LAX, Alex, 4 skids / 1000 kgs, ready 1/1 Morning, AGS: BILL',
    '今晚 AGS 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。', '明天 SpeedX 有 3 板货，从 ORD 仓出发送到 IND 站', '今晚 AGS 有 30 板货去 STL', '你好', '3 板 超规 易碎 去 CMH 明天 10:00 前到', 'ORD 到 ORD 2 板', '4 板 去 火星'].forEach((t) => {
    try { V.ai = { text: t, busy: false, open: true, res: TS.AI.local(t), pick: {}, bk: null }; html(P.aiBox(), 'reader'); } catch (e) { /* the browser scan covers it */ }
  });
  V.ai = { text: '', busy: false, res: null, pick: {}, bk: null };
});
/* and the scenes */
const known = new Set(TS.seed().trips.map((t) => t.id));
TS.scenes.forEach(([name]) => {
  let n = 0;
  TS.playScene(name, (ids) => look(name + ' ' + (++n), ids || [], ids ? ['#/home', '#/warehouse', '#/tasks', '#/billing', '#/cw', '#/mail?f=out'] : LISTS));
  look(name + ' end', S.get().trips.filter((t) => !known.has(t.id)).map((t) => t.id));
});

const list = Object.keys(I.misses).map((k) => ({ k, zh: I.misses[k].zh, n: I.misses[k].n, at: origin[k] })).sort((a, b) => b.n - a.n);
const out = list.map((m) => JSON.stringify(m.k) + '\t' + m.zh.replace(/\n/g, '\\n') + '\t' + m.n + '\t' + m.at).join('\n');
const w = process.argv.indexOf('--write');
if (w > 0) fs.writeFileSync(process.argv[w + 1], out + '\n', 'utf8'); else if (out) console.log(out);
console.log(drawn.size + ' pages and dialogs, ' + seen.size + ' texts with Chinese, ' + list.length + ' pieces without English');
if (list.length) process.exitCode = 1;
