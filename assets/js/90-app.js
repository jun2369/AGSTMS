/* The shell and the wiring: signing in with an account, the header, the navigation, the router, and the one place where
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
  /* a page that is not for this role says so, and offers the way back */
  function closed(name) {
    return '<div class="page">' + U.empty('lock', '「' + name + '」不对你开放', '', U.btn('返回', 'go', { to: S.role().home }, 'primary')) + '</div>';
  }
  function opsOnly(name) { return S.role().kind === 'ops' ? '' : closed(name); }
  var ROUTES = [
    [/^\/login$/, function () { return P.login(); }],
    [/^\/(home|board)$/, function () { return P.home(); }],
    [/^\/(inbound|bookings)$/, function () { return P.inbound(); }],
    [/^\/plan$/, function () { return opsOnly('配车') || P.plan(); }],
    [/^\/requests$/, function () { V.q = { f: 'req' }; return opsOnly('搭车申请') || P.plan(); }],
    [/^\/trips$/, function () { return P.trips(); }],
    [/^\/trip\/([^/]+)\/apply$/, function (m) { return P.apply(decode(m[1])); }],
    [/^\/trip\/([^/]+)$/, function (m) { return P.trip(decode(m[1])); }],
    [/^\/new$/, function () { return P.form(null); }],
    [/^\/edit\/([^/]+)$/, function (m) { return P.form(decode(m[1])); }],
    [/^\/tasks$/, function () { return P.tasks(); }],
    [/^\/warehouse$/, function () { return P.warehouse(); }],
    [/^\/billing$/, function () { return P.billing(); }],
    [/^\/cw$/, function () { return P.cwList(); }],
    [/^\/cw\/([^/]+)$/, function (m) { return P.cw(decode(m[1])); }],
    [/^\/alloc$/, function () { return P.alloc(null); }],
    [/^\/alloc\/([^/]+)$/, function (m) { return P.alloc(decode(m[1])); }],
    [/^\/mail$/, function () { return opsOnly('邮件设置') || P.mail(); }]
  ];
  function match(path) {
    for (var i = 0; i < ROUTES.length; i++) { var m = path.match(ROUTES[i][0]); if (m) return { fn: ROUTES[i][1], m: m }; }
    return null;
  }
  /* the page for a route, as HTML; null when there is no such page */
  P.page = function (hash) { var r = parse(hash), hit = match(r.path); V.q = r.q; return hit ? hit.fn(hit.m) : null; };

  /* ============================================================== navigation */
  /* The way through the work, in the order the work goes. A number is a step of the day; `n` names the count that is
     shown beside it (P.counts). Every role has the order list: everybody sees every order. */
  P.navFor = function (role) {
    if (role.kind === 'ops') return [
      { k: 'home', href: '#/home', icon: 'home', label: '首页' },
      { k: 'inbound', no: 1, href: '#/inbound', icon: 'inbox', label: 'Inbound Order', short: 'Orders' },
      { k: 'plan', no: 2, href: '#/plan', icon: 'box', label: '配车', n: 'plan' },
      { k: 'trips', no: 3, href: '#/trips', icon: 'truck', label: '车次' },
      { k: 'bill', no: 4, href: '#/billing', icon: 'dollar', label: '结算', n: 'money' }
    ];
    if (role.kind === 'fin') return [
      { k: 'bill', href: '#/billing', icon: 'dollar', label: '账单', n: 'bill' },
      { k: 'alloc', href: '#/alloc', icon: 'layers', label: '成本分摊' },
      { k: 'cw', href: '#/cw', icon: 'upload', label: TS.CFG.erp, n: 'cw' },
      { k: 'inbound', href: '#/inbound', icon: 'inbox', label: 'Inbound Order', short: 'Orders' },
      { k: 'trips', href: '#/trips', icon: 'truck', label: '车次' }
    ];
    return [
      { k: 'dock', href: '#/warehouse', icon: 'wh', label: '装卸', n: 'dock' },
      { k: 'inbound', href: '#/inbound', icon: 'inbox', label: 'Inbound Order', short: 'Orders' }
    ];
  };
  function activeKey(role, route) {
    var p = parse(route).path, fin = role.kind === 'fin';
    if (/^\/alloc/.test(p)) return fin ? 'alloc' : 'bill';
    if (/^\/cw/.test(p)) return fin ? 'cw' : 'bill';
    if (/^\/billing/.test(p)) return 'bill';
    if (/^\/(inbound|bookings)/.test(p)) return 'inbound';
    if (/^\/(plan|requests|new)/.test(p) || /\/apply$/.test(p)) return 'plan';
    if (/^\/(trip|edit)/.test(p)) return role.kind === 'wh' ? 'dock' : 'trips';
    return fin ? 'bill' : role.kind === 'wh' ? 'dock' : /^\/mail/.test(p) ? '' : 'home';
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
  /* One button: the company's Microsoft account. Who may come in is decided by the e-mail address, and what somebody sees
     by the role of the account, never by a station. A demo: nothing is typed and nothing is asked, the button goes
     straight in with the account shown under it. */
  var MS_MARK = '<svg class="msmark" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>';
  function loginStart(open) { return { role: S.role().id, open: !!open }; }
  function loginCard() {
    var L = V.login = V.login || loginStart(), seat = TS.seat(L.role), d = TS.CFG.mailDomains;
    return '<img class="lg-logo" src="' + TS.CFG.logo + '" width="340" height="170" alt="AGS Accelerated Global Solutions">' +
      '<div class="lg-title"><h1>' + TS.CFG.appName + '</h1><p>' + TS.CFG.partners + '</p></div>' +
      '<button type="button" class="btn lg-go" data-act="login-do">' + MS_MARK + 'Sign in with ' + TS.CFG.sso + '</button>' +
      '<p class="lg-dom">公司邮箱登录 <b translate="no">@' + d.AGS + '</b> <span translate="no">@' + d.SPX + '</span></p>' +
      '<details class="lg-who" data-k="login"' + (L.open ? ' open' : '') + '><summary>' + U.av(seat, 'sm') + '<span class="g"><b>' + seat.label + '</b>' + U.mail(seat.person) + '</span><span class="lg-ch">换账号' + ic('down') + '</span></summary><div class="lg-rows">' +
      TS.ROLE_ORDER.map(function (id) {
        var x = TS.seat(id), on = id === L.role;
        return '<button type="button" class="lg-acct' + (on ? ' on' : '') + '" data-act="login-set" data-v="' + id + '" aria-pressed="' + on + '">' + U.av(x, 'sm') + '<span class="g"><b>' + x.label + '</b><small>' + esc(x.desc) + '</small></span>' + (on ? ic('check') : '') + '</button>';
      }).join('') + '</div></details>' +
      '<p class="lg-foot">演示 · 不需要密码 · 数据都是虚构的</p>';
  }
  P.login = function () {
    return '<div class="login"><picture class="lg-bg"><source media="(max-aspect-ratio: 17/25)" srcset="' + TS.CFG.photoTall + '"><img src="' + TS.CFG.photoWide + '" alt="AGS 的卡车"></picture>' +
      '<div class="lg-bar">' + P.langBtn() + '</div><section class="lg-card" aria-label="Sign in">' + loginCard() + '</section></div>';
  };
  A['login-set'] = function (el) {
    if (!V.login) return;
    V.login = { role: el.getAttribute('data-v'), open: false };
    /* only the card is painted again, the photo stays as it is */
    var card = document.querySelector('.lg-card');
    if (!card) { app.render(); return; }
    card.innerHTML = loginCard();
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(card);
    var go = card.querySelector('.lg-go');
    if (go) go.focus();
  };
  A['login-do'] = function () {
    S.setRole((V.login || loginStart()).role);
    S.setWelcomed();
    resetView(); clearToasts();
    app.go(S.role().home);
  };
  A['login-open'] = function () { V.login = loginStart(true); U.closeLayer(); clearToasts(); app.go('#/login'); };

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
    var role = S.role();
    function item(act, icon, label) { return '<button type="button" class="meitem" data-act="' + act + '">' + ic(icon) + label + '</button>'; }
    return '<div class="me-h">' + U.av(role) + '<span class="g"><b>' + role.label + '</b><small>' + U.mail(role.person) + '</small></span></div>' +
      (role.kind === 'ops' ? '<button type="button" class="meitem" data-act="go" data-to="#/mail">' + ic('mail') + '邮件设置</button>' : '') + item('login-open', 'swap', '切换账号') + item('guide-open', 'play', '演示引导') + item('reset-open', 'reset', '重置演示');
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
    var erp = TS.CFG.erp, d = S.get().demo || {};
    function go(label, role, to, cls) { return U.btn(label, 'seat', { role: role, to: to || '' }, 'small ' + (cls || ''), 'play'); }
    function list(steps, cls) { return '<ol class="gsteps ' + cls + '">' + steps.map(function (s) { return '<li><b>' + s[0] + '</b><div class="a">' + s[1] + '</div></li>'; }).join('') + '</ol>'; }
    return '<div class="drawer-h"><h2>演示引导</h2><button type="button" class="hbtn x" data-act="layer-close" aria-label="关闭">' + ic('x') + '</button></div><div class="drawer-b">' + list([
      ['所有人的订单都在一张表上', go('AGS 运营', 'ags_ops', '#/inbound', 'primary') + go('SpeedX 运营', 'spx_ops', '#/inbound') + go('AGS 仓库', 'ags_wh', '#/inbound')],
      ['AGS 发车次，开放空位', go('看 ' + d.main, 'ags_ops', '#/trip/' + d.main, 'primary') + go('发起车次', 'ags_ops', '#/new')],
      ['SpeedX 申请搭车', go('SpeedX 配车', 'spx_ops', '#/plan', 'primary')],
      ['AGS 审批，任务发给仓库', go('AGS 审批', 'ags_ops', '#/plan?f=req', 'primary')],
      ['仓库打标签、装车、发车、收货，每步可拍照', go('AGS 仓库', 'ags_wh', '#/warehouse', 'primary') + go('SpeedX 仓库', 'spx_wh', '#/warehouse')],
      ['费用：两家各看各的', go('AGS 财务', 'ags_fin', '#/billing', 'primary') + go('SpeedX 运营', 'spx_ops', '#/billing')]
    ], 'big') + '<h4 class="sect">还可以看</h4>' + list([
      ['反过来：AGS 搭 SpeedX 的车', go(d.back, 'ags_ops', '#/trip/' + d.back)],
      ['装载图：拖动、转向、撤销', go(d.main, 'ags_ops', '#/trip/' + d.main)],
      ['照片：取货、出车、到达', go(d.done, 'ags_ops', '#/trip/' + d.done + '?f=photo')],
      ['邮件设置：什么时候发给谁', go('邮件设置', 'ags_ops', '#/mail')],
      ['成本分摊到每票货', go(d.done, 'ags_fin', '#/alloc/' + d.done)],
      ['Push to ' + erp, go(d.done, 'ags_fin', '#/cw/' + d.done)]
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
    S.reset(); P.photoReset();
    resetView(); V.view3d = false; V.loadLine = false; V.hist = {};
    U.closeLayer(); clearToasts();
    app.go('#/login');
    U.toast('演示已重置。');
  };

  /* ========================================================= common actions */
  function resetView() {
    V.board = { day: 'near', hub: '', owner: 'all', status: 'all', space: false, q: '' };
    V.ai = { text: '', busy: false, res: null, pick: {}, bk: null };
    V.ord = { st: '', co: '', hub: '', mine: false, q: '' };
    V.dock = { f: '' };
    V.apply = null; V.form = null; V.cw = null; V.sel = null;
    V.cm = { open: {}, reply: null };
    V.msg = { trip: null, to: {}, tab: 'talk' };
    P.photoDraft(null);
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
  /* look at the system as another role */
  A.seat = function (el) {
    var id = el.getAttribute('data-role'), to = el.getAttribute('data-to') || '';
    if (!TS.ROLES[id]) return;
    var box = document.getElementById('ai-text'), text = el.getAttribute('data-keep') ? (box && box.value.trim()) || V.ai.text : '';
    var was = S.role(), from = cur;
    S.setRole(id);
    S.setWelcomed();
    resetView();
    U.closeLayer(); clearToasts();
    var r = S.role();
    if (text) V.ai.open = true;
    app.go(text ? '#/inbound' : to || r.home);
    U.toast('现在是 ' + r.label, was.id === r.id || /^#\/login/.test(from) ? {} : { btn: { label: '切回 ' + was.label, act: 'seat', data: { role: was.id, to: from } } });
    if (text) {                                   // the same message, read again for the company it belongs to
      box = document.getElementById('ai-text');
      if (box) { box.value = text; run('ai-run', box, null); }
    }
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
  /* repaint the page on screen. opt.fresh: a new page or another account, so nothing typed before is carried over */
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
  var pointerDown = false, pending = [], composing = false, hl = { id: null, scope: null };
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
  function textLike(el) { return el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|file)$/.test(el.type)); }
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
      if (P.drag.on()) P.drag.up(null);
      else if (U.layer() && U.layer().innerHTML) U.closeLayer();
      return;
    }
    if (!(t && (textLike(t) || t.tagName === 'SELECT')) && !(U.layer() && U.layer().innerHTML) && P.drag.key(ev)) { ev.preventDefault(); return; }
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
    if (P.drag.on()) { hideTip(); return; }
    var t = ev.target, el = closest(t, '[data-tip]');
    if (el !== tipFor) { if (el) showTip(el); else hideTip(); }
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

  /* dragging pallets on the floor plan lives in 66-load.js; it is told about the pointer here */
  function onDown(ev) { pointerDown = true; P.drag.down(ev); if (P.drag.held()) hideTip(); }
  function onMove(ev) { P.drag.move(ev); }
  function onUp(ev) {
    pointerDown = false;
    P.drag.up(ev.type === 'pointerup' ? ev : null, ev);
    setTimeout(flush, 0);
  }

  /* ==================================================================== boot */
  function framed() { try { return window.self !== window.top; } catch (e) { return true; } }
  function start(saved) {
    var qs = parse('?' + String(location.search || '').replace(/^\?/, '')).q;
    if (!(saved && saved.st && S.adopt(saved.st))) S.load();
    if (qs.reset) S.reset();
    if (TS.ROLES[qs.seat]) S.setRole(qs.seat);
    if (qs.quiet || TS.ROLES[qs.seat]) S.setWelcomed();                               // straight in, past the sign-in
    TS.CFG.framed = framed();
    if (TS.I18N && TS.I18N.boot) {
      if (qs.collect) TS.I18N.misses = {};                               // for tools: list what has no English yet
      TS.I18N.boot(qs.lang || (saved && saved.language) || '');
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
    document.addEventListener('touchmove', function (ev) { if (P.drag.on() && ev.cancelable) ev.preventDefault(); }, { passive: false });      // a finger that moves a pallet does not scroll the page
    window.addEventListener('blur', function () { pointerDown = false; P.drag.up(null); });
    window.addEventListener('hashchange', function () {
      var h = location.hash || '';
      if (decode(h) === decode(cur) || h.length < 2) return;                       // our own change, already on screen
      cur = h;
      U.closeLayer();
      show();
    });

    var hot = root.claude && root.claude.hot;                           // where the page is hosted: keep the demo across a reload
    if (hot && hot.snapshot) { try { hot.snapshot(function () { return { st: S.get(), route: cur, language: TS.I18N ? TS.I18N.lang : 'en' }; }); } catch (e) { /* not offered here */ } }

    /* opened without a page in the address: the sign-in page comes first. A refresh keeps the page that was open */
    var first = saved && saved.route ? saved.route : (location.hash || '');
    app.go(first.length > 1 && match(parse(first).path) ? first : qs.quiet || qs.seat ? S.role().home : '#/login');
    TS.AI.refresh().then(function () { if (TS.AI.st.server) app.render(); });
  }
  function boot() {
    var hot = root.claude && root.claude.hot;
    if (hot && hot.ready) { try { hot.ready(function (d) { start(d || {}); }); return; } catch (e) { /* fall through */ } }
    start((hot && hot.data) || {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(typeof window !== 'undefined' ? window : globalThis);
