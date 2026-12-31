/* The shell and the wiring: the header (station, role, notifications, guide), the navigation, the router, and the one
   place where clicks and typing become actions. Pages are plain functions that return HTML (TS.P); actions are plain
   functions keyed by name (TS.A), reached through attributes:
     data-act="x"     a click runs TS.A.x(el, event)          data-in="x"     typing or changing runs TS.A.x(el, event)
     data-enter="x"   Enter in that field runs TS.A.x(el)      data-keep="1"   what was typed survives a repaint
   The route is kept here (not only in the address bar), so the page also works where the address bar cannot be used. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  var app = TS.app = {};
  var cur = '';                       // the route on screen, e.g. "#/trip/T-1042?f=share"
  var lastPath = null;

  /* ================================================================== routes */
  function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function parse(hash) {
    var h = String(hash || '').replace(/^#/, ''), q = {}, i = h.indexOf('?');
    if (i >= 0) {
      h.slice(i + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[decode(p[0])] = decode(p[1] || ''); });
      h = h.slice(0, i);
    }
    if (h && h.charAt(0) !== '/') h = '/' + h;                          // "#billing" works like "#/billing"
    return { path: h, q: q };
  }
  function officeOnly(name) {
    var role = S.role();
    if (role.kind === 'ops' || role.kind === 'fin') return '';
    return '<div class="page">' + U.empty('lock', '「' + name + '」只对运营和财务开放', '仓库只看到本仓的装卸任务，司机只看到已确认的行程。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
  }
  var ROUTES = [
    [/^\/login$/, function () { return P.login(); }],
    [/^\/board$/, function () { return P.board(); }],
    [/^\/bookings$/, function () { return officeOnly('订单') || P.bookings(); }],
    [/^\/trip\/([^/]+)\/apply$/, function (m) { return P.apply(decode(m[1])); }],
    [/^\/trip\/([^/]+)$/, function (m) { return P.trip(decode(m[1])); }],
    [/^\/new$/, function () { return P.form(null); }],
    [/^\/edit\/([^/]+)$/, function (m) { return P.form(decode(m[1])); }],
    [/^\/requests$/, function () { return officeOnly('搭车申请') || P.requests(); }],
    [/^\/tasks$/, function () { return P.tasks(); }],
    [/^\/warehouse$/, function () { return P.warehouse(); }],
    [/^\/driver$/, function () { return P.driver(); }],
    [/^\/billing$/, function () { return P.billing(); }],
    [/^\/cw$/, function () { return P.cwList(); }],
    [/^\/cw\/([^/]+)$/, function (m) { return P.cw(decode(m[1])); }],
    [/^\/alloc$/, function () { return P.alloc(null); }],
    [/^\/alloc\/([^/]+)$/, function (m) { return P.alloc(decode(m[1])); }]
  ];
  function match(path) {
    for (var i = 0; i < ROUTES.length; i++) { var m = path.match(ROUTES[i][0]); if (m) return { fn: ROUTES[i][1], m: m }; }
    return null;
  }
  /* the page for a route, as HTML; null when there is no such page */
  P.page = function (hash) { var hit = match(parse(hash).path); return hit ? hit.fn(hit.m) : null; };

  /* ================================================================= sidebar */
  /* The way through the work: sections in the order the work goes, with the steps under each. A section with a
     number is a step of the day; one without is for looking things up. An item is [href, icon, label, badge]. */
  P.navFor = function (role) {
    var k = role.kind, erp = TS.CFG.erp, co = TS.CO[role.co] ? TS.CO[role.co].name : '';
    if (k === 'ops') return [
      { t: '今天', items: [['#/board', 'home', '工作台总览', '']] },
      { n: 1, t: '收单', en: 'Booking', items: [['#/board?f=inbox', 'spark', '粘贴消息，变成订单', ''], ['#/bookings', 'inbox', '订单列表', '']] },
      { n: 2, t: '配车', en: 'Planning', items: [['#/board?f=pool', 'box', '待配载的订单', 'pool'], ['#/new', 'plus', '发起新车次', ''], ['#/requests', 'share', '搭车申请', 'req']] },
      { n: 3, t: '跟车', en: 'Tracking', items: [['#/board?f=filters', 'truck', '车次列表', ''], ['#/tasks', 'clip', '我的待办', 'task']] },
      { n: 4, t: '结算', en: 'Billing', items: [['#/billing', 'dollar', '费用与账单', 'bill'], ['#/alloc', 'layers', '成本分摊', '']].concat(role.co === 'AGS' ? [['#/cw', 'upload', 'Push to ' + erp, 'cw']] : []) }
    ];
    if (k === 'fin') return [
      { n: 1, t: '对账', en: 'Billing', items: [['#/billing', 'dollar', '费用与账单', 'bill'], ['#/billing?f=ledger', 'lock', co + ' 内部账', ''], ['#/alloc', 'layers', '成本分摊', '']] },
      { n: 2, t: '开文件', en: erp, items: [['#/cw', 'upload', 'Push to ' + erp, 'cw']] },
      { n: 3, t: '规则与权限', en: 'Rules', items: [['#/billing?f=rule', 'sliders', '结算规则', ''], ['#/billing?f=matrix', 'eye', '谁能看到什么', ''], ['#/billing?f=openq', 'help', '待确认的规则', '']] },
      { t: '查看', items: [['#/tasks', 'clip', '我的待办', 'task'], ['#/board', 'truck', '车次', ''], ['#/bookings', 'inbox', '订单', '']] }
    ];
    if (k === 'wh') return [
      { n: 1, t: '装卸', en: 'Dock', items: [['#/warehouse', 'wh', '今天的装卸任务', 'task'], ['#/tasks', 'clip', '全部待办', '']] },
      { t: '查看', items: [['#/board', 'truck', '经过本仓的车次', '']] }
    ];
    return [
      { n: 1, t: '行程', en: 'Run', items: [['#/driver', 'route', '我的行程', 'task'], ['#/tasks', 'clip', '全部待办', '']] },
      { t: '查看', items: [['#/board', 'truck', '我的车次', '']] }
    ];
  };
  var SIDE_HINT = { ops: '按 ① → ④ 的顺序走：收单、配车、跟车、结算。蓝色数字是等你处理的件数。', fin: '按 ① → ③ 走：对账、开文件、规则。蓝色数字是等你处理的件数。',
                    wh: '这里只有经过你这个仓的任务。', driver: '这里只有已经确认的行程。' };
  /* which item of the sidebar the page on screen belongs to */
  function activeItem(nav, route) {
    var r = parse(route), all = [], f = r.q.f || '', i;
    nav.forEach(function (s) { s.items.forEach(function (it) { var x = parse(it[0]); all.push({ href: it[0], path: x.path, f: x.q.f || '' }); }); });
    function find(path, ff) { for (i = 0; i < all.length; i++) if (all[i].path === path && (ff == null || all[i].f === ff)) return all[i].href; return null; }
    var path = r.path;
    if (/^\/(trip|edit)\//.test(path)) return find('/board', 'filters') || find('/board', null);
    if (/^\/cw\//.test(path)) path = '/cw';
    if (/^\/alloc\//.test(path)) path = '/alloc';
    return find(path, f) || find(path, '') || find(path, null);
  }
  function badges(role) {
    var tasks = S.tasksFor(role.id, 'open'), n = {};
    function count(types) { return tasks.filter(function (t) { return types.indexOf(t.type) >= 0; }).length; }
    n.task = tasks.length;
    n.req = count(['approve_request', 'revise_request']);
    n.bill = count(['issue_bill', 'confirm_bill', 'settle_bill']);
    n.cw = count(['cw_push']);
    if (role.kind === 'ops') n.pool = P.todoBookings(role).filter(function (x) { return !x.st.req; }).length;
    return n;
  }
  P.sidebar = function (role, route) {
    var nav = P.navFor(role), on = activeItem(nav, route), n = badges(role);
    return '<aside class="side" id="side"><nav aria-label="主导航">' + nav.map(function (s) {
      return '<div class="side-sec' + (s.n ? '' : ' plain') + '"><h3>' + (s.n ? '<span class="stepno">' + s.n + '</span>' : '') + '<span>' + s.t + '</span>' + (s.en ? '<small>' + s.en + '</small>' : '') + '</h3><ul>' +
        s.items.map(function (it) {
          var c = it[3] ? n[it[3]] : 0, cur = it[0] === on;
          return '<li><a href="' + it[0] + '" class="' + (cur ? 'on' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + ic(it[1]) + '<span>' + it[2] + '</span>' + (c ? '<i class="n" aria-label="' + c + ' 件待处理">' + c + '</i>' : '') + '</a></li>';
        }).join('') + '</ul></div>';
    }).join('') + '</nav><div class="side-foot"><p>' + SIDE_HINT[role.kind] + '</p>' + U.btn('演示引导', 'guide-open', {}, 'small', 'play') + '</div></aside>';
  };

  /* ================================================================== sign in */
  /* The first page. A demo: there is nothing to type, "Sign in" goes straight in as the role shown on the card, and the
     role can be changed on the same card (or later, in the header). */
  var LOGIN = {
    AGS: [['ops', '运营', 'truck'], ['wh', '仓库', 'wh'], ['fin', '财务', 'dollar']],
    SPX: [['ops', '运营', 'truck'], ['wh', '仓库', 'wh']],
    DRV: []
  };
  function loginRole(L) { return L.co === 'DRV' ? 'driver' : L.co.toLowerCase() + '_' + L.kind; }
  function loginLocal(L) { return L.co !== 'DRV' && L.kind !== 'fin'; }
  function loginStart(open) {
    var now = S.role(), drv = now.kind === 'driver';
    return { co: drv ? 'DRV' : now.co, kind: drv ? 'ops' : now.kind, branch: now.branch || S.branch(), open: !!open };
  }
  function loginCard() {
    var L = V.login = V.login || loginStart(), seat = TS.seat(loginRole(L), loginLocal(L) ? L.branch : null);
    var mark = (LOGIN[L.co].filter(function (x) { return x[0] === L.kind; })[0] || [0, 0, 'truck'])[2];
    function pick(k, v, label, cls, icon) {
      var on = L[k] === v;
      return '<button type="button" class="' + (cls || '') + (on ? ' on' : '') + '" data-act="login-set" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + on + '">' + (icon ? ic(icon) : '') + label + '</button>';
    }
    function row(title, body) { return '<div class="lg-row"><span>' + title + '</span><div class="lg-pick">' + body + '</div></div>'; }
    return '<img class="lg-logo" src="' + TS.CFG.logo + '" width="340" height="170" alt="AGS Accelerated Global Solutions">' +
      '<div class="lg-title"><h1>' + TS.CFG.appName + '</h1><p>' + TS.CFG.partners + '</p></div>' +
      '<details class="lg-who" data-k="login"' + (L.open ? ' open' : '') + '><summary><span class="lg-ic ' + (L.co === 'SPX' ? 'spx' : 'ags') + '">' + ic(mark) + '</span><b>' + seat.label + '</b><span class="lg-ch">换角色' + ic('down') + '</span></summary><div class="lg-rows">' +
      row('公司', pick('co', 'AGS', TS.CO.AGS.name, 'ags') + pick('co', 'SPX', TS.CO.SPX.name, 'spx') + pick('co', 'DRV', '卡车公司', 'drv')) +
      (LOGIN[L.co].length ? row('岗位', LOGIN[L.co].map(function (x) { return pick('kind', x[0], x[1], '', x[2]); }).join('')) : '') +
      (loginLocal(L) ? row('站点', TS.BRANCH_ORDER.map(function (b) { return pick('branch', b, b, 'code'); }).join('')) : '') +
      '<p class="lg-desc">' + esc(seat.desc) + '</p></div></details>' +
      '<button type="button" class="btn primary lg-go" data-act="login-do">Sign in' + ic('right') + '</button>' +
      '<p class="lg-foot">演示 · 不需要密码 · 数据都是虚构的</p>';
  }
  P.login = function () {
    return '<div class="login"><picture class="lg-bg"><source media="(max-aspect-ratio: 17/25)" srcset="' + TS.CFG.photoTall + '"><img src="' + TS.CFG.photoWide + '" alt="AGS 的卡车"></picture>' +
      '<div class="lg-bar"><span class="lg-pad"></span></div><section class="lg-card" aria-label="Sign in">' + loginCard() + '</section></div>';
  };
  A['login-set'] = function (el) {
    var L = V.login, k = el.getAttribute('data-k');
    if (!L) return;
    L[k] = el.getAttribute('data-v'); L.open = true;
    if (k === 'co' && LOGIN[L.co].length && !LOGIN[L.co].some(function (x) { return x[0] === L.kind; })) L.kind = 'ops';
    /* only the card is painted again, the photo stays as it is */
    var card = document.querySelector('.lg-card'), focus = card && focusOf(card);
    if (!card) { app.render(); return; }
    card.innerHTML = loginCard();
    if (focus) refocus(focus);
  };
  A['login-do'] = function () {
    var L = V.login;
    if (!L) return;
    S.setRole(loginRole(L));
    if (loginLocal(L)) S.setBranch(L.branch);
    resetView(); clearToasts();
    app.go(S.role().home);
    if (!S.get().welcomed) welcome();
  };

  /* ================================================================== header */
  P.header = function (role) {
    var unread = S.unread(role.id), local = role.kind === 'ops' || role.kind === 'wh';
    return '<header class="top"><div class="top-in">' +
      '<button type="button" class="hbtn menu" data-act="nav-toggle" aria-label="打开或收起导航" aria-controls="side">' + ic('menu') + '</button>' +
      '<a class="brand" href="' + role.home + '" aria-label="Truck Share 首页"><span class="logo">' + ic('truck') + '</span><span class="wm"><span class="t">TRUCK</span><span class="s">SHARE</span></span>' +
      '<small>' + TS.CFG.partners + ' · 演示</small></a><span class="sp"></span>' +
      '<span class="clock" data-tip="演示时钟：每做一步往前走 1 分钟。所有时间统一按美中时间（' + TS.CFG.tz + '）显示。">' + ic('clock') + E.hm(S.now()) + ' ' + TS.CFG.tz + '</span>' +
      (local ? '<button type="button" class="stationbtn" data-act="station-open" aria-haspopup="dialog" data-tip="切换站点">' + ic('pin') + '<b>' + role.branch + '</b><span>' + TS.BRANCHES[role.branch].name + '站</span>' + ic('down') + '</button>'
        : '<span class="stationbtn all" data-tip="这个角色跨站点工作">' + ic('globe') + '<span>全部站点</span></span>') +
      '<button type="button" class="rolebtn" data-act="role-open" aria-haspopup="dialog">' + U.av(role, 'sm') + '<span class="g"><b>' + role.base + '</b><small>' + esc(role.person) + ' · 切换角色</small></span>' + ic('down') + '</button>' +
      '<button type="button" class="hbtn bell" data-act="bell-open" aria-haspopup="dialog" aria-label="通知' + (unread ? '，' + unread + ' 条未读' : '') + '" data-tip="通知">' + ic('bell') + (unread ? '<i class="n">' + unread + '</i>' : '') + '</button>' +
      '<button type="button" class="hbtn txt" data-act="guide-open" data-tip="按步骤带你走一遍">' + ic('play') + '<span>演示引导</span></button>' +
      '<button type="button" class="hbtn" data-act="reset-open" aria-label="重置演示" data-tip="重置演示：回到初始数据">' + ic('reset') + '</button>' +
      '</div><div class="stripe" aria-hidden="true"></div></header>';
  };
  A['nav-toggle'] = function () { V.navOpen = !V.navOpen; app.render(); };
  P.footer = function () {
    return '<footer class="foot">' + ic('info') + '<span>这是演示（Mockup）：车次、公司、客户和金额都是虚构的示例，不连接任何真实系统。你的操作只保存在这个浏览器里，点右上角的重置按钮可以恢复原样。</span></footer>';
  };

  /* --------------------------------------------------- what the header opens */
  function rolePop() {
    var me = S.role(), b = S.branch();
    function item(id) {
      var r = TS.seat(id, b), local = r.kind === 'ops' || r.kind === 'wh', tasks = S.tasksFor(id, 'open', b).length;
      return '<button type="button" class="roleitem' + (id === me.id ? ' on' : '') + '" data-act="seat" data-role="' + id + '" data-branch="' + (local ? b : '') + '">' + U.av(r) +
        '<span class="g"><b>' + r.label + '</b><small>' + esc(r.person) + ' · ' + esc(r.desc) + '</small></span>' +
        (id === me.id ? '<span class="tag accent">当前</span>' : tasks ? '<span class="you sm">' + tasks + ' 件待办</span>' : '') + '</button>';
    }
    return '<div class="pop-h"><b>切换角色</b><small>看每一方登录后看到的页面 · 现在在 ' + b + ' 站</small></div>' +
      '<div class="rolecols"><div><h4>' + U.co('AGS') + '</h4>' + ['ags_ops', 'ags_wh', 'ags_fin'].map(item).join('') + '</div>' +
      '<div><h4>' + U.co('SPX') + '</h4>' + ['spx_ops', 'spx_wh'].map(item).join('') + '<h4><span class="co drv">卡车公司</span></h4>' + item('driver') + '</div></div>' +
      '<p class="pop-f">' + ic('info') + '正式系统里每个人登录后只有自己的角色；这里可以随时切换，是为了演示各方怎么配合。</p>';
  }
  function stationPop() {
    var role = S.role();
    return '<div class="pop-h"><b>切换站点</b><small>每个站只看到和本站有关的车次、订单和任务</small></div>' + TS.BRANCH_ORDER.map(function (b) {
      var br = TS.BRANCHES[b], p = TS.seat(role.id, b), tasks = S.tasksFor(role.id, 'open', b).length;
      var trips = S.visibleTrips(role.id, b).filter(function (t) { return t.status !== 'done' && t.status !== 'canceled'; }).length;
      return '<button type="button" class="stitem' + (b === role.branch ? ' on' : '') + '" data-act="station" data-branch="' + b + '"><b class="code">' + b + '</b><span class="g"><b>' + br.name + '站</b><small>' + br.city + ' · ' + esc(p.person) + '</small></span>' +
        '<span class="soft">' + trips + ' 趟车</span>' + (tasks ? '<span class="you sm">' + tasks + ' 件待办</span>' : '') + '</button>';
    }).join('');
  }
  function notePop() {
    var role = S.role(), list = S.notesFor(role.id), unread = list.filter(function (x) { return !x.read; }).length;
    return '<div class="pop-h"><b>通知</b><small>' + role.label + (unread ? ' · ' + unread + ' 条未读' : ' · 都看过了') + '</small>' +
      (unread ? '<button type="button" class="linkbtn" data-act="notes-read">全部标为已读</button>' : '') + '</div>' +
      (list.length ? '<div class="notelist">' + list.slice(0, 14).map(function (x) {
        return '<button type="button" class="noteitem' + (x.read ? '' : ' unread') + '" data-act="note-open" data-id="' + x.id + '" data-trip="' + x.trip + '"><i class="dot"></i><span class="g"><span>' + esc(x.text) + '</span><small>' + x.trip + ' · ' + E.dt(x.at) + '</small></span></button>';
      }).join('') + '</div>' : '<p class="pop-f">还没有通知。别的角色做了和你有关的事，会出现在这里。</p>');
  }
  function openPop(el, cls, html) {
    var was = el.classList.contains('on'), r = el.getBoundingClientRect();
    U.closeLayer();
    if (was) return;
    U.layer().innerHTML = '<div class="scrim" data-act="layer-close" data-self="1"><div class="pop ' + cls + '" role="dialog" aria-label="' + esc(el.getAttribute('aria-label') || el.textContent || '') + '" style="top:' + Math.round(r.bottom + 8) +
      'px;right:' + Math.max(8, Math.round(document.documentElement.clientWidth - r.right)) + 'px">' + html + '</div></div>';
    el.classList.add('on');
  }
  A['role-open'] = function (el) { openPop(el, 'roles', rolePop()); };
  A['station-open'] = function (el) { openPop(el, 'stations', stationPop()); };
  A['bell-open'] = function (el) { openPop(el, 'notes', notePop()); };
  A['notes-read'] = function () { S.readAll(S.role().id); U.closeLayer(); app.render(); };
  A['note-open'] = function (el) {
    var role = S.role(), trip = S.trip(el.getAttribute('data-trip'));
    S.readOne(el.getAttribute('data-id'));
    U.closeLayer();
    app.go(trip && S.canSee(role.id, trip) ? '#/trip/' + trip.id : role.home);
  };

  /* ----------------------------------------------------------- demo guide */
  P.guide = function () {
    var erp = TS.CFG.erp;
    function go(label, role, branch, to, cls) { return U.btn(label, 'seat', { role: role, branch: branch || '', to: to || '' }, 'small ' + (cls || ''), 'play'); }
    var steps = [
      ['OP 的一天：左边的导航就是顺序', '左侧导航按 ① 收单 ② 配车 ③ 跟车 ④ 结算排好，每一段下面是具体步骤，蓝色数字是等你处理的件数。把消息粘贴进收单框，系统拆成订单；每票订单旁边就是最合适的车，一键加入或一键申请；每张车次卡片都写着下一步由谁处理。',
        go('AGS 运营 · ORD 的工作台', 'ags_ops', 'ORD', '#/board', 'primary')],
      ['AGS 发起一辆 53 尺车并发布空位', 'T-1042（ORD → IND → CMH）已经录好货，开放了 5 个板位。也可以自己发起一趟：选车、加站、选货，右边的装载图跟着变。',
        go('看 T-1042', 'ags_ops', 'ORD', '#/trip/T-1042') + go('发起新车次', 'ags_ops', 'ORD', '#/new')],
      ['SpeedX 切到自己的视角', 'SpeedX 只看到 AGS 已经发布的车：路线、时间、还能放几板。AGS 的客户、报价和成本都不显示。',
        go('SpeedX 运营 · ORD 看 T-1042', 'spx_ops', 'ORD', '#/trip/T-1042')],
      ['SpeedX 输入 3 板货，看匹配和装载图，提交申请', '在收单框点示例消息，或者在「待配载」里直接点「一键申请」。系统给出可申请、需要人工确认或明显不匹配，并说明原因。',
        go('SpeedX 运营的工作台', 'spx_ops', 'ORD', '#/board', 'primary')],
      ['AGS 审批，仓库和司机马上收到任务', 'AGS 在「轮到你」里一键接受。两边的仓库各自收到备货和装车任务，司机收到行程；每一方只看到和自己有关的内容。',
        go('AGS 运营：搭车申请', 'ags_ops', 'ORD', '#/requests') + go('AGS 仓库', 'ags_wh', 'ORD', '#/warehouse') + go('SpeedX 仓库', 'spx_wh', 'ORD', '#/warehouse') + go('司机', 'driver', '', '#/driver')],
      ['反过来：AGS 搭 SpeedX 的车', '今晚 SpeedX 的 T-2017 去 STL。AGS 有一票去 STL 的货在「待配载」里，点「一键申请」，换 SpeedX 来审批。',
        go('AGS 运营：待配载', 'ags_ops', 'ORD', '#/board') + go('SpeedX 运营：审批', 'spx_ops', 'ORD', '#/requests')],
      ['切换角色，验证费用权限', '两家只对「搭车费用」这一笔账，BILL 和 PAY trucker 分开。AGS 的客户报价、成本和毛利只有 AGS 能看到；仓库和司机没有费用页面。',
        go('AGS 财务', 'ags_fin', '', '#/billing') + go('SpeedX 运营', 'spx_ops', 'ORD', '#/billing') + go('AGS 仓库（看不到）', 'ags_wh', 'ORD', '#/billing')],
      ['成本分摊：车 → 货物行 → Booking', '合用一辆车，费用怎么算：把这辆车的成本分到车上的每一行货（带件数，细到包裹），再按 Booking 加起来。依据可以选托盘数、体积、重量或手动；换一个依据，数字一起重算。',
        go('T-1035 的成本分摊', 'ags_fin', '', '#/alloc/T-1035', 'primary') + go('结算规则', 'ags_fin', '', '#/billing?f=rule')],
      ['站到站，中间可以加站，一票货可以分段', '右上角切换站点，LAX、JFK、DFW、ATL 的用法一样。T-1048 从 ORD 经 DEN 换司机到 LAX。订单 618-20977397 从 LAX 到 IND 分两段：先搭 SpeedX 的 T-2014 到 ORD，再由 ORD 站配下一段。',
        go('T-1048 的路线', 'ags_ops', 'ORD', '#/trip/T-1048') + go('ORD 站接力的订单', 'ags_ops', 'ORD', '#/bookings') + go('AGS 运营 · LAX', 'ags_ops', 'LAX', '#/board')],
      ['多方沟通：按角色，代替微信群', '车次页的「参与方与分工」列出这条线上的每一方、各自负责什么、现在轮到谁。消息可以点名发给某个角色；每一站都能留评论，对方直接在下面回复。',
        go('T-2014 的参与方', 'ags_ops', 'ORD', '#/trip/T-2014?f=parties') + go('T-1042 每一站的评论', 'ags_wh', 'ORD', '#/trip/T-1042?f=route')],
      ['DO 派车单和 Push to ' + erp, '确认后的车次可以出 DO。AGS 把车次推送到 ' + erp + ' 开文件：一趟车是 Consol，每条订单是 Shipment，每段路是 Leg，费用带 Charge code。',
        go('T-1035 推送 ' + erp, 'ags_fin', '', '#/cw/T-1035') + go(erp + ' 列表', 'ags_fin', '', '#/cw') + go('T-1039 的车次页（DO）', 'ags_ops', 'ORD', '#/trip/T-1039')]
    ];
    return '<div class="drawer-h"><h2><span class="tile-ic sun">' + ic('play') + '</span>演示引导</h2><button type="button" class="hbtn x" data-act="layer-close" aria-label="关闭">' + ic('x') + '</button></div>' +
      '<div class="drawer-b"><p class="lead">每一步都有按钮，点了会切到对应的角色和页面。可以不按顺序；想重新来就点右上角的重置。</p><ol class="gsteps big">' +
      steps.map(function (s) { return '<li><b>' + s[0] + '</b><p>' + s[1] + '</p><div class="a">' + s[2] + '</div></li>'; }).join('') + '</ol>' +
      '<h4 class="sect">' + ic('layers') + '页面和数据结构怎么对应</h4>' + P.modelCard() +
      '<p class="basis">' + ic('info') + '<span>名称按产品的数据结构图对齐：一条订单可以搭几趟车，一趟车带很多条订单。</span></p></div>';
  };
  A['guide-open'] = function () {
    U.closeLayer();
    U.layer().innerHTML = '<div class="scrim dark" data-act="layer-close" data-self="1"><aside class="drawer" role="dialog" aria-modal="true" aria-label="演示引导">' + P.guide() + '</aside></div>';
  };
  P.welcome = function () {
    function card(n, t, x) { return '<div class="wcard"><span class="stepno">' + n + '</span><b>' + t + '</b><span>' + x + '</span></div>'; }
    return '<p class="lead">AGS 和 SpeedX 共用卡车空位的运营系统原型。左边的导航就是一天的顺序，照着 ① → ④ 走就行。里面的车次、客户和金额都是虚构的，可以随便点。</p>' +
      '<div class="wcards">' + card(1, '收单', '把消息粘贴进来，系统拆成订单，缺什么就问什么。') + card(2, '配车', '每票订单旁边就是最合适的车，一键加入或一键申请。') + card(3, '跟车', '每趟车都写着下一步由谁处理，卡在谁那里一目了然。') +
      card(4, '结算', '搭车费用两家对账，成本分摊到每票货，一键推送 ' + TS.CFG.erp + ' 开文件。') + '</div>' +
      '<div class="note sun">' + ic('users') + '<div><b>右上角可以切换站点和角色。</b>AGS 运营、SpeedX 运营、两家仓库、司机、AGS 财务，各自看到的页面不一样。现在是 ' + S.role().label + (S.role().branch ? ' 站' : '') + '。</div></div>';
  };
  function welcome() {
    S.setWelcomed();
    U.modal({ title: '欢迎使用卡车共享运营系统演示', icon: 'sun', body: P.welcome(), foot: U.btn('按步骤看演示引导', 'guide-open', {}, '', 'play') + U.btn('直接开始', 'layer-close', {}, 'primary', 'right') });
  }
  A['reset-open'] = function () {
    U.modal({ title: '重置演示', icon: 'reset', body: '<p class="lead">你在演示里做过的操作都会清掉，回到最初的数据（今天 ' + E.md(0) + '，演示时间 ' + E.hm(TS.CFG.demoNow) + '）。</p>' +
      '<div class="note">' + ic('info') + '<div>只影响这个浏览器里的演示数据，不会影响别人。</div></div>', foot: U.btn('取消', 'layer-close') + U.btn('重置演示', 'reset-do', {}, 'primary', 'reset') });
  };
  A['reset-do'] = function () {
    S.reset(); S.setWelcomed();
    resetView(); V.view3d = false;
    U.closeLayer(); clearToasts();
    app.go(S.role().home);
    U.toast('演示已重置，现在是 AGS 运营 · ORD 站。');
  };

  /* ========================================================= common actions */
  function resetView() {
    V.board = { day: 'near', dir: 'all', owner: 'all', status: 'all', space: false, mine: false, q: '' };
    V.ai = { text: '', busy: false, res: null, pick: {}, bk: null };
    V.bk = { tab: 'todo', q: '' };
    V.apply = null; V.form = null; V.cw = null;
    V.cm = { open: {}, reply: null };
    V.msg = { trip: null, to: {}, tab: 'all' };
    V.internal = false;
    V.bill = { tab: 'open' }; V.cwTab = 'todo';
    V.navOpen = false;
    lastPath = null;                                   // the next page is a new page, even at the same address
  }
  function clearToasts() { var t = document.getElementById('toasts'); if (t) t.innerHTML = ''; }
  A.go = function (el) { U.closeLayer(); app.go(el.getAttribute('data-to')); };
  A['layer-close'] = function () { U.closeLayer(); };
  A.view3d = function (el) { V.view3d = el.getAttribute('data-v') === '1'; app.render(); };
  /* look at the system as another role (and, for a role that belongs to a station, at that station) */
  A.seat = function (el) {
    var id = el.getAttribute('data-role'), branch = el.getAttribute('data-branch') || '', to = el.getAttribute('data-to') || '';
    if (!TS.ROLES[id]) return;
    var box = document.getElementById('ai-text'), text = el.getAttribute('data-keep') ? (box && box.value.trim()) || V.ai.text : '';
    S.setRole(id);
    if (branch) S.setBranch(branch);
    resetView();
    U.closeLayer(); clearToasts();
    var r = S.role();
    app.go(text ? '#/board' : to || r.home);
    U.toast('现在是 ' + r.label + '（' + r.person + '）看到的页面。');
    if (text) {                                   // the same message, read again for the seat it belongs to
      box = document.getElementById('ai-text');
      if (box) { box.value = text; run('ai-run', box, null); }
    }
  };
  A.station = function (el) {
    var b = el.getAttribute('data-branch'), path = parse(cur).path;
    if (!TS.BRANCHES[b]) return;
    S.setBranch(b);
    resetView();
    U.closeLayer(); clearToasts();
    app.go(/^\/(trip|edit|new|cw\/)/.test(path) ? S.role().home : '#' + path);
    U.toast('已切换到 ' + b + ' ' + TS.BRANCHES[b].name + '站。');
  };
  /* − and + beside a number */
  A.step = function (el) {
    var input = document.getElementById(el.getAttribute('data-for'));
    if (!input) return;
    var min = input.min === '' ? -Infinity : Number(input.min), max = input.max === '' ? Infinity : Number(input.max);
    var v = Math.max(min, Math.min(max, (Number(input.value) || 0) + Number(el.getAttribute('data-d'))));
    input.value = v;
    var btns = el.parentNode.querySelectorAll('button');
    if (btns.length === 2) { btns[0].disabled = v <= min; btns[1].disabled = v >= max; }
    var name = input.getAttribute('data-in');
    if (name) run(name, input, { type: 'change', target: input });
  };

  /* ============================================================== rendering */
  var tipFor = null;
  function hideTip() { var t = document.getElementById('tip'); tipFor = null; if (t) t.hidden = true; }
  function crashPage(e) {
    return '<div class="page">' + U.empty('alert', '这个页面没有显示出来', '演示程序在这里出了错：' + esc(e && e.message ? e.message : String(e)) + '。可以回到首页，或者重置演示数据。',
      '<div class="a">' + U.btn('回到首页', 'go', { to: S.role().home }, 'primary') + U.btn('重置演示', 'reset-open', {}, '', 'reset') + '</div>') + '</div>';
  }
  function setHash(hash) {
    try { if (location.hash !== hash) location.hash = hash; } catch (e) { /* a frame that may not touch its address: the route in memory is enough */ }
  }
  /* what has the keyboard's attention, so a repaint can give it back */
  function focusOf(scope) {
    var a = document.activeElement;
    if (!a || a === document.body || !scope.contains(a)) return null;
    var f = { id: a.id || '', sel: '', range: null };
    if (!f.id) {
      var sel = a.tagName.toLowerCase(), n = 0;
      for (var i = 0; i < a.attributes.length; i++) {
        var at = a.attributes[i];
        if (at.name.indexOf('data-') === 0 && at.name !== 'data-tip') { sel += '[' + at.name + '="' + String(at.value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]'; n++; }
      }
      if (!n) return null;
      f.sel = sel;
    }
    try { if (typeof a.selectionStart === 'number') f.range = [a.selectionStart, a.selectionEnd]; } catch (e) { /* a number field has no caret to read */ }
    return f;
  }
  function refocus(f) {
    var el = null;
    try { el = f.id ? document.getElementById(f.id) : document.getElementById('app').querySelector(f.sel); } catch (e) { el = null; }
    if (!el || el.disabled) return;
    try { el.focus({ preventScroll: true }); } catch (e) { return; }
    if (f.range) { try { el.setSelectionRange(f.range[0], f.range[1]); } catch (e2) { /* not a text field */ } }
  }
  /* repaint the page on screen. opt.fresh: a new page or a new seat, so nothing typed before is carried over */
  app.render = function (opt) {
    opt = opt || {};
    var el = document.getElementById('app'), r = parse(cur), hit = match(r.path), keep = {}, focus = null, i, body;
    if (!el) return;
    if (!hit) { cur = S.role().home; setHash(cur); r = parse(cur); hit = match(r.path); }
    if (!opt.fresh) {
      var ks = el.querySelectorAll('[data-keep][id]');
      for (i = 0; i < ks.length; i++) keep[ks[i].id] = ks[i].value;
      focus = focusOf(el);
    }
    try { body = hit.fn(hit.m); } catch (e) { if (root.console) console.error(e); body = crashPage(e); }
    var role = S.role();
    hideTip();
    el.innerHTML = r.path === '/login' ? '<main id="main">' + body + '</main>' : P.header(role) + '<div class="shell' + (V.navOpen ? ' nav-open' : '') + '">' + P.sidebar(role, cur) +
      '<div class="side-scrim" data-act="nav-toggle"></div><div class="main-col"><main id="main">' + body + '</main>' + P.footer() + '</div></div>';
    Object.keys(keep).forEach(function (id) { var x = document.getElementById(id); if (x && x.hasAttribute('data-keep') && x.value !== keep[id]) x.value = keep[id]; });
    if (focus) refocus(focus);
    var fb = document.getElementById('feedbox');
    if (fb) fb.scrollTop = fb.scrollHeight;
    document.title = 'Truck Share' + (r.path === '/login' ? '' : ' · ' + role.label);
  };
  function show() {
    var before = lastPath, r = parse(cur);
    app.render({ fresh: before !== r.path });               // the same page, another part of it: what was typed stays
    var t = r.q.f ? document.getElementById(r.q.f) : null;
    lastPath = r.path;
    if (t) {
      t.scrollIntoView({ block: 'start' });
      t.classList.add('flash');
      setTimeout(function () { t.classList.remove('flash'); }, 1600);
    } else if (before !== r.path) window.scrollTo(0, 0);
  }
  /* go to a page. Paints at once, so what follows (a toast, a dialog) lands on the new page */
  app.go = function (hash) {
    hash = hash || S.role().home;
    if (hash.charAt(0) !== '#') hash = '#' + hash;
    cur = hash;
    V.navOpen = false;
    setHash(hash);
    show();
  };
  app.route = function () { return cur; };

  function run(name, el, ev, arg) {
    var fn = A[name];
    if (!fn) { if (root.console) console.warn('no action: ' + name); return; }
    try { fn(el, ev || { type: 'click' }, arg); }
    catch (e) {
      if (root.console) console.error(e);
      U.toast('这一步没有完成，演示程序出了错。可以再试一次，或者点右上角的重置。', { tone: 'warn' });
    }
  }

  if (typeof document === 'undefined') return;                        // the checks load this file without a page

  /* ================================================================== events */
  var pointerDown = false, pending = [], composing = false, drag = null, hl = { id: null, scope: null };
  function closest(t, sel) { return t && t.closest ? t.closest(sel) : null; }
  function flush() { var p = pending; pending = []; p.forEach(function (f) { f(); }); }

  function onClick(ev) {
    var t = ev.target, el = closest(t, '[data-act]');
    hideTip();
    if (el && !(el.hasAttribute('data-self') && t !== el) && !el.disabled) run(el.getAttribute('data-act'), el, ev);
    var a = closest(t, 'a[href]');
    if (a && !ev.defaultPrevented && !ev.button && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey) {
      var href = a.getAttribute('href');
      if (href && href.charAt(0) === '#' && href.length > 1) { ev.preventDefault(); U.closeLayer(); app.go(href); }
    }
  }
  function textLike(el) { return el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio)$/.test(el.type)); }
  function onInput(ev) {
    var el = closest(ev.target, '[data-in]');
    if (!el || composing || ev.isComposing || !textLike(el)) return;      // selects and checkboxes speak through "change"
    run(el.getAttribute('data-in'), el, ev);
  }
  function onChange(ev) {
    var el = closest(ev.target, '[data-in]');
    if (!el) return;
    var name = el.getAttribute('data-in');
    if (!textLike(el)) { run(name, el, ev); return; }
    /* a text field reports its change when it loses focus, often because a button is being pressed. Wait until the
       press is over, so a repaint cannot take the button away from under the pointer */
    var later = function () { if (document.body.contains(el)) run(name, el, { type: 'change', target: el }); };
    if (pointerDown) pending.push(later); else setTimeout(later, 0);
  }
  function onKey(ev) {
    var t = ev.target;
    if (ev.key === 'Escape') {
      if (drag) endDrag(null);
      else if (U.layer() && U.layer().innerHTML) U.closeLayer();
      return;
    }
    if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229 || !t || !t.getAttribute) return;
    if (t.id === 'ai-text') { if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); run('ai-run', t, ev); } return; }
    var act = t.getAttribute('data-enter');
    if (act && !ev.shiftKey) { ev.preventDefault(); run(act, t, ev); }
  }

  /* ---------------------------------------------------------------- tooltip */
  function showTip(el) {
    var tip = document.getElementById('tip'), text = el.getAttribute('data-tip');
    if (!tip || !text) { hideTip(); return; }
    tipFor = el;
    tip.textContent = text;
    tip.hidden = false;
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var y = r.bottom + 8;
    if (y + h > vh - 8) y = r.top - h - 8;
    tip.style.left = Math.round(Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2))) + 'px';
    tip.style.top = Math.round(Math.max(8, y)) + 'px';
  }
  function onOver(ev) {
    var t = ev.target, el = closest(t, '[data-tip]');
    if (el !== tipFor) { if (el && !drag) showTip(el); else hideTip(); }
    /* a line of the manifest and its pallets on the floor plan light up together */
    var c = closest(t, '[data-row-cargo], .cg[data-cargo]'), id = c ? (c.getAttribute('data-row-cargo') || c.getAttribute('data-cargo')) : null, scope = c ? closest(c, '.panel, .modal') : null;
    if (id === hl.id && scope === hl.scope) return;
    if (hl.scope) {
      var old = hl.scope.querySelectorAll('.hl');
      for (var i = 0; i < old.length; i++) old[i].classList.remove('hl');
      hl.scope.classList.remove('has-hl');
    }
    hl = { id: scope ? id : null, scope: scope };
    if (id && scope) {
      var on = scope.querySelectorAll('[data-row-cargo="' + id + '"], .cg[data-cargo="' + id + '"]');
      for (var j = 0; j < on.length; j++) on[j].classList.add('hl');
      if (on.length > 1) scope.classList.add('has-hl');
    }
  }

  /* --------------------------------------- dragging freight on the floor plan */
  function svgX(ev) {                                           // where the pointer is along the trailer, in inches from the nose
    var r = drag.svg.getBoundingClientRect(), vw = Number(drag.svg.getAttribute('data-vw')) || r.width;
    return ((ev.clientX - r.left) * vw / Math.max(1, r.width) - Number(drag.svg.getAttribute('data-x0'))) / Number(drag.svg.getAttribute('data-k'));
  }
  function gapAt(x) {
    var rest = [], gs = drag.svg.querySelectorAll('.cg[data-drag]');
    for (var i = 0; i < gs.length; i++) if (gs[i] !== drag.g) rest.push({ a: Number(gs[i].getAttribute('data-gx0')), b: Number(gs[i].getAttribute('data-gx1')), gi: Number(gs[i].getAttribute('data-gi')) });
    rest.sort(function (p, q) { return p.gi - q.gi; });
    var idx = 0;
    rest.forEach(function (g) { if (x > (g.a + g.b) / 2) idx++; });
    var at = !rest.length ? 0 : idx === 0 ? rest[0].a : rest[idx - 1].b;
    return { idx: idx, at: at };
  }
  function startDrag() {
    drag.on = true;
    drag.g.classList.add('dragging');
    document.body.classList.add('is-dragging');
    hideTip();
    var ns = 'http://www.w3.org/2000/svg', y0 = Number(drag.svg.getAttribute('data-y0')), bh = Number(drag.svg.getAttribute('data-bh'));
    drag.mark = document.createElementNS(ns, 'line');
    drag.mark.setAttribute('class', 'dropmark');
    drag.mark.setAttribute('y1', y0 + 3); drag.mark.setAttribute('y2', y0 + bh - 3);
    drag.svg.appendChild(drag.mark);
    drag.tag = document.createElement('div');
    drag.tag.className = 'dragtag';
    drag.tag.textContent = drag.g.getAttribute('data-label') || '';
    document.body.appendChild(drag.tag);
  }
  function moveDrag(ev) {
    var g = gapAt(svgX(ev)), x = Number(drag.svg.getAttribute('data-x0')) + g.at * Number(drag.svg.getAttribute('data-k'));
    drag.idx = g.idx;
    drag.mark.setAttribute('x1', x); drag.mark.setAttribute('x2', x);
    drag.tag.style.left = (ev.clientX + 14) + 'px';
    drag.tag.style.top = (ev.clientY + 14) + 'px';
  }
  /* ev: where it was let go; null to call the drag off */
  function endDrag(ev) {
    var d = drag;
    drag = null;
    if (!d) return;
    if (d.on) {
      d.g.classList.remove('dragging');
      document.body.classList.remove('is-dragging');
      if (d.mark && d.mark.parentNode) d.mark.parentNode.removeChild(d.mark);
      if (d.tag && d.tag.parentNode) d.tag.parentNode.removeChild(d.tag);
    }
    if (!ev || !d.on || d.idx == null) return;
    var r;
    try { r = d.ctx === 'form' ? P.formReorder(d.id, d.idx) : S.reorder(d.ctx.split(':')[1], d.id, d.idx); }
    catch (e) { if (root.console) console.error(e); return; }
    if (!r || !r.ok) { U.toast((r && r.why) || '这批货不能放到那里。', { tone: 'warn' }); return; }
    if (r.same) return;
    app.render();
    U.toast(r.blocks ? '装载顺序已调整。注意：现在有货会被后面的货挡住，见装载图下面的提示。' : '装载顺序已调整，剩余空间已经重算。', r.blocks ? { tone: 'warn' } : {});
  }
  function onDown(ev) {
    pointerDown = true;
    if (ev.button) return;
    var g = closest(ev.target, '.cg[data-drag]'), svg = g ? closest(g, 'svg[data-ctx]') : null;
    if (!svg) return;
    drag = { g: g, svg: svg, id: g.getAttribute('data-cargo'), ctx: svg.getAttribute('data-ctx'), x: ev.clientX, y: ev.clientY, on: false, idx: null };
  }
  function onMove(ev) {
    if (!drag) return;
    if (!drag.on) {
      if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) < 6) return;
      startDrag();
    }
    ev.preventDefault();
    moveDrag(ev);
  }
  function onUp(ev) {
    pointerDown = false;
    if (drag) endDrag(ev.type === 'pointerup' ? ev : null);
    setTimeout(flush, 0);
  }

  /* ==================================================================== boot */
  function framed() { try { return window.self !== window.top; } catch (e) { return true; } }
  function start(saved) {
    var qs = parse('?' + String(location.search || '').replace(/^\?/, '')).q;
    if (!(saved && saved.st && S.adopt(saved.st))) S.load();
    if (qs.reset) S.reset();
    if (qs.seat) {
      var p = qs.seat.split('@');
      if (TS.ROLES[p[0]]) { S.setRole(p[0]); if (TS.BRANCHES[p[1]]) S.setBranch(p[1]); }
    }
    if (qs.quiet) S.setWelcomed();
    TS.CFG.framed = framed();
    document.body.insertAdjacentHTML('afterbegin', U.defs());

    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey);
    document.addEventListener('compositionstart', function () { composing = true; });
    document.addEventListener('compositionend', function (ev) {
      composing = false;
      var el = closest(ev.target, '[data-in]');
      if (el && textLike(el)) run(el.getAttribute('data-in'), el, { type: 'input', target: el });
    });
    document.addEventListener('mouseover', onOver);
    document.addEventListener('focusin', function (ev) { var el = closest(ev.target, '[data-tip]'); if (el && el.matches(':focus-visible')) showTip(el); });
    document.addEventListener('focusout', hideTip);
    document.documentElement.addEventListener('mouseleave', hideTip);
    window.addEventListener('scroll', hideTip, { passive: true });
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onUp, true);
    window.addEventListener('blur', function () { pointerDown = false; if (drag) endDrag(null); });
    window.addEventListener('hashchange', function () {
      var h = location.hash || '';
      if (decode(h) === decode(cur) || h.length < 2) return;                       // our own change, already on screen
      cur = h;
      U.closeLayer();
      show();
    });

    var hot = root.claude && root.claude.hot;                           // where the page is hosted: keep the demo across a reload
    if (hot && hot.snapshot) { try { hot.snapshot(function () { return { st: S.get(), route: cur }; }); } catch (e) { /* not offered here */ } }

    /* opened without a page in the address: the sign-in page comes first. A refresh keeps the page that was open */
    var first = saved && saved.route ? saved.route : (location.hash || ''), known = first.length > 1 && match(parse(first).path), direct = qs.quiet || qs.seat;
    if (direct || (known && S.get().welcomed)) {
      app.go(known ? first : S.role().home);
      if (!S.get().welcomed) welcome();
    } else app.go('#/login');
    TS.AI.refresh().then(function () { if (TS.AI.st.server) app.render(); });
  }
  function boot() {
    var hot = root.claude && root.claude.hot;
    if (hot && hot.ready) { try { hot.ready(function (d) { start(d || {}); }); return; } catch (e) { /* fall through */ } }
    start((hot && hot.data) || {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(typeof window !== 'undefined' ? window : globalThis);
