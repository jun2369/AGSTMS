/* The demo pushed through the situations its pages can show. The checks walk these scenes, and tools/i18n-scan.js reads every
   page on the way to find text without English.

     TS.scenes = [[name, function (look) {...}], ...]     each starts from the demo data
     look(trip ids)                                       is called whenever the pages have something new to show
     TS.playScene(name, look)                             sets the demo up and plays one */
(function (root) {
  'use strict';
  var TS = root.TS, S = TS.S, E = TS.E;

  function as(role, fn) { S.setRole(role); return fn(); }
  function order(role, d, opt) { return as(role, function () { return S.createBooking(Object.assign({ from: role.indexOf('ags') === 0 ? 'WH_AGS_ORD' : 'WH_SPX_ORD', to: role.indexOf('ags') === 0 ? 'WH_AGS_LAX' : 'WH_SPX_LAX', pallets: 6, day: 1, readyAt: 1440 + 9 * 60 }, d), opt); }); }
  /* a truck of the office, with the orders given */
  function truck(role, orders, d, mode) {
    return as(role, function () {
      var b = orders[0], co = TS.ROLES[role].co, from = b ? b.from : TS.whOf(co, 'ORD'), to = b ? b.to : TS.whOf(co, 'LAX');
      return S.createTrip(Object.assign({ owner: co, vehicle: '53', carrier: Object.keys(TS.CARRIERS)[0], driver: 'Sam Ortiz', truckNo: 'TRL 5301', origin: from, dest: to, startAt: 1440 + 12 * 60, linehaul: 4650, payNote: 'Net 30',
        cargo: orders.map(function (x) { return { booking: x.id, ref: x.ref, desc: x.desc, client: x.client, bill: x.bill, pallets: x.pallets, stackable: x.stackable, ptype: x.ptype, h: x.h, weight: x.weight }; }) }, d), mode || 'ready');
    });
  }
  function share(role, t, o) { as(role, function () { S.publish(t.id, Object.assign({ positions: 8, reserve: 1, deadline: E.origin(t).arrive - 240, note: 'No oversize' }, o)); }); }
  function ask(role, t, b, more) { return as(role, function () { return S.submitRequest(t.id, Object.assign(S.bookingCargo(b), more)); }); }
  /* the dock's steps, one by one */
  function run(t, look, o) {
    o = o || {};
    S.get().tasks.filter(function (k) { return k.trip === t.id && k.type === 'wh_stage' && k.status === 'open'; }).forEach(function (k) { as(k.role, function () { S.whStage(k.id); }); });
    look([t.id]);
    as(TS.whRole(E.origin(t).loc), function () { S.whLoad(t.id, o.actuals || {}, o.loadNote || ''); S.addPhotos(t.id, 'load', [{ pic: 'loaded' }, { thumb: 'data:image/png;base64,iVBORw0KGgo=', key: 'k1' }]); });
    look([t.id]);
    as(TS.whRole(E.origin(t).loc), function () { S.depart(t.id, o.goNote || ''); S.addPhotos(t.id, 'depart', [{ pic: 'truck' }]); });
    look([t.id]);
  }
  function arrive(t, note) { var k = S.openTask(t, 'wh_receive'); as(k ? k.role : TS.opsRole(t.owner), function () { S.receive(t.id, note || ''); S.addPhotos(t.id, 'arrive', [{ pic: 'dropped' }]); }); }

  TS.scenes = [
    ['the whole way, AGS truck', function (look) {
      var a = order('ags_ops', { pallets: 12, ref: '160-7781', desc: 'Home goods', client: 'Sunrise Trading', bill: 2400, weight: 9000 }), a2 = order('ags_wh', { pallets: 3, desc: 'Electronics', fragile: true, readyAt: 1440 + 8 * 60 }, { src: 'sheet' });
      look();
      var t = truck('ags_ops', [a], {}, 'draft'); look([t.id]);
      as('ags_ops', function () { S.updateTrip(t.id, { owner: 'AGS', vehicle: '53', carrier: t.carrier, driver: '', truckNo: '', origin: E.origin(t).loc, dest: E.dest(t).loc, startAt: 1440 + 12 * 60, linehaul: 4650, cargo: [Object.assign({ booking: a.id }, a)] }, 'ready'); S.assignBooking(a2.id, t.id); });
      look([t.id]);
      share('ags_ops', t); look([t.id]);
      var b = order('spx_ops', { pallets: 4, ref: 'SPX-B77001', desc: 'Parcels', weight: 2400 }, { src: 'api' }), q = ask('spx_ops', t, b, { note: 'Can come later', quote: 180 }); look([t.id]);
      as('ags_ops', function () { S.decide(q.id, 'changes', '3 at most'); }); look([t.id]);
      as('spx_ops', function () { S.reviseRequest(q.id, Object.assign({}, q.cargo, { pallets: 3, weight: 1800 })); }); look([t.id]);
      as('ags_ops', function () { S.decide(q.id, 'accept', 'Before 11:30 please'); S.message(t.id, 'Labels first please', { to: ['ags_wh', 'spx_wh'] }); S.message(t.id, 'Client is in a hurry', { internal: true }); });
      as('spx_wh', function () { S.addComment(t.id, 'stop:' + E.origin(t).loc + ':' + E.origin(t).kind, 'Door 3'); });
      as('ags_wh', function () { var c = S.comments(t.id, 'stop:' + E.origin(t).loc + ':' + E.origin(t).kind, 'ags_wh')[0]; S.addComment(t.id, c.anchor, 'OK', c.id); });
      look([t.id]);
      var act = {}; act[t.cargo[0].id] = 11;
      run(t, look, { actuals: act, loadNote: '1 damaged', goNote: 'Seal SL-20418' });
      as('ags_wh', function () { S.reportDelay(t.id, 45, 'Traffic'); S.reportException(t.id, 'damage', '2 boxes open'); S.addPhotos(t.id, 'issue', [{ pic: 'wrapped' }], t.exceptions[t.exceptions.length - 1].id); }); look([t.id]);
      as('ags_ops', function () { t.exceptions.filter(function (x) { return !x.resolved; }).forEach(function (x, i) { S.resolveException(t.id, x.id, i ? '' : 'Bill what was loaded'); }); }); look([t.id]);
      arrive(t, 'Zone 3'); look([t.id]);
      as('ags_fin', function () { S.issueBill(t.id); S.setAlloc(t.id, 'AGS', { basis: 'weight' }); }); look([t.id]);
      as('spx_ops', function () { S.billNote(t.id, 'Please count 3'); S.confirmBill(t.id); }); look([t.id]);
      as('ags_fin', function () { S.settleBill(t.id); S.cwPush(t.id); }); look([t.id]);
      as('ags_fin', function () { S.cwComplete(t.id); }); look([t.id]);
    }],
    ['the whole way, SpeedX truck', function (look) {
      var b = order('spx_ops', { from: 'WH_SPX_LAX', to: 'WH_SPX_ORD', pallets: 10, desc: 'Parcels' }), t = truck('spx_ops', [b], { vehicle: '26' });
      share('spx_ops', t, { reserve: 0, note: '', positions: 2 }); look([t.id]);
      var a = order('ags_ops', { from: 'WH_AGS_LAX', to: 'WH_AGS_ORD', pallets: 2, client: 'Harbor Goods', bill: 420 }), q = ask('ags_ops', t, a); look([t.id]);
      as('ags_ops', function () { S.nudge(S.openTask(t, 'approve_request').id); });
      as('spx_ops', function () { S.decide(q.id, 'accept', ''); }); look([t.id]);
      run(t, look, {}); as('spx_wh', function () { S.reportDelay(t.id, 30, ''); }); arrive(t); look([t.id]);
      as('spx_ops', function () { S.issueBill(t.id); }); as('ags_fin', function () { S.confirmBill(t.id); }); look([t.id]);
      as('ags_fin', function () { S.cwPush(t.id); S.cwSave(t.id, S.cwOf(t)); S.setAlloc(t.id, 'AGS', { basis: 'manual', manual: { c1: 40, c2: 60 } }); }); look([t.id]);
      as('spx_ops', function () { S.settleBill(t.id); }); look([t.id]);
    }],
    ['refused, taken back, not shared, canceled', function (look) {
      var a = order('ags_ops', { pallets: 20, ref: '160-9001' }), t = truck('ags_ops', [a]); share('ags_ops', t, { positions: 4, reserve: 2 });
      var b = order('spx_ops', { pallets: 9, ptype: 'over', weight: 12000, readyAt: 1440 + 14 * 60 }), q = ask('spx_ops', t, b); look([t.id]);
      as('ags_ops', function () { S.decide(q.id, 'reject', 'No room'); }); look([t.id]);
      var c = order('spx_ops', { pallets: 2, h: 70, stackable: true }), q2 = ask('spx_ops', t, c); look([t.id]);
      as('spx_ops', function () { S.withdrawRequest(q2.id); }); look([t.id]);
      as('ags_ops', function () { S.unpublish(t.id); }); look([t.id]);
      as('ags_ops', function () { S.confirmTrip(t.id); S.reportException(t.id, 'nofit', '2 left over'); S.reportException(t.id, 'other', 'New driver'); }); look([t.id]);
      as('ags_ops', function () { S.cancelTrip(t.id, 'Client canceled'); }); look([t.id]);
      as('ags_ops', function () { S.cancelBooking(order('ags_ops', { pallets: 1 }).id); }); look();
    }],
    ['to a city without a warehouse', function (look) {
      var a = order('ags_ops', { to: 'ST_DEN', pallets: 8, ptype: 'eur' }), t = truck('ags_ops', [a], { vehicle: '48', carrier: '', driver: '', truckNo: '', linehaul: '' });
      look([t.id]); as('ags_ops', function () { S.confirmTrip(t.id); }); look([t.id]);
      run(t, look, {}); arrive(t); look([t.id]);
    }],
    ['a truck that is too full', function (look) {
      var a = order('ags_ops', { pallets: 24, weight: 40000 }), t = truck('ags_ops', [a]); look([t.id]);
      var b = order('ags_ops', { pallets: 6, weight: 6000 }); as('ags_ops', function () { S.assignBooking(b.id, t.id); }); look([t.id]);
      share('ags_ops', t, { positions: 2, reserve: 0, deadline: S.now() - 30 }); look([t.id]);
    }],
    ['the fee, worked out in other ways', function (look) {
      [{ mode: 'alloc' }, { mode: 'pro_rata', basis: 'planned' }, { mode: 'per_mile' }].forEach(function (r) { S.setRule(r); look(['T-5237', 'T-5239', 'T-5244', 'T-5245']); });
    }],
    ['e-mail settings', function (look) {
      S.setRole('ags_ops'); S.setMail('issue', { on: false }); S.setMail('preload', { to: ['dest'], subject: 'Preload {{truck}}', body: '{{orders}}' }); S.setMailBook('ags_ops', 'demo.a@agslogistics.com, demo.b@agslogistics.com'); S.setMailBook('spx_ops', ''); look();
    }]
  ];
  TS.playScene = function (name, look) {
    var s = TS.scenes.filter(function (x) { return x[0] === name; })[0];
    S.set(TS.seed());
    s[1](look || function () {});
    return S.get();
  };
  TS.sceneHelp = { order: order, truck: truck, share: share, ask: ask, run: run, arrive: arrive, as: as };
})(typeof window !== 'undefined' ? window : globalThis);
