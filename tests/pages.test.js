/* Every page, as every seat, at every station: it must render, and it must not show a seat what that seat may not
   see. Run with:  node tests/pages.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const FILES = ['00-icons', '10-data', '20-engine', '30-store', '40-seed', '50-ui', '55-ai', '60-board', '61-trip', '62-forms', '63-work', '64-money', '65-bookings', '66-load', '90-app'];
FILES.forEach(f => require(path.join(__dirname, '..', 'assets', 'js', f + '.js')));
const TS = globalThis.TS, S = TS.S, P = TS.P, E = TS.E;

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('  FAIL  ' + name + '\n        ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n        ') : e)); process.exitCode = 1; }
}
function fresh() { S.set(TS.seed()); }
function seats() {
  const out = [];
  TS.ROLE_ORDER.forEach(id => {
    const k = TS.ROLES[id].kind;
    if (k === 'ops' || k === 'wh') TS.BRANCH_ORDER.forEach(b => out.push([id, b])); else out.push([id, 'ORD']);
  });
  return out;
}
function sit(id, b) { S.setRole(id); S.setBranch(b); }
function routes() {
  const list = ['#/login', '#/home', '#/board', '#/inbound', '#/plan', '#/plan?f=req', '#/trips', '#/bookings', '#/requests', '#/tasks', '#/warehouse', '#/driver', '#/driver?f=go', '#/driver?f=road', '#/driver?f=done', '#/billing', '#/billing?f=ledger', '#/billing?f=rule',
    '#/billing?f=openq', '#/cw', '#/alloc', '#/new', '#/trip/NOPE', '#/cw/NOPE', '#/alloc/NOPE'];
  S.get().trips.forEach(t => {
    list.push('#/driver?t=' + t.id, '#/driver?f=done&t=' + t.id, '#/trip/' + t.id, '#/trip/' + t.id + '/apply', '#/edit/' + t.id, '#/cw/' + t.id, '#/alloc/' + t.id);
    ['route', 'cargo', 'share', 'money', 'talk'].forEach(f => list.push('#/trip/' + t.id + '?f=' + f));
  });
  return list;
}
function text(html) { return html.replace(/<[^>]*>/g, ' '); }

ok('every page renders for every seat at every station', () => {
  fresh();
  let n = 0;
  seats().forEach(([id, b]) => {
    sit(id, b);
    const role = S.role();
    routes().forEach(r => {
      const html = P.page(r);
      assert.ok(typeof html === 'string' && html.length > 40, id + '@' + b + ' ' + r + ' gave nothing');
      assert.ok(html.indexOf('undefined') < 0, id + '@' + b + ' ' + r + ' shows "undefined"');
      assert.ok(html.indexOf('NaN') < 0, id + '@' + b + ' ' + r + ' shows "NaN"');
      assert.ok(html.indexOf('[object') < 0, id + '@' + b + ' ' + r + ' shows an object');
      n++;
    });
    const shell = P.header(role) + P.sidebar(role, '#/home') + P.sidebar(role, '#/trip/T-1042') + P.bottomNav(role, role.home) + P.footer();
    assert.ok(shell.indexOf('undefined') < 0, 'shell for ' + id);
    assert.ok(P.page(role.home) !== null, 'the first page of ' + id);
  });
  assert.ok(P.guide().length > 500);
  assert.ok(P.page('#/nowhere') === null);
  console.log('        ' + n + ' pages');
});

ok('pallets placed by hand on the trip form stay where they are when the trip is saved', () => {
  fresh(); sit('ags_ops', 'ORD');
  TS.app.render = () => {}; const go = TS.app.go; TS.app.go = () => {};
  P.page('#/edit/T-1043');
  const f = TS.V.form, t = P.formTrip(), lp = E.loadPlan(t), key = lp.items[0].key;
  P.formArrange(E.moved(t, lp, key, E.landing(lp, key, 590, 50)));
  f.cargo.unshift(Object.assign({}, f.cargo[0], { lid: null, booking: null, ref: 'NEW', pallets: 1 }));          // a line put in before it takes nothing over
  const drawn = E.loadPlan(P.formTrip()), it = drawn.items.find((i) => i.key === key);
  assert.ok(it.x > 500, 'moved to the doors'); assert.ok(drawn.hand);
  const btn = { getAttribute: (k) => (k === 'data-mode' ? 'ready' : null) }, toast = TS.U.toast; TS.U.toast = () => {};
  try { TS.A['form-save'](btn); } finally { TS.app.go = go; TS.U.toast = toast; }
  const saved = E.loadPlan(S.trip('T-1043'));
  assert.ok(saved.hand); assert.strictEqual(saved.freeAll, drawn.freeAll);
  assert.deepStrictEqual(saved.items.map((i) => [i.x, i.y].join()).sort(), drawn.items.map((i) => [i.x, i.y].join()).sort());
  /* only the owner's planner may change it, and a row of changes is one line in the feed */
  const n = S.get().activity.length, a = E.arrangement(S.trip('T-1043'));
  a.layout = null; assert.ok(S.arrange('T-1043', a).ok); assert.ok(S.arrange('T-1043', a).ok); assert.strictEqual(S.get().activity.length, n + 1);
  sit('spx_ops', 'ORD'); assert.strictEqual(S.arrange('T-1043', a).ok, false);
  fresh();
});

