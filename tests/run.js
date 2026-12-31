/* Checks the rules and the workflow without a browser:  node tests/run.js
   It loads the same files the page loads, builds the demo, and walks the two flows the mockup is for. */
'use strict';
const path = require('path');
const assert = require('assert');
const js = (f) => require(path.join(__dirname, '..', 'assets', 'js', f));
['10-data.js', '20-engine.js', '30-store.js', '40-seed.js'].forEach(js);
require('./full-seed.js');

const TS = globalThis.TS, E = TS.E, S = TS.S;
let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + (e && e.message)); process.exitCode = 1; }
}
const verbose = process.argv.includes('-v');

S.set(TS.fullSeed());
const st = S.get();
/* sit in a seat: a role at a station (ORD unless said otherwise) */
const role = (id, branch) => { st.role = id; st.branch = branch || 'ORD'; };

if (verbose) {
  console.log('\n--- demo trips');
  st.trips.slice().sort((a, b) => a.stops[0].arrive - b.stops[0].arrive).forEach((t) => {
    const lp = E.loadPlan(t), n = S.nextStep(t);
    console.log(`${t.id} ${t.owner} ${TS.STATUS[t.status].label.padEnd(5)} ${E.dt(t.stops[0].arrive)}  used ${lp.used}/${lp.cap} free ${lp.free} res ${lp.reserve}  | ` +
      t.stops.map((s) => `${TS.LOCS[s.loc].code}${s.kind === 'pickup' ? '↑' : s.kind === 'via' ? '~' : '↓'} ${E.dt(s.arrive)}`).join('  ') +
      `  | next: ${n ? TS.seat(n.role, n.branch).label + ' · ' + n.text : '—'}`);
  });
  const seats = [];
  TS.BRANCH_ORDER.forEach((b) => TS.ROLE_ORDER.forEach((r) => { if (TS.seat(r, b).branch || b === 'ORD') seats.push([r, b]); }));
  console.log('\n--- open tasks per seat');
  seats.forEach(([r, b]) => console.log((r + '@' + b).padEnd(12), S.tasksFor(r, 'open', b).map((k) => `${k.trip} ${k.title}`).join(' | ') || '—'));
  console.log('\n--- unread per seat');
  seats.forEach(([r, b]) => console.log((r + '@' + b).padEnd(12), S.unread(r, b), S.notesFor(r, b).filter((n) => !n.read).map((n) => n.text).join(' | ')));
}

console.log('\nrules');
ok('a 53 ft trailer has 26 positions and the demo trip leaves 5 free after 1 reserved', () => {
  const lp = E.loadPlan(S.trip('T-1042'));
  assert.strictEqual(lp.cap, 26); assert.strictEqual(lp.used, 20); assert.strictEqual(lp.reserve, 1); assert.strictEqual(lp.free, 5);
  assert.strictEqual(lp.items.length, 20); assert.strictEqual(lp.slots.length, 6); assert.strictEqual(lp.usedLen, 480);
  assert.strictEqual(lp.slots.filter((s) => s.state === 'reserved').length, 1);
});
ok('stackable pallets share a position, oversize pallets take 1.5', () => {
  assert.strictEqual(E.positionsFor({ pallets: 5, stackable: true }), 3);
  assert.strictEqual(E.positionsFor({ pallets: 2, ptype: 'over' }), 3);
  assert.strictEqual(E.positionsFor({ pallets: 4 }), 4);
});
ok('the freight that leaves last is loaded first', () => {
  const lp = E.loadPlan(S.trip('T-1042'));
  assert.strictEqual(lp.items[0].to, 'ST_CMH'); assert.strictEqual(lp.items[0].x, 0);
  assert.strictEqual(lp.items[19].to, 'ST_IND'); assert.strictEqual(lp.items[19].x, 432); assert.strictEqual(lp.blocks.length, 0);
});
const mk = (cargo, extra) => Object.assign({ vehicle: '53', stops: [{ loc: 'WH_AGS_ORD', kind: 'pickup' }, { loc: 'ST_IND', kind: 'drop' }, { loc: 'ST_CMH', kind: 'drop' }], share: null,
  cargo: cargo.map((c, i) => Object.assign({ id: 'c' + (i + 1), owner: 'AGS', from: 'WH_AGS_ORD', to: 'ST_CMH', weight: 0 }, c)) }, extra);
