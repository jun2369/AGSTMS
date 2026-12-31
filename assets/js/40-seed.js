/* The demo's starting point: a small day at both companies, one example of each situation, so that a list on the screen
   stays short. Instead of hand-writing trips in every status, the seed replays the work through the same functions the
   screens use (order, truck, publish, request, approve, load, leave, arrive, bill), so the history, tasks, notifications
   and e-mails it leaves are exactly what the workflow produces. All data is fictional.

   Who does what is written as a role, "ags_ops#1" is the second account of it. The orders come first, in the order they
   were entered, because their numbers go on to the trucks and the bills. Which truck plays which part is kept in
   state.demo, for the demo guide and the checks. (The checks play further scenes on top of it: tests/scenes.js.) */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};

  /* what a seed is written with; the longer list of the checks uses the same words */
  TS.seedKit = function () {
    var S = TS.S, K = {};
    K.as = function (who, t, fn) { return S.as(who, t, fn); };
    K.task = function (id, type, role) { return S.get().tasks.filter(function (k) { return k.trip === id && k.type === type && k.status === 'open' && (!role || k.role === role); })[0]; };
    /* an order: K.order('ags_ops', at, 'sheet', 'ORD', 'LAX', pallets, weight, { ... }) → its number */
    K.order = function (who, t, src, from, to, pallets, weight, o) {
      var co = /^ags/.test(who) ? 'AGS' : 'SPX';
      function loc(h) { return TS.BRANCHES[h] ? TS.whOf(co, h) : 'ST_' + h; }
      return K.as(who, t, function () { return S.createBooking(Object.assign({ from: loc(from), to: loc(to), pallets: pallets, weight: weight }, o), { src: src }).id; });
    };
    /* a truck that carries these orders, from the first one's station to where it goes */
    K.truck = function (who, t, startAt, orders, o) {
      var list = orders.map(function (id) { return S.booking(id); }), co = /^ags/.test(who) ? 'AGS' : 'SPX';
      return K.as(who, t, function () {
        return S.createTrip(Object.assign({ owner: co, vehicle: '53', origin: list[0].from, dest: list[0].to, startAt: startAt, cargo: list.map(function (b) { return S.bookingCargo(b); }) }, o), 'ready').id;
      });
    };
    K.share = function (who, t, id, positions, reserve, deadline) { K.as(who, t, function () { S.publish(id, { positions: positions, reserve: reserve, deadline: deadline }); }); };
    K.ask = function (who, t, id, order) { return K.as(who, t, function () { return S.submitRequest(id, S.bookingCargo(S.booking(order))); }); };
    K.accept = function (who, t, q) { K.as(who, t, function () { S.decide(q.id, 'accept', ''); }); };
    K.stage = function (who, t, id) { K.as(who, t, function () { S.whStage(K.task(id, 'wh_stage', who.split('#')[0]).id); }); };
    K.load = function (who, t, id, actuals, note) { K.as(who, t, function () { S.whLoad(id, actuals, note); }); };
    K.leave = function (who, t, id) { K.as(who, t, function () { S.depart(id); }); };
    K.arrive = function (who, t, id) { K.as(who, t, function () { S.receive(id); }); };
    K.pics = function (who, t, id, phase, names) { K.as(who, t, function () { S.addPhotos(id, phase, names.map(function (n) { return { pic: n }; })); }); };
    /* the bell holds the last three for each role, at most the last two of them new; the outbox the last few */
    K.finish = function (newSince) {
      var st = S.get(), seen = {};
      st.notes = st.notes.slice().sort(function (a, b) { return b.at - a.at; }).filter(function (n) {
        var i = seen[n.to] = (seen[n.to] || 0) + 1;
        if (i > 2 || n.at < newSince) n.read = true;
        return i <= 3;
      }).reverse();
      st.outbox = st.outbox.slice().sort(function (a, b) { return a.at - b.at; }).slice(-4);
      st.seq.bk = Math.max(st.seq.bk, TS.LAST_NO);
      st.clock = TS.CFG.demoNow;
      st.role = 'ags_ops'; st.acct = 0;
      return st;
    };
    return K;
  };

  TS.seed = function () {
    var S = TS.S, at = TS.E.at, q;
    S.set(S.blank());
    var st = S.get(), d = st.demo = {}, K = TS.seedKit();
    st.seq.bk = TS.LAST_NO - 14;

    /* ---- the orders, both companies' and everybody's ---- */
    var o1 = K.order('ags_ops', at(-3, 10, 5), 'sheet', 'ORD', 'DFW', 12, 10400, { ref: '695-20410939', desc: '汽配', client: 'Lakeside Auto Parts', bill: 2460, day: -2, readyAt: at(-2, 15, 0) });
    var o2 = K.order('spx_ops', at(-2, 11, 20), 'api', 'ORD', 'DFW', 5, 4100, { ref: 'SPX-B88201', desc: '末端派送包裹', day: -2, readyAt: at(-2, 16, 0) });
    var o3 = K.order('ags_ops', at(-2, 14, 10), 'sheet', 'ORD', 'JFK', 14, 11800, { ref: '297-66101177', desc: '服装', client: 'Maple Leaf Apparel', bill: 2980, day: -1, readyAt: at(-1, 15, 0) });
    var o4 = K.order('spx_ops', at(-1, 9, 40), 'api', 'ORD', 'JFK', 4, 3300, { ref: 'SPX-B88214', desc: '末端派送包裹', day: -1, readyAt: at(-1, 16, 0) });
    var o5 = K.order('spx_ops#1', at(-1, 15, 5), 'api', 'ATL', 'JFK', 16, 13200, { ref: 'SPX-B44018', desc: '末端派送包裹', day: 0, readyAt: at(0, 14, 0) });
    var o6 = K.order('spx_ops', at(-1, 16, 0), 'api', 'ORD', 'ATL', 15, 12300, { ref: 'SPX-B88236', desc: '末端派送包裹', day: 0, readyAt: at(0, 15, 0) });
    var o7 = K.order('ags_ops#1', at(0, 9, 10), 'ai', 'ORD', 'ATL', 3, 2700, { ref: '160-55190027', desc: '家居用品', client: 'Harbor Home Goods', bill: 690, day: 0, readyAt: at(0, 16, 30) });
    var o8 = K.order('ags_ops', at(0, 10, 25), 'sheet', 'ORD', 'LAX', 10, 8600, { ref: '176-48213359', desc: '电商小包', client: 'Sunrise Trading', bill: 4850, day: 0, readyAt: at(0, 18, 0) });
    var o9 = K.order('spx_ops#1', at(0, 11, 30), 'api', 'LAX', 'ORD', 12, 9900, { ref: 'SPX-B77126', desc: '末端派送包裹', day: 1, readyAt: at(1, 11, 0) });
    var o10 = K.order('ags_ops#1', at(0, 12, 15), 'sheet', 'DFW', 'ATL', 8, 6900, { ref: '235-70611849', desc: '汽配', client: 'Lakeside Auto Parts', bill: 2150, day: 1, readyAt: at(1, 9, 0) });
    var o11 = K.order('ags_wh#1', at(0, 14, 20), 'manual', 'LAX', 'ORD', 4, 3000, { ref: '988-51260197', desc: '3C 配件', client: 'Brightway Electronics', bill: 1980, day: 1, readyAt: at(1, 12, 0) });
    var o12 = K.order('spx_wh#1', at(0, 14, 50), 'manual', 'JFK', 'BOS', 2, 1600, { ref: 'SPX-B66048', desc: '末端派送包裹', day: 0, readyAt: at(0, 19, 0) });
    var o13 = K.order('ags_ops#1', at(0, 15, 30), 'manual', 'ORD', 'LAX', 4, 3400, { ref: '784-30917749', desc: '家居用品', client: 'Harbor Home Goods', bill: 1860, day: 0, readyAt: at(0, 18, 30) });
    var o14 = K.order('spx_ops', at(0, 15, 55), 'api', 'ORD', 'LAX', 3, 2400, { ref: 'SPX-B88271', desc: '末端派送包裹', day: 0, readyAt: at(0, 19, 0) });
    d.orders = { mine: o13, ride: o14, alone: o12, asked: o11 };

    /* ---- done: AGS ORD → DFW · delivered last night · SpeedX loaded one pallet short. The bill waits for SpeedX, the
            CargoWise file for AGS finance ---- */
    d.done = K.truck('ags_ops', at(-3, 14, 30), at(-2, 17, 0), [o1], { carrier: 'Midwest Linehaul', driver: 'Dave Kowalski', truckNo: 'TRL-4821', linehaul: 2350 });
    K.share('ags_ops', at(-3, 15, 0), d.done, 8, 2, at(-2, 15, 0));
    q = K.ask('spx_ops', at(-2, 11, 40), d.done, o2);
    K.accept('ags_ops', at(-2, 12, 5), q);
    K.stage('ags_wh', at(-2, 15, 20), d.done);
    K.stage('spx_wh', at(-2, 16, 25), d.done);
    var short = {}; short[S.trip(d.done).cargo[1].id] = 4;
    K.load('ags_wh', at(-2, 17, 40), d.done, short, '1 板没赶上截单');
    K.pics('ags_wh', at(-2, 17, 42), d.done, 'load', ['staged', 'loaded']);
    K.as('ags_ops', at(-2, 17, 50), function () {
      var x = S.trip(d.done).exceptions;
      S.resolveException(d.done, x[x.length - 1].id, '已和 SpeedX 确认：剩下 1 板改走下一趟车，费用按实际 4 板算');
    });
    K.leave('ags_wh', at(-2, 18, 5), d.done);
    K.pics('ags_wh', at(-2, 18, 6), d.done, 'depart', ['truck']);
    K.arrive('ags_wh#1', at(-1, 20, 15), d.done);
    K.pics('ags_wh#1', at(-1, 20, 18), d.done, 'arrive', ['dropped']);
    K.as('ags_fin', at(0, 9, 30), function () { S.issueBill(d.done); });
    K.as('ags_fin', at(0, 9, 35), function () { S.billNote(d.done, '计划 5 板、实际装车 4 板，账单按实际 4 板出。'); });

    /* ---- road: AGS ORD → JFK · left last night with SpeedX freight, running 30 minutes late ---- */
    d.road = K.truck('ags_ops', at(-2, 15, 0), at(-1, 18, 0), [o3], { carrier: 'Great Lakes Carriers', driver: 'Darnell Hayes', truckNo: 'TRL-6144', linehaul: 2280 });
    K.share('ags_ops', at(-2, 15, 20), d.road, 8, 2, at(-1, 15, 0));
    q = K.ask('spx_ops', at(-1, 9, 55), d.road, o4);
    K.accept('ags_ops', at(-1, 10, 20), q);
    K.stage('ags_wh', at(-1, 16, 40), d.road);
    K.stage('spx_wh', at(-1, 17, 10), d.road);
    K.load('ags_wh', at(-1, 18, 35), d.road);
    K.pics('ags_wh', at(-1, 18, 37), d.road, 'load', ['wrapped']);
    K.leave('ags_wh', at(-1, 19, 0), d.road);
    K.pics('ags_wh', at(-1, 19, 1), d.road, 'depart', ['truck2']);
    K.as('ags_ops', at(0, 15, 40), function () { S.reportDelay(d.road, 30, 'Road work on I-80'); });
    K.as('spx_ops', at(0, 15, 46), function () { S.message(d.road, '收到，JFK 这边晚 30 分钟去提货。'); });

    /* ---- out: SpeedX ATL → JFK · loaded, about to leave ---- */
    d.out = K.truck('spx_ops#1', at(-1, 15, 20), at(0, 15, 40), [o5], { carrier: 'Sunbelt Express', driver: 'Nate Brooks', truckNo: 'TRL-3066', linehaul: 2100 });
    K.as('spx_ops#1', at(-1, 15, 30), function () { S.confirmTrip(d.out); });
    K.stage('spx_wh', at(0, 14, 40), d.out);
    K.load('spx_wh', at(0, 16, 10), d.out);

    /* ---- load: SpeedX ORD → ATL · today 17:00 · confirmed with AGS freight, the warehouses are getting ready ---- */
    d.load = K.truck('spx_ops', at(-1, 16, 20), at(0, 17, 0), [o6], { carrier: 'Prairie Freight', driver: 'Owen Brandt', truckNo: 'TRL-5127', linehaul: 1760 });
    K.share('spx_ops', at(-1, 16, 30), d.load, 9, 0, at(0, 14, 0));
    q = K.ask('ags_ops#1', at(0, 9, 20), d.load, o7);
    K.accept('spx_ops', at(0, 9, 45), q);
    K.stage('spx_wh', at(0, 15, 50), d.load);
    K.as('ags_wh', at(0, 16, 5), function () { S.message(d.load, 'AGS 这 3 板 16:45 前送到 SpeedX ORD 仓。'); });

    /* ---- main: AGS ORD → LAX · tonight · published, waiting for a request: the truck the demo is about ---- */
    d.main = K.truck('ags_ops', at(0, 14, 5), at(0, 20, 0), [o8], { carrier: 'Midwest Linehaul', driver: 'Carlos Mendez', truckNo: 'TRL-4836', linehaul: 4900 });
    K.share('ags_ops', at(0, 15, 10), d.main, 12, 2, at(0, 19, 0));
    K.as('ags_ops', at(0, 15, 20), function () { S.addComment(d.main, 'stop:WH_AGS_ORD:pickup', '4 号门今晚有另一趟车在装，' + d.main + ' 请走 6 号门。'); });
    K.as('ags_wh', at(0, 15, 34), function () { S.addComment(d.main, 'stop:WH_AGS_ORD:pickup', '收到，6 号门 19:45 前清空。', S.trip(d.main).comments[0].id); });

    /* ---- back: SpeedX LAX → ORD · tomorrow · the other way round: AGS asked for a ride, SpeedX has to answer ---- */
    d.back = K.truck('spx_ops#1', at(0, 13, 0), at(1, 14, 0), [o9], { carrier: 'Pacific Coast Linehaul', driver: 'Paul Gallo', truckNo: 'TRL-7702', linehaul: 4700 });
    K.share('spx_ops#1', at(0, 13, 10), d.back, 10, 2, at(1, 11, 0));
    K.ask('ags_ops#1', at(0, 15, 35), d.back, o11);

    /* ---- ready: AGS DFW → ATL · tomorrow · entered, not published yet: what AGS has to do first ---- */
    d.ready = K.truck('ags_ops#1', at(0, 15, 25), at(1, 10, 0), [o10], { carrier: 'Sunbelt Express', driver: 'Elena Park', truckNo: 'TRL-4852', linehaul: 1690 });

    return K.finish(at(0, 15, 0));
  };
})(typeof window !== 'undefined' ? window : globalThis);
