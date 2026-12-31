/* The shell and the wiring: signing in as a role, the header, the navigation, the router, and the one place where
   clicks and typing become actions. Pages are plain functions that return HTML (TS.P); actions are plain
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
  /* a page that is not for this seat says so, and offers the way back */
  function closed(name) {
    return '<div class="page">' + U.empty('lock', '「' + name + '」不对你开放', '', U.btn('返回', 'go', { to: S.role().home }, 'primary')) + '</div>';
  }
  function officeOnly(name) { var k = S.role().kind; return k === 'ops' || k === 'fin' ? '' : closed(name); }
  function opsOnly(name) { return S.role().kind === 'ops' ? '' : closed(name); }
  var ROUTES = [
    [/^\/login$/, function () { return P.login(); }],
    [/^\/(home|board)$/, function () { return P.home(); }],
    [/^\/inbound$/, function () { return opsOnly('Inbound Order') || P.inbound(); }],
    [/^\/plan$/, function () { return opsOnly('配车') || P.plan(); }],
    [/^\/requests$/, function () { V.q = { f: 'req' }; return opsOnly('搭车申请') || P.plan(); }],
    [/^\/trips$/, function () { return P.trips(); }],
    [/^\/bookings$/, function () { return officeOnly('订单') || P.bookings(); }],
    [/^\/trip\/([^/]+)\/apply$/, function (m) { return P.apply(decode(m[1])); }],
    [/^\/trip\/([^/]+)$/, function (m) { return P.trip(decode(m[1])); }],
    [/^\/new$/, function () { return P.form(null); }],
    [/^\/edit\/([^/]+)$/, function (m) { return P.form(decode(m[1])); }],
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
  P.page = function (hash) { var r = parse(hash), hit = match(r.path); V.q = r.q; return hit ? hit.fn(hit.m) : null; };

  /* ============================================================== navigation */
  /* The way through the work, in the order the work goes. A number is a step of the day; `n` names the count that is
     shown beside it (P.counts). A dock and a driver have one page each and need no navigation. */
  P.navFor = function (role) {
    if (role.kind === 'ops') return [
      { k: 'home', href: '#/home', icon: 'home', label: '首页' },
      { k: 'inbound', no: 1, href: '#/inbound', icon: 'inbox', label: 'Inbound Order', short: 'Inbound', n: 'inbound' },
      { k: 'plan', no: 2, href: '#/plan', icon: 'box', label: '配车', n: 'plan' },
      { k: 'trips', no: 3, href: '#/trips', icon: 'truck', label: '车次' },
      { k: 'bill', no: 4, href: '#/billing', icon: 'dollar', label: '结算', n: 'money' }
    ];
    if (role.kind === 'fin') return [
      { k: 'bill', href: '#/billing', icon: 'dollar', label: '账单', n: 'bill' },
      { k: 'alloc', href: '#/alloc', icon: 'layers', label: '成本分摊' },
      { k: 'cw', href: '#/cw', icon: 'upload', label: TS.CFG.erp, n: 'cw' },
      { k: 'trips', href: '#/trips', icon: 'truck', label: '车次' }
    ];
    return [];
  };
  function activeKey(role, route) {
    var p = parse(route).path, fin = role.kind === 'fin';
    if (/^\/alloc/.test(p)) return fin ? 'alloc' : 'bill';
    if (/^\/cw/.test(p)) return fin ? 'cw' : 'bill';
    if (/^\/billing/.test(p)) return 'bill';
    if (/^\/(inbound|bookings)/.test(p)) return 'inbound';
    if (/^\/(plan|requests|new)/.test(p) || /\/apply$/.test(p)) return 'plan';
    if (/^\/(trip|edit)/.test(p)) return 'trips';
    return fin ? 'bill' : 'home';
  }
  function navItems(role, route, small) {
    var on = activeKey(role, route), n = P.counts(role);
    return P.navFor(role).map(function (x) {
      var c = x.n ? n[x.n] : 0, cur = x.k === on;
      return '<a href="' + x.href + '" class="' + (cur ? 'on' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + (x.no && !small ? '<span class="stepno">' + x.no + '</span>' : ic(x.icon)) +
        '<span>' + (small && x.short || x.label) + '</span>' + (c ? '<i class="n" aria-label="' + c + ' 件待处理">' + c + '</i>' : '') + '</a>';
    }).join('');
  }
  P.sidebar = function (role, route) { return P.navFor(role).length ? '<aside class="side"><nav aria-label="主导航">' + navItems(role, route) + '</nav></aside>' : ''; };
  P.bottomNav = function (role, route) { return P.navFor(role).length ? '<nav class="bnav" aria-label="主导航">' + navItems(role, route, true) + '</nav>' : ''; };

  /* ================================================================== sign in */
  /* Everybody signs in as one role and sees only what that role works with. A demo: there is nothing to type. */
  var LOGIN = {
    AGS: [['ops', '运营', 'truck'], ['wh', '仓库', 'wh'], ['fin', '财务', 'dollar']],
    SPX: [['ops', '运营', 'truck'], ['wh', '仓库', 'wh']],
    DRV: []
  };
  function loginRole(L) { return L.co === 'DRV' ? 'driver' : L.co.toLowerCase() + '_' + L.kind; }
  function loginLocal(L) { return L.co !== 'DRV' && L.kind !== 'fin'; }
  P.login = function () {
    var now = S.role();
    var L = V.login = V.login || { co: now.kind === 'driver' ? 'DRV' : now.co, kind: now.kind === 'driver' ? 'ops' : now.kind, branch: now.branch || S.branch() };
    var seat = TS.seat(loginRole(L), loginLocal(L) ? L.branch : null);
    function pick(k, v, label, cls, icon) {
      var on = L[k] === v;
      return '<button type="button" class="' + (cls || '') + (on ? ' on' : '') + '" data-act="login-set" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + on + '">' + (icon ? ic(icon) : '') + label + '</button>';
    }
    function row(title, body) { return '<div class="lg-row"><span>' + title + '</span><div class="lg-pick">' + body + '</div></div>'; }
    return '<div class="login"><div class="lg-top"><span class="brand"><span class="logo">' + ic('truck') + '</span><span class="wm"><span class="t">TRUCK</span><span class="s">SHARE</span></span></span><span class="sp"></span>' + P.langBtn() + '</div>' +
      '<section class="lg-card"><h1>选择你的角色</h1>' +
      row('公司', pick('co', 'AGS', TS.CO.AGS.name, 'ags') + pick('co', 'SPX', TS.CO.SPX.name, 'spx') + pick('co', 'DRV', '卡车公司', 'drv')) +
      (LOGIN[L.co].length ? row('岗位', LOGIN[L.co].map(function (x) { return pick('kind', x[0], x[1], '', x[2]); }).join('')) : '') +
      (loginLocal(L) ? row('站点', TS.BRANCH_ORDER.map(function (b) { return pick('branch', b, b, 'code'); }).join('')) : '') +
      '<p class="lg-desc">' + esc(seat.desc) + '</p>' + U.btn('进入 ' + seat.label, 'login-do', {}, 'primary big', 'right') + '</section>' +
      '<p class="lg-foot">演示 · 不需要密码 · 数据都是虚构的</p></div>';
  };
  A['login-set'] = function (el) {
    var L = V.login, k = el.getAttribute('data-k');
    if (!L) return;
    L[k] = el.getAttribute('data-v');
    if (k === 'co' && LOGIN[L.co].length && !LOGIN[L.co].some(function (x) { return x[0] === L.kind; })) L.kind = 'ops';
    app.render();
  };
  A['login-do'] = function () {
    var L = V.login;
    if (!L) return;
    S.setRole(loginRole(L));
    if (loginLocal(L)) S.setBranch(L.branch);
    S.setWelcomed();
    resetView(); clearToasts();
    app.go(S.role().home);
  };
  A['login-open'] = function () { V.login = null; U.closeLayer(); clearToasts(); app.go('#/login'); };

  /* ================================================================== header */
  P.header = function (role) {
    var unread = S.unread(role.id);
    return '<header class="top"><div class="top-in"><a class="brand" href="' + role.home + '" aria-label="首页"><span class="logo">' + ic('truck') + '</span><span class="wm"><span class="t">TRUCK</span><span class="s">SHARE</span></span></a><span class="sp"></span>' +
      P.langBtn() +
      '<button type="button" class="hbtn bell" data-act="bell-open" aria-haspopup="dialog" aria-label="通知' + (unread ? '，' + unread + ' 条未读' : '') + '">' + ic('bell') + (unread ? '<i class="n">' + unread + '</i>' : '') + '</button>' +
      '<button type="button" class="mebtn" data-act="me-open" aria-haspopup="dialog">' + U.av(role, 'sm') + '<b>' + role.label + '</b>' + ic('down') + '</button>' +
      '</div><div class="stripe" aria-hidden="true"></div></header>';
  };
  /* 中文 / English. The button names the language it switches to, in that language. */
  function en() { return !!TS.I18N && TS.I18N.lang === 'en'; }
  P.langBtn = function () {
    return '<button type="button" class="hbtn lang" data-act="lang" translate="no" aria-label="Switch language / 切换语言" title="' + (en() ? '切换到中文' : 'Switch to English') + '">' +
      ic('globe') + '<span>' + (en() ? '中文' : 'EN') + '</span></button>';
  };
  A.lang = function (el) {
    if (!TS.I18N) return;
    var to = el.getAttribute('data-lang') || (en() ? 'zh' : 'en');
    if (to === TS.I18N.lang) return;
    TS.I18N.set(to);
    app.render();
  };
  P.footer = function () { return '<footer class="foot">演示 · 车次、客户和金额都是虚构的</footer>'; };

  /* --------------------------------------------------- what the header opens */
  function mePop() {
    var role = S.role(), local = role.kind === 'ops' || role.kind === 'wh';
    function item(act, icon, label) { return '<button type="button" class="meitem" data-act="' + act + '">' + ic(icon) + label + '</button>'; }
    return '<div class="me-h">' + U.av(role) + '<span class="g"><b>' + role.label + '</b><small>' + esc(role.person) + '</small></span></div>' +
      (local ? '<div class="me-st"><span>站点</span><div class="seg">' + TS.BRANCH_ORDER.map(function (b) {
        return '<button type="button" class="' + (b === role.branch ? 'on' : '') + '" data-act="station" data-branch="' + b + '">' + b + '</button>';
      }).join('') + '</div></div>' : '') +
      item('login-open', 'swap', '切换身份') + item('guide-open', 'play', '演示引导') + item('reset-open', 'reset', '重置演示');
  }
  function notePop() {
    var role = S.role(), list = S.notesFor(role.id), unread = list.filter(function (x) { return !x.read; }).length;
    return '<div class="pop-h"><b>通知</b>' +
      (unread ? '<button type="button" class="linkbtn" data-act="notes-read">全部标为已读</button>' : '') + '</div>' +
      (list.length ? '<div class="notelist">' + list.slice(0, 14).map(function (x) {
        return '<button type="button" class="noteitem' + (x.read ? '' : ' unread') + '" data-act="note-open" data-id="' + x.id + '" data-trip="' + x.trip + '"><i class="dot"></i><span class="g"><span>' + esc(x.text) + '</span><small>' + x.trip + ' · ' + E.dt(x.at) + '</small></span></button>';
      }).join('') + '</div>' : '<p class="pop-f">还没有通知</p>');
  }
  A['me-open'] = function (el) { U.pop(el, 'me', mePop()); };
  A['bell-open'] = function (el) { U.pop(el, 'notes', notePop()); };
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
    function list(steps, cls) { return '<ol class="gsteps ' + cls + '">' + steps.map(function (s) { return '<li><b>' + s[0] + '</b><div class="a">' + s[1] + '</div></li>'; }).join('') + '</ol>'; }
    return '<div class="drawer-h"><h2>演示引导</h2><button type="button" class="hbtn x" data-act="layer-close" aria-label="关闭">' + ic('x') + '</button></div><div class="drawer-b">' + list([
      ['AGS 发起车次，发布空位', go('看 T-1042', 'ags_ops', 'ORD', '#/trip/T-1042', 'primary') + go('发起车次', 'ags_ops', 'ORD', '#/new')],
      ['SpeedX 看到这趟车', go('以 SpeedX 运营查看', 'spx_ops', 'ORD', '#/trip/T-1042', 'primary')],
      ['SpeedX 申请放 3 板', go('Inbound Order', 'spx_ops', 'ORD', '#/inbound', 'primary') + go('配车', 'spx_ops', 'ORD', '#/plan')],
      ['AGS 接受，仓库和司机收到任务', go('AGS 审批', 'ags_ops', 'ORD', '#/plan?f=req', 'primary') + go('AGS 仓库', 'ags_wh', 'ORD', '#/warehouse') + go('SpeedX 仓库', 'spx_wh', 'ORD', '#/warehouse') + go('司机', 'driver', '', '#/driver')],
      ['反过来：AGS 搭 SpeedX 的车', go('AGS 配车', 'ags_ops', 'ORD', '#/plan', 'primary') + go('SpeedX 审批', 'spx_ops', 'ORD', '#/plan?f=req')],
      ['费用：两家各看各的', go('AGS 财务', 'ags_fin', '', '#/billing', 'primary') + go('SpeedX 运营', 'spx_ops', 'ORD', '#/billing')]
    ], 'big') + '<h4 class="sect">还可以看</h4>' + list([
      ['成本分摊到每票货', go('T-1035', 'ags_fin', '', '#/alloc/T-1035')],
      ['Push to ' + erp, go('T-1035', 'ags_fin', '', '#/cw/T-1035')],
      ['一票货分两段走', go('订单 618-20977397', 'ags_ops', 'ORD', '#/bookings')],
      ['每一站留言和回复', go('T-1042 路线', 'ags_wh', 'ORD', '#/trip/T-1042?f=route')],
      ['其他站点：LAX', go('AGS 运营 · LAX', 'ags_ops', 'LAX', '#/home')]
    ], 'plain') + '<details class="more-d"><summary>数据结构</summary>' + P.modelCard() + '</details></div>';
  };
  A['guide-open'] = function () {
    U.closeLayer();
    U.layer().innerHTML = '<div class="scrim dark" data-act="layer-close" data-self="1"><aside class="drawer" role="dialog" aria-modal="true" aria-label="演示引导">' + P.guide() + '</aside></div>';
  };
  A['reset-open'] = function () {
    U.modal({ title: '重置演示', icon: 'reset', body: '<p class="lead">你做过的操作会清掉，回到最初的数据。只影响这个浏览器。</p>', foot: U.btn('取消', 'layer-close') + U.btn('重置演示', 'reset-do', {}, 'primary', 'reset') });
  };
  A['reset-do'] = function () {
    S.reset();
    resetView(); V.view3d = false;
    U.closeLayer(); clearToasts();
    app.go('#/login');
    U.toast('演示已重置。');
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
    V.login = null;
    lastPath = null;                                   // the next page is a new page, even at the same address
  }
  function clearToasts() { var t = document.getElementById('toasts'); if (t) t.innerHTML = ''; }
  A.go = function (el) { U.closeLayer(); app.go(el.getAttribute('data-to')); };
  A['layer-close'] = function () { U.closeLayer(); };
  A.tip = function (el) { showTip(el); };                               // a "?" also answers to a finger
  A.view3d = function (el) { V.view3d = el.getAttribute('data-v') === '1'; app.render(); };
  /* look at the system as another role (and, for a role that belongs to a station, at that station) */
  A.seat = function (el) {
    var id = el.getAttribute('data-role'), branch = el.getAttribute('data-branch') || '', to = el.getAttribute('data-to') || '';
    if (!TS.ROLES[id]) return;
    var box = document.getElementById('ai-text'), text = el.getAttribute('data-keep') ? (box && box.value.trim()) || V.ai.text : '';
    S.setRole(id);
    if (branch) S.setBranch(branch);
    S.setWelcomed();
    resetView();
    U.closeLayer(); clearToasts();
    var r = S.role();
    app.go(text ? '#/inbound' : to || r.home);
    U.toast('现在是 ' + r.label);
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
    app.go(/^\/(trip\/|edit|new|cw\/|alloc\/)/.test(path) ? S.role().home : '#' + path);
    U.toast('现在是 ' + S.role().label);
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
    return '<div class="page">' + U.empty('alert', '这个页面没有显示出来', esc(e && e.message ? e.message : String(e)),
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
  /* every <details> on the page with a name that survives a repaint: its place, counted among those with the same title */
  function eachFold(el, f) {
    var all = el.querySelectorAll('details'), seen = {};
    for (var i = 0; i < all.length; i++) {
      var key = all[i].getAttribute('data-k') || all[i].className, n = seen[key] = (seen[key] || 0) + 1;
      f(all[i], key + '#' + n);
    }
  }
  /* repaint the page on screen. opt.fresh: a new page or a new seat, so nothing typed before is carried over */
  app.render = function (opt) {
    opt = opt || {};
    var el = document.getElementById('app'), r = parse(cur), hit = match(r.path), keep = {}, focus = null, i, body;
    if (!el) return;
    if (!S.get().welcomed && r.path !== '/login') { cur = '#/login'; setHash(cur); r = parse(cur); hit = match(r.path); }
    if (!hit) { cur = S.role().home; setHash(cur); r = parse(cur); hit = match(r.path); }
    V.q = r.q;
    var folds = {};
    if (!opt.fresh) {
      eachFold(el, function (d, k) { folds[k] = d.open; });
      var ks = el.querySelectorAll('[data-keep][id]');
      for (i = 0; i < ks.length; i++) keep[ks[i].id] = ks[i].value;
      focus = focusOf(el);
    }
    try { body = hit.fn(hit.m); } catch (e) { if (root.console) console.error(e); body = crashPage(e); }
    var role = S.role(), nav = P.navFor(role).length;
    hideTip();
    el.innerHTML = r.path === '/login' ? '<main id="main">' + body + '</main>'
      : P.header(role) + '<div class="shell' + (nav ? '' : ' solo') + '">' + P.sidebar(role, cur) + '<div class="main-col"><main id="main">' + body + '</main>' + P.footer() + '</div></div>' + P.bottomNav(role, cur);
    document.body.classList.toggle('has-bnav', !!nav && r.path !== '/login');
    if (!opt.fresh) eachFold(el, function (d, k) { if (k in folds) d.open = folds[k]; });
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(el);
    Object.keys(keep).forEach(function (id) { var x = document.getElementById(id); if (x && x.hasAttribute('data-keep') && x.value !== keep[id]) x.value = keep[id]; });
    if (focus) refocus(focus);
    var fb = document.getElementById('feedbox');
    if (fb) fb.scrollTop = fb.scrollHeight;
    document.title = 'Truck Share' + (r.path === '/login' ? '' : ' · ' + role.label);
  };
  function show() {
    var before = lastPath, r = parse(cur);
    app.render({ fresh: before !== r.path });               // the same page, another tab of it: what was typed stays
    lastPath = parse(cur).path;
    if (before !== lastPath) window.scrollTo(0, 0);
  }
  /* go to a page. Paints at once, so what follows (a toast, a dialog) lands on the new page */
  app.go = function (hash) {
    hash = hash || S.role().home;
    if (hash.charAt(0) !== '#') hash = '#' + hash;
    cur = hash;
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
      U.toast('这一步没有完成，请再试一次，或者重置演示。', { tone: 'warn' });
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
    if (el && el.classList.contains('meitem')) U.closeLayer();                  // a menu closes on the choice made in it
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
    U.toast(r.blocks ? '顺序已调整，但有货会被挡住，见图下面的提示。' : '顺序已调整，剩余空间已重算。', r.blocks ? { tone: 'warn' } : {});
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
    if (qs.quiet || (qs.seat && TS.ROLES[qs.seat.split('@')[0]])) S.setWelcomed();     // straight in, past the sign-in
    TS.CFG.framed = framed();
    if (TS.I18N && TS.I18N.boot) {
      if (qs.collect) TS.I18N.misses = {};                               // for tools: list what has no English yet
      TS.I18N.boot(qs.lang || (saved && saved.lang) || '');
    }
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
    if (hot && hot.snapshot) { try { hot.snapshot(function () { return { st: S.get(), route: cur, lang: TS.I18N ? TS.I18N.lang : 'zh' }; }); } catch (e) { /* not offered here */ } }

    var first = saved && saved.route ? saved.route : (location.hash || '');
    app.go(first.length > 1 && match(parse(first).path) ? first : S.role().home);
    TS.AI.refresh().then(function () { if (TS.AI.st.server) app.render(); });
  }
  function boot() {
    var hot = root.claude && root.claude.hot;
    if (hot && hot.ready) { try { hot.ready(function (d) { start(d || {}); }); return; } catch (e) { /* fall through */ } }
    start((hot && hot.data) || {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(typeof window !== 'undefined' ? window : globalThis);