ok('real sizes: euro pallets stand three across, oversize pallets take a 72 in row, 26 standard pallets fill a 53', () => {
  const eur = E.loadPlan(mk([{ pallets: 6, ptype: 'eur' }]));
  assert.strictEqual(eur.rows.filter((r) => r.items.length).length, 2); assert.strictEqual(eur.rows[0].items.length, 3); assert.strictEqual(eur.used, 4);
  const over = E.loadPlan(mk([{ pallets: 2, ptype: 'over' }]));
  assert.strictEqual(over.usedLen, 72); assert.strictEqual(over.used, 3); assert.strictEqual(over.freeAll, 22);
  const full = E.loadPlan(mk([{ pallets: 26 }]));
  assert.strictEqual(full.freeAll, 0); assert.strictEqual(full.overflow, 0);
  const more = E.loadPlan(mk([{ pallets: 27 }]));
  assert.strictEqual(more.overflow, 1); assert.ok(more.items[26].out);
  assert.strictEqual(E.loadPlan(mk([{ pallets: 12 }], { vehicle: '26' })).freeAll, 0);
});
ok('a mixed load: every pallet is inside the trailer and none overlap', () => {
  const lp = E.loadPlan(mk([{ pallets: 5 }, { pallets: 3, ptype: 'sq', to: 'ST_IND' }, { pallets: 4, ptype: 'eur', to: 'ST_IND' }, { pallets: 2, ptype: 'over' }, { pallets: 7, stackable: true }]));
  const all = lp.items.concat(lp.slots);
  all.forEach((a) => assert.ok(a.x >= 0 && a.y >= -1e-6 && a.x + a.l <= lp.len + 1e-6 && a.y + a.w <= lp.wid + 1e-6, JSON.stringify(a)));
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    const hit = a.x < b.x + b.l - 1e-6 && b.x < a.x + a.l - 1e-6 && a.y < b.y + b.w - 1e-6 && b.y < a.y + a.w - 1e-6;
    assert.ok(!hit, 'overlap ' + JSON.stringify([a, b]));
  }));
  assert.strictEqual(lp.items.reduce((n, it) => n + it.levels, 0), 21);
});
ok('stacking is refused when two layers are taller than the trailer', () => {
  assert.strictEqual(E.positionsFor({ pallets: 4, stackable: true, h: 60 }), 4);
  assert.strictEqual(E.positionsFor({ pallets: 4, stackable: true, h: 50 }), 2);
  assert.strictEqual(E.loadPlan(mk([{ pallets: 4, stackable: true, h: 60 }])).stackDenied.length, 1);
});
ok('dragging: a line moves among the lines of its dock, and a refusal says why', () => {
  const t = JSON.parse(JSON.stringify(S.trip('T-1039')));          // AGS dock first, SpeedX dock second
  const ids = E.loadPlan(t).groups.map((g) => g.cargo.id), spx = t.cargo.filter((c) => c.owner === 'SPX')[0].id;
  assert.strictEqual(ids[ids.length - 1], spx);
  const no = E.reorder(t, spx, 0); assert.strictEqual(no.ok, false); assert.ok(/车尾/.test(no.why), no.why);
  const no2 = E.reorder(t, ids[0], 3); assert.strictEqual(no2.ok, false); assert.ok(/车头/.test(no2.why), no2.why);
  const yes = E.reorder(t, ids[0], 2); assert.ok(yes.ok); assert.strictEqual(yes.order[2], ids[0]);
  E.applyOrder(t, yes.order);
  const lp = E.loadPlan(t);
  assert.deepStrictEqual(lp.groups.map((g) => g.cargo.id), yes.order); assert.ok(lp.blocks.length > 0);
  assert.ok(E.reorder(t, ids[0], 2).same);
});
/* ---- placing pallets by hand */
const places = (lp) => Object.fromEntries(lp.items.filter((i) => !i.out).map((i) => [i.key, { x: Math.round(i.x * 10) / 10, y: Math.round(i.y * 10) / 10, r: i.r ? 1 : 0 }]));
const tidy = (lp) => {                                              // nothing overlaps, nothing sticks out
  const all = lp.items.filter((i) => !i.out).concat(lp.slots), T = 0.31;
  all.forEach((a) => assert.ok(a.x >= -T && a.y >= -T && a.x + a.l <= lp.len + T && a.y + a.w <= lp.wid + T, 'outside ' + JSON.stringify(a)));
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!(a.x < b.x + b.l - T && b.x < a.x + a.l - T && a.y < b.y + b.w - T && b.y < a.y + a.w - T), 'overlap ' + JSON.stringify([a, b]))));
};
const copy = (id) => JSON.parse(JSON.stringify(S.trip(id)));
ok('by hand: taking over the automatic plan of every trip changes no figure', () => {
  st.trips.forEach((t0) => {
    const t = JSON.parse(JSON.stringify(t0)), a = E.loadPlan(t); t.layout = places(a);
    const b = E.loadPlan(t); tidy(b);
    assert.deepStrictEqual([b.used, b.free, b.freeAll, b.overflow, b.weight, b.items.length], [a.used, a.free, a.freeAll, a.overflow, a.weight, a.items.length], t.id);
  });
});
ok('by hand: a pallet lands on the closest free place, or changes places with the one under it', () => {
  const t = copy('T-1042'), lp = E.loadPlan(t), first = lp.items[0];
  const land = E.landing(lp, 'c1#0', 590, 50); assert.ok(land && !land.swap && land.x > 500, JSON.stringify(land));
  E.arrange(t, E.moved(t, lp, 'c1#0', land));
  const after = E.loadPlan(t); tidy(after); assert.ok(after.hand); assert.strictEqual(after.freeAll, lp.freeAll); assert.ok(after.blocks.length > 0, 'the CMH pallet at the doors is in the way of IND');
  const target = after.items.find((i) => i.key === 'c4#0'), me = after.items.find((i) => i.key === 'c1#2');
  const sw = E.landing(after, 'c1#2', target.x + 3, target.y - 2); assert.strictEqual(sw.swap, 'c4#0');
  E.arrange(t, E.moved(t, after, 'c1#2', sw));
  const last = E.loadPlan(t); tidy(last);
  assert.ok(Math.abs(last.items.find((i) => i.key === 'c4#0').x - me.x) < 0.2 && Math.abs(last.items.find((i) => i.key === 'c1#2').x - target.x) < 0.2);
  assert.strictEqual(first.x, 0, 'the plan it started from is not touched');
  assert.strictEqual(E.landing(E.loadPlan(mk([{ pallets: 26 }])), 'c1#0', 0, 500).swap !== undefined, true);
});
ok('by hand: turning pallets makes room, 30 standard pallets instead of 26, and an undo brings everything back', () => {
  const t = mk([{ pallets: 20 }]), was = E.arrangement(t), pic = E.picture(E.loadPlan(t));
  assert.strictEqual(E.loadPlan(t).freeAll, 6);
  E.arrange(t, E.turned(t, 'c1#0')); let lp = E.loadPlan(t); tidy(lp); assert.ok(lp.items[0].r); assert.strictEqual(lp.items.filter((i) => i.r).length, 1);
  E.arrange(t, E.turnedLine(t, 'c1')); lp = E.loadPlan(t); tidy(lp); assert.ok(lp.items.every((i) => i.r)); assert.strictEqual(lp.freeAll, 8);
  E.arrange(t, was); assert.strictEqual(E.picture(E.loadPlan(t)), pic); assert.ok(!E.loadPlan(t).hand);
  const all = mk([{ pallets: 26 }]); E.arrange(all, E.turnedLine(all, 'c1')); all.cargo[0].pallets = 29; lp = E.loadPlan(all); tidy(lp); assert.strictEqual(lp.overflow, 0);
});
ok('by hand: gaps can be closed up, and freight added later finds its own place', () => {
  const t = mk([{ pallets: 6 }, { pallets: 4, to: 'ST_IND' }]); let lp = E.loadPlan(t); const free = lp.freeAll;
  const lay = places(lp); lay['c2#3'].x = 300; lay['c2#2'].x = 212; t.layout = lay;
  lp = E.loadPlan(t); tidy(lp); assert.ok(lp.freeAll < free);
  const c = E.closedUp(t); assert.ok(c && c.gain > 0); E.arrange(t, c.arrangement); assert.strictEqual(E.loadPlan(t).freeAll, free); assert.strictEqual(E.closedUp(t), null);
  t.cargo.push(Object.assign({}, t.cargo[1], { id: 'c3', pallets: 3 }));
  lp = E.loadPlan(t); tidy(lp); assert.strictEqual(lp.freeAll, free - 3); assert.strictEqual(lp.overflow, 0); assert.strictEqual(lp.blocks.length, 0, 'the added IND freight does not stand in the way');
  t.cargo.push(Object.assign({}, t.cargo[0], { id: 'c4', pallets: 20 })); assert.ok(E.loadPlan(t).overflow > 0);
});
ok('the two ORD warehouses are a few miles apart', () => {
  const mi = E.miles('WH_AGS_ORD', 'WH_SPX_ORD');
  assert.ok(mi >= 3 && mi <= 6, 'got ' + mi);
});

