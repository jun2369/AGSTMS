/* Checks the rules and the workflow without a browser:  node tests/run.js
   It loads the same files the page loads and walks the demo through the ways its orders and trucks can go. */
'use strict';
const path = require('path');
const assert = require('assert');
['10-data', '20-engine', '30-store', '40-seed'].forEach((f) => require(path.join(__dirname, '..', 'assets', 'js', f + '.js')));
require('./scenes.js');

const TS = globalThis.TS, E = TS.E, S = TS.S, H = TS.sceneHelp;
let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + (e && e.message)); process.exitCode = 1; }
}
/* every check starts from the demo as it opens */
function fresh(name, fn) { ok(name, () => { S.set(TS.seed()); fn(S.get()); }); }
const ids = (l) => l.map((x) => x.id);
const as = H.as;

/* ---------------------------------------------------------------- the load */
console.log('\nthe load');
const mk = (cargo, extra) => Object.assign({ owner: 'AGS', vehicle: '53', status: 'ready', stops: [{ loc: 'WH_AGS_ORD', kind: 'pickup' }, { loc: 'WH_AGS_LAX', kind: 'drop' }], share: null,
  cargo: cargo.map((c, i) => Object.assign({ id: 'c' + (i + 1), owner: 'AGS', from: 'WH_AGS_ORD', to: 'WH_AGS_LAX', weight: 0 }, c)) }, extra);
