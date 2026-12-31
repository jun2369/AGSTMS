/* What an operator uses all day, one small page per step. 首页: what is waiting for you, and today's trucks.
   ① Inbound Order: what came in, turned into bookings. ② 配车: every booking without a truck, next to the best truck
   for it; and the requests to share. ③ 车次: the trips of this station. (④ 结算 is in 64-money.js.) */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  var CLOSED = { done: 1, canceled: 1 };

  /* the bookings whose next leg starts at this station and has no truck yet */
  P.todoBookings = function (role) {
    if (role.kind !== 'ops') return [];
    function rank(x) { return x.st.req ? (x.st.req.status === 'changes' ? 0 : 2) : 1; }
    function when(x) { return x.st.next.readyAt != null ? x.st.next.readyAt : x.b.readyAt != null ? x.b.readyAt : (x.b.day || 0) * 1440; }
    return S.bookingsFor(role.id).map(function (b) { return { b: b, st: S.bookingState(b) }; })
      .filter(function (x) { return x.st.next && x.st.status !== 'canceled' && TS.hubOf(x.st.next.from) === role.branch; })
      .sort(function (a, c) { return (rank(a) - rank(c)) || (when(a) - when(c)); });
  };
  /* what came in at this station and is not a booking yet: messages first, then the rows of the sheet or the TMS */
  P.inboundRows = function (role) {
    if (role.kind !== 'ops') return [];
    var refs = {}, made = {}, en = !!TS.I18N && TS.I18N.lang === 'en';          // a message is read as it was written, so it has an English text of its own
    S.get().bookings.forEach(function (b) { if (b.ref) refs[b.ref] = 1; if (b.inb) made[b.inb] = 1; });
    return TS.MSG_ROWS.filter(function (r) { return r.co === role.co && r.hub === role.branch && !made[r.no]; })
      .map(function (r) { return Object.assign({ src: 'ai' }, r, { raw: ((en && r.en) || r.raw).replace('{d0}', E.md(0)) }); })
      .concat((role.co === 'AGS' ? TS.SHEET_ROWS : TS.TMS_ROWS).filter(function (r) { return r.hub === role.branch && !made[r.no] && !refs[r.ref]; })
        .map(function (r) { return Object.assign({ src: role.co === 'AGS' ? 'sheet' : 'api' }, r); }));
  };
  /* how much is waiting at each step, for the navigation and the tiles */
  P.counts = function (role) {
    var tasks = S.tasksFor(role.id, 'open'), n = {};
    function count(types) { return tasks.filter(function (t) { return types.indexOf(t.type) >= 0; }).length; }
    n.task = tasks.length;
    n.req = count(['approve_request', 'revise_request']);
    n.bill = count(['issue_bill', 'confirm_bill', 'settle_bill']);
    n.cw = count(['cw_push']);
    n.money = n.bill + n.cw;
    if (role.kind === 'ops') {
      n.inbound = P.inboundRows(role).filter(function (r) { return !r.hold; }).length;
      n.pool = P.todoBookings(role).filter(function (x) { return !x.st.req; }).length;
      n.plan = n.pool + n.req;
    }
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
  function block(title, n, body, right) {
    return '<section class="block"><h2>' + title + (n != null ? '<i class="cnt">' + n + '</i>' : '') + (right ? '<span class="sp"></span>' + right : '') + '</h2>' + body + '</section>';
  }
  function quiet(text) { return '<p class="quietline">' + ic('okc') + text + '</p>'; }

  /* ================================================================== 首页 */
  P.turnRow = function (t, o) {
    var trip = S.trip(t.trip), d = E.due(t.due, S.now()), mine = S.mine(t), r = S.seatOf(t);
    return '<div class="row' + (mine ? ' mine' : '') + '"><span class="tile-ic ' + (mine ? 'sun' : '') + '">' + ic(U.taskIcon(t)) + '</span><div class="g"><b>' + esc(t.title) + '</b>' +
      '<small><a href="#/trip/' + t.trip + '">' + t.trip + '</a><span>' + esc(E.lane(trip)) + '</span>' + (mine ? '' : '<span>' + r.label + '</span>') + '<span class="' + (d.late ? 'late' : '') + '">' + (d.late ? d.text : '截止 ' + E.dt(t.due)) + '</span></small></div>' +
      '<div class="a">' + (mine ? U.taskActs(t) : o && o.nudge ? U.btn('提醒', 'nudge', { task: t.id }, 'small', 'bell') : '') + '</div></div>';
  };
  /* what still fits, while freight can still go on; afterwards, what is on the truck */
  function room(t, lp) {
    if (['draft', 'ready', 'open', 'pending'].indexOf(t.status) >= 0) return lp.free > 0 ? '还能放 ' + lp.free + ' 板' : '已装满';
    return E.cargoOf(t).reduce(function (n, c) { return n + (c.actual != null ? c.actual : c.pallets); }, 0) + ' 板';
  }
  /* one truck, one line: where it goes, how it stands, who has the next move */
  P.tripRow = function (t) {
    var n = S.nextStep(t), mine = S.mine(n), lp = E.loadPlan(t), late = t.delayMin && t.status === 'transit';
    return '<a class="row trip" href="#/trip/' + t.id + '"><span class="when"><b>' + E.hm(t.stops[0].arrive) + '</b><small>' + E.dayName(E.tripDay(t)) + '</small></span>' +
      '<div class="g"><b>' + U.lane(t) + '</b><small><span>' + t.id + '</span>' + U.co(t.owner) + '<span>' + room(t, lp) + '</span></small></div>' +
      '<span class="st">' + U.status(t) + (late ? '<small class="late">晚 ' + t.delayMin + ' 分钟</small>' : S.openExceptions(t).length ? '<small class="late">有异常</small>' : '') + '</span>' +
      '<span class="nx' + (mine ? ' mine' : '') + '">' + (n ? (mine ? '轮到你' : '等 ' + S.seatOf(n).label) : '') + '</span>' + ic('chevron') + '</a>';
  };
  P.home = function () {
    var role = S.role();
    if (role.kind !== 'ops') return P.trips();
    var c = P.counts(role), tasks = S.tasksFor(role.id), b = TS.BRANCHES[role.branch];
    var live = S.visibleTrips(role.id).filter(function (t) { return !CLOSED[t.status]; }).sort(function (x, y) { return x.stops[0].arrive - y.stops[0].arrive; });
    var today = live.filter(function (t) { return E.tripDay(t) <= 0; });
    if (today.length < 3) today = live;
    function tile(n, href, label, num) {
      return '<a class="ft" href="' + href + '"><span class="stepno">' + n + '</span><span class="l">' + label + '</span><b class="num' + (num ? '' : ' zero') + '">' + (num || 0) + '</b></a>';
    }
    var html = page('home', b.id + ' ' + b.name + '站', U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'plus'));
    html += '<nav class="flowtiles">' + tile(1, '#/inbound', 'Inbound Order', c.inbound) + tile(2, '#/plan', '待配车', c.pool) + tile(3, '#/trips', '进行中的车', c.trips) + tile(4, '#/billing', '待结算', c.money) + '</nav>';
    html += block('轮到你', tasks.length, tasks.length ? '<div class="rows">' + tasks.slice(0, 3).map(P.turnRow).join('') + '</div>' : quiet('都处理完了'),
      tasks.length > 3 ? '<a href="#/tasks">全部 ' + ic('chevron') + '</a>' : '');
    html += block('今天的车', null, today.length ? '<div class="rows">' + today.slice(0, 3).map(P.tripRow).join('') + '</div>' : quiet('今天没有车'), '<a href="#/trips">全部 ' + ic('chevron') + '</a>');
    return html + '</div>';
  };

  /* ========================================================= ① Inbound Order */
  function examples(role) {
    var out = [], other = TS.CO[TS.other(role.co)].name, me = TS.CO[role.co].name;
    var open = S.visibleTrips(role.id).filter(function (t) { return S.can(role.id, 'apply', t); });
    var near = open.filter(function (t) { return E.drops(t).some(function (s) { return TS.LOCS[s.loc].type === 'st'; }); })[0];
    var far = open.filter(function (t) { return E.drops(t).some(function (s) { return TS.LOCS[s.loc].type === 'wh'; }); })[0];
    function last(t) { var l = TS.LOCS[E.drops(t)[E.drops(t).length - 1].loc]; return l.type === 'wh' ? l.hub : l.code; }
    var go = far || near, hub = go ? last(go) : (role.branch === 'ORD' ? 'LAX' : 'ORD');
    var en = TS.I18N && TS.I18N.lang === 'en';
    if (near) {
      var code = TS.LOCS[E.drops(near)[0].loc].code, tonight = E.tripDay(near) === 0;
      out.push(en ? me + ' has 3 pallets ' + (tonight ? 'tonight' : 'tomorrow') + ', from ' + role.branch + ' warehouse to ' + code + ' station, can it ride a truck we have?'
        : (tonight ? '今晚' : '明天') + ' ' + me + ' 有 3 板货，从 ' + role.branch + ' 仓出发送到 ' + code + ' 站，看看能不能搭现有的车');
    }
    out.push('Lane ' + role.branch + ' to ' + hub + ', Alex, 4 skids / 1000 kgs, ready ' + E.md(go ? E.tripDay(go) : 1) + ' Morning / Afternoon / Evening, Client: Sunrise Trading, ' + other.toUpperCase() + ': BILL / PAY trucker');
    return out;
  }
  /* what was read, with the answers the person has clicked laid over it */
  P.aiRead = function () {
    if (!V.ai.res || !V.ai.res.p) return null;
    var p = JSON.parse(JSON.stringify(V.ai.res.p)), pk = V.ai.pick;
    if (pk.to) { p.to = pk.to; p.toHub = TS.LOCS[pk.to].type === 'wh' ? TS.LOCS[pk.to].hub : null; p.missing = p.missing.filter(function (x) { return x !== 'to'; }); p.unclear.to = false; }
    if (pk.pallets) { p.pallets = Number(pk.pallets); p.missing = p.missing.filter(function (x) { return x !== 'pallets'; }); }
    if (pk.win) { p.win = pk.win; p.unclear.win = false; if (p.day != null) p.readyAt = p.day * 1440 + TS.WINDOWS[pk.win].from; }
    if (pk.settle) { p.settle = pk.settle; p.unclear.settle = false; }
    return p;
  };
  function slot(k, v, cls) { return '<div class="slot ' + (cls || '') + '"><span>' + k + '</span><b>' + v + '</b></div>'; }
  /* the trucks this freight could go on, best first: a line each, the reasons behind a click */
  function candidates(role, p) {
    var req = E.reqFromParsed(p), list = E.match(S.visibleTrips(role.id), req, { now: S.now() });
    if (!list.length) return '<p class="quietline">' + ic('info') + '现在没有合适的车，先生成订单。</p>';
    return '<div class="rows">' + list.slice(0, 3).map(function (m, i) {
      var t = m.trip, L = m.own ? { tone: 'ok', label: '自己的车', icon: 'truck' } : E.LEVELS[m.level], d = { trip: t.id };
      var act = m.own ? U.btn('加入', 'ai-assign', d, 'small primary', 'plus') : m.level === 'ok' ? U.btn('申请', 'ai-quick', d, 'small primary', 'send') : m.level === 'review' ? U.btn('查看', 'ai-apply', d, 'small primary', 'right') : '';
      var why = m.own ? '' : '<details class="why"><summary>' + (m.level === 'no' ? '为什么不行' : '判断依据') + '</summary>' + U.reasons(m.ev) + '</details>';
      return '<div class="row cand ' + (m.own ? 'ok' : m.level) + '"><span class="when"><b>' + E.hm(t.stops[0].arrive) + '</b><small>' + E.dayName(E.tripDay(t)) + '</small></span><div class="g"><b>' + U.lane(t) + '</b><small><span>' + t.id + '</span>' + U.co(t.owner) +
        U.pill(L.tone, L.label, L.icon) + (i === 0 && m.level !== 'no' ? '<span class="tag sun">最合适</span>' : '') + '</small>' + why + '</div><div class="a">' + (m.own || m.level === 'no' ? '' : U.btn('装载图', 'ai-apply', d, 'small')) + act + '</div></div>';
    }).join('') + '</div>';
  }
  function aiResult(role) {
    var p = P.aiRead(), res = V.ai.res, ask = '<span class="ask">?</span>';
    var wrongCo = p.owner !== role.co, wrongHub = p.fromHub !== role.branch, qs = '';
    var html = (res.note ? '<div class="note warn">' + ic('alert') + '<div>' + esc(res.note) + '</div></div>' : '') + '<div class="slots">' +
      slot('板数', p.pallets != null ? p.pallets + ' 板' : ask, p.pallets == null ? 'q' : '') +
      slot('从 → 到', TS.LOCS[p.from].code + ' → ' + (p.to ? TS.LOCS[p.to].code : ask), p.to ? '' : 'q') +
      slot('备货', p.win ? (p.day != null ? E.dayName(p.day) + ' ' : '') + TS.WINDOWS[p.win].label : p.unclear.win ? (p.day != null ? E.dayName(p.day) + ' ' : '') + ask : p.readyAt != null ? E.dt(p.readyAt) : p.day != null ? E.dayName(p.day) : '不限', p.unclear.win ? 'q' : '') +
      slot('重量', p.weight != null ? E.num(p.weight) + ' lbs' : '按 ' + TS.RULES.defaultLbs + ' lbs/板') +
      slot('结算', p.settle ? TS.SETTLE[p.settle].short + (p.pay != null ? ' ' + E.usd(p.pay) : '') : p.unclear.settle ? ask : 'BILL', p.unclear.settle ? 'q' : '') +
      (p.dueBy != null ? slot('最晚送达', E.dt(p.dueBy)) : '') + (p.contact ? slot('联系人', esc(p.contact)) : '') + (p.client ? slot('客户', esc(p.client)) : '') + '</div>';
    if (p.missing.indexOf('pallets') >= 0) qs += '<div class="q"><b>几板货？</b><span class="seg">' + [1, 2, 3, 4, 6, 8, 10].map(function (n) { return '<button type="button" data-act="ai-pick" data-k="pallets" data-v="' + n + '">' + n + '</button>'; }).join('') + '</span></div>';
    if (p.missing.indexOf('to') >= 0) qs += '<div class="q"><b>送到哪一站？</b><select data-in="ai-pick" data-k="to" aria-label="目的地">' + U.destOpts(p.owner, '', { blank: '请选择', not: p.fromHub }) + '</select></div>';
    if (p.unclear.win) qs += '<div class="q"><b>什么时候备好？</b><span class="seg">' + ['am', 'pm', 'eve'].map(function (k) { return '<button type="button" data-act="ai-pick" data-k="win" data-v="' + k + '">' + TS.WINDOWS[k].label + '</button>'; }).join('') + '</span></div>';
    if (p.unclear.settle) qs += '<div class="q"><b>怎么结算？</b><span class="seg">' + ['bill', 'pay'].map(function (k) { return '<button type="button" data-act="ai-pick" data-k="settle" data-v="' + k + '" data-tip="' + esc(TS.SETTLE[k].desc) + '">' + TS.SETTLE[k].short + '</button>'; }).join('') + '</span></div>';
    if (qs) html += '<div class="ai-ask">' + qs + '</div>';
    if (wrongCo || wrongHub) {
      var co = p.owner, name = TS.CO[co].name;
      return html + '<div class="note warn">' + ic('info') + '<div>' + (wrongCo ? '这是 ' + name + ' 的货，由 ' + name + ' 录入。' : '这批货从 ' + p.fromHub + ' 站出发，由 ' + p.fromHub + ' 站录入。') + '<div class="a">' +
        U.btn(wrongCo ? '切换到 ' + name + ' 运营' : '切换到 ' + p.fromHub + ' 站', 'seat', { role: wrongCo ? TS.opsRole(co) : role.id, branch: p.fromHub, keep: 1 }, 'small primary', 'swap') + '</div></div></div>';
    }
    if (p.missing.length) return html;
    return html + '<div class="a">' + U.btn('生成订单', 'ai-save', {}, 'primary', 'check') + '</div><h3 class="mini-h">或者直接配车</h3>' + candidates(role, p);
  }
  P.aiBox = function () {
    var role = S.role(), ai = V.ai, here = P.inboundRows(role), ex = examples(role).filter(function (t) { return !here.some(function (r) { return r.raw === t; }); });       // not the message that is in the list below anyway
    var html = '<section class="ai" id="inbox"><div class="ai-in"><textarea id="ai-text" data-keep="1" rows="2" placeholder="把客户消息粘贴到这里" aria-label="粘贴客户消息">' + esc(ai.text) + '</textarea>' +
      '<button type="button" class="btn primary" data-act="ai-run">' + ic('spark') + '读取</button></div>' +
      '<div class="ai-foot">' + (ai.res ? '<button type="button" class="linkbtn" data-act="ai-clear">' + ic('x') + '清空</button>'
        : ex.map(function (t, i) { return '<button type="button" class="linkbtn" data-act="ai-chip" data-text="' + esc(t) + '" data-tip="' + esc(t) + '">示例 ' + (i + 1) + '</button>'; }).join('')) +
      '<span class="sp"></span><button type="button" class="linkbtn faint" data-act="ai-settings">' + ic('sliders') + (TS.AI.st.configured ? 'OpenAI' : 'AI 设置') + '</button></div>';
    if (ai.busy) html += '<div class="busy"><i class="spin"></i>正在读取…</div>';
    else if (ai.res) html += '<div class="ai-res">' + aiResult(role) + '</div>';
    return html + '</section>';
  };
  function inboundRow(r) {
    var msg = r.src === 'ai';
    return '<div class="row"><span class="tile-ic">' + ic(msg ? 'msg' : r.src === 'sheet' ? 'table' : 'link') + '</span><div class="g"><b' + (msg ? ' class="msg"' : '') + '>' + (msg ? esc(r.raw) : r.pallets + ' 板 · ' + r.hub + ' → ' + TS.LOCS[r.to].code) + '</b>' +
      '<small><span>' + r.no + '</span><span>' + (msg ? esc(r.from) : TS.BK_SRC[r.src]) + '</span>' + (msg ? '' : '<span>' + esc(r.ref) + '</span>') + '</small></div><div class="a">' +
      (msg ? U.btn('读取', 'ai-chip', { text: r.raw }, 'small primary', 'spark') : r.hold ? '<span class="tag">' + ic('clock') + '待放行</span>' : U.btn('转成订单', 'ib-convert', { no: r.no }, 'small primary', 'right')) + '</div></div>';
  }
  P.inbound = function () {
    var role = S.role(), rows = P.inboundRows(role), ready = rows.filter(function (r) { return r.src !== 'ai' && !r.hold; });
    var made = S.bookingsFor(role.id).filter(function (b) { return b.branch === role.branch; }).sort(function (a, c) { return c.at - a.at || (a.id < c.id ? 1 : -1); });
    var html = page('', 'Inbound Order', U.btn('手动新建', 'bk-new', {}, '', 'plus'), '新进来的单先到这里：客户消息、' + (role.co === 'AGS' ? TS.CFG.sheet : 'TMS') + '，或手动录入。确认后转成订单（Booking），再去配车。');
    html += P.aiBox();
    html += block('新进来的', rows.length, rows.length ? '<div class="rows">' + rows.map(inboundRow).join('') + '</div>' : quiet('都转成订单了'),
      ready.length > 1 ? U.btn('全部转成订单', 'ib-all', {}, 'small', 'check') : '');
    if (made.length) {
      html += block('已转成订单', null, '<div class="rows">' + made.slice(0, 3).map(function (b) {
        var s = TS.BK_STATUS[S.bookingState(b).status];
        return '<button type="button" class="row slim" data-act="bk-open" data-bk="' + b.id + '"><b class="tid">' + b.id + '</b><div class="g">' + b.pallets + ' 板 · ' + TS.LOCS[b.from].code + ' → ' + TS.LOCS[b.to].code + '</div>' + U.pill(s.tone, s.label) + '</button>';
      }).join('') + '</div>', '<a href="#/bookings">全部订单 ' + ic('chevron') + '</a>');
    }
    return html + '</div>';
  };
  function convert(role, r) {
    var b = S.createBooking({ ref: r.ref, desc: r.desc, client: r.client || '', pallets: r.pallets, weight: r.weight, from: TS.whOf(role.co, role.branch), to: r.to, day: 0, settle: 'bill' }, { src: r.src, inb: r.no });
    return b;
  }
  A['ib-convert'] = function (el) {
    var role = S.role(), no = el.getAttribute('data-no'), r = P.inboundRows(role).filter(function (x) { return x.no === no; })[0];
    if (!r) { TS.app.render(); return; }
    var b = convert(role, r);
    TS.app.render();
    U.toast(no + ' 已转成订单 ' + b.id + '。', { btn: { label: '去配车', act: 'go', data: { to: '#/plan' } } });
  };
  A['ib-all'] = function () {
    var role = S.role(), list = P.inboundRows(role).filter(function (r) { return r.src !== 'ai' && !r.hold; });
    list.forEach(function (r) { convert(role, r); });
    TS.app.render();
    U.toast(list.length + ' 单已转成订单。', { btn: { label: '去配车', act: 'go', data: { to: '#/plan' } } });
  };

  function resetAi() { V.ai = { text: '', busy: false, res: null, pick: {}, bk: null }; var t = document.getElementById('ai-text'); if (t) t.value = ''; }
  A['ai-run'] = function () {
    var el = document.getElementById('ai-text'), text = el ? el.value.trim() : '', role = S.role();
    if (!text) { U.toast('先粘贴一条消息。', { tone: 'warn' }); if (el) el.focus(); return; }
    var row = P.inboundRows(role).filter(function (r) { return r.src === 'ai' && r.raw === text; })[0];                // one of the messages in the list: its booking keeps the number
    V.ai = { text: text, busy: true, res: null, pick: {}, bk: null, inb: row ? row.no : '' };
    TS.app.render();
    var t0 = Date.now();
    TS.AI.read(text, { co: role.co, branch: role.branch }).then(function (res) {
      setTimeout(function () { if (V.ai.text !== text || !V.ai.busy) return; V.ai.busy = false; V.ai.res = res; TS.app.render(); }, Math.max(0, 450 - (Date.now() - t0)));
    });
  };
  A['ai-chip'] = function (el) { var t = document.getElementById('ai-text'); if (t) t.value = el.getAttribute('data-text'); A['ai-run'](); A.jump(null, null, 'inbox'); };
  A['ai-clear'] = function () { resetAi(); TS.app.render(); };
  A['ai-pick'] = function (el) {
    var v = el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v');
    if (!v) return;
    V.ai.pick[el.getAttribute('data-k')] = v;
    TS.app.render();
  };
  /* the booking this message becomes; made once, however many buttons are pressed afterwards */
  function bookingFromAi() {
    if (V.ai.bk && S.booking(V.ai.bk)) return S.booking(V.ai.bk);
    var p = P.aiRead(), r = E.reqFromParsed(p);
    var b = S.createBooking({ pallets: r.pallets, ptype: r.ptype, stackable: r.stackable, h: r.h, weight: r.weight, from: r.from, to: r.to, day: p.day, readyAt: r.readyAt, win: r.win,
      dueBy: r.dueBy, fragile: r.fragile, client: r.client, contact: r.contact, settle: r.settle || 'bill', quote: r.quote, bill: r.bill }, { src: 'ai', raw: V.ai.text, inb: V.ai.inb });
    V.ai.bk = b.id;
    return b;
  }
  A['ai-save'] = function () {
    var b = bookingFromAi();
    resetAi(); TS.app.render();
    U.toast('已生成订单 ' + b.id + '。', { btn: { label: '去配车', act: 'go', data: { to: '#/plan' } } });
  };
  A['ai-apply'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.applyFrom(b, id); };
  A['ai-quick'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.quickApply(b, id); };
  A['ai-assign'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.assign(b, id); };

  /* connecting OpenAI: the key goes to the local server, which keeps it in its .env file; the page never stores it */
  A['ai-settings'] = function () {
    var st = TS.AI.st, body;
    var sent = '<p class="soft">' + ic('lock') + ' 发给 OpenAI 的只有这一句话、公司、站点和日期。Key 只存在本机服务端。</p>';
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
    var ready = todo.filter(function (x) { return !x.st.req && P.bestFor(x.b, role); });
    if (role.kind !== 'ops') return P.requests();
    var html = page('', '配车', (tab === 'pool' && ready.length > 1 ? U.btn('一键配车', 'bk-auto-open', {}, 'primary', 'spark') : '') + U.btn('发起车次', 'go', { to: '#/new' }, ready.length > 1 && tab === 'pool' ? '' : 'primary', 'plus'),
      '号码跟着货走，只换字母：订单 B-5231，搭车申请 R-5231，为它发的车 T-5231。一辆车有几票货时，用第一票的号，其他票的号不变。') +
      P.tabs([['pool', '#/plan', '待配车', todo.length], ['req', '#/plan?f=req', '搭车申请', c.req]], tab);
    if (tab === 'req') return html + P.requestList(role) + '</div>';
    return html + (todo.length ? '<div class="rows">' + todo.map(function (x) { return P.bkRow(x.b, { st: x.st }); }).join('') + '</div>' : quiet('没有等着配车的订单')) + '</div>';
  };

  /* ================================================================ ③ 车次 */
  A['board-set'] = function (el) {
    var k = el.getAttribute('data-k'), v = el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v');
    if (k === 'space' || k === 'mine') V.board[k] = el.type === 'checkbox' ? el.checked : !V.board[k];
    else V.board[k] = v;
    TS.app.render();
  };
  A['board-more'] = function () { V.board.more = !V.board.more; TS.app.render(); };
  A['board-q'] = function (el) { V.board.q = el.value; TS.app.render(); };
  A['board-reset'] = function () { V.board = { day: 'near', dir: 'all', owner: 'all', status: 'all', space: false, mine: false, q: '', more: V.board.more }; TS.app.render(); };
  /* scroll to a part of the page */
  A.jump = function (el, ev, id) {
    var t = document.getElementById(id || el.getAttribute('data-to'));
    if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /* the words a trip can be found by: only what this seat may read */
  function hay(t, role) {
    return [t.id, E.codes(t.stops).join(' '), t.stops.map(function (s) { return TS.LOCS[s.loc].name + ' ' + TS.LOCS[s.loc].city; }).join(' '), t.carrier, t.driver, t.truckNo, TS.CO[t.owner].name]
      .concat(E.cargoOf(t).map(function (c) { var v = S.cargoView(role.id, c, t); return (v.ref || '') + ' ' + (v.desc || '') + ' ' + (v.client || ''); })).join(' ').toLowerCase();
  }
  function passes(t, role) {
    var f = V.board, q = (f.q || '').trim().toLowerCase();
    if (q) return q.split(/\s+/).every(function (w) { return hay(t, role).indexOf(w) >= 0; });       // a search looks through everything
    if (f.day === 'over' ? !CLOSED[t.status] : CLOSED[t.status]) return false;
    if (f.dir !== 'all' && role.branch && E.dirFor(t, role.branch) !== f.dir) return false;
    if (f.owner !== 'all' && t.owner !== f.owner) return false;
    if (f.status !== 'all' && t.status !== f.status) return false;
    if (f.space && !(t.status === 'open' && E.openPositions(t) > 0)) return false;
    if (f.mine && !S.mine(S.nextStep(t))) return false;
    return true;
  }
  P.card = function (t) {
    var role = S.role(), lp = E.loadPlan(t), n = S.nextStep(t), mine = S.mine(n);
    return '<a class="card' + (mine ? ' mine' : '') + '" href="#/trip/' + t.id + '"><div class="card-top"><span class="tid">' + t.id + '</span>' + U.co(t.owner) + '<span class="sp"></span>' + U.status(t) + '</div>' +
      '<div class="card-lane">' + U.lane(t) + '</div><div class="card-sub">' + E.dayName(E.tripDay(t)) + ' ' + E.hm(t.stops[0].arrive) + ' 装车' + U.flags(t) + '</div>' +
      '<div class="cap">' + U.mini(lp) + '<b>' + room(t, lp) + '</b></div>' + U.nextLine(t, S.can(role.id, 'apply', t)) + '</a>';
  };
  P.trips = function () {
    var role = S.role(), ops = role.kind === 'ops', f = V.board, q = (f.q || '').trim(), all = S.visibleTrips(role.id), over = f.day === 'over';
    var list = all.filter(function (t) { return passes(t, role); }).sort(function (a, b) { return over ? b.stops[0].arrive - a.stops[0].arrive : a.stops[0].arrive - b.stops[0].arrive; });
    var extra = (f.dir !== 'all') + (f.status !== 'all') + !!f.space + !!f.mine;
    var html = page('', '车次', ops ? U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'plus') : '');
    html += '<div class="toolbar">' + U.seg('board-set', 'day', [['near', '进行中'], ['over', '已结束']], over ? 'over' : 'near') +
      (role.kind === 'ops' || role.kind === 'fin' ? U.seg('board-set', 'owner', [['all', '全部'], ['AGS', 'AGS 的车'], ['SPX', 'SpeedX 的车']], f.owner) : '') + '<span class="sp"></span>' +
      '<span class="search">' + ic('filter') + '<input type="search" id="board-q" data-in="board-q" value="' + esc(f.q || '') + '" placeholder="搜索" aria-label="搜索车次"></span>' +
      '<button type="button" class="btn' + (f.more ? ' on' : '') + '" data-act="board-more" aria-expanded="' + (f.more ? 'true' : 'false') + '">' + ic('sliders') + '筛选' + (extra ? '<i class="cnt">' + extra + '</i>' : '') + '</button></div>';
    if (f.more) {
      html += '<div class="filters">' + (role.branch ? U.seg('board-set', 'dir', [['all', '全部方向'], ['out', '本站出发'], ['in', '到达本站']], f.dir) : '') +
        '<select data-in="board-set" data-k="status" aria-label="状态">' + U.opts([['all', '全部状态']].concat(TS.FLOW.concat(['canceled']).map(function (k) { return [k, TS.STATUS[k].label]; })), f.status) + '</select>' +
        '<label class="check"><input type="checkbox" data-in="board-set" data-k="space"' + (f.space ? ' checked' : '') + '>有空位</label><label class="check"><input type="checkbox" data-in="board-set" data-k="mine"' + (f.mine ? ' checked' : '') + '>轮到我</label></div>';
    }
    if (!list.length) return html + U.empty('truck', all.length ? '没有符合条件的车次' : '还没有车次', '', all.length ? U.btn('清除筛选', 'board-reset', {}, 'small') : '') + '</div>';
    var groups = {}, order = [];
    list.forEach(function (t) { var d = E.tripDay(t); if (!groups[d]) { groups[d] = []; order.push(d); } groups[d].push(t); });
    order.forEach(function (d) { html += '<section class="block"><h2>' + (Math.abs(d) <= 1 ? E.dayName(d) : E.dateFull(d)) + '</h2><div class="cards">' + groups[d].map(P.card).join('') + '</div></section>'; });
    return html + '</div>';
  };
  P.board = function () { return S.role().kind === 'ops' ? P.home() : P.trips(); };
})(typeof window !== 'undefined' ? window : globalThis);
