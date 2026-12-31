/* State and workflow. One object holds the whole demo (trips, requests, tasks, activity, notifications, bills); every
   change goes through a function here so that each step leaves the same trail a real system would: a status, an entry
   in the trip's activity, a task for whoever is next, and a notification to the people it concerns.

   People are "seats": a role at a station ("ags_ops@LAX"). Operations and warehouse staff belong to a station; finance
   and the driver's view work across stations ("ags_fin@"). Tasks and notifications are addressed to seats, so the
   LAX office never gets ORD's work and the other way round.

   The state is kept in localStorage so a refresh does not lose the demo; "重置演示" rebuilds it from the seed. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, R = TS.RULES;
  var S = TS.S = {};
  var st = null;
  var ctx = null;              // set while the seed replays history: { role, branch, at }
  var VERSION = 11;
  var CLOCK_CAP = TS.CFG.demoNow + 75;

  /* ------------------------------------------------------------ plumbing */
  S.blank = function () {
    return {
      v: VERSION, role: 'ags_ops', branch: 'ORD', clock: TS.CFG.demoNow, welcomed: false,
      seq: { bk: 5200, task: 0, act: 0, note: 0, cw: 941100, consol: 30410, exc: 0, cm: 0 },
      trips: [], bookings: [], requests: [], tasks: [], activity: [], notes: [],
      billing: { rule: { mode: 'per_pallet', perPallet: 45, perPalletMile: 0.22, extraStop: 35, basis: 'actual' }, bills: {} }
    };
  };
  S.get = function () { return st; };
  S.set = function (s) { st = s; };
  S.save = function () {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(TS.CFG.storageKey, JSON.stringify(st)); } catch (e) { /* private mode: the demo still runs */ }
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
  /* act as someone for the length of fn: "ags_ops@LAX", or just "ags_fin" */
  S.as = function (who, at, fn) {
    var p = String(who).split('@'), prev = ctx;
    ctx = { role: p[0], branch: p[1] || 'ORD', at: at };
    try { return fn(); } finally { ctx = prev; }
  };

  function me() { return ctx ? TS.seat(ctx.role, ctx.branch) : TS.seat(st.role, st.branch); }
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
  function seatId(roleId, branch) { var k = TS.ROLES[roleId].kind; return roleId + '@' + ((k === 'ops' || k === 'wh') ? (branch || 'ORD') : ''); }
  function log(trip, at, kind, text, aud) {
    var m = me();
    st.activity.push({ id: 'a' + (++st.seq.act), trip: trip.id, at: at, role: m.id, branch: m.branch, who: m.person, kind: kind, text: text, aud: aud || 'all' });
  }
  function notify(seats, trip, text, at) {
    var seen = {}, m = me(), mine = seatId(m.id, m.branch);
    seats.forEach(function (s) {
      if (!s || s === mine || seen[s]) return;
      seen[s] = 1;
      var p = s.split('@');
      st.notes.push({ id: 'n' + (++st.seq.note), to: p[0], branch: p[1] || null, trip: trip.id, text: text, at: at, read: false });
    });
  }
  function addTask(trip, type, who, title, due, data, at) {
    var p = who.split('@');
    var t = { id: 'k' + (++st.seq.task), trip: trip.id, type: type, role: p[0], branch: p[1] || null, title: title, due: due, data: data || {}, status: 'open', at: at, doneAt: null, doneBy: null };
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
  /* where a company's office for this trip sits: the truck's home station for its owner, the station the freight
     starts from for whoever rides along */
  function coBranch(trip, co) {
    if (co === trip.owner) return trip.branch;
    var c = trip.cargo.filter(function (x) { return x.owner === co; })[0];
    if (c) return hub(c.from);
    var q = st.requests.filter(function (x) { return x.trip === trip.id && x.from === co; })[0];
    return q ? q.branch : trip.branch;
  }
  function opsSeat(trip, co) { return seatId(TS.opsRole(co), coBranch(trip, co)); }
  function whSeat(loc) { var r = TS.whRole(loc); return r ? seatId(r, hub(loc)) : null; }
  function finSeat(trip, co) { return co === 'AGS' ? 'ags_fin@' : opsSeat(trip, 'SPX'); }      // who handles money for a company in the mockup
  function opsOf(trip) {
    var out = [opsSeat(trip, trip.owner)], other = TS.other(trip.owner);
    if (involved(trip, other)) out.push(opsSeat(trip, other));
    return out;
  }
  function loadedAt(trip, loc) { return E.cargoOf(trip).filter(function (c) { return c.from === loc; }); }
  function unloadedAt(trip, loc) { return E.cargoOf(trip).filter(function (c) { return c.to === loc; }); }
  /* warehouses the truck loads at, and warehouses that take freight off it at the far end */
  function whsOf(trip) { return E.pickups(trip).map(function (s) { return whSeat(s.loc); }).filter(Boolean); }
  function recvStops(trip) { return E.drops(trip).filter(function (s) { return TS.LOCS[s.loc].type === 'wh' && unloadedAt(trip, s.loc).length; }); }
  /* the office at each station the truck delivers to: they hear when it leaves, runs late and arrives */
  function destOf(trip) { return recvStops(trip).map(function (s) { var l = TS.LOCS[s.loc]; return seatId(TS.opsRole(l.co), l.hub); }); }
  function crewOf(trip) { return opsOf(trip).concat(destOf(trip), whsOf(trip), recvStops(trip).map(function (s) { return whSeat(s.loc); }), ['driver@']); }
  /* the people still working on the truck: a warehouse drops out once the truck has left its dock */
  function activeCrew(trip) {
    var whs = trip.stops.filter(function (s) { return s.kind !== 'via' && !(s.act && s.act.depart != null); }).map(function (s) { return whSeat(s.loc); }).filter(Boolean);
    return opsOf(trip).concat(destOf(trip), whs, ['driver@']);
  }
  function running(trip) { return ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0; }

  /* ------------------------------------------------------------- reading */
  S.role = function () { return TS.seat(st.role, st.branch); };
  S.branch = function () { return st.branch; };
  S.now = function () { return st.clock; };
  /* is this task / next step / notification addressed to the seat on screen? */
  S.mine = function (x) { var m = S.role(); return !!x && x.role === m.id && (x.branch == null || m.branch == null || x.branch === m.branch); };
  S.seatOf = function (x) { return TS.seat(x.role, x.branch); };
  S.trip = function (id) { return st.trips.filter(function (t) { return t.id === id; })[0] || null; };
  S.req = function (id) { return st.requests.filter(function (q) { return q.id === id; })[0] || null; };
  S.reqsOf = function (tripId) { return st.requests.filter(function (q) { return q.trip === tripId; }); };
  S.activeReq = function (tripId) {
    return st.requests.filter(function (q) { return q.trip === tripId && (q.status === 'pending' || q.status === 'changes'); })[0] || null;
  };
  S.reqInput = function (q) { return Object.assign({ owner: q.from }, q.cargo); };
  /* What a seat may read of a line of freight. The customer and what the customer is billed stay inside the company
     that owns the freight; the agreed ride fee is for the two offices, never for the docks or the driver. */
  S.cargoView = function (roleId, c, trip) {
    var r = TS.ROLES[roleId], office = r.kind === 'ops' || r.kind === 'fin', own = r.co === c.owner, o = Object.assign({}, c);
    if (!(office && own)) { delete o.client; delete o.bill; }
    if (!office) { delete o.quote; delete o.settle; }
    /* what the freight is: its owner knows, and so does the office that runs the truck it rides on */
    if (!own && !(office && trip && trip.owner === r.co)) { delete o.ref; delete o.desc; delete o.contact; }
    return o;
  };
  S.reqView = function (roleId, q) {
    var o = Object.assign({}, q);
    o.cargo = S.cargoView(roleId, Object.assign({ owner: q.from }, q.cargo), S.trip(q.trip));
    return o;
  };
  /* everyone with a part in a trip, in the order they come into it: [{ role, branch, part }] */
  S.people = function (trip) {
    var out = [], seen = {};
    function add(seat, part) {
      if (!seat) return;
      if (seen[seat]) { if (seen[seat].part.indexOf(part) < 0) seen[seat].part += ' · ' + part; return; }
      var p = seat.split('@');
      out.push(seen[seat] = { role: p[0], branch: p[1] || null, part: part });
    }
    add(opsSeat(trip, trip.owner), '发起方 · 负责这趟车');
    if (involved(trip, TS.other(trip.owner))) add(opsSeat(trip, TS.other(trip.owner)), '搭车方');
    E.pickups(trip).forEach(function (s) { add(whSeat(s.loc), '装货'); });
    recvStops(trip).forEach(function (s) { add(seatId(TS.opsRole(TS.LOCS[s.loc].co), hub(s.loc)), '目的站'); add(whSeat(s.loc), '收货'); });
    if (involved(trip, 'AGS')) add('ags_fin@', '费用 · ' + TS.CFG.erp);
    add('driver@', '司机 / 调度');
    return out;
  };
  S.rule = function () { return st.billing.rule; };
  S.fee = function (trip) { return E.tripFee(trip, st.billing.rule); };
  S.bill = function (tripId) { return st.billing.bills[tripId] || { status: 'none' }; };
  S.task = function (id) { return st.tasks.filter(function (t) { return t.id === id; })[0] || null; };
  S.touches = function (trip, branch) { return trip.stops.some(function (s) { return hub(s.loc) === branch; }); };

  /* What each seat is allowed to see. An office sees the trips that call at its station: its own company's, and the
     other company's once they are published or carry its freight. A warehouse only sees trips that stop at its
     dock; the driver only sees confirmed trips; finance sees its company's trips at every station. */
  S.canSee = function (roleId, trip, branch) {
    var r = TS.seat(roleId, branch !== undefined ? branch : st.branch);
    if (r.kind === 'ops' || r.kind === 'fin') {
      if (r.kind === 'ops' && !S.touches(trip, r.branch)) return false;
      if (trip.owner === r.co) return true;
      if (trip.cargo.some(function (c) { return c.owner === r.co; })) return true;
      if (st.requests.some(function (q) { return q.trip === trip.id && q.from === r.co; })) return true;
      return r.kind === 'ops' && trip.status === 'open' && !!(trip.share && trip.share.open);
    }
    if (r.kind === 'wh') {
      if (!trip.stops.some(function (s) { return s.loc === r.wh; })) return false;
      return running(trip) || (trip.owner === r.co && (trip.status === 'open' || trip.status === 'pending'));
    }
    return running(trip);
  };
  S.visibleTrips = function (roleId, branch) { return st.trips.filter(function (t) { return S.canSee(roleId, t, branch); }); };

  S.feed = function (tripId, roleId) {
    var r = TS.ROLES[roleId], office = r.kind === 'ops' || r.kind === 'fin';
    return st.activity.filter(function (a) {
      if (a.trip !== tripId) return false;
      return a.aud === 'all' || (a.aud === 'ops' && office) || (a.aud === r.co && office);
    });
  };
  var INTERNAL = ['cw_push', 'complete_draft', 'publish'];
  S.tripTasks = function (tripId, roleId, branch) {
    var r = TS.ROLES[roleId], office = r.kind === 'ops' || r.kind === 'fin', b = branch !== undefined ? branch : st.branch;
    return st.tasks.filter(function (t) {
      if (t.trip !== tripId || t.status === 'void') return false;
      if (!office) return t.role === r.id && (t.branch == null || t.branch === b);      // a dock only sees its own work
      if (t.role === r.id) return true;
      return INTERNAL.indexOf(t.type) < 0 || TS.ROLES[t.role].co === r.co;
    });
  };
  S.tasksFor = function (roleId, status, branch) {
    var b = branch !== undefined ? branch : st.branch;
    return st.tasks.filter(function (t) { return t.role === roleId && (t.branch == null || t.branch === b) && t.status === (status || 'open'); })
      .sort(function (a, c) { return status === 'done' ? c.doneAt - a.doneAt : a.due - c.due; });
  };
  S.notesFor = function (roleId, branch) {
    var b = branch !== undefined ? branch : st.branch;
    return st.notes.filter(function (n) { return n.to === roleId && (n.branch == null || n.branch === b); }).sort(function (a, c) { return c.at - a.at || (a.id < c.id ? 1 : -1); });
  };
  S.unread = function (roleId, branch) { return S.notesFor(roleId, branch).filter(function (n) { return !n.read; }).length; };
  S.openExceptions = function (trip) { return (trip.exceptions || []).filter(function (x) { return !x.resolved; }); };

  /* the next thing the plan needs from the people running the truck */
  function openTask(trip, type, loc) {
    return st.tasks.filter(function (t) { return t.trip === trip.id && t.status === 'open' && t.type === type && (!loc || t.data.loc === loc); })[0] || null;
  }
  S.driverNext = function (trip) {
    var ex = trip.exec, stop = trip.stops[ex.i];
    if (!stop || ex.phase === 'end') return null;
    var name = E.locLabel(stop.loc), delay = trip.delayMin || 0;
    if (ex.phase === 'enroute') return { stop: stop, kind: 'arrive', label: '到达 ' + name, due: stop.arrive + delay };
    var waiting = stop.kind === 'pickup' ? openTask(trip, 'wh_load', stop.loc) : stop.kind === 'drop' ? openTask(trip, 'wh_receive', stop.loc) : null;
    var label = stop.kind === 'pickup' ? '装车完成，从 ' + name + ' 发车' : stop.kind === 'via' ? '离开 ' + name + '，继续行程' : name + ' 卸货完成';
    return { stop: stop, kind: 'depart', label: label, due: stop.depart + delay, waiting: waiting };
  };
  /* "下一步由谁处理": one line that says who the trip is waiting for. { role, branch, text, due, wait } */
  S.nextStep = function (trip) {
    var s = trip.status, q, t;
    function who(seat, o) { var p = seat.split('@'); o.role = p[0]; o.branch = p[1] || null; return o; }
    var own = opsSeat(trip, trip.owner);
    if (s === 'draft') return who(own, { text: '完善车次信息并提交' });
    if (s === 'ready') return who(own, { text: '发布可共享空间，或直接确认车次' });
    if (s === 'open') return who(seatId(TS.opsRole(TS.other(trip.owner)), trip.branch), { text: '可以提交搭车申请', due: trip.share.deadline, wait: true });
    if (s === 'pending') {
      q = S.activeReq(trip.id);
      if (q && q.status === 'changes') { t = openTask(trip, 'revise_request'); return who(seatId(TS.opsRole(q.from), q.branch), { text: '按要求修改申请并重新提交', due: t && t.due }); }
      t = openTask(trip, 'approve_request');
      return who(own, { text: '审批搭车申请' + (q ? '（' + q.cargo.pallets + ' 板 → ' + TS.LOCS[q.cargo.to].code + '）' : ''), due: t && t.due });
    }
    if (s === 'confirmed' || s === 'loading' || s === 'transit') {
      var cands = st.tasks.filter(function (k) { return k.trip === trip.id && k.status === 'open' && ['driver_ack', 'wh_stage', 'wh_load', 'wh_receive', 'handle_exception'].indexOf(k.type) >= 0; })
        .map(function (k) { return { role: k.role, branch: k.branch, text: k.title, due: k.due, pr: 0 }; });
      var d = S.driverNext(trip);
      if (d && !d.waiting) cands.push({ role: 'driver', branch: null, text: d.label, due: d.due, pr: 1 });
      cands.sort(function (a, b) { return (a.due - b.due) || (a.pr - b.pr); });
      return cands[0] || null;
    }
    if (s === 'done') {
      var fee = S.fee(trip), b = S.bill(trip.id);
      if (!fee) return null;
      if (b.status === 'none') return who(finSeat(trip, trip.owner), { text: '核对费用并出账' });
      if (b.status === 'issued') return who(finSeat(trip, fee.rider), { text: '确认账单' + (b.no ? ' ' + b.no : '') });     // no amount: the docks and the driver read this line too
      if (b.status === 'confirmed') return who('ags_fin@', { text: '标记已结算' });
    }
    return null;
  };

  S.can = function (roleId, what, trip) {
    var r = TS.seat(roleId, st.branch), ops = r.kind === 'ops';
    var owner = ops && r.co === trip.owner && r.branch === trip.branch;
    var guest = ops && r.co !== trip.owner && trip.stops.some(function (s) { return s.kind === 'pickup' && hub(s.loc) === r.branch; });
    var q = S.activeReq(trip.id), mineQ = ops && !!q && q.from === r.co && q.branch === r.branch;
    switch (what) {
      case 'edit': return owner && (trip.status === 'draft' || trip.status === 'ready');
      case 'publish': return owner && trip.status === 'ready';
      case 'unpublish': return owner && trip.status === 'open';
      case 'confirm': return owner && (trip.status === 'ready' || trip.status === 'open');
      case 'cancel': return owner && ['done', 'canceled', 'transit'].indexOf(trip.status) < 0;
      case 'order': return owner && ['draft', 'ready', 'open', 'pending', 'confirmed', 'loading'].indexOf(trip.status) >= 0 &&
                           !trip.stops.some(function (s) { return s.act && s.act.depart != null; });
      case 'apply': return guest && trip.status === 'open' && !!trip.share.open && !q;
      case 'decide': return owner && !!q && q.status === 'pending';
      case 'revise': return mineQ && q.status === 'changes';
      case 'withdraw': return mineQ;
      case 'cw': return r.co === 'AGS' && (ops || r.kind === 'fin') && S.cwRelevant(trip) && S.canSee(roleId, trip);
      case 'report': return running(trip) && trip.status !== 'done' && S.canSee(roleId, trip);
      case 'message': return trip.status !== 'canceled' && S.canSee(roleId, trip);
    }
    return false;
  };

  /* ------------------------------------------------------------- numbers */
  /* One serial number follows a piece of freight all the way; only the letters in front change, and say what one is
     looking at: IB-5257 came in, B-5257 is its booking, R-5257 the request for a ride, T-5257 the truck started for it,
     TSB-5257 that truck's bill. A truck takes the number of the first booking on it, and every other booking on it keeps
     its own. A number never changes afterwards. */
  function serialOf(id) { return String(id || '').replace(/^[A-Z]+-/, ''); }
  function numbered(letters, serial, list) {
    var id = letters + '-' + serial, n = 1;
    function used(x) { return x.id === id; }
    while (list.some(used)) id = letters + '-' + serial + '-' + (++n);       // a second truck or request for the same booking
    return id;
  }

  /* ----------------------------------------------------- trips: plan, share */
  /* d.stops: every step in order [{ loc, kind: pickup | drop | via }]; or the short form d.origin + d.dests */
  function buildStops(d) {
    var list = d.stops && d.stops.length
      ? d.stops.map(function (s) { return { loc: s.loc, kind: s.kind, dwell: s.dwell || (s.kind === 'pickup' ? R.pickupDwell : s.kind === 'via' ? R.viaDwell : R.dropDwell), note: s.note || '' }; })
      : [{ loc: d.origin, kind: 'pickup', dwell: d.dwell || R.pickupDwell }].concat((d.dests || []).map(function (l) { return { loc: l, kind: 'drop', dwell: R.dropDwell }; }));
    return E.schedule(list, d.startAt);
  }
  function buildCargo(d, stops) {
    var first = stops[0].loc, drops = stops.filter(function (s) { return s.kind === 'drop'; }), last = drops.length ? drops[drops.length - 1].loc : null;
    return (d.cargo || []).map(function (c, i) {
      return { id: 'c' + (i + 1), owner: d.owner, booking: c.booking || null, ref: c.ref || '', desc: c.desc || '', client: c.client || '', contact: c.contact || '', bill: Number(c.bill) || null,
               pallets: Number(c.pallets) || 0, stackable: !!c.stackable, ptype: c.ptype || 'std', h: Number(c.h) || null,
               weight: Number(c.weight) || (Number(c.pallets) || 0) * R.defaultLbs, from: c.from || first, to: c.to || last, actual: null, sheet: !!c.sheet };
    });
  }
  function planTask(trip, mode, at) {
    closeTasks(trip, ofType('complete_draft', 'publish'), at, 'void');
    addTask(trip, mode === 'draft' ? 'complete_draft' : 'publish', opsSeat(trip, trip.owner),
      mode === 'draft' ? '完善车次信息并提交' : '发布可共享空间，或直接确认车次', trip.stops[0].arrive - 120, {}, at);
  }

  S.createTrip = act(function (d, mode) {
    var at = stamp(null), stops = buildStops(d), cargo = buildCargo(d, stops);
    var first = cargo.filter(function (c) { return c.booking && S.booking(c.booking); })[0], fresh = first || d.id ? null : ++st.seq.bk;
    var trip = {
      id: d.id || numbered('T', first ? serialOf(first.booking) : fresh, st.trips), owner: d.owner, branch: hub(stops[0].loc), status: mode === 'draft' ? 'draft' : 'ready',
      vehicle: d.vehicle || '53', carrier: d.carrier || '', driver: d.driver || '', truckNo: d.truckNo || '', lead: d.lead || me().person,
      stops: stops, cargo: cargo, manualOrder: !!d.manualOrder, layout: d.layout || null,
      share: { open: false, positions: 0, reserve: 0, deadline: null, note: '', allowPickup: true, allowDrop: false },
      cost: { linehaul: Number(d.linehaul) || 0, note: d.payNote || '' }, delayMin: 0, exceptions: [], comments: [], exec: { i: 0, phase: 'enroute' }, cw: null, createdAt: at, lastAt: at
    };
    st.trips.push(trip);
    bookLines(trip, at, fresh);
    var lp = E.loadPlan(trip);
    log(trip, at, 'act', mode === 'draft' ? '创建车次，保存为草稿' : '创建车次并录入货物：' + sum(trip.cargo, function (c) { return c.pallets; }) + ' 板，预计还能放 ' + lp.free + ' 板', 'ops');
    planTask(trip, mode, at);
    return trip;
  });

  S.updateTrip = act(function (id, d, mode) {
    var trip = S.trip(id), at = stamp(trip);
    trip.vehicle = d.vehicle; trip.carrier = d.carrier || ''; trip.driver = d.driver || ''; trip.truckNo = d.truckNo || ''; trip.lead = d.lead || trip.lead;
    trip.stops = buildStops(d); trip.branch = hub(trip.stops[0].loc); trip.cargo = buildCargo(d, trip.stops); trip.manualOrder = !!d.manualOrder; trip.layout = d.layout || null;
    trip.cost.linehaul = Number(d.linehaul) || 0; trip.cost.note = d.payNote || '';
    var own = serialOf(trip.id);
    bookLines(trip, at, /^\d+$/.test(own) && !S.booking('B-' + own) ? own : null);       // a truck that was entered empty: its first freight takes its number
    trip.status = mode === 'draft' ? 'draft' : 'ready';
    log(trip, at, 'act', mode === 'draft' ? '更新车次信息（仍为草稿）' : '完成车次录入：' + sum(trip.cargo, function (c) { return c.pallets; }) + ' 板，预计还能放 ' + E.loadPlan(trip).free + ' 板', 'ops');
    planTask(trip, mode, at);
    return trip;
  });

  S.publish = act(function (tripId, o) {
    var trip = S.trip(tripId), at = stamp(trip);
    trip.share = { open: true, positions: o.positions, reserve: o.reserve || 0, deadline: o.deadline, note: o.note || '', allowPickup: o.allowPickup !== false, allowDrop: !!o.allowDrop, publishedAt: at };
    trip.status = 'open';
    closeTasks(trip, ofType('publish'), at);
    log(trip, at, 'act', '发布可共享空间：开放 ' + o.positions + ' 个板位' + (o.reserve ? '，预留 ' + o.reserve + ' 个' : '') + '，申请截止 ' + E.dt(o.deadline), 'ops');
    notify([seatId(TS.opsRole(TS.other(trip.owner)), trip.branch)], trip, coName(trip.owner) + ' 发布了可共享车次 ' + trip.id + '（' + E.lane(trip) + '），开放 ' + o.positions + ' 个板位', at);
    return trip;
  });

  S.unpublish = act(function (tripId) {
    var trip = S.trip(tripId), at = stamp(trip);
    trip.share.open = false; trip.status = 'ready';
    log(trip, at, 'act', '撤回共享空间', 'ops');
    planTask(trip, 'ready', at);
  });

  /* tell the warehouses and the driver what to do: only called once the plan is final */
  function dispatch(trip, at) {
    var names = [];
    E.pickups(trip).forEach(function (s) {
      var seat = whSeat(s.loc), n = sum(loadedAt(trip, s.loc), function (c) { return c.pallets; });
      if (!seat || !n) return;
      addTask(trip, 'wh_stage', seat, '备货 ' + n + ' 板，等车到仓', s.arrive - 15, { loc: s.loc }, at);
      addTask(trip, 'wh_load', seat, '装车并确认实际板数（计划 ' + n + ' 板）', s.depart, { loc: s.loc }, at);
      names.push(E.locLabel(s.loc));
    });
    recvStops(trip).forEach(function (s) {
      var n = sum(unloadedAt(trip, s.loc), function (c) { return c.pallets; });
      addTask(trip, 'wh_receive', whSeat(s.loc), '收货并确认：计划 ' + n + ' 板', s.depart, { loc: s.loc }, at);
      names.push(E.locLabel(s.loc) + '（收货）');
    });
    addTask(trip, 'driver_ack', 'driver@', '确认行程：' + trip.stops.length + ' 站，' + E.dt(trip.stops[0].arrive) + ' 到 ' + E.locLabel(trip.stops[0].loc), trip.stops[0].arrive - 60, {}, at);
    names.push('司机');
    log(trip, at, 'sys', '任务已下发：' + names.join('、'));
    notify(whsOf(trip).concat(['driver@']), trip, '新任务：' + trip.id + '（' + E.lane(trip) + '），' + E.dt(trip.stops[0].arrive) + ' 开始装车', at);
    notify(recvStops(trip).map(function (s) { return whSeat(s.loc); }).concat(destOf(trip)), trip,
      trip.id + '（' + E.lane(trip) + '）已确认，预计 ' + E.dt(trip.stops[trip.stops.length - 1].arrive) + ' 前后到站，请准备收货', at);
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

  /* ------------------------------------------------- the order on the floor */
  /* a new way to stand the load on the floor (a drag, a turn, an undo): see E.arrangement. The feed keeps one line for a
     row of changes, and the docks are told once */
  var keepPlan = act(function (trip, plan) {
    var at = stamp(trip), live = running(trip), last = st.activity[st.activity.length - 1];
    E.arrange(trip, plan);
    if (last && last.trip === trip.id && last.role === me().id && last.text === '调整了装载图') { last.at = at; return; }
    log(trip, at, 'act', '调整了装载图', live ? 'all' : 'ops');
    if (live) notify(whsOf(trip), trip, trip.id + ' 的装载图有调整，请以最新的为准', at);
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
    addTask(trip, 'approve_request', opsSeat(trip, trip.owner), '审批 ' + coName(q.from) + ' 的搭车申请：' + q.cargo.pallets + ' 板 → ' + E.locLabel(q.cargo.to), due, { req: q.id }, at);
  }

  S.submitRequest = act(function (tripId, cargo) {
    var trip = S.trip(tripId), at = stamp(trip), m = me();
    var cc = cleanCargo(cargo);
    if (cc.day == null) cc.day = E.tripDay(trip);
    if (cc.booking && S.booking(cc.booking)) syncFromRequest(S.booking(cc.booking), cc);
    else cc.booking = newBooking(Object.assign({ owner: m.co }, cc), 'manual', '', at).id;
    var q = { id: numbered('R', serialOf(cc.booking), st.requests), trip: tripId, from: m.co, branch: m.branch, by: m.person, status: 'pending', cargo: cc, at: at, decidedAt: null, note: '', history: [] };
    var ev = E.evaluate(trip, S.reqInput(q), { now: at });
    q.level = ev.level; q.summary = ev.summary;
    q.history.push({ at: at, by: m.person, role: m.id, action: 'submit', note: q.cargo.note });
    st.requests.push(q);
    trip.status = 'pending';
    approveTask(trip, q, at);
    log(trip, at, 'act', '请求确认 ' + q.cargo.pallets + ' 板货：' + E.locLabel(q.cargo.from) + ' → ' + E.locLabel(q.cargo.to) + '（系统判断：' + E.LEVELS[ev.level].label + '）', 'ops');
    notify([opsSeat(trip, trip.owner)], trip, coName(q.from) + ' 申请搭 ' + trip.id + '：' + q.cargo.pallets + ' 板 → ' + E.locLabel(q.cargo.to) + '，等你审批', at);
    return q;
  });

  S.reviseRequest = act(function (reqId, cargo) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip);
    var bk = q.cargo.booking, day = q.cargo.day;
    q.cargo = cleanCargo(cargo); q.cargo.booking = bk; if (q.cargo.day == null) q.cargo.day = day; q.status = 'pending';
    if (S.booking(bk)) syncFromRequest(S.booking(bk), q.cargo);
    var ev = E.evaluate(trip, S.reqInput(q), { now: at });
    q.level = ev.level; q.summary = ev.summary;
    q.history.push({ at: at, by: me().person, role: me().id, action: 'resubmit', note: q.cargo.note });
    closeTasks(trip, ofType('revise_request'), at);
    approveTask(trip, q, at);
    log(trip, at, 'act', '修改后重新提交申请：' + q.cargo.pallets + ' 板 → ' + E.locLabel(q.cargo.to) + '（系统判断：' + E.LEVELS[ev.level].label + '）', 'ops');
    notify([opsSeat(trip, trip.owner)], trip, coName(q.from) + ' 修改了 ' + trip.id + ' 的搭车申请，等你审批', at);
    return q;
  });

  S.withdrawRequest = act(function (reqId) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip);
    q.status = 'withdrawn'; q.decidedAt = at;
    q.history.push({ at: at, by: me().person, role: me().id, action: 'withdraw', note: '' });
    closeTasks(trip, ofType('approve_request', 'revise_request'), at, 'void');
    trip.status = 'open';
    log(trip, at, 'act', '撤回搭车申请', 'ops');
    notify([opsSeat(trip, trip.owner)], trip, coName(q.from) + ' 撤回了 ' + trip.id + ' 的搭车申请', at);
  });

  /* decision: accept | changes | reject */
  S.decide = act(function (reqId, decision, note) {
    var q = S.req(reqId), trip = S.trip(q.trip), at = stamp(trip), from = coName(q.from), toName = E.locLabel(q.cargo.to);
    var asker = seatId(TS.opsRole(q.from), q.branch);
    closeTasks(trip, ofType('approve_request'), at);
    q.history.push({ at: at, by: me().person, role: me().id, action: decision, note: note || '' });
    q.decidedAt = at; q.note = note || '';
    if (decision === 'accept') {
      var ev = E.evaluate(trip, S.reqInput(q), { now: at }), c = q.cargo;
      q.status = 'accepted';
      trip.stops = ev.plan.stops.map(function (s) { var o = Object.assign({}, s); if (o.added && !o.by) o.by = q.from; return o; });
      trip.cargo.push({ id: 'c' + (trip.cargo.length + 1), owner: q.from, booking: c.booking, ref: c.ref, desc: c.desc, client: c.client, contact: c.contact, bill: c.bill, pallets: c.pallets,
                        stackable: c.stackable, ptype: c.ptype, h: c.h, weight: c.weight != null ? c.weight : c.pallets * R.defaultLbs, from: c.from, to: c.to,
                        actual: null, req: q.id, settle: c.settle, quote: c.quote });
      trip.share.positions = Math.max(0, Math.floor(trip.share.positions - ev.need)); trip.share.open = false;
      trip.status = 'confirmed';
      log(trip, at, 'act', '接受 ' + from + ' 的搭车申请：' + c.pallets + ' 板 → ' + toName + (note ? '。备注：' + note : ''), 'ops');
      if (ev.plan.addPickup || ev.plan.addDrop) {
        var bits = [];
        if (ev.plan.addPickup) bits.push('新增提货点 ' + E.locLabel(c.from) + '（' + E.hm(ev.plan.pickupAt) + '–' + E.hm(ev.plan.pickupUntil) + '）');
        if (ev.plan.addDrop) bits.push('新增送货点 ' + toName);
        log(trip, at, 'sys', '路线更新：' + bits.join('，') + '；整车发车 ' + E.hm(ev.plan.departWas) + ' → ' + E.hm(ev.plan.departNow));
      }
      notify([asker], trip, coName(trip.owner) + ' 接受了你的搭车申请：' + trip.id + '，' + c.pallets + ' 板 → ' + toName, at);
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

  /* ------------------------------------------------------ bookings (订单) */
  /* A booking is one piece of freight a company has to move: who, how much, from where to where, when it is ready,
     the customer, how it is paid. It rides on a trip as a line of the manifest; the same booking can be put on
     more than one trip (one leg each), and a trip carries many bookings. A booking belongs to the company that
     owns the freight: the other company only ever sees the line on the truck. */
  var BK_FIELDS = ['ref', 'desc', 'client', 'contact', 'pallets', 'stackable', 'ptype', 'h', 'weight', 'from', 'to', 'readyAt', 'dueBy', 'win', 'fragile', 'settle', 'quote', 'bill', 'note', 'day'];
  function syncBooking(b, c) { BK_FIELDS.forEach(function (k) { if (c[k] !== undefined) b[k] = c[k]; }); b.branch = hub(b.from); }
  function newBooking(d, src, raw, at, serial) {
    var c = cleanCargo(d);
    var b = { id: 'B-' + (serial || ++st.seq.bk), co: d.owner || me().co, branch: hub(c.from), by: me().person, at: at, src: src || 'manual', raw: raw || '', canceled: false };
    syncBooking(b, c);
    st.bookings.push(b);
    return b;
  }
  /* What a request says goes back onto its booking. Two exceptions: a ride that ends at one of the company's own
     warehouses short of the booking's destination is a relay, and so is every leg after the first. Then the booking
     keeps its own origin, destination, dates and terms, and only what describes the freight is taken over. */
  var LEG_ONLY = ['from', 'to', 'day', 'readyAt', 'win', 'dueBy', 'settle', 'quote', 'bill', 'note'];
  function syncFromRequest(b, cc) {
    var relay = cc.to !== b.to && TS.LOCS[cc.to].type === 'wh' && TS.LOCS[cc.to].co === b.co;
    if (!relay && !S.bookingLinks(b).length) return syncBooking(b, cc);
    var part = {};
    BK_FIELDS.forEach(function (k) { if (LEG_ONLY.indexOf(k) < 0) part[k] = cc[k]; });
    syncBooking(b, part);
  }
  /* every line on a trip is a booking: lines typed straight into a trip get one, lines picked from the pool keep theirs */
  function bookLines(trip, at, serial) {
    trip.cargo.forEach(function (c) {
      var b = c.booking && S.booking(c.booking);
      if (!b) { c.booking = newBooking(Object.assign({}, c, { day: E.tripDay(trip) }), c.sheet ? 'sheet' : 'trip', '', at, serial).id; serial = null; return; }
      var patch = { ref: c.ref, desc: c.desc, client: c.client, pallets: c.pallets, stackable: c.stackable, ptype: c.ptype, h: c.h, weight: c.weight };
      /* a booking that rides more than one truck keeps its own origin and destination: this line is one leg of it */
      if (!S.bookingLinks(b).some(function (l) { return l.trip !== trip; })) { patch.from = c.from; patch.to = c.to; patch.bill = c.bill; }
      syncBooking(b, patch);
    });
  }
  function lineOf(b, id) {
    return { id: id, owner: b.co, booking: b.id, ref: b.ref, desc: b.desc, client: b.client, contact: b.contact, bill: b.bill, pallets: b.pallets, stackable: b.stackable, ptype: b.ptype, h: b.h,
             weight: b.weight != null ? b.weight : b.pallets * R.defaultLbs, from: b.from, to: b.to, actual: null, sheet: b.src === 'sheet' };
  }
  /* when a leg's freight is off the truck: the actual time when known, the plan otherwise */
  function legEnd(l) {
    var s = l.trip.stops.filter(function (x) { return x.kind === 'drop' && x.loc === l.cargo.to; })[0];
    if (!s) return null;
    return s.act && s.act.depart != null ? s.act.depart : s.arrive + (l.trip.delayMin || 0) + s.dwell;
  }
  S.booking = function (id) { return st.bookings.filter(function (b) { return b.id === id; })[0] || null; };
  /* the trucks a booking rides on, in the order it rides them: one leg each (Booking M:N Load / Consol) */
  S.bookingLinks = function (b) {
    var out = [];
    st.trips.forEach(function (t) {
      if (t.status === 'canceled') return;
      t.cargo.forEach(function (c) { if (c.booking === b.id) out.push({ trip: t, cargo: c }); });
    });
    return out.sort(function (x, y) { return x.trip.stops[0].arrive - y.trip.stops[0].arrive; });
  };
  /* the part of a booking's way no truck covers yet: { from, to, after }, or null when it is covered to the end */
  S.bookingNext = function (b, links) {
    links = links || S.bookingLinks(b);
    if (!links.length) return { from: b.from, to: b.to, after: null };
    var last = links[links.length - 1];
    return last.cargo.to === b.to ? null : { from: last.cargo.to, to: b.to, after: last, readyAt: legEnd(last) };
  };
  /* the bookings a seat works with: its own company's, leaving from its station, coming to it or changing trucks
     there; finance sees all */
  S.bookingsFor = function (roleId, branch) {
    var r = TS.seat(roleId, branch !== undefined ? branch : st.branch);
    return st.bookings.filter(function (b) {
      if (b.co !== r.co) return false;
      if (r.kind === 'fin') return true;
      if (r.kind !== 'ops') return false;
      return b.branch === r.branch || hub(b.to) === r.branch ||
        S.bookingLinks(b).some(function (l) { return hub(l.cargo.from) === r.branch || hub(l.cargo.to) === r.branch; });
    });
  };
  /* where a booking stands, read off the trucks it rides on: { status, links, next, req, trip } */
  S.bookingState = function (b) {
    if (b.canceled) return { status: 'canceled', links: [], next: null, req: null };
    var links = S.bookingLinks(b), next = S.bookingNext(b, links);
    var q = st.requests.filter(function (x) { return x.cargo.booking === b.id && (x.status === 'pending' || x.status === 'changes'); })[0] || null;
    var asked = q ? (q.status === 'changes' ? 'changes' : 'requested') : null;
    if (links.length) {
      var off = function (l) { return l.trip.status === 'done' || l.trip.stops.some(function (s) { return s.kind === 'drop' && s.loc === l.cargo.to && s.act && s.act.depart != null; }); };
      var allOff = links.every(off), moving = links.some(function (l) { return l.trip.status === 'transit' && !off(l); });
      /* off the last truck with more of the way to go: it waits at that station for its next truck */
      var status = allOff ? (next ? (asked || 'open') : 'delivered') : moving ? 'transit' : 'planned';
      return { status: status, links: links, next: next, req: q, trip: allOff && q ? S.trip(q.trip) : links[0].trip };
    }
    if (q) return { status: asked, req: q, trip: S.trip(q.trip), links: [], next: next };
    return { status: 'open', links: [], next: next, req: null };
  };
  /* the next leg of a booking as something to look for a truck with */
  S.bookingReq = function (b) {
    var next = S.bookingNext(b) || { from: b.from, to: b.to, after: null }, later = !!next.after;
    return { owner: b.co, booking: b.id, pallets: b.pallets, stackable: b.stackable, ptype: b.ptype, h: b.h, weight: b.weight, from: next.from, to: next.to,
             day: later ? null : b.day, readyAt: later ? next.readyAt : b.readyAt, dueBy: b.dueBy, fragile: b.fragile };
  };
  /* the same leg as a request or a line on a truck would carry it. What the customer pays is booked once, on the
     first leg; the terms of one ride (PAY trucker, an agreed amount) do not carry over to the next */
  S.bookingCargo = function (b) {
    var later = S.bookingLinks(b).length > 0;
    return Object.assign(S.bookingReq(b), { ref: b.ref, desc: b.desc, client: b.client, contact: b.contact, win: later ? null : b.win, settle: later ? 'bill' : (b.settle || 'bill'),
      quote: later ? null : b.quote, bill: later ? null : b.bill, note: later ? '' : (b.note || '') });
  };
  /* the trucks a booking's next leg could go on, best first: the company's own trucks that already call there, and
     the other company's trucks with space on offer */
  S.suggest = function (b, roleId) {
    var req = S.bookingReq(b);
    return E.match(S.visibleTrips(roleId || TS.opsRole(b.co), hub(req.from)), req, { now: st.clock });
  };
  S.createBooking = act(function (d, opt) {
    var o = opt || {}, serial = o.inb && !S.booking('B-' + serialOf(o.inb)) ? serialOf(o.inb) : null;          // made from an inbound order: it keeps that number
    var b = newBooking(Object.assign({ owner: me().co }, d), o.src || 'manual', o.raw || '', stamp(null), serial);
    if (o.inb) b.inb = o.inb;
    return b;
  });
  S.updateBooking = act(function (id, patch) { var b = S.booking(id); syncBooking(b, cleanCargo(Object.assign({}, b, patch))); return b; });
  S.cancelBooking = act(function (id) { S.booking(id).canceled = true; });
  /* put a booking on one of the company's own trucks while that truck is still being planned */
  S.canAssign = function (roleId, trip) {
    var r = TS.seat(roleId, st.branch);
    return r.kind === 'ops' && r.co === trip.owner && r.branch === trip.branch && ['draft', 'ready', 'open'].indexOf(trip.status) >= 0;
  };
  S.assignBooking = act(function (bookingId, tripId) {
    var b = S.booking(bookingId), trip = S.trip(tripId), veh = E.veh(trip), leg = S.bookingCargo(b);
    var line = lineOf(b, 'c' + (trip.cargo.length + 1));
    line.from = leg.from; line.to = leg.to; line.bill = leg.bill;
    var plan = E.planStops(trip, line.from, line.to), base = E.loadPlan(trip);
    var lp = E.loadPlan(trip, { extra: [line], stops: plan.stops }), need = E.positionsFor(line, veh);
    if (need > base.freeAll || lp.overflow) return { ok: false, why: '装不下：需要 ' + E.pos(need) + ' 个板位，这趟车只剩 ' + base.freeAll + ' 个。' };
    if (lp.overweight) return { ok: false, why: '会超重：加上这批货约 ' + E.num(lp.weight) + ' lbs，限重 ' + E.num(lp.maxLbs) + ' lbs。' };
    var at = stamp(trip);
    trip.stops = plan.stops.map(function (s) {
      var o = Object.assign({}, s);
      if (!trip.stops.some(function (t) { return t.loc === s.loc && t.kind === s.kind; })) delete o.added;      // the owner's own stop, not an extra one for a rider
      return o;
    });
    trip.cargo.push(line);
    log(trip, at, 'act', '加入订单 ' + b.id + '：' + b.pallets + ' 板 → ' + E.locLabel(line.to) + (plan.addDrop ? '（新增卸货点 ' + E.locLabel(line.to) + '）' : ''), 'ops');
    return { ok: true, addDrop: plan.addDrop, addPickup: plan.addPickup, free: E.loadPlan(trip).free };
  });

  /* ----------------------------------------------------- warehouse, driver */
  S.driverAck = act(function (taskId) {
    var t = S.task(taskId), trip = S.trip(t.trip), at = stamp(trip);
    closeTasks(trip, function (k) { return k.id === taskId; }, at);
    log(trip, at, 'act', '司机确认行程');
  });

  S.whStage = act(function (taskId) {
    var t = S.task(taskId), trip = S.trip(t.trip), at = stamp(trip), loc = t.data.loc;
    var n = sum(loadedAt(trip, loc), function (c) { return c.pallets; });
    closeTasks(trip, function (k) { return k.id === taskId; }, at);
    if (trip.status === 'confirmed') trip.status = 'loading';
    log(trip, at, 'act', E.locLabel(loc) + ' 确认已备货：' + n + ' 板');
    notify(opsOf(trip), trip, E.locLabel(loc) + ' 已备好 ' + trip.id + ' 的 ' + n + ' 板货', at);
  });

  function raise(trip, kind, text, at, needsHandling) {
    var x = { id: 'x' + (++st.seq.exc), kind: kind, text: text, at: at, by: me().person, role: me().id, resolved: !needsHandling, info: !needsHandling };
    trip.exceptions.push(x);
    log(trip, at, 'exc', text);
    notify(activeCrew(trip), trip, trip.id + ' 异常：' + text, at);
    if (needsHandling) addTask(trip, 'handle_exception', opsSeat(trip, trip.owner), '处理异常：' + text, at + 30, { exc: x.id }, at);
    return x;
  }

  /* actuals: { cargoId: pallets actually loaded } */
  S.whLoad = act(function (taskId, actuals, note) {
    var t = S.task(taskId), trip = S.trip(t.trip), loc = t.data.loc;
    var stop = trip.stops.filter(function (s) { return s.kind === 'pickup' && s.loc === loc; })[0];
    var at = stamp(trip, stop.arrive + 20);
    var lines = loadedAt(trip, loc);
    lines.forEach(function (c) { c.actual = actuals && actuals[c.id] != null ? Number(actuals[c.id]) : c.pallets; });
    closeTasks(trip, function (k) { return k.id === taskId; }, at);
    if (trip.status === 'confirmed') trip.status = 'loading';
    var plan = sum(lines, function (c) { return c.pallets; }), real = sum(lines, function (c) { return c.actual; });
    log(trip, at, 'act', E.locLabel(loc) + ' 确认已装车：实际 ' + real + ' 板（计划 ' + plan + ' 板）');
    notify(opsOf(trip).concat(['driver@']), trip, E.locLabel(loc) + ' 已装车 ' + trip.id + '：实际 ' + real + ' 板', at);
    var diff = lines.filter(function (c) { return c.actual !== c.pallets; });
    if (diff.length) {
      raise(trip, 'qty', '货量变化：' + diff.map(function (c) { return (c.ref || coName(c.owner) + ' 的货') + ' 计划 ' + c.pallets + ' 板，实际 ' + c.actual + ' 板'; }).join('；') + (note ? '。' + note : ''), at, true);
    }
  });

  /* the dock at the far end takes the freight off and says so */
  S.whReceive = act(function (taskId, note) {
    var t = S.task(taskId), trip = S.trip(t.trip), loc = t.data.loc;
    var stop = trip.stops.filter(function (s) { return s.kind === 'drop' && s.loc === loc; })[0];
    var at = stamp(trip, (stop.act && stop.act.arrive != null ? stop.act.arrive : stop.arrive) + 15);
    var n = sum(unloadedAt(trip, loc), function (c) { return c.actual != null ? c.actual : c.pallets; });
    closeTasks(trip, function (k) { return k.id === taskId; }, at);
    log(trip, at, 'act', E.locLabel(loc) + ' 确认已收货：' + n + ' 板' + (note ? '。' + note : ''));
    notify(opsOf(trip).concat(destOf(trip), ['driver@']), trip, E.locLabel(loc) + ' 已收到 ' + trip.id + ' 的 ' + n + ' 板货', at);
  });

  S.driverStep = act(function (tripId) {
    var trip = S.trip(tripId), d = S.driverNext(trip);
    if (!d || d.waiting) return { blocked: true };
    var ex = trip.exec, stop = d.stop, name = E.locLabel(stop.loc), at = stamp(trip, d.due), day = E.tripDay(trip);
    var office = opsOf(trip).concat(destOf(trip));
    stop.act = stop.act || {};
    if (d.kind === 'arrive') {
      stop.act.arrive = at; ex.phase = 'at';
      if (trip.status === 'confirmed') trip.status = 'loading';
      log(trip, at, 'act', '司机到达 ' + name + (stop.kind === 'pickup' ? '，等待装车' : stop.kind === 'via' ? '（途经）' : '，开始卸货'));
      notify(office.concat([whSeat(stop.loc)]), trip, trip.id + ' 司机已到达 ' + name, at);
      return { ok: true };
    }
    stop.act.depart = at;
    var next = trip.stops[ex.i + 1], last = !next;
    if (stop.kind === 'pickup') {
      var morePickups = trip.stops.slice(ex.i + 1).some(function (s) { return s.kind === 'pickup'; });
      if (morePickups) log(trip, at, 'act', '装车完成，离开 ' + name + '，前往 ' + E.locLabel(next.loc));
      else {
        trip.status = 'transit';
        log(trip, at, 'act', '已发车，前往 ' + E.locLabel(next.loc) + '，预计 ' + E.tRel(next.arrive + (trip.delayMin || 0), day) + ' 到达');
        notify(office, trip, trip.id + ' 已发车，预计 ' + E.tRel(next.arrive + (trip.delayMin || 0), day) + ' 到 ' + E.locLabel(next.loc), at);
      }
    } else if (stop.kind === 'via') {
      log(trip, at, 'act', '离开 ' + name + '，前往 ' + E.locLabel(next.loc));
    } else if (!last) {
      log(trip, at, 'act', name + ' 卸货完成，前往 ' + E.locLabel(next.loc));
      notify(office, trip, trip.id + ' 已在 ' + name + ' 卸货完成', at);
    } else {
      trip.status = 'done';
      log(trip, at, 'act', name + ' 卸货完成，全部送达，车次完成');
      notify(office, trip, trip.id + ' 已全部送达', at);
      var fee = S.fee(trip);
      if (fee) addTask(trip, 'issue_bill', finSeat(trip, trip.owner), '核对费用并出账（搭车 ' + fee.pallets + ' 板）', at + 24 * 60, {}, at);
      if (S.cwRelevant(trip) && S.cwOf(trip).status === 'none') addTask(trip, 'cw_push', 'ags_fin@', '推送 ' + TS.CFG.erp + ' 开文件', at + 24 * 60, {}, at);
    }
    ex.i += 1; ex.phase = last ? 'end' : 'enroute';
    return { ok: true };
  });

  S.reportDelay = act(function (tripId, minutes, note) {
    var trip = S.trip(tripId), at = stamp(trip);
    trip.delayMin = (trip.delayMin || 0) + minutes;
    raise(trip, 'delay', '预计晚到 ' + minutes + ' 分钟' + (note ? '：' + note : ''), at, false);
  });

  /* kind: qty | nofit | other */
  S.reportException = act(function (tripId, kind, text) {
    var trip = S.trip(tripId), at = stamp(trip);
    var head = kind === 'nofit' ? '装不下：' : kind === 'qty' ? '货量变化：' : '';
    return raise(trip, kind, head + text, at, true);
  });

  S.resolveException = act(function (tripId, excId, note) {
    var trip = S.trip(tripId), at = stamp(trip);
    var x = trip.exceptions.filter(function (e) { return e.id === excId; })[0];
    if (!x) return;
    x.resolved = true; x.resolvedAt = at; x.resolvedBy = me().person; x.resolution = note || '';
    closeTasks(trip, function (k) { return k.type === 'handle_exception' && k.data.exc === excId; }, at);
    log(trip, at, 'act', '异常已处理：' + (note || '已确认'));
    notify(activeCrew(trip), trip, trip.id + ' 的异常已处理：' + (note || '已确认'), at);
  });

  /* opt.internal: a note only the writer's own office sees (never the other company, the warehouses or the driver).
     opt.to: seats the message is addressed to ("ags_wh@ORD"): a role at a station, not a person, so it reaches
     whoever holds that seat. Everyone else on the trip still sees it; a seat that may not see the trip is skipped. */
  S.message = act(function (tripId, text, opt) {
    var trip = S.trip(tripId), at = stamp(trip), all = running(trip), m = me();
    if (opt && opt.internal && m.co) {
      log(trip, at, 'msg', text, m.co);
      notify(opsOf(trip).concat(destOf(trip)).filter(function (s) { return TS.ROLES[s.split('@')[0]].co === m.co; }).concat(m.co === 'AGS' ? ['ags_fin@'] : []),
        trip, m.person + '（' + trip.id + ' · 内部备注）：' + text, at);
      return;
    }
    var to = ((opt && opt.to) || []).filter(function (s) {
      var p = s.split('@'), k = TS.ROLES[p[0]] && TS.ROLES[p[0]].kind;
      return !!k && (all || k === 'ops' || k === 'fin') && S.canSee(p[0], trip, p[1] || null);
    });
    log(trip, at, 'msg', text, all ? 'all' : 'ops');
    if (to.length) st.activity[st.activity.length - 1].to = to;
    notify(to, trip, m.person + '（' + trip.id + '）@' + '你：' + text, at);
    notify((all ? activeCrew(trip) : opsOf(trip).concat(destOf(trip))).filter(function (s) { return to.indexOf(s) < 0; }), trip, m.person + '（' + trip.id + '）：' + text, at);
    return to;
  });

  /* ------------------------------------------------- comments on a step (批注) */
  /* Anyone working on a trip can leave a comment on a step of its route or on a line of its manifest, and anyone
     else can reply: a short thread that stays with the step instead of getting lost in chat.
     anchor: "stop:<loc>:<kind>" for a step, "line:<cargo id>" for a line of freight (the two offices only). */
  var STEP = { pickup: '提货', drop: '卸货', via: '途经' };
  S.anchorLabel = function (trip, anchor, roleId) {
    var p = String(anchor).split(':');
    if (p[0] === 'stop') {
      var i = -1;
      trip.stops.forEach(function (x, k) { if (i < 0 && x.loc === p[1] && x.kind === p[2]) i = k; });
      return (i >= 0 ? '第 ' + (i + 1) + ' 站 · ' : '') + (STEP[p[2]] || '') + ' ' + E.locLabel(p[1]);
    }
    var c = trip.cargo.filter(function (x) { return x.id === p[1]; })[0];
    if (!c) return '货物';
    var v = roleId ? S.cargoView(roleId, c, trip) : {};       // without a reader, nothing that only one company may know
    return '货物 · ' + (v.ref || coName(c.owner) + ' 送 ' + TS.LOCS[c.to].code + ' 的 ' + c.pallets + ' 板');
  };
  function officeOnly(anchor) { return String(anchor).indexOf('line:') === 0; }
  S.canComment = function (roleId, trip, anchor) {
    if (trip.status === 'canceled' || !S.canSee(roleId, trip)) return false;
    var k = TS.ROLES[roleId].kind;
    return !officeOnly(anchor) || k === 'ops' || k === 'fin';
  };
  /* the threads on one anchor, oldest first: [{ ...comment, replies: [...] }] */
  S.comments = function (tripId, anchor, roleId) {
    var trip = S.trip(tripId), k = roleId ? TS.ROLES[roleId].kind : 'ops';
    if (!trip || (officeOnly(anchor) && k !== 'ops' && k !== 'fin')) return [];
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
    var c = { id: 'm' + (++st.seq.cm), anchor: anchor, parent: parent ? parent.id : null, at: at, role: m.id, branch: m.branch, who: m.person, co: m.co, text: text, resolved: false };
    trip.comments.push(c);
    if (parent) parent.resolved = false;
    log(trip, at, 'cmt', (parent ? '回复 ' + parent.who + '：' : '') + text, running(trip) && !office ? 'all' : 'ops');
    st.activity[st.activity.length - 1].anchor = anchor;
    var seats = opsOf(trip).concat(destOf(trip));
    if (!office) {
      var w = whSeat(anchor.split(':')[1]), wp = w ? w.split('@') : null;
      if (wp && S.canSee(wp[0], trip, wp[1])) seats.push(w);                    // the dock at that step
      if (running(trip)) seats.push('driver@');
    }
    if (parent) trip.comments.forEach(function (x) { if ((x.id === parent.id || x.parent === parent.id) && (!office || TS.ROLES[x.role].kind !== 'wh')) seats.push(seatId(x.role, x.branch)); });
    notify(seats, trip, m.person + (parent ? ' 回复了 ' + parent.who : ' 留了评论') + '（' + trip.id + ' · ' + S.anchorLabel(trip, anchor) + '）：' + text, at);
    return c;
  });
  S.resolveComment = act(function (tripId, id, on) {
    var trip = S.trip(tripId), c = (trip.comments || []).filter(function (x) { return x.id === id; })[0];
    if (c) { c.resolved = on !== false; c.resolvedBy = c.resolved ? me().person : null; }
    return c;
  });

  /* a one-click reminder to whoever holds an open task */
  S.nudge = act(function (taskId) {
    var t = S.task(taskId), trip = S.trip(t.trip), at = stamp(trip), r = S.seatOf(t);
    t.nudgedAt = at; t.nudges = (t.nudges || 0) + 1;
    log(trip, at, 'act', '提醒 ' + r.label + '（' + r.person + '）：' + t.title, INTERNAL.indexOf(t.type) >= 0 ? r.co : (running(trip) ? 'all' : 'ops'));
    notify([seatId(t.role, t.branch)], trip, me().person + ' 提醒你处理 ' + trip.id + '：' + t.title, at);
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
    addTask(trip, 'confirm_bill', finSeat(trip, b.payer), '确认账单 ' + b.no + '：' + E.usd(b.amount), at + 24 * 60, {}, at);
    log(trip, at, 'act', '已出账 ' + b.no + '：搭车费用 ' + E.usd(b.amount) + '（' + b.formula + '，' + TS.SETTLE[b.mode].short + '）', 'ops');
    notify([finSeat(trip, b.payer), opsSeat(trip, b.payer)], trip, coName(b.payee) + ' 出账 ' + b.no + '（' + trip.id + '）：' + E.usd(b.amount) + '，等你确认', at);
    return b;
  });
  S.confirmBill = act(function (tripId) {
    var trip = S.trip(tripId), b = st.billing.bills[tripId], at = stamp(trip);
    b.status = 'confirmed'; b.confirmedAt = at; b.confirmedBy = me().person;
    closeTasks(trip, ofType('confirm_bill'), at);
    addTask(trip, 'settle_bill', 'ags_fin@', '结算账单 ' + b.no + '：' + E.usd(b.amount), at + 3 * 24 * 60, {}, at);
    log(trip, at, 'act', '已确认账单 ' + b.no + '：' + E.usd(b.amount), 'ops');
    notify([finSeat(trip, b.payee), 'ags_fin@'], trip, coName(b.payer) + ' 已确认账单 ' + b.no + '（' + E.usd(b.amount) + '）', at);
  });
  S.settleBill = act(function (tripId) {
    var trip = S.trip(tripId), b = st.billing.bills[tripId], at = stamp(trip);
    b.status = 'settled'; b.settledAt = at;
    closeTasks(trip, ofType('settle_bill'), at);
    log(trip, at, 'act', '账单 ' + b.no + ' 已结算', 'ops');
    notify([opsSeat(trip, 'SPX')], trip, '账单 ' + b.no + '（' + trip.id + '）已结算', at);
  });
  /* a note on the amount that both companies see, so questions about money stay next to the number */
  S.billNote = act(function (tripId, text) {
    var trip = S.trip(tripId), at = stamp(trip), m = me(), fee = S.fee(trip);
    var b = st.billing.bills[tripId] || (st.billing.bills[tripId] = { status: 'none', notes: [] });
    b.notes = b.notes || [];
    b.notes.push({ at: at, by: m.person, co: m.co, role: m.id, text: text });
    log(trip, at, 'msg', '费用备注：' + text, 'ops');
    if (fee) notify([finSeat(trip, TS.other(m.co)), opsSeat(trip, TS.other(m.co))], trip, m.person + ' 在 ' + trip.id + ' 的费用上留了备注：' + text, at);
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
  /* The file as CargoWise holds it: the truck is a Consol, each AGS booking on it a Shipment, the stops its Legs.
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
        line('SHR', '共享空间费 ' + fee.pallets + ' 板', 'rev', 'SPEEDXORD', fee.base, fee.formula);
        if (fee.extra) line('STP', '额外停靠', 'rev', 'SPEEDXORD', fee.extra, '');
      }
    } else if (fee) {
      if (fee.settle === 'pay') line('LHL', '干线分摊 ' + lane + '（直接付卡车公司）', 'cost', carrier, fee.amount, 'PAY trucker · ' + fee.formula);
      else {
        line('SHR', '共享空间费 ' + fee.pallets + ' 板（搭 SpeedX 车）', 'cost', 'SPEEDXORD', fee.base, 'BILL · ' + fee.formula);
        if (fee.extra) line('STP', '额外停靠', 'cost', 'SPEEDXORD', fee.extra, '');
      }
    }
    var mine = trip.cargo.filter(function (c) { return c.owner === 'AGS'; })[0];
    return { status: 'none', consolNo: '', shipmentNo: '', shipments: shipmentsOf(trip), branch: trip.owner === 'AGS' ? trip.branch : (mine ? hub(mine.from) : trip.branch),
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
  S.setRole = function (id) { st.role = id; S.save(); };
  S.setBranch = function (b) { if (TS.BRANCHES[b]) { st.branch = b; S.save(); } };
  S.readAll = function (roleId) { S.notesFor(roleId).forEach(function (n) { n.read = true; }); S.save(); };
  S.readOne = function (id) { st.notes.forEach(function (n) { if (n.id === id) n.read = true; }); S.save(); };
  S.setWelcomed = function () { st.welcomed = true; S.save(); };
})(typeof window !== 'undefined' ? window : globalThis);