/* nothing overlaps, nothing sticks out */
const tidy = (lp) => {
  const all = lp.items.filter((i) => !i.out).concat(lp.slots), T = 0.31;
  all.forEach((a) => assert.ok(a.x >= -T && a.y >= -T && a.x + a.l <= lp.len + T && a.y + a.w <= lp.wid + T, 'outside ' + JSON.stringify(a)));
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!(a.x < b.x + b.l - T && b.x < a.x + a.l - T && a.y < b.y + b.w - T && b.y < a.y + a.w - T), 'overlap ' + JSON.stringify([a, b]))));
};
ok('26 standard pallets fill a 53 ft trailer, the 27th stays out; a 26 ft truck takes 12', () => {
  const full = E.loadPlan(mk([{ pallets: 26 }]));
  assert.strictEqual(full.cap, 26); assert.strictEqual(full.freeAll, 0); assert.strictEqual(full.overflow, 0);
  const more = E.loadPlan(mk([{ pallets: 27 }]));
  assert.strictEqual(more.overflow, 1); assert.ok(more.items[26].out);
  assert.strictEqual(E.loadPlan(mk([{ pallets: 12 }], { vehicle: '26' })).freeAll, 0);
});
ok('stackable pallets share a position, oversize pallets take 1.5, euro pallets stand three across', () => {
  assert.strictEqual(E.positionsFor({ pallets: 5, stackable: true }), 3);
  assert.strictEqual(E.positionsFor({ pallets: 2, ptype: 'over' }), 3);
  assert.strictEqual(E.positionsFor({ pallets: 4 }), 4);
  const eur = E.loadPlan(mk([{ pallets: 6, ptype: 'eur' }]));
  assert.strictEqual(eur.rows[0].items.length, 3); assert.strictEqual(eur.used, 4);
});
ok('stacking is refused when two layers are taller than the trailer', () => {
  assert.strictEqual(E.positionsFor({ pallets: 4, stackable: true, h: 60 }), 4);
  assert.strictEqual(E.positionsFor({ pallets: 4, stackable: true, h: 50 }), 2);
  assert.strictEqual(E.loadPlan(mk([{ pallets: 4, stackable: true, h: 60 }])).stackDenied.length, 1);
});
ok('a mixed load: every pallet is inside the trailer and none overlap', () => {
  const lp = E.loadPlan(mk([{ pallets: 5 }, { pallets: 3, ptype: 'sq' }, { pallets: 4, ptype: 'eur' }, { pallets: 2, ptype: 'over' }, { pallets: 7, stackable: true }]));
  tidy(lp);
  assert.strictEqual(lp.items.reduce((n, it) => n + it.levels, 0), 21);
});
const places = (lp) => Object.fromEntries(lp.items.filter((i) => !i.out).map((i) => [i.key, { x: Math.round(i.x * 10) / 10, y: Math.round(i.y * 10) / 10, r: i.r ? 1 : 0 }]));
fresh('by hand: taking over the automatic plan of every truck changes no figure', (st) => {
  st.trips.forEach((t0) => {
    const t = JSON.parse(JSON.stringify(t0)), a = E.loadPlan(t); t.layout = places(a);
    const b = E.loadPlan(t); tidy(b);
    assert.deepStrictEqual([b.used, b.free, b.freeAll, b.overflow, b.weight, b.items.length], [a.used, a.free, a.freeAll, a.overflow, a.weight, a.items.length], t.id);
  });
});
ok('by hand: a pallet lands on the closest free place, or changes places with the one under it', () => {
  const t = mk([{ pallets: 10 }, { pallets: 8 }]), lp = E.loadPlan(t), land = E.landing(lp, 'c1#0', 590, 50);
  assert.ok(land && !land.swap && land.x > 500, JSON.stringify(land));
  E.arrange(t, E.moved(t, lp, 'c1#0', land));
  const after = E.loadPlan(t); tidy(after); assert.ok(after.hand); assert.strictEqual(after.freeAll, lp.freeAll);
  const target = after.items.find((i) => i.key === 'c2#0'), sw = E.landing(after, 'c1#2', target.x + 3, target.y - 2); assert.strictEqual(sw.swap, 'c2#0');
  E.arrange(t, E.moved(t, after, 'c1#2', sw)); tidy(E.loadPlan(t));
});
ok('by hand: turned pallets make room (30 instead of 26), gaps can be closed, and an undo brings everything back', () => {
  const t = mk([{ pallets: 20 }]), was = E.arrangement(t), pic = E.picture(E.loadPlan(t));
  E.arrange(t, E.turnedLine(t, 'c1')); let lp = E.loadPlan(t); tidy(lp); assert.ok(lp.items.every((i) => i.r)); assert.strictEqual(lp.freeAll, 8);
  E.arrange(t, was); assert.strictEqual(E.picture(E.loadPlan(t)), pic); assert.ok(!E.loadPlan(t).hand);
  const g = mk([{ pallets: 6 }, { pallets: 4 }]); lp = E.loadPlan(g); const free = lp.freeAll, lay = places(lp); lay['c2#3'].x = 300; lay['c2#2'].x = 212; g.layout = lay;
  assert.ok(E.loadPlan(g).freeAll < free);
  const c = E.closedUp(g); assert.ok(c && c.gain > 0); E.arrange(g, c.arrangement); assert.strictEqual(E.loadPlan(g).freeAll, free); assert.strictEqual(E.closedUp(g), null);
});
ok('positions kept back count only while the space is on offer', () => {
  const t = mk([{ pallets: 10 }], { share: { open: true, positions: 14, reserve: 2 } });
  assert.strictEqual(E.loadPlan(t).free, 14); t.share.open = false; assert.strictEqual(E.loadPlan(t).free, 16);
});

