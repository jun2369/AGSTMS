/* The long demo list, for the automatic checks only: 19 trucks in every situation the rules have to handle. The app itself
   starts with the short list in assets/js/40-seed.js. The trucks have fixed numbers here so that a check can name them.

   Instead of hand-writing trips in every status, the seed replays a few days of work
   through the same functions the screens use (create, publish, request, approve, load, drive, receive, bill, push),
   so the history, tasks and notifications it leaves are exactly what the workflow produces. All data is fictional.

   Who does what is written as a seat: "ags_ops@LAX" is AGS operations at the LAX station. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};

  TS.fullSeed = function () {
    var S = TS.S, E = TS.E, at = E.at;
    S.set(S.blank());
    var st = S.get(), q;
    st.seq.bk = 4000;

    function as(who, t, fn) { return S.as(who, t, fn); }
    function open(id, type, who) {
      var p = who.split('@');
      return st.tasks.filter(function (k) { return k.trip === id && k.type === type && k.role === p[0] && (k.branch || '') === (p[1] || '') && k.status === 'open'; })[0];
    }
    function ack(id, t) { as('driver', t, function () { S.driverAck(open(id, 'driver_ack', 'driver').id); }); }
    function stage(id, who, t) { as(who, t, function () { S.whStage(open(id, 'wh_stage', who).id); }); }
    function load(id, who, t, actuals, note) { as(who, t, function () { S.whLoad(open(id, 'wh_load', who).id, actuals, note); }); }
    function drive(id, times) { for (var i = 0; i < (times || 1); i++) as('driver', null, function () { S.driverStep(id); }); }

    /* =============================== ORD: trips inside the Midwest =============================== */

    /* ---- T-2011 · SpeedX → STL · two days ago · finished, AGS rode along, bill settled ---- */
    as('spx_ops@ORD', at(-3, 14, 10), function () {
      S.createTrip({ id: 'T-2011', owner: 'SPX', origin: 'WH_SPX_ORD', startAt: at(-2, 19, 0), dests: ['ST_STL'], vehicle: '53',
        carrier: 'Prairie Freight', driver: 'Luis Ortega', truckNo: 'TRL-3041', linehaul: 1250,
        cargo: [{ ref: 'SPX-B88164', desc: '末端派送包裹', pallets: 9, weight: 7400, to: 'ST_STL' },
                { ref: 'SPX-B88165', desc: '末端派送包裹', pallets: 7, weight: 5900, to: 'ST_STL' }] }, 'ready');
    });
    as('spx_ops@ORD', at(-3, 14, 20), function () { S.publish('T-2011', { positions: 8, reserve: 2, deadline: at(-2, 16, 0) }); });
    q = as('ags_ops@ORD', at(-3, 15, 5), function () {
      return S.submitRequest('T-2011', { ref: '176-48190227', desc: '电商小包', client: 'Brightway Electronics', bill: 620, pallets: 6, weight: 5200,
        from: 'WH_AGS_ORD', to: 'ST_STL', readyAt: at(-2, 18, 30), settle: 'bill' });
    });
    as('spx_ops@ORD', at(-3, 15, 30), function () { S.decide(q.id, 'accept', ''); });
    ack('T-2011', at(-2, 15, 40));
    stage('T-2011', 'spx_wh@ORD', at(-2, 18, 20));
    drive('T-2011');                                   // arrives SpeedX ORD
    stage('T-2011', 'ags_wh@ORD', at(-2, 19, 25));
    load('T-2011', 'spx_wh@ORD', at(-2, 19, 50));
    drive('T-2011', 2);                                // leaves SpeedX ORD, arrives AGS ORD
    load('T-2011', 'ags_wh@ORD', at(-2, 20, 32));
    drive('T-2011', 3);                                // leaves ORD, arrives STL, unloaded
    as('spx_ops@ORD', at(-1, 10, 0), function () { S.issueBill('T-2011'); });
    as('ags_fin', at(-1, 14, 0), function () { S.confirmBill('T-2011'); });
    as('ags_fin', at(-1, 14, 10), function () { S.cwPush('T-2011'); });
    as('ags_fin', at(0, 10, 0), function () { S.settleBill('T-2011'); });
    as('ags_fin', at(0, 10, 5), function () { S.cwComplete('T-2011'); });

    /* ---- T-1035 · AGS → TOL → DTW · yesterday · finished, SpeedX loaded one pallet short, bill waiting ---- */
    as('ags_ops@ORD', at(-2, 14, 30), function () {
      S.createTrip({ id: 'T-1035', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(-1, 17, 0), dests: ['ST_TOL', 'ST_DTW'], vehicle: '53',
        carrier: 'Midwest Linehaul', driver: 'Dave Kowalski', truckNo: 'TRL-4821', linehaul: 1380,
        cargo: [{ ref: '695-20410939', desc: '汽配', client: 'Lakeside Auto Parts', bill: 980, pallets: 7, weight: 6300, to: 'ST_DTW', sheet: true },
                { ref: '112-73329918', desc: '电商小包', client: 'Sunrise Trading', bill: 760, pallets: 6, weight: 5000, to: 'ST_DTW', sheet: true },
                { ref: '297-66101177', desc: '服装', client: 'Maple Leaf Apparel', bill: 540, pallets: 4, weight: 3500, to: 'ST_TOL', sheet: true }] }, 'ready');
    });
    as('ags_ops@ORD', at(-2, 15, 0), function () { S.publish('T-1035', { positions: 7, reserve: 2, deadline: at(-1, 15, 0) }); });
    q = as('spx_ops@ORD', at(-2, 15, 40), function () {
      return S.submitRequest('T-1035', { ref: 'SPX-B88201', desc: '末端派送包裹', pallets: 5, weight: 4100, from: 'WH_SPX_ORD', to: 'ST_TOL', readyAt: at(-1, 17, 30) });
    });
    as('ags_ops@ORD', at(-2, 16, 5), function () { S.decide(q.id, 'accept', ''); });
    ack('T-1035', at(-1, 13, 30));
    stage('T-1035', 'ags_wh@ORD', at(-1, 16, 20));
    drive('T-1035');
    stage('T-1035', 'spx_wh@ORD', at(-1, 17, 25));
    load('T-1035', 'ags_wh@ORD', at(-1, 17, 50));
    drive('T-1035', 2);
    var rider = S.trip('T-1035').cargo.filter(function (c) { return c.owner === 'SPX'; })[0];
    var short = {}; short[rider.id] = 4;
    load('T-1035', 'spx_wh@ORD', at(-1, 18, 30), short, '1 板没赶上截单');
    as('ags_ops@ORD', at(-1, 18, 36), function () {
      var t = S.trip('T-1035');
      S.resolveException('T-1035', t.exceptions[t.exceptions.length - 1].id, '已和 SpeedX 确认：剩下 1 板改走明天的车，费用按实际 4 板算');
    });
    drive('T-1035', 5);
    as('ags_fin', at(0, 9, 30), function () { S.issueBill('T-1035'); });
    as('ags_fin', at(0, 9, 35), function () { S.billNote('T-1035', '计划 5 板、实际装车 4 板，账单按实际 4 板出。'); });
    /* the CargoWise file for this trip is still to be pushed: that is finance's open task in the demo */

    /* ---- T-1039 · AGS → IND → CVG · today · on the road with SpeedX freight, running 30 minutes late ---- */
    as('ags_ops@ORD', at(-1, 15, 50), function () {
      S.createTrip({ id: 'T-1039', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(0, 12, 0), dests: ['ST_IND', 'ST_CVG'], vehicle: '53',
        carrier: 'Midwest Linehaul', driver: 'Sam Whitaker', truckNo: 'TRL-4790', linehaul: 1320,
        cargo: [{ ref: '176-48200417', desc: '电商小包', client: 'Sunrise Trading', bill: 690, pallets: 6, weight: 5100, to: 'ST_CVG', sheet: true },
                { ref: '999-41772069', desc: '电商小包', client: 'Brightway Electronics', bill: 610, pallets: 5, weight: 4400, to: 'ST_CVG', sheet: true },
                { ref: '784-30911537', desc: '家居用品', client: 'Harbor Home Goods', bill: 520, pallets: 5, weight: 4000, to: 'ST_IND', sheet: true }] }, 'ready');
    });
    as('ags_ops@ORD', at(-1, 16, 10), function () { S.publish('T-1039', { positions: 8, reserve: 2, deadline: at(0, 11, 0) }); });
    q = as('spx_ops@ORD', at(-1, 17, 2), function () {
      return S.submitRequest('T-1039', { ref: 'SPX-B88219', desc: '末端派送包裹', pallets: 4, weight: 3300, from: 'WH_SPX_ORD', to: 'ST_IND', readyAt: at(0, 12, 30) });
    });
    as('ags_ops@ORD', at(-1, 17, 20), function () { S.decide(q.id, 'accept', ''); });
    ack('T-1039', at(0, 9, 10));
    stage('T-1039', 'ags_wh@ORD', at(0, 11, 20));
    drive('T-1039');
    stage('T-1039', 'spx_wh@ORD', at(0, 12, 35));
    load('T-1039', 'ags_wh@ORD', at(0, 12, 50));
    drive('T-1039', 2);
    load('T-1039', 'spx_wh@ORD', at(0, 13, 32));
    drive('T-1039');                                   // on the road
    as('driver', at(0, 15, 40), function () { S.reportDelay('T-1039', 30, 'I-65 Lafayette 段施工，车流很慢'); });
    as('spx_ops@ORD', at(0, 15, 46), function () { S.message('T-1039', '收到，已通知 IND 站晚 30 分钟接车。'); });

    /* ---- T-2016 · SpeedX → MKE → MSN · today 17:00 · confirmed with AGS freight, warehouses getting ready ---- */
    as('spx_ops@ORD', at(-1, 16, 0), function () {
      S.createTrip({ id: 'T-2016', owner: 'SPX', origin: 'WH_SPX_ORD', startAt: at(0, 17, 0), dests: ['ST_MKE', 'ST_MSN'], vehicle: '53',
        carrier: 'Great Lakes Carriers', driver: 'Dave Kowalski', truckNo: 'TRL-5127', linehaul: 620,
        cargo: [{ ref: 'SPX-B88236', desc: '末端派送包裹', pallets: 9, weight: 7300, to: 'ST_MSN' },
                { ref: 'SPX-B88237', desc: '末端派送包裹', pallets: 8, weight: 6400, to: 'ST_MKE' }] }, 'ready');
    });
    as('spx_ops@ORD', at(-1, 16, 30), function () { S.publish('T-2016', { positions: 9, reserve: 0, deadline: at(0, 14, 0) }); });
    q = as('ags_ops@ORD', at(-1, 17, 5), function () {
      return S.submitRequest('T-2016', { ref: '160-55190027', desc: '家居用品', client: 'Harbor Home Goods', bill: 390, pallets: 3, weight: 2700,
        from: 'WH_AGS_ORD', to: 'ST_MKE', readyAt: at(0, 17, 30), settle: 'bill' });
    });
    as('spx_ops@ORD', at(-1, 17, 30), function () { S.decide(q.id, 'accept', ''); });
    ack('T-2016', at(0, 13, 5));
    stage('T-2016', 'spx_wh@ORD', at(0, 15, 50));
    as('ags_wh@ORD', at(0, 16, 5), function () { S.message('T-2016', 'AGS 仓这 3 板 17:30 前备好，车到了直接进 4 号门。'); });

    /* ---- T-1046 · AGS → CMH → CLE · tomorrow · confirmed, full, not shared ---- */
    as('ags_ops@ORD', at(0, 13, 10), function () {
      S.createTrip({ id: 'T-1046', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(1, 16, 0), dests: ['ST_CMH', 'ST_CLE'], vehicle: '53',
        carrier: 'Great Lakes Carriers', driver: 'Sam Whitaker', truckNo: 'TRL-5133', linehaul: 1690,
        cargo: [{ ref: '695-20431118', desc: '汽配', client: 'Lakeside Auto Parts', bill: 1150, pallets: 9, weight: 8800, to: 'ST_CLE', sheet: true },
                { ref: '176-48226037', desc: '电商小包', client: 'Sunrise Trading', bill: 940, pallets: 8, weight: 6700, to: 'ST_CLE', sheet: true },
                { ref: '297-66133909', desc: '服装', client: 'Maple Leaf Apparel', bill: 860, pallets: 8, weight: 6100, to: 'ST_CMH', sheet: true }] }, 'ready');
    });
    as('ags_ops@ORD', at(0, 13, 30), function () { S.confirmTrip('T-1046'); });

    /* ---- T-1042 · AGS → IND → CMH · tonight · published, waiting for a request: the main demo trip ---- */
    as('ags_ops@ORD', at(0, 14, 5), function () {
      S.createTrip({ id: 'T-1042', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(0, 18, 0), dests: ['ST_IND', 'ST_CMH'], vehicle: '53',
        carrier: 'Midwest Linehaul', driver: 'Carlos Mendez', truckNo: 'TRL-4836', linehaul: 1450,
        cargo: [{ ref: '176-48213359', desc: '电商小包', client: 'Sunrise Trading', bill: 720, pallets: 6, weight: 5400, to: 'ST_CMH', sheet: true },
                { ref: '297-66120488', desc: '服装', client: 'Maple Leaf Apparel', bill: 610, pallets: 5, weight: 4300, to: 'ST_CMH', sheet: true },
                { ref: '784-30917749', desc: '家居用品', client: 'Harbor Home Goods', bill: 560, pallets: 5, weight: 4650, to: 'ST_IND', sheet: true },
                { ref: '160-55208197', desc: '3C 配件', client: 'Brightway Electronics', bill: 450, pallets: 4, weight: 3200, to: 'ST_IND', sheet: true }] }, 'ready');
    });
    as('ags_ops@ORD', at(0, 15, 10), function () { S.publish('T-1042', { positions: 5, reserve: 1, deadline: at(0, 18, 0) }); });

    /* ---- T-2018 · SpeedX → IND → SDF · tomorrow · published ---- */
    as('spx_ops@ORD', at(0, 14, 10), function () {
      S.createTrip({ id: 'T-2018', owner: 'SPX', origin: 'WH_SPX_ORD', startAt: at(1, 17, 0), dests: ['ST_IND', 'ST_SDF'], vehicle: '53',
        carrier: 'Prairie Freight', driver: 'Luis Ortega', truckNo: 'TRL-3041', linehaul: 1420,
        cargo: [{ ref: 'SPX-B88252', desc: '末端派送包裹', pallets: 9, weight: 7600, to: 'ST_SDF' },
                { ref: 'SPX-B88253', desc: '末端派送包裹', pallets: 7, weight: 5700, to: 'ST_IND' }] }, 'ready');
    });
    as('spx_ops@ORD', at(0, 14, 30), function () { S.publish('T-2018', { positions: 8, reserve: 2, deadline: at(1, 15, 0) }); });

    /* ---- T-2017 · SpeedX → STL · tonight · published: the trip for the reverse flow (AGS asks SpeedX) ---- */
    as('spx_ops@ORD', at(0, 15, 20), function () {
      S.createTrip({ id: 'T-2017', owner: 'SPX', origin: 'WH_SPX_ORD', startAt: at(0, 20, 0), dests: ['ST_STL'], vehicle: '53',
        carrier: 'Prairie Freight', driver: 'Nate Brooks', truckNo: 'TRL-3066', linehaul: 1250,
        cargo: [{ ref: 'SPX-B88240', desc: '末端派送包裹', pallets: 10, weight: 8200, to: 'ST_STL' },
                { ref: 'SPX-B88241', desc: '末端派送包裹', pallets: 8, weight: 6900, to: 'ST_STL' }] }, 'ready');
    });
    as('spx_ops@ORD', at(0, 15, 40), function () { S.publish('T-2017', { positions: 6, reserve: 2, deadline: at(0, 19, 0) }); });

    /* ---- T-1043 · AGS → DTW · tonight · entered, not published yet ---- */
    as('ags_ops@ORD', at(0, 15, 25), function () {
      S.createTrip({ id: 'T-1043', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(0, 19, 30), dests: ['ST_DTW'], vehicle: '53',
        carrier: 'Midwest Linehaul', driver: 'Elena Park', truckNo: 'TRL-4852', linehaul: 1180,
        cargo: [{ ref: '695-20418877', desc: '汽配', client: 'Lakeside Auto Parts', bill: 1040, pallets: 8, weight: 7900, to: 'ST_DTW', sheet: true },
                { ref: '112-73340028', desc: '电商小包', client: 'Sunrise Trading', bill: 980, pallets: 9, weight: 7200, to: 'ST_DTW', sheet: true }] }, 'ready');
    });

    /* ---- T-1044 · AGS → MSP · tomorrow · draft ---- */
    as('ags_ops@ORD', at(0, 15, 55), function () {
      S.createTrip({ id: 'T-1044', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(1, 18, 30), dests: ['ST_MSP'], vehicle: '53', carrier: '', driver: '', linehaul: 0,
        cargo: [{ ref: '160-55230078', desc: '3C 配件', client: 'Brightway Electronics', pallets: 7, weight: 5300, to: 'ST_MSP', sheet: true }] }, 'draft');
    });

    /* ---- T-2019 · SpeedX → DTW · day after tomorrow · entered, not published: AGS cannot see it ---- */
    as('spx_ops@ORD', at(0, 16, 5), function () {
      S.createTrip({ id: 'T-2019', owner: 'SPX', origin: 'WH_SPX_ORD', startAt: at(2, 18, 0), dests: ['ST_DTW'], vehicle: '53',
        carrier: 'Prairie Freight', driver: '', truckNo: '', linehaul: 1180,
        cargo: [{ ref: 'SPX-B88260', desc: '末端派送包裹', pallets: 12, weight: 9900, to: 'ST_DTW' }] }, 'ready');
    });

    /* ============================ station to station: LAX, JFK, DFW, ATL ============================ */

    /* ---- T-2014 · SpeedX LAX → ORD · left LAX two days ago · on the road with AGS LAX freight.
            Paid "PAY trucker": AGS pays the trucking company its share directly.
            The AGS booking goes on to IND: this ride is its first leg, the leg ORD → IND is still to be planned by
            AGS ORD (one booking, two trucks). ---- */
    as('spx_ops@LAX', at(-3, 10, 0), function () {
      S.createTrip({ id: 'T-2014', owner: 'SPX', origin: 'WH_SPX_LAX', startAt: at(-2, 12, 0), dests: ['WH_SPX_ORD'], vehicle: '53',
        carrier: 'Pacific Coast Linehaul', driver: 'Hector Ruiz', truckNo: 'TRL-7718', linehaul: 5200,
        cargo: [{ ref: 'SPX-L55102', desc: '末端派送包裹', pallets: 10, weight: 8300, to: 'WH_SPX_ORD' },
                { ref: 'SPX-L55103', desc: '末端派送包裹', pallets: 8, weight: 6500, to: 'WH_SPX_ORD' }] }, 'ready');
    });
    as('spx_ops@LAX', at(-3, 10, 20), function () {
      S.publish('T-2014', { positions: 6, reserve: 2, deadline: at(-2, 10, 0), allowPickup: true, allowDrop: true, note: 'Every Tuesday and Friday' });
    });
    var relay = as('ags_ops@LAX', at(-3, 11, 20), function () {
      return S.createBooking({ ref: '618-20977397', desc: '家居用品', client: 'Harbor Home Goods', contact: 'Iris Wang', bill: 1980, pallets: 5, weight: 4300,
        from: 'WH_AGS_LAX', to: 'ST_IND', day: -2, readyAt: at(-2, 12, 30), win: 'pm', settle: 'pay', quote: 950 }, { src: 'sheet' });
    });
    q = as('ags_ops@LAX', at(-3, 11, 30), function () {
      return S.submitRequest('T-2014', Object.assign(S.bookingCargo(relay), { to: 'WH_AGS_ORD', bill: 1980, note: '5 pallets for $950, paid to the trucking company; on to IND from ORD' }));
    });
    as('spx_ops@LAX', at(-3, 12, 10), function () { S.decide(q.id, 'accept', '可以，$950 直接付 Pacific Coast Linehaul'); });
    ack('T-2014', at(-2, 9, 0));
    stage('T-2014', 'spx_wh@LAX', at(-2, 11, 30));
    drive('T-2014');                                   // arrives SpeedX LAX
    stage('T-2014', 'ags_wh@LAX', at(-2, 12, 40));
    load('T-2014', 'spx_wh@LAX', at(-2, 12, 50));
    drive('T-2014', 2);                                // leaves SpeedX LAX, arrives AGS LAX
    load('T-2014', 'ags_wh@LAX', at(-2, 13, 45));
    drive('T-2014');                                   // on the road to ORD
    as('spx_ops@LAX', at(-2, 14, 5), function () { S.billNote('T-2014', 'PAY trucker: AGS pays Pacific Coast Linehaul $950 for these 5 pallets, please say so here when it is done.'); });
    var eta14 = S.trip('T-2014').stops.filter(function (s) { return s.kind === 'drop'; })[0].arrive;
    as('driver', at(-1, 9, 20), function () { S.message('T-2014', 'Past Flagstaff, roads are clear, in ORD around ' + E.md(E.dayOf(eta14)) + ' ' + E.hm(eta14) + '.'); });
    as('ags_ops@ORD', at(0, 10, 30), function () { S.message('T-2014', 'AGS ORD has people in early, these 5 pallets go straight to door 2.'); });
    as('ags_ops@LAX', at(0, 11, 0), function () { S.message('T-2014', 'The customer wants to hear on the day it arrives, please say so here once ORD has it.', { internal: true }); });

    /* ---- T-1045 · AGS LAX → PHX → DFW · tomorrow · published (SpeedX LAX can ride) ---- */
    as('ags_ops@LAX', at(0, 9, 30), function () {
      S.createTrip({ id: 'T-1045', owner: 'AGS', origin: 'WH_AGS_LAX', startAt: at(1, 14, 0), dests: ['ST_PHX', 'WH_AGS_DFW'], vehicle: '53',
        carrier: 'Pacific Coast Linehaul', driver: 'Owen Brandt', truckNo: 'TRL-7702', linehaul: 3900,
        cargo: [{ ref: '988-51260197', desc: '3C 配件', client: 'Brightway Electronics', bill: 1650, pallets: 6, weight: 4200, to: 'WH_AGS_DFW', sheet: true },
                { ref: '618-20977388', desc: '电商小包', client: 'Sunrise Trading', bill: 1200, pallets: 4, weight: 3000, to: 'WH_AGS_DFW', sheet: true },
                { ref: '618-20977377', desc: '家居用品', client: 'Harbor Home Goods', bill: 880, pallets: 5, weight: 4600, to: 'ST_PHX', sheet: true }] }, 'ready');
    });
    as('ags_ops@LAX', at(0, 9, 50), function () { S.publish('T-1045', { positions: 7, reserve: 2, deadline: at(1, 11, 0), allowPickup: true, allowDrop: true }); });

    /* ---- T-2020 · SpeedX DFW → ORD · tomorrow · published (AGS DFW can ride) ---- */
    as('spx_ops@DFW', at(0, 12, 15), function () {
      S.createTrip({ id: 'T-2020', owner: 'SPX', origin: 'WH_SPX_DFW', startAt: at(1, 15, 0), dests: ['WH_SPX_ORD'], vehicle: '53',
        carrier: 'Sunbelt Express', driver: 'Travis Cole', truckNo: 'TRL-6120', linehaul: 2600,
        cargo: [{ ref: 'SPX-D30418', desc: '末端派送包裹', pallets: 11, weight: 8900, to: 'WH_SPX_ORD' },
                { ref: 'SPX-D30419', desc: '末端派送包裹', pallets: 5, weight: 3800, to: 'WH_SPX_ORD' }] }, 'ready');
    });
    as('spx_ops@DFW', at(0, 12, 30), function () { S.publish('T-2020', { positions: 8, reserve: 2, deadline: at(1, 12, 0), allowPickup: true, allowDrop: true }); });

    /* ---- T-2015 · SpeedX JFK → BOS · tonight · a 26 ft box truck, published (AGS JFK can ride) ---- */
    as('spx_ops@JFK', at(0, 12, 40), function () {
      S.createTrip({ id: 'T-2015', owner: 'SPX', origin: 'WH_SPX_JFK', startAt: at(0, 21, 0), dests: ['ST_BOS'], vehicle: '26',
        carrier: 'Atlantic Line Haul', driver: 'Paul Gallo', truckNo: 'BOX-2207', linehaul: 780,
        cargo: [{ ref: 'SPX-N71203', desc: '末端派送包裹', pallets: 6, weight: 4200, to: 'ST_BOS' }] }, 'ready');
    });
    as('spx_ops@JFK', at(0, 13, 0), function () { S.publish('T-2015', { positions: 4, reserve: 2, deadline: at(0, 19, 30), allowPickup: true }); });

    /* ---- T-1048 · AGS ORD → (DEN, driver change) → LAX · tomorrow night · published.
            SpeedX ORD can put freight for LAX on it: AGS's truck calls at SpeedX ORD, then runs to LAX. ---- */
    as('ags_ops@ORD', at(0, 13, 40), function () {
      S.createTrip({ id: 'T-1048', owner: 'AGS', startAt: at(1, 19, 0), vehicle: '53', carrier: 'Midwest Linehaul', driver: 'Rafael Alvarez', truckNo: 'TRL-4877', linehaul: 5400,
        stops: [{ loc: 'WH_AGS_ORD', kind: 'pickup' }, { loc: 'ST_DEN', kind: 'via', note: '换司机、加油' }, { loc: 'WH_AGS_LAX', kind: 'drop' }],
        cargo: [{ ref: '695-20431209', desc: '汽配', client: 'Lakeside Auto Parts', bill: 3100, pallets: 8, weight: 7600, to: 'WH_AGS_LAX', sheet: true },
                { ref: '160-55230127', desc: '3C 配件', client: 'Brightway Electronics', bill: 2400, pallets: 6, weight: 4500, to: 'WH_AGS_LAX', sheet: true }] }, 'ready');
    });
    as('ags_ops@ORD', at(0, 14, 0), function () { S.publish('T-1048', { positions: 8, reserve: 2, deadline: at(1, 16, 0), allowPickup: true, allowDrop: true }); });

    /* ---- T-1049 · AGS ATL → BNA → ORD · tomorrow night · entered, not published yet ---- */
    as('ags_ops@ATL', at(0, 15, 0), function () {
      S.createTrip({ id: 'T-1049', owner: 'AGS', origin: 'WH_AGS_ATL', startAt: at(1, 20, 0), dests: ['ST_BNA', 'WH_AGS_ORD'], vehicle: '53',
        carrier: 'Sunbelt Express', driver: 'Darnell Hayes', truckNo: 'TRL-6144', linehaul: 1900,
        cargo: [{ ref: '176-48240019', desc: '电商小包', client: 'Sunrise Trading', bill: 1250, pallets: 9, weight: 7100, to: 'WH_AGS_ORD', sheet: true },
                { ref: '784-30931108', desc: '家居用品', client: 'Harbor Home Goods', bill: 700, pallets: 6, weight: 5400, to: 'ST_BNA', sheet: true }] }, 'ready');
    });

    /* ---- T-1047 · AGS ORD → PHL → JFK · day after tomorrow · entered, not published yet ---- */
    as('ags_ops@ORD', at(0, 15, 45), function () {
      S.createTrip({ id: 'T-1047', owner: 'AGS', origin: 'WH_AGS_ORD', startAt: at(2, 8, 0), dests: ['ST_PHL', 'WH_AGS_JFK'], vehicle: '53',
        carrier: 'Great Lakes Carriers', driver: '', truckNo: '', linehaul: 2450,
        cargo: [{ ref: '112-73351017', desc: '电商小包', client: 'Sunrise Trading', bill: 1380, pallets: 9, weight: 7300, to: 'WH_AGS_JFK', sheet: true },
                { ref: '297-66140229', desc: '服装', client: 'Maple Leaf Apparel', bill: 990, pallets: 7, weight: 5200, to: 'ST_PHL', sheet: true }] }, 'ready');
    });

    /* ---- T-2021 · SpeedX LAX → ORD · tomorrow morning · just published: the trip for the "Lane LAX to ORD" request ---- */
    as('spx_ops@LAX', at(0, 15, 35), function () {
      S.createTrip({ id: 'T-2021', owner: 'SPX', origin: 'WH_SPX_LAX', startAt: at(1, 10, 0), dests: ['WH_SPX_ORD'], vehicle: '53',
        carrier: 'Pacific Coast Linehaul', driver: 'Miguel Santos', truckNo: 'TRL-7731', linehaul: 5200,
        cargo: [{ ref: 'SPX-L55140', desc: '末端派送包裹', pallets: 9, weight: 7400, to: 'WH_SPX_ORD' },
                { ref: 'SPX-L55141', desc: '末端派送包裹', pallets: 7, weight: 5600, to: 'WH_SPX_ORD' }] }, 'ready');
    });
    as('spx_ops@LAX', at(0, 15, 50), function () {
      S.publish('T-2021', { positions: 8, reserve: 2, deadline: at(1, 8, 0), allowPickup: true, allowDrop: true, note: 'Every Tuesday and Friday' });
    });

    /* ============================ bookings still waiting for a truck (待配载) ============================ */
    /* AGS ORD: shipments that came in through the Tracking Sheet */
    as('ags_ops@ORD', at(0, 14, 40), function () {
      S.createBooking({ ref: '176-48213419', desc: '电商小包', client: 'Brightway Electronics', bill: 480, pallets: 4, weight: 3400, from: 'WH_AGS_ORD', to: 'ST_IND', day: 0, readyAt: at(0, 17, 0) }, { src: 'sheet' });
      S.createBooking({ ref: '160-55208247', desc: '3C 配件', client: 'Brightway Electronics', bill: 520, pallets: 4, weight: 3100, from: 'WH_AGS_ORD', to: 'ST_STL', day: 0, readyAt: at(0, 18, 0) }, { src: 'sheet' });
      S.createBooking({ ref: '695-20418909', desc: '汽配', client: 'Lakeside Auto Parts', bill: 2300, pallets: 5, weight: 5200, from: 'WH_AGS_ORD', to: 'WH_AGS_LAX', day: 1, win: 'pm', readyAt: at(1, 12, 0) }, { src: 'sheet' });
    });
    /* SpeedX ORD: orders that arrived from its own TMS */
    as('spx_ops@ORD', at(0, 15, 55), function () {
      S.createBooking({ ref: 'SPX-B88271', desc: '末端派送包裹', pallets: 3, weight: 2400, from: 'WH_SPX_ORD', to: 'ST_IND', day: 0, readyAt: at(0, 18, 0) }, { src: 'api' });
      S.createBooking({ ref: 'SPX-B88290', desc: '末端派送包裹', pallets: 5, weight: 4000, from: 'WH_SPX_ORD', to: 'WH_SPX_LAX', day: 1, win: 'pm', readyAt: at(1, 12, 0) }, { src: 'api' });
    });
    /* AGS LAX */
    as('ags_ops@LAX', at(0, 13, 20), function () {
      S.createBooking({ ref: '618-20977429', desc: '家居用品', client: 'Harbor Home Goods', bill: 1900, pallets: 6, weight: 5300, from: 'WH_AGS_LAX', to: 'WH_AGS_ORD', day: 1, win: 'am', readyAt: at(1, 8, 0) }, { src: 'sheet' });
    });

    /* ============================ comments on a step, with replies ============================ */
    as('ags_ops@ORD', at(0, 15, 20), function () { return S.addComment('T-1042', 'stop:WH_AGS_ORD:pickup', '4 号门今晚有另一趟车在装，T-1042 请走 6 号门。'); });
    var c1 = S.trip('T-1042').comments[0];
    as('ags_wh@ORD', at(0, 15, 34), function () { S.addComment('T-1042', 'stop:WH_AGS_ORD:pickup', '收到，6 号门 17:45 前清空。', c1.id); });
    as('spx_ops@ORD', at(0, 15, 48), function () { S.addComment('T-1042', 'stop:ST_IND:drop', '22:00 以后 IND 站只开 2 号门，司机到了按门铃。'); });
    as('ags_ops@LAX', at(0, 11, 10), function () { return S.addComment('T-2014', 'stop:WH_AGS_ORD:drop', 'These 5 pallets go on to IND, please keep them in the transit area.'); });
    var c2 = S.trip('T-2014').comments[0];
    as('ags_wh@ORD', at(0, 11, 40), function () { S.addComment('T-2014', 'stop:WH_AGS_ORD:drop', 'OK, they go to transit row C.', c2.id); });

    /* what happened before mid-afternoon has been read already */
    st.notes.forEach(function (n) { if (n.at < at(0, 15, 30)) n.read = true; });
    st.seq.bk = TS.LAST_NO;
    st.clock = TS.CFG.demoNow;
    st.role = 'ags_ops'; st.branch = 'ORD';
    return st;
  };
})(typeof window !== 'undefined' ? window : globalThis);
