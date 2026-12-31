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
    sso: 'Microsoft',              // the way in: the company's own Microsoft account, no password of this system
    mailDomains: { AGS: 'agslogistics.com', SPX: 'speedx.io' },   // whose e-mail addresses may sign in, and for which company
    robot: 'Power Automate',       // what will send the e-mails
    storageKey: 'truckshare.mockup.v3'
  };

  TS.CO = {
    AGS: { id: 'AGS', name: 'AGS', cls: 'ags', tag: 'AGS' },             // tag: what a pallet label starts with
    SPX: { id: 'SPX', name: 'SpeedX', cls: 'spx', tag: 'SPEEDX' }
  };
  TS.other = function (co) { return co === 'AGS' ? 'SPX' : 'AGS'; };
  TS.opsRole = function (co) { return co === 'AGS' ? 'ags_ops' : 'spx_ops'; };
  TS.dockRole = function (co) { return co === 'AGS' ? 'ags_wh' : 'spx_wh'; };

  /* The stations (branches) both companies work from. Each has an AGS warehouse and a SpeedX warehouse close by. */
  TS.BRANCHES = {
    ORD: { id: 'ORD', name: '芝加哥', city: 'Chicago, IL' },
    LAX: { id: 'LAX', name: '洛杉矶', city: 'Los Angeles, CA' },
    JFK: { id: 'JFK', name: '纽约', city: 'New York, NY' },
    DFW: { id: 'DFW', name: '达拉斯', city: 'Dallas, TX' },
    ATL: { id: 'ATL', name: '亚特兰大', city: 'Atlanta, GA' }
  };
  TS.BRANCH_ORDER = ['ORD', 'LAX', 'JFK', 'DFW', 'ATL'];

  /* The kinds of people who use the system: the operations and the warehouses of both companies, and AGS finance. Nobody
     belongs to a station: everyone sees the orders of every station and of both companies. kind: ops | wh | fin */
  TS.ROLES = {
    ags_ops: { id: 'ags_ops', co: 'AGS', kind: 'ops', label: 'AGS 运营', desc: '建单、配车、审批搭车', home: '#/home' },
    ags_wh:  { id: 'ags_wh', co: 'AGS', kind: 'wh', label: 'AGS 仓库', desc: '备货贴标签、装车、发车、收货', home: '#/warehouse' },
    ags_fin: { id: 'ags_fin', co: 'AGS', kind: 'fin', label: 'AGS 财务', desc: '账单、成本分摊、CargoWise', home: '#/billing' },
    spx_ops: { id: 'spx_ops', co: 'SPX', kind: 'ops', label: 'SpeedX 运营', desc: '建单、配车、申请搭车', home: '#/home' },
    spx_wh:  { id: 'spx_wh', co: 'SPX', kind: 'wh', label: 'SpeedX 仓库', desc: '备货贴标签、装车、发车、收货', home: '#/warehouse' }
  };
  TS.ROLE_ORDER = ['ags_ops', 'ags_wh', 'ags_fin', 'spx_ops', 'spx_wh'];

  /* The accounts of the demo. A person is known by the e-mail address they sign in with, never by a name; "demo." in front
     says that nobody is behind these. */
  TS.ACCOUNTS = {
    ags_ops: ['demo.lena', 'demo.iris'], ags_wh: ['demo.tony', 'demo.mateo'], ags_fin: ['demo.amy'],
    spx_ops: ['demo.marcus', 'demo.derek'], spx_wh: ['demo.rosa', 'demo.nina']
  };
  Object.keys(TS.ACCOUNTS).forEach(function (id) {
    TS.ACCOUNTS[id] = TS.ACCOUNTS[id].map(function (n) { return n + '@' + TS.CFG.mailDomains[TS.ROLES[id].co]; });
  });
  TS.initials = function (mail) { return String(mail).replace(/^demo\./, '').slice(0, 2).toUpperCase(); };
  TS.whOf = function (co, hub) { return 'WH_' + co + '_' + hub; };
  /* a role with one of its accounts: the number of the account, the first one when none is given */
  TS.seat = function (roleId, acct) {
    var r = TS.ROLES[roleId], list = TS.ACCOUNTS[roleId], n = list[acct] ? Number(acct) : 0;
    return { id: r.id, co: r.co, kind: r.kind, label: r.label, desc: r.desc, home: r.home, acct: n, person: list[n], ini: TS.initials(list[n]) };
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
  TS.whRole = function (loc) { var l = TS.LOCS[loc]; return l && l.type === 'wh' ? TS.dockRole(l.co) : null; };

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
    pickupDwell: 60, dropDwell: 45,
    localMph: 24, roadMph: 58, driveHours: 11, restHours: 10,
    text: function (v) {
      return v.short + '车厢内部约 ' + Math.floor(v.len / 12) + ' 尺长（' + v.len + '×' + v.wid + ' in，内高 ' + v.hgt + ' in），按各板型的实际尺寸排布；' +
        '标准板 48×40 in 两列最多 ' + v.positions + ' 板；可堆叠的货 2 板叠 1 位；限重 ' + v.maxLbs.toLocaleString('en-US') +
        ' lbs。实际以仓库装车为准。';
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
    loading:   { label: '已装车', tone: 'accent' },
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

  /* An order (订单) is one piece of freight to move. Its state is read off the truck it rides on. */
  TS.BK_STATUS = {
    open:      { label: '待配车', tone: 'sun' },
    requested: { label: '已申请', tone: 'warn' },
    changes:   { label: '待修改', tone: 'warn' },
    planned:   { label: '已配车', tone: 'accent' },
    loaded:    { label: '已装车', tone: 'accent' },
    transit:   { label: '运输中', tone: 'live' },
    delivered: { label: '已送达', tone: 'done' },
    canceled:  { label: '已取消', tone: 'gray' }
  };
  TS.BK_FLOW = ['open', 'planned', 'loaded', 'transit', 'delivered'];
  /* where an order came from */
  TS.BK_SRC = { ai: '粘贴消息', manual: '手工录入', sheet: 'Tracking Sheet', api: 'SpeedX TMS', trip: '车次录入' };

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

  /* Messages to try the reading with, the way people send them. {d0} = today's date, {d1} = tomorrow's. */
  TS.SAMPLES = [
    { co: 'AGS', raw: 'Lane ORD to LAX, Alex, 4 skids / 1000 kgs, ready {d0} Morning / Afternoon / Evening, Client: Sunrise Trading, SPEEDX: BILL / PAY trucker' },
    { co: 'AGS', raw: '明天下午 AGS 有 6 板货，从 LAX 仓出发送到 ORD，共 2400 kg，可堆叠。', en: 'AGS has 6 pallets ready tomorrow afternoon, from LAX warehouse to ORD, 2400 kg, stackable.' },
    { co: 'SPX', raw: '今晚 SpeedX 有 3 板货，从 ORD 仓库出发，要送到某站，看看能不能搭现有的车。',
      en: 'SpeedX has 3 pallets tonight, from the ORD warehouse to a station. Can they ride a truck we already have?' },
    { co: 'SPX', raw: 'Lane ORD to LAX, 3 skids / 1100 kgs, ready {d0} Evening, AGS: BILL' }
  ];
  TS.LAST_NO = 5250;             // the numbers up to here are taken by the demo; new ones start after it

  /* The e-mails Power Automate will send, and what starts each. The one that counts goes out when somebody confirms that a
     truck has left, with the time it left in the subject. A delay on the road sends it once more, marked "(Updated)", to
     the same people (same: whose people it goes to). The others are ready and switched off. This is only where it starts;
     the settings page changes it. to: groups of TS.MAIL_GROUPS. {{...}} is filled in when one is written.
     No customer and no price goes into an e-mail, because both companies get it. */
  TS.MAIL_GROUPS = [['ags_ops', 'AGS 运营'], ['spx_ops', 'SpeedX 运营'], ['origin', '出发仓'], ['dest', '到达仓'], ['ags_fin', 'AGS 财务']];
  TS.MAILS = [
    { id: 'preload', name: '发车通知 Preload', when: '点「发车」确认后', to: ['ags_ops', 'spx_ops', 'origin', 'dest'],
      subject: 'Mid-mile {{lane}} Departure Time {{departed}}',
      body: 'Hello team,\n\nTruck {{truck}} has left {{from}} for {{to}}.\n\nDeparture time: {{departed}}\nETA {{to}}: {{eta}}\nCarrier: {{carrier}}\nTotal: {{pallets}} pallets\n\n{{orders}}' },
    { id: 'delay', name: '延误更新 Updated', when: '发车后点「延误」', same: 'preload',
      subject: '{{prior}} (Updated)',
      body: 'Hello team,\n\nUPDATE: truck {{truck}} is delayed.\nNew ETA {{to}}: {{eta}} (was {{before}})\nReason: {{issue}}\n\nDeparture time: {{departed}}\nCarrier: {{carrier}}\nTotal: {{pallets}} pallets\n\n{{orders}}' },
    { id: 'arrive', name: '已送达', when: '到达并收货', on: false, to: ['ags_ops', 'spx_ops', 'ags_fin'],
      subject: 'Mid-mile {{lane}} Delivered | {{truck}} | {{pallets}} pallets',
      body: 'Hello team,\n\nTruck {{truck}} was received at {{to}}.\n\n{{orders}}' },
    { id: 'order', name: '新订单', when: '有人建了订单', on: false, to: ['ags_ops', 'spx_ops'],
      subject: 'New order {{order}} | {{lane}} | {{pallets}} pallets',
      body: 'Hello team,\n\n{{by}} created order {{order}}: {{pallets}} pallets, {{lane}}.' },
    { id: 'issue', name: '异常', when: '有人报告异常', on: false, to: ['ags_ops', 'spx_ops', 'origin', 'dest'],
      subject: 'Attention {{truck}} | {{lane}}',
      body: 'Hello team,\n\nReported for truck {{truck}}:\n{{issue}}' }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