ok('signing in is choosing: company, job, station; nothing to type', () => {
  fresh();
  TS.V.login = null;
  sit('ags_ops', 'ORD');
  let html = P.login();
  assert.ok(!/<input|password/.test(html), 'no field');
  ['AGS', 'SpeedX', '卡车公司', '运营', '仓库', '财务', 'ORD', 'LAX'].forEach(w => assert.ok(html.indexOf(w) >= 0, w));
  assert.ok(/AGS 运营 · ORD/.test(text(html)) && /data-act="login-do">Sign in/.test(html), 'one press goes in, as the role shown');
  [TS.CFG.logo, TS.CFG.photoWide, TS.CFG.photoTall].forEach((f) => assert.ok(html.split(f).length === 2 && fs.existsSync(path.join(__dirname, '..', f)), f));
  assert.ok(!/<details class="lg-who"[^>]* open/.test(html), 'the choices are folded away until they are wanted');
  TS.V.login = { co: 'SPX', kind: 'wh', branch: 'LAX' };
  html = text(P.login());
  assert.ok(/SpeedX 仓库 · LAX/.test(html) && html.indexOf('财务') < 0, 'SpeedX has no finance seat here');
  TS.V.login = { co: 'DRV', kind: 'ops', branch: 'ORD' };
  assert.ok(P.login().indexOf('站点') < 0, 'a driver belongs to no station');
  TS.V.login = null;
});

ok('each role gets the way through its own work, with the page on screen marked', () => {
  fresh();
  const keys = () => P.navFor(S.role()).map(x => x.k);
  const on = r => (P.sidebar(S.role(), r).match(/href="([^"]*)" class="on"/) || [])[1];
  sit('ags_ops', 'ORD');
  assert.deepStrictEqual(keys(), ['home', 'inbound', 'plan', 'trips', 'bill']);
  assert.deepStrictEqual(P.navFor(S.role()).filter(x => x.no).map(x => x.label), ['Inbound Order', '配车', '车次', '结算']);
  assert.strictEqual(on('#/home'), '#/home');
  assert.strictEqual(on('#/bookings'), '#/inbound');
  assert.strictEqual(on('#/plan?f=req'), '#/plan');
  assert.strictEqual(on('#/trip/T-1042/apply'), '#/plan');
  assert.strictEqual(on('#/trip/T-1042?f=share'), '#/trips');
  assert.strictEqual(on('#/cw/T-1035'), '#/billing');
  assert.strictEqual(on('#/alloc/T-1035'), '#/billing');
  assert.ok(P.page('#/billing').indexOf('href="#/cw"') >= 0, 'AGS ops reach CargoWise from billing');
  sit('spx_ops', 'ORD');
  assert.deepStrictEqual(keys(), ['home', 'inbound', 'plan', 'trips', 'bill']);
  assert.ok(P.page('#/billing').indexOf('#/cw') < 0, 'SpeedX has no CargoWise entry');
  sit('ags_fin', 'ORD');
  assert.deepStrictEqual(keys(), ['bill', 'alloc', 'cw', 'trips']);
  assert.strictEqual(on('#/cw/T-1035'), '#/cw');
  ['ags_wh', 'spx_wh', 'driver'].forEach(id => {
    sit(id, 'ORD');
    assert.strictEqual(P.sidebar(S.role(), S.role().home) + P.bottomNav(S.role(), S.role().home), '', id + ' has one page and no menu');
  });
});

