/* The demo's starting point: a small day at both companies, one example of each situation, so that a list on the screen
   holds one to three lines. Instead of hand-writing trips in every status, the seed replays the work through the same
   functions the screens use (create, publish, request, approve, load, drive, bill), so the history, tasks and
   notifications it leaves are exactly what the workflow produces. All data is fictional.

   Who does what is written as a seat: "ags_ops@LAX" is AGS operations at the LAX station. The numbers come from the
   store: one serial from the booking to the truck and its bill. Which truck plays which part is kept in state.demo, for
   the demo guide and the checks. (The checks also use a longer list with every situation: tests/full-seed.js.) */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};

  TS.seed = function () {
    var S = TS.S, at = TS.E.at;
    S.set(S.blank());
    var st = S.get(), d = st.demo = {}, q;

    function as(who, t, fn) { return S.as(who, t, fn); }
    function open(id, type, who) {
      var p = who.split('@');
      return st.tasks.filter(function (k) { return k.trip === id && k.type === type && k.role === p[0] && (k.branch || '') === (p[1] || '') && k.status === 'open'; })[0];
    }
    function trip(who, t, o) { return as(who, t, function () { return S.createTrip(Object.assign({ owner: /^ags/.test(who) ? 'AGS' : 'SPX', vehicle: '53' }, o), 'ready').id; }); }
    function share(who, t, id, o) { as(who, t, function () { S.publish(id, o); }); }
    function ask(who, t, id, o) { return as(who, t, function () { return S.submitRequest(id, o); }); }
    function accept(who, t, r) { as(who, t, function () { S.decide(r.id, 'accept', ''); }); }
    function ack(id, t) { as('driver', t, function () { S.driverAck(open(id, 'driver_ack', 'driver').id); }); }
    function stage(id, who, t) { as(who, t, function () { S.whStage(open(id, 'wh_stage', who).id); }); }
    function load(id, who, t, actuals, note) { as(who, t, function () { S.whLoad(open(id, 'wh_load', who).id, actuals, note); }); }
    function drive(id, times) { for (var i = 0; i < (times || 1); i++) as('driver', null, function () { S.driverStep(id); }); }
    function book(who, t, src, o) { as(who, t, function () { S.createBooking(o, { src: src }); }); }

    /* ---- done: AGS → TOL → DTW · yesterday · SpeedX loaded one pallet short. The bill waits for SpeedX, the
            CargoWise file for AGS finance ---- */
    d.done = trip('ags_ops@ORD', at(-2, 14, 30), { origin: 'WH_AGS_ORD', startAt: at(-1, 17, 0), dests: ['ST_TOL', 'ST_DTW'],
      carrier: 'Midwest Linehaul', driver: 'Dave Kowalski', truckNo: 'TRL-4821', linehaul: 1380,
      cargo: [{ ref: '695-20410939', desc: '汽配', client: 'Lakeside Auto Parts', bill: 1580, pallets: 11, weight: 9900, to: 'ST_DTW', sheet: true },
              { ref: '297-66101177', desc: '服装', client: 'Maple Leaf Apparel', bill: 720, pallets: 6, weight: 4900, to: 'ST_TOL', sheet: true }] });
    share('ags_ops@ORD', at(-2, 15, 0), d.done, { positions: 7, reserve: 2, deadline: at(-1, 15, 0) });
    q = ask('spx_ops@ORD', at(-2, 15, 40), d.done, { ref: 'SPX-B88201', desc: '末端派送包裹', pallets: 5, weight: 4100, from: 'WH_SPX_ORD', to: 'ST_TOL', readyAt: at(-1, 17, 30) });
    accept('ags_ops@ORD', at(-2, 16, 5), q);
    ack(d.done, at(-1, 13, 30));
    stage(d.done, 'ags_wh@ORD', at(-1, 16, 20));
    drive(d.done);                                       // arrives AGS ORD
    stage(d.done, 'spx_wh@ORD', at(-1, 17, 25));
    load(d.done, 'ags_wh@ORD', at(-1, 17, 50));
    drive(d.done, 2);                                    // leaves AGS ORD, arrives SpeedX ORD
    var short = {}; short[S.trip(d.done).cargo.filter(function (c) { return c.owner === 'SPX'; })[0].id] = 4;
    load(d.done, 'spx_wh@ORD', at(-1, 18, 30), short, '1 板没赶上截单');
    as('ags_ops@ORD', at(-1, 18, 36), function () {
      var x = S.trip(d.done).exceptions;
      S.resolveException(d.done, x[x.length - 1].id, '已和 SpeedX 确认：剩下 1 板改走明天的车，费用按实际 4 板算');
    });
    drive(d.done, 5);
    as('ags_fin', at(0, 9, 30), function () { S.issueBill(d.done); });
    as('ags_fin', at(0, 9, 35), function () { S.billNote(d.done, '计划 5 板、实际装车 4 板，账单按实际 4 板出。'); });

    /* ---- road: AGS ATL → BNA → CLT · today · on the way with SpeedX freight, running 30 minutes late ---- */
    d.road = trip('ags_ops@ATL', at(-1, 14, 0), { origin: 'WH_AGS_ATL', startAt: at(0, 12, 0), dests: ['ST_BNA', 'ST_CLT'],
      carrier: 'Sunbelt Express', driver: 'Darnell Hayes', truckNo: 'TRL-6144', linehaul: 1480,
      cargo: [{ ref: '176-48240019', desc: '电商小包', client: 'Sunrise Trading', bill: 1250, pallets: 9, weight: 7100, to: 'ST_CLT', sheet: true },
              { ref: '784-30931108', desc: '家居用品', client: 'Harbor Home Goods', bill: 700, pallets: 6, weight: 5400, to: 'ST_BNA', sheet: true }] });
    share('ags_ops@ATL', at(-1, 14, 20), d.road, { positions: 8, reserve: 2, deadline: at(0, 11, 0) });
    q = ask('spx_ops@ATL', at(-1, 15, 10), d.road, { ref: 'SPX-B44018', desc: '末端派送包裹', pallets: 4, weight: 3300, from: 'WH_SPX_ATL', to: 'ST_BNA', readyAt: at(0, 12, 30) });
    accept('ags_ops@ATL', at(-1, 15, 30), q);
    ack(d.road, at(0, 9, 10));
    stage(d.road, 'ags_wh@ATL', at(0, 11, 20));
    drive(d.road);
    stage(d.road, 'spx_wh@ATL', at(0, 12, 35));
    load(d.road, 'ags_wh@ATL', at(0, 12, 50));
    drive(d.road, 2);
    load(d.road, 'spx_wh@ATL', at(0, 13, 32));
    drive(d.road);                                       // on the road
    as('driver', at(0, 15, 40), function () { S.reportDelay(d.road, 30, 'I-24 Chattanooga 段施工，车流很慢'); });
    as('spx_ops@ATL', at(0, 15, 46), function () { S.message(d.road, '收到，已通知 BNA 站晚 30 分钟接车。'); });

    /* ---- load: SpeedX → MKE → MSN · today 17:00 · confirmed with AGS freight, the warehouses are getting ready ---- */
    d.load = trip('spx_ops@ORD', at(-1, 16, 0), { origin: 'WH_SPX_ORD', startAt: at(0, 17, 0), dests: ['ST_MKE', 'ST_MSN'],
      carrier: 'Great Lakes Carriers', driver: 'Dave Kowalski', truckNo: 'TRL-5127', linehaul: 620,
      cargo: [{ ref: 'SPX-B88236', desc: '末端派送包裹', pallets: 9, weight: 7300, to: 'ST_MSN' },
              { ref: 'SPX-B88237', desc: '末端派送包裹', pallets: 8, weight: 6400, to: 'ST_MKE' }] });
    share('spx_ops@ORD', at(-1, 16, 30), d.load, { positions: 9, reserve: 0, deadline: at(0, 14, 0) });
    q = ask('ags_ops@ORD', at(-1, 17, 5), d.load, { ref: '160-55190027', desc: '家居用品', client: 'Harbor Home Goods', bill: 390, pallets: 3, weight: 2700,
      from: 'WH_AGS_ORD', to: 'ST_MKE', readyAt: at(0, 17, 30), settle: 'bill' });
    accept('spx_ops@ORD', at(-1, 17, 30), q);
    ack(d.load, at(0, 13, 5));
    stage(d.load, 'spx_wh@ORD', at(0, 15, 50));
    as('ags_wh@ORD', at(0, 16, 5), function () { S.message(d.load, 'AGS 仓这 3 板 17:30 前备好，车到了直接进 4 号门。'); });

    /* ---- lax: AGS LAX → PHX → DFW · tomorrow · published, SpeedX LAX can ride ---- */
    d.lax = trip('ags_ops@LAX', at(0, 9, 30), { origin: 'WH_AGS_LAX', startAt: at(1, 14, 0), dests: ['ST_PHX', 'WH_AGS_DFW'],
      carrier: 'Pacific Coast Linehaul', driver: 'Owen Brandt', truckNo: 'TRL-7702', linehaul: 3900,
      cargo: [{ ref: '988-51260197', desc: '3C 配件', client: 'Brightway Electronics', bill: 2850, pallets: 10, weight: 7200, to: 'WH_AGS_DFW', sheet: true },
              { ref: '618-20977377', desc: '家居用品', client: 'Harbor Home Goods', bill: 880, pallets: 5, weight: 4600, to: 'ST_PHX', sheet: true }] });
    share('ags_ops@LAX', at(0, 9, 50), d.lax, { positions: 7, reserve: 2, deadline: at(1, 11, 0), allowPickup: true, allowDrop: true });

    /* ---- jfk: SpeedX JFK → BOS · tonight · a 26 ft box truck, published, AGS JFK can ride ---- */
    d.jfk = trip('spx_ops@JFK', at(0, 12, 40), { origin: 'WH_SPX_JFK', startAt: at(0, 21, 0), dests: ['ST_BOS'], vehicle: '26',
      carrier: 'Atlantic Line Haul', driver: 'Paul Gallo', truckNo: 'BOX-2207', linehaul: 780,
      cargo: [{ ref: 'SPX-N71203', desc: '末端派送包裹', pallets: 6, weight: 4200, to: 'ST_BOS' }] });
    share('spx_ops@JFK', at(0, 13, 0), d.jfk, { positions: 4, reserve: 2, deadline: at(0, 19, 30), allowPickup: true });

    /* ---- main: AGS → IND → CMH · tonight · published, waiting for a request: the truck the demo is about ---- */
    d.main = trip('ags_ops@ORD', at(0, 14, 5), { origin: 'WH_AGS_ORD', startAt: at(0, 18, 0), dests: ['ST_IND', 'ST_CMH'],
      carrier: 'Midwest Linehaul', driver: 'Carlos Mendez', truckNo: 'TRL-4836', linehaul: 1450,
      cargo: [{ ref: '176-48213359', desc: '电商小包', client: 'Sunrise Trading', bill: 720, pallets: 6, weight: 5400, to: 'ST_CMH', sheet: true },
              { ref: '297-66120488', desc: '服装', client: 'Maple Leaf Apparel', bill: 850, pallets: 7, weight: 6000, to: 'ST_CMH', sheet: true },
              { ref: '784-30917749', desc: '家居用品', client: 'Harbor Home Goods', bill: 780, pallets: 7, weight: 6100, to: 'ST_IND', sheet: true }] });

    /* two AGS bookings wait for a truck: one fits AGS's own, the other SpeedX's */
    book('ags_ops@ORD', at(0, 14, 40), 'sheet', { ref: '176-48213419', desc: '电商小包', client: 'Brightway Electronics', bill: 480, pallets: 4, weight: 3400, from: 'WH_AGS_ORD', to: 'ST_IND', day: 0, readyAt: at(0, 17, 0) });
    book('ags_ops@ORD', at(0, 14, 41), 'sheet', { ref: '160-55208247', desc: '3C 配件', client: 'Brightway Electronics', bill: 520, pallets: 4, weight: 3100, from: 'WH_AGS_ORD', to: 'ST_STL', day: 0, readyAt: at(0, 18, 0) });
    book('ags_ops@LAX', at(0, 14, 50), 'sheet', { ref: '618-20977429', desc: '家居用品', client: 'Harbor Home Goods', bill: 1300, pallets: 4, weight: 3600, from: 'WH_AGS_LAX', to: 'WH_AGS_DFW', day: 1, readyAt: at(1, 10, 0) });

    share('ags_ops@ORD', at(0, 15, 10), d.main, { positions: 5, reserve: 1, deadline: at(0, 18, 0) });

    /* ---- back: SpeedX → STL · tonight · published: the other way round, AGS asks SpeedX ---- */
    d.back = trip('spx_ops@ORD', at(0, 15, 20), { origin: 'WH_SPX_ORD', startAt: at(0, 20, 0), dests: ['ST_STL'],
      carrier: 'Prairie Freight', driver: 'Nate Brooks', truckNo: 'TRL-3066', linehaul: 1250,
      cargo: [{ ref: 'SPX-B88240', desc: '末端派送包裹', pallets: 18, weight: 15100, to: 'ST_STL' }] });
    share('spx_ops@ORD', at(0, 15, 40), d.back, { positions: 6, reserve: 2, deadline: at(0, 19, 0) });

    /* ---- ready: AGS → DTW · tomorrow · entered, not published yet: what AGS has to do first ---- */
    d.ready = trip('ags_ops@ORD', at(0, 15, 25), { origin: 'WH_AGS_ORD', startAt: at(1, 19, 30), dests: ['ST_DTW'],
      carrier: 'Midwest Linehaul', driver: 'Elena Park', truckNo: 'TRL-4852', linehaul: 1180,
      cargo: [{ ref: '695-20418877', desc: '汽配', client: 'Lakeside Auto Parts', bill: 1980, pallets: 17, weight: 15100, to: 'ST_DTW', sheet: true }] });

    /* two SpeedX bookings wait for a truck: one fits AGS's, the other SpeedX's own */
    book('spx_ops@ORD', at(0, 15, 55), 'api', { ref: 'SPX-B88271', desc: '末端派送包裹', pallets: 3, weight: 2400, from: 'WH_SPX_ORD', to: 'ST_IND', day: 0, readyAt: at(0, 18, 0) });
    book('spx_ops@ORD', at(0, 15, 56), 'api', { ref: 'SPX-B88290', desc: '末端派送包裹', pallets: 2, weight: 1600, from: 'WH_SPX_ORD', to: 'ST_STL', day: 0, readyAt: at(0, 19, 0) });

    /* a comment on a stop, with a reply */
    as('ags_ops@ORD', at(0, 15, 20), function () { S.addComment(d.main, 'stop:WH_AGS_ORD:pickup', '4 号门今晚有另一趟车在装，' + d.main + ' 请走 6 号门。'); });
    as('ags_wh@ORD', at(0, 15, 34), function () { S.addComment(d.main, 'stop:WH_AGS_ORD:pickup', '收到，6 号门 17:45 前清空。', S.trip(d.main).comments[0].id); });
    as('spx_ops@ORD', at(0, 15, 48), function () { S.addComment(d.main, 'stop:ST_IND:drop', '22:00 以后 IND 站只开 2 号门，司机到了按门铃。'); });

    /* the bell: the last three for each seat, at most the last two of them new */
    var seen = {};
    st.notes = st.notes.slice().sort(function (a, b) { return b.at - a.at; }).filter(function (n) {
      var k = n.to + '@' + (n.branch || ''), i = seen[k] = (seen[k] || 0) + 1;
      if (i > 2 || n.at < at(0, 15, 0)) n.read = true;
      return i <= 3;
    }).reverse();
    st.seq.bk = TS.LAST_NO;                              // the inbound orders on screen have the numbers before it
    st.clock = TS.CFG.demoNow;
    st.role = 'ags_ops'; st.branch = 'ORD';
    return st;
  };
})(typeof window !== 'undefined' ? window : globalThis);