/* ------------------------------------------------------------------ orders */
console.log('\norders');
fresh('everybody sees the orders of both companies and every station: who entered it, by e-mail, and how far it is', () => {
  const all = ids(S.get().bookings).sort();
  TS.ROLE_ORDER.forEach((r) => {
    const seen = S.orders(r);
    assert.deepStrictEqual(seen.map((x) => x.b.id).sort(), all, r);
    seen.forEach((x) => { assert.ok(/^demo\.[a-z]+@(agslogistics\.com|speedx\.io)$/.test(x.b.by), x.b.by); assert.ok(TS.BK_STATUS[x.st.status], x.st.status); });
  });
  const by = {}; S.orders('spx_wh').forEach((x) => { by[x.st.status] = (by[x.st.status] || 0) + 1; });
  ['open', 'requested', 'planned', 'loaded', 'transit', 'delivered'].forEach((s) => assert.ok(by[s] > 0, 'the demo shows an order that is ' + s));
});
fresh('what stays inside the company: the client, the contact and the price of an order', () => {
  const b = S.get().bookings.filter((x) => x.co === 'AGS' && x.client)[0]; assert.ok(b);
  ['ags_ops', 'ags_fin'].forEach((r) => assert.strictEqual(S.cargoView(r, b).client, b.client, r));
  ['ags_wh', 'spx_ops', 'spx_wh'].forEach((r) => { const v = S.cargoView(r, b); assert.ok(!v.client && !v.contact && v.bill == null, r + ' ' + JSON.stringify([v.client, v.contact, v.bill])); });
});
fresh('an order carries the e-mail of whoever entered it; the warehouse may enter one, finance not', () => {
  const b = as('spx_wh', () => S.createBooking({ from: 'WH_SPX_ORD', to: 'WH_SPX_LAX', pallets: 2, day: 1 }));
  assert.strictEqual(b.by, TS.seat('spx_wh').person); assert.strictEqual(b.co, 'SPX'); assert.ok(/^IB-\d+$/.test(b.id));
  assert.deepStrictEqual(TS.ROLE_ORDER.filter((r) => S.canOrder(r)), ['ags_ops', 'ags_wh', 'spx_ops', 'spx_wh']);
  assert.ok(S.canEditOrder('spx_ops', b) && !S.canEditOrder('ags_ops', b));
});
fresh('one number throughout: order, truck, request, bill and DO differ in the letters only', () => {
  const a = H.order('ags_ops', {}), t = H.truck('ags_ops', [a]), n = S.serial(a.id);
  assert.strictEqual(S.serial(t.id), n); H.share('ags_ops', t);
  const b = H.order('spx_ops', { pallets: 2 }), q = H.ask('spx_ops', t, b);
  assert.strictEqual(S.serial(q.id), S.serial(b.id)); assert.strictEqual(t.cargo[0].booking, a.id);
  as('ags_ops', () => S.decide(q.id, 'accept', '')); assert.deepStrictEqual(t.cargo.map((c) => c.booking), [a.id, b.id]);
});
fresh('an order follows its truck: waiting, planned, loaded, on the road, delivered', () => {
  const a = H.order('ags_ops', {}), at = () => S.bookingState(a).status, seen = [at()], t = H.truck('ags_ops', [a]); seen.push(at());
  as('ags_ops', () => S.confirmTrip(t.id)); as('ags_wh', () => S.whLoad(t.id, {})); seen.push(at());
  as('ags_wh', () => S.depart(t.id, '')); seen.push(at()); as('ags_wh', () => S.receive(t.id, '')); seen.push(at());
  assert.deepStrictEqual(seen, ['open', 'planned', 'loaded', 'transit', 'delivered']);
});
fresh('one click puts an order on the company\'s own truck, as long as it goes the same way and fits', () => {
  const t = S.trip(S.get().demo.main || 'T-5244'), a = H.order('ags_ops', { pallets: 2 });
  const free = E.loadPlan(t).freeAll, r = as('ags_ops', () => S.assignBooking(a.id, t.id)); assert.ok(r.ok); assert.strictEqual(E.loadPlan(t).freeAll, free - 2);
  const far = H.order('ags_ops', { to: 'WH_AGS_JFK' }), big = H.order('ags_ops', { pallets: 26 });
  assert.ok(/路线/.test(as('ags_ops', () => S.assignBooking(far.id, t.id)).why)); assert.ok(/装不下/.test(as('ags_ops', () => S.assignBooking(big.id, t.id)).why));
  assert.ok(!S.canAssign('spx_ops', t) && !S.canAssign('ags_wh', t));
});

