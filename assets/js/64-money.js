/* Money, in two places. 费用与账单: what the two companies owe each other for shared space, shown to each side
   only as far as that side may see it, with the rule the amounts come from. Push to CargoWise: AGS's own file for a
   trip, laid out the way CargoWise holds it: the truck is a Consol, each AGS booking on it a Shipment, each stretch
   of road a Leg, every charge on a shipment or on the consol with its charge code.
   What a seat sees follows S.canSee / S.cargoView / S.can: nothing here widens it. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  V.bill = { tab: 'open' };          // the billing page's tab
  V.cwTab = 'todo';                  // the CargoWise list's tab

  function office(role) { return role.kind === 'ops' || role.kind === 'fin'; }
  function running(trip) { return ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (Number(f(x)) || 0); }, 0); }
  function note(tone, icon, html) { return '<div class="note ' + tone + '">' + ic(icon) + '<div>' + html + '</div></div>'; }
  function head(title, right, tip) { return '<header class="pagehead"><h1>' + title + (tip ? ' ' + U.q(tip) : '') + '</h1>' + (right ? '<div class="a">' + right + '</div>' : '') + '</header>'; }
  function quiet(text, icon) { return '<p class="quietline">' + ic(icon || 'okc') + text + '</p>'; }
  function fold(title, body, open) { return '<details class="why"' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + body + '</details>'; }
  function involved(trip, co) { return co === trip.owner || trip.cargo.some(function (c) { return c.owner === co; }); }
  function stat(n, label, cls) { return '<div class="ls ' + (cls || '') + '"><span>' + label + '</span><b class="num">' + n + '</b></div>'; }
  /* the parts of 结算, the same line on every one of its pages. The finance seat reaches two of them from its navigation */
  function billTabs(role, cur) {
    var ops = role.kind === 'ops', n = P.counts(role);
    return P.tabs([['open', '#/billing', '账单', n.bill], ['ledger', '#/billing?f=ledger', '内部账'], ops && ['alloc', '#/alloc', '成本分摊'], ops && role.co === 'AGS' && ['cw', '#/cw', TS.CFG.erp, n.cw], ['rule', '#/billing?f=rule', '规则']], cur);
  }
  function tabs(act, list, cur) {
    return '<span class="seg" role="tablist">' + list.map(function (t) {
      return '<button type="button" role="tab" data-act="' + act + '" data-v="' + t[0] + '" class="' + (cur === t[0] ? 'on' : '') + '">' + t[1] + (t[2] ? '<i>' + t[2] + '</i>' : '') + '</button>';
    }).join('') + '</span>';
  }
  var BILL_TASKS = ['issue_bill', 'confirm_bill', 'settle_bill'];

  /* ===================================================== 费用与账单 (both offices) */
  /* every trip with a fee between the two companies that this seat may see */
  function feeRows(role) {
    return S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled'; }).map(function (t) {
      var fee = S.fee(t);
      if (!fee) return null;
      var b = S.bill(t.id), task = S.tripTasks(t.id, role.id).filter(function (k) { return k.status === 'open' && BILL_TASKS.indexOf(k.type) >= 0; })[0] || null;
      return { trip: t, fee: fee, bill: b, status: b.status || 'none', amount: b.amount != null ? b.amount : fee.amount, mode: b.mode || fee.settle, task: task, mine: !!task && S.mine(task) };
    }).filter(Boolean).sort(function (a, c) { return c.trip.stops[0].arrive - a.trip.stops[0].arrive; });
  }
  function feeRow(x, role) {
    var t = x.trip, fee = x.fee, b = x.bill, stt = TS.BILL_STATUS[x.status], est = fee.estimate && x.status === 'none', notes = (b.notes || []).length, next = '';
    if (x.mine) next = U.taskActs(x.task);
    else if (x.task) next = '<span class="soft">等 ' + TS.CO[S.seatOf(x.task).co].name + '</span>' + U.btn('提醒', 'nudge', { task: x.task.id }, 'small ghost', 'bell');
    return '<div class="row' + (x.mine ? ' mine' : '') + '"><span class="amt"><b class="num">' + E.usd(x.amount) + '</b>' + (est ? '<small>估算</small>' : '') + '</span>' +
      '<div class="g"><b>' + TS.CO[fee.rider].name + ' 付 ' + (x.mode === 'pay' ? '卡车公司' : TS.CO[fee.payee].name) + '</b><small><a href="#/trip/' + t.id + '?f=money">' + t.id + '</a><span>' + esc(E.lane(t)) + '</span><span>' + fee.pallets + ' 板</span><span>' + TS.SETTLE[x.mode].short + '</span>' +
      (notes ? '<span class="talk">' + ic('msg') + notes + '</span>' : '') + '</small></div><span class="st">' + U.pill(stt.tone, stt.label) + '</span>' + (next ? '<div class="a">' + next + '</div>' : '') + '</div>';
  }
  /* what only the viewer's own company may see: its customers' prices, the truck's cost, the margin */
  function ledger(role) {
    var co = role.co, other = TS.CO[TS.other(co)].name;
    var trips = S.visibleTrips(role.id).filter(function (t) { return running(t) && involved(t, co); }).sort(function (a, c) { return c.stops[0].arrive - a.stops[0].arrive; });
    var tot = { rev: 0, share: 0, cost: 0 };
    var rows = trips.map(function (t) {
      var own = t.owner === co, mine = E.cargoOf(t).filter(function (c) { return c.owner === co; }), fee = S.fee(t);
      var rev = sum(mine, function (c) { return c.bill; }), share = own && fee ? fee.amount : 0, cost = own ? (Number(t.cost.linehaul) || 0) : (fee ? fee.amount : 0);
      var gp = mine.length && !rev ? null : rev + share - cost;
      tot.rev += rev; tot.share += share; tot.cost += cost;
      if (gp == null) tot.open = true;
      function n(v, minus) { return v ? '<span class="num">' + (minus ? '−' : '') + E.usd(v) + '</span>' : '<span class="soft">—</span>'; }
      return '<tr><td><a href="#/trip/' + t.id + '?f=money"><b>' + t.id + '</b></a><small>' + esc(E.lane(t)) + '</small><small>' + (own ? '自己的车' : '搭 ' + TS.CO[t.owner].name) + '</small></td>' +
        '<td class="r">' + n(rev) + '</td><td class="r">' + n(share) + '</td><td class="r">' + n(cost, true) + '</td><td class="r">' + (gp == null ? '<span class="soft">—</span>' : '<b class="num">' + E.usd(gp) + '</b>') + '</td></tr>';
    }).join('');
    return U.panel(TS.CO[co].name + ' 内部账', (rows ? '<div class="tablewrap"><table class="tbl"><thead><tr><th>车次</th><th class="r">向客户收</th><th class="r">搭车收入</th><th class="r">成本</th><th class="r">毛利<em class="est">估算</em></th></tr></thead><tbody>' + rows +
      '<tr class="total"><td><b>合计 · ' + trips.length + ' 趟</b></td><td class="r"><b class="num">' + E.usd(tot.rev) + '</b></td><td class="r"><b class="num">' + E.usd(tot.share) + '</b></td><td class="r"><b class="num">−' + E.usd(tot.cost) + '</b></td>' +
      '<td class="r">' + (tot.open ? '<span class="soft">—</span>' : '<b class="num">' + E.usd(tot.rev + tot.share - tot.cost) + '</b>') + '</td></tr></tbody></table></div>' : quiet('还没有车次', 'info')) +
      '<p class="lockline">' + U.lockcell() + other + ' 的客户报价、成本和利润</p>', { right: U.priv(co), cls: 'internal', id: 'ledger' });
  }
  var MODES = [['per_pallet', '按板数', '每板一个固定单价'], ['alloc', '按成本分摊', 'TMS 的做法：主车成本分摊到车上每一行货，搭车方的货分到多少就付多少'],
               ['pro_rata', '按板位分摊', '主车费用 × 占用板位 ÷ 总板位'], ['per_mile', '按板 × 里程', '板数 × 英里 × 单价']];
  function rulePanel(role) {
    var r = S.rule(), can = role.id === 'ags_fin', ex = { pallets: 3, positions: 3, capacity: 26, loaded: 20, linehaul: 1450, miles: 185, addedStops: 1 }, fee = E.shareFee(r, ex), mode = MODES.filter(function (m) { return m[0] === r.mode; })[0] || MODES[0];
    var body;
    if (can) {
      body = '<div class="fgrid">' + U.field('计费方式 ' + U.q(mode[2]), U.seg('rule-set', 'mode', MODES, r.mode, '计费方式'), { wide: true }) +
        (r.mode === 'per_pallet' ? U.field('每板 $', '<input type="number" id="rule-perPallet" min="0" step="5" data-in="rule-set" data-k="perPallet" value="' + r.perPallet + '">', { id: 'rule-perPallet' }) : '') +
        (r.mode === 'per_mile' ? U.field('每板每英里 $', '<input type="number" id="rule-perPalletMile" min="0" step="0.01" data-in="rule-set" data-k="perPalletMile" value="' + r.perPalletMile + '">', { id: 'rule-perPalletMile' }) : '') +
        U.field('多停一站 $', '<input type="number" id="rule-extraStop" min="0" step="5" data-in="rule-set" data-k="extraStop" value="' + r.extraStop + '">', { id: 'rule-extraStop' }) +
        U.field('板数按', U.seg('rule-set', 'basis', [['actual', '实际装车'], ['planned', '计划']], r.basis, '结算依据'), {}) + '</div>';
    } else {
      body = U.kv([['计费方式', '<b>' + mode[1] + '</b> ' + U.q(mode[2])], r.mode === 'per_pallet' ? ['每板', E.usd(r.perPallet)] : r.mode === 'per_mile' ? ['每板每英里', '$' + r.perPalletMile] : null,
        ['多停一站', E.usd(r.extraStop)], ['板数按', r.basis === 'actual' ? '实际装车' : '计划']]);
    }
    body += '<p class="soft">例：3 板、185 mi、多停 1 站 = <b class="num">' + E.usd(fee.amount) + '</b> ' + U.q(fee.formula) + '</p>';
    return U.panel('结算规则', body, { id: 'rule', right: '<span class="tag">' + (can ? '可修改' : '由 AGS 财务维护') + '</span>' });
  }
  A['rule-set'] = function (el, ev) {
    if (S.role().id !== 'ags_fin') return;
    var k = el.getAttribute('data-k'), patch = {};
    if (el.tagName === 'INPUT') {
      if (ev.type !== 'change') return;
      var v = Number(el.value);
      patch[k] = v >= 0 ? v : 0;
    } else patch[k] = el.getAttribute('data-v');
    if (String(S.rule()[k]) === String(patch[k])) return;
    S.setRule(patch); TS.app.render();
    U.toast('结算规则已更新。');
  };

  /* who may read what, as a table: the page's own answer to "切换角色，检查费用权限" */
  function matrix(role) {
    var cols = [['ags_ops', 'AGS 运营'], ['ags_fin', 'AGS 财务 / 管理员'], ['spx_ops', 'SpeedX 运营'], ['wh', '仓库（两家）'], ['driver', '司机']];
    var rows = [
      ['车次、路线、时间、装载图', 1, 1, 1, '只看经过本仓的', '只看已确认的'],
      ['对方货物的运单号、品名', '只看自己车上的', '只看自己车上的', '只看自己车上的', '只看本仓过手的', 0],
      ['搭车费用和账单（两家之间）', 1, 1, 1, 0, 0],
      ['AGS 的客户、向客户收的金额', 1, 1, 0, 0, 0],
      ['AGS 的干线成本、成本分摊、毛利', 1, 1, 0, 0, 0],
      ['SpeedX 的客户、成本、毛利', 0, 0, 1, 0, 0],
      [TS.CFG.erp + ' 文件、Charge code、组织代码', 1, 1, 0, 0, 0],
      ['内部备注', '只看 AGS 的', '只看 AGS 的', '只看 SpeedX 的', 0, 0],
      ['结算规则', '查看', '查看 + 修改', '查看', 0, 0]
    ];
    var me = role.kind === 'wh' ? 'wh' : role.id;
    function cell(v) { return v === 1 ? '<span class="yes">' + ic('check') + '能看</span>' : v === 0 ? '<span class="no">' + ic('lock') + '看不到</span>' : '<span class="some">' + v + '</span>'; }
    return '<div class="tablewrap"><table class="tbl matrix"><thead><tr><th>信息</th>' + cols.map(function (c) { return '<th class="' + (c[0] === me ? 'me' : '') + '">' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td>' + r[0] + '</td>' + cols.map(function (c, i) { return '<td class="' + (c[0] === me ? 'me' : '') + '">' + cell(r[i + 1]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  /* section 八 of the brief plus what came up since: each with what the mockup assumes for now */
  P.openRules = function () {
    var erp = TS.CFG.erp;
    return [
      ['OOD / ORD 是否同一地点；两家仓库的准确名称和地址', 'OOD 按 ORD 处理；每个站各有一个 AGS 仓和一个 SpeedX 仓，名称和地址是示例。'],
      ['「票」「板」怎么换算；不同尺寸的板怎么计量', '一条订单是一票，按板计量。标准板 48×40 占 1 个板位，方板、欧标板、超规板按实际尺寸排布；可堆叠的货 2 板叠 1 位。'],
      ['哪些车次默认可共享；谁有权发布、审批、撤回', '默认不共享；由发起方出发站的运营发布、审批和撤回。'],
      ['搭车费用按板数、占用空间、路程、额外停靠，还是其他方式', '四种方式可切换：按板固定单价、按成本分摊（TMS 现行做法：车的成本分摊到货物行，再按 Booking 汇总）、按板位分摊、按板 × 里程；外加额外停靠费，也可以直接填双方议定金额。'],
      ['成本分摊用哪个依据；按成本分摊收费时，搭车方能从金额和占比反推出主车成本，是否可以接受', '依据可选托盘数、体积、重量或手动，每趟车由车主方选，默认托盘数。公式只显示占比，不显示主车金额；也可以改成按双方约定的基准价分摊。'],
      ['货物行的件数（包裹）从哪里来', '演示里的件数是示例值。正式系统里 SpeedX 按包裹维度传入，AGS 的订单也带上件数明细，成本才能分到每一件。'],
      ['SpeedX 发起车次时，SpeedX 能看到哪些费用；AGS 财务负责哪些操作', '两家都只看到搭车费用和账单。AGS 一侧的出账、确认、结算和 ' + erp + ' 由 AGS 财务操作；SpeedX 一侧暂时由 SpeedX 运营操作。'],
      ['仓库和司机是直接登录，还是通过通知链接接收和确认任务', '按直接登录做：仓库只有「装卸任务」，司机只有「我的行程」。改成通知链接时页面内容不变。'],
      ['同一票写了「BILL / PAY trucker」两种结算方式时，由谁定', '收单时系统会追问，点一下选定；没写就默认 BILL。'],
      ['和 ' + TS.CFG.sheet + ' 怎么对接', '演示里可以从表格带入订单。建议正式做成同一个平台里的模块：按 MAWB 关联，状态和到站时间写回表格。'],
      [erp + ' 的 Consol / Shipment 编号规则、Charge code 字典、组织代码', '都是示例值；正式对接时取 ' + erp + ' 的字典。'],
      ['DO（派车单）的格式、编号规则，由谁发给卡车公司', '演示里一趟车一张 DO（DO-车次号），车次确认后可以打印。']
    ];
  };
  A['bill-tab'] = function (el) { V.bill.tab = el.getAttribute('data-v'); TS.app.render(); };

  P.billing = function () {
    var role = S.role();
    if (!office(role)) return '<div class="page">' + U.empty('lock', '费用不对仓库和司机开放', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var co = role.co, mine = TS.CO[co].name, other = TS.CO[TS.other(co)].name, f = V.q.f || '', part = f === 'ledger' ? 'ledger' : f ? 'rule' : 'open';
    var html = '<div class="page">' + head(role.kind === 'fin' ? '账单' : '结算') + billTabs(role, part);
    if (part === 'ledger') return html + ledger(role) + '</div>';
    if (part === 'rule') {
      return html + rulePanel(role) + U.panel('谁能看到什么', matrix(role), { id: 'matrix' }) +
        fold('待业务确认的规则（' + P.openRules().length + '）', '<ol class="openq">' + P.openRules().map(function (q) { return '<li><b>' + esc(q[0]) + '</b><span>演示先按：' + esc(q[1]) + '</span></li>'; }).join('') + '</ol>', f === 'openq') + '</div>';
    }
    var rows = feeRows(role), tab = V.bill.tab, live = rows.filter(function (x) { return x.status !== 'settled'; }), done = rows.filter(function (x) { return x.status === 'settled'; });
    function total(list) { return E.usd(sum(list, function (x) { return x.amount; })); }
    var list = (tab === 'settled' ? done : live).slice().sort(function (a, c) { return (c.mine ? 1 : 0) - (a.mine ? 1 : 0); });
    return html + '<div class="loadstats">' + stat(total(live.filter(function (x) { return x.mode === 'bill' && x.fee.payee === co; })), other + ' 付 ' + mine, 'good') +
      stat(total(live.filter(function (x) { return x.mode === 'bill' && x.fee.rider === co; })), mine + ' 付 ' + other) + stat(total(live.filter(function (x) { return x.mode === 'pay'; })), '直接付卡车公司') + '</div>' +
      '<div class="toolbar">' + tabs('bill-tab', [['open', '未结清', live.length], ['settled', '已结清', done.length]], tab === 'settled' ? 'settled' : 'open') + '<span class="sp"></span><span class="tag">两家都能看到</span></div>' +
      (list.length ? '<div class="rows">' + list.map(function (x) { return feeRow(x, role); }).join('') + '</div>' : quiet(tab === 'settled' ? '还没有结清的账单' : '都结清了')) + '</div>';
  };

  /* ============================================ Push to CargoWise (AGS offices only) */
  function agsOnly(role) {
    return '<div class="page">' + U.empty('lock', TS.CFG.erp + ' 只对 AGS 开放', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
  }
  function norm(lines) {
    return (lines || []).map(function (l) {
      return { code: l.code || '', desc: String(l.desc || '').trim(), kind: l.kind === 'rev' ? 'rev' : 'cost', org: l.org || '', amount: Number(l.amount) || 0, note: String(l.note || '').trim(), sh: l.sh || '' };
    });
  }
  function totals(lines) {
    var rev = sum(lines.filter(function (l) { return l.kind === 'rev'; }), function (l) { return l.amount; }), cost = sum(lines.filter(function (l) { return l.kind !== 'rev'; }), function (l) { return l.amount; });
    return { rev: rev, cost: cost, gp: rev - cost };
  }
  A['cw-tab'] = function (el) { V.cwTab = el.getAttribute('data-v'); TS.app.render(); };

  P.cwList = function () {
    var role = S.role();
    if (!(office(role) && role.co === 'AGS')) return agsOnly(role);
    var all = S.visibleTrips(role.id).filter(function (t) { return S.can(role.id, 'cw', t); }).map(function (t) { var cw = S.cwOf(t); return { trip: t, cw: cw, miss: S.cwMissing(cw) }; })
      .sort(function (a, c) { return c.trip.stops[0].arrive - a.trip.stops[0].arrive; });
    function inTab(x, tab) { var s = x.cw.status; return tab === 'all' || (tab === 'todo' ? s === 'none' || s === 'stale' : s === tab); }
    var tab = V.cwTab, list = all.filter(function (x) { return inTab(x, tab); });
    var html = '<div class="page">' + head(role.kind === 'fin' ? 'Push to ' + TS.CFG.erp : '结算', '', role.kind === 'fin' ? '一趟车 = 一个 Consol，每条 AGS 订单 = 一个 Shipment，每段路 = 一个 Leg。' : '') + (role.kind === 'ops' ? billTabs(role, 'cw') : '') +
      '<div class="toolbar">' + tabs('cw-tab', [['todo', '待推送', all.filter(function (x) { return inTab(x, 'todo'); }).length], ['pushed', 'Pushed', all.filter(function (x) { return inTab(x, 'pushed'); }).length],
        ['completed', 'Completed', all.filter(function (x) { return inTab(x, 'completed'); }).length], ['all', '全部', 0]], tab) + '<span class="sp"></span>' + U.priv('AGS') + '</div>';
    if (!list.length) return html + quiet(tab === 'todo' ? '没有等着推送的车次' : '这里没有车次') + '</div>';
    return html + '<div class="rows">' + list.map(function (x) {
      var t = x.trip, cw = x.cw, st = TS.CW_STATUS[cw.status], tt = totals(norm(cw.lines)), todo = cw.status === 'none' || cw.status === 'stale';
      return '<div class="row' + (todo ? ' mine' : '') + '"><span class="tile-ic">' + ic('upload') + '</span><div class="g"><b>' + (cw.consolNo ? esc(cw.consolNo) : U.lane(t)) + '</b><small><a href="#/trip/' + t.id + '">' + t.id + '</a>' + (cw.consolNo ? '<span>' + esc(E.lane(t)) + '</span>' : '') +
        '<span>' + cw.shipments.length + ' Shipment</span><span>应收 ' + E.usd(tt.rev) + '</span><span>应付 ' + E.usd(tt.cost) + '</span>' + (x.miss.length && cw.status !== 'completed' ? '<span class="warn-t">还差 ' + x.miss.length + ' 项</span>' : '') + '</small></div>' +
        '<span class="st">' + U.pill(st.tone, st.label) + '</span><div class="a">' + U.btn(cw.status === 'none' ? '填写并推送' : cw.status === 'stale' ? '重新推送' : '打开', 'go', { to: '#/cw/' + t.id }, todo ? 'small primary' : 'small', 'right') + '</div></div>';
    }).join('') + '</div></div>';
  };

  /* the page's own copy of the file while it is being edited */
  function draftOf(trip) {
    var cw = S.cwOf(trip);
    return { trip: trip.id, branch: cw.branch || '', dept: cw.dept || '', note: cw.note || '', lines: (cw.lines || []).map(function (l) { return Object.assign({ sh: '' }, l); }) };
  }
  function legRows(trip) {
    var delay = trip.delayMin || 0, out = '';
    for (var i = 1; i < trip.stops.length; i++) {
      var a = trip.stops[i - 1], b = trip.stops[i], aa = a.act || {}, ba = b.act || {};
      var state = ba.arrive != null ? U.pill('done', '已到') : aa.depart != null ? U.pill('live', '在途') : U.pill('gray', '计划');
      out += '<tr><td><b>Leg ' + i + '</b></td><td>' + esc(E.locLabel(a.loc)) + '<small>' + esc(TS.LOCS[a.loc].city) + '</small></td><td>' + esc(E.locLabel(b.loc)) + '<small>' + esc(TS.LOCS[b.loc].city) + '</small></td>' +
        '<td>' + E.dt(aa.depart != null ? aa.depart : a.depart) + '<small>' + (aa.depart != null ? '实际 ATD' : '计划 ETD') + '</small></td>' +
        '<td>' + E.dt(ba.arrive != null ? ba.arrive : b.arrive + delay) + '<small>' + (ba.arrive != null ? '实际 ATA' : '预计 ETA') + '</small></td>' +
        '<td class="r">' + E.num(E.miles(a.loc, b.loc)) + ' mi</td><td>' + state + '</td></tr>';
    }
    return out;
  }
  /* which legs a line of freight rides: "Leg 1–2" */
  function legsOf(trip, x) {
    var pi = -1, di = -1;
    trip.stops.forEach(function (s, i) { if (pi < 0 && s.kind === 'pickup' && s.loc === x.from) pi = i; if (s.kind === 'drop' && s.loc === x.to) di = i; });
    if (pi < 0 || di <= pi) return '';
    return di - pi === 1 ? 'Leg ' + di : 'Leg ' + (pi + 1) + '–' + di;
  }
  function shLabel(x) { return (x.no || '未编号') + ' · ' + x.booking + (x.ref ? ' · ' + x.ref : ''); }

  P.cw = function (id) {
    var role = S.role(), trip = S.trip(id), erp = TS.CFG.erp;
    if (!(office(role) && role.co === 'AGS')) return agsOnly(role);
    if (!trip) return '<div class="page">' + U.empty('truck', '找不到车次 ' + esc(id), '', U.btn('返回', 'go', { to: '#/cw' }, 'primary')) + '</div>';
    if (!S.can(role.id, 'cw', trip)) {
      return '<div class="page">' + U.empty('info', '这趟车现在不能推送', !S.canSee(role.id, trip) ? '它不经过你所在的站。' : !running(trip) ? '车次确认后才能推送。' : '车上没有 AGS 的货。', U.btn('返回', 'go', { to: '#/cw' }, 'primary')) + '</div>';
    }
    if (!V.cw || V.cw.trip !== id) V.cw = draftOf(trip);
    var d = V.cw, cw = S.cwOf(trip), st = TS.CW_STATUS[cw.status], done = cw.status === 'completed', lines = norm(d.lines);
    var view = Object.assign({}, cw, { branch: d.branch, dept: d.dept, note: d.note, lines: lines }), miss = S.cwMissing(view), tt = totals(lines);
    var dirty = JSON.stringify([cw.branch || '', cw.dept || '', cw.note || '', norm(cw.lines)]) !== JSON.stringify([d.branch, d.dept, d.note, lines]);
    var dis = done ? ' disabled' : '', carrier = TS.CARRIERS[trip.carrier] || '', day = E.tripDay(trip);
    var shOpts = [['', 'Consol · 整趟车']].concat(cw.shipments.map(function (x) { return [x.booking, 'Shipment · ' + shLabel(x)]; }));
    var orgOpts = [['', '选择对象']].concat(TS.CW_ORGS.map(function (o) { return [o.code, o.code + ' · ' + o.name]; }));
    var codeOpts = [['', '选择']].concat(TS.CW_CODES.map(function (c) { return [c.code, c.code + ' · ' + c.name]; }));

    var html = '<div class="page"><a class="back" href="#/cw">' + ic('left') + erp + '</a>' + head('Push to ' + erp, U.pill(st.tone, st.label, 'upload') + U.priv('AGS'));

    /* Consol */
    html += U.panel('Consol ' + (cw.consolNo || ''), '<p class="th-sub">' + U.co(trip.owner, '的车') + '<a href="#/trip/' + trip.id + '"><b>' + trip.id + '</b></a><span>' + esc(E.lane(trip)) + '</span><span>' + E.dateFull(day) + '</span>' + (trip.carrier ? '<span>' + esc(trip.carrier) + (carrier ? ' · ' + carrier : '') + '</span>' : '') + '</p>' + '<div class="fgrid">' +
      U.field('分部 Branch', '<select id="cw-branch" data-in="cw-set" data-k="branch"' + dis + '>' + U.opts([['', '请选择']].concat(TS.BRANCH_ORDER.map(function (b) { return [b, b + ' · ' + TS.BRANCHES[b].name]; })), d.branch) + '</select>', { id: 'cw-branch' }) +
      U.field('部门 Department', '<select id="cw-dept" data-in="cw-set" data-k="dept"' + dis + '>' + U.opts([['', '请选择']].concat(TS.CW_DEPTS.map(function (x) { return [x, x]; })), d.dept) + '</select>', { id: 'cw-dept' }) +
      U.field('备注', '<input type="text" id="cw-note" data-in="cw-set" data-k="note" value="' + esc(d.note) + '"' + dis + '>', { id: 'cw-note' }) + '</div>', {});

    /* Shipments and legs: they follow the trip, nothing to fill in */
    html += U.panel('', fold('Shipment（' + cw.shipments.length + '）', cw.shipments.length ? '<div class="rows">' + cw.shipments.map(function (x) {
      var b = S.booking(x.booking), ar = sum(lines.filter(function (l) { return l.sh === x.booking && l.kind === 'rev'; }), function (l) { return l.amount; });
      return '<div class="row line"><span class="qty ags"><b>' + x.pallets + '</b>板</span><div class="g"><b>' + (x.no ? esc(x.no) : '推送后生成') + '</b><small>' + (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' : '') + '<span>' + esc(x.ref || '') + '</span><span>' + esc(x.client || '') + '</span><span>' +
        TS.LOCS[x.from].code + ' → ' + TS.LOCS[x.to].code + '</span><span>' + legsOf(trip, x) + '</span></small></div><b class="num">' + (ar ? E.usd(ar) : '—') + '</b></div>';
    }).join('') + '</div>' : quiet('车上没有 AGS 的订单', 'info'), true) +
      fold('Leg（' + (trip.stops.length - 1) + '）', '<div class="tablewrap"><table class="tbl"><thead><tr><th>#</th><th>从</th><th>到</th><th>离开</th><th>到达</th><th class="r">里程</th><th>状态</th></tr></thead><tbody>' + legRows(trip) + '</tbody></table></div>'), {});

    /* Charges */
    var rows = d.lines.map(function (l, i) {
      function at(k) { return ' id="cw-' + i + '-' + k + '" data-in="cw-set" data-i="' + i + '" data-k="' + k + '"' + dis; }
      return '<tr><td><select aria-label="费用归属"' + at('sh') + '>' + U.opts(shOpts, l.sh || '') + '</select></td>' +
        '<td><select aria-label="Charge code"' + at('code') + '>' + U.opts(codeOpts, l.code || '') + '</select></td>' +
        '<td><input type="text" aria-label="说明"' + at('desc') + ' value="' + esc(l.desc || '') + '"></td>' +
        '<td><span class="seg sm" role="group" aria-label="收或付"><button type="button" data-act="cw-kind" data-i="' + i + '" data-v="rev" class="' + (l.kind === 'rev' ? 'on' : '') + '"' + dis + '>收 AR</button>' +
        '<button type="button" data-act="cw-kind" data-i="' + i + '" data-v="cost" class="' + (l.kind === 'rev' ? '' : 'on') + '"' + dis + '>付 AP</button></span></td>' +
        '<td><select aria-label="对象（组织代码）"' + at('org') + '>' + U.opts(orgOpts, l.org || '') + '</select></td>' +
        '<td><input type="number" class="amt" min="0" step="10" aria-label="金额"' + at('amount') + ' value="' + esc(l.amount === '' || l.amount == null ? '' : l.amount) + '"></td>' +
        '<td><input type="text" aria-label="备注"' + at('note') + ' value="' + esc(l.note || '') + '" placeholder="备注"></td>' +
        '<td class="r">' + (done ? '' : '<button type="button" class="hbtn" data-act="cw-line" data-op="del" data-i="' + i + '" aria-label="删除这一行" data-tip="删除这一行">' + ic('trash') + '</button>') + '</td></tr>';
    }).join('');
    html += U.panel('费用', (rows ? '<div class="tablewrap"><table class="tbl chg"><thead><tr><th>挂在哪</th><th>Charge code</th><th>说明</th><th>收 / 付</th><th>对象</th><th>金额 $</th><th>备注</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : quiet('还没有费用，至少要有一条', 'info')) +
      (done ? '' : '<div class="addrow">' + U.btn('加一行', 'cw-line', { op: 'add' }, 'small', 'plus') + U.btn('恢复建议', 'cw-line', { op: 'reset' }, 'small ghost', 'reset') + '</div>') +
      '<div class="loadstats">' + stat(E.usd(tt.rev), '应收 AR') + stat(E.usd(tt.cost), '应付 AP') + stat(E.usd(tt.gp), '毛利', 'good') + '</div>', {});

    /* the push itself: a bar that stays at the bottom of the window, so it is one click away while the charges are being filled */
    var say = done ? '<span class="okk">' + ic('okc') + 'Completed，不再推送</span>'
      : miss.length ? '<span class="warn-t">' + ic('alert') + '<b>还差 ' + miss.length + ' 项：</b>' + esc(miss.slice(0, 3).join('、')) + (miss.length > 3 ? ' 等' : '') + '</span>'
      : '<span class="okk">' + ic('okc') + (cw.status === 'pushed' && !dirty ? '已在 ' + erp + ' 里' : '可以推送') + '</span>';
    var push = '<div class="formbar cwbar"><div class="cw-top">' + U.pill(st.tone, st.label, 'upload') + (cw.consolNo ? '<b class="cw-no">' + esc(cw.consolNo) + '</b>' : '') + (dirty ? '<span class="tag warn">有改动没保存</span>' : '') + '</div>' +
      '<div class="cw-say">' + say + '</div><span class="sp"></span>';
    if (!done) {
      var label = cw.status === 'none' ? 'Push to ' + erp : cw.status === 'pushed' && !dirty ? '重新推送' : '推送更新';
      push += U.btn('只保存', 'cw-save', { trip: id }, dirty ? '' : 'ghost', 'check') + (cw.status === 'pushed' && !dirty ? U.btn('标记 Completed', 'cw-complete', { trip: id }, '', 'okc') : '') +
        U.btn(label, 'cw-push', { trip: id }, cw.status === 'pushed' && !dirty ? '' : 'primary', 'upload');
    }
    push += '</div>';

    /* what goes over, as CargoWise will hold it */
    var consolLines = lines.filter(function (l) { return !l.sh; });
    function chg(l) {
      return '<li class="c"><span class="tag ' + (l.kind === 'rev' ? 'ok' : '') + '">' + (l.kind === 'rev' ? 'AR' : 'AP') + '</span><b>' + esc(l.code || '—') + '</b> ' + esc(l.desc || '') + '<i>' + E.usd(l.amount) + (l.org ? ' · ' + esc(l.org) : '') + '</i></li>';
    }
    var tree = '<ul class="tree"><li class="k">' + ic('truck') + '<b>Consol ' + esc(cw.consolNo || '（新建）') + '</b><span>' + esc(E.lane(trip)) + ' · ' + esc(d.branch || '未选分部') + ' · ' + esc((d.dept || '未选部门').split(' ')[0]) + '</span><ul>';
    for (var i = 1; i < trip.stops.length; i++) tree += '<li>' + ic('route') + '<b>Leg ' + i + '</b><span>' + TS.LOCS[trip.stops[i - 1].loc].code + ' → ' + TS.LOCS[trip.stops[i].loc].code + ' · ' + esc(E.locLabel(trip.stops[i].loc)) + '</span></li>';
    cw.shipments.forEach(function (x) {
      var own = lines.filter(function (l) { return l.sh === x.booking; });
      tree += '<li>' + ic('inbox') + '<b>Shipment ' + esc(x.no || '（新建）') + '</b><span>' + x.booking + ' · ' + esc(x.ref || '') + ' · ' + x.pallets + ' 板</span>' + (own.length ? '<ul>' + own.map(chg).join('') + '</ul>' : '') + '</li>';
    });
    if (consolLines.length) tree += '<li>' + ic('dollar') + '<b>Consol 级费用</b><ul>' + consolLines.map(chg).join('') + '</ul></li>';
    tree += '</ul></li></ul>';

    var log = (cw.log || []).slice().reverse();
    html += U.panel('', fold('文件结构预览', '<div id="cw-tree">' + tree + '</div>') + (log.length ? fold('推送记录（' + log.length + '）', '<ol class="hist">' + log.map(function (x) { return '<li><time>' + E.dt(x.at) + '</time><span><b>' + esc(x.by) + '</b> ' + esc(x.text) + '</span></li>'; }).join('') + '</ol>') : ''), { cls: 'quiet' }) + push + '</div>';
    return html;
  };

  /* ============================== 成本分摊: the truck → every line of freight → bookings */
  function allocCan(trip, role) { return !!trip && office(role) && trip.status !== 'canceled' && S.canSee(role.id, trip) && involved(trip, role.co); }
  /* the allocation of one trip as the viewer's company sees it: the truck's cost, over its lines, up to its bookings */
  P.allocPanel = function (trip, role) {
    if (!allocCan(trip, role)) return '';
    var co = role.co, a = S.allocView(trip, co), other = TS.CO[TS.other(co)].name, manual = a.basis === 'manual';
    if (!a.rows.length) return '';
    var unit = { pallets: '板', weight: 'lbs', volume: 'ft³' }[a.basis] || '';
    var body = '<div class="allochead"><div class="ls"><span>' + (a.own ? '卡车成本' + (trip.carrier ? ' · ' + esc(trip.carrier) : '') : '搭车费 · ' + other) + '</span><b class="num">' + (a.cost ? E.usd(a.cost) : '未填') + '</b></div>' + ic('right') + '<div class="ls"><span>货物行</span><b class="num">' + a.rows.length + '</b></div>' + ic('right') + '<div class="ls"><span>Booking</span><b class="num">' + a.bookings.length + '</b></div></div>' +
      '<div class="toolbar"><span class="seg" role="group" aria-label="分摊依据">' + E.ALLOC.map(function (x) {
        return '<button type="button" data-act="alloc-basis" data-trip="' + trip.id + '" data-v="' + x[0] + '" class="' + (a.basis === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</span></div>';
    if (!a.cost) body += note('warn', 'alert', a.own ? '这趟车还没填卡车成本。' : '这趟车还没有搭车费用。');
    body += '<div class="rows">' + a.rows.map(function (r) {
      var c = S.cargoView(role.id, r.c, trip), ownLine = r.c.owner === co, b = ownLine && r.c.booking ? S.booking(r.c.booking) : null, w = Number(r.c.weight) || 0;
      var val = a.basis === 'weight' ? E.num(w) : a.basis === 'volume' ? E.num(E.cube(r.c)) : E.loaded(r.c);
      return '<div class="row line alloc"><span class="qty ' + TS.CO[r.c.owner].cls + '"><b>' + E.loaded(r.c) + '</b>板</span><div class="g"><b>' + (c.ref || c.desc ? esc([c.ref, c.desc].filter(Boolean).join(' · ')) : TS.CO[r.c.owner].name + ' 的货') + '</b><small>' +
        (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' : U.co(r.c.owner)) + (manual || a.basis === 'pallets' ? '' : '<span>' + val + ' ' + unit + '</span>') + '<span>' + E.num(r.pcs) + ' 件</span>' + (r.pcs && a.cost ? '<span>$' + r.each.toFixed(2) + ' / 件</span>' : '') + '</small></div>' +
        '<span class="pct">' + (manual ? '<input type="number" class="amt" id="alloc-' + trip.id + '-' + r.c.id + '" min="0" max="100" step="0.1" value="' + r.qty + '" data-in="alloc-pct" data-trip="' + trip.id + '" data-cargo="' + r.c.id + '" aria-label="' + esc(c.ref || '这行货') + ' 的百分比"> %'
          : '<span class="bar ' + TS.CO[r.c.owner].cls + '"><i style="width:' + Math.min(100, r.pct).toFixed(1) + '%"></i></span>' + r.pct.toFixed(1) + '%') + '</span><b class="num amt">' + E.usd(r.cost) + '</b></div>';
    }).join('') + '</div>';
    if (manual && Math.abs(a.pct - 100) > 0.05) body += note('warn', 'alert', '合计 ' + a.pct.toFixed(1) + '%，要等于 100%。');
    var gc = 0, gp = 0;
    a.rows.forEach(function (r) { if (r.c.owner !== co) { gc += r.cost; gp += r.pct; } });
    body += '<h3 class="mini-h">按 Booking 汇总</h3><div class="tablewrap"><table class="tbl"><thead><tr><th>Booking</th><th class="r">板数</th><th class="r">成本</th><th class="r">向客户收</th><th class="r">差额</th></tr></thead><tbody>' + a.bookings.map(function (g) {
      var ownB = g.owner === co, b = ownB && g.booking ? S.booking(g.booking) : null, legs = b ? S.bookingLinks(b).length : 1;
      return '<tr class="' + (ownB ? '' : 'guest') + '"><td>' + (b ? '<b>' + b.id + '</b>' : U.co(g.owner)) + '<small>' + (ownB ? esc(g.ref || '') + (legs > 1 ? ' · 分 ' + legs + ' 段' : '') : '搭车的货') + '</small></td><td class="r">' + g.pallets + '</td><td class="r"><b class="num">' + E.usd(g.cost) + '</b></td>' +
        '<td class="r">' + (ownB && g.bill ? '<span class="num">' + E.usd(g.bill) + '</span>' : '<span class="soft">—</span>') + '</td><td class="r">' + (ownB && g.bill ? '<b class="num">' + E.usd(g.bill - g.cost) + '</b>' : '<span class="soft">—</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
    if (a.own && gc) body += '<p class="soft">' + other + ' 的货分到 <b class="num">' + E.usd(gc) + '</b>（' + gp.toFixed(1) + '%）' + (a.fee ? '，现在向 ' + other + ' 收 <b class="num">' + E.usd(a.fee.amount) + '</b> ' + U.q(a.fee.formula) : '') + '</p>';
    return U.panel(trip.id + ' · ' + E.lane(trip), body, { id: 'alloc', right: U.priv(co), cls: 'internal' });
  };
  A['alloc-basis'] = function (el) {
    var role = S.role(), trip = S.trip(el.getAttribute('data-trip'));
    if (!allocCan(trip, role)) return;
    S.setAlloc(trip.id, role.co, { basis: el.getAttribute('data-v') }); TS.app.render();
  };
  A['alloc-pct'] = function (el, ev) {
    var role = S.role(), trip = S.trip(el.getAttribute('data-trip')), m = {};
    if (ev.type !== 'change' || !allocCan(trip, role)) return;
    m[el.getAttribute('data-cargo')] = el.value;
    S.setAlloc(trip.id, role.co, { manual: m }); TS.app.render();
  };
  A['alloc-trip'] = function (el) { TS.app.go('#/alloc/' + el.value); };
  /* the trips whose cost this seat's company spreads: its own trucks with a cost, and the rides it pays for */
  function allocTrips(role) {
    return S.visibleTrips(role.id).filter(function (t) {
      if (!allocCan(t, role) || t.status === 'draft' || !E.cargoOf(t).length) return false;
      return t.owner === role.co ? Number(t.cost.linehaul) > 0 : !!S.fee(t);
    }).sort(function (a, c) { return c.stops[0].arrive - a.stops[0].arrive; });
  }
  P.alloc = function (id) {
    var role = S.role();
    if (!office(role)) return '<div class="page">' + U.empty('lock', '费用不对仓库和司机开放', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var co = role.co, trips = allocTrips(role), trip = id ? S.trip(id) : null;
    if (trip && trips.indexOf(trip) < 0) trip = null;
    if (!trip) trip = trips.filter(function (t) { return t.owner === co && E.riders(t).length; })[0] || trips[0] || null;
    var html = '<div class="page">' + head(role.kind === 'fin' ? '成本分摊' : '结算') + (role.kind === 'ops' ? billTabs(role, 'alloc') : '');
    if (!trip) return html + quiet('还没有可以分摊的车次', 'info') + '</div>';
    return html + '<div class="toolbar"><select id="alloc-trip" data-in="alloc-trip" aria-label="选一趟车">' + U.opts(trips.map(function (t) {
      return [t.id, t.id + ' · ' + E.lane(t) + ' · ' + E.md(E.tripDay(t)) + ' · ' + (t.owner === co ? '自己的车' + (E.riders(t).length ? '（有搭车）' : '') : '搭 ' + TS.CO[t.owner].name)];
    }), trip.id) + '</select></div>' + P.allocPanel(trip, role) + '</div>';
  };

  A['cw-set'] = function (el, ev) {
    var d = V.cw, k = el.getAttribute('data-k'), i = el.getAttribute('data-i');
    if (!d) return;
    var o = i == null ? d : d.lines[Number(i)];
    if (!o) return;
    o[k] = k === 'amount' ? (el.value === '' ? '' : Number(el.value)) : el.value;
    if (k === 'code' && !String(o.desc || '').trim()) {                       // a code picked on an empty line brings its name along
      var c = TS.CW_CODES.filter(function (x) { return x.code === o.code; })[0];
      if (c) o.desc = c.name;
    }
    if (ev.type === 'change') TS.app.render();
  };
  A['cw-kind'] = function (el) {
    var l = V.cw && V.cw.lines[Number(el.getAttribute('data-i'))];
    if (!l) return;
    l.kind = el.getAttribute('data-v'); TS.app.render();
  };
  A['cw-line'] = function (el) {
    var d = V.cw, op = el.getAttribute('data-op');
    if (!d) return;
    if (op === 'add') d.lines.push({ code: '', desc: '', kind: 'cost', org: '', amount: '', note: '', sh: '' });
    else if (op === 'reset') d.lines = S.cwDefault(S.trip(d.trip)).lines.map(function (l) { return Object.assign({ sh: '' }, l); });
    else d.lines.splice(Number(el.getAttribute('data-i')), 1);
    TS.app.render();
    if (op === 'add') { var f = document.getElementById('cw-' + (d.lines.length - 1) + '-code'); if (f) f.focus(); }
    if (op === 'reset') U.toast('已恢复建议的费用。');
  };
  function saveDraft(id) {
    var d = V.cw, trip = S.trip(id);
    if (!d || d.trip !== id || !trip || !S.can(S.role().id, 'cw', trip) || S.cwOf(trip).status === 'completed') return null;
    return S.cwSave(id, { branch: d.branch, dept: d.dept, note: String(d.note || '').trim(), lines: norm(d.lines) });
  }
  A['cw-save'] = function (el) {
    var id = el.getAttribute('data-trip'), cw = saveDraft(id);
    V.cw = null; TS.app.render();
    if (cw) U.toast(cw.status === 'stale' ? '已保存，记得重新推送。' : '已保存，还没有推送。', cw.status === 'stale' ? { tone: 'warn' } : {});
  };
  A['cw-push'] = function (el) {
    var id = el.getAttribute('data-trip');
    if (!saveDraft(id)) { V.cw = null; TS.app.render(); return; }
    var r = S.cwPush(id);
    V.cw = null; TS.app.render();
    if (!r.ok) { U.toast('还差 ' + r.missing.length + ' 项：' + r.missing.slice(0, 2).join('、') + (r.missing.length > 2 ? ' 等' : '') + '。', { tone: 'warn' }); return; }
    U.toast((r.first ? '已在 ' + TS.CFG.erp + ' 开好文件：' : '已更新 ' + TS.CFG.erp + ' 文件：') + 'Consol ' + r.consolNo + (r.shipments.length ? ' · Shipment ' + r.shipments.join('、') : '') + '。');
  };
  A['cw-complete'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id);
    if (!trip || !S.can(S.role().id, 'cw', trip) || S.cwOf(trip).status !== 'pushed') { TS.app.render(); return; }
    S.cwComplete(id);
    V.cw = null; TS.app.render();
    U.toast(id + ' 已标记 Completed。');
  };
})(typeof window !== 'undefined' ? window : globalThis);