console.log('\nmatching');
const base = { owner: 'SPX', pallets: 3, from: 'WH_SPX_ORD', to: 'ST_IND' };
ok('3 SpeedX pallets to IND fit the AGS truck: 可申请, 2 positions left', () => {
  const ev = E.evaluate(S.trip('T-1042'), base, { now: st.clock });
  assert.strictEqual(ev.level, 'ok', ev.reasons.filter((r) => r.lv !== 'ok').map((r) => r.text).join(' / '));
  assert.strictEqual(ev.leftOpen, 2); assert.strictEqual(ev.plan.addPickup, true); assert.strictEqual(ev.plan.addDrop, false);
  assert.strictEqual(ev.lp.proposedPos, 3);
});
ok('6 pallets to CMH need a person: more than the open space, and they block the IND freight', () => {
  const ev = E.evaluate(S.trip('T-1042'), Object.assign({}, base, { pallets: 6, to: 'ST_CMH' }), { now: st.clock });
  assert.strictEqual(ev.level, 'review');
  const keys = ev.reasons.filter((r) => r.lv === 'review').map((r) => r.k);
  assert.ok(keys.includes('space') && keys.includes('order'), keys.join());
});
ok('8 pallets do not fit; DTW is not on the way; freight ready after departure clashes', () => {
  assert.strictEqual(E.evaluate(S.trip('T-1042'), Object.assign({}, base, { pallets: 8 }), {}).level, 'no');
  assert.strictEqual(E.evaluate(S.trip('T-1042'), Object.assign({}, base, { to: 'ST_DTW' }), {}).level, 'no');
  assert.strictEqual(E.evaluate(S.trip('T-1042'), Object.assign({}, base, { readyAt: E.at(0, 21, 30) }), {}).level, 'no');
});
ok('a station near the route (CVG) is possible but needs confirming', () => {
  const ev = E.evaluate(S.trip('T-1042'), Object.assign({}, base, { to: 'ST_CVG' }), {});
  assert.strictEqual(ev.level, 'review'); assert.strictEqual(ev.plan.addDrop, true);
});

console.log('\nplain words');
ok('the sentence from the brief: company, pallets and warehouse are read, the station is asked for', () => {
  const p = E.parse('今晚 SpeedS 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。', { co: 'SPX' });
  assert.strictEqual(p.owner, 'SPX'); assert.strictEqual(p.pallets, 3); assert.strictEqual(p.day, 0); assert.strictEqual(p.from, 'WH_SPX_ORD');
  assert.strictEqual(p.to, null); assert.deepStrictEqual(p.missing, ['to']); assert.ok(p.unclear.to);
});
ok('a complete sentence finds the AGS truck', () => {
  const p = E.parse('今晚 SpeedX 有 3 板货，从 ORD 仓出发送到 IND 站，看看能不能搭现有的车', { co: 'SPX' });
  assert.strictEqual(p.to, 'ST_IND'); assert.strictEqual(p.missing.length, 0);
  const m = E.match(S.visibleTrips('spx_ops'), E.reqFromParsed(p), { now: st.clock });
  assert.strictEqual(m[0].trip.id, 'T-1042'); assert.strictEqual(m[0].level, 'ok');
});
ok('Chinese numerals, a deadline and "cannot stack" are understood', () => {
  const p = E.parse('今晚六板货去 CMH，不能堆叠，明早 6 点前送到', { co: 'SPX' });
  assert.strictEqual(p.pallets, 6); assert.strictEqual(p.to, 'ST_CMH'); assert.strictEqual(p.stackable, false); assert.strictEqual(p.dueBy, E.at(1, 6, 0));
});
ok('the reverse direction: AGS freight finds the SpeedX truck to STL', () => {
  const p = E.parse('AGS 今晚有 4 板货，从 ORD 仓送到 STL 站，能搭 SpeedX 的车吗', { co: 'AGS' });
  assert.strictEqual(p.owner, 'AGS'); assert.strictEqual(p.to, 'ST_STL');
  const m = E.match(S.visibleTrips('ags_ops'), E.reqFromParsed(p), { now: st.clock });
  assert.strictEqual(m[0].trip.id, 'T-2017'); assert.strictEqual(m[0].level, 'ok');
});

console.log('\nwho sees what');
ok('SpeedX does not see AGS trips that are not published, and the other way round', () => {
  const spx = S.visibleTrips('spx_ops').map((t) => t.id), ags = S.visibleTrips('ags_ops').map((t) => t.id);
  assert.ok(!spx.includes('T-1043') && !spx.includes('T-1044') && !spx.includes('T-1046'), spx.join());
  assert.ok(spx.includes('T-1042') && spx.includes('T-1039') && spx.includes('T-1035'));
  assert.ok(!ags.includes('T-2019') && ags.includes('T-2017') && ags.includes('T-2016'), ags.join());
});
ok('a warehouse only sees trips that stop at its dock; the driver only sees confirmed trips', () => {
  const wh = S.visibleTrips('spx_wh').map((t) => t.id), dr = S.visibleTrips('driver').map((t) => t.id);
  assert.ok(!wh.includes('T-1046') && wh.includes('T-2016') && wh.includes('T-1039'), wh.join());
  assert.ok(!dr.includes('T-1042') && dr.includes('T-2016') && dr.includes('T-1046'), dr.join());
});

ok('a waiting booking is offered the right truck: the company\'s own first, otherwise the other company\'s open space', () => {
  const by = (ref) => st.bookings.filter((b) => b.ref === ref && S.bookingState(b).status === 'open')[0];
  const lax = S.suggest(by('695-20418909'), 'ags_ops')[0];
  assert.strictEqual(lax.trip.id, 'T-1048'); assert.ok(lax.own);
  const spx = S.suggest(by('SPX-B88290'), 'spx_ops')[0];
  assert.strictEqual(spx.trip.id, 'T-1048'); assert.ok(!spx.own);
  const fromLax = S.suggest(by('618-20977429'), 'ags_ops');
  assert.ok(fromLax.every((m) => m.trip.branch === 'LAX'), fromLax.map((m) => m.trip.id).join());
});

