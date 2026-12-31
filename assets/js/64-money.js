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
  function head(icon, title, en, text, right, back) {
    return '<header class="pagehead"><div>' + (back || '') + '<h1>' + ic(icon) + title + (en ? '<small>' + en + '</small>' : '') + '</h1><p>' + text + '</p></div>' + (right ? '<div class="a">' + right + '</div>' : '') + '</header>';
  }
  function involved(trip, co) { return co === trip.owner || trip.cargo.some(function (c) { return c.owner === co; }); }
  function stat(icon, n, label, sub, cls) {
    return '<div class="stat ' + (cls || '') + '"><span class="tile-ic">' + ic(icon) + '</span><b class="num">' + n + '</b><span class="l">' + label + '</span><small>' + sub + '</small></div>';
  }
  function tabs(act, list, cur) {
    return '<span class="seg" role="tablist">' + list.map(function (t) {
      return '<button type="button" role="tab" data-act="' + act + '" data-v="' + t[0] + '" class="' + (cur === t[0] ? 'on' : '') + '">' + t[1] + '<i>' + t[2] + '</i></button>';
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
  function feeRow(x, role, ags) {
    var t = x.trip, fee = x.fee, b = x.bill, stt = TS.BILL_STATUS[x.status], est = fee.estimate && x.status === 'none', notes = (b.notes || []).length, next;
    if (x.mine) next = '<div class="a">' + U.taskActs(x.task) + '</div>';
    else if (x.task) { var r = S.seatOf(x.task); next = '<span class="soft">等 ' + r.label + '</span>' + U.btn('提醒', 'nudge', { task: x.task.id }, 'small ghost', 'bell'); }
    else next = x.status === 'settled' ? '<span class="soft">' + ic('okc') + ' 已结清</span>' : x.status === 'none' ? '<span class="soft">车次完成后出账</span>' : '<span class="soft">—</span>';
    var cw = '';
    if (ags) {
      if (S.can(role.id, 'cw', t)) { var c = S.cwOf(t), cs = TS.CW_STATUS[c.status]; cw = '<td><a href="#/cw/' + t.id + '">' + U.pill(cs.tone, cs.label) + '</a>' + (c.consolNo ? '<small>' + esc(c.consolNo) + '</small>' : '') + '</td>'; }
      else cw = '<td><span class="soft">—</span></td>';
    }
    return '<tr><td><a href="#/trip/' + t.id + '?f=money"><b>' + t.id + '</b></a><small>' + E.dateFull(E.tripDay(t)) + '</small></td><td>' + U.lane(t) + '<small>' + TS.STATUS[t.status].label + '</small></td>' +
      '<td>' + U.co(fee.payee) + '<small>提供卡车</small></td><td>' + U.co(fee.rider) + '<small>搭车 ' + fee.pallets + ' 板</small></td>' +
      '<td><span class="tag ' + (x.mode === 'pay' ? 'sun' : 'accent') + '" data-tip="' + esc(TS.SETTLE[x.mode].desc) + '">' + TS.SETTLE[x.mode].short + '</span></td>' +
      '<td class="r"><b class="num">' + E.usd(x.amount) + '</b><small>' + esc(b.formula || fee.formula) + (est ? ' · 估算' : '') + '</small></td>' +
      '<td>' + U.pill(stt.tone, stt.label) + (b.no ? '<small>' + b.no + '</small>' : '') + (notes ? '<small class="talk">' + ic('msg') + notes + ' 条备注</small>' : '') + '</td><td>' + next + '</td>' + cw + '</tr>';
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
      return '<tr><td><a href="#/trip/' + t.id + '?f=money"><b>' + t.id + '</b></a><small>' + E.dateFull(E.tripDay(t)) + ' · ' + esc(E.lane(t)) + '</small></td>' +
        '<td>' + (own ? '<span class="tag accent">' + ic('truck') + '自己的车</span>' : '<span class="tag">' + ic('users') + '搭 ' + TS.CO[t.owner].name + ' 的车</span>') + '<small>' + mine.length + ' 票 · ' + sum(mine, function (c) { return c.pallets; }) + ' 板</small></td>' +
        '<td class="r">' + (rev ? '<b class="num">' + E.usd(rev) + '</b>' : '<span class="soft">未填</span>') + '</td>' +
        '<td class="r">' + (share ? '<b class="num">' + E.usd(share) + '</b><small>' + (fee.settle === 'pay' ? '对方直接付卡车公司' : TS.CO[fee.rider].name + ' 付') + '</small>' : '<span class="soft">—</span>') + '</td>' +
        '<td class="r">' + (cost ? '<b class="num">−' + E.usd(cost) + '</b><small>' + (own ? '干线' + (t.carrier ? ' · ' + esc(t.carrier) : '') : fee && fee.settle === 'pay' ? '搭车 · 直接付卡车公司' : '搭车 · 付 ' + TS.CO[t.owner].name) + '</small>' : '<span class="soft">未填</span>') + '</td>' +
        '<td class="r">' + (gp == null ? '<span class="soft" data-tip="填了「向客户收」才算得出毛利">—</span>' : '<b class="num">' + E.usd(gp) + '</b>') + '</td></tr>';
    }).join('');
    if (!rows) return '';
    return U.panel(TS.CO[co].name + ' 内部账', '<div class="tablewrap"><table class="tbl"><thead><tr><th>车次</th><th>我方</th><th class="r">向客户收</th><th class="r">共享空间收入</th><th class="r">成本</th><th class="r">毛利（估算）</th></tr></thead><tbody>' + rows +
      '<tr class="total"><td colspan="2"><b>合计 · ' + trips.length + ' 趟</b></td><td class="r"><b class="num">' + E.usd(tot.rev) + '</b></td><td class="r"><b class="num">' + E.usd(tot.share) + '</b></td><td class="r"><b class="num">−' + E.usd(tot.cost) + '</b></td>' +
      '<td class="r">' + (tot.open ? '<span class="soft" data-tip="有车次还没填「向客户收」">—</span>' : '<b class="num">' + E.usd(tot.rev + tot.share - tot.cost) + '</b>') + '</td></tr>' +
      '<tr class="lockrow"><td colspan="5">' + other + ' 的客户报价、干线成本和利润</td><td class="r">' + U.lockcell() + '</td></tr></tbody></table></div>' +
      '<div class="a">' + U.btn('成本分摊到每行货、每个 Booking', 'go', { to: '#/alloc' }, 'small', 'layers') + '</div>' +
      '<p class="basis">' + ic('lock') + '<span>这一块只有 ' + TS.CO[co].name + ' 的运营和财务能看到。' + other + ' 登录后看到的是他们自己的内部账，看不到这里的任何一个数字；仓库和司机没有费用页面。</span></p>',
      { icon: 'lock', sub: '客户报价 · 成本 · 毛利', right: U.priv(co), cls: 'internal', id: 'ledger' });
  }
  var MODES = [['per_pallet', '按板数', '每板一个固定单价'], ['alloc', '按成本分摊', 'TMS 的做法：主车成本分摊到车上每一行货，搭车方的货分到多少就付多少'],
               ['pro_rata', '按板位分摊', '主车费用 × 占用板位 ÷ 总板位'], ['per_mile', '按板 × 里程', '板数 × 英里 × 单价']];
  function rulePanel(role) {
    var r = S.rule(), can = role.id === 'ags_fin', ex = { pallets: 3, positions: 3, capacity: 26, loaded: 20, linehaul: 1450, miles: 185, addedStops: 1 }, fee = E.shareFee(r, ex), mode = MODES.filter(function (m) { return m[0] === r.mode; })[0] || MODES[0];
    var body;
    if (can) {
      body = '<div class="fgrid">' +
        U.field('计费方式', U.seg('rule-set', 'mode', MODES, r.mode, '计费方式'), { wide: true, hint: mode[2] }) +
        U.field('每板单价 $', '<input type="number" id="rule-perPallet" min="0" step="5" data-in="rule-set" data-k="perPallet" value="' + r.perPallet + '">', { id: 'rule-perPallet', cls: r.mode === 'per_pallet' ? '' : 'dim', hint: '「按板数」时使用' }) +
        U.field('每板每英里 $', '<input type="number" id="rule-perPalletMile" min="0" step="0.01" data-in="rule-set" data-k="perPalletMile" value="' + r.perPalletMile + '">', { id: 'rule-perPalletMile', cls: r.mode === 'per_mile' ? '' : 'dim', hint: '「按板 × 里程」时使用' }) +
        U.field('额外停靠 $ / 次', '<input type="number" id="rule-extraStop" min="0" step="5" data-in="rule-set" data-k="extraStop" value="' + r.extraStop + '">', { id: 'rule-extraStop', hint: '为搭车方多停一站' }) +
        U.field('按什么板数结算', U.seg('rule-set', 'basis', [['actual', '实际装车板数'], ['planned', '计划板数']], r.basis, '结算依据'), { hint: '仓库确认装车后才有实际板数' }) + '</div>';
    } else {
      body = U.kv([['计费方式', '<b>' + mode[1] + '</b> · ' + mode[2]], r.mode === 'per_pallet' ? ['每板单价', E.usd(r.perPallet)] : r.mode === 'per_mile' ? ['每板每英里', '$' + r.perPalletMile] : null,
        ['额外停靠', E.usd(r.extraStop) + ' / 次'], ['结算依据', r.basis === 'actual' ? '实际装车板数' : '计划板数']]) +
        '<p class="soft">' + ic('lock') + ' 规则由 AGS 财务 / 管理员维护；两家运营都能看到规则，不能修改。</p>';
    }
    body += '<div class="feeline"><span>按现在的规则举例</span><b class="num">' + E.usd(fee.amount) + '</b><small>搭 3 板（车上已有 20 板）、为它多停 1 站、185 mi、主车 $1,450 的 53 尺车：' + esc(fee.formula) + '</small></div>' +
      (r.mode === 'alloc' ? '<p class="soft">' + ic('layers') + ' 每趟车具体怎么分（托盘数、体积、重量或手动），由车主方在「成本分摊」里选。<a href="#/alloc">打开成本分摊</a></p>' : '') +
      '<p class="basis">' + ic('info') + '<span>规则只影响还没出账的车次，已出的账单金额不变。申请时双方已经谈好价的（议定金额），按议定金额算，不套规则。</span></p>';
    return U.panel('结算规则', body, { icon: 'sliders', id: 'rule', sub: can ? '你可以修改' : '只读', right: '<span class="tag">' + ic('help') + '待确认</span>' });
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
    U.toast('结算规则已更新。只影响还没出账的车次。');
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
    function cell(v) { return v === 1 ? '<span class="yes">' + ic('check') + '能看</span>' : v === 0 ? '<span class="no">' + ic('lock') + '看不到</span>' : '<span class="part">' + v + '</span>'; }
    return '<div class="tablewrap"><table class="tbl matrix"><thead><tr><th>信息</th>' + cols.map(function (c) { return '<th class="' + (c[0] === me ? 'me' : '') + '">' + c[1] + (c[0] === me ? '<small>你现在的角色</small>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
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
    if (!office(role)) return '<div class="page">' + U.empty('lock', '费用页面不对仓库和司机开放', '仓库只看到本仓的装卸任务，司机只看到已确认的行程。金额、客户和账单都不会出现在这两个角色的任何页面上。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var co = role.co, mine = TS.CO[co].name, other = TS.CO[TS.other(co)].name, ags = co === 'AGS', rows = feeRows(role), tab = V.bill.tab;
    var live = rows.filter(function (x) { return x.status !== 'settled'; });
    var recv = live.filter(function (x) { return x.mode === 'bill' && x.fee.payee === co; }), pay = live.filter(function (x) { return x.mode === 'bill' && x.fee.rider === co; });
    var direct = live.filter(function (x) { return x.mode === 'pay'; }), todo = rows.filter(function (x) { return x.mine; }), done = rows.filter(function (x) { return x.status === 'settled'; });
    var list = tab === 'todo' ? todo : tab === 'settled' ? done : tab === 'all' ? rows : live;
    var swap = ags ? U.btn('切换到 SpeedX 运营看这一页', 'seat', { role: 'spx_ops', branch: S.branch(), to: '#/billing' }, 'small', 'swap')
      : U.btn('切换到 AGS 财务看这一页', 'seat', { role: 'ags_fin', branch: '', to: '#/billing' }, 'small', 'swap');

    var html = '<div class="page">' + head('dollar', '费用与账单', 'Billing', '两家之间只对「搭车费用」这一笔账：谁提供卡车，费用就归谁；BILL 和 PAY trucker 分开记。各自的客户报价、成本和利润留在自己公司里，对方在任何页面都看不到。', swap);
    html += '<div class="hero-stats flat">' +
      stat('file', E.usd(sum(recv, function (x) { return x.amount; })), 'BILL · 应收', recv.length ? recv.length + ' 趟 · ' + other + ' 付给 ' + mine : '没有未结清的', 'in') +
      stat('upload', E.usd(sum(pay, function (x) { return x.amount; })), 'BILL · 应付', pay.length ? pay.length + ' 趟 · ' + mine + ' 付给 ' + other : '没有未结清的', 'out') +
      stat('truck', E.usd(sum(direct, function (x) { return x.amount; })), 'PAY trucker', direct.length ? direct.length + ' 趟 · 搭车方直接付卡车公司' : '没有这类费用', 'sun') +
      stat('clip', todo.length, '等你处理', todo.length ? esc(todo[0].task.title) : '没有等你的账单', todo.length ? 'hot' : '') + '</div>';

    html += '<section class="panel" id="bills"><div class="panel-h"><h2><span class="tile-ic">' + ic('file') + '</span>两家之间的搭车费用<small>两家的运营和财务都能看到</small></h2><div class="panel-r">' +
      tabs('bill-tab', [['open', '未结清', live.length], ['todo', '等我处理', todo.length], ['settled', '已结算', done.length], ['all', '全部', rows.length]], tab) + '</div></div><div class="panel-b">' +
      (list.length ? '<div class="tablewrap"><table class="tbl bills"><thead><tr><th>车次</th><th>路线</th><th>费用归属方</th><th>付款方</th><th>结算方式</th><th class="r">金额</th><th>账单</th><th>下一步</th>' + (ags ? '<th>' + TS.CFG.erp + ' ' + ic('lock') + '</th>' : '') + '</tr></thead><tbody>' +
        list.map(function (x) { return feeRow(x, role, ags); }).join('') + '</tbody></table></div>'
        : note(tab === 'todo' ? 'ok' : '', tab === 'todo' ? 'okc' : 'info', tab === 'todo' ? '<b>没有等你处理的账单。</b>' : tab === 'settled' ? '还没有结清的账单。' : '这里没有搭车费用。有搭车方的车次才会产生两家之间的费用。')) +
      '<p class="basis">' + ic('info') + '<span><b>费用归属方</b>是账单归哪家公司（提供卡车的一方）；<b>财务操作人员</b>是实际点「出账、确认、结算」的人，两者分开记录，在每张账单上都能看到是谁、什么时候操作的。' +
      '<b>BILL</b>：车主方开账单，搭车方确认后结算。<b>PAY trucker</b>：搭车方按分摊金额直接付卡车公司，这里只记录分摊，不走两家之间的账单。</span></p></div></section>';

    html += ledger(role);
    html += '<div class="cols2 rules">' + rulePanel(role) +
      U.panel('谁能看到什么', matrix(role) + '<div class="a">' + swap + (ags && role.kind !== 'fin' ? U.btn('切换到 AGS 财务', 'seat', { role: 'ags_fin', branch: '', to: '#/billing' }, 'small ghost', 'swap') : '') +
        U.btn('切换到仓库试试', 'seat', { role: ags ? 'ags_wh' : 'spx_wh', branch: S.branch(), to: '#/billing' }, 'small ghost', 'swap') + '</div>', { icon: 'eye', id: 'matrix', sub: '切换角色可以逐项验证' }) + '</div>';
    html += U.panel('还需要业务确认的规则', '<ol class="openq">' + P.openRules().map(function (q) { return '<li><b>' + esc(q[0]) + '</b><span>演示里先这样处理：' + esc(q[1]) + '</span></li>'; }).join('') + '</ol>',
      { icon: 'help', id: 'openq', sub: '确认后只改配置，不改流程', cls: 'quiet' });
    return html + '</div>';
  };

  /* ============================================ Push to CargoWise (AGS offices only) */
  function agsOnly(role) {
    return '<div class="page">' + U.empty('lock', TS.CFG.erp + ' 文件是 AGS 的内部功能', 'Consol、Shipment、Charge code 和金额只有 AGS 的运营和财务能看到。SpeedX、仓库和司机的页面上没有这个入口。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
  }
  function structure() {
    function box(en, cn, where, cls) { return '<div class="mbox ' + (cls || '') + '"><b>' + en + '</b><span>' + cn + '</span><small>' + where + '</small></div>'; }
    return '<div class="model"><div class="mrow">' + box('Consol', '一趟车', '一个 Consol 号', 'hot') + box('Shipment', 'AGS 的一条订单（Booking）', '订单分几段，也是同一个 Shipment 号', 'hot') +
      box('Leg', '一段路', '站到站：ETD、ETA、里程') + box('Charges', '费用', 'Charge code · 收 / 付 · 组织代码 · 金额') + '</div></div>';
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
    var html = '<div class="page">' + head('upload', 'Push to ' + TS.CFG.erp, '开文件', '车次确认后，把它推送到 ' + TS.CFG.erp + ' 开文件。结构和 ' + TS.CFG.erp + ' 一样：一趟车是一个 Consol，AGS 的每条订单是一个 Shipment，每一段路是一个 Leg；费用挂在 Shipment 上（向客户收）或 Consol 上（干线、和 SpeedX 的结算）。') +
      structure() +
      '<div class="tabbar">' + tabs('cw-tab', [['todo', '待推送', all.filter(function (x) { return inTab(x, 'todo'); }).length], ['pushed', 'Pushed', all.filter(function (x) { return inTab(x, 'pushed'); }).length],
        ['completed', 'Completed', all.filter(function (x) { return inTab(x, 'completed'); }).length], ['all', '全部', all.length]], tab) + '<span class="sp"></span>' + U.priv('AGS') + '</div>';
    if (!list.length) html += U.empty('upload', tab === 'todo' ? '没有等着推送的车次' : '这里没有车次', tab === 'todo' ? '车次确认后会出现在这里。' : '', '');
    else {
      html += '<div class="tablewrap card"><table class="tbl"><thead><tr><th>车次 Load</th><th>路线</th><th>Consol #</th><th>Shipments</th><th>Legs</th><th class="r">应收 AR</th><th class="r">应付 AP</th><th>状态</th><th></th></tr></thead><tbody>' + list.map(function (x) {
        var t = x.trip, cw = x.cw, st = TS.CW_STATUS[cw.status], tt = totals(norm(cw.lines)), nos = cw.shipments.filter(function (s) { return s.no; }).map(function (s) { return s.no; });
        return '<tr><td><a href="#/cw/' + t.id + '"><b>' + t.id + '</b></a><small>' + E.dateFull(E.tripDay(t)) + ' · ' + TS.CO[t.owner].name + ' 的车</small></td><td>' + U.lane(t) + '<small>' + TS.STATUS[t.status].label + '</small></td>' +
          '<td>' + (cw.consolNo ? '<b>' + esc(cw.consolNo) + '</b>' : '<span class="soft">推送后生成</span>') + '</td>' +
          '<td>' + cw.shipments.length + ' 个' + (nos.length ? '<small>' + esc(nos.slice(0, 2).join('、')) + (nos.length > 2 ? ' 等' : '') + '</small>' : '') + '</td><td>' + (t.stops.length - 1) + ' 段</td>' +
          '<td class="r"><b class="num">' + E.usd(tt.rev) + '</b></td><td class="r"><b class="num">' + E.usd(tt.cost) + '</b><small>' + cw.lines.length + ' 条费用</small></td>' +
          '<td>' + U.pill(st.tone, st.label, 'upload') + (x.miss.length && cw.status !== 'completed' ? '<small class="warn-t">还差 ' + x.miss.length + ' 项</small>' : cw.pushedAt != null ? '<small>' + E.dt(cw.pushedAt) + '</small>' : '') + '</td>' +
          '<td class="r">' + U.btn(cw.status === 'none' ? '填写并推送' : cw.status === 'stale' ? '重新推送' : '打开', 'go', { to: '#/cw/' + t.id }, cw.status === 'none' || cw.status === 'stale' ? 'small primary' : 'small', 'right') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    return html + '<p class="basis foot">' + ic('info') + '<span>演示不会真的连接 ' + TS.CFG.erp + '：点「Push」只模拟返回 Consol 号和 Shipment 号。Charge code、组织代码是示例值。</span></p></div>';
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
    if (!trip) return '<div class="page">' + U.empty('truck', '找不到车次 ' + esc(id), '演示数据重置后，新建的车次会被清掉。', U.btn('返回', 'go', { to: '#/cw' }, 'primary')) + '</div>';
    if (!S.can(role.id, 'cw', trip)) {
      return '<div class="page">' + U.empty('info', '这趟车现在不能推送', !S.canSee(role.id, trip) ? '这趟车不经过你所在的站。' : !running(trip) ? '车次确认后才能推送 ' + erp + '。' : '这趟车上没有 AGS 的货，也不是 AGS 的车。',
        U.btn('返回', 'go', { to: '#/cw' }, 'primary')) + '</div>';
    }
    if (!V.cw || V.cw.trip !== id) V.cw = draftOf(trip);
    var d = V.cw, cw = S.cwOf(trip), st = TS.CW_STATUS[cw.status], done = cw.status === 'completed', lines = norm(d.lines);
    var view = Object.assign({}, cw, { branch: d.branch, dept: d.dept, note: d.note, lines: lines }), miss = S.cwMissing(view), tt = totals(lines);
    var dirty = JSON.stringify([cw.branch || '', cw.dept || '', cw.note || '', norm(cw.lines)]) !== JSON.stringify([d.branch, d.dept, d.note, lines]);
    var dis = done ? ' disabled' : '', carrier = TS.CARRIERS[trip.carrier] || '', day = E.tripDay(trip);
    var shOpts = [['', 'Consol · 整趟车']].concat(cw.shipments.map(function (x) { return [x.booking, 'Shipment · ' + shLabel(x)]; }));
    var orgOpts = [['', '选择对象']].concat(TS.CW_ORGS.map(function (o) { return [o.code, o.code + ' · ' + o.name]; }));
    var codeOpts = [['', '选择']].concat(TS.CW_CODES.map(function (c) { return [c.code, c.code + ' · ' + c.name]; }));

    var html = '<div class="page">' + head('upload', 'Push to ' + erp + ' · ' + trip.id, U.pill(st.tone, st.label, 'upload'),
      U.lane(trip) + ' · ' + E.dateFull(day) + ' · ' + TS.CO[trip.owner].name + ' 的车' + (trip.carrier ? ' · ' + esc(trip.carrier) : '') + '。填好分部、部门和费用，点一下就在 ' + erp + ' 里开好文件。',
      U.priv('AGS') + U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small', 'truck'), '<a class="back" href="#/cw">' + ic('left') + '返回 ' + erp + ' 列表</a>');

    /* Consol */
    html += U.panel('Consol · 这趟车', U.kv([
      ['Consol #', cw.consolNo ? '<b class="cw-no">' + esc(cw.consolNo) + '</b>' : '<span class="soft">推送后由 ' + erp + ' 生成</span>'],
      ['Load', '<a href="#/trip/' + trip.id + '"><b>' + trip.id + '</b></a> · ' + esc(E.routeText(trip))],
      ['承运商 Carrier', esc(trip.carrier || '—') + (carrier ? ' · <b>' + carrier + '</b>' : '')],
      ['车型 · 司机', E.veh(trip).name + (trip.driver ? ' · ' + esc(trip.driver) : '') + (trip.truckNo ? ' · ' + esc(trip.truckNo) : '')]
    ]) + '<div class="fgrid">' +
      U.field('分部 Branch', '<select id="cw-branch" data-in="cw-set" data-k="branch"' + dis + '>' + U.opts([['', '选择分部']].concat(TS.BRANCH_ORDER.map(function (b) { return [b, b + ' · ' + TS.BRANCHES[b].name]; })), d.branch) + '</select>', { id: 'cw-branch' }) +
      U.field('部门 Department', '<select id="cw-dept" data-in="cw-set" data-k="dept"' + dis + '>' + U.opts([['', '选择部门']].concat(TS.CW_DEPTS.map(function (x) { return [x, x]; })), d.dept) + '</select>', { id: 'cw-dept' }) +
      U.field('文件备注', '<input type="text" id="cw-note" data-in="cw-set" data-k="note" value="' + esc(d.note) + '" placeholder="写给看这个文件的同事"' + dis + '>', { id: 'cw-note', wide: true }) + '</div>',
      { icon: 'truck', sub: '一趟车 = 一个 Consol' });

    /* Legs */
    html += U.panel('Legs · 运输段', '<div class="tablewrap"><table class="tbl"><thead><tr><th>#</th><th>从</th><th>到</th><th>离开</th><th>到达</th><th class="r">里程</th><th>状态</th></tr></thead><tbody>' + legRows(trip) + '</tbody></table></div>',
      { icon: 'route', sub: (trip.stops.length - 1) + ' 段 · 跟着车次的路线走，不用手填' });

    /* Shipments */
    html += U.panel('Shipments · AGS 的订单', cw.shipments.length ? '<div class="tablewrap"><table class="tbl"><thead><tr><th>Shipment #</th><th>Booking #</th><th>运单号 · 客户</th><th class="r">板数</th><th>从 → 到</th><th>走哪几段</th><th class="r">这一票应收</th></tr></thead><tbody>' +
      cw.shipments.map(function (x) {
        var b = S.booking(x.booking), legs = b ? S.bookingLinks(b).length : 1, ar = sum(lines.filter(function (l) { return l.sh === x.booking && l.kind === 'rev'; }), function (l) { return l.amount; });
        return '<tr><td>' + (x.no ? '<b>' + esc(x.no) + '</b>' : '<span class="soft">推送后生成</span>') + (legs > 1 ? '<small>分 ' + legs + ' 段 · 同一个号</small>' : '') + '</td>' +
          '<td>' + (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '" data-tip="查看订单">' + b.id + '</button>' : '<span class="soft">—</span>') + '</td>' +
          '<td><b>' + esc(x.ref || '未填运单号') + '</b><small>' + esc(x.client || '未填客户') + '</small></td><td class="r"><b>' + x.pallets + '</b><small>' + E.num(x.weight) + ' lbs</small></td>' +
          '<td>' + U.od(x) + '</td><td>' + (legsOf(trip, x) || '<span class="soft">—</span>') + '</td><td class="r">' + (ar ? '<b class="num">' + E.usd(ar) + '</b>' : '<span class="soft">没有</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="tbl-foot">Booking 号从收单一直跟到这里：一条订单分几段、搭几趟车，在每个 Consol 上都是同一个 Shipment 号，方便对账。</p>'
      : note('', 'info', '这趟车上没有 AGS 的订单，只记 Consol 级的费用。'), { icon: 'inbox', sub: cw.shipments.length + ' 个 · 一条订单 = 一个 Shipment' });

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
    html += U.panel('Charges · 费用', (rows ? '<div class="tablewrap"><table class="tbl chg"><thead><tr><th>挂在哪</th><th>Charge code</th><th>说明</th><th>收 / 付</th><th>对象 · 组织代码</th><th>金额 $</th><th>备注</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : note('warn', 'alert', '还没有费用。至少要有一条才能推送。')) +
      (done ? '' : '<div class="addrow">' + U.btn('加一行费用', 'cw-line', { op: 'add' }, 'small', 'plus') + U.btn('恢复系统建议的费用', 'cw-line', { op: 'reset' }, 'small ghost', 'reset') + '</div>') +
      '<div class="money"><div class="row"><span>应收 AR（向客户、向 SpeedX 收）</span><b class="num">' + E.usd(tt.rev) + '</b></div><div class="row"><span>应付 AP（付卡车公司、付 SpeedX）</span><b class="num">−' + E.usd(tt.cost) + '</b></div>' +
      '<div class="row total"><span>这个文件的毛利</span><b class="num">' + E.usd(tt.gp) + '</b></div></div>' +
      '<p class="basis">' + ic('info') + '<span>系统已经按舱单和结算规则填好：每票「向客户收」挂在它的 Shipment 上，干线和与 SpeedX 的结算挂在 Consol 上。BILL 和 PAY trucker 分开：PAY trucker 的那部分不进两家之间的账单，在备注里写明。可以改、可以加行。</span></p>',
      { icon: 'dollar', sub: d.lines.length + ' 条 · 每条有 Charge code、对象和备注' });

    /* the push itself: a bar that stays at the bottom of the window, so it is one click away while the charges are being filled */
    var say = done ? '<span class="okk">' + ic('okc') + '已标记 Completed，这个文件不再推送，内容只读</span>'
      : miss.length ? '<span class="warn-t">' + ic('alert') + '<b>还差 ' + miss.length + ' 项才能推送：</b>' + esc(miss.slice(0, 3).join('、')) + (miss.length > 3 ? ' 等' : '') + '</span>'
      : '<span class="okk">' + ic('okc') + (cw.status === 'pushed' && !dirty ? '<b>已经在 ' + erp + ' 里。</b>内容有改动时可以重新推送' : '<b>信息齐了，可以推送</b>') + '</span>';
    var push = '<div class="formbar cwbar"><div class="cw-top">' + U.pill(st.tone, st.label, 'upload') + (cw.consolNo ? '<b class="cw-no">' + esc(cw.consolNo) + '</b>' : '') + (dirty ? '<span class="tag warn">有改动没保存</span>' : '') + '</div>' +
      '<div class="cw-say">' + say + '</div><span class="sp"></span>';
    if (!done) {
      var label = cw.status === 'none' ? 'Push to ' + erp + ' 开文件' : cw.status === 'pushed' && !dirty ? '重新推送' : '推送更新到 ' + erp;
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
    html += '<div class="cols2">' + U.panel('文件结构预览', tree + '<p class="basis">' + ic('info') + '<span>演示：不会真的连接 ' + erp + '，只模拟返回文件号。正式系统由服务端调用 ' + erp + ' 接口。</span></p>',
        { icon: 'layers', id: 'cw-tree', sub: '推送过去的内容：Consol → Legs / Shipments → Charges' }) +
      U.panel('推送记录', log.length ? '<ol class="hist">' + log.map(function (x) { return '<li><time>' + E.dt(x.at) + '</time><span><b>' + esc(x.by) + '</b> ' + esc(x.text) + '</span></li>'; }).join('') + '</ol>' : '<p class="soft">还没有推送过。</p>', { icon: 'clock' }) +
      '</div>' + P.allocPanel(trip, role) + push + '</div>';
    return html;
  };

  /* ============================== 成本分摊: the truck → every line of freight → bookings */
  function allocCan(trip, role) { return !!trip && office(role) && trip.status !== 'canceled' && S.canSee(role.id, trip) && involved(trip, role.co); }
  function allocFlow() {
    function box(n, t, x) { return '<div class="abox"><span class="stepno">' + n + '</span><b>' + t + '</b><small>' + x + '</small></div>'; }
    return '<div class="allocflow">' + box(1, '一辆车的成本', '自己的车：干线费用；搭车：搭车费用') + ic('right') + box(2, '分摊到每一行货', '货物行 Line · 带件数，细到包裹') + ic('right') +
      box(3, '按 Booking 汇总', '一条订单的成本 = 它每行货之和') + '</div>';
  }
  /* the allocation of one trip as the viewer's company sees it; '' when there is nothing to spread */
  P.allocPanel = function (trip, role) {
    if (!allocCan(trip, role)) return '';
    var co = role.co, a = S.allocView(trip, co), mine = TS.CO[co].name, other = TS.CO[TS.other(co)].name, manual = a.basis === 'manual';
    if (!a.rows.length) return '';
    var tot = { p: 0, w: 0, v: 0, n: 0 };
    var body = allocFlow() + '<div class="allocbar"><div class="fee-main"><span>要分摊的成本</span><b class="num">' + (a.cost ? E.usd(a.cost) : '未填') + '</b><small>' +
      (a.own ? '干线费用' + (trip.carrier ? ' · 付给 ' + esc(trip.carrier) : '') : '搭 ' + other + ' 的车' + (a.fee ? ' · ' + TS.SETTLE[a.fee.settle].short : '')) + '</small></div>' +
      '<div class="field"><label>分摊依据</label><span class="seg" role="group" aria-label="分摊依据">' + E.ALLOC.map(function (x) {
        return '<button type="button" data-act="alloc-basis" data-trip="' + trip.id + '" data-v="' + x[0] + '" class="' + (a.basis === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</span><small>' + (manual ? '在下面每一行填百分比，合计要等于 100%。' : '按每行货的' + { pallets: '托盘数', volume: '体积', weight: '重量' }[a.basis] + '占全部货的比例来分。') + '</small></div></div>';
    if (!a.cost) body += note('warn', 'alert', a.own ? '<b>这趟车还没填干线费用。</b>在车次里填上，成本才能分下去。' : '这趟车还没有搭车费用。');
    var rows = a.rows.map(function (r) {
      var c = S.cargoView(role.id, r.c, trip), ownLine = r.c.owner === co, b = ownLine && r.c.booking ? S.booking(r.c.booking) : null, w = Number(r.c.weight) || 0, v = E.cube(r.c);
      tot.p += E.loaded(r.c); tot.w += w; tot.v += v; tot.n += r.pcs;
      return '<tr class="' + (ownLine ? '' : 'guest') + '"><td>' + (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '" data-tip="查看订单">' + b.id + '</button>' : U.co(r.c.owner)) + '</td>' +
        '<td><b>' + esc(c.ref || '未填运单号') + '</b><small>' + esc(c.desc || '货物') + (ownLine ? '' : ' · 搭车') + '</small></td>' +
        '<td class="r' + (a.basis === 'pallets' ? ' me' : '') + '">' + E.loaded(r.c) + '</td><td class="r' + (a.basis === 'weight' ? ' me' : '') + '">' + E.num(w) + '</td><td class="r' + (a.basis === 'volume' ? ' me' : '') + '">' + E.num(v) + '</td><td class="r">' + E.num(r.pcs) + '</td>' +
        '<td class="pct' + (manual ? ' me' : '') + '">' + (manual ? '<input type="number" class="amt" id="alloc-' + trip.id + '-' + r.c.id + '" min="0" max="100" step="0.1" value="' + r.qty + '" data-in="alloc-pct" data-trip="' + trip.id + '" data-cargo="' + r.c.id + '" aria-label="' + esc(c.ref || '这行货') + ' 的百分比"> %'
          : '<span class="bar"><i style="width:' + Math.min(100, r.pct).toFixed(1) + '%"></i></span><b class="num">' + r.pct.toFixed(1) + '%</b>') + '</td>' +
        '<td class="r"><b class="num">' + E.usd(r.cost) + '</b></td><td class="r"><span class="num">' + (r.pcs && a.cost ? '$' + r.each.toFixed(2) : '—') + '</span></td></tr>';
    }).join('');
    body += '<h4 class="sect">' + ic('list') + '第 2 步 · 分摊到每一行货</h4><div class="tablewrap"><table class="tbl alloc"><thead><tr><th>Booking #</th><th>货物行 Line</th><th class="r' + (a.basis === 'pallets' ? ' me' : '') + '">板数</th>' +
      '<th class="r' + (a.basis === 'weight' ? ' me' : '') + '">重量 lbs</th><th class="r' + (a.basis === 'volume' ? ' me' : '') + '">体积 ft³</th><th class="r">件数</th><th class="' + (manual ? 'me' : '') + '">占比</th><th class="r">分到的成本</th><th class="r">每件</th></tr></thead><tbody>' + rows +
      '<tr class="total"><td colspan="2"><b>合计 · ' + a.rows.length + ' 行货</b></td><td class="r"><b>' + tot.p + '</b></td><td class="r"><b>' + E.num(tot.w) + '</b></td><td class="r"><b>' + E.num(tot.v) + '</b></td><td class="r"><b>' + E.num(tot.n) + '</b></td>' +
      '<td class="pct"><b class="num">' + a.pct.toFixed(1) + '%</b></td><td class="r"><b class="num">' + E.usd(a.given) + '</b></td><td></td></tr></tbody></table></div>';
    if (manual && Math.abs(a.pct - 100) > 0.05) {
      body += note('warn', 'alert', '<b>手动分配合计 ' + a.pct.toFixed(1) + '%。</b>' + (a.left > 0 ? '还有 ' + E.usd(a.left) + ' 没有分出去。' : '比要分摊的成本多分了 ' + E.usd(-a.left) + '。') + '调到 100% 才算分完。');
    }
    /* booking by booking */
    var gc = 0, gp = 0;
    a.rows.forEach(function (r) { if (r.c.owner !== co) { gc += r.cost; gp += r.pct; } });
    var brows = a.bookings.map(function (g) {
      var ownB = g.owner === co, b = ownB && g.booking ? S.booking(g.booking) : null, legs = b ? S.bookingLinks(b).length : 1;
      return '<tr class="' + (ownB ? '' : 'guest') + '"><td>' + (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '" data-tip="查看订单">' + b.id + '</button>' : U.co(g.owner)) + (legs > 1 ? '<small>分 ' + legs + ' 段 · 这里是这一段</small>' : '') + '</td>' +
        '<td>' + (ownB ? '<b>' + esc(g.ref || '未填运单号') + '</b>' : '<span class="soft">搭车的货</span>') + '</td><td class="r">' + g.lines + '</td><td class="r">' + g.pallets + '</td><td class="r">' + E.num(g.pcs) + '</td>' +
        '<td class="r"><b class="num">' + E.usd(g.cost) + '</b></td><td class="r">' + (ownB ? (g.bill ? '<span class="num">' + E.usd(g.bill) + '</span>' : '<span class="soft">未填</span>') : '<span class="soft">—</span>') + '</td>' +
        '<td class="r">' + (ownB && g.bill ? '<b class="num">' + E.usd(g.bill - g.cost) + '</b>' : '<span class="soft">—</span>') + '</td></tr>';
    }).join('');
    body += '<h4 class="sect">' + ic('inbox') + '第 3 步 · 按 Booking 汇总</h4><div class="tablewrap"><table class="tbl alloc"><thead><tr><th>Booking #</th><th>运单号</th><th class="r">货物行</th><th class="r">板数</th><th class="r">件数</th><th class="r">这趟车的成本</th><th class="r">向客户收</th><th class="r">差额</th></tr></thead><tbody>' +
      brows + '</tbody></table></div>';
    if (a.own && gc) {
      body += note('sun', 'users', '<b>' + other + ' 搭车的货分到 ' + E.usd(gc) + '（' + gp.toFixed(1) + '%）。</b>' + (a.fee ? '按现在的结算规则向 ' + other + ' 收 ' + E.usd(a.fee.amount) + '（' + esc(a.fee.formula) + ' · ' + TS.SETTLE[a.fee.settle].short + '）。' : '') +
        (S.rule().mode === 'alloc' ? '结算规则是「按成本分摊」，搭车费用就是分到的这部分成本' + (a.fee && a.fee.extra ? '，另加额外停靠费' : '') + '。'
          : '想让搭车费用直接等于分到的成本，AGS 财务在「费用与账单 → 结算规则」里选「按成本分摊」。'));
    }
    body += '<p class="basis">' + ic('info') + '<span>成本先分到每一行货，再按 Booking 加起来；换一个依据，所有数字一起重算，合计不变。件数是示例值：正式系统里 SpeedX 按包裹维度传入，AGS 的订单也带上件数明细。这一块只有 ' + mine + ' 能看到。</span></p>';
    return U.panel('成本分摊', body, { icon: 'layers', id: 'alloc', sub: '车 → 货物行 → Booking', right: U.priv(co), cls: 'internal' });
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
    if (!office(role)) return '<div class="page">' + U.empty('lock', '成本分摊不对仓库和司机开放', '成本、客户和金额都不会出现在仓库和司机的任何页面上。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var co = role.co, trips = allocTrips(role), trip = id ? S.trip(id) : null;
    if (trip && trips.indexOf(trip) < 0) trip = null;
    if (!trip) trip = trips.filter(function (t) { return t.owner === co && E.riders(t).length; })[0] || trips[0] || null;
    var html = '<div class="page">' + head('layers', '成本分摊', 'Cost allocation', '一辆车的成本先分到车上的每一行货，再按 Booking 汇总。分摊依据可以选托盘数、体积、重量，或者手动分配。' + TS.CO[co].name + ' 只看到自己的分摊，对方看不到。');
    if (!trip) return html + U.empty('layers', '还没有可以分摊的车次', '填了干线费用的车次，或者有搭车费用的车次，会出现在这里。', '') + '</div>';
    html += '<div class="tabbar"><div class="field inline"><label for="alloc-trip">选一趟车</label><select id="alloc-trip" data-in="alloc-trip">' + U.opts(trips.map(function (t) {
      return [t.id, t.id + ' · ' + E.lane(t) + ' · ' + E.md(E.tripDay(t)) + ' · ' + (t.owner === co ? '自己的车' + (E.riders(t).length ? '（有搭车）' : '') : '搭 ' + TS.CO[t.owner].name + ' 的车')];
    }), trip.id) + '</select></div><span class="sp"></span>' + U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small', 'truck') +
      (S.can(role.id, 'cw', trip) ? U.btn('Push to ' + TS.CFG.erp, 'go', { to: '#/cw/' + trip.id }, 'small', 'upload') : '') + '</div>';
    html += P.allocPanel(trip, role);
    html += U.panel('所有车次', '<div class="tablewrap"><table class="tbl"><thead><tr><th>车次</th><th>路线</th><th>我方</th><th class="r">要分摊的成本</th><th>分摊依据</th><th class="r">货物行</th><th class="r">Booking</th><th></th></tr></thead><tbody>' + trips.map(function (t) {
      var a = S.allocView(t, co), own = t.owner === co;
      return '<tr class="' + (t === trip ? 'hl' : '') + '"><td><a href="#/alloc/' + t.id + '"><b>' + t.id + '</b></a><small>' + E.dateFull(E.tripDay(t)) + '</small></td><td>' + U.lane(t) + '<small>' + TS.STATUS[t.status].label + '</small></td>' +
        '<td>' + (own ? '<span class="tag accent">' + ic('truck') + '自己的车</span>' : '<span class="tag">' + ic('users') + '搭 ' + TS.CO[t.owner].name + ' 的车</span>') + '</td><td class="r"><b class="num">' + E.usd(a.cost) + '</b></td>' +
        '<td>' + E.allocName(a.basis) + '</td><td class="r">' + a.rows.length + '</td><td class="r">' + a.bookings.length + '</td>' +
        '<td class="r">' + (t === trip ? '<span class="soft">正在看</span>' : U.btn('查看', 'go', { to: '#/alloc/' + t.id }, 'small', 'right')) + '</td></tr>';
    }).join('') + '</tbody></table></div>', { icon: 'truck', sub: trips.length + ' 趟', id: 'alloc-list' });
    return html + '</div>';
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
    if (op === 'reset') U.toast('已恢复为系统按舱单和结算规则建议的费用。');
  };
  function saveDraft(id) {
    var d = V.cw, trip = S.trip(id);
    if (!d || d.trip !== id || !trip || !S.can(S.role().id, 'cw', trip) || S.cwOf(trip).status === 'completed') return null;
    return S.cwSave(id, { branch: d.branch, dept: d.dept, note: String(d.note || '').trim(), lines: norm(d.lines) });
  }
  A['cw-save'] = function (el) {
    var id = el.getAttribute('data-trip'), cw = saveDraft(id);
    V.cw = null; TS.app.render();
    if (cw) U.toast(cw.status === 'stale' ? '已保存。文件内容和 ' + TS.CFG.erp + ' 里的不一样了，记得重新推送。' : '已保存，还没有推送。', cw.status === 'stale' ? { tone: 'warn' } : {});
  };
  A['cw-push'] = function (el) {
    var id = el.getAttribute('data-trip');
    if (!saveDraft(id)) { V.cw = null; TS.app.render(); return; }
    var r = S.cwPush(id);
    V.cw = null; TS.app.render();
    if (!r.ok) { U.toast('还差 ' + r.missing.length + ' 项没填，暂时不能推送：' + r.missing.slice(0, 2).join('、') + (r.missing.length > 2 ? ' 等' : '') + '。', { tone: 'warn' }); return; }
    U.toast((r.first ? '已在 ' + TS.CFG.erp + ' 开好文件：' : '已更新 ' + TS.CFG.erp + ' 文件：') + 'Consol ' + r.consolNo + (r.shipments.length ? ' · Shipment ' + r.shipments.join('、') : '') + '。');
  };
  A['cw-complete'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id);
    if (!trip || !S.can(S.role().id, 'cw', trip) || S.cwOf(trip).status !== 'pushed') { TS.app.render(); return; }
    S.cwComplete(id);
    V.cw = null; TS.app.render();
    U.toast(id + ' 的 ' + TS.CFG.erp + ' 文件已标记 Completed。');
  };
})(typeof window !== 'undefined' ? window : globalThis);