ok('the driver has a table: a line for each run, one open at a time, and the counts follow the chosen driver', () => {
  fresh(); sit('driver', 'ORD');
  const runs = S.visibleTrips('driver'), live = runs.filter(t => t.status !== 'done'), lines = h => (h.match(/<tr class="run[ "]/g) || []).length;
  let h = P.page('#/driver');
  assert.ok(live.length > 2); assert.strictEqual(lines(h), live.length);
  live.forEach(t => assert.ok(h.indexOf('data-trip="' + t.id + '"') > 0 && h.indexOf(t.driver) > 0, t.id));
  assert.ok(h.indexOf('run-more') < 0 && h.indexOf('class="stops"') < 0, 'nothing is open at first');
  h = P.page('#/driver?t=' + live[1].id);
  assert.strictEqual(h.split('class="run-more"').length, 2); assert.strictEqual(h.split('class="stops"').length, 2);
  assert.strictEqual(lines(P.page('#/driver?f=done')), runs.length - live.length);
  assert.strictEqual(lines(P.page('#/driver?f=go')) + lines(P.page('#/driver?f=road')), live.length);
  const who = live[0].driver, his = live.filter(t => t.driver === who);
  h = P.page('#/driver?d=' + encodeURIComponent(who));
  assert.strictEqual(lines(h), his.length); assert.ok(h.indexOf('进行中<i>' + his.length + '</i>') > 0, 'the count is his');
  if (his.length === 1) assert.ok(h.indexOf('run-more') > 0, 'the only run is shown open');
  assert.ok(P.page('#/driver?d=Nobody').indexOf('进行中<i>' + live.length + '</i>') > 0, 'an unknown name shows everybody');
});

ok('inbound orders: each company sees its own, and turning one into a booking takes it off the list', () => {
  fresh();
  sit('ags_ops', 'ORD');
  const rows = P.inboundRows(S.role()), n = S.bookingsFor('ags_ops').length;
  assert.ok(rows.some(r => r.src === 'ai') && rows.some(r => r.src === 'sheet'));
  sit('spx_ops', 'ORD');
  const other = P.inboundRows(S.role());
  assert.ok(other.length > 0 && !other.some(r => rows.some(x => x.no === r.no)), 'nothing in common');
  sit('ags_ops', 'ORD');
  const one = rows.filter(r => r.src === 'sheet' && !r.hold)[0], app = TS.app, toast = TS.U.toast;
  TS.app = Object.assign({}, app, { render() {} }); TS.U.toast = () => {};
  try { TS.A['ib-convert']({ getAttribute: () => one.no }); } finally { TS.app = app; TS.U.toast = toast; }
  assert.strictEqual(S.bookingsFor('ags_ops').length, n + 1);
  assert.ok(!P.inboundRows(S.role()).some(r => r.no === one.no));
});