/* ------------------------------------------------------------------ trucks */
console.log('\ntrucks');
fresh('a truck has an origin and a destination, nothing in between', (st) => {
  st.trips.forEach((t) => { assert.strictEqual(t.stops.length, 2, t.id); assert.deepStrictEqual(t.stops.map((s) => s.kind), ['pickup', 'drop']); });
  const t = H.truck('spx_ops', [], { origin: 'WH_SPX_ORD', dest: 'WH_SPX_LAX' });
  assert.strictEqual(E.lane(t), 'ORD → LAX'); assert.strictEqual(t.stops.length, 2);
  assert.ok(!/伙伴|加停|via/.test(JSON.stringify(t)));
});
fresh('the way decides: freight for another city is refused, the same lane fits, too much needs a person or does not fit', () => {
  const t = S.trip('T-5244'), base = { owner: 'SPX', pallets: 3, from: 'WH_SPX_ORD', to: 'WH_SPX_LAX', readyAt: E.origin(t).arrive - 120 }, at = (x) => E.evaluate(t, Object.assign({}, base, x), { now: S.now() });
  assert.strictEqual(at({}).level, 'ok', JSON.stringify(at({}).reasons.filter((r) => r.lv !== 'ok')));
  assert.strictEqual(at({ to: 'ST_DEN' }).level, 'no'); assert.strictEqual(at({ from: 'WH_SPX_JFK' }).level, 'no');
  assert.strictEqual(at({ pallets: 20 }).level, 'no'); assert.strictEqual(at({ readyAt: E.origin(t).depart + 60 }).level, 'no');
  assert.strictEqual(at({ weight: 60000 }).level, 'no');
});
fresh('who sees a truck: its own company, and the other one once space is offered or its freight is aboard', () => {
  const a = H.order('ags_ops', {}), t = H.truck('ags_ops', [a]);
  assert.ok(S.canSee('ags_ops', t) && S.canSee('ags_fin', t)); assert.ok(!S.canSee('spx_ops', t) && !S.canSee('spx_wh', t));
  H.share('ags_ops', t); assert.ok(S.canSee('spx_ops', t));
  as('ags_ops', () => S.confirmTrip(t.id)); assert.ok(!S.canSee('spx_ops', t), 'nobody rides along: closed again');
});
fresh('SpeedX asks, AGS asks for a change, SpeedX changes it, AGS accepts: both docks get their tasks and nobody else', () => {
  const t = H.truck('ags_ops', [H.order('ags_ops', {})]); H.share('ags_ops', t);
  const q = H.ask('spx_ops', t, H.order('spx_ops', { pallets: 4 })); assert.strictEqual(t.status, 'pending'); assert.ok(S.openTask(t, 'approve_request'));
  as('ags_ops', () => S.decide(q.id, 'changes', '3')); assert.strictEqual(S.openTask(t, 'revise_request').role, 'spx_ops');
  as('spx_ops', () => S.reviseRequest(q.id, Object.assign({}, q.cargo, { pallets: 3 }))); as('ags_ops', () => S.decide(q.id, 'accept', ''));
  assert.strictEqual(t.status, 'confirmed');
  const open = S.get().tasks.filter((k) => k.trip === t.id && k.status === 'open').map((k) => k.type + ':' + k.role).sort();
  assert.deepStrictEqual(open, ['wh_load:ags_wh', 'wh_stage:ags_wh', 'wh_stage:spx_wh']);
  assert.ok(/送到 AGS ORD/.test(S.get().tasks.filter((k) => k.trip === t.id && k.role === 'spx_wh')[0].title));
});
fresh('at the dock: ready, loaded, gone, received, one after the other; the office may confirm the last two', () => {
  const t = H.truck('ags_ops', [H.order('ags_ops', {})]); as('ags_ops', () => S.confirmTrip(t.id));
  assert.ok(!S.can('ags_wh', 'receive', t) && !S.can('spx_wh', 'depart', t));
  as('ags_wh', () => S.whLoad(t.id, {})); assert.strictEqual(t.status, 'loading'); assert.ok(S.can('ags_wh', 'depart', t) && S.can('ags_ops', 'depart', t) && !S.can('spx_wh', 'depart', t));
  as('ags_ops', () => S.depart(t.id, '')); assert.strictEqual(t.status, 'transit'); assert.ok(S.can('ags_wh', 'receive', t));
  as('ags_wh', () => S.receive(t.id, '')); assert.strictEqual(t.status, 'done'); assert.strictEqual(S.get().tasks.filter((k) => k.trip === t.id && k.status === 'open' && /^wh_/.test(k.type)).length, 0);
});
fresh('a city without a warehouse: the office confirms the delivery', () => {
  const t = H.truck('ags_ops', [H.order('ags_ops', { to: 'ST_DEN' })]); as('ags_ops', () => S.confirmTrip(t.id)); as('ags_wh', () => { S.whLoad(t.id, {}); S.depart(t.id, ''); });
  assert.strictEqual(S.openTask(t, 'wh_receive').role, 'ags_ops');
});
fresh('fewer pallets than planned: an exception for the office, and the counts follow what was loaded', () => {
  const t = H.truck('ags_ops', [H.order('ags_ops', { pallets: 6 })]); as('ags_ops', () => S.confirmTrip(t.id));
  as('ags_wh', () => S.whLoad(t.id, { c1: 5 }, 'one is damaged'));
  assert.strictEqual(S.openExceptions(t).length, 1); assert.strictEqual(S.openTask(t, 'handle_exception').role, 'ags_ops'); assert.strictEqual(E.loaded(t.cargo[0]), 5);
  as('ags_ops', () => S.resolveException(t.id, t.exceptions[0].id, 'ok')); assert.strictEqual(S.openExceptions(t).length, 0);
});