console.log('\nflow 1: AGS truck, SpeedX rides');
ok('SpeedX submits, the trip waits for AGS, AGS gets a task and a notification', () => {
  role('spx_ops');
  const q = S.submitRequest('T-1042', Object.assign({ ref: 'SPX-B88271', desc: '末端派送包裹', weight: 2400 }, base));
  assert.strictEqual(S.trip('T-1042').status, 'pending'); assert.strictEqual(q.level, 'ok');
  assert.ok(S.tasksFor('ags_ops').some((k) => k.type === 'approve_request' && k.trip === 'T-1042'));
  assert.ok(S.notesFor('ags_ops')[0].text.includes('T-1042'));
  assert.strictEqual(S.nextStep(S.trip('T-1042')).role, 'ags_ops');
});
ok('AGS accepts: the route gains a pickup, both warehouses and the driver get tasks', () => {
  role('ags_ops');
  S.decide(S.activeReq('T-1042').id, 'accept', '');
  const t = S.trip('T-1042');
  assert.strictEqual(t.status, 'confirmed'); assert.strictEqual(t.stops.length, 4); assert.strictEqual(t.stops[1].loc, 'WH_SPX_ORD');
  assert.strictEqual(E.loadPlan(t).used, 23);
  ['ags_wh', 'spx_wh'].forEach((r) => assert.strictEqual(S.tasksFor(r).filter((k) => k.trip === 'T-1042').length, 2, r));
  assert.ok(S.tasksFor('driver').some((k) => k.trip === 'T-1042'));
  assert.ok(S.notesFor('spx_ops')[0].text.includes('接受'));
});
ok('the truck cannot leave a dock before the warehouse confirms loading', () => {
  role('driver'); S.driverAck(S.tasksFor('driver').filter((k) => k.trip === 'T-1042')[0].id);
  role('ags_wh'); S.whStage(S.tasksFor('ags_wh').filter((k) => k.trip === 'T-1042' && k.type === 'wh_stage')[0].id);
  assert.strictEqual(S.trip('T-1042').status, 'loading');
  role('driver'); S.driverStep('T-1042');
  assert.strictEqual(S.driverStep('T-1042').blocked, true);
  role('ags_wh'); S.whLoad(S.tasksFor('ags_wh').filter((k) => k.trip === 'T-1042' && k.type === 'wh_load')[0].id, {});
  role('driver'); assert.ok(S.driverStep('T-1042').ok);
});
ok('to the end of the line: on the road, delivered, a bill to raise and a file to push', () => {
  role('spx_wh');
  S.whStage(S.tasksFor('spx_wh').filter((k) => k.trip === 'T-1042' && k.type === 'wh_stage')[0].id);
  S.whLoad(S.tasksFor('spx_wh').filter((k) => k.trip === 'T-1042' && k.type === 'wh_load')[0].id, {});
  role('driver'); S.driverStep('T-1042'); S.driverStep('T-1042');
  assert.strictEqual(S.trip('T-1042').status, 'transit');
  for (let i = 0; i < 4; i++) S.driverStep('T-1042');
  assert.strictEqual(S.trip('T-1042').status, 'done');
  assert.ok(S.tasksFor('ags_fin').some((k) => k.type === 'issue_bill' && k.trip === 'T-1042'));
  assert.ok(S.tasksFor('ags_fin').some((k) => k.type === 'cw_push' && k.trip === 'T-1042'));
  const fee = S.fee(S.trip('T-1042'));
  assert.strictEqual(fee.amount, 3 * 45 + 35); assert.strictEqual(fee.rider, 'SPX');
});
ok('bill: AGS raises it, SpeedX confirms, AGS settles; the file is pushed and keeps its number', () => {
  role('ags_fin'); S.issueBill('T-1042');
  role('spx_ops'); S.confirmBill('T-1042');
  role('ags_fin'); S.settleBill('T-1042');
  assert.strictEqual(S.bill('T-1042').status, 'settled');
  const r1 = S.cwPush('T-1042'); assert.ok(r1.ok && r1.first && /^S00\d+$/.test(r1.shipmentNo), JSON.stringify(r1));
  const cw = S.cwOf(S.trip('T-1042')); cw.lines[0].amount = 1500; S.cwSave('T-1042', { lines: cw.lines });
  assert.strictEqual(S.cwOf(S.trip('T-1042')).status, 'stale');
  const r2 = S.cwPush('T-1042'); assert.ok(r2.ok && !r2.first); assert.strictEqual(r2.shipmentNo, r1.shipmentNo);
});
ok('a file with a missing code or amount is not pushed', () => {
  role('ags_fin');
  const cw = S.cwOf(S.trip('T-1039')); cw.lines[0].org = ''; cw.lines[0].amount = 0; S.cwSave('T-1039', { lines: cw.lines });
  const r = S.cwPush('T-1039'); assert.strictEqual(r.ok, false); assert.strictEqual(r.missing.length, 2);
});

console.log('\nflow 2: SpeedX truck, AGS rides');
ok('AGS asks for 4 positions to STL, SpeedX asks for a change, AGS resubmits, SpeedX accepts', () => {
  role('ags_ops');
  const q = S.submitRequest('T-2017', { ref: '160-55208247', desc: '3C 配件', pallets: 4, weight: 3100, from: 'WH_AGS_ORD', to: 'ST_STL' });
  role('spx_ops'); S.decide(q.id, 'changes', '请把板数控制在 3 板以内');
  assert.strictEqual(S.nextStep(S.trip('T-2017')).role, 'ags_ops');
  role('ags_ops'); S.reviseRequest(q.id, Object.assign({}, q.cargo, { pallets: 3 }));
  role('spx_ops'); S.decide(q.id, 'accept', '');
  const t = S.trip('T-2017');
  assert.strictEqual(t.status, 'confirmed'); assert.strictEqual(E.riders(t)[0].pallets, 3); assert.strictEqual(t.stops[1].loc, 'WH_AGS_ORD');
  assert.strictEqual(S.fee(t).payee, 'SPX');
});