/* what AGS keeps to itself: its customers, what it bills them, what its trucks cost */
const AGS_CLIENTS = ['Brightway Electronics', 'Maple Leaf Apparel', 'Harbor Home Goods', 'Lakeside Auto Parts', 'Sunrise Trading'];
ok('SpeedX, the docks and the driver never see AGS customers, AGS prices or the CargoWise file', () => {
  fresh();
  const agsBills = [];
  S.get().trips.forEach(t => t.cargo.forEach(c => { if (c.owner === 'AGS' && c.bill) agsBills.push(E.usd(c.bill)); }));
  const costs = co => S.get().trips.filter(t => t.owner === co && t.cost.linehaul).map(t => E.usd(t.cost.linehaul)), own = costs('SPX');
  const agsCosts = costs('AGS').filter(v => own.indexOf(v) < 0);            // an amount SpeedX pays itself proves nothing
  seats().filter(([id]) => TS.ROLES[id].co !== 'AGS').forEach(([id, b]) => {
    sit(id, b);
    routes().forEach(r => {
      const html = P.page(r), tx = text(html);
      AGS_CLIENTS.forEach(c => assert.ok(tx.indexOf(c) < 0, id + '@' + b + ' ' + r + ' shows AGS customer ' + c));
      assert.ok(tx.indexOf('Charge code') < 0 || /看不到|内部功能/.test(tx), id + '@' + b + ' ' + r + ' shows CargoWise charges');
      if (/^#\/(cw|alloc)/.test(r) || /^#\/billing/.test(r) || /f=money$/.test(r)) {
        agsCosts.forEach(v => assert.ok(tx.indexOf('−' + v) < 0, id + '@' + b + ' ' + r + ' shows an AGS truck cost ' + v));
      }
    });
  });
  /* the docks and the driver see no money at all */
  seats().filter(([id]) => ['wh', 'driver'].indexOf(TS.ROLES[id].kind) >= 0).forEach(([id, b]) => {
    sit(id, b);
    routes().forEach(r => {
      const tx = text(P.page(r));
      assert.ok(!/\$\d/.test(tx), id + '@' + b + ' ' + r + ' shows an amount: ' + (tx.match(/.{20}\$\d.{10}/) || [''])[0]);
    });
  });
  assert.ok(agsBills.length > 5 && agsCosts.length > 5);
});

ok('AGS docks and the driver do not see SpeedX customers either; AGS offices do see their own', () => {
  fresh();
  sit('ags_ops', 'ORD');
  assert.ok(text(P.page('#/cw/T-1035')).indexOf('Sunrise Trading') >= 0, 'AGS ops see their own customer');
  assert.ok(text(P.page('#/billing?f=ledger')).indexOf('AGS 内部账') >= 0);
  assert.ok(text(P.page('#/trip/T-1035?f=money')).indexOf('AGS 内部账') >= 0);
  sit('ags_wh', 'ORD');
  routes().forEach(r => assert.ok(text(P.page(r)).indexOf('Sunrise Trading') < 0, 'the dock does not: ' + r));
  assert.ok(/不对仓库和司机开放/.test(P.page('#/billing')) && /不对仓库和司机开放/.test(P.page('#/alloc')));
  assert.ok(/只对 AGS 开放/.test(P.page('#/cw')));
});

ok('cost allocation: the truck cost goes to every line and adds up again per booking, whatever the basis', () => {
  fresh();
  const t = S.trip('T-1035');
  ['pallets', 'volume', 'weight'].forEach(basis => {
    S.setAlloc('T-1035', 'AGS', { basis });
    const a = S.allocView(t, 'AGS');
    assert.strictEqual(a.basis, basis);
    assert.strictEqual(a.rows.length, E.cargoOf(t).length, 'AGS spreads its truck over everything on it');
    assert.strictEqual(a.rows.reduce((n, r) => n + r.cost, 0), t.cost.linehaul, basis + ': the lines add up to the truck');
    assert.strictEqual(a.bookings.reduce((n, g) => n + g.cost, 0), t.cost.linehaul, basis + ': the bookings add up to the truck');
    assert.ok(Math.abs(a.rows.reduce((n, r) => n + r.pct, 0) - 100) < 1e-6);
    assert.ok(a.rows.every(r => r.pcs > 0 && r.each > 0), 'every line carries its packages');
  });
  /* by weight and by pallets are different splits of the same money */
  S.setAlloc('T-1035', 'AGS', { basis: 'pallets' }); const byP = S.allocView(t, 'AGS').rows.map(r => r.cost);
  S.setAlloc('T-1035', 'AGS', { basis: 'weight' }); const byW = S.allocView(t, 'AGS').rows.map(r => r.cost);
  assert.notDeepStrictEqual(byP, byW);
  /* SpeedX on the same trip spreads only what it pays for the ride, over its own freight */
  const s = S.allocView(t, 'SPX');
  assert.ok(s.rows.length > 0 && s.rows.every(r => r.c.owner === 'SPX'));
  assert.strictEqual(s.cost, S.fee(t).amount);
  assert.strictEqual(S.allocOf(t, 'SPX').basis, 'pallets', 'each company keeps its own basis');
});

