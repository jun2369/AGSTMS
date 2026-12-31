/* State and workflow. One object holds the whole demo (orders, trips, requests, tasks, activity, notifications, bills);
   every change goes through a function here so that each step leaves the same trail a real system would: a status, an
   entry in the trip's activity, a task for whoever is next, a notification to the people it concerns, and an e-mail in
   the outbox where the settings ask for one.

   Work is addressed to a role ("ags_ops"), never to a station: everyone of that role sees it, whichever station they
   sit at. A person is an account of a role and is known by their e-mail address.

   The state is kept in localStorage so a refresh does not lose the demo; "重置演示" rebuilds it from the seed. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, R = TS.RULES;
  var S = TS.S = {};
  var st = null;
  var ctx = null;              // set while the seed replays history: { role, acct, at }
  var VERSION = 12;
  var CLOCK_CAP = TS.CFG.demoNow + 75;

  /* ------------------------------------------------------------ plumbing */
  S.blank = function () {
    return {
      v: VERSION, role: 'ags_ops', acct: 0, hub: '', clock: TS.CFG.demoNow, welcomed: false,
      seq: { bk: 5200, task: 0, act: 0, note: 0, cw: 941100, consol: 30410, exc: 0, cm: 0, ph: 0, mail: 0 },
      trips: [], bookings: [], requests: [], tasks: [], activity: [], notes: [], outbox: [],
      billing: { rule: { mode: 'per_pallet', perPallet: 45, perPalletMile: 0.22, basis: 'actual' }, bills: {} },
      mail: { set: {}, book: {} }                                   // what was changed in the e-mail settings; the rest is as TS.MAILS says
    };
  };
  S.get = function () { return st; };
  S.set = function (s) { st = s; };
  S.save = function () {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(TS.CFG.storageKey, JSON.stringify(st)); } catch (e) { /* private mode or full: the demo still runs */ }
  };
  S.load = function () {
    var raw = null;
    try { raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TS.CFG.storageKey) : null; } catch (e) { raw = null; }
    if (raw) {
      try { var o = JSON.parse(raw); if (o && o.v === VERSION && o.trips) { st = o; return st; } } catch (e) { /* fall through to a fresh demo */ }
    }
    st = TS.seed(); S.save();
    return st;
  };
  S.reset = function () { st = TS.seed(); S.save(); };
  /* take over a demo that was kept somewhere else (the host keeps it across a reload); false when it does not fit */
  S.adopt = function (o) {
    if (!o || o.v !== VERSION || !o.trips || !o.billing) return false;
    try { st = JSON.parse(JSON.stringify(o)); } catch (e) { return false; }
    S.save();
    return true;
  };
  /* act as someone for the length of fn: "ags_ops", or "ags_ops#1" for the second account of that role */
  S.as = function (who, at, fn) {
    var p = String(who).split('#'), prev = ctx;
    ctx = { role: p[0], acct: Number(p[1]) || 0, at: at };
    try { return fn(); } finally { ctx = prev; }
  };

  function me() { return ctx ? TS.seat(ctx.role, ctx.acct) : TS.seat(st.role, st.acct); }
  /* when something happens: the demo clock, never before the trip's last event, never before the plan says it could */
  function stamp(trip, floor) {
    var t;
    if (ctx && ctx.at != null) t = ctx.at;
    else {
      t = ctx ? -1e9 : st.clock;
      if (trip && trip.lastAt != null) t = Math.max(t, trip.lastAt + 1);
      if (floor != null) t = Math.max(t, floor);
    }
    if (trip) trip.lastAt = trip.lastAt == null ? t : Math.max(trip.lastAt, t);
    return t;
  }
  /* wrap a change: outside the seed it also moves the demo clock on a minute and saves */
  function act(fn) {
    return function () {
      var r = fn.apply(null, arguments);
      if (!ctx) { st.clock = Math.min(st.clock + 1, CLOCK_CAP); S.save(); }
      return r;
    };
  }
  /* aud: who may read the entry. 'all' everyone on the trip, 'ops' the offices of both companies, 'AGS' / 'SPX' one company's office */
  function log(trip, at, kind, text, aud) {
    var m = me();
    st.activity.push({ id: 'a' + (++st.seq.act), trip: trip.id, at: at, role: m.id, who: m.person, kind: kind, text: text, aud: aud || 'all' });
  }
  function notify(roles, trip, text, at) {
    var seen = {}, mine = me().id;
    roles.forEach(function (r) {
      if (!r || r === mine || seen[r]) return;
      seen[r] = 1;
      st.notes.push({ id: 'n' + (++st.seq.note), to: r, trip: trip.id, text: text, at: at, read: false });
    });
  }
  function addTask(trip, type, role, title, due, data, at) {
    var t = { id: 'k' + (++st.seq.task), trip: trip.id, type: type, role: role, title: title, due: due, data: data || {}, status: 'open', at: at, doneAt: null, doneBy: null };
    st.tasks.push(t);
    return t;
  }
  function closeTasks(trip, pred, at, status) {
    st.tasks.forEach(function (t) {
      if (t.trip === trip.id && t.status === 'open' && pred(t)) { t.status = status || 'done'; t.doneAt = at; t.doneBy = me().person; }
    });
  }
  function ofType() { var a = Array.prototype.slice.call(arguments); return function (t) { return a.indexOf(t.type) >= 0; }; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + f(x); }, 0); }
  function coName(co) { return TS.CO[co].name; }
  function hub(loc) { return TS.hubOf(loc); }

  /* ------------------------------------------------- who works on a trip */
  function involved(trip, co) {
    return co === trip.owner || trip.cargo.some(function (c) { return c.owner === co; }) || st.requests.some(function (q) { return q.trip === trip.id && q.from === co; });
  }
  function aboard(trip, co) { return E.cargoOf(trip).filter(function (c) { return !co || c.owner === co; }); }
  function pallets(trip, co) { return sum(aboard(trip, co), function (c) { return c.pallets; }); }
  function loadedN(trip, co) { return sum(aboard(trip, co), E.loaded); }
  function finRole(co) { return co === 'AGS' ? 'ags_fin' : TS.opsRole(co); }                     // who handles money for a company
  /* the offices with a part in it: the truck's owner, and the other company once it asked for a ride */
  function opsOf(trip) { return [trip.owner, TS.other(trip.owner)].filter(function (co) { return involved(trip, co); }).map(TS.opsRole); }
  /* the warehouses with a part in it: the owner's docks load and receive, a rider's gets its own freight ready */
  function docksOf(trip) { return [trip.owner, TS.other(trip.owner)].filter(function (co) { return co === trip.owner || aboard(trip, co).length; }).map(TS.dockRole); }
  function crewOf(trip) { return opsOf(trip).concat(docksOf(trip)); }
  function running(trip) { return ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0; }
  S.running = running;
  /* who takes the freight off at the far end: the dock there, or the truck's own office when it is a delivery station */
  function receiver(trip) { return TS.whRole(E.dest(trip).loc) || TS.opsRole(trip.owner); }

  /* ------------------------------------------------------------- reading */
  S.role = function () { return TS.seat(st.role, st.acct); };
  S.now = function () { return st.clock; };
  /* is this task / next step / notification addressed to the role on screen? */
  S.mine = function (x) { return !!x && x.role === st.role; };
  S.trip = function (id) { return st.trips.filter(function (t) { return t.id === id; })[0] || null; };
  S.req = function (id) { return st.requests.filter(function (q) { return q.id === id; })[0] || null; };
  S.reqsOf = function (tripId) { return st.requests.filter(function (q) { return q.trip === tripId; }); };
  S.activeReq = function (tripId) {
    return st.requests.filter(function (q) { return q.trip === tripId && (q.status === 'pending' || q.status === 'changes'); })[0] || null;
  };
  S.reqInput = function (q) { return Object.assign({ owner: q.from }, q.cargo); };
  /* What a role may read of a piece of freight, on a truck or as an order. How much it is, what it is, whose it is and
     where it goes is open to everyone. The customer, the contact and what the customer is billed stay inside the company
     that owns it; the agreed ride fee is for the two offices, never for the docks. */
  S.cargoView = function (roleId, c) {
    var r = TS.ROLES[roleId], office = r.kind !== 'wh', own = r.co === (c.owner || c.co), o = Object.assign({}, c);
    if (!(office && own)) { delete o.client; delete o.bill; delete o.contact; delete o.raw; }
    if (!own) delete o.note;
    if (!office) { delete o.quote; delete o.settle; }
    return o;
  };
  S.reqView = function (roleId, q) {
    var o = Object.assign({}, q);
    o.cargo = S.cargoView(roleId, Object.assign({ owner: q.from }, q.cargo));
    if (q.cargo.note != null) o.cargo.note = q.cargo.note;                       // the note of a request is written to the other side
    return o;
  };
  /* everyone with a part in a trip, in the order they come into it: [{ role, part }] */
  S.people = function (trip) {
    var out = [{ role: TS.opsRole(trip.owner), part: '发车方，负责这趟车' }], other = TS.other(trip.owner);
    if (involved(trip, other)) out.push({ role: TS.opsRole(other), part: '搭车方' });
    out.push({ role: TS.dockRole(trip.owner), part: TS.whRole(E.dest(trip).loc) ? '装车、发车、收货' : '装车、发车' });
    if (aboard(trip, other).length) out.push({ role: TS.dockRole(other), part: '备货，送到装车仓' });
    if (involved(trip, 'AGS')) out.push({ role: 'ags_fin', part: '费用、' + TS.CFG.erp });
    return out;
  };
  S.rule = function () { return st.billing.rule; };
  S.fee = function (trip) { return E.tripFee(trip, st.billing.rule); };
  S.bill = function (tripId) { return st.billing.bills[tripId] || { status: 'none' }; };
  S.task = function (id) { return st.tasks.filter(function (t) { return t.id === id; })[0] || null; };
  S.touches = function (trip, h) { return trip.stops.some(function (s) { return hub(s.loc) === h; }); };

  /* Which trucks a role may see. An office sees all of its own company's trucks, and the other company's once they are
     offered, carry its freight or were asked for a ride. A warehouse sees its own company's trucks from the moment they
     are planned, and the other company's when its freight rides on them. */
  S.canSee = function (roleId, trip) {
    var r = TS.ROLES[roleId], dock = r.kind === 'wh';
    if (trip.owner === r.co) return !dock || running(trip) || trip.status === 'open' || trip.status === 'pending';
    if (aboard(trip, r.co).length) return !dock || running(trip);
    if (dock) return false;
    if (st.requests.some(function (q) { return q.trip === trip.id && q.from === r.co; })) return true;
    return r.kind === 'ops' && trip.status === 'open' && !!(trip.share && trip.share.open);
  };
  S.visibleTrips = function (roleId) { return st.trips.filter(function (t) { return S.canSee(roleId, t); }); };

  S.feed = function (tripId, roleId) {
    var r = TS.ROLES[roleId], office = r.kind !== 'wh';
    return st.activity.filter(function (a) { return a.trip === tripId && (a.aud === 'all' || (office && (a.aud === 'ops' || a.aud === r.co))); });
  };
  var INTERNAL = ['cw_push', 'complete_draft', 'publish'];
  S.tripTasks = function (tripId, roleId) {
    var r = TS.ROLES[roleId];
    return st.tasks.filter(function (t) {
      if (t.trip !== tripId || t.status === 'void') return false;
      if (t.role === r.id) return true;
      return r.kind !== 'wh' && (INTERNAL.indexOf(t.type) < 0 || TS.ROLES[t.role].co === r.co);        // a dock only sees its own work
    });
  };
  S.tasksFor = function (roleId, status) {
    return st.tasks.filter(function (t) { return t.role === roleId && t.status === (status || 'open'); })
      .sort(function (a, c) { return status === 'done' ? c.doneAt - a.doneAt : a.due - c.due; });
  };
  S.notesFor = function (roleId) {
    return st.notes.filter(function (n) { return n.to === roleId; }).sort(function (a, c) { return c.at - a.at || (a.id < c.id ? 1 : -1); });
  };
  S.unread = function (roleId) { return S.notesFor(roleId).filter(function (n) { return !n.read; }).length; };
  S.openExceptions = function (trip) { return (trip.exceptions || []).filter(function (x) { return !x.resolved; }); };
  function openTask(trip, type) { return st.tasks.filter(function (t) { return t.trip === trip.id && t.status === 'open' && t.type === type; })[0] || null; }
  S.openTask = openTask;

  /* The four steps on the floor, in the order they are done. A step belongs to a warehouse; leaving and arriving may also
     be confirmed by the office that runs the truck. */
  S.DOCK = ['wh_stage', 'wh_load', 'wh_depart', 'wh_receive'];
  /* "下一步由谁处理": one line that says who the trip is waiting for. { role, text, due, wait, task } */
  S.nextStep = function (trip) {
    var s = trip.status, own = TS.opsRole(trip.owner), q, t;
    if (s === 'draft') return { role: own, text: '完善车次信息并提交' };
    if (s === 'ready') return { role: own, text: '发布可共享空间，或直接确认车次' };
    if (s === 'open') return { role: TS.opsRole(TS.other(trip.owner)), text: '可以提交搭车申请', due: trip.share.deadline, wait: true };
    if (s === 'pending') {
      q = S.activeReq(trip.id);
      if (q && q.status === 'changes') { t = openTask(trip, 'revise_request'); return { role: TS.opsRole(q.from), text: '按要求修改申请并重新提交', due: t && t.due }; }
      t = openTask(trip, 'approve_request');
      return { role: own, text: '审批搭车申请' + (q ? '（' + q.cargo.pallets + ' 板）' : ''), due: t && t.due };
    }
    if (s === 'confirmed' || s === 'loading' || s === 'transit') {
      t = st.tasks.filter(function (k) { return k.trip === trip.id && k.status === 'open' && (k.type === 'handle_exception' || S.DOCK.indexOf(k.type) >= 0); })
        .sort(function (a, b) { return (a.due - b.due) || (S.DOCK.indexOf(a.type) - S.DOCK.indexOf(b.type)); })[0];
      return t ? { role: t.role, text: t.title, due: t.due, task: t } : null;
    }
    if (s === 'done') {
      var fee = S.fee(trip), b = S.bill(trip.id);
      if (!fee) return null;
      if (b.status === 'none') return { role: finRole(trip.owner), text: '核对费用并出账' };
      if (b.status === 'issued') return { role: finRole(fee.rider), text: '确认账单' + (b.no ? ' ' + b.no : '') };     // no amount: the docks read this line too
      if (b.status === 'confirmed') return { role: 'ags_fin', text: '标记已结算' };
    }
    return null;
  };

  S.can = function (roleId, what, trip) {
    var r = TS.ROLES[roleId], ops = r.kind === 'ops', dock = r.kind === 'wh', owner = ops && r.co === trip.owner, guest = ops && r.co !== trip.owner;
    var q = S.activeReq(trip.id), mineQ = ops && !!q && q.from === r.co, left = trip.status === 'transit' || trip.status === 'done' || trip.status === 'canceled';
    switch (what) {
      case 'edit': return owner && (trip.status === 'draft' || trip.status === 'ready');
      case 'publish': return owner && trip.status === 'ready';
      case 'unpublish': return owner && trip.status === 'open';
      case 'confirm': return owner && (trip.status === 'ready' || trip.status === 'open');
      case 'cancel': return owner && !left;
      case 'order': return owner && !left;
      case 'apply': return guest && trip.status === 'open' && !!trip.share.open && !q;
      case 'decide': return owner && !!q && q.status === 'pending';
      case 'revise': return mineQ && q.status === 'changes';
      case 'withdraw': return mineQ;
      case 'depart': return (owner || (dock && r.co === trip.owner)) && (trip.status === 'confirmed' || trip.status === 'loading');
      case 'delay': return (ops || dock) && running(trip) && trip.status !== 'done' && S.canSee(roleId, trip);   // whoever has freight on it
      case 'receive': return (owner || r.id === receiver(trip)) && !!openTask(trip, 'wh_receive');
      case 'cw': return r.co === 'AGS' && !dock && S.cwRelevant(trip) && S.canSee(roleId, trip);
      case 'report': return running(trip) && trip.status !== 'done' && S.canSee(roleId, trip);
      case 'photo': return running(trip) && r.kind !== 'fin' && S.canSee(roleId, trip);
      case 'label': return running(trip) && S.canSee(roleId, trip);
      case 'message': return trip.status !== 'canceled' && S.canSee(roleId, trip);
    }
    return false;
  };

  /* ------------------------------------------------------------- numbers */
  /* One serial number follows a piece of freight all the way; only the letters in front change, and say what one is
     looking at: IB-5257 is the order, R-5257 the request for a ride, T-5257 the truck started for it, TSB-5257 that
     truck's bill. A truck takes the number of the first order on it, and every other order on it keeps its own. A number
     never changes afterwards. */
  function serialOf(id) { return String(id || '').replace(/^[A-Z]+-/, ''); }
  S.serial = serialOf;
  function numbered(letters, serial, list) {
    var id = letters + '-' + serial, n = 1;
    function used(x) { return x.id === id; }
    while (list.some(used)) id = letters + '-' + serial + '-' + (++n);       // a second truck or request for the same order
    return id;
  }

  /* ----------------------------------------------------- trips: plan, share */
  /* A trip has two stops: d.origin and d.dest. */
  function buildStops(d) {
    return E.schedule([{ loc: d.origin, kind: 'pickup', dwell: R.pickupDwell }, { loc: d.dest, kind: 'drop', dwell: R.dropDwell }], d.startAt);
  }
  function buildCargo(d) {
    return (d.cargo || []).map(function (c, i) {
      return { id: 'c' + (i + 1), owner: d.owner, booking: c.booking || null, ref: c.ref || '', desc: c.desc || '', client: c.client || '', contact: c.contact || '', bill: Number(c.bill) || null,
               pallets: Number(c.pallets) || 0, stackable: !!c.stackable, ptype: c.ptype || 'std', h: Number(c.h) || null,
               weight: Number(c.weight) || (Number(c.pallets) || 0) * R.defaultLbs, from: d.origin, to: d.dest, actual: null };
    });
  }
  function planTask(trip, mode, at) {
    closeTasks(trip, ofType('complete_draft', 'publish'), at, 'void');
    addTask(trip, mode === 'draft' ? 'complete_draft' : 'publish', TS.opsRole(trip.owner),
      mode === 'draft' ? '完善车次信息并提交' : '发布可共享空间，或直接确认车次', trip.stops[0].arrive - 120, {}, at);
  }

  S.createTrip = act(function (d, mode) {
    var at = stamp(null), cargo = buildCargo(d);
    var first = cargo.filter(function (c) { return c.booking && S.booking(c.booking); })[0], fresh = first || d.id ? null : ++st.seq.bk;
    var trip = {
      id: d.id || numbered('T', first ? serialOf(first.booking) : fresh, st.trips), owner: d.owner, status: mode === 'draft' ? 'draft' : 'ready',
      vehicle: d.vehicle || '53', carrier: d.carrier || '', driver: d.driver || '', truckNo: d.truckNo || '', lead: me().person,
      stops: buildStops(d), cargo: cargo, manualOrder: !!d.manualOrder, layout: d.layout || null,
      share: { open: false, positions: 0, reserve: 0, deadline: null, note: '' },
      cost: { linehaul: Number(d.linehaul) || 0, note: d.payNote || '' }, delayMin: 0, exceptions: [], comments: [], photos: [], exec: { i: 0, phase: 'enroute' }, cw: null, createdAt: at, lastAt: at
    };
    st.trips.push(trip);
    bookLines(trip, at, fresh);
    log(trip, at, 'act', mode === 'draft' ? '创建车次，保存为草稿' : '创建车次：' + pallets(trip) + ' 板，预计还能放 ' + E.loadPlan(trip).free + ' 板', 'ops');
    planTask(trip, mode, at);
    return trip;
  });

  S.updateTrip = act(function (id, d, mode) {
    var trip = S.trip(id), at = stamp(trip);
    trip.vehicle = d.vehicle; trip.carrier = d.carrier || ''; trip.driver = d.driver || ''; trip.truckNo = d.truckNo || '';
    trip.stops = buildStops(d); trip.cargo = buildCargo(d); trip.manualOrder = !!d.manualOrder; trip.layout = d.layout || null;
    trip.cost.linehaul = Number(d.linehaul) || 0; trip.cost.note = d.payNote || '';
    var own = serialOf(trip.id);
    bookLines(trip, at, /^\d+$/.test(own) && !S.booking('IB-' + own) ? own : null);       // a truck that was entered empty: its first freight takes its number
    trip.status = mode === 'draft' ? 'draft' : 'ready';
    log(trip, at, 'act', mode === 'draft' ? '更新车次信息（仍为草稿）' : '更新车次：' + pallets(trip) + ' 板，预计还能放 ' + E.loadPlan(trip).free + ' 板', 'ops');
    planTask(trip, mode, at);
    return trip;
  });

  S.publish = act(function (tripId, o) {
    var trip = S.trip(tripId), at = stamp(trip);
    trip.share = { open: true, positions: o.positions, reserve: o.reserve || 0, deadline: o.deadline, note: o.note || '', publishedAt: at };
    trip.status = 'open';
    closeTasks(trip, ofType('publish'), at);
    log(trip, at, 'act', '发布可共享空间：开放 ' + o.positions + ' 个板位' + (o.reserve ? '，预留 ' + o.reserve + ' 个' : '') + '，申请截止 ' + E.dt(o.deadline), 'ops');
    notify([TS.opsRole(TS.other(trip.owner))], trip, coName(trip.owner) + ' 发布了可共享车次 ' + trip.id + '（' + E.lane(trip) + '），开放 ' + o.positions + ' 个板位', at);
    return trip;
  });

  S.unpublish = act(function (tripId) {
    var trip = S.trip(tripId), at = stamp(trip);
    trip.share.open = false; trip.status = 'ready';
    log(trip, at, 'act', '撤回共享空间', 'ops');
    planTask(trip, 'ready', at);
  });

  /* tell the warehouses what to do: only called once the plan is final. What comes after loading is asked for when it is
     its turn, so nobody has a task that cannot be done yet */
  function dispatch(trip, at) {
    var o = E.origin(trip), from = E.locLabel(o.loc);
    [trip.owner, TS.other(trip.owner)].forEach(function (co) {
      var n = pallets(trip, co);
      if (n) addTask(trip, 'wh_stage', TS.dockRole(co), '备货 ' + n + ' 板，贴标签' + (co === trip.owner ? '' : '，送到 ' + from), o.arrive - 15, { co: co }, at);
    });
    addTask(trip, 'wh_load', TS.whRole(o.loc), '装车 ' + pallets(trip) + ' 板，点数、拍照', o.depart - 10, { loc: o.loc }, at);
    log(trip, at, 'sys', '任务已下发给 ' + docksOf(trip).map(function (r) { return TS.ROLES[r].label; }).join('、'));
    notify(docksOf(trip), trip, '新任务：' + trip.id + '（' + E.lane(trip) + '），' + E.dt(o.arrive) + ' 开始装车', at);
  }

  S.confirmTrip = act(function (tripId) {
    var trip = S.trip(tripId), at = stamp(trip), wasOpen = trip.status === 'open';
    trip.status = 'confirmed'; trip.share.open = false;
    closeTasks(trip, ofType('publish'), at);
    log(trip, at, 'act', wasOpen ? '确认车次，关闭共享申请' : '确认车次（不开放共享）', 'ops');
    dispatch(trip, at);
  });

  S.cancelTrip = act(function (tripId, reason) {
    var trip = S.trip(tripId), at = stamp(trip), who = crewOf(trip);
    trip.status = 'canceled'; trip.share.open = false;
    closeTasks(trip, function () { return true; }, at, 'void');
    S.reqsOf(tripId).forEach(function (q) { if (q.status === 'pending' || q.status === 'changes') { q.status = 'rejected'; q.note = '车次已取消'; q.decidedAt = at; } });
    trip.exceptions.push({ id: 'x' + (++st.seq.exc), kind: 'cancel', text: '车次取消：' + (reason || '未填写原因'), at: at, by: me().person, resolved: true, info: true });
    log(trip, at, 'exc', '取消车次：' + (reason || '未填写原因'));
    notify(who, trip, trip.id + ' 已取消：' + (reason || '未填写原因'), at);
  });

  /* ------------------------------------------------- the pallets on the floor */
  /* a new way to stand the load on the floor (a drag, a turn, an undo): see E.arrangement. The feed keeps one line for a
     row of changes, and the docks are told once */
  var keepPlan = act(function (trip, plan) {
    var at = stamp(trip), live = running(trip), last = st.activity[st.activity.length - 1];
    E.arrange(trip, plan);
    if (last && last.trip === trip.id && last.role === me().id && last.text === '调整了装载图') { last.at = at; return; }
    log(trip, at, 'act', '调整了装载图', live ? 'all' : 'ops');
    if (live) notify(docksOf(trip), trip, trip.id + ' 的装载图有调整，请以最新的为准', at);
  });
  S.arrange = function (tripId, plan) {
    var trip = S.trip(tripId);
    if (!trip || !S.can(me().id, 'order', trip)) return { ok: false, why: '这趟车现在不能改装载图。' };
    keepPlan(trip, plan);
    return { ok: true };
  };

  /* -------------------------------------------------------- share requests */
  function cleanCargo(c) {
    function n(v) { return v === '' || v == null ? null : Number(v); }
    return { ref: c.ref || '', desc: c.desc || '', client: c.client || '', contact: c.contact || '', pallets: Number(c.pallets) || 0, stackable: !!c.stackable,
             ptype: c.ptype || 'std', h: Number(c.h) || null, weight: n(c.weight), from: c.from, to: c.to, readyAt: n(c.readyAt), dueBy: n(c.dueBy), win: c.win || null,
             fragile: !!c.fragile, settle: c.settle || 'bill', quote: n(c.quote), bill: n(c.bill), note: c.note || '', day: n(c.day), booking: c.booking || null };
  }
  function approveTask(trip, q, at) {
    var due = Math.min(at + 60, Math.max(at + 10, trip.share.deadline != null ? trip.share.deadline : at + 60));
    addTask(trip, 'approve_request', TS.opsRole(trip.owner), '审批 ' + coName(q.from) + ' 的搭车申请：' + q.cargo.pallets + ' 板', due, { req: q.id }, at);
  }

  S.submitRequest = act(function (tripId, cargo) {
    var trip = S.trip(tripId), at = stamp(trip), m = me(), cc = cleanCargo(cargo);
    if (cc.day == null) cc.day = E.tripDay(trip);
    if (cc.booking && S.booking(cc.booking)) syncFromRequest(S.booking(cc.booking), cc);
    else cc.booking = newBooking(Object.assign({ owner: m.co }, cc), 'manual', '', at).id;
    var q = { id: numbered('R', serialOf(cc.booking), st.requests), trip: tripId, from: m.co, by: m.person, status: 'pending', cargo: cc, at: at, decidedAt: null, note: '', history: [] };
    var ev = E.evaluate(trip, S.reqInput(q), { now: at });
    q.level = ev.level; q.summary = ev.summary;
    q.history.push({ at: at, by: m.person, role: m.id, action: 'submit', note: q.cargo.note });
    st.requests.push(q);
    trip.status = 'pending';
    approveTask(trip, q, at);
    log(trip, at, 'act', '申请搭车：' + q.cargo.pallets + ' 板（系统判断：' + E.LEVELS[ev.level].label + '）', 'ops');
    notify([TS.opsRole(trip.owner)], trip, coName(q.from) + ' 申请搭 ' + trip.id + '：' + q.cargo.pallets + ' 板，等你审批', at);
    return q;
  });

  S.reviseRequest = act(function (reqId, cargo) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip), bk = q.cargo.booking, day = q.cargo.day;
    q.cargo = cleanCargo(cargo); q.cargo.booking = bk; if (q.cargo.day == null) q.cargo.day = day; q.status = 'pending';
    if (S.booking(bk)) syncFromRequest(S.booking(bk), q.cargo);
    var ev = E.evaluate(trip, S.reqInput(q), { now: at });
    q.level = ev.level; q.summary = ev.summary;
    q.history.push({ at: at, by: me().person, role: me().id, action: 'resubmit', note: q.cargo.note });
    closeTasks(trip, ofType('revise_request'), at);
    approveTask(trip, q, at);
    log(trip, at, 'act', '修改后重新提交申请：' + q.cargo.pallets + ' 板（系统判断：' + E.LEVELS[ev.level].label + '）', 'ops');
    notify([TS.opsRole(trip.owner)], trip, coName(q.from) + ' 修改了 ' + trip.id + ' 的搭车申请，等你审批', at);
    return q;
  });

  S.withdrawRequest = act(function (reqId) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip);
    q.status = 'withdrawn'; q.decidedAt = at;
    q.history.push({ at: at, by: me().person, role: me().id, action: 'withdraw', note: '' });
    closeTasks(trip, ofType('approve_request', 'revise_request'), at, 'void');
    trip.status = 'open';
    log(trip, at, 'act', '撤回搭车申请', 'ops');
    notify([TS.opsRole(trip.owner)], trip, coName(q.from) + ' 撤回了 ' + trip.id + ' 的搭车申请', at);
  });

  /* decision: accept | changes | reject */
  S.decide = act(function (reqId, decision, note) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip), from = coName(q.from), asker = TS.opsRole(q.from);
    closeTasks(trip, ofType('approve_request'), at);
    q.history.push({ at: at, by: me().person, role: me().id, action: decision, note: note || '' });
    q.decidedAt = at; q.note = note || '';
    if (decision === 'accept') {
      var ev = E.evaluate(trip, S.reqInput(q), { now: at }), c = q.cargo;
      q.status = 'accepted';
      trip.cargo.push({ id: 'c' + (trip.cargo.length + 1), owner: q.from, booking: c.booking, ref: c.ref, desc: c.desc, client: c.client, contact: c.contact, bill: c.bill, pallets: c.pallets,
                        stackable: c.stackable, ptype: c.ptype, h: c.h, weight: c.weight != null ? c.weight : c.pallets * R.defaultLbs, from: ev.plan.from, to: ev.plan.to,
                        actual: null, req: q.id, settle: c.settle, quote: c.quote });
      trip.share.positions = Math.max(0, Math.floor(trip.share.positions - ev.need)); trip.share.open = false;
      trip.status = 'confirmed';
      log(trip, at, 'act', '接受 ' + from + ' 的搭车申请：' + c.pallets + ' 板' + (note ? '。备注：' + note : ''), 'ops');
      notify([asker], trip, coName(trip.owner) + ' 接受了你的搭车申请：' + trip.id + '，' + c.pallets + ' 板', at);
      dispatch(trip, at);
    } else if (decision === 'changes') {
      q.status = 'changes';
      addTask(trip, 'revise_request', asker, '按要求修改搭车申请', at + 45, { req: q.id }, at);
      log(trip, at, 'act', '要求修改申请：' + (note || '未填写说明'), 'ops');
      notify([asker], trip, coName(trip.owner) + ' 要求修改 ' + trip.id + ' 的搭车申请：' + (note || ''), at);
    } else {
      q.status = 'rejected'; trip.status = 'open';
      log(trip, at, 'act', '拒绝搭车申请：' + (note || '未填写原因'), 'ops');
      notify([asker], trip, coName(trip.owner) + ' 拒绝了 ' + trip.id + ' 的搭车申请：' + (note || ''), at);
    }
    return q;
  });

  /* -------------------------------------------------------- orders (订单) */
  /* An order is one piece of freight a company has to move: how much, from where to where, when it is ready, the
     customer, how it is paid, and the e-mail address of whoever entered it. Everybody sees every order and where it
     stands; only the customer and the prices stay inside the company that owns the freight (S.cargoView). It rides on a
     truck as a line of its manifest: a truck carries many orders, and an order may ride more than one truck, one leg each. */
  var BK_FIELDS = ['ref', 'desc', 'client', 'contact', 'pallets', 'stackable', 'ptype', 'h', 'weight', 'from', 'to', 'readyAt', 'dueBy', 'win', 'fragile', 'settle', 'quote', 'bill', 'note', 'day'];
  function syncBooking(b, c) { BK_FIELDS.forEach(function (k) { if (c[k] !== undefined) b[k] = c[k]; }); }
  function newBooking(d, src, raw, at, serial) {
    var b = { id: 'IB-' + (serial || ++st.seq.bk), co: d.owner || me().co, by: me().person, role: me().id, at: at, src: src || 'manual', raw: raw || '', canceled: false };
    syncBooking(b, cleanCargo(d));
    st.bookings.push(b);
    queueMail('order', { booking: b }, at);
    return b;
  }
  /* What a request says goes back onto its order, except where the order goes: that stays its own. */
  function syncFromRequest(b, cc) {
    var part = {};
    BK_FIELDS.forEach(function (k) { if (k !== 'from' && k !== 'to') part[k] = cc[k]; });
    syncBooking(b, part);
  }
  /* every line on a trip is an order: lines typed straight into a trip get one, lines picked from the list keep theirs */
  function bookLines(trip, at, serial) {
    trip.cargo.forEach(function (c) {
      var b = c.booking && S.booking(c.booking);
      if (!b) { c.booking = newBooking(Object.assign({}, c, { day: E.tripDay(trip) }), 'trip', '', at, serial).id; serial = null; return; }
      syncBooking(b, { ref: c.ref, desc: c.desc, client: c.client, pallets: c.pallets, stackable: c.stackable, ptype: c.ptype, h: c.h, weight: c.weight, bill: c.bill });
    });
  }
  S.booking = function (id) { return st.bookings.filter(function (b) { return b.id === id; })[0] || null; };
  /* the trucks an order rides on, in the order it rides them */
  S.bookingLinks = function (b) {
    var out = [];
    st.trips.forEach(function (t) {
      if (t.status === 'canceled') return;
      t.cargo.forEach(function (c) { if (c.booking === b.id) out.push({ trip: t, cargo: c }); });
    });
    return out.sort(function (x, y) { return x.trip.stops[0].arrive - y.trip.stops[0].arrive; });
  };
  /* the part of an order's way no truck covers yet: { from, to }, or null when it is covered to the end */
  S.bookingNext = function (b, links) {
    links = links || S.bookingLinks(b);
    if (!links.length) return { from: b.from, to: b.to };
    var last = links[links.length - 1].cargo;
    return hub(last.to) === hub(b.to) ? null : { from: last.to, to: b.to };
  };
  /* where an order stands, read off the truck it rides on: { status, links, next, req, trip } */
  S.bookingState = function (b) {
    if (b.canceled) return { status: 'canceled', links: [], next: null, req: null, trip: null };
    var links = S.bookingLinks(b), next = S.bookingNext(b, links);
    var q = st.requests.filter(function (x) { return x.cargo.booking === b.id && (x.status === 'pending' || x.status === 'changes'); })[0] || null;
    var asked = q ? (q.status === 'changes' ? 'changes' : 'requested') : 'open', status = asked;
    var off = links.every(function (l) { return l.trip.status === 'done'; });
    if (links.length && !(off && next)) {
      status = off ? 'delivered' : links.some(function (l) { return l.trip.status === 'transit'; }) ? 'transit' : links.some(function (l) { return l.cargo.actual != null; }) ? 'loaded' : 'planned';
    }
    var on = links.filter(function (l) { return l.trip.status !== 'done'; })[0] || links[links.length - 1];
    return { status: status, links: links, next: next, req: q, trip: on ? on.trip : q ? S.trip(q.trip) : null };
  };
  /* all orders, the newest first, each with where it stands. What a role may not read of the other company's is left out */
  S.orders = function (roleId) {
    return st.bookings.map(function (b) { return { b: S.cargoView(roleId, b), st: S.bookingState(b) }; })
      .sort(function (x, y) { return (y.b.at - x.b.at) || (Number(serialOf(y.b.id)) - Number(serialOf(x.b.id))); });
  };
  /* an order as something to look for a truck with */
  S.bookingReq = function (b) {
    var next = S.bookingNext(b) || b;
    return { owner: b.co, booking: b.id, pallets: b.pallets, stackable: b.stackable, ptype: b.ptype, h: b.h, weight: b.weight, from: next.from, to: next.to,
             day: b.day, readyAt: b.readyAt, dueBy: b.dueBy, fragile: b.fragile };
  };
  /* ... and as a request or a line on a truck would carry it */
  S.bookingCargo = function (b) {
    return Object.assign(S.bookingReq(b), { ref: b.ref, desc: b.desc, client: b.client, contact: b.contact, win: b.win, settle: b.settle || 'bill', quote: b.quote, bill: b.bill, note: b.note || '' });
  };
  /* the trucks an order could go on, best first: the company's own that go the same way, and the other company's with
     space on offer */
  S.suggest = function (b) { return E.match(S.visibleTrips(TS.opsRole(b.co)), S.bookingReq(b), { now: st.clock }); };
  /* anyone who works with freight may enter an order; it belongs to their company */
  S.canOrder = function (roleId) { return TS.ROLES[roleId].kind !== 'fin'; };
  /* an order can be changed by its own company until a truck or a request has it */
  S.canEditOrder = function (roleId, b) { return S.canOrder(roleId) && TS.ROLES[roleId].co === b.co && S.bookingState(b).status === 'open'; };
  S.createBooking = act(function (d, opt) {
    var o = opt || {};
    return newBooking(Object.assign({ owner: me().co }, d), o.src || 'manual', o.raw || '', stamp(null));
  });
  S.updateBooking = act(function (id, patch) { var b = S.booking(id); syncBooking(b, cleanCargo(Object.assign({}, b, patch))); return b; });
  S.cancelBooking = act(function (id) { S.booking(id).canceled = true; });
  /* put an order on one of the company's own trucks while that truck is still being planned */
  S.canAssign = function (roleId, trip) {
    var r = TS.ROLES[roleId];
    return r.kind === 'ops' && r.co === trip.owner && ['draft', 'ready', 'open'].indexOf(trip.status) >= 0;
  };
  S.assignBooking = act(function (bookingId, tripId) {
    var b = S.booking(bookingId), trip = S.trip(tripId), veh = E.veh(trip), leg = S.bookingCargo(b), plan = E.planStops(trip, leg.from, leg.to);
    if (!plan.sameFrom || !plan.sameTo) return { ok: false, why: '这趟车只跑 ' + E.lane(trip) + '，和订单的路线不一样。' };
    var line = { id: 'c' + (trip.cargo.length + 1), owner: b.co, booking: b.id, ref: b.ref, desc: b.desc, client: b.client, contact: b.contact, bill: b.bill, pallets: b.pallets, stackable: b.stackable, ptype: b.ptype, h: b.h,
                 weight: b.weight != null ? b.weight : b.pallets * R.defaultLbs, from: plan.from, to: plan.to, actual: null };
    var base = E.loadPlan(trip), lp = E.loadPlan(trip, { extra: [line] }), need = E.positionsFor(line, veh);
    if (need > base.freeAll || lp.overflow) return { ok: false, why: '装不下：需要 ' + E.pos(need) + ' 个板位，这趟车只剩 ' + base.freeAll + ' 个。' };
    if (lp.overweight) return { ok: false, why: '会超重：加上这批货约 ' + E.num(lp.weight) + ' lbs，限重 ' + E.num(lp.maxLbs) + ' lbs。' };
    var at = stamp(trip);
    trip.cargo.push(line);
    log(trip, at, 'act', '加入订单 ' + b.id + '：' + b.pallets + ' 板', 'ops');
    return { ok: true, free: E.loadPlan(trip).free };
  });

  /* ------------------------------------------------------- on the floor */
  function done(trip, type, at) { closeTasks(trip, ofType(type), at); }

  S.whStage = act(function (taskId) {
    var t = S.task(taskId), trip = S.trip(t.trip), at = stamp(trip), co = t.data.co;
    closeTasks(trip, function (k) { return k.id === taskId; }, at);
    log(trip, at, 'act', coName(co) + ' 仓库已备货：' + pallets(trip, co) + ' 板');
    notify(crewOf(trip), trip, coName(co) + ' 仓库已备好 ' + trip.id + ' 的 ' + pallets(trip, co) + ' 板货', at);
  });

  function raise(trip, kind, text, at, needsHandling) {
    var x = { id: 'x' + (++st.seq.exc), kind: kind, text: text, at: at, by: me().person, role: me().id, resolved: !needsHandling, info: !needsHandling };
    trip.exceptions.push(x);
    log(trip, at, 'exc', text);
    notify(crewOf(trip), trip, trip.id + ' 异常：' + text, at);
    if (needsHandling) addTask(trip, 'handle_exception', TS.opsRole(trip.owner), '处理异常：' + text, at + 30, { exc: x.id }, at);
    if (kind !== 'delay') queueMail('issue', { trip: trip, issue: text }, at);
    return x;
  }

  /* what really went in, line by line. actuals: { cargoId: pallets } */
  S.whLoad = act(function (tripId, actuals, note) {
    var trip = S.trip(tripId);
    loadUp(trip, actuals, note, stamp(trip, E.origin(trip).arrive + 20));
  });
  function loadUp(trip, actuals, note, at) {
    var o = E.origin(trip), lines = aboard(trip);
    lines.forEach(function (c) { c.actual = actuals && actuals[c.id] != null ? Number(actuals[c.id]) : c.pallets; });
    o.act = { load: at };
    done(trip, 'wh_stage', at); done(trip, 'wh_load', at);                      // what is aboard was ready
    trip.status = 'loading';
    log(trip, at, 'act', E.locLabel(o.loc) + ' 已装车：实际 ' + loadedN(trip) + ' 板（计划 ' + pallets(trip) + ' 板）');
    addTask(trip, 'wh_depart', TS.whRole(o.loc), '发车，拍照', o.depart, { loc: o.loc }, at);
    notify(crewOf(trip), trip, trip.id + ' 已装车：实际 ' + loadedN(trip) + ' 板', at);
    var diff = lines.filter(function (c) { return c.actual !== c.pallets; });
    if (diff.length) raise(trip, 'qty', '货量变化：' + diff.map(function (c) { return (c.booking || coName(c.owner)) + ' 计划 ' + c.pallets + ' 板，实际 ' + c.actual + ' 板'; }).join('；') + (note ? '。' + note : ''), at, true);
    else if (note) log(trip, at, 'act', '装车备注：' + note);
  }

  /* the time to offer for a truck that leaves: now, in the demo never before it was meant to */
  S.departTime = function (trip) { return Math.max(st.clock, (trip.lastAt || 0) + 1, E.origin(trip).depart); };
  /* left: when it really left, if not now. This is what sends the e-mail. */
  S.depart = act(function (tripId, note, left) {
    var trip = S.trip(tripId), o = E.origin(trip), d = E.dest(trip), day = E.tripDay(trip), role = receiver(trip), at;
    if (trip.status === 'confirmed') loadUp(trip, null, '', stamp(trip, o.arrive + 20));      // nobody ticked "loaded": it left as planned
    at = stamp(trip, o.depart);
    if (left == null) left = at;
    o.act = Object.assign({}, o.act, { depart: left, load: Math.min(o.act.load, left) });
    if (left - o.depart >= 15) trip.delayMin = Math.max(trip.delayMin || 0, left - o.depart); // it left late, so it arrives late
    trip.status = 'transit'; trip.exec = { i: 1, phase: 'enroute' };
    done(trip, 'wh_depart', at);
    var eta = d.arrive + (trip.delayMin || 0);
    log(trip, at, 'act', '已从 ' + E.locLabel(o.loc) + ' 发车，预计 ' + E.tRel(eta, day) + ' 到 ' + E.locLabel(d.loc) + (note ? '。' + note : ''));
    addTask(trip, 'wh_receive', role, (TS.ROLES[role].kind === 'wh' ? '到达收货 ' : '确认送达 ' + E.locLabel(d.loc) + '：') + loadedN(trip) + ' 板，拍照', eta + d.dwell, { loc: d.loc }, at);
    notify(crewOf(trip), trip, trip.id + ' 已发车，预计 ' + E.tRel(eta, day) + ' 到 ' + E.locLabel(d.loc), at);
    queueMail('preload', { trip: trip }, at);
  });

  /* the freight is at the far end: the trip is over, and the money work begins */
  S.receive = act(function (tripId, note) {
    var trip = S.trip(tripId), d = E.dest(trip), at = stamp(trip, d.arrive + (trip.delayMin || 0) + 15), n = loadedN(trip);
    d.act = { arrive: at };
    trip.status = 'done'; trip.exec = { i: 1, phase: 'end' };
    done(trip, 'wh_receive', at);
    log(trip, at, 'act', E.locLabel(d.loc) + ' 已收货：' + n + ' 板，车次完成' + (note ? '。' + note : ''));
    notify(crewOf(trip), trip, trip.id + ' 已到 ' + E.locLabel(d.loc) + '，收货 ' + n + ' 板', at);
    var fee = S.fee(trip);
    if (fee) addTask(trip, 'issue_bill', finRole(trip.owner), '核对费用并出账（搭车 ' + fee.pallets + ' 板）', at + 24 * 60, {}, at);
    if (S.cwRelevant(trip) && S.cwOf(trip).status === 'none') addTask(trip, 'cw_push', 'ags_fin', '推送 ' + TS.CFG.erp + ' 开文件', at + 24 * 60, {}, at);
    queueMail('arrive', { trip: trip }, at);
  });

  S.reportDelay = act(function (tripId, minutes, note) {
    var trip = S.trip(tripId), at = stamp(trip), t = openTask(trip, 'wh_receive'), before = E.dest(trip).arrive + (trip.delayMin || 0);
    trip.delayMin = (trip.delayMin || 0) + minutes;
    if (t) t.due += minutes;
    raise(trip, 'delay', '预计晚到 ' + E.dur(minutes) + (note ? '：' + note : ''), at, false);
    /* the people who were told that it left are told again; before it has left there is no e-mail to correct */
    if (trip.status === 'transit') queueMail('delay', { trip: trip, issue: note, before: before }, at);
  });

  /* kind: qty | nofit | damage | other */
  S.reportException = act(function (tripId, kind, text) {
    var trip = S.trip(tripId), at = stamp(trip), head = kind === 'nofit' ? '装不下：' : kind === 'qty' ? '货量变化：' : kind === 'damage' ? '货物破损：' : '';
    return raise(trip, kind, head + text, at, true);
  });

  S.resolveException = act(function (tripId, excId, note) {
    var trip = S.trip(tripId), at = stamp(trip), x = trip.exceptions.filter(function (e) { return e.id === excId; })[0];
    if (!x) return;
    x.resolved = true; x.resolvedAt = at; x.resolvedBy = me().person; x.resolution = note || '';
    closeTasks(trip, function (k) { return k.type === 'handle_exception' && k.data.exc === excId; }, at);
    log(trip, at, 'act', '异常已处理：' + (note || '已确认'));
    notify(crewOf(trip), trip, trip.id + ' 的异常已处理：' + (note || '已确认'), at);
  });

  /* -------------------------------------------------------------- photos */
  /* Pictures of the freight and the truck: at loading, when the truck leaves, when it arrives, and of something that is
     wrong. Everyone on the trip sees them. list: [{ thumb, key }] or [{ pic }]; thumb is a small picture kept with the trip,
     key where the page keeps the large one, pic the name of a sample that comes with the demo. */
  S.PHASES = [['load', '取货装车'], ['depart', '出车'], ['arrive', '到达'], ['issue', '异常']];
  S.phaseName = function (id) { var p = S.PHASES.filter(function (x) { return x[0] === id; })[0]; return p ? p[1] : ''; };
  S.addPhotos = act(function (tripId, phase, list, exc) {
    var trip = S.trip(tripId), at = stamp(trip), m = me();
    trip.photos = trip.photos || [];
    var made = list.map(function (p) {
      var o = { id: 'p' + (++st.seq.ph), phase: phase, at: at, who: m.person, role: m.id, thumb: p.thumb || '', key: p.key || '', pic: p.pic || '', exc: exc || null };
      trip.photos.push(o);
      return o;
    });
    if (made.length) log(trip, at, 'pic', '上传照片 ' + made.length + ' 张（' + S.phaseName(phase) + '）');
    return made;
  });
  /* the phase a photo belongs to when somebody just takes one */
  S.phaseNow = function (trip) { return trip.status === 'transit' || trip.status === 'done' ? 'arrive' : trip.status === 'loading' ? 'depart' : 'load'; };
  S.removePhoto = act(function (tripId, id) {
    var trip = S.trip(tripId);
    trip.photos = (trip.photos || []).filter(function (p) { return !(p.id === id && p.who === me().person); });      // whoever took it may take it back
  });

  /* -------------------------------------------------------------- e-mails */
  /* Nothing is sent. What the system would hand to Power Automate is written into the outbox, so the settings can be
     tried before the connection exists. */
  S.mailSet = function (id) {
    var d = TS.MAILS.filter(function (m) { return m.id === id; })[0], c = st.mail.set[id] || {};
    return { id: id, name: d.name, when: d.when, same: d.same || '', on: c.on != null ? c.on : d.on !== false, to: d.same ? S.mailSet(d.same).to : c.to || d.to, subject: c.subject != null ? c.subject : d.subject, body: c.body != null ? c.body : d.body, changed: c.subject != null || c.body != null };
  };
  S.setMail = function (id, patch) { st.mail.set[id] = Object.assign({}, st.mail.set[id], patch); S.save(); };
  S.resetMail = function (id) { var c = st.mail.set[id]; if (c) { delete c.subject; delete c.body; } S.save(); };
  /* the address book: one list for each office, one for each warehouse */
  S.mailBook = function () {
    var out = [];
    function add(k, label, box, co) { out.push({ k: k, label: label, mail: st.mail.book[k] != null ? st.mail.book[k] : 'demo.' + box + '@' + TS.CFG.mailDomains[co], co: co }); }
    add('ags_ops', 'AGS 运营', 'ops', 'AGS'); add('spx_ops', 'SpeedX 运营', 'ops', 'SPX'); add('ags_fin', 'AGS 财务', 'finance', 'AGS');
    TS.BRANCH_ORDER.forEach(function (h) { ['AGS', 'SPX'].forEach(function (co) { add(TS.whOf(co, h), TS.LOCS[TS.whOf(co, h)].name, h.toLowerCase() + '.warehouse', co); }); });
    return out;
  };
  S.setMailBook = function (k, text) { st.mail.book[k] = String(text || '').trim(); S.save(); };
  /* a group of the settings, as addresses. The warehouses depend on the truck: the dock at that end, and the rider's
     dock beside it when it has freight aboard */
  function addresses(group, x) {
    var keys = [group];
    if (group === 'origin' || group === 'dest') {
      if (!x.trip) keys = x.booking ? [group === 'origin' ? x.booking.from : x.booking.to] : [];
      else {
        var s = group === 'origin' ? E.origin(x.trip) : E.dest(x.trip), other = TS.other(x.trip.owner);
        keys = [s.loc];
        if (aboard(x.trip, other).length && TS.BRANCHES[hub(s.loc)]) keys.push(TS.whOf(other, hub(s.loc)));
      }
    }
    var out = [];
    S.mailBook().forEach(function (b) { if (keys.indexOf(b.k) >= 0) b.mail.split(/[,;，；\s]+/).forEach(function (m) { if (m && out.indexOf(m) < 0) out.push(m); }); });
    return out;
  }
  function two(n) { return n < 10 ? '0' + n : '' + n; }
  function when(min) { var d = E.realDate(E.dayOf(min)); return two(d.getMonth() + 1) + '/' + two(d.getDate()) + '/' + d.getFullYear() + ' ' + E.hm(min); }
  /* the e-mails are in English, also when a reason was picked from the Chinese page */
  function english(s) { return s && TS.I18N && TS.I18N.tr ? TS.I18N.tr(s) : s || ''; }
  /* an e-mail of this type about this trip or order, written out: { to, subject, body }. x: { trip | booking, at: when it
     leaves, issue: what is wrong, before: the arrival that was expected until now }. draft: a template that is still
     being typed, { subject, body } */
  S.writeMail = function (id, x, draft) {
    var m = Object.assign(S.mailSet(id), draft), t = x.trip, b = x.booking, v = {}, to = [], o, d;
    if (t) {
      o = E.origin(t); d = E.dest(t);
      v = { truck: t.id, lane: TS.LOCS[o.loc].code + '-' + TS.LOCS[d.loc].code, pallets: loadedN(t), from: TS.LOCS[o.loc].code, to: TS.LOCS[d.loc].code, carrier: [t.carrier, t.truckNo].filter(Boolean).join(', '),
            loading: when(o.arrive), departed: when(x.at != null ? x.at : o.act && o.act.depart != null ? o.act.depart : o.depart), eta: when(d.arrive + (t.delayMin || 0)), before: when(x.before != null ? x.before : d.arrive),
            order: aboard(t).map(function (c) { return c.booking; }).join(', '), by: t.lead, issue: english(x.issue),
            orders: aboard(t).map(function (c) { return (c.booking || '') + ' | ' + coName(c.owner) + ' | ' + E.loaded(c) + ' pallets | labels ' + labelSpan(t, c); }).join('\n') };
    } else if (b) {
      v = { order: b.id, by: b.by, pallets: b.pallets, lane: TS.LOCS[b.from].code + '-' + TS.LOCS[b.to].code, from: TS.LOCS[b.from].code, to: TS.LOCS[b.to].code, truck: '', carrier: '', loading: '', departed: '', eta: '', before: '', issue: '',
            orders: b.id + ' | ' + coName(b.co) + ' | ' + b.pallets + ' pallets' };
    }
    function fill(s) { return String(s).replace(/\{\{\s*(\w+)\s*\}\}/g, function (all, k) { return v[k] == null ? all : v[k] === '' ? '-' : v[k]; }); }
    /* a correction goes to whoever got the first one, under the same subject */
    if (m.same) v.prior = t && t.mail ? t.mail.subject : S.writeMail(m.same, x).subject;
    if (m.same && t && t.mail) to = t.mail.to.slice();
    else m.to.forEach(function (g) { addresses(g, x).forEach(function (a) { if (to.indexOf(a) < 0) to.push(a); }); });
    return { to: to, subject: fill(m.subject), body: fill(m.body) };
  };
  function labelSpan(trip, c) {
    var l = E.labels(trip).filter(function (x) { return x.cargo === c.id && !x.missing; });
    return !l.length ? '-' : l[0].code + (l.length > 1 ? ' to ' + l[l.length - 1].code : '');
  }
  S.labelSpan = labelSpan;
  function queueMail(id, x, at) {
    if (!S.mailSet(id).on) return;
    var m = S.writeMail(id, x);
    if (!m.to.length) return;
    if (id === 'preload') x.trip.mail = { subject: m.subject, to: m.to };                   // what a correction starts from
    st.outbox.push({ id: 'e' + (++st.seq.mail), type: id, at: at, trip: x.trip ? x.trip.id : '', order: x.booking ? x.booking.id : '', to: m.to, subject: m.subject, body: m.body });
    if (st.outbox.length > 40) st.outbox.shift();
  }
  S.dropMail = function (id) { st.outbox = st.outbox.filter(function (m) { return m.id !== id; }); S.save(); };

  /* ------------------------------------------------------------- messages */
  /* opt.internal: a note only the writer's own office sees (never the other company or the warehouses).
     opt.to: roles the message is addressed to. Everyone else on the trip still sees it; a role that may not see the trip
     is skipped. */
  S.message = act(function (tripId, text, opt) {
    var trip = S.trip(tripId), at = stamp(trip), all = running(trip), m = me();
    if (opt && opt.internal) {
      log(trip, at, 'msg', text, m.co);
      notify(TS.ROLE_ORDER.filter(function (r) { return TS.ROLES[r].co === m.co && TS.ROLES[r].kind !== 'wh'; }), trip, m.person + '（' + trip.id + ' · 内部备注）：' + text, at);
      return;
    }
    var to = ((opt && opt.to) || []).filter(function (r) { return !!TS.ROLES[r] && (all || TS.ROLES[r].kind !== 'wh') && S.canSee(r, trip); });
    log(trip, at, 'msg', text, all ? 'all' : 'ops');
    if (to.length) st.activity[st.activity.length - 1].to = to;
    notify(to, trip, m.person + '（' + trip.id + '）@' + '你：' + text, at);
    notify((all ? crewOf(trip) : opsOf(trip)).filter(function (r) { return to.indexOf(r) < 0; }), trip, m.person + '（' + trip.id + '）：' + text, at);
    return to;
  });

  /* ------------------------------------------------- comments on a step (批注) */
  /* Anyone working on a trip can leave a comment at its origin, its destination or on a line of its manifest, and anyone
     else can reply: a short thread that stays with the step instead of getting lost in chat.
     anchor: "stop:<loc>:<kind>" for a stop, "line:<cargo id>" for a line of freight (the two offices only). */
  S.anchorLabel = function (trip, anchor) {
    var p = String(anchor).split(':');
    if (p[0] === 'stop') return (p[2] === 'pickup' ? '起点 ' : '终点 ') + E.locLabel(p[1]);
    var c = trip.cargo.filter(function (x) { return x.id === p[1]; })[0];
    return c ? '货物 · ' + (c.booking || coName(c.owner)) + ' · ' + c.pallets + ' 板' : '货物';
  };
  function officeOnly(anchor) { return String(anchor).indexOf('line:') === 0; }
  S.canComment = function (roleId, trip, anchor) {
    return trip.status !== 'canceled' && S.canSee(roleId, trip) && (!officeOnly(anchor) || TS.ROLES[roleId].kind !== 'wh');
  };
  /* the threads on one anchor, oldest first: [{ ...comment, replies: [...] }] */
  S.comments = function (tripId, anchor, roleId) {
    var trip = S.trip(tripId);
    if (!trip || (officeOnly(anchor) && roleId && TS.ROLES[roleId].kind === 'wh')) return [];
    var all = (trip.comments || []).filter(function (m) { return m.anchor === anchor; });
    return all.filter(function (m) { return !m.parent; }).map(function (m) {
      return Object.assign({}, m, { replies: all.filter(function (x) { return x.parent === m.id; }) });
    });
  };
  S.addComment = act(function (tripId, anchor, text, parentId) {
    var trip = S.trip(tripId), at = stamp(trip), m = me(), office = officeOnly(anchor);
    trip.comments = trip.comments || [];
    var parent = parentId ? trip.comments.filter(function (x) { return x.id === parentId; })[0] : null;
    if (parent && parent.parent) parent = trip.comments.filter(function (x) { return x.id === parent.parent; })[0];      // one level of replies
    var c = { id: 'm' + (++st.seq.cm), anchor: anchor, parent: parent ? parent.id : null, at: at, role: m.id, who: m.person, co: m.co, text: text, resolved: false };
    trip.comments.push(c);
    if (parent) parent.resolved = false;
    log(trip, at, 'cmt', (parent ? '回复 ' + parent.who + '：' : '') + text, running(trip) && !office ? 'all' : 'ops');
    st.activity[st.activity.length - 1].anchor = anchor;
    var roles = opsOf(trip);
    if (!office) docksOf(trip).forEach(function (r) { if (S.canSee(r, trip)) roles.push(r); });
    notify(roles, trip, m.person + (parent ? ' 回复了 ' + parent.who : ' 留了评论') + '（' + trip.id + ' · ' + S.anchorLabel(trip, anchor) + '）：' + text, at);
    return c;
  });
  S.resolveComment = act(function (tripId, id, on) {
    var trip = S.trip(tripId), c = (trip.comments || []).filter(function (x) { return x.id === id; })[0];
    if (c) { c.resolved = on !== false; c.resolvedBy = c.resolved ? me().person : null; }
    return c;
  });

  /* a one-click reminder to whoever holds an open task */
  S.nudge = act(function (taskId) {
    var t = S.task(taskId), trip = S.trip(t.trip), at = stamp(trip), r = TS.ROLES[t.role];
    t.nudgedAt = at; t.nudges = (t.nudges || 0) + 1;
    log(trip, at, 'act', '提醒 ' + r.label + '：' + t.title, INTERNAL.indexOf(t.type) >= 0 ? r.co : (running(trip) ? 'all' : 'ops'));
    notify([t.role], trip, me().person + ' 提醒你处理 ' + trip.id + '：' + t.title, at);
    return t;
  });

  /* ---------------------------------------------------------------- money */
  S.setRule = act(function (patch) { Object.assign(st.billing.rule, patch); });

  /* The truck's owner states what the ride costs. mode "bill": the owner invoices the rider. mode "pay": the rider
     pays the trucking company its share directly, and the statement only records the split. */
  S.issueBill = act(function (tripId) {
    var trip = S.trip(tripId), fee = S.fee(trip), at = stamp(trip), prev = st.billing.bills[tripId];
    var b = st.billing.bills[tripId] = { status: 'issued', no: 'TSB-' + serialOf(tripId), amount: fee.amount, formula: fee.formula, pallets: fee.pallets,
                                         payee: fee.payee, payer: fee.rider, mode: fee.settle, carrier: fee.carrier, issuedAt: at, issuedBy: me().person, notes: (prev && prev.notes) || [] };
    closeTasks(trip, ofType('issue_bill'), at);
    addTask(trip, 'confirm_bill', finRole(b.payer), '确认账单 ' + b.no + '：' + E.usd(b.amount), at + 24 * 60, {}, at);
    log(trip, at, 'act', '已出账 ' + b.no + '：搭车费用 ' + E.usd(b.amount) + '（' + b.formula + '，' + TS.SETTLE[b.mode].short + '）', 'ops');
    notify([finRole(b.payer), TS.opsRole(b.payer)], trip, coName(b.payee) + ' 出账 ' + b.no + '（' + trip.id + '）：' + E.usd(b.amount) + '，等你确认', at);
    return b;
  });
  S.confirmBill = act(function (tripId) {
    var trip = S.trip(tripId), b = st.billing.bills[tripId], at = stamp(trip);
    b.status = 'confirmed'; b.confirmedAt = at; b.confirmedBy = me().person;
    closeTasks(trip, ofType('confirm_bill'), at);
    addTask(trip, 'settle_bill', 'ags_fin', '结算账单 ' + b.no + '：' + E.usd(b.amount), at + 3 * 24 * 60, {}, at);
    log(trip, at, 'act', '已确认账单 ' + b.no + '：' + E.usd(b.amount), 'ops');
    notify([finRole(b.payee), 'ags_fin'], trip, coName(b.payer) + ' 已确认账单 ' + b.no + '（' + E.usd(b.amount) + '）', at);
  });
  S.settleBill = act(function (tripId) {
    var trip = S.trip(tripId), b = st.billing.bills[tripId], at = stamp(trip);
    b.status = 'settled'; b.settledAt = at;
    closeTasks(trip, ofType('settle_bill'), at);
    log(trip, at, 'act', '账单 ' + b.no + ' 已结算', 'ops');
    notify(['spx_ops'], trip, '账单 ' + b.no + '（' + trip.id + '）已结算', at);
  });
  /* a note on the amount that both companies see, so questions about money stay next to the number */
  S.billNote = act(function (tripId, text) {
    var trip = S.trip(tripId), at = stamp(trip), m = me(), fee = S.fee(trip);
    var b = st.billing.bills[tripId] || (st.billing.bills[tripId] = { status: 'none', notes: [] });
    b.notes = b.notes || [];
    b.notes.push({ at: at, by: m.person, co: m.co, role: m.id, text: text });
    log(trip, at, 'msg', '费用备注：' + text, 'ops');
    if (fee) notify([finRole(TS.other(m.co)), TS.opsRole(TS.other(m.co))], trip, m.person + ' 在 ' + trip.id + ' 的费用上留了备注：' + text, at);
  });

  /* --------------------------------------------------------- cost allocation */
  /* how a truck's cost is spread over the freight on it: { basis: pallets | volume | weight | manual, manual: { cargoId: % } } */
  S.allocOf = function (trip, co) { var a = (trip.alloc && trip.alloc[co]) || {}; return { basis: a.basis || 'pallets', manual: Object.assign({}, a.manual) }; };
  function allocLines(trip, co) { return E.cargoOf(trip).filter(function (c) { return trip.owner === co || c.owner === co; }); }
  /* What company co spreads on this trip, and over which lines. Its own truck: what the truck costs, over everything
     on it. A ride on the other company's truck: what the ride costs, over its own freight. Each company sees only
     its own allocation. */
  S.allocView = function (trip, co) {
    var own = trip.owner === co, fee = S.fee(trip);
    var a = E.allocate(allocLines(trip, co), own ? (trip.cost && trip.cost.linehaul) || 0 : (fee ? fee.amount : 0), S.allocOf(trip, co));
    a.own = own; a.fee = fee; a.bookings = E.allocBookings(a.rows);
    return a;
  };
  /* patch: { basis } or { manual: { cargoId: % } }. Going over to "by hand" starts from the split that is on screen. */
  S.setAlloc = function (tripId, co, patch) {
    var trip = S.trip(tripId);
    if (!trip) return null;
    var a = S.allocOf(trip, co);
    if (patch.basis && patch.basis !== a.basis) {
      if (patch.basis === 'manual' && !Object.keys(a.manual).length) {
        var cur = E.allocate(allocLines(trip, co), 100, { basis: a.basis }), left = 1000;
        cur.rows.forEach(function (r, i) { var p = i === cur.rows.length - 1 ? left : Math.round(r.pct * 10); left -= p; a.manual[r.c.id] = Math.max(0, p) / 10; });
      }
      a.basis = patch.basis;
    }
    if (patch.manual) Object.keys(patch.manual).forEach(function (k) { a.manual[k] = Math.max(0, Math.min(100, Number(patch.manual[k]) || 0)); });
    trip.alloc = trip.alloc || {};
    trip.alloc[co] = a;
    S.save();
    return a;
  };

  /* ------------------------------------------------- push to CargoWise (AGS) */
  /* AGS opens a file for a trip when AGS pays for the truck or rides on SpeedX's. Lines are either what AGS bills
     (rev) or what AGS pays (cost), each with the organisation it is billed to or paid to and a note. */
  S.cwRelevant = function (trip) {
    if (!running(trip)) return false;
    return trip.owner === 'AGS' || trip.cargo.some(function (c) { return c.owner === 'AGS'; });
  };
  /* AGS's freight on the truck, as CargoWise shipments: one per booking. A booking keeps its Shipment # for life, so
     a booking that rides two trucks appears on two consols under the same number. */
  function shipmentsOf(trip, old) {
    var known = {};
    (old || []).forEach(function (x) { known[x.cargo] = x.no; });
    return E.cargoOf(trip).filter(function (c) { return c.owner === 'AGS'; }).map(function (c) {
      var b = S.booking(c.booking);
      return { cargo: c.id, booking: c.booking, ref: c.ref, client: c.client, pallets: c.actual != null ? c.actual : c.pallets, weight: c.weight, from: c.from, to: c.to,
               no: known[c.id] || (b && b.cwNo) || '' };
    });
  }
  /* The file as CargoWise holds it: the truck is a Consol, each AGS order on it a Shipment, the way it goes its Leg.
     A charge belongs to one shipment (sh = its booking: what the customer is billed) or to the consol (sh = '':
     the linehaul and what is settled with SpeedX). */
  S.cwDefault = function (trip) {
    var fee = S.fee(trip), lines = [], carrier = TS.CARRIERS[trip.carrier] || '', lane = E.lane(trip);
    function line(code, desc, kind, org, amount, note, sh) { lines.push({ code: code, desc: desc, kind: kind, org: org, amount: amount, note: note || '', sh: sh || '' }); }
    E.cargoOf(trip).forEach(function (c) {
      if (c.owner === 'AGS' && c.bill) line('FRT', '运费 ' + lane + ' · ' + (c.ref || c.pallets + ' 板'), 'rev', TS.CLIENTS[c.client] || '', c.bill, c.client ? '向客户 ' + c.client + ' 收' : '', c.booking);
    });
    if (trip.owner === 'AGS') {
      var paidDirect = fee && fee.settle === 'pay' ? fee.amount : 0;
      line('LHL', '干线运费 ' + lane, 'cost', carrier, Math.max(0, (trip.cost.linehaul || 0) - paidDirect),
        paidDirect ? 'SpeedX 分摊的 ' + E.usd(paidDirect) + ' 由对方直接付卡车公司（PAY trucker）' : (trip.cost.note || ''));
      if (fee && fee.settle !== 'pay') {
        line('SHR', '共享空间费 ' + fee.pallets + ' 板', 'rev', 'SPEEDXORD', fee.amount, fee.formula);
      }
    } else if (fee) {
      if (fee.settle === 'pay') line('LHL', '干线分摊 ' + lane + '（直接付卡车公司）', 'cost', carrier, fee.amount, 'PAY trucker · ' + fee.formula);
      else line('SHR', '共享空间费 ' + fee.pallets + ' 板（搭 SpeedX 车）', 'cost', 'SPEEDXORD', fee.amount, 'BILL · ' + fee.formula);
    }
    return { status: 'none', consolNo: '', shipmentNo: '', shipments: shipmentsOf(trip), branch: hub(E.origin(trip).loc),
             dept: TS.CW_DEPTS[0], lines: lines, note: '', log: [], pushedAt: null };
  };
  S.cwOf = function (trip) {
    if (!trip.cw) return S.cwDefault(trip);
    var cw = JSON.parse(JSON.stringify(trip.cw));
    cw.shipments = shipmentsOf(trip, cw.shipments);
    return cw;
  };
  S.cwMissing = function (cw) {
    var miss = [];
    if (!cw.branch) miss.push('分部 Branch');
    if (!cw.dept) miss.push('部门 Department');
    if (!cw.lines.length) miss.push('至少一条费用');
    cw.lines.forEach(function (l, i) {
      var n = '费用第 ' + (i + 1) + ' 行';
      if (!l.code) miss.push(n + '的 Charge code');
      if (!l.org) miss.push(n + '的对象（组织代码）');
      if (!(Number(l.amount) > 0)) miss.push(n + '的金额');
    });
    return miss;
  };
  S.cwSave = act(function (tripId, data) {
    var trip = S.trip(tripId), cur = S.cwOf(trip);
    var next = Object.assign({}, cur, data);
    var changed = JSON.stringify([cur.branch, cur.dept, cur.lines, cur.shipmentNo, cur.note]) !== JSON.stringify([next.branch, next.dept, next.lines, next.shipmentNo, next.note]);
    if (cur.status === 'pushed' && changed) next.status = 'stale';
    trip.cw = next;
    return next;
  });
  S.cwPush = act(function (tripId) {
    var trip = S.trip(tripId), cw = Object.assign({}, S.cwOf(trip)), miss = S.cwMissing(cw);
    if (miss.length) return { ok: false, missing: miss };
    var at = stamp(trip), first = !cw.pushedAt;
    if (!cw.consolNo) cw.consolNo = 'C00' + (++st.seq.consol);
    cw.shipments.forEach(function (x) {
      var b = S.booking(x.booking);
      if (!x.no) x.no = (b && b.cwNo) || ('S00' + (++st.seq.cw));
      if (b && !b.cwNo) b.cwNo = x.no;
    });
    if (!cw.shipmentNo) cw.shipmentNo = cw.shipments.length ? cw.shipments[0].no : 'S00' + (++st.seq.cw);
    cw.status = 'pushed'; cw.pushedAt = at;
    var what = 'Consol ' + cw.consolNo + ' · ' + cw.shipments.length + ' 个 Shipment · ' + cw.lines.length + ' 条费用';
    cw.log = (cw.log || []).concat([{ at: at, by: me().person, text: (first ? '已进 ' + TS.CFG.erp + '：' : '已更新：') + what }]);
    trip.cw = cw;
    closeTasks(trip, ofType('cw_push'), at);
    log(trip, at, 'sys', (first ? '已推送 ' + TS.CFG.erp + ' 开文件：' : '已更新 ' + TS.CFG.erp + ' 文件：') + what, 'AGS');
    return { ok: true, first: first, consolNo: cw.consolNo, shipmentNo: cw.shipmentNo, shipments: cw.shipments.map(function (x) { return x.no; }) };
  });
  S.cwComplete = act(function (tripId) {
    var trip = S.trip(tripId), at = stamp(trip), cw = Object.assign({}, S.cwOf(trip));
    cw.status = 'completed';
    cw.log = (cw.log || []).concat([{ at: at, by: me().person, text: '标记 Completed，不再推送' }]);
    trip.cw = cw;
  });

  /* --------------------------------------------------------- small changes */
  S.setRole = function (id, acct) { st.role = id; st.acct = TS.seat(id, acct).acct; S.save(); };
  S.setHub = function (h) { st.hub = TS.BRANCHES[h] ? h : ''; S.save(); };                     // the station a warehouse looks at: '' for all
  S.readAll = function (roleId) { S.notesFor(roleId).forEach(function (n) { n.read = true; }); S.save(); };
  S.readOne = function (id) { st.notes.forEach(function (n) { if (n.id === id) n.read = true; }); S.save(); };
  S.setWelcomed = function () { st.welcomed = true; S.save(); };
})(typeof window !== 'undefined' ? window : globalThis);