console.log('\nstation to station');
const LANE = 'Lane LAX to ORD ,, Alex  4 skids/ 1000 kgs  ready ' + E.md(1) + '  Morning / afternoon / Evening  , Client : Sunrise   SPEEDX : BILL / PAY trucker';
ok('a lane line is read: stations, skids, kgs, the day, the contact and the customer; what is not chosen is asked', () => {
  const p = E.parse(LANE, { co: 'AGS', branch: 'LAX' });
  assert.strictEqual(p.owner, 'AGS'); assert.strictEqual(p.pallets, 4); assert.strictEqual(p.weight, 2205);
  assert.strictEqual(p.from, 'WH_AGS_LAX'); assert.strictEqual(p.to, 'WH_AGS_ORD'); assert.strictEqual(p.day, 1);
  assert.strictEqual(p.contact, 'Alex'); assert.strictEqual(p.client, 'Sunrise');
  assert.ok(p.unclear.win && p.unclear.settle); assert.strictEqual(p.settle, null); assert.strictEqual(p.missing.length, 0);
});
ok('the same line with one window and one way to pay needs no question', () => {
  const p = E.parse('Lane LAX to ORD, 4 skids / 1000 kgs, ready ' + E.md(1) + ' Morning, Client: Sunrise Trading, SPEEDX: PAY trucker 900', { co: 'AGS', branch: 'LAX' });
  assert.strictEqual(p.win, 'am'); assert.strictEqual(p.readyAt, E.at(1, 8, 0)); assert.strictEqual(p.settle, 'pay'); assert.strictEqual(p.pay, 900);
  assert.ok(!p.unclear.win && !p.unclear.settle);
});
ok('each station sees its own trips: LAX does not get the Midwest runs, ORD sees what is coming its way', () => {
  const lax = S.visibleTrips('ags_ops', 'LAX').map((t) => t.id), ord = S.visibleTrips('ags_ops', 'ORD').map((t) => t.id);
  assert.deepStrictEqual(lax.slice().sort(), ['T-1045', 'T-1048', 'T-2014', 'T-2021']);
  assert.ok(ord.includes('T-2014') && ord.includes('T-2021') && !ord.includes('T-1045') && !ord.includes('T-2015'), ord.join());
  assert.strictEqual(S.visibleTrips('spx_ops', 'ATL').length, 0);
  assert.strictEqual(E.dirFor(S.trip('T-2021'), 'ORD'), 'in'); assert.strictEqual(E.dirFor(S.trip('T-2021'), 'LAX'), 'out');
});
ok('only the office where the freight starts can ask for the space', () => {
  role('ags_ops', 'ORD'); assert.strictEqual(S.can('ags_ops', 'apply', S.trip('T-2021')), false);
  role('ags_ops', 'LAX'); assert.strictEqual(S.can('ags_ops', 'apply', S.trip('T-2021')), true);
  role('spx_ops', 'ORD'); assert.strictEqual(S.can('spx_ops', 'decide', S.trip('T-2021')), false);
  assert.strictEqual(S.can('spx_ops', 'publish', S.trip('T-2019')), true);
});
let laneReq;
ok('the lane request finds the SpeedX truck out of LAX: 可申请, with a pickup at AGS LAX and a drop at AGS ORD', () => {
  role('ags_ops', 'LAX');
  const p = E.parse(LANE, { co: 'AGS', branch: 'LAX' });
  laneReq = Object.assign(E.reqFromParsed(p), { win: 'am', readyAt: E.at(1, 8, 0), settle: 'pay', quote: 900, client: 'Sunrise Trading', bill: 1400 });
  const m = E.match(S.visibleTrips('ags_ops', 'LAX'), laneReq, { now: st.clock });
  assert.strictEqual(m[0].trip.id, 'T-2021'); assert.strictEqual(m[0].level, 'ok', m[0].ev.reasons.filter((r) => r.lv !== 'ok').map((r) => r.text).join(' / '));
  assert.ok(m[0].ev.plan.addPickup && m[0].ev.plan.addDrop);
  assert.ok(!m.some((x) => x.trip.id === 'T-1042'), 'a truck that loads at ORD is not offered to LAX freight');
});
ok('picking Evening instead: the freight is ready after the truck has left', () => {
  const ev = E.evaluate(S.trip('T-2021'), Object.assign({}, laneReq, { readyAt: E.at(1, 17, 0) }), {});
  assert.strictEqual(ev.level, 'no'); assert.ok(ev.reasons.some((r) => r.k === 'ready' && r.lv === 'no'));
});
ok('AGS LAX asks, SpeedX LAX accepts: docks at both ends, both ORD offices and the driver are brought in', () => {
  role('ags_ops', 'LAX');
  const q = S.submitRequest('T-2021', Object.assign({ ref: '618-20977418', desc: '电商小包', contact: 'Alex', note: '4 skids / 1000 kgs' }, laneReq));
  assert.strictEqual(q.branch, 'LAX');
  assert.ok(S.tasksFor('spx_ops', 'open', 'LAX').some((k) => k.type === 'approve_request'));
  assert.ok(!S.tasksFor('spx_ops', 'open', 'ORD').some((k) => k.type === 'approve_request'));
  role('spx_ops', 'LAX'); S.decide(q.id, 'accept', '');
  const t = S.trip('T-2021');
  assert.deepStrictEqual(t.stops.map((s) => s.loc), ['WH_SPX_LAX', 'WH_AGS_LAX', 'WH_AGS_ORD', 'WH_SPX_ORD']);
  assert.strictEqual(E.loadPlan(t).blocks.length, 0);
  const types = (r, b) => S.tasksFor(r, 'open', b).filter((k) => k.trip === 'T-2021').map((k) => k.type).sort().join();
  assert.strictEqual(types('spx_wh', 'LAX'), 'wh_load,wh_stage'); assert.strictEqual(types('ags_wh', 'LAX'), 'wh_load,wh_stage');
  assert.strictEqual(types('ags_wh', 'ORD'), 'wh_receive'); assert.strictEqual(types('spx_wh', 'ORD'), 'wh_receive');
  assert.strictEqual(types('ags_wh', 'JFK'), '');
  ['ags_ops', 'spx_ops', 'ags_wh', 'spx_wh'].forEach((r) => assert.ok(S.notesFor(r, 'ORD').some((n) => n.trip === 'T-2021' && /准备收货/.test(n.text)), r));
  assert.ok(S.notesFor('ags_ops', 'LAX').some((n) => n.trip === 'T-2021' && /接受/.test(n.text)));
  assert.ok(!S.notesFor('ags_ops', 'JFK').some((n) => n.trip === 'T-2021'));
});
ok('the customer and what the customer pays never reach SpeedX, the docks or the driver', () => {
  const c = S.trip('T-2021').cargo.filter((x) => x.owner === 'AGS')[0];
  assert.strictEqual(c.client, 'Sunrise Trading'); assert.strictEqual(c.bill, 1400);
  ['spx_ops', 'spx_wh', 'ags_wh', 'driver'].forEach((r) => {
    const v = S.cargoView(r, c);
    assert.ok(!('client' in v) && !('bill' in v), r);
  });
  assert.strictEqual(S.cargoView('spx_ops', c).quote, 900); assert.ok(!('quote' in S.cargoView('driver', c)));
  assert.strictEqual(S.cargoView('ags_ops', c).client, 'Sunrise Trading'); assert.strictEqual(S.cargoView('ags_fin', c).bill, 1400);
  const q = S.reqsOf('T-2021')[0];
  assert.ok(!('client' in S.reqView('spx_ops', q).cargo)); assert.strictEqual(S.reqView('ags_ops', q).cargo.client, 'Sunrise Trading');
});
ok('across the country: loaded at both LAX docks, days on the road, the truck is not finished until ORD has received', () => {
  role('driver'); S.driverAck(S.tasksFor('driver').filter((k) => k.trip === 'T-2021')[0].id);
  const done = (r, b, type, arg) => { role(r, b); const k = S.tasksFor(r, 'open', b).filter((x) => x.trip === 'T-2021' && x.type === type)[0]; return S[arg](k.id, {}); };
  done('spx_wh', 'LAX', 'wh_stage', 'whStage'); role('driver'); S.driverStep('T-2021');
  done('spx_wh', 'LAX', 'wh_load', 'whLoad'); role('driver'); S.driverStep('T-2021'); S.driverStep('T-2021');
  done('ags_wh', 'LAX', 'wh_stage', 'whStage'); done('ags_wh', 'LAX', 'wh_load', 'whLoad');
  role('driver'); S.driverStep('T-2021');
  const t = S.trip('T-2021');
  assert.strictEqual(t.status, 'transit');
  assert.ok(t.stops[2].arrive - t.stops[1].depart > 2 * 1440, 'LAX to ORD takes more than two days with rests');
  S.driverStep('T-2021');                                               // arrives AGS ORD
  assert.strictEqual(S.driverStep('T-2021').blocked, true);             // waits for the dock
  role('ags_wh', 'ORD'); S.whReceive(S.tasksFor('ags_wh', 'open', 'ORD').filter((k) => k.trip === 'T-2021')[0].id, '');
  role('driver'); assert.ok(S.driverStep('T-2021').ok); S.driverStep('T-2021');
  assert.strictEqual(S.driverStep('T-2021').blocked, true);
  role('spx_wh', 'ORD'); S.whReceive(S.tasksFor('spx_wh', 'open', 'ORD').filter((k) => k.trip === 'T-2021')[0].id, '');
  role('driver'); S.driverStep('T-2021');
  assert.strictEqual(S.trip('T-2021').status, 'done');
  assert.ok(S.tasksFor('spx_ops', 'open', 'LAX').some((k) => k.type === 'issue_bill' && k.trip === 'T-2021'));
});
ok('PAY trucker: the agreed amount goes to the trucking company, and the AGS file says so', () => {
  const fee = S.fee(S.trip('T-2021'));
  assert.strictEqual(fee.amount, 900); assert.strictEqual(fee.settle, 'pay'); assert.ok(fee.quoted); assert.strictEqual(fee.carrier, 'Pacific Coast Linehaul');
  const cw = S.cwDefault(S.trip('T-2021'));
  assert.strictEqual(cw.branch, 'LAX');
  const frt = cw.lines.filter((l) => l.code === 'FRT')[0], lhl = cw.lines.filter((l) => l.code === 'LHL')[0];
  assert.strictEqual(frt.kind, 'rev'); assert.strictEqual(frt.amount, 1400); assert.strictEqual(frt.org, 'SUNRTRLAX');
  assert.strictEqual(lhl.kind, 'cost'); assert.strictEqual(lhl.amount, 900); assert.strictEqual(lhl.org, 'PACCLHLAX');
  assert.ok(!cw.lines.some((l) => l.code === 'SHR'));
  role('spx_ops', 'LAX'); S.issueBill('T-2021'); S.billNote('T-2021', '请直接付 Pacific Coast Linehaul');
  assert.strictEqual(S.bill('T-2021').mode, 'pay'); assert.strictEqual(S.bill('T-2021').notes.length, 1);
  assert.strictEqual(S.nextStep(S.trip('T-2021')).role, 'ags_fin');
});
ok('a step on the way: the AGS truck ORD → DEN → LAX also calls at SpeedX ORD and SpeedX LAX', () => {
  const t0 = S.trip('T-1048');
  assert.deepStrictEqual(t0.stops.map((s) => s.kind), ['pickup', 'via', 'drop']);
  role('spx_ops', 'ORD');
  const req = { owner: 'SPX', pallets: 5, weight: 4000, from: 'WH_SPX_ORD', to: 'WH_SPX_LAX' };
  const ev = E.evaluate(t0, req, { now: st.clock });
  assert.strictEqual(ev.level, 'ok', ev.reasons.filter((r) => r.lv !== 'ok').map((r) => r.text).join(' / '));
  const q = S.submitRequest('T-1048', Object.assign({ ref: 'SPX-B88290', desc: '末端派送包裹' }, req));
  role('ags_ops', 'ORD'); S.decide(q.id, 'accept', '');
  const t = S.trip('T-1048');
  assert.deepStrictEqual(t.stops.map((s) => TS.LOCS[s.loc].code + ':' + s.kind), ['ORD:pickup', 'ORD:pickup', 'DEN:via', 'LAX:drop', 'LAX:drop']);
  assert.strictEqual(t.stops[3].loc, 'WH_SPX_LAX'); assert.strictEqual(E.loadPlan(t).blocks.length, 0);
  assert.ok(S.tasksFor('spx_wh', 'open', 'LAX').some((k) => k.trip === 'T-1048' && k.type === 'wh_receive'));
  assert.ok(S.visibleTrips('spx_ops', 'LAX').some((x) => x.id === 'T-1048'));
});
ok('a trip can be entered step by step, and its home station is where it starts', () => {
  role('ags_ops', 'JFK');
  const t = S.createTrip({ owner: 'AGS', startAt: E.at(1, 9, 0), vehicle: '26',
    stops: [{ loc: 'WH_AGS_JFK', kind: 'pickup' }, { loc: 'WH_SPX_JFK', kind: 'pickup' }, { loc: 'ST_PHL', kind: 'drop' }, { loc: 'ST_BOS', kind: 'drop' }],
    cargo: [{ ref: 'X', pallets: 3, to: 'ST_PHL' }, { ref: 'Y', pallets: 2, from: 'WH_SPX_JFK', to: 'ST_BOS' }] }, 'ready');
  assert.strictEqual(t.id.slice(2), t.cargo[0].booking.slice(2), 'the truck has the number of its first booking'); assert.strictEqual(t.branch, 'JFK'); assert.strictEqual(t.cargo[1].from, 'WH_SPX_JFK');
  assert.strictEqual(S.nextStep(t).branch, 'JFK'); assert.ok(S.tasksFor('ags_ops', 'open', 'JFK').some((k) => k.trip === t.id));
  assert.ok(!S.tasksFor('ags_ops', 'open', 'ORD').some((k) => k.trip === t.id));
});
ok('an internal note stays inside the company; a nudge reaches the seat that holds the task', () => {
  role('ags_ops', 'LAX'); S.message('T-2014', '内部：到货后先别通知客户', { internal: true });
  const seen = (r) => S.feed('T-2014', r).some((a) => /先别通知客户/.test(a.text));
  assert.ok(seen('ags_ops') && seen('ags_fin')); assert.ok(!seen('spx_ops') && !seen('ags_wh') && !seen('driver'));
  const k = S.tasksFor('ags_wh', 'open', 'ORD').filter((x) => x.trip === 'T-2014')[0];
  role('ags_ops', 'ORD'); S.nudge(k.id);
  assert.ok(S.notesFor('ags_wh', 'ORD').some((n) => n.trip === 'T-2014' && /提醒你/.test(n.text)));
  assert.ok(!S.notesFor('ags_wh', 'LAX').some((n) => /提醒你/.test(n.text)));
});