/* ------------------------------------------------------- labels and photos */
console.log('\nlabels and photos');
fresh('one label per pallet, numbered within its company: AGS-1.. and SPEEDX-1.., with the lane of the truck', () => {
  const t = S.trip('T-5239'), l = E.labels(t), ags = l.filter((x) => x.co === 'AGS'), spx = l.filter((x) => x.co === 'SPX');
  assert.strictEqual(l.length, t.cargo.reduce((n, c) => n + E.loaded(c), 0));
  assert.deepStrictEqual(ags.map((x) => x.code), ags.map((x, i) => 'AGS-' + (i + 1))); assert.deepStrictEqual(spx.map((x) => x.code), spx.map((x, i) => 'SPEEDX-' + (i + 1)));
  assert.ok(ags.every((x) => x.of === ags.length)); assert.ok(l.every((x) => /^IB-/.test(x.order)));
  assert.strictEqual(S.labelSpan(t, t.cargo[0]), 'AGS-1 to AGS-' + ags.length);
});
fresh('a second order of the same company continues the numbers', () => {
  const t = H.truck('ags_ops', [H.order('ags_ops', { pallets: 4 }), H.order('ags_ops', { pallets: 3 })]);
  assert.deepStrictEqual(t.cargo.map((c) => S.labelSpan(t, c)), ['AGS-1 to AGS-4', 'AGS-5 to AGS-7']);
});
fresh('photos belong to a step, several at a time; whoever took one may take it back, nobody else', () => {
  const t = S.trip('T-5242'), n = (t.photos || []).length;
  as('ags_wh', () => S.addPhotos(t.id, 'load', [{ thumb: 'a' }, { thumb: 'b' }, { thumb: 'c' }]));
  assert.strictEqual(t.photos.length, n + 3); const p = t.photos[t.photos.length - 1]; assert.strictEqual(p.phase, 'load'); assert.strictEqual(p.who, TS.seat('ags_wh').person);
  as('spx_wh', () => S.removePhoto(t.id, p.id)); assert.strictEqual(t.photos.length, n + 3);
  as('ags_wh', () => S.removePhoto(t.id, p.id)); assert.strictEqual(t.photos.length, n + 2);
  assert.deepStrictEqual(S.PHASES.map((x) => x[0]), ['load', 'depart', 'arrive', 'issue']);
});

