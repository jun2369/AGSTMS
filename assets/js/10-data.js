/* Reference data for the mockup: companies, stations, roles, vehicles, pallet sizes, statuses, sample code lists.
   Everything here is fictional sample data. Names that are likely to change are kept in TS.CFG so one edit renames
   them everywhere. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};

  TS.CFG = {
    appName: '卡车共享运营系统',
    partners: 'AGS × SpeedX',
    logo: 'assets/img/ags-logo-hd.png',   // the pictures are written into the page by tools/build-share.js
    photoWide: 'assets/img/login-wide.webp',
    photoTall: 'assets/img/login-tall.webp',
    erp: 'CargoWise',              // the system that "Push to ..." opens a file in
    sheet: 'Tracking Sheet',       // where AGS shipments are tracked today
    tz: 'CT',                      // the mockup shows every time in one zone; a real build shows each station's own
    demoNow: 16 * 60 + 20,         // the demo's clock starts at 16:20 today
    storageKey: 'truckshare.mockup.v3'
  };

  TS.CO = {
    AGS: { id: 'AGS', name: 'AGS', cls: 'ags' },
    SPX: { id: 'SPX', name: 'SpeedX', cls: 'spx' }
  };
  TS.other = function (co) { return co === 'AGS' ? 'SPX' : 'AGS'; };
  TS.opsRole = function (co) { return co === 'AGS' ? 'ags_ops' : 'spx_ops'; };

  /* The stations (branches) both companies work from. Each has an AGS warehouse and a SpeedX warehouse close by. */
  TS.BRANCHES = {
    ORD: { id: 'ORD', name: '芝加哥', city: 'Chicago, IL' },
    LAX: { id: 'LAX', name: '洛杉矶', city: 'Los Angeles, CA' },
    JFK: { id: 'JFK', name: '纽约', city: 'New York, NY' },
    DFW: { id: 'DFW', name: '达拉斯', city: 'Dallas, TX' },
    ATL: { id: 'ATL', name: '亚特兰大', city: 'Atlanta, GA' }
  };
  TS.BRANCH_ORDER = ['ORD', 'LAX', 'JFK', 'DFW', 'ATL'];

  /* The kinds of people who use the system. Operations and warehouse staff belong to a station; finance and the
     driver's view work across stations. kind: ops | wh | driver | fin */
  TS.ROLES = {
    ags_ops: { id: 'ags_ops', co: 'AGS', kind: 'ops', label: 'AGS 运营', desc: '收单、发车、审批搭车', home: '#/home' },
    ags_wh:  { id: 'ags_wh', co: 'AGS', kind: 'wh', label: 'AGS 仓库', desc: '备货、装车、收货', home: '#/warehouse' },
    ags_fin: { id: 'ags_fin', co: 'AGS', kind: 'fin', label: 'AGS 财务 / 管理员', desc: '账单、成本分摊、CargoWise', home: '#/billing' },
    spx_ops: { id: 'spx_ops', co: 'SPX', kind: 'ops', label: 'SpeedX 运营', desc: '收单、发车、申请搭车', home: '#/home' },
    spx_wh:  { id: 'spx_wh', co: 'SPX', kind: 'wh', label: 'SpeedX 仓库', desc: '备货、装车、收货', home: '#/warehouse' },
    driver:  { id: 'driver', co: null, kind: 'driver', label: '司机 / 调度', desc: '看行程、到站打卡', home: '#/driver' }
  };
  TS.ROLE_ORDER = ['ags_ops', 'ags_wh', 'ags_fin', 'spx_ops', 'spx_wh', 'driver'];

  /* Who sits in each seat (fictional). */
  TS.PEOPLE = {
    ORD: { ags_ops: ['Lena Zhou', 'LZ'], ags_wh: ['Tony Reyes', 'TR'], spx_ops: ['Marcus Lin', 'ML'], spx_wh: ['Rosa Diaz', 'RD'] },
    LAX: { ags_ops: ['Iris Wang', 'IW'], ags_wh: ['Mateo Cruz', 'MC'], spx_ops: ['Derek Hsu', 'DH'], spx_wh: ['Nina Patel', 'NP'] },
    JFK: { ags_ops: ['Grace Liu', 'GL'], ags_wh: ['Omar Haddad', 'OH'], spx_ops: ['Ethan Zhao', 'EZ'], spx_wh: ['Bianca Russo', 'BR'] },
    DFW: { ags_ops: ['Sophie Tang', 'ST'], ags_wh: ['Caleb Ward', 'CW'], spx_ops: ['Victor Yuan', 'VY'], spx_wh: ['Maya Flores', 'MF'] },
    ATL: { ags_ops: ['Hannah Xu', 'HX'], ags_wh: ['Andre Bell', 'AB'], spx_ops: ['Jason Wei', 'JW'], spx_wh: ['Tessa Greene', 'TG'] },
    ALL: { ags_fin: ['Amy Chen', 'AC'], driver: ['Dave Kowalski', 'DK'] }
  };
  TS.whOf = function (co, branch) { return 'WH_' + co + '_' + (branch || 'ORD'); };
  /* a role at a station: the person, their warehouse, and a label that names the station */
  TS.seat = function (roleId, branch) {
    var r = TS.ROLES[roleId], local = r.kind === 'ops' || r.kind === 'wh', b = local ? (branch || 'ORD') : null;
    var p = (TS.PEOPLE[b || 'ALL'] || {})[roleId] || ['—', '—'];
    return { id: r.id, co: r.co, kind: r.kind, base: r.label, label: r.label + (b ? ' · ' + b : ''), desc: r.desc, home: r.home,
             branch: b, person: p[0], ini: p[1], wh: r.kind === 'wh' ? TS.whOf(r.co, b) : null };
  };

  /* Locations: two warehouses at every station, plus delivery stations with no staff of their own.
     Coordinates only drive the distance and time estimates. hub = the station a location belongs to. */
  TS.LOCS = {};
  [['ORD', 'Elk Grove Village, IL', 42.003, -87.972, 'Bensenville, IL', 41.957, -87.940],
   ['LAX', 'Torrance, CA', 33.846, -118.330, 'Compton, CA', 33.896, -118.224],
   ['JFK', 'Jamaica, NY', 40.672, -73.784, 'Valley Stream, NY', 40.664, -73.708],
   ['DFW', 'Grapevine, TX', 32.934, -97.078, 'Irving, TX', 32.856, -96.972],
   ['ATL', 'College Park, GA', 33.653, -84.449, 'Forest Park, GA', 33.622, -84.369]].forEach(function (h) {
    TS.LOCS['WH_AGS_' + h[0]] = { id: 'WH_AGS_' + h[0], type: 'wh', co: 'AGS', hub: h[0], code: h[0], name: 'AGS ' + h[0] + ' 仓', city: h[1], lat: h[2], lon: h[3] };
    TS.LOCS['WH_SPX_' + h[0]] = { id: 'WH_SPX_' + h[0], type: 'wh', co: 'SPX', hub: h[0], code: h[0], name: 'SpeedX ' + h[0] + ' 仓', city: h[4], lat: h[5], lon: h[6] };
  });
  /* What the parser listens for when someone names a place in plain words. */
  TS.ALIASES = {};
  [['IND', 'Indianapolis, IN', 39.77, -86.16, 'Indianapolis', 'Indy', '印第安纳波利斯', '印城'],
   ['CMH', 'Columbus, OH', 39.96, -83.00, 'Columbus', '哥伦布'],
   ['DTW', 'Detroit, MI', 42.28, -83.27, 'Detroit', '底特律'],
   ['TOL', 'Toledo, OH', 41.65, -83.54, 'Toledo', '托莱多'],
   ['CLE', 'Cleveland, OH', 41.48, -81.72, 'Cleveland', '克利夫兰'],
   ['CVG', 'Cincinnati, OH', 39.10, -84.51, 'Cincinnati', '辛辛那提'],
   ['SDF', 'Louisville, KY', 38.25, -85.76, 'Louisville', '路易斯维尔'],
   ['STL', 'St. Louis, MO', 38.63, -90.20, 'St. Louis', 'St Louis', 'Saint Louis', '圣路易斯'],
   ['MKE', 'Milwaukee, WI', 43.04, -87.91, 'Milwaukee', '密尔沃基'],
   ['MSN', 'Madison, WI', 43.07, -89.40, 'Madison', '麦迪逊'],
   ['MSP', 'Minneapolis, MN', 44.98, -93.27, 'Minneapolis', '明尼阿波利斯'],
   ['GRR', 'Grand Rapids, MI', 42.96, -85.67, 'Grand Rapids', '大急流城'],
   ['DEN', 'Denver, CO', 39.80, -104.90, 'Denver', '丹佛'],
   ['PHX', 'Phoenix, AZ', 33.45, -112.07, 'Phoenix', '凤凰城'],
   ['LAS', 'Las Vegas, NV', 36.12, -115.17, 'Las Vegas', '拉斯维加斯'],
   ['SFO', 'San Francisco, CA', 37.65, -122.40, 'San Francisco', '旧金山'],
   ['HOU', 'Houston, TX', 29.78, -95.36, 'Houston', '休斯敦'],
   ['BNA', 'Nashville, TN', 36.16, -86.78, 'Nashville', '纳什维尔'],
   ['CLT', 'Charlotte, NC', 35.23, -80.84, 'Charlotte', '夏洛特'],
   ['PHL', 'Philadelphia, PA', 39.95, -75.16, 'Philadelphia', 'Philly', '费城'],
   ['BOS', 'Boston, MA', 42.36, -71.06, 'Boston', '波士顿']].forEach(function (s) {
    var id = 'ST_' + s[0];
    TS.LOCS[id] = { id: id, type: 'st', hub: s[0], code: s[0], name: s[0] + ' 站', city: s[1], lat: s[2], lon: s[3] };
    TS.ALIASES[id] = [s[0]].concat(s.slice(4));
  });
  TS.HUB_ALIASES = {
    ORD: ['ORD', 'OOD', "O'Hare", 'Chicago', '芝加哥'], LAX: ['LAX', 'Los Angeles', '洛杉矶'], JFK: ['JFK', 'New York', 'NYC', '纽约'],
    DFW: ['DFW', 'Dallas', '达拉斯'], ATL: ['ATL', 'Atlanta', '亚特兰大']
  };
  TS.STATIONS = Object.keys(TS.LOCS).filter(function (k) { return TS.LOCS[k].type === 'st'; });
  TS.hubOf = function (loc) { var l = TS.LOCS[loc]; return l ? l.hub : null; };
  TS.whRole = function (loc) { var l = TS.LOCS[loc]; return l && l.type === 'wh' ? (l.co === 'AGS' ? 'ags_wh' : 'spx_wh') : null; };

  /* Trailers, inside dimensions in inches. positions = standard 48x40 in pallets on the floor, single layer, two across:
     what people mean by "26 板位". The floor plan is laid out with the real sizes; positions are how it is spoken about. */
  TS.VEHICLES = {
    '53': { id: '53', name: '53 尺干线车', short: '53 尺', len: 636, wid: 100, hgt: 110, positions: 26, maxLbs: 42000 },
    '48': { id: '48', name: '48 尺干线车', short: '48 尺', len: 576, wid: 100, hgt: 110, positions: 24, maxLbs: 40000 },
    '26': { id: '26', name: '26 尺箱式货车', short: '26 尺', len: 312, wid: 96, hgt: 96, positions: 12, maxLbs: 10000 }
  };

  /* Pallet footprints, in inches. l runs along the trailer, w across it. */
  TS.PALLETS = {
    std:  { id: 'std', name: '标准板', size: '48×40', l: 48, w: 40 },
    sq:   { id: 'sq', name: '方板', size: '48×48', l: 48, w: 48 },
    eur:  { id: 'eur', name: '欧标板', size: '47×32', l: 47.2, w: 31.5 },
    over: { id: 'over', name: '超规板', size: '72×48', l: 72, w: 48, noStack: true }
  };
  TS.PALLET_ORDER = ['std', 'sq', 'eur', 'over'];

  /* The stated basis of every estimate in the mockup. Shown wherever a number is an estimate. */
  TS.RULES = {
    stackPer: 2,            // pallets in one stack when the freight may be stacked
    palletH: 48,            // loaded pallet height in inches when none is given
    slotL: 48, slotW: 40,   // the standard pallet that "还能放 N 板" counts in
    defaultLbs: 500,        // weight assumed per pallet when none is given
    pickupDwell: 60, addedPickupDwell: 30, dropDwell: 45, viaDwell: 30,
    localMph: 24, roadMph: 58, driveHours: 11, restHours: 10,
    detourReview: 90,       // extra miles beyond which a new drop point is "clearly not on the way"
    nearby: 15,             // extra miles within which another dock of the same station counts as "next door"
    text: function (v) {
      return v.short + '车厢内部约 ' + Math.floor(v.len / 12) + ' 尺长（' + v.len + '×' + v.wid + ' in，内高 ' + v.hgt + ' in），按各板型的实际尺寸排布；' +
        '标准板 48×40 in 两列最多 ' + v.positions + ' 板；可堆叠的货 2 板叠 1 位；限重 ' + v.maxLbs.toLocaleString('en-US') +
        ' lbs；后卸的货先装、靠车头。实际以仓库装车为准。';
    },
    timeText: '里程按两点直线距离 × 1.15 估算；站内 24 mph、干线 58 mph；每连续驾驶 11 小时加 10 小时休息。演示里所有时间统一按美中时间（CT）显示。'
  };

  /* when the freight is ready, as people say it */
  TS.WINDOWS = {
    am:  { id: 'am', label: '上午', en: 'Morning', from: 8 * 60, to: 12 * 60 },
    pm:  { id: 'pm', label: '下午', en: 'Afternoon', from: 12 * 60, to: 17 * 60 },
    eve: { id: 'eve', label: '晚上', en: 'Evening', from: 17 * 60, to: 21 * 60 }
  };
  /* how the ride is paid for */
  TS.SETTLE = {
    bill: { id: 'bill', short: 'BILL', label: 'BILL · 车主方开账单', desc: '提供卡车的一方出账单，搭车方确认后结算' },
    pay:  { id: 'pay', short: 'PAY trucker', label: 'PAY trucker · 直接付卡车公司', desc: '搭车方按分摊金额直接付给卡车公司' }
  };

  /* A trip moves through these in order. tone picks the pill's colour. */
  TS.STATUS = {
    draft:     { label: '草稿', tone: 'gray' },
    ready:     { label: '待发布', tone: 'gray' },
    open:      { label: '可申请', tone: 'ok' },
    pending:   { label: '待对方确认', tone: 'warn' },
    confirmed: { label: '已确认', tone: 'accent' },
    loading:   { label: '待装车', tone: 'accent' },
    transit:   { label: '运输中', tone: 'live' },
    done:      { label: '已完成', tone: 'done' },
    canceled:  { label: '已取消', tone: 'err' }
  };
  TS.FLOW = ['draft', 'ready', 'open', 'pending', 'confirmed', 'loading', 'transit', 'done'];

  TS.REQ_STATUS = {
    pending:   { label: '待审批', tone: 'warn' },
    changes:   { label: '待修改', tone: 'warn' },
    accepted:  { label: '已接受', tone: 'ok' },
    rejected:  { label: '已拒绝', tone: 'err' },
    withdrawn: { label: '已撤回', tone: 'gray' }
  };

  /* A booking (订单) is one piece of freight to move. Its state is read off the trips it rides on. */
  TS.BK_STATUS = {
    open:      { label: '待配车', tone: 'sun' },
    requested: { label: '已申请 · 等对方', tone: 'warn' },
    changes:   { label: '对方要求修改', tone: 'warn' },
    planned:   { label: '已配车', tone: 'accent' },
    transit:   { label: '运输中', tone: 'live' },
    delivered: { label: '已送达', tone: 'done' },
    canceled:  { label: '已取消', tone: 'gray' }
  };
  /* where a booking came from (Inbound Order → Booking) */
  TS.BK_SRC = { ai: '客户消息', manual: '手工录入', sheet: 'Tracking Sheet', api: 'SpeedX TMS', trip: '车次录入' };

  TS.BILL_STATUS = {
    none:      { label: '未出账', tone: 'gray' },
    issued:    { label: '已出账 · 待确认', tone: 'warn' },
    confirmed: { label: '已确认 · 待结算', tone: 'accent' },
    settled:   { label: '已结算', tone: 'done' }
  };

  TS.CW_STATUS = {
    none:      { label: '未推送', tone: 'gray' },
    pushed:    { label: 'Pushed', tone: 'ok' },
    stale:     { label: '有改动未推送', tone: 'warn' },
    completed: { label: 'Completed', tone: 'done' }
  };

  /* Sample CargoWise lists. The real codes come from the CargoWise dictionaries. */
  TS.CW_CODES = [
    { code: 'FRT', name: 'Freight 运费（向客户收）' },
    { code: 'LHL', name: 'Linehaul 干线运费' },
    { code: 'SHR', name: 'Shared Space 共享空间费' },
    { code: 'STP', name: 'Extra Stop 额外停靠' },
    { code: 'FSC', name: 'Fuel Surcharge 燃油附加' },
    { code: 'DET', name: 'Detention 等待费' },
    { code: 'HDL', name: 'Pallet Handling 装卸费' }
  ];
  TS.CARRIERS = {
    'Midwest Linehaul': 'MIDWLHCHI', 'Prairie Freight': 'PRAIRFCHI', 'Great Lakes Carriers': 'GRTLKCCHI',
    'Pacific Coast Linehaul': 'PACCLHLAX', 'Sunbelt Express': 'SUNBEXDFW', 'Atlantic Line Haul': 'ATLNLHNYC'
  };
  /* AGS customers in the demo (fictional), with the organisation code a file is billed to */
  TS.CLIENTS = {
    'Sunrise Trading': 'SUNRTRLAX', 'Harbor Home Goods': 'HARBHGLAX', 'Maple Leaf Apparel': 'MAPLLACHI',
    'Brightway Electronics': 'BRGHTECHI', 'Lakeside Auto Parts': 'LAKEAPCHI'
  };
  TS.CW_ORGS = [{ code: 'SPEEDXORD', name: 'SpeedX' }]
    .concat(Object.keys(TS.CARRIERS).map(function (k) { return { code: TS.CARRIERS[k], name: k }; }))
    .concat(Object.keys(TS.CLIENTS).map(function (k) { return { code: TS.CLIENTS[k], name: k }; }));
  TS.CW_DEPTS = ['TRK · Trucking', 'DOM · Domestic', 'FIA · Air Import'];

  /* Inbound Orders: what has come in and is not a booking yet. AGS reads them from the Tracking Sheet, SpeedX from its
     own TMS, and both get plain messages. hub = the station it belongs to; hold = not released yet. */
  TS.MSG_ROWS = [
    { no: 'IB-5031', co: 'AGS', hub: 'ORD', from: '微信 · Alex', raw: 'Lane ORD to LAX, Alex, 4 skids / 1000 kgs, ready 1/1 Morning / Afternoon / Evening, Client: Sunrise Trading, SPEEDX: BILL / PAY trucker' },
    { no: 'IB-6012', co: 'SPX', hub: 'ORD', from: '微信 · Marcus', raw: '今晚 SpeedX 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。',
      en: 'SpeedX has 3 pallets tonight, from the ORD warehouse to a station. Can they ride a truck we already have?' }
  ];
  TS.TMS_ROWS = [
    { no: 'IB-6013', hub: 'ORD', ref: 'SPX-B88302', desc: '末端派送包裹', pallets: 2, weight: 1500, to: 'ST_CMH', note: '可提货' },
    { no: 'IB-6014', hub: 'ORD', ref: 'SPX-B88315', desc: '末端派送包裹', pallets: 4, weight: 3200, to: 'WH_SPX_LAX', note: '可提货' },
    { no: 'IB-6021', hub: 'LAX', ref: 'SPX-B77126', desc: '末端派送包裹', pallets: 3, weight: 2300, to: 'WH_SPX_ORD', note: '可提货' },
    { no: 'IB-6031', hub: 'JFK', ref: 'SPX-B66048', desc: '末端派送包裹', pallets: 2, weight: 1600, to: 'ST_PHL', note: '可提货' },
    { no: 'IB-6041', hub: 'DFW', ref: 'SPX-B55017', desc: '末端派送包裹', pallets: 3, weight: 2500, to: 'ST_HOU', note: '可提货' },
    { no: 'IB-6051', hub: 'ATL', ref: 'SPX-B44029', desc: '末端派送包裹', pallets: 2, weight: 1700, to: 'ST_CLT', note: '可提货' }
  ];
  /* Rows a real build would read from the Tracking Sheet (AGS side only). hub = the station whose sheet it is. */
  TS.SHEET_ROWS = [
    { hub: 'ORD', ref: '176-48213419', desc: '电商小包', client: 'Brightway Electronics', pallets: 4, weight: 3400, to: 'ST_IND', tab: 'ORD Air Shipment', note: '已清关 · 可提货' },
    { hub: 'ORD', ref: '297-66120537', desc: '服装', client: 'Maple Leaf Apparel', pallets: 3, weight: 2500, to: 'ST_CMH', tab: 'ORD Air Shipment', note: '已清关 · 可提货' },
    { hub: 'ORD', ref: '784-30917808', desc: '家居用品', client: 'Harbor Home Goods', pallets: 6, weight: 5600, to: 'ST_DTW', tab: 'ORD AI', note: '已清关 · 可提货' },
    { hub: 'ORD', ref: '160-55208247', desc: '3C 配件', client: 'Brightway Electronics', pallets: 4, weight: 3100, to: 'ST_STL', tab: 'ORD Air Shipment', note: '已清关 · 可提货' },
    { hub: 'ORD', ref: '695-20418909', desc: '汽配', client: 'Lakeside Auto Parts', pallets: 5, weight: 5200, to: 'WH_AGS_LAX', tab: 'ORD AI', note: '待放行' },
    { hub: 'ORD', ref: '112-73340088', desc: '电商小包', client: 'Sunrise Trading', pallets: 2, weight: 1700, to: 'WH_AGS_JFK', tab: 'ORD Air Shipment', note: '已清关 · 可提货' },
    { hub: 'LAX', ref: '618-20977418', desc: '电商小包', client: 'Sunrise Trading', pallets: 4, weight: 2205, to: 'WH_AGS_ORD', tab: 'LAX Ocean', note: '已拆柜 · 可提货' },
    { hub: 'LAX', ref: '618-20977429', desc: '家居用品', client: 'Harbor Home Goods', pallets: 6, weight: 5300, to: 'WH_AGS_ORD', tab: 'LAX Ocean', note: '已拆柜 · 可提货' },
    { hub: 'LAX', ref: '988-51260237', desc: '3C 配件', client: 'Brightway Electronics', pallets: 3, weight: 2100, to: 'WH_AGS_DFW', tab: 'LAX Air Shipment', note: '已清关 · 可提货' },
    { hub: 'JFK', ref: '131-44820378', desc: '服装', client: 'Maple Leaf Apparel', pallets: 3, weight: 2400, to: 'ST_BOS', tab: 'JFK Air Shipment', note: '已清关 · 可提货' },
    { hub: 'DFW', ref: '235-70611849', desc: '汽配', client: 'Lakeside Auto Parts', pallets: 4, weight: 4100, to: 'ST_HOU', tab: 'DFW Air Shipment', note: '已清关 · 可提货' },
    { hub: 'ATL', ref: '157-90254187', desc: '电商小包', client: 'Brightway Electronics', pallets: 3, weight: 2200, to: 'ST_BNA', tab: 'ATL Air Shipment', note: '已清关 · 可提货' }
  ];
  TS.SHEET_ROWS.forEach(function (r, i) { r.no = 'IB-50' + (i + 10); r.hold = r.note === '待放行'; });
})(typeof window !== 'undefined' ? window : globalThis);
