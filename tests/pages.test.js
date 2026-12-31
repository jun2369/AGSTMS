/* Every page, as every seat, at every station: it must render, and it must not show a seat what that seat may not
   see. Run with:  node tests/pages.test.js */
'use strict';
const assert = require('assert');
const path = require('path');

const FILES = ['00-icons', '10-data', '20-engine', '30-store', '40-seed', '50-ui', '55-ai', '60-board', '61-trip', '62-forms', '63-work', '64-money', '65-bookings', '90-app'];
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
  const list = ['#/board', '#/bookings', '#/requests', '#/tasks', '#/warehouse', '#/driver', '#/billing', '#/cw', '#/alloc', '#/new', '#/trip/NOPE', '#/cw/NOPE', '#/alloc/NOPE'];
  S.get().trips.forEach(t => list.push('#/trip/' + t.id, '#/trip/' + t.id + '/apply', '#/edit/' + t.id, '#/cw/' + t.id, '#/alloc/' + t.id));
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
    const shell = P.header(role) + P.sidebar(role, '#/board') + P.sidebar(role, '#/trip/T-1042') + P.footer();
    assert.ok(shell.indexOf('undefined') < 0, 'shell for ' + id);
  });
  assert.ok(P.guide().length > 500 && P.welcome().length > 200);
  assert.ok(P.page('#/nowhere') === null);
  console.log('        ' + n + ' pages');
});

ok('the sign-in page: the logo, the photo, one button, nothing to type', () => {
  const html = P.page('#/login');
  assert.ok(/data-act="login-do">Sign in/.test(html) && !/<input|password/i.test(html));
  [TS.CFG.logo, TS.CFG.photoWide, TS.CFG.photoTall].forEach((f) => assert.ok(html.split(f).length === 2 && require('fs').existsSync(require('path').join(__dirname, '..', f)), f));
});

ok('the sidebar gives each role its sections, and marks the page on screen', () => {
  fresh();
  sit('ags_ops', 'ORD');
  let nav = P.navFor(S.role());
  assert.deepStrictEqual(nav.filter(s => s.n).map(s => s.t), ['收单', '配车', '跟车', '结算']);
  assert.ok(nav.some(s => s.items.some(i => i[0] === '#/cw')), 'AGS ops reach CargoWise');
  assert.ok(/href="#\/board\?f=pool" class="on"/.test(P.sidebar(S.role(), '#/board?f=pool')));
  assert.ok(/href="#\/board\?f=filters" class="on"/.test(P.sidebar(S.role(), '#/trip/T-1042')));
  assert.ok(/href="#\/cw" class="on"/.test(P.sidebar(S.role(), '#/cw/T-1035')));
  assert.ok(/href="#\/alloc" class="on"/.test(P.sidebar(S.role(), '#/alloc/T-1035')));
  sit('spx_ops', 'ORD');
  nav = P.navFor(S.role());
  assert.ok(!nav.some(s => s.items.some(i => i[0] === '#/cw')), 'SpeedX has no CargoWise entry');
  sit('ags_wh', 'ORD');
  assert.ok(!/billing|alloc|#\/cw/.test(P.sidebar(S.role(), '#/warehouse')), 'a dock has no money entry');
  sit('driver', 'ORD');
  assert.ok(!/billing|alloc|#\/cw|bookings/.test(P.sidebar(S.role(), '#/driver')), 'the driver has no office entry');
});

/* what AGS keeps to itself: its customers, what it bills them, what its trucks cost */
const AGS_CLIENTS = ['Brightway Electronics', 'Maple Leaf Apparel', 'Harbor Home Goods', 'Lakeside Auto Parts', 'Sunrise Trading'];
ok('SpeedX, the docks and the driver never see AGS customers, AGS prices or the CargoWise file', () => {
  fresh();
  const agsBills = [];
  S.get().trips.forEach(t => t.cargo.forEach(c => { if (c.owner === 'AGS' && c.bill) agsBills.push(E.usd(c.bill)); }));
  const agsCosts = S.get().trips.filter(t => t.owner === 'AGS' && t.cost.linehaul).map(t => E.usd(t.cost.linehaul));
  seats().filter(([id]) => TS.ROLES[id].co !== 'AGS').forEach(([id, b]) => {
    sit(id, b);
    routes().forEach(r => {
      const html = P.page(r), tx = text(html);
      AGS_CLIENTS.forEach(c => assert.ok(tx.indexOf(c) < 0, id + '@' + b + ' ' + r + ' shows AGS customer ' + c));
      assert.ok(tx.indexOf('Charge code') < 0 || /看不到|内部功能/.test(tx), id + '@' + b + ' ' + r + ' shows CargoWise charges');
      if (/^#\/(cw|alloc)/.test(r) || r === '#/billing') {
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
  assert.ok(text(P.page('#/trip/T-1042')).indexOf('Sunrise Trading') >= 0, 'AGS ops see their own customer');
  assert.ok(text(P.page('#/billing')).indexOf('内部账') >= 0);
  sit('ags_wh', 'ORD');
  assert.ok(text(P.page('#/trip/T-1042')).indexOf('Sunrise Trading') < 0, 'the dock does not');
  assert.ok(/不对仓库和司机开放/.test(P.page('#/billing')) && /不对仓库和司机开放/.test(P.page('#/alloc')));
  assert.ok(/内部功能/.test(P.page('#/cw')));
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
  assert.ok(/手动分配合计 90\.0%/.test(P.page('#/alloc/T-1035')));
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

ok('a shared copy never calls a server', () => {
  assert.strictEqual(TS.AI.st.server, false);
  return TS.AI.refresh().then(st => assert.strictEqual(st.server, false));
});

console.log('\n' + passed + ' page checks passed');
