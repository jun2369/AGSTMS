/* The workbench: what an operator does all day, top to bottom. ① 收单: paste a message, it becomes a booking.
   ② 配车: every booking still waiting for a truck, with the best truck one click away. ③ 跟车: every trip that
   concerns this station, each saying whose turn it is. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  /* ------------------------------------------------------------------ hero */
  function hello() { var h = Math.floor(((S.now() % 1440) + 1440) % 1440 / 60); return h < 12 ? '上午好' : h < 18 ? '下午好' : '晚上好'; }
  function stat(icon, n, label, sub, act) {
    return '<' + (act ? 'button type="button" ' + act : 'div') + ' class="stat">' + '<span class="tile-ic">' + ic(icon) + '</span>' +
      '<b class="num">' + n + '</b><span class="l">' + label + '</span><small>' + sub + '</small></' + (act ? 'button' : 'div') + '>';
  }
  /* the bookings whose next leg starts at this station and has no truck yet */
  P.todoBookings = function (role) {
    if (role.kind !== 'ops') return [];
    function rank(x) { return x.st.req ? (x.st.req.status === 'changes' ? 0 : 2) : 1; }
    function when(x) { return x.st.next.readyAt != null ? x.st.next.readyAt : x.b.readyAt != null ? x.b.readyAt : (x.b.day || 0) * 1440; }
    return S.bookingsFor(role.id).map(function (b) { return { b: b, st: S.bookingState(b) }; })
      .filter(function (x) { return x.st.next && x.st.status !== 'canceled' && TS.hubOf(x.st.next.from) === role.branch; })
      .sort(function (a, c) { return (rank(a) - rank(c)) || (when(a) - when(c)); });
  };
  P.hero = function (trips) {
    var role = S.role(), tasks = S.tasksFor(role.id), b = role.branch ? TS.BRANCHES[role.branch] : null, ops = role.kind === 'ops';
    var today = trips.filter(function (t) { return E.tripDay(t) === 0 && t.status !== 'canceled'; });
    var mineOut = today.filter(function (t) { return role.branch && t.branch === role.branch; }).length;
    var canApply = trips.filter(function (t) { return S.can(role.id, 'apply', t); });
    var openPos = canApply.reduce(function (n, t) { return n + E.openPositions(t); }, 0);
    var road = trips.filter(function (t) { return t.status === 'transit'; });
    var late = road.filter(function (t) { return t.delayMin > 0; }).length;
    var waiting = trips.filter(function (t) { var n = S.nextStep(t); return n && !n.wait && !S.mine(n) && TS.ROLES[n.role].co && TS.ROLES[n.role].co !== role.co; }).length;
    var todo = P.todoBookings(role), toPlan = todo.filter(function (x) { return !x.st.req; }).length;

    var turn;
    if (tasks.length) {
      turn = '<div class="turn"><div class="turn-h"><span class="you big">' + ic('spark') + '轮到你处理 ' + tasks.length + ' 件</span>' +
        (tasks.length > 3 ? '<a href="#/tasks">查看全部 ' + ic('chevron') + '</a>' : '') + '</div>' +
        tasks.slice(0, 3).map(function (t) {
          var trip = S.trip(t.trip), d = E.due(t.due, S.now());
          return '<div class="turn-row"><span class="tile-ic sun">' + ic(U.taskIcon(t)) + '</span><div class="g"><b>' + esc(t.title) + '</b>' +
            '<small><a href="#/trip/' + t.trip + '">' + t.trip + ' · ' + esc(E.lane(trip)) + '</a><span class="' + (d.late ? 'late' : '') + '">截止 ' + E.dt(t.due) + ' · ' + d.text + '</span></small></div>' +
            '<div class="a">' + U.taskActs(t) + '</div></div>';
        }).join('') + '</div>';
    } else {
      turn = '<div class="turn calm">' + ic('sun') + '<span><b>现在没有等你处理的事。</b>' +
        (ops ? '有新货就粘贴到下面的收单框，或者发起一趟车。' : '有新任务时会出现在这里和右上角的通知里。') + '</span></div>';
    }
    return '<section class="hero"><div class="hero-main"><p class="hi">' + hello() + '，' + esc(role.person.split(' ')[0]) + '</p>' +
      '<h1>' + esc(role.base) + (b ? '<span class="at">' + ic('pin') + b.id + ' ' + b.name + '站</span>' : '<span class="at">' + ic('globe') + '全部站点</span>') + '</h1>' +
      '<p class="sub">' + E.dateFull(0) + ' · 演示时间 ' + E.hm(S.now()) + ' ' + TS.CFG.tz + ' · ' + esc(role.desc) + '</p>' + turn + '</div>' +
      '<div class="hero-stats">' +
      (ops ? stat('inbox', toPlan, '待配载订单', todo.length > toPlan ? '另有 ' + (todo.length - toPlan) + ' 票等对方回复' : toPlan ? '下面第 2 步一键配车' : '都已经配好车', 'data-act="jump" data-to="pool"')
        : stat('cal', today.length, '今天发车', role.branch ? '其中 ' + mineOut + ' 趟从本站出发' : '全部站点')) +
      (ops ? stat('share', openPos, '可搭的空位', canApply.length ? canApply.length + ' 趟对方的车开放中' : '对方暂时没有开放的车', 'data-act="board-set" data-k="space" data-v="1"')
        : stat('share', trips.filter(function (t) { return t.status === 'open'; }).length, '开放共享中', '等待搭车申请')) +
      stat('truck', road.length, '运输中', late ? late + ' 趟有晚点' : '都在正点') +
      stat('users', waiting, '等对方处理', waiting ? '点车次可以提醒对方' : '没有卡在对方的事') + '</div></section>';
  };

  /* ------------------------------------------------- ① 收单: the message box */
  function examples(role) {
    var out = [], other = TS.CO[TS.other(role.co)].name, me = TS.CO[role.co].name;
    var open = S.visibleTrips(role.id).filter(function (t) { return S.can(role.id, 'apply', t); });
    var near = open.filter(function (t) { return E.drops(t).some(function (s) { return TS.LOCS[s.loc].type === 'st'; }); })[0];
    var far = open.filter(function (t) { return E.drops(t).some(function (s) { return TS.LOCS[s.loc].type === 'wh'; }); })[0];
    var hub = far ? TS.hubOf(E.drops(far)[E.drops(far).length - 1].loc) : (role.branch === 'ORD' ? 'LAX' : 'ORD');
    out.push('Lane ' + role.branch + ' to ' + hub + ', Alex, 4 skids / 1000 kgs, ready ' + E.md(far ? E.tripDay(far) : 1) + ' Morning / Afternoon / Evening, Client: Sunrise Trading, ' + other.toUpperCase() + ': BILL / PAY trucker');
    if (near) {
      var d = E.drops(near)[0];
      out.push((E.tripDay(near) === 0 ? '今晚' : '明天') + ' ' + me + ' 有 3 板货，从 ' + role.branch + ' 仓出发送到 ' + TS.LOCS[d.loc].code + ' 站，看看能不能搭现有的车');
    }
    out.push('今晚 ' + me + ' 有 3 板货，从 ' + role.branch + ' 仓库出发，要送到某站，看看能不能搭现有的车。');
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
  function aiResult(role) {
    var p = P.aiRead(), res = V.ai.res, html = '';
    var wrongCo = p.owner !== role.co, wrongHub = p.fromHub !== role.branch;
    var open = p.missing.length + (p.unclear.win ? 1 : 0) + (p.unclear.settle ? 1 : 0);
    var ask = '<span class="ask">' + ic('help') + '待确认</span>';
    html += '<div class="ai-read"><h3>' + ic('check') + '读到的信息' + (res.by === 'openai' ? '<span class="tag ok">' + ic('spark') + 'OpenAI · ' + esc(res.model || '') + '</span>' : '<span class="tag">本地规则</span>') + '</h3>' +
      (res.note ? '<div class="note warn">' + ic('alert') + '<div>' + esc(res.note) + '</div></div>' : '') + '<div class="slots">' +
      slot('谁的货', U.co(p.owner)) +
      slot('板数', p.pallets != null ? p.pallets + ' 板' + (p.ptype !== 'std' ? ' · ' + TS.PALLETS[p.ptype].name : '') : ask, p.pallets == null ? 'q' : '') +
      slot('从', esc(E.locLabel(p.from))) +
      slot('到', p.to ? esc(E.locLabel(p.to)) : ask, p.to ? '' : 'q') +
      slot('哪天', p.day != null ? E.dayName(p.day) + '（' + E.md(p.day) + '）' : '<span class="soft">没写 · 不限</span>') +
      slot('备货时段', p.win ? TS.WINDOWS[p.win].label + ' ' + E.hm(TS.WINDOWS[p.win].from) + ' 起' : p.readyAt != null ? E.dt(p.readyAt) : p.unclear.win ? ask : '<span class="soft">没写</span>', p.unclear.win ? 'q' : '') +
      (p.dueBy != null ? slot('最晚送达', E.dt(p.dueBy)) : '') +
      slot('重量', p.weight != null ? E.num(p.weight) + ' lbs' : '<span class="soft">按 ' + TS.RULES.defaultLbs + ' lbs/板</span>') +
      slot('堆叠', p.stackable == null ? '<span class="soft">没写 · 按不可叠</span>' : p.stackable ? '可堆叠' : '不可堆叠') +
      slot('结算', p.settle ? TS.SETTLE[p.settle].short + (p.pay != null ? ' ' + E.usd(p.pay) : '') : p.unclear.settle ? ask : '<span class="soft">没写 · 默认 BILL</span>', p.unclear.settle ? 'q' : '') +
      (p.contact ? slot('联系人', esc(p.contact)) : '') +
      (p.client ? slot('客户' + ic('lock'), esc(p.client), 'int') : '') + '</div>';

    /* what it has to ask before the booking is complete */
    var qs = '';
    if (p.missing.indexOf('pallets') >= 0) {
      qs += '<div class="q"><b>有几板货？</b><span class="seg">' + [1, 2, 3, 4, 6, 8, 10].map(function (n) { return '<button type="button" data-act="ai-pick" data-k="pallets" data-v="' + n + '">' + n + ' 板</button>'; }).join('') + '</span></div>';
    }
    if (p.missing.indexOf('to') >= 0) {
      qs += '<div class="q"><b>' + (p.unclear.to ? '「某站」是哪一站？' : '送到哪一站？') + '</b><select data-in="ai-pick" data-k="to" aria-label="目的地">' +
        U.destOpts(p.owner, '', { blank: '请选择目的地', not: p.fromHub }) + '</select></div>';
    }
    if (p.unclear.win) {
      qs += '<div class="q"><b>货什么时候备好？</b><span class="seg">' + ['am', 'pm', 'eve'].map(function (k) {
        return '<button type="button" data-act="ai-pick" data-k="win" data-v="' + k + '">' + TS.WINDOWS[k].label + ' ' + TS.WINDOWS[k].en + '</button>';
      }).join('') + '</span></div>';
    }
    if (p.unclear.settle) {
      qs += '<div class="q"><b>这一票怎么结算？</b><span class="seg">' + ['bill', 'pay'].map(function (k) {
        return '<button type="button" data-act="ai-pick" data-k="settle" data-v="' + k + '" data-tip="' + esc(TS.SETTLE[k].desc) + '">' + TS.SETTLE[k].label + '</button>';
      }).join('') + '</span></div>';
    }
    if (qs) html += '<div class="ai-ask"><h4>' + ic('help') + '还差 ' + open + ' 项，点一下就行</h4>' + qs + '</div>';
    if (p.notes.length) html += '<ul class="ai-notes">' + p.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
    if (!wrongCo && !wrongHub) {
      html += '<div class="ai-save">' + (p.missing.length ? '<button type="button" class="btn" disabled>' + ic('inbox') + '先补全，再生成订单</button>'
        : U.btn('只生成订单，稍后配车', 'ai-save', {}, '', 'inbox')) + '<small>订单会进入第 2 步「待配载」。</small></div>';
    }
    html += '</div>';

    /* the trucks it could go on */
    html += '<div class="ai-out"><h3>' + ic('truck') + '现在就配车</h3>';
    if (wrongCo) {
      html += '<div class="note warn">' + ic('info') + '<div><b>这句话写的是 ' + TS.CO[p.owner].name + ' 的货。</b>你现在是 ' + esc(role.label) + '，订单由货主一方录入。' +
        '<div class="a">' + U.btn('切换到 ' + TS.CO[p.owner].name + ' 运营', 'seat', { role: TS.opsRole(p.owner), branch: p.fromHub, keep: 1 }, 'small primary', 'swap') + '</div></div></div>';
    } else if (wrongHub) {
      html += '<div class="note warn">' + ic('info') + '<div><b>这批货从 ' + p.fromHub + ' 站出发。</b>你现在在 ' + role.branch + ' 站；出发站的办公室负责收单和配车。' +
        '<div class="a">' + U.btn('切换到 ' + p.fromHub + ' 站', 'seat', { role: role.id, branch: p.fromHub, keep: 1 }, 'small primary', 'swap') + '</div></div></div>';
    } else if (p.missing.length) {
      html += '<div class="note">' + ic('info') + '<div>先补上左边还差的信息，系统再去找车。</div></div>';
    } else {
      var req = E.reqFromParsed(p), list = E.match(S.visibleTrips(role.id), req, { now: S.now() });
      if (!list.length) {
        html += '<div class="note">' + ic('info') + '<div><b>现在没有合适的车。</b>没有从 ' + p.fromHub + ' 站出发、能带上这批货的车次' + (p.day != null ? '（' + E.dayName(p.day) + '）' : '') + '。可以先生成订单，有车时再配；或者自己发起一趟。</div></div>';
      }
      list.slice(0, 4).forEach(function (m, i) {
        var t = m.trip, day = E.tripDay(t);
        var head = '<div class="cand-h"><b class="tid">' + t.id + '</b>' + U.lane(t) + U.co(t.owner, '的车') + '<span class="sp"></span>';
        var when = '<p class="when">' + ic('clock') + E.dayName(day) + ' ' + E.hm(t.stops[0].arrive) + ' 开始装车 · ' + E.veh(t).short + (i === 0 && m.level !== 'no' ? '<span class="tag sun">' + ic('spark') + '最合适</span>' : '') + '</p>';
        if (m.own) {
          html += '<div class="cand own">' + head + U.pill('accent', '你们自己的车', 'truck') + '</div>' + when +
            '<p class="sum">这趟车本来就去 ' + esc(E.locLabel(req.to)) + '，还能放 ' + m.lp.freeAll + ' 板。直接加上去，不用申请，也没有搭车费。</p>' +
            '<div class="a">' + U.btn('加入这趟车', 'ai-assign', { trip: t.id }, 'small primary', 'plus') + U.btn('打开车次', 'go', { to: '#/trip/' + t.id }, 'small ghost') + '</div></div>';
          return;
        }
        var L = E.LEVELS[m.level], ev = m.ev, rs = ev.reasons.filter(function (r) { return r.lv !== 'ok'; });
        if (!rs.length) rs = ev.reasons.filter(function (r) { return ['space', 'route', 'pickup', 'ready'].indexOf(r.k) >= 0; });
        var acts = m.level === 'ok' ? U.btn('一键申请搭车', 'ai-quick', { trip: t.id }, 'small primary', 'send') + U.btn('先看装载图', 'ai-apply', { trip: t.id }, 'small')
          : m.level === 'review' ? U.btn('看装载图并申请', 'ai-apply', { trip: t.id }, 'small primary', 'right')
            : U.btn('看看为什么', 'ai-apply', { trip: t.id }, 'small');
        html += '<div class="cand ' + m.level + '">' + head + U.pill(L.tone, L.label, L.icon) + '</div>' + when +
          '<p class="sum">' + esc(ev.summary) + ' 预计 ' + E.dt(ev.plan.etaDest) + ' 到 ' + esc(E.locLabel(req.to)) + '。</p>' +
          '<div class="reasons">' + rs.slice(0, 4).map(function (r) {
            return '<div class="reason ' + r.lv + '">' + ic(r.lv === 'ok' ? 'check' : r.lv === 'review' ? 'alert' : 'x') + '<b>' + r.title + '</b><span>' + esc(r.text) + '</span></div>';
          }).join('') + '</div><div class="a">' + acts + U.btn('打开车次', 'go', { to: '#/trip/' + t.id }, 'small ghost') + '</div></div>';
      });
    }
    return html + '</div>';
  }
  P.aiBox = function () {
    var role = S.role(), ai = V.ai, st = TS.AI.st;
    var mode = st.configured ? '<i class="dot ok"></i>已连接 OpenAI · ' + esc(st.model) : '<i class="dot"></i>本地规则 · 点这里接入 OpenAI';
    var html = '<section class="ai' + (ai.res ? ' has' : '') + '" id="inbox"><div class="ai-top"><span class="stepno">1</span><div class="g"><h2>收单：把消息变成订单</h2>' +
      '<p>把客户或同事发来的消息原样粘贴进来，中文、英文、“Lane LAX to ORD, 4 skids…” 都可以。系统拆成字段、追问缺的信息，并告诉你哪趟车能带、为什么。</p></div>' +
      '<button type="button" class="linkbtn" data-act="ai-settings" data-tip="AI 设置：接入或更换 OpenAI API Key">' + mode + '</button></div>' +
      '<div class="ai-in"><textarea id="ai-text" data-keep="1" rows="2" placeholder="例如：Lane ' + role.branch + ' to ' + (role.branch === 'ORD' ? 'LAX' : 'ORD') + ', 4 skids / 1000 kgs, ready ' + E.md(1) + ' Morning, Client: …" aria-label="粘贴或输入一条订货消息">' + esc(ai.text) + '</textarea>' +
      '<button type="button" class="btn primary" data-act="ai-run" data-tip="快捷键 Ctrl + Enter">' + ic('spark') + '读取</button></div>' +
      '<div class="chips"><span>试试：</span>' + examples(role).map(function (t) {
        return '<button type="button" class="chip" data-act="ai-chip" data-text="' + esc(t) + '" data-tip="' + esc(t) + '">' + esc(t.length > 46 ? t.slice(0, 44) + '…' : t) + '</button>';
      }).join('') + (ai.res ? '<button type="button" class="chip x" data-act="ai-clear">' + ic('x') + '清空</button>' : '') + '</div>';
    if (ai.busy) html += '<div class="busy"><i class="spin"></i>' + (st.configured ? '正在请 OpenAI 读这条消息，然后核对每趟车的空间、路线和时间…' : '正在读这条消息，并核对每趟车的空间、路线和时间…') + '</div>';
    else if (ai.res) html += '<div class="ai-res">' + aiResult(role) + '</div>';
    return html + '</section>';
  };

  function resetAi() { V.ai = { text: '', busy: false, res: null, pick: {}, bk: null }; var t = document.getElementById('ai-text'); if (t) t.value = ''; }
  A['ai-run'] = function () {
    var el = document.getElementById('ai-text'), text = el ? el.value.trim() : '', role = S.role();
    if (!text) { U.toast('先粘贴或写一条消息，比如有几板货、从哪个站、送到哪里。', { tone: 'warn' }); if (el) el.focus(); return; }
    V.ai = { text: text, busy: true, res: null, pick: {}, bk: null };
    TS.app.render();
    var t0 = Date.now();
    TS.AI.read(text, { co: role.co, branch: role.branch }).then(function (res) {
      setTimeout(function () { if (V.ai.text !== text || !V.ai.busy) return; V.ai.busy = false; V.ai.res = res; TS.app.render(); }, Math.max(0, 450 - (Date.now() - t0)));
    });
  };
  A['ai-chip'] = function (el) { var t = document.getElementById('ai-text'); if (t) t.value = el.getAttribute('data-text'); A['ai-run'](); };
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
      dueBy: r.dueBy, fragile: r.fragile, client: r.client, contact: r.contact, settle: r.settle || 'bill', quote: r.quote, bill: r.bill }, { src: 'ai', raw: V.ai.text });
    V.ai.bk = b.id;
    return b;
  }
  A['ai-save'] = function () {
    var b = bookingFromAi();
    resetAi(); TS.app.render();
    U.toast('已生成订单 ' + b.id + '，在第 2 步「待配载」里。');
    A.jump(null, null, 'pool');
  };
  A['ai-apply'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.applyFrom(b, id); };
  A['ai-quick'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.quickApply(b, id); };
  A['ai-assign'] = function (el) { var b = bookingFromAi(), id = el.getAttribute('data-trip'); resetAi(); P.assign(b, id); };

  /* connecting OpenAI: the key goes to the local server, which keeps it in its .env file; the page never stores it */
  A['ai-settings'] = function () {
    var st = TS.AI.st, body;
    var sent = '<div class="note">' + ic('lock') + '<div><b>发出去的只有这一句话。</b>连接后，你在收单框里写的这条消息，加上你的公司和站点、今天的日期、站点代码表，会发给 OpenAI 用来拆字段；车次、装载、价格、客户资料都不会发。空间、路线、时间和费用仍由系统自己的规则计算，结果可以核对。</div></div>';
    if (!st.server) {
      var shared = !!TS.CFG.standalone;
      body = '<div class="note sun">' + ic('info') + '<div><b>现在用的是本地规则。</b>' + (shared ? '这是分享版：一个直接打开就能用的文件，不连接任何服务，所以这里不填 API Key。' : '这个页面是直接打开的文件，没有服务端，所以不能安全地保存 API Key。') +
        '本地规则已经能读懂常见的中文和 Lane 格式消息。</div></div>' + (shared
        ? '<h4 class="sect">正式接入 OpenAI 的方式</h4><ol class="gsteps"><li>API Key 只放在服务端，不放在浏览器里，也不写进这个文件。</li>' +
          '<li>项目文件夹里的本地版带一个只在本机运行的小服务端：双击 <b>start-local.bat</b>，在这个对话框里粘贴 Key 就接上了。</li><li>接上后收单框由 OpenAI 来读消息；没网或出错时自动退回本地规则。</li></ol>'
        : '<h4 class="sect">接入 OpenAI 的步骤</h4><ol class="gsteps"><li>打开项目文件夹，双击 <b>start-local.bat</b>（电脑上需要装有 Node.js）。它会启动一个只在本机运行的小服务端，并自动打开页面。</li>' +
          '<li>回到这个对话框，粘贴 OpenAI API Key，点「保存并测试」。</li><li>之后收单框就由 OpenAI 来读消息；没网或出错时自动退回本地规则。</li></ol>') + sent;
      U.modal({ title: 'AI 设置', icon: 'spark', body: body, foot: U.btn('知道了', 'layer-close', {}, 'primary') });
      return;
    }
    body = '<div class="note ' + (st.configured ? 'ok' : 'sun') + '">' + ic(st.configured ? 'okc' : 'info') + '<div>' + (st.configured
      ? '<b>已连接 OpenAI。</b>模型 ' + esc(st.model) + ' · Key 结尾 ' + esc(st.keyHint) + (st.fromEnv ? ' · 来自系统环境变量' : ' · 保存在本机服务端的 .env 文件')
      : '<b>还没有连接。</b>现在用本地规则读消息。粘贴 Key 后由 OpenAI 来读，句子写得再随意也能拆对。') + '</div></div>' +
      '<div class="fgrid">' +
      U.field('OpenAI API Key', '<input type="password" id="ai-key" autocomplete="off" spellcheck="false" placeholder="' + (st.configured ? '已保存；要更换就粘贴新的 Key' : 'sk-…') + '"' + (st.fromEnv ? ' disabled' : '') + '>',
        { id: 'ai-key', wide: true, hint: 'Key 只发给本机的服务端并写进它的 .env 文件，不保存在浏览器里，也不会再显示出来。' }) +
      U.field('模型', '<input type="text" id="ai-model" value="' + esc(st.model) + '" spellcheck="false"' + (st.fromEnv ? ' disabled' : '') + '>',
        { id: 'ai-model', wide: true, hint: '读一句话用小模型就够了；填你的账号可用的模型名。' }) + '</div>' +
      '<div id="ai-msg"></div>' + sent;
    U.modal({ title: 'AI 设置', icon: 'spark', body: body,
      foot: (st.configured && !st.fromEnv ? U.btn('移除 Key', 'ai-key-remove', {}, 'ghost danger') : '') + '<span class="sp"></span>' + U.btn('关闭', 'layer-close') +
        (st.fromEnv ? U.btn('测试连接', 'ai-key-test', {}, 'primary') : U.btn('保存并测试', 'ai-key-save', {}, 'primary', 'check')) });
  };
  function aiMsg(tone, text) { var el = document.getElementById('ai-msg'); if (el) el.innerHTML = '<div class="note ' + tone + '">' + ic(tone === 'ok' ? 'okc' : tone === 'err' ? 'alert' : 'clock') + '<div>' + esc(text) + '</div></div>'; }
  function aiTest() {
    aiMsg('', '正在测试连接…');
    TS.AI.test().then(function (j) {
      if (j.ok) { aiMsg('ok', '连接成功，模型 ' + j.model + ' 可用。现在收单框由 OpenAI 来读消息。'); TS.AI.refresh().then(function () { TS.app.render(); }); }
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
    TS.AI.removeKey().then(function (j) { U.closeLayer(); TS.app.render(); U.toast(j.ok ? '已移除 Key，收单框改回本地规则。' : (j.error || '没有移除成功。'), j.ok ? {} : { tone: 'warn' }); });
  };

  /* ------------------------------------------ ② 配车: bookings waiting for a truck */
  P.pool = function () {
    var role = S.role(), todo = P.todoBookings(role), ready = todo.filter(function (x) { return !x.st.req && P.bestFor(x.b, role); });
    var html = '<section class="pool" id="pool"><div class="bar-h"><span class="stepno">2</span><h2>配车：待配载的订单<small>' + todo.length + ' 票</small></h2><span class="sp"></span>' +
      (ready.length > 1 ? U.btn('按建议一键配车（' + ready.length + ' 票）', 'bk-auto-open', {}, 'primary', 'spark') : '') +
      U.btn('新建订单', 'bk-new', {}, '', 'plus') + '<a class="btn ghost" href="#/bookings">全部订单' + ic('chevron') + '</a></div>';
    if (!todo.length) {
      html += '<div class="pool-empty">' + ic('okc') + '<span><b>没有等着配车的订单。</b>新消息粘贴到上面的收单框；Tracking Sheet 或 TMS 进来的货也会出现在这里。</span></div>';
    } else {
      html += '<div class="bk-list">' + todo.slice(0, 6).map(function (x) { return P.bkRow(x.b, { st: x.st }); }).join('') + '</div>' +
        (todo.length > 6 ? '<a class="more" href="#/bookings">还有 ' + (todo.length - 6) + ' 票，查看全部' + ic('chevron') + '</a>' : '');
    }
    return html + '</section>';
  };

  /* --------------------------------------------------------------- filters */
  A['board-set'] = function (el) {
    var k = el.getAttribute('data-k'), v = el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v');
    if (k === 'space' || k === 'mine') V.board[k] = el.type === 'checkbox' ? el.checked : !V.board[k];
    else V.board[k] = v;
    TS.app.render();
    if (el.classList.contains('stat')) A.jump(null, null, 'filters');
  };
  A['board-q'] = function (el) { V.board.q = el.value; TS.app.render(); };
  A['board-reset'] = function () { V.board = { day: 'near', dir: 'all', owner: 'all', status: 'all', space: false, mine: false, q: '' }; TS.app.render(); };
  /* scroll to a part of the page: used by the tiles and after a step that moves the work on */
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
    var f = V.board, over = t.status === 'done' || t.status === 'canceled', day = E.tripDay(t), q = (f.q || '').trim().toLowerCase();
    if (q) return q.split(/\s+/).every(function (w) { return hay(t, role).indexOf(w) >= 0; });       // a search looks through everything
    if (f.day === 'near' && over) return false;
    if (f.day === 'today' && day !== 0) return false;
    if (f.day === 'tomorrow' && day !== 1) return false;
    if (f.day === 'over' && !over) return false;
    if (f.dir !== 'all' && role.branch && E.dirFor(t, role.branch) !== f.dir) return false;
    if (f.owner !== 'all' && t.owner !== f.owner) return false;
    if (f.status !== 'all' && t.status !== f.status) return false;
    if (f.space && !(t.status === 'open' && E.openPositions(t) > 0)) return false;
    if (f.mine && !S.mine(S.nextStep(t))) return false;
    return true;
  }

  /* ----------------------------------------------------------------- cards */
  P.card = function (t) {
    var role = S.role(), lp = E.loadPlan(t), day = E.tripDay(t), last = t.stops[t.stops.length - 1], n = S.nextStep(t), mine = S.mine(n);
    var open = t.status === 'open' ? E.openPositions(t, lp) : 0, can = S.can(role.id, 'apply', t);
    var riders = E.riders(t), rp = riders.reduce(function (x, c) { return x + c.pallets; }, 0);
    var talk = (t.comments || []).filter(function (m) { return !m.parent && !m.resolved && (role.kind === 'ops' || role.kind === 'fin' || m.anchor.indexOf('stop:') === 0); }).length;
    var share = '';
    if (t.status === 'open') share = '<span class="tag ok">' + ic('share') + '开放 ' + open + ' 板位 · 截止 ' + E.dt(t.share.deadline) + '</span>';
    else if (rp) share = '<span class="tag">' + ic('users') + TS.CO[riders[0].owner].name + ' 搭车 ' + rp + ' 板</span>';
    return '<a class="card' + (mine ? ' mine' : '') + (t.status === 'done' || t.status === 'canceled' ? ' over' : '') + '" href="#/trip/' + t.id + '">' +
      '<div class="card-top"><span class="tid">' + t.id + '</span>' + U.status(t) + U.flags(t) + '<span class="sp"></span>' + U.co(t.owner, '的车') + '</div>' +
      '<div class="card-lane">' + U.lane(t) + U.dirTag(t) + '</div>' +
      '<div class="meta"><span>' + ic('clock') + E.hm(t.stops[0].arrive) + ' 装车 · 预计 ' + E.tRel(last.arrive + (t.delayMin || 0), day) + ' 到 ' + TS.LOCS[last.loc].code + '</span>' +
      '<span>' + ic('truck') + E.veh(t).short + (t.carrier ? ' · ' + esc(t.carrier) : '') + '</span>' +
      (talk ? '<span class="talk">' + ic('msg') + talk + ' 条评论待回复</span>' : '') + '</div>' +
      '<div class="cap">' + U.mini(lp) + '<div class="g"><b>' + (lp.free > 0 ? '预计还能放 ' + lp.free + ' 板' : '已经装满') + '</b>' +
      '<small>已占 ' + E.pos(lp.used) + '/' + lp.cap + ' 板位' + (lp.reserve ? ' · 预留 ' + lp.reserve : '') + ' · 估算</small></div></div>' +
      (share || can ? '<div class="card-share">' + share + (can ? '<span class="tag sun">' + ic('spark') + '你可以申请</span>' : '') + '</div>' : '') +
      U.nextLine(t) + '</a>';
  };

  P.board = function () {
    var role = S.role(), ops = role.kind === 'ops', f = V.board, q = (f.q || '').trim();
    var trips = S.visibleTrips(role.id);
    var list = trips.filter(function (t) { return passes(t, role); }).sort(function (a, b) { return a.stops[0].arrive - b.stops[0].arrive; });
    var html = '<div class="page">' + P.hero(trips) + (ops ? P.aiBox() + P.pool() : '');

    html += '<section class="boardbar" id="filters"><div class="bar-h">' + (ops ? '<span class="stepno">3</span>' : '') +
      '<h2>' + (ops ? '跟车：' : '') + (role.branch ? role.branch + ' 站的车次' : '全部站点的车次') + '<small>' + list.length + ' / ' + trips.length + ' 趟</small></h2><span class="sp"></span>' +
      '<span class="search">' + ic('filter') + '<input type="search" id="board-q" data-in="board-q" value="' + esc(f.q || '') + '" placeholder="搜车次号、运单号、站点、司机…" aria-label="搜索车次"></span>' +
      (ops ? U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'plus') : '') + '</div>' +
      (q ? '<div class="filters"><span class="tag accent">' + ic('filter') + '正在搜索「' + esc(q) + '」，已忽略其它筛选</span>' + U.btn('清除', 'board-reset', {}, 'small ghost', 'x') + '</div>' :
      '<div class="filters">' +
      '<label>日期' + U.seg('board-set', 'day', [['near', '进行中'], ['today', '今天'], ['tomorrow', '明天'], ['over', '已结束'], ['all', '全部']], f.day) + '</label>' +
      (role.branch ? '<label>方向' + U.seg('board-set', 'dir', [['all', '全部'], ['out', '本站出发'], ['in', '到达本站']], f.dir) + '</label>' : '') +
      '<label>发起方' + U.seg('board-set', 'owner', [['all', '全部'], ['AGS', 'AGS'], ['SPX', 'SpeedX']], f.owner) + '</label>' +
      '<label>状态<select data-in="board-set" data-k="status">' + U.opts([['all', '全部状态']].concat(TS.FLOW.concat(['canceled']).map(function (k) { return [k, TS.STATUS[k].label]; })), f.status) + '</select></label>' +
      '<label class="check"><input type="checkbox" data-in="board-set" data-k="space"' + (f.space ? ' checked' : '') + '>有可用空间</label>' +
      '<label class="check"><input type="checkbox" data-in="board-set" data-k="mine"' + (f.mine ? ' checked' : '') + '>轮到我处理</label>' +
      '</div>') + '</section>';

    if (!list.length) {
      html += U.empty('truck', trips.length ? '没有符合条件的车次' : '这个站还没有和你有关的车次',
        trips.length ? '换一个筛选条件或搜索词试试。' : (ops ? '可以发起本站的第一趟车；对方发布共享车次后也会出现在这里。' : '有车次经过你这里时会出现在这里。'),
        trips.length ? U.btn('清除筛选', 'board-reset', {}, 'small') : (ops ? U.btn('发起车次', 'go', { to: '#/new' }, 'primary', 'plus') : ''));
    } else {
      var groups = {}, order = [];
      list.forEach(function (t) { var d = E.tripDay(t); if (!groups[d]) { groups[d] = []; order.push(d); } groups[d].push(t); });
      order.forEach(function (d) {
        html += '<div class="daygroup"><h3>' + (Math.abs(d) <= 2 ? E.dayName(d) + ' · ' : '') + E.dateFull(d) + '<small>' + groups[d].length + ' 趟</small></h3><div class="cards">' + groups[d].map(P.card).join('') + '</div></div>';
      });
    }
    return html + '<p class="basis foot">' + ic('info') + '<span>' + TS.RULES.timeText + ' 板位、路线和时间都是估算，实际以仓库装车和司机反馈为准。</span></p></div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
