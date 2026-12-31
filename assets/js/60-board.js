/* What an operator uses all day, one small page per step. 首页: how all orders stand, what is waiting for you, and the
   next trucks. ① Inbound Order: every order of both companies (65-bookings.js); here is the box that reads a pasted
   message into one. ② 配车: the company's orders without a truck, next to the best truck for each; and the requests to
   share. ③ 车次: the trucks. (④ 结算 is in 64-money.js.) */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  var CLOSED = { done: 1, canceled: 1 };

  /* the company's own orders that have no truck yet: what has to be answered first, then by when the freight is ready */
  P.todoBookings = function (role) {
    if (role.kind !== 'ops') return [];
    var rank = { changes: 0, open: 1, requested: 2 };
    function when(b) { return b.readyAt != null ? b.readyAt : (b.day || 0) * 1440; }
    return S.get().bookings.filter(function (b) { return b.co === role.co; }).map(function (b) { return { b: b, st: S.bookingState(b) }; })
      .filter(function (x) { return x.st.status in rank; }).sort(function (a, c) { return (rank[a.st.status] - rank[c.st.status]) || (when(a.b) - when(c.b)); });
  };
  /* how much is waiting at each step, for the navigation */
  P.counts = function (role) {
    var tasks = S.tasksFor(role.id, 'open'), n = {};
    function count(types) { return tasks.filter(function (t) { return types.indexOf(t.type) >= 0; }).length; }
    n.task = tasks.length;
    n.dock = count(S.DOCK);
    n.req = count(['approve_request', 'revise_request']);
    n.bill = count(['issue_bill', 'confirm_bill', 'settle_bill']);
    n.cw = count(['cw_push']);
    n.money = n.bill + n.cw;
    n.pool = P.todoBookings(role).filter(function (x) { return x.st.status === 'open'; }).length;
    n.plan = n.pool + n.req;
    n.trips = S.visibleTrips(role.id).filter(function (t) { return !CLOSED[t.status]; }).length;
    return n;
  };
  P.tabs = function (list, cur) {
    return '<nav class="tabs">' + list.filter(Boolean).map(function (t) {
      return '<a href="' + t[1] + '" class="' + (t[0] === cur ? 'on' : '') + '"' + (t[0] === cur ? ' aria-current="page"' : '') + '>' + t[2] + (t[3] ? '<i>' + t[3] + '</i>' : '') + '</a>';
    }).join('') + '</nav>';
  };
  function page(cls, title, right, tip) {
    return '<div class="page ' + cls + '"><header class="pagehead"><h1>' + title + (tip ? ' ' + U.q(tip) : '') + '</h1>' + (right ? '<div class="a">' + right + '</div>' : '') + '</header>';
  }
  P.pageHead = page;
  function block(title, n, body, right) {
    return '<section class="block"><h2>' + title + (n != null ? '<i class="cnt">' + n + '</i>' : '') + (right ? '<span class="sp"></span>' + right : '') + '</h2>' + body + '</section>';
  }
  function quiet(text) { return '<p class="quietline">' + ic('okc') + text + '</p>'; }

  /* ================================================================== 首页 */
  P.turnRow = function (t, o) {
    var trip = S.trip(t.trip), d = E.due(t.due, S.now()), mine = S.mine(t);
    return '<div class="row' + (mine ? ' mine' : '') + '"><span class="tile-ic ' + (mine ? 'sun' : '') + '">' + ic(U.taskIcon(t)) + '</span><div class="g"><b>' + esc(t.title) + '</b>' +
      '<small><a href="#/trip/' + t.trip + '">' + t.trip + '</a><span>' + esc(E.lane(trip)) + '</span>' + (mine ? '' : '<span>' + TS.ROLES[t.role].label + '</span>') + '<span class="' + (d.late ? 'late' : '') + '">' + (d.late ? d.text : '截止 ' + E.dt(t.due)) + '</span></small></div>' +
      '<div class="a">' + (mine ? U.taskActs(t) : o && o.nudge ? U.btn('提醒', 'nudge', { task: t.id }, 'small', 'bell') : '') + '</div></div>';
  };
  /* what still fits, while freight can still go on; afterwards, what is on the truck */
  function room(t, lp) {
    if (['draft', 'ready', 'open', 'pending'].indexOf(t.status) >= 0) return lp.free > 0 ? '还能放 ' + lp.free + ' 板' : '已装满';
    return E.cargoOf(t).reduce(function (n, c) { return n + E.loaded(c); }, 0) + ' 板';
  }
  /* one truck, one line: where it goes, how it stands, who has the next move */
  P.tripRow = function (t) {
    var n = S.nextStep(t), mine = S.mine(n), lp = E.loadPlan(t), late = t.delayMin && t.status !== 'done';
    return '<a class="row trip" href="#/trip/' + t.id + '"><span class="when"><b>' + E.hm(t.stops[0].arrive) + '</b><small>' + E.dayName(E.tripDay(t)) + '</small></span>' +
      '<div class="g"><b>' + U.lane(t) + '</b><small><span>' + t.id + '</span>' + U.co(t.owner) + '<span>' + room(t, lp) + '</span></small></div>' +
      '<span class="st">' + U.status(t) + (late ? '<small class="late">晚 ' + E.dur(t.delayMin) + '</small>' : S.openExceptions(t).length ? '<small class="late">有异常</small>' : '') + '</span>' +
      '<span class="nx' + (mine ? ' mine' : '') + '">' + (n ? (mine ? '轮到你' : '等 ' + TS.ROLES[n.role].label) : '') + '</span>' + ic('chevron') + '</a>';
  };
  P.home = function () {
    var role = S.role();
    if (role.kind !== 'ops') return P.inbound();
    var tasks = S.tasksFor(role.id), all = '全部 ' + ic('chevron');
    var next = S.visibleTrips(role.id).filter(function (t) { return !CLOSED[t.status]; }).sort(function (x, y) { return x.stops[0].arrive - y.stops[0].arrive; });
    return page('home', E.dateFull(0), U.btn('新建订单', 'bk-new', {}, '', 'plus') + U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'truck')) +
      block('所有订单', null, P.orderTiles(null), '<a href="#/inbound">' + all + '</a>') +
      block('轮到你', tasks.length, tasks.length ? '<div class="rows">' + tasks.slice(0, 3).map(P.turnRow).join('') + '</div>' : quiet('都处理完了'), tasks.length > 3 ? '<a href="#/tasks">' + all + '</a>' : '') +
      block('进行中的车', null, next.length ? '<div class="rows">' + next.slice(0, 4).map(P.tripRow).join('') + '</div>' : quiet('现在没有车'), '<a href="#/trips">' + all + '</a>') + '</div>';
  };

  /* ================================================ a pasted message → an order */
  function samples(role) {
    var en = !!TS.I18N && TS.I18N.lang === 'en';                       // a message is read as it was written, so it has an English text of its own
    return TS.SAMPLES.filter(function (x) { return x.co === role.co; }).map(function (x) { return ((en && x.en) || x.raw).replace('{d0}', E.md(0)).replace('{d1}', E.md(1)); });
  }
  /* what was read, with the answers the person has clicked laid over it */
  P.aiRead = function () {
    if (!V.ai.res || !V.ai.res.p) return null;
    var p = JSON.parse(JSON.stringify(V.ai.res.p)), pk = V.ai.pick;
    function found(k) { p.missing = p.missing.filter(function (x) { return x !== k; }); }
    if (pk.from) { p.from = TS.whOf(p.owner, pk.from); p.fromHub = pk.from; found('from'); if (TS.hubOf(p.to) === pk.from) { p.to = null; p.missing.push('to'); } }
    if (pk.to && TS.hubOf(pk.to) !== p.fromHub) { p.to = pk.to; found('to'); p.unclear.to = false; }
    if (pk.pallets) { p.pallets = Number(pk.pallets); found('pallets'); }
    if (pk.win) { p.win = pk.win; p.unclear.win = false; if (p.day != null) p.readyAt = p.day * 1440 + TS.WINDOWS[pk.win].from; }
    if (pk.settle) { p.settle = pk.settle; p.unclear.settle = false; }
    return p;
  };
  function slot(k, v, cls) { return '<div class="slot ' + (cls || '') + '"><span>' + k + '</span><b>' + v + '</b></div>'; }
  /* the trucks this freight could go on, best first: a line each, the reasons behind a click */
  function candidates(role, p) {
    var list = E.match(S.visibleTrips(role.id), E.reqFromParsed(p), { now: S.now() });
    if (!list.length) return '<p class="quietline">' + ic('info') + '现在没有合适的车，先生成订单。</p>';
    return '<div class="rows">' + list.slice(0, 3).map(function (m, i) {
      var t = m.trip, L = m.own ? { tone: 'ok', label: '自己的车', icon: 'truck' } : E.LEVELS[m.level], d = { trip: t.id };
      var act = m.own ? U.btn('加入', 'ai-assign', d, 'small primary', 'plus') : m.level === 'ok' ? U.btn('申请', 'ai-quick', d, 'small primary', 'send') : m.level === 'review' ? U.btn('查看', 'ai-apply', d, 'small primary', 'right') : '';
      var why = m.own ? '' : '<details class="why"><summary>' + (m.level === 'no' ? '为什么不行' : '判断依据') + '</summary>' + U.reasons(m.ev) + '</details>';
      return '<div class="row cand ' + (m.own ? 'ok' : m.level) + '"><span class="when"><b>' + E.hm(t.stops[0].arrive) + '</b><small>' + E.dayName(E.tripDay(t)) + '</small></span><div class="g"><b>' + U.lane(t) + '</b><small><span>' + t.id + '</span>' + U.co(t.owner) +
        U.pill(L.tone, L.label, L.icon) + (i === 0 && m.level !== 'no' ? '<span class="tag sun">最合适</span>' : '') + '</small>' + why + '</div><div class="a">' + (m.own || m.level === 'no' ? '' : U.btn('装载图', 'ai-apply', d, 'small')) + act + '</div></div>';
    }).join('') + '</div>';
  }
  function choice(q, k, list) {
    return '<div class="q"><b>' + q + '</b><span class="seg">' + list.map(function (o) { return '<button type="button" data-act="ai-pick" data-k="' + k + '" data-v="' + o[0] + '"' + (o[2] ? ' data-tip="' + esc(o[2]) + '"' : '') + '>' + o[1] + '</button>'; }).join('') + '</span></div>';
  }
  function aiResult(role) {
    var p = P.aiRead(), res = V.ai.res, ask = '<span class="ask">?</span>', qs = '', day = p.day != null ? E.dayName(p.day) + ' ' : '';
    var html = (res.note ? '<div class="note warn">' + ic('alert') + '<div>' + esc(res.note) + '</div></div>' : '') + '<div class="slots">' +
      slot('板数', p.pallets != null ? p.pallets + ' 板' : ask, p.pallets == null ? 'q' : '') +
      slot('从 → 到', (p.from ? TS.LOCS[p.from].code : ask) + ' → ' + (p.to ? TS.LOCS[p.to].code : ask), p.to && p.from ? '' : 'q') +
      slot('备好时间', p.win ? day + TS.WINDOWS[p.win].label : p.unclear.win ? day + ask : p.readyAt != null ? E.dt(p.readyAt) : day || '不限', p.unclear.win ? 'q' : '') +
      slot('重量', p.weight != null ? E.num(p.weight) + ' lbs' : '按 ' + TS.RULES.defaultLbs + ' lbs/板') +
      slot('结算', p.settle ? TS.SETTLE[p.settle].short + (p.pay != null ? ' ' + E.usd(p.pay) : '') : p.unclear.settle ? ask : 'BILL', p.unclear.settle ? 'q' : '') +
      (p.dueBy != null ? slot('最晚送达', E.dt(p.dueBy)) : '') + (p.contact ? slot('联系人', esc(p.contact)) : '') + (p.client ? slot('客户', esc(p.client)) : '') + '</div>';
    if (p.missing.indexOf('pallets') >= 0) qs += choice('几板货？', 'pallets', [1, 2, 3, 4, 6, 8, 10].map(function (n) { return [n, n]; }));
    if (p.missing.indexOf('from') >= 0) qs += choice('从哪一站出发？', 'from', TS.BRANCH_ORDER.map(function (h) { return [h, h]; }));
    else if (p.missing.indexOf('to') >= 0) qs += '<div class="q"><b>送到哪一站？</b><select data-in="ai-pick" data-k="to" aria-label="目的地">' + U.placeOpts(p.owner, '', { blank: '请选择', not: p.fromHub }) + '</select></div>';
    if (p.unclear.win) qs += choice('什么时候备好？', 'win', ['am', 'pm', 'eve'].map(function (k) { return [k, TS.WINDOWS[k].label]; }));
    if (p.unclear.settle) qs += choice('怎么结算？', 'settle', ['bill', 'pay'].map(function (k) { return [k, TS.SETTLE[k].short, TS.SETTLE[k].desc]; }));
    if (qs) html += '<div class="ai-ask">' + qs + '</div>';
    if (p.owner !== role.co) {
      var name = TS.CO[p.owner].name;
      return html + '<div class="note warn">' + ic('info') + '<div>这是 ' + name + ' 的货，由 ' + name + ' 录入。<div class="a">' + U.btn('切换到 ' + name + ' 运营', 'seat', { role: TS.opsRole(p.owner), keep: 1 }, 'small primary', 'swap') + '</div></div></div>';
    }
    if (p.missing.length) return html;
    return html + '<div class="a">' + U.btn('生成订单', 'ai-save', {}, 'primary', 'check') + '</div>' + (role.kind === 'ops' ? '<h3 class="mini-h">或者直接配车</h3>' + candidates(role, p) : '');
  }
  P.aiBox = function () {
    var role = S.role(), ai = V.ai;
    var html = '<section class="ai" id="inbox"><div class="ai-in"><textarea id="ai-text" data-keep="1" rows="2" placeholder="把客户消息粘贴到这里" aria-label="粘贴客户消息">' + esc(ai.text) + '</textarea>' +
      '<button type="button" class="btn primary" data-act="ai-run">' + ic('spark') + '读取</button></div>' +
      '<div class="ai-foot">' + (ai.res ? '<button type="button" class="linkbtn" data-act="ai-clear">' + ic('x') + '清空</button>'
        : samples(role).map(function (t, i) { return '<button type="button" class="linkbtn" data-act="ai-chip" data-text="' + esc(t) + '" data-tip="' + esc(t) + '">示例 ' + (i + 1) + '</button>'; }).join('')) +
      '<span class="sp"></span><button type="button" class="linkbtn faint" data-act="ai-settings">' + ic('sliders') + (TS.AI.st.configured ? 'OpenAI' : 'AI 设置') + '</button></div>';
    if (ai.busy) html += '<div class="busy"><i class="spin"></i>正在读取…</div>';
    else if (ai.res) html += '<div class="ai-res">' + aiResult(role) + '</div>';
    return html + '</section>';
  };

  function resetAi(open) { V.ai = { text: '', busy: false, res: null, pick: {}, bk: null, open: !!open }; var t = document.getElementById('ai-text'); if (t) t.value = ''; }
  /* the box is put away until somebody has a message to paste */
  A['ai-open'] = function () { if (V.ai.open) resetAi(false); else V.ai.open = true; TS.app.render(); var t = document.getElementById('ai-text'); if (t) t.focus(); };
  A['ai-run'] = function () {
    var el = document.getElementById('ai-text'), text = el ? el.value.trim() : '', role = S.role();
    if (!text) { U.toast('先粘贴一条消息。', { tone: 'warn' }); if (el) el.focus(); return; }
    V.ai = { text: text, busy: true, res: null, pick: {}, bk: null, open: true };
    TS.app.render();
    var t0 = Date.now();
    TS.AI.read(text, { co: role.co }).then(function (res) {
      setTimeout(function () { if (V.ai.text !== text || !V.ai.busy) return; V.ai.busy = false; V.ai.res = res; TS.app.render(); }, Math.max(0, 450 - (Date.now() - t0)));
    });
  };
  A['ai-chip'] = function (el) { var t = document.getElementById('ai-text'); if (t) t.value = el.getAttribute('data-text'); A['ai-run'](); };
  A['ai-clear'] = function () { resetAi(true); TS.app.render(); };
  A['ai-pick'] = function (el) {
    var v = el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v');
    if (!v) return;
    V.ai.pick[el.getAttribute('data-k')] = v;
    TS.app.render();
  };
  /* the order this message becomes; made once, however many buttons are pressed afterwards */
  function bookingFromAi() {
    if (V.ai.bk && S.booking(V.ai.bk)) return S.booking(V.ai.bk);
    var p = P.aiRead(), r = E.reqFromParsed(p);
    var b = S.createBooking({ pallets: r.pallets, ptype: r.ptype, stackable: r.stackable, h: r.h, weight: r.weight, from: r.from, to: r.to, day: p.day, readyAt: r.readyAt, win: r.win,
      dueBy: r.dueBy, fragile: r.fragile, client: r.client, contact: r.contact, settle: r.settle || 'bill', quote: r.quote, bill: r.bill }, { src: 'ai', raw: V.ai.text });
    V.ai.bk = b.id;
    return b;
  }
  A['ai-save'] = function () {
    var b = bookingFromAi(), ops = S.role().kind === 'ops';
    resetAi(false); TS.app.render();
    U.toast('已生成订单 ' + b.id + '，所有人都能看到。', ops ? { btn: { label: '去配车', act: 'go', data: { to: '#/plan' } } } : {});
  };
  A['ai-apply'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(false); P.applyFrom(b, id); };
  A['ai-quick'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(false); P.quickApply(b, id); };
  A['ai-assign'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(false); P.assign(b, id); };

  /* connecting OpenAI: the key goes to the local server, which keeps it in its .env file; the page never stores it */
  A['ai-settings'] = function () {
    var st = TS.AI.st, body;
    var sent = '<p class="soft">' + ic('lock') + ' 发给 OpenAI 的只有这一句话、公司和日期。Key 只存在本机服务端。</p>';
    if (!st.server) {
      body = '<p class="lead">现在用本地规则读消息，常见的中文和 Lane 格式都能读。</p>' + (TS.CFG.standalone
        ? '<p class="soft">' + ic('lock') + ' 这是分享版，不连接任何服务。正式系统里 API Key 只放在服务端。</p>'
        : '<p class="soft">要用 OpenAI：双击项目文件夹里的 <b>start-local.bat</b>，再回到这里粘贴 Key。</p>');
      U.modal({ title: 'AI 设置', icon: 'spark', body: body, foot: U.btn('知道了', 'layer-close', {}, 'primary') });
      return;
    }
    body = '<div class="note ' + (st.configured ? 'ok' : 'sun') + '">' + ic(st.configured ? 'okc' : 'info') + '<div>' + (st.configured
      ? '<b>已连接 OpenAI。</b>模型 ' + esc(st.model) + ' · Key 结尾 ' + esc(st.keyHint) + (st.fromEnv ? ' · 来自系统环境变量' : '')
      : '<b>还没有连接。</b>现在用本地规则读消息。') + '</div></div>' +
      '<div class="fgrid">' +
      U.field('OpenAI API Key', '<input type="password" id="ai-key" autocomplete="off" spellcheck="false" placeholder="' + (st.configured ? '已保存；要更换就粘贴新的 Key' : 'sk-…') + '"' + (st.fromEnv ? ' disabled' : '') + '>',
        { id: 'ai-key', wide: true }) +
      U.field('模型', '<input type="text" id="ai-model" value="' + esc(st.model) + '" spellcheck="false"' + (st.fromEnv ? ' disabled' : '') + '>',
        { id: 'ai-model', wide: true }) + '</div>' +
      '<div id="ai-msg"></div>' + sent;
    U.modal({ title: 'AI 设置', icon: 'spark', body: body,
      foot: (st.configured && !st.fromEnv ? U.btn('移除 Key', 'ai-key-remove', {}, 'ghost danger') : '') + '<span class="sp"></span>' + U.btn('关闭', 'layer-close') +
        (st.fromEnv ? U.btn('测试连接', 'ai-key-test', {}, 'primary') : U.btn('保存并测试', 'ai-key-save', {}, 'primary', 'check')) });
  };
  function aiMsg(tone, text) { var el = document.getElementById('ai-msg'); if (el) el.innerHTML = '<div class="note ' + tone + '">' + ic(tone === 'ok' ? 'okc' : tone === 'err' ? 'alert' : 'clock') + '<div>' + esc(text) + '</div></div>'; }
  function aiTest() {
    aiMsg('', '正在测试连接…');
    TS.AI.test().then(function (j) {
      if (j.ok) { aiMsg('ok', '连接成功，模型 ' + j.model + ' 可用。'); TS.AI.refresh().then(function () { TS.app.render(); }); }
      else aiMsg('err', j.error || '测试没有通过。');
    });
  }
  A['ai-key-test'] = aiTest;
  A['ai-key-save'] = function () {
    var key = (U.val('ai-key') || '').trim(), model = (U.val('ai-model') || '').trim();
    if (!key && !TS.AI.st.configured) { aiMsg('err', '请先粘贴 API Key。'); return; }
    aiMsg('', '正在保存…');
    TS.AI.saveKey(key, model).then(function (j) {
      if (!j.ok) { aiMsg('err', j.error || '没有保存成功。'); return; }
      var k = document.getElementById('ai-key'); if (k) { k.value = ''; k.placeholder = '已保存；要更换就粘贴新的 Key'; }
      aiTest();
    });
  };
  A['ai-key-remove'] = function () {
    TS.AI.removeKey().then(function (j) { U.closeLayer(); TS.app.render(); U.toast(j.ok ? '已移除 Key，改回本地规则。' : (j.error || '没有移除成功。'), j.ok ? {} : { tone: 'warn' }); });
  };

  /* ================================================================ ② 配车 */
  P.plan = function () {
    var role = S.role(), todo = P.todoBookings(role), tab = V.q.f === 'req' ? 'req' : 'pool', c = P.counts(role);
    var ready = todo.filter(function (x) { return x.st.status === 'open' && P.bestFor(x.b); }), auto = tab === 'pool' && ready.length > 1;
    var html = page('', '配车', (auto ? U.btn('一键配车', 'bk-auto-open', {}, 'primary', 'spark') : '') + U.btn('发起车次', 'go', { to: '#/new' }, auto ? '' : 'primary', 'plus'),
      '号码跟着货走，只换字母：订单 IB-5250，搭车申请 R-5250，为它发的车 T-5250，账单 TSB-5250。一辆车有几票货时，用第一票的号，其他票的号不变。') +
      P.tabs([['pool', '#/plan', '待配车', todo.length], ['req', '#/plan?f=req', '搭车申请', c.req]], tab);
    if (tab === 'req') return html + P.requestList(role) + '</div>';
    return html + (todo.length ? '<div class="rows">' + todo.map(function (x) { return P.bkRow(x.b, x.st); }).join('') + '</div>' : quiet('没有等着配车的订单')) + '</div>';
  };

  /* ================================================================ ③ 车次 */
  function noFilter() { return { day: 'near', hub: '', owner: 'all', status: 'all', space: false, q: '', more: V.board.more }; }
  A['board-set'] = function (el) {
    var k = el.getAttribute('data-k');
    V.board[k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v');
    TS.app.render();
  };
  A['board-more'] = function () { V.board.more = !V.board.more; TS.app.render(); };
  A['board-q'] = function (el) { V.board.q = el.value; TS.app.render(); };
  A['board-reset'] = function () { V.board = noFilter(); TS.app.render(); };
  /* scroll to a part of the page */
  A.jump = function (el, ev, id) {
    var t = document.getElementById(id || el.getAttribute('data-to'));
    if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /* the words a trip can be found by: only what this role may read */
  function hay(t, role) {
    return [t.id, t.stops.map(function (s) { return TS.LOCS[s.loc].code + ' ' + TS.LOCS[s.loc].city; }).join(' '), t.carrier, t.driver, t.truckNo, TS.CO[t.owner].name]
      .concat(E.cargoOf(t).map(function (c) { var v = S.cargoView(role.id, c); return [v.booking, v.ref, v.desc, v.client].join(' '); })).join(' ').toLowerCase();
  }
  function passes(t, role) {
    var f = V.board, q = (f.q || '').trim().toLowerCase();
    if (q) return q.split(/\s+/).every(function (w) { return hay(t, role).indexOf(w) >= 0; });       // a search looks through everything
    if (f.day === 'over' ? !CLOSED[t.status] : CLOSED[t.status]) return false;
    if (f.hub && !S.touches(t, f.hub)) return false;
    if (f.owner !== 'all' && t.owner !== f.owner) return false;
    if (f.status !== 'all' && t.status !== f.status) return false;
    return !f.space || (t.status === 'open' && E.openPositions(t) > 0);
  }
  P.card = function (t) {
    var role = S.role(), lp = E.loadPlan(t), mine = S.mine(S.nextStep(t));
    return '<a class="card' + (mine ? ' mine' : '') + '" href="#/trip/' + t.id + '"><div class="card-top"><span class="tid">' + t.id + '</span>' + U.co(t.owner) + '<span class="sp"></span>' + U.status(t) + '</div>' +
      '<div class="card-lane">' + U.lane(t) + '</div><div class="card-sub">' + E.dayName(E.tripDay(t)) + ' ' + E.hm(t.stops[0].arrive) + ' 装车' + U.flags(t) + '</div>' +
      '<div class="cap">' + U.mini(lp) + '<b>' + room(t, lp) + '</b></div>' + U.nextLine(t, S.can(role.id, 'apply', t)) + '</a>';
  };
  P.trips = function () {
    var role = S.role(), f = V.board, all = S.visibleTrips(role.id), over = f.day === 'over', extra = (f.owner !== 'all') + (f.status !== 'all') + !!f.space;
    var list = all.filter(function (t) { return passes(t, role); }).sort(function (a, b) { return over ? b.stops[0].arrive - a.stops[0].arrive : a.stops[0].arrive - b.stops[0].arrive; });
    var html = page('', '车次', role.kind === 'ops' ? U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'plus') : '');
    html += '<div class="toolbar">' + U.seg('board-set', 'day', [['near', '进行中'], ['over', '已结束']], over ? 'over' : 'near') +
      '<select data-in="board-set" data-k="hub" aria-label="站点">' + U.hubOpts(f.hub) + '</select><span class="sp"></span>' +
      '<span class="search">' + ic('filter') + '<input type="search" id="board-q" data-in="board-q" value="' + esc(f.q || '') + '" placeholder="搜索" aria-label="搜索车次"></span>' +
      '<button type="button" class="btn' + (f.more ? ' on' : '') + '" data-act="board-more" aria-expanded="' + (f.more ? 'true' : 'false') + '">' + ic('sliders') + '筛选' + (extra ? '<i class="cnt">' + extra + '</i>' : '') + '</button></div>';
    if (f.more) {
      html += '<div class="filters">' + U.seg('board-set', 'owner', [['all', '全部'], ['AGS', 'AGS 的车'], ['SPX', 'SpeedX 的车']], f.owner) +
        '<select data-in="board-set" data-k="status" aria-label="状态">' + U.opts([['all', '全部状态']].concat(TS.FLOW.concat(['canceled']).map(function (k) { return [k, TS.STATUS[k].label]; })), f.status) + '</select>' +
        '<label class="check"><input type="checkbox" data-in="board-set" data-k="space"' + (f.space ? ' checked' : '') + '>有空位</label></div>';
    }
    if (!list.length) return html + U.empty('truck', all.length ? '没有符合条件的车次' : '还没有车次', '', all.length ? U.btn('清除筛选', 'board-reset', {}, 'small') : '') + '</div>';
    var groups = {}, order = [];
    list.forEach(function (t) { var d = E.tripDay(t); if (!groups[d]) { groups[d] = []; order.push(d); } groups[d].push(t); });
    order.forEach(function (d) { html += '<section class="block"><h2>' + (Math.abs(d) <= 1 ? E.dayName(d) : E.dateFull(d)) + '</h2><div class="cards">' + groups[d].map(P.card).join('') + '</div></section>'; });
    return html + '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