console.log('\nbookings');
ok('every line on every truck is a booking, and a booking belongs to the company that owns the freight', () => {
  st.trips.forEach((t) => t.cargo.forEach((c) => { const b = S.booking(c.booking); assert.ok(b, t.id + ' ' + c.id); assert.strictEqual(b.co, c.owner); }));
  role('spx_ops', 'ORD');
  assert.ok(S.bookingsFor('spx_ops').every((b) => b.co === 'SPX')); assert.ok(S.bookingsFor('spx_ops').some((b) => b.ref === 'SPX-B88290'));
  assert.strictEqual(S.bookingsFor('ags_wh', 'ORD').length, 0); assert.strictEqual(S.bookingsFor('driver').length, 0);
  assert.ok(S.bookingsFor('ags_ops', 'ORD').some((b) => b.ref === '618-20977429'), 'ORD sees what is coming from LAX');
  assert.ok(!S.bookingsFor('ags_ops', 'JFK').some((b) => b.ref === '618-20977429'));
});
ok('one click puts a booking on the company\'s own truck; a stop is added when the truck did not call there', () => {
  role('ags_ops', 'ORD');
  const b1 = S.createBooking({ ref: 'A1', pallets: 3, from: 'WH_AGS_ORD', to: 'ST_DTW', day: 0 }, { src: 'ai', raw: '3 板去 DTW' });
  assert.strictEqual(S.bookingState(b1).status, 'open'); assert.strictEqual(b1.src, 'ai'); assert.strictEqual(b1.branch, 'ORD');
  assert.ok(S.canAssign('ags_ops', S.trip('T-1043'))); assert.ok(!S.canAssign('spx_ops', S.trip('T-1043'))); assert.ok(!S.canAssign('ags_ops', S.trip('T-1046')));
  const r1 = S.assignBooking(b1.id, 'T-1043'); assert.ok(r1.ok && !r1.addDrop);
  assert.strictEqual(S.bookingState(b1).status, 'planned'); assert.strictEqual(E.loadPlan(S.trip('T-1043')).used, 20);
  const b2 = S.createBooking({ ref: 'A2', pallets: 2, from: 'WH_AGS_ORD', to: 'ST_TOL', day: 0 });
  const r2 = S.assignBooking(b2.id, 'T-1043'); assert.ok(r2.ok && r2.addDrop);
  assert.deepStrictEqual(S.trip('T-1043').stops.map((s) => TS.LOCS[s.loc].code), ['ORD', 'TOL', 'DTW']);
  assert.ok(!S.trip('T-1043').stops.some((s) => s.added), 'the owner\'s own stop is not an extra stop to bill');
  const big = S.createBooking({ ref: 'A3', pallets: 9, from: 'WH_AGS_ORD', to: 'ST_DTW', day: 0 });
  const r3 = S.assignBooking(big.id, 'T-1043'); assert.strictEqual(r3.ok, false); assert.ok(/装不下/.test(r3.why));
  assert.strictEqual(S.bookingState(big).status, 'open');
});
ok('a booking sent as a request waits on the other company, and comes back to the pool when it is turned down', () => {
  role('ags_ops', 'ORD');
  const b = S.createBooking({ ref: 'A4', pallets: 2, from: 'WH_AGS_ORD', to: 'ST_IND', day: 1 });
  const q = S.submitRequest('T-2018', Object.assign({}, S.bookingReq(b), { ref: 'A4', pallets: 3 }));
  assert.strictEqual(q.cargo.booking, b.id); assert.strictEqual(S.booking(b.id).pallets, 3, 'what was asked for is what the booking says');
  assert.strictEqual(S.bookingState(b).status, 'requested'); assert.strictEqual(S.bookingState(b).trip.id, 'T-2018');
  role('spx_ops', 'ORD'); S.decide(q.id, 'reject', '这趟满了');
  assert.strictEqual(S.bookingState(b).status, 'open');
});
ok('the booking follows its truck: planned, on the road, delivered', () => {
  const c = S.trip('T-2021').cargo.filter((x) => x.owner === 'AGS')[0], b = S.booking(c.booking);
  assert.strictEqual(b.co, 'AGS'); assert.strictEqual(b.branch, 'LAX'); assert.strictEqual(S.bookingState(b).status, 'delivered');
  const road = S.trip('T-2014').cargo.filter((x) => x.owner === 'AGS')[0];
  assert.strictEqual(S.bookingState(S.booking(road.booking)).status, 'transit');
  assert.strictEqual(S.bookingState(S.booking(S.trip('T-1046').cargo[0].booking)).status, 'planned');
});