/* ----------------------------------------------------------------- e-mails */
console.log('\ne-mails');
/* a truck of both companies, ready to load */
function shared() {
  const t = H.truck('ags_ops', [H.order('ags_ops', { pallets: 4, client: 'Sunrise Trading', bill: 999 })]); H.share('ags_ops', t);
  const q = H.ask('spx_ops', t, H.order('spx_ops', { pallets: 2 })); as('ags_ops', () => S.decide(q.id, 'accept', ''));
  return t;
}
const mails = () => S.get().outbox, last = () => mails()[mails().length - 1];
fresh('nothing is mailed until somebody confirms that the truck has left; then the subject says when', () => {
  let n = mails().length; const t = shared();
  as('ags_ops', () => S.confirmTrip(t.id)); as('ags_wh', () => S.whLoad(t.id, null, '')); assert.strictEqual(mails().length, n, 'planned, confirmed, loaded: no e-mail');
  const left = E.origin(t).depart + 5; as('ags_wh', () => S.depart(t.id, '', left)); assert.strictEqual(mails().length, n + 1);
  const m = last(), d = E.realDate(E.dayOf(left)), two = (x) => String(x).padStart(2, '0'), at = two(d.getMonth() + 1) + '/' + two(d.getDate()) + '/' + d.getFullYear() + ' ' + E.hm(left);
  assert.strictEqual(m.type, 'preload'); assert.strictEqual(m.trip, t.id); assert.strictEqual(m.subject, 'Mid-mile ORD-LAX Departure Time ' + at); assert.strictEqual(E.origin(t).act.depart, left);
  assert.ok(m.body.includes('Departure time: ' + at) && m.body.includes('AGS-1 to AGS-4') && m.body.includes('SPEEDX-1 to SPEEDX-2'), m.body); assert.ok(!/Sunrise|999|\$/.test(m.body + m.subject), m.body);
  assert.ok(['demo.ops@agslogistics.com', 'demo.ops@speedx.io', 'demo.ord.warehouse@agslogistics.com', 'demo.lax.warehouse@agslogistics.com', 'demo.lax.warehouse@speedx.io'].every((x) => m.to.includes(x)), m.to.join()); assert.strictEqual(new Set(m.to).size, m.to.length);
});
fresh('a delay on the road: the same e-mail once more, "(Updated)", to the same people, with the new arrival; before leaving there is none', () => {
  const t = shared(); as('ags_ops', () => S.confirmTrip(t.id)); let n = mails().length;
  as('ags_ops', () => S.reportDelay(t.id, 15, '')); assert.strictEqual(mails().length, n, 'it has not left yet'); as('ags_wh', () => { S.whLoad(t.id, null, ''); S.depart(t.id, ''); });
  const first = last(); S.setMail('preload', { to: ['ags_fin'] }); n = mails().length;
  as('spx_ops', () => S.reportDelay(t.id, 120, 'Traffic')); assert.strictEqual(mails().length, n + 1); let m = last();
  assert.strictEqual(m.type, 'delay'); assert.strictEqual(m.subject, first.subject + ' (Updated)'); assert.deepStrictEqual(m.to, first.to); assert.ok(m.body.includes('Reason: Traffic') && /New ETA LAX: .+ \(was .+\)/.test(m.body), m.body);
  as('ags_ops', () => S.reportDelay(t.id, 30, '')); assert.strictEqual(last().subject, first.subject + ' (Updated)', 'said once, not twice'); assert.ok(last().body.includes('Reason: -')); assert.strictEqual(t.delayMin, 165);
});
fresh('who may say that a truck has left or is late: its office and dock the first, whoever has freight on it the second', () => {
  const t = shared(); as('ags_ops', () => S.confirmTrip(t.id)); const may = (w) => TS.ROLE_ORDER.filter((r) => S.can(r, w, t));
  assert.deepStrictEqual(may('depart'), ['ags_ops', 'ags_wh']); assert.deepStrictEqual(may('delay'), ['ags_ops', 'ags_wh', 'spx_ops', 'spx_wh']);
  as('ags_ops', () => S.depart(t.id, '', E.origin(t).depart + 40)); assert.strictEqual(t.status, 'transit', 'also when nobody ticked "loaded"'); assert.strictEqual(E.loaded(t.cargo[0]), 4); assert.strictEqual(t.delayMin, 40, 'it left 40 minutes late'); assert.ok(!S.get().tasks.some((k) => k.trip === t.id && k.status === 'open' && /wh_stage|wh_load|wh_depart/.test(k.type)));
  assert.deepStrictEqual(may('depart'), []); as('ags_wh', () => S.receive(t.id, '')); assert.deepStrictEqual(may('delay'), []);
});
fresh('type to recipients: groups and addresses can be changed, a type can be switched off, a text can be reset', () => {
  assert.deepStrictEqual(TS.MAILS.filter((m) => S.mailSet(m.id).on).map((m) => m.id), ['preload', 'delay'], 'what is on from the start');
  S.setMail('arrive', { to: ['dest'], on: true }); S.setMailBook('WH_AGS_LAX', 'demo.a@agslogistics.com; demo.b@agslogistics.com');
  const t = H.truck('ags_ops', [H.order('ags_ops', {})]); assert.deepStrictEqual(S.writeMail('arrive', { trip: t }).to, ['demo.a@agslogistics.com', 'demo.b@agslogistics.com']);
  S.setMail('preload', { on: false }); const n = mails().length; as('ags_ops', () => { S.confirmTrip(t.id); S.depart(t.id, ''); }); assert.strictEqual(mails().length, n); as('ags_ops', () => S.receive(t.id, '')); assert.strictEqual(last().type, 'arrive');
  S.setMail('arrive', { subject: 'X {{truck}} {{nope}}' }); assert.strictEqual(S.writeMail('arrive', { trip: t }).subject, 'X ' + t.id + ' {{nope}}');
  S.resetMail('arrive'); assert.ok(!S.mailSet('arrive').changed); assert.deepStrictEqual(S.mailSet('arrive').to, ['dest'], 'a reset is about the text');
});