ok('cost allocation by hand: starts from the split on screen, and says what is left', () => {
  fresh();
  const t = S.trip('T-1035');
  S.setAlloc('T-1035', 'AGS', { basis: 'manual' });
  let a = S.allocView(t, 'AGS');
  assert.ok(Math.abs(a.pct - 100) < 1e-6, 'the starting percentages make 100: ' + a.pct);
  assert.strictEqual(a.left, 0);
  const first = a.rows[0].c.id, was = a.rows[0].qty;
  S.setAlloc('T-1035', 'AGS', { manual: { [first]: was - 10 } });
  a = S.allocView(t, 'AGS');
  assert.ok(Math.abs(a.pct - 90) < 1e-6);
  assert.ok(a.left > 0 && Math.abs(a.left - t.cost.linehaul * 0.1) <= 1, 'a tenth is still to be given out');
  sit('ags_fin', 'ORD');
  assert.ok(/合计 90\.0%，要等于 100%/.test(text(P.page('#/alloc/T-1035'))));
});

ok('the rule "按成本分摊" makes the ride fee the rider\'s share of the truck cost', () => {
  fresh();
  const t = S.trip('T-1039');
  S.setRule({ mode: 'alloc' });
  const fee = S.fee(t), a = S.allocView(t, 'AGS');
  const share = a.rows.filter(r => r.c.owner === 'SPX').reduce((n, r) => n + r.cost, 0);
  assert.strictEqual(fee.base, share);
  assert.ok(/主车费用 × \d+\.\d%/.test(fee.formula) && fee.formula.indexOf('$1,') < 0, 'the formula gives the share, not the truck cost');
  const est = E.shareFee(S.rule(), { pallets: 3, loaded: 20, linehaul: 1450, positions: 3, capacity: 26, miles: 185, addedStops: 0 });
  assert.strictEqual(est.amount, Math.round(1450 * 3 / 23));
});

ok('the list of bookings for a truck says where each one came from', () => {
  const show = TS.U.modal; let m = null;
  TS.U.modal = o => { m = o; };
  try {
    [['ags_ops', 'Tracking Sheet'], ['spx_ops', 'SpeedX TMS']].forEach(([id, src]) => {
      fresh(); sit(id, 'ORD'); TS.V.form = null; P.page('#/new');
      S.createBooking({ ref: 'X-1', pallets: 2, from: id === 'ags_ops' ? 'WH_AGS_ORD' : 'WH_SPX_ORD', to: 'ST_IND', day: 1 }, { src: 'ai' });
      TS.A['form-pick-open']();
      const rows = m.body.split('pickrow').slice(1);
      assert.ok(rows.length >= 2, 'bookings to pick from');
      rows.forEach(r => assert.ok(/class="tag src"/.test(r), 'a row without its source'));
      assert.ok(m.body.indexOf(src) >= 0 && m.body.indexOf('客户消息') >= 0, id + ' sees its sources');
    });
  } finally { TS.U.modal = show; TS.V.form = null; }
});

ok('every fixed label has an English text', () => {
  ['45-i18n', '46-i18n-en'].forEach(f => require(path.join(__dirname, '..', 'assets', 'js', f + '.js')));
  const I = TS.I18N, bad = [];
  (function walk(o, at) {
    if (typeof o === 'string') { if (I.hasHan(o) && I.hasHan(I.tr(o))) bad.push(at + ' ' + o); return; }
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(k => walk(o[k], at + '.' + k));
  })({ status: TS.STATUS, booking: TS.BK_STATUS, source: TS.BK_SRC, request: TS.REQ_STATUS, pallets: TS.PALLETS, windows: TS.WINDOWS, roles: TS.ROLES, settle: TS.SETTLE, vehicles: TS.VEHICLES, alloc: E.ALLOC }, '');
  assert.deepStrictEqual(bad, []);
});

ok('a shared copy never calls a server', () => {
  assert.strictEqual(TS.AI.st.server, false);
  return TS.AI.refresh().then(st => assert.strictEqual(st.server, false));
});

console.log('\n' + passed + ' page checks passed');