console.log('\none booking, several trucks · comments on a step · the CargoWise consol');
const relay = st.bookings.filter((x) => x.ref === '618-20977397')[0];
ok('a relay booking: its first leg rides SpeedX to ORD, and the leg ORD → IND is AGS ORD\'s to plan', () => {
  const s0 = S.bookingState(relay);
  assert.strictEqual(relay.to, 'ST_IND'); assert.strictEqual(relay.from, 'WH_AGS_LAX'); assert.strictEqual(relay.branch, 'LAX');
  assert.strictEqual(s0.status, 'transit'); assert.strictEqual(s0.links.length, 1); assert.strictEqual(s0.links[0].trip.id, 'T-2014');
  assert.strictEqual(s0.links[0].cargo.to, 'WH_AGS_ORD');
  assert.deepStrictEqual([s0.next.from, s0.next.to], ['WH_AGS_ORD', 'ST_IND']);
  assert.ok(S.bookingsFor('ags_ops', 'ORD').includes(relay)); assert.ok(!S.bookingsFor('ags_ops', 'JFK').includes(relay));
  const req = S.bookingReq(relay);
  assert.strictEqual(req.from, 'WH_AGS_ORD'); assert.strictEqual(req.day, null); assert.ok(req.readyAt > E.at(1, 0, 0), E.dt(req.readyAt));
  const m = S.suggest(relay, 'ags_ops');
  assert.ok(m.length && m.every((x) => x.trip.branch === 'ORD'), m.map((x) => x.trip.id).join());
  assert.ok(!m.some((x) => x.own && E.tripDay(x.trip) === 0), 'a truck that leaves tonight is gone before the freight reaches ORD');
  assert.strictEqual(m[0].trip.id, 'T-2018'); assert.strictEqual(m[0].level, 'ok', m[0].ev.reasons.filter((r) => r.lv !== 'ok').map((r) => r.text).join(' / '));
});
ok('the second leg goes out as its own request: the booking keeps its origin, destination and what the customer pays', () => {
  role('ags_ops', 'ORD');
  const c = S.bookingCargo(relay);
  assert.strictEqual(c.bill, null); assert.strictEqual(c.settle, 'bill'); assert.strictEqual(c.quote, null);
  const q = S.submitRequest('T-2018', c);
  assert.strictEqual(S.bookingState(relay).req.id, q.id);
  role('spx_ops', 'ORD'); S.decide(q.id, 'accept', '');
  const s1 = S.bookingState(relay);
  assert.deepStrictEqual(s1.links.map((l) => l.trip.id), ['T-2014', 'T-2018']); assert.strictEqual(s1.next, null);
  assert.strictEqual(relay.to, 'ST_IND'); assert.strictEqual(relay.from, 'WH_AGS_LAX'); assert.strictEqual(relay.bill, 1980); assert.strictEqual(relay.settle, 'pay');
  assert.deepStrictEqual(s1.links.map((l) => l.cargo.from + '>' + l.cargo.to), ['WH_AGS_LAX>WH_AGS_ORD', 'WH_AGS_ORD>ST_IND']);
});
ok('a comment on a step reaches the people of that step, and a reply reaches whoever wrote before', () => {
  const th = S.comments('T-1042', 'stop:WH_AGS_ORD:pickup', 'ags_ops');
  assert.strictEqual(th.length, 1); assert.strictEqual(th[0].who, 'Lena Zhou'); assert.strictEqual(th[0].replies.length, 1); assert.strictEqual(th[0].replies[0].who, 'Tony Reyes');
  assert.ok(S.notesFor('ags_ops', 'ORD').some((n) => /Tony Reyes 回复了 Lena Zhou/.test(n.text)));
  role('spx_ops', 'ORD');
  const root = S.addComment('T-2016', 'stop:WH_AGS_ORD:pickup', '车大概 17:20 到 AGS 仓');
  ['ags_ops', 'ags_wh'].forEach((r) => assert.ok(S.notesFor(r, 'ORD').some((n) => n.trip === 'T-2016' && /17:20/.test(n.text)), r));
  assert.ok(S.notesFor('driver').some((n) => /17:20/.test(n.text)));
  assert.ok(!S.notesFor('ags_wh', 'LAX').some((n) => /17:20/.test(n.text)));
  role('ags_wh', 'ORD'); S.addComment('T-2016', 'stop:WH_AGS_ORD:pickup', '好，3 板已经拉到门口', root.id);
  assert.ok(S.notesFor('spx_ops', 'ORD').some((n) => /Tony Reyes 回复了 Marcus Lin/.test(n.text)));
  assert.strictEqual(S.comments('T-2016', 'stop:WH_AGS_ORD:pickup', 'driver')[0].replies.length, 1);
  assert.ok(S.feed('T-2016', 'driver').some((a) => a.kind === 'cmt' && a.anchor === 'stop:WH_AGS_ORD:pickup'));
  assert.strictEqual(S.anchorLabel(S.trip('T-2016'), 'stop:WH_AGS_ORD:pickup'), '第 2 站 · 提货 AGS ORD 仓');
});
ok('a comment on a line of freight is for the two offices; a trip nobody shared takes no comment from the other side', () => {
  const t = S.trip('T-2016'), line = t.cargo.filter((c) => c.owner === 'AGS')[0];
  role('spx_ops', 'ORD'); S.addComment('T-2016', 'line:' + line.id, '这 3 板请靠门放，MKE 先卸');
  assert.strictEqual(S.comments('T-2016', 'line:' + line.id, 'ags_ops').length, 1);
  assert.strictEqual(S.comments('T-2016', 'line:' + line.id, 'ags_wh').length, 0);
  assert.ok(!S.canComment('ags_wh', t, 'line:' + line.id)); assert.ok(S.canComment('ags_wh', t, 'stop:WH_AGS_ORD:pickup'));
  assert.ok(!S.feed('T-2016', 'driver').some((a) => /靠门放/.test(a.text)));
  assert.ok(!/160-55190027/.test(S.anchorLabel(t, 'line:' + line.id)), 'a label written without a reader names no waybill');
  assert.ok(/160-55190027/.test(S.anchorLabel(t, 'line:' + line.id, 'ags_ops')));
  assert.ok(!S.canComment('spx_ops', S.trip('T-1043'), 'stop:ST_DTW:drop'));
});
ok('CargoWise: the truck is a consol, each AGS booking on it a shipment; a booking on two trucks keeps one shipment number', () => {
  role('ags_fin');
  const cw0 = S.cwOf(S.trip('T-1042'));
  assert.ok(/^C00\d+$/.test(cw0.consolNo), cw0.consolNo); assert.strictEqual(cw0.shipments.length, 4);
  assert.strictEqual(new Set(cw0.shipments.map((x) => x.no)).size, 4); assert.ok(cw0.shipments.every((x) => /^S00\d+$/.test(x.no)));
  assert.ok(cw0.lines.filter((l) => l.code === 'FRT').every((l) => l.sh)); assert.ok(cw0.lines.filter((l) => l.code !== 'FRT').every((l) => !l.sh));
  const r1 = S.cwPush('T-2014'); assert.ok(r1.ok, JSON.stringify(r1));
  assert.ok(/^S00\d+$/.test(relay.cwNo)); assert.deepStrictEqual(r1.shipments, [relay.cwNo]);
  const d2 = S.cwDefault(S.trip('T-2018'));
  assert.ok(!d2.lines.some((l) => l.code === 'FRT'), 'the customer is billed on the first leg only');
  assert.strictEqual(d2.shipments[0].no, relay.cwNo);
  const r2 = S.cwPush('T-2018'); assert.ok(r2.ok, JSON.stringify(r2));
  assert.deepStrictEqual(r2.shipments, [relay.cwNo]); assert.notStrictEqual(r2.consolNo, r1.consolNo);
});

console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', some FAILED' : ''));