/* -------------------------------------------------------------- the reader */
console.log('\nplain words');
fresh('a lane line is read: stations, skids, kgs, the contact and the customer; what is not chosen is asked', () => {
  const p = E.parse('Lane LAX to ORD, Alex, 4 skids / 1000 kgs, ready 12/31 Morning / Afternoon / Evening, Client: Sunrise Trading, SPEEDX: BILL / PAY trucker', { co: 'AGS' });
  assert.strictEqual(p.pallets, 4); assert.strictEqual(TS.hubOf(p.from), 'LAX'); assert.strictEqual(TS.hubOf(p.to), 'ORD'); assert.strictEqual(p.client, 'Sunrise Trading'); assert.ok(p.unclear.win && Math.abs(p.weight - 2205) < 3, String(p.weight));
});
fresh('a Chinese sentence: company, pallets and warehouse are read, the missing place is asked for', () => {
  const p = E.parse('今晚 SpeedX 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。', { co: 'SPX' });
  assert.strictEqual(p.owner, 'SPX'); assert.strictEqual(p.pallets, 3); assert.strictEqual(p.day, 0); assert.strictEqual(p.from, 'WH_SPX_ORD'); assert.deepStrictEqual(p.missing, ['to']);
  const q = E.parse('今晚六板货去 CMH，不能堆叠，明早 6 点前送到', { co: 'SPX' }); assert.strictEqual(q.pallets, 6); assert.strictEqual(q.to, 'ST_CMH'); assert.strictEqual(q.stackable, false); assert.strictEqual(q.dueBy, E.at(1, 6, 0));
});
fresh('an order is offered the right truck: the company\'s own first, then the open space of the other one', (st) => {
  const own = S.suggest(S.booking(st.demo.orders.mine))[0], ride = S.suggest(S.booking(st.demo.orders.ride))[0];
  assert.ok(own.own && own.trip.owner === 'AGS'); assert.ok(!ride.own && ride.trip.owner === 'AGS' && ride.level === 'ok');
  assert.ok(!S.suggest(S.booking(st.demo.orders.alone)).some((m) => m.level !== 'no'), 'an order nobody drives');
});

/* ------------------------------------------------------------------- money */
console.log('\nmoney');
fresh('the bill: raised by the truck\'s company, confirmed by the rider, settled; it counts what was loaded', () => {
  TS.playScene('the whole way, SpeedX truck'); const t = S.get().trips[S.get().trips.length - 1];
  assert.strictEqual(S.bill(t.id).status, 'settled'); assert.strictEqual(S.fee(t).amount, 2 * S.rule().perPallet);
});
fresh('AGS costs, clients and margins never reach SpeedX, nor the docks', () => {
  TS.playScene('the whole way, AGS truck'); const t = S.get().trips[S.get().trips.length - 1];
  ['cost', 'ledger', 'alloc', 'cw'].forEach((k) => ['spx_ops', 'spx_wh', 'ags_wh'].forEach((r) => assert.ok(!S.can(r, k, t), r + ' ' + k)));
  assert.strictEqual(S.cwOf(t).status, 'completed'); assert.ok(S.feed(t.id, 'spx_ops').every((x) => !/内部/.test(x.text) && x.text !== 'Client is in a hurry'), 'an internal note stays inside');
});
fresh('cost allocation: the shares of a truck add up to its cost, by pallets, weight or by hand', () => {
  const t = S.trip('T-5237'); ['pallets', 'weight'].forEach((basis) => { S.setAlloc(t.id, 'AGS', { basis }); const v = S.allocView(t, 'AGS'), sum = v.rows.reduce((n, l) => n + l.cost, 0); assert.ok(v.rows.length === t.cargo.length && Math.abs(sum - t.cost.linehaul) < 0.02, basis + ' ' + sum + ' / ' + t.cost.linehaul); });
});

/* ------------------------------------------------------------------- talk */
console.log('\ntalk');
fresh('a comment at a place, a reply, a nudge: they reach the people of that place', () => {
  const t = S.trip('T-5242'), a = 'stop:' + E.origin(t).loc + ':pickup'; const n = S.unread('ags_wh');
  as('spx_ops', () => S.addComment(t.id, a, 'Door 3')); const c = S.comments(t.id, a, 'ags_wh').slice(-1)[0]; assert.strictEqual(c.text, 'Door 3'); assert.ok(S.unread('ags_wh') > n);
  as('ags_wh', () => S.addComment(t.id, a, 'OK', c.id)); assert.strictEqual(S.comments(t.id, a, 'spx_ops').slice(-1)[0].replies.length, 1);
  const k = S.openTask(t, 'wh_stage'), m = S.unread(k.role); as('spx_ops', () => S.nudge(k.id)); assert.ok(S.unread(k.role) > m);
});
fresh('every scene can be played to its end, and every order and truck in it is in a known state', () => {
  TS.scenes.forEach(([name]) => {
    TS.playScene(name); const st = S.get();
    st.trips.forEach((t) => { assert.ok(TS.STATUS[t.status], name); assert.strictEqual(t.stops.length, 2); E.loadPlan(t); t.cargo.forEach((c) => assert.ok(S.booking(c.booking), name + ' ' + t.id)); });
    st.bookings.forEach((b) => assert.ok(TS.BK_STATUS[S.bookingState(b).status], name));
    st.tasks.forEach((k) => assert.ok(TS.ROLES[k.role], name + ' ' + k.role));
  });
});
ok('the demo is small: at most a handful of trucks and orders, and nobody real in it', () => {
  const st = TS.seed(), text = JSON.stringify(st).replace(/\\n/g, ' ');
  assert.ok(st.trips.length <= 8 && st.bookings.length <= 15); st.bookings.forEach((b) => assert.ok(!b.client || TS.CLIENTS[b.client], 'a customer that is not on the invented list: ' + b.client));
  (text.match(/[\w.]+@[\w.]+\w/g) || []).forEach((m) => assert.ok(/^demo\./.test(m), m));
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', with failures' : ''));
