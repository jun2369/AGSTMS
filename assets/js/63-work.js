/* The pages where work is picked up: the share requests of a station, everybody's to-do list, the dock's jobs
   (a dock only ever sees the freight that crosses its own floor) and the driver's runs (confirmed trips only). */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  function office(role) { return role.kind === 'ops' || role.kind === 'fin'; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (Number(f(x)) || 0); }, 0); }
  function note(tone, icon, html) { return '<div class="note ' + tone + '">' + ic(icon) + '<div>' + html + '</div></div>'; }
  function head(title, small) { return '<header class="pagehead"><h1>' + title + (small ? '<small>' + small + '</small>' : '') + '</h1></header>'; }
  function quiet(text) { return '<p class="quietline">' + ic('okc') + text + '</p>'; }
  function block(title, n, body) { return '<section class="block"><h2>' + title + (n ? '<i class="cnt">' + n + '</i>' : '') + '</h2>' + body + '</section>'; }
  function fold(title, body, open) { return '<details class="why"' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + body + '</details>'; }
  function whereNext(n, trip) { var k = n ? TS.ROLES[n.role].kind : ''; return k === 'wh' || k === 'driver' ? TS.ROLES[n.role].home : '#/trip/' + trip.id; }

  /* ================================================================= requests */
  function reqRow(q, role) {
    var trip = S.trip(q.trip), c = S.reqView(role.id, q).cargo, st = TS.REQ_STATUS[q.status], live = q.status === 'pending' || q.status === 'changes', acts = '', open = '#/trip/' + trip.id + '?f=share';
    var lv = live ? E.evaluate(trip, S.reqInput(q), { now: S.now() }).level : q.level, L = E.LEVELS[lv] || E.LEVELS.ok, mine = q.status === 'pending' && S.can(role.id, 'decide', trip);
    if (mine) acts = (lv === 'ok' ? U.btn('装载图', 'go', { to: open }, 'small') + U.btn('接受', 'req-accept', { req: q.id }, 'small primary', 'check') : U.btn('查看并决定', 'go', { to: open }, 'small primary', 'right'));
    else if (live && role.kind === 'ops' && q.from === role.co && q.branch === role.branch) {
      var task = S.get().tasks.filter(function (t) { return t.trip === trip.id && t.type === 'approve_request' && t.status === 'open'; })[0];
      if (q.status === 'changes') { mine = true; acts = U.btn('修改申请', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'edit'); }
      else acts = (task ? U.btn('提醒', 'nudge', { task: task.id }, 'small', 'bell') : '') + U.btn('撤回', 'req-withdraw', { req: q.id }, 'small ghost danger');
    }
    return '<div class="row' + (mine ? ' mine' : '') + '"><span class="qty ' + TS.CO[q.from].cls + '"><b>' + c.pallets + '</b>板</span><div class="g"><b>' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + '</b>' +
      '<small><a href="' + open + '">' + trip.id + '</a>' + U.co(trip.owner, '的车') + '<span>' + E.dayName(E.tripDay(trip)) + ' ' + E.hm(trip.stops[0].arrive) + '</span></small></div>' +
      '<span class="st">' + (live && q.status === 'pending' ? U.pill(L.tone, L.label, L.icon) : U.pill(st.tone, st.label)) + '</span>' + (acts ? '<div class="a">' + acts + '</div>' : '') + '</div>';
  }
  /* the requests of a station: theirs for our trucks, ours for theirs, and what is behind us */
  P.requestList = function (role) {
    var other = TS.CO[TS.other(role.co)].name;
    var all = S.get().requests.filter(function (q) { var t = S.trip(q.trip); return !!t && S.canSee(role.id, t) && (role.co === t.owner || role.co === q.from); });
    var live = all.filter(function (q) { return q.status === 'pending' || q.status === 'changes'; });
    var inbox = live.filter(function (q) { return S.trip(q.trip).owner === role.co; }), outbox = live.filter(function (q) { return q.from === role.co; });
    var past = all.filter(function (q) { return live.indexOf(q) < 0; }).sort(function (a, b) { return (b.decidedAt || b.at) - (a.decidedAt || a.at); });
    function rows(list) { return '<div class="rows">' + list.map(function (q) { return reqRow(q, role); }).join('') + '</div>'; }
    return block(other + ' 想搭我们的车', inbox.length, inbox.length ? rows(inbox) : quiet('没有等审批的申请')) +
      (outbox.length ? block('我们想搭 ' + other + ' 的车', outbox.length, rows(outbox)) : '') +
      (past.length ? fold('已结束（' + past.length + '）', rows(past.slice(0, 12))) : '');
  };

  /* ==================================================================== tasks */
  P.tasks = function () {
    var role = S.role(), open = S.tasksFor(role.id), done = S.tasksFor(role.id, 'done').slice(0, 8), waiting = [];
    if (office(role)) {
      S.visibleTrips(role.id).forEach(function (t) { S.tripTasks(t.id, role.id).forEach(function (k) { if (k.status === 'open' && !S.mine(k)) waiting.push(k); }); });
      waiting.sort(function (a, b) { return a.due - b.due; });
    }
    function rows(list) { return '<div class="rows">' + list.map(function (t) { return P.turnRow(t, { nudge: true }); }).join('') + '</div>'; }
    return '<div class="page"><a class="back" href="' + role.home + '">' + ic('left') + '返回</a>' + head('待办') +
      block('轮到你', open.length, open.length ? rows(open) : quiet('都处理完了')) +
      (waiting.length ? block('等别人处理', waiting.length, rows(waiting.slice(0, 20))) : '') +
      (done.length ? fold('最近完成（' + done.length + '）', '<div class="tasks">' + done.map(function (t) { return U.task(t, { trip: true }); }).join('') + '</div>') : '') + '</div>';
  };

  /* ================================================================ warehouse */
  function lp(trip, c, n) {
    var no = trip.id.replace(/^T-/, ''), line = trip.cargo.indexOf(c) + 1, tag = function (i) { return 'LP-' + no + '-' + line + '-' + (i < 10 ? '0' : '') + i; };
    return '<span class="lp">' + tag(1) + '</span>' + (n > 1 ? '<span class="soft">…</span><span class="lp">' + tag(n) + '</span>' : '');
  }
  function steps(list) {
    return list.length ? '<div class="steps">' + list.map(function (t) {
      var done = t.status === 'done', d = E.due(t.due, S.now());
      return '<div class="step ' + (done ? 'done' : 'now') + '"><span class="state">' + ic(done ? 'check' : U.taskIcon(t)) + '</span><div class="tx"><b>' + esc(t.title) + '</b><small class="' + (!done && d.late ? 'late' : '') + '">' +
        (done ? E.dt(t.doneAt) + ' 完成' : d.late ? d.text : '截止 ' + E.dt(t.due)) + '</small></div>' + (!done && S.mine(t) ? '<div class="end">' + U.taskActs(t) + '</div>' : '') + '</div>';
    }).join('') + '</div>' : '';
  }
  /* one job of the dock: when, how much, what to press; the lines and the drawing are one tap away */
  function job(trip, role, open) {
    var wh = role.wh, tasks = S.tripTasks(trip.id, role.id), plan = E.loadPlan(trip), run = ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0, html = '';
    trip.stops.filter(function (s) { return s.loc === wh && s.kind !== 'via'; }).forEach(function (s) {
      var pick = s.kind === 'pickup', lines = E.cargoOf(trip).filter(function (c) { return (pick ? c.from : c.to) === wh; });
      if (!lines.length) return;
      var mine = tasks.filter(function (t) { return t.data.loc === wh && (pick ? ['wh_stage', 'wh_load'] : ['wh_receive']).indexOf(t.type) >= 0; });
      var n = sum(lines, function (c) { return c.actual != null ? c.actual : c.pallets; }), delay = trip.delayMin || 0, act = s.act || {}, anchor = 'stop:' + wh + ':' + s.kind;
      var talk = S.comments(trip.id, anchor, role.id), said = talk.reduce(function (k, m) { return k + 1 + m.replies.length; }, 0), todo = talk.some(function (m) { return !m.resolved; });
      var at = act.arrive != null ? act.arrive : s.arrive + (pick ? 0 : delay);
      html += '<section class="panel job' + (mine.some(function (t) { return t.status === 'open'; }) ? ' live' : '') + '"><div class="jb-h"><div class="when"><b>' + E.hm(at) + '</b><small>' + E.dayName(E.dayOf(at)) + '</small></div>' +
        '<div class="g"><b>' + (pick ? '装 ' : '收 ') + n + ' 板 · ' + U.lane(trip) + '</b><small><a href="#/trip/' + trip.id + '">' + trip.id + '</a>' + U.co(trip.owner, '的车') + '<span>' + E.veh(trip).short + '</span>' + (trip.driver ? '<span>' + esc(trip.driver) + '</span>' : '') +
        (act.arrive != null ? '<span class="okk">车已到</span>' : delay && !pick ? '<span class="late">晚 ' + delay + ' 分钟</span>' : '') + '</small></div>' + U.status(trip) + '</div>' +
        '<div class="panel-b">' + (run ? steps(mine) : '<p class="quietline">' + ic('clock') + '还没有最终确认</p>') +
        fold('货物和装载位置', '<div class="rows">' + lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip), pt = E.ptype(c), q = c.actual != null ? c.actual : c.pallets;
          return '<div class="row line"><span class="qty ' + TS.CO[c.owner].cls + '"><b>' + q + '</b>板</span><div class="g"><b>' + (v.ref || v.desc ? esc([v.ref, v.desc].filter(Boolean).join(' · ')) : TS.CO[c.owner].name + ' 的货') + '</b><small>' + U.co(c.owner) +
            '<span>' + (pick ? '到 ' + TS.LOCS[c.to].code : '来自 ' + TS.LOCS[c.from].code) + '</span><span>' + pt.name + (c.stackable ? ' · 可叠' : '') + '</span>' + (c.actual != null && c.actual !== c.pallets ? '<span class="warn-t">计划 ' + c.pallets + ' 板</span>' : '') + '<span>' + lp(trip, c, q) + '</span></small></div></div>';
        }).join('') + '</div><div class="trailer-box">' + U.trailer(plan, { dim: function (c) { return (pick ? c.from : c.to) !== wh; } }) + '</div>', open) +
        fold('留言' + (said ? '（' + said + '）' : ''), P.thread(trip, anchor), todo) +
        '<div class="a">' + (run ? U.btn('DO 派车单', 'do-open', { trip: trip.id }, 'small ghost', 'file') : '') + (S.can(role.id, 'report', trip) ? U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small ghost', 'alert') : '') + '</div></div></section>';
    });
    return html;
  }
  function doneList(trips) {
    return trips.length ? fold('已完成（' + trips.length + '）', '<div class="rows">' + trips.map(function (t) {
      return '<a class="row slim" href="#/trip/' + t.id + '"><b class="tid">' + t.id + '</b><div class="g">' + U.lane(t) + '</div><span class="soft">' + E.dateFull(E.tripDay(t)) + '</span></a>';
    }).join('') + '</div>') : '';
  }
  P.warehouse = function () {
    var role = S.role(), wh = role.wh;
    if (role.kind !== 'wh') return '<div class="page">' + U.empty('wh', '这是仓库的页面', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    function at(t) { var s = t.stops.filter(function (x) { return x.loc === wh; })[0]; return s ? s.arrive : 0; }
    var trips = S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled'; }).sort(function (a, b) { return at(a) - at(b); });
    /* a truck is behind this dock when it has finished its run, or when the dock has done its part with it */
    function part(t) {
      var jobs = S.tripTasks(t.id, role.id).filter(function (k) { return /^wh_/.test(k.type); });
      return t.status === 'done' || (jobs.length && jobs.every(function (k) { return k.status !== 'open'; })) ? 'done' : jobs.length ? 'live' : 'soon';
    }
    function those(p) { return trips.filter(function (t) { return part(t) === p; }); }
    var live = those('live'), soon = those('soon'), done = those('done');
    return '<div class="page mid">' + head('今天的装卸', esc(E.locLabel(wh))) + (live.length ? live.map(function (t, i) { return job(t, role, i === 0); }).join('') : quiet('现在没有要装卸的车')) +
      (soon.length ? '<section class="block"><h2>之后的车</h2>' + soon.map(function (t) { return job(t, role); }).join('') + '</section>' : '') + doneList(done) + '</div>';
  };

  A['wh-stage'] = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    S.whStage(t.id); TS.app.render();
    U.toast('已确认备货。');
  };
  A['wh-load-open'] = function (el) {
    var t = S.task(el.getAttribute('data-task')), trip = S.trip(t.trip), role = S.role(), lines = E.cargoOf(trip).filter(function (c) { return c.from === t.data.loc; });
    var stop = trip.stops.filter(function (s) { return s.kind === 'pickup' && s.loc === t.data.loc; })[0], here = stop && stop.act && stop.act.arrive != null;
    U.modal({ title: '确认已装车 · ' + trip.id, icon: 'truck',
      body: '<input type="hidden" id="wl-task" value="' + t.id + '">' + (here ? '' : '<p class="quietline">' + ic('info') + '司机还没有打卡到达</p>') +
        '<p class="lead">实际装了几板？</p><div class="rows">' + lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip);
          return '<div class="row line"><div class="g"><b>' + (v.ref ? esc(v.ref) : TS.CO[c.owner].name + ' 的货') + '</b><small>' + U.co(c.owner) + '<span>到 ' + TS.LOCS[c.to].code + '</span><span>计划 ' + c.pallets + ' 板</span></small></div>' +
            U.stepper('wl-' + c.id, c.pallets, 0, c.pallets + 6, 'aria-label="实际装车板数"') + '</div>';
        }).join('') + '</div>' + U.field('备注（可选）', '<input type="text" id="wl-note" placeholder="例如 有 1 板破损，已拍照">', { id: 'wl-note', wide: true }),
      foot: U.btn('取消', 'layer-close') + U.btn('确认已装车', 'wh-load-do', {}, 'primary', 'check') });
  };
  A['wh-load-do'] = function () {
    var t = S.task(U.val('wl-task'));
    if (!t || t.status !== 'open') { U.closeLayer(); TS.app.render(); return; }
    var trip = S.trip(t.trip), actuals = {}, diff = false;
    E.cargoOf(trip).filter(function (c) { return c.from === t.data.loc; }).forEach(function (c) {
      var v = Number(U.val('wl-' + c.id));
      actuals[c.id] = isNaN(v) || v < 0 ? c.pallets : Math.round(v);
      if (actuals[c.id] !== c.pallets) diff = true;
    });
    S.whLoad(t.id, actuals, (U.val('wl-note') || '').trim());
    U.closeLayer(); TS.app.render();
    var n = S.nextStep(trip);
    if (diff) U.handoff('已确认装车。板数和计划不一样，已通知运营。', { role: TS.opsRole(trip.owner), branch: trip.branch }, '#/trip/' + trip.id + '?f=talk');
    else if (n && !S.mine(n)) U.handoff('已确认装车。', n, whereNext(n, trip));
    else U.toast('已确认装车。');
  };
  A['wh-recv-open'] = function (el) {
    var t = S.task(el.getAttribute('data-task')), trip = S.trip(t.trip), role = S.role(), lines = E.cargoOf(trip).filter(function (c) { return c.to === t.data.loc; });
    var stop = trip.stops.filter(function (s) { return s.kind === 'drop' && s.loc === t.data.loc; })[0], here = stop && stop.act && stop.act.arrive != null;
    U.modal({ title: '确认已收货 · ' + trip.id, icon: 'wh',
      body: '<input type="hidden" id="wr-task" value="' + t.id + '">' + (here ? '' : '<p class="quietline">' + ic('info') + '司机还没有打卡到达</p>') +
        '<div class="rows">' + lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip);
          return '<div class="row line"><span class="qty ' + TS.CO[c.owner].cls + '"><b>' + (c.actual != null ? c.actual : c.pallets) + '</b>板</span><div class="g"><b>' + (v.ref ? esc(v.ref) : TS.CO[c.owner].name + ' 的货') + '</b><small>' + U.co(c.owner) + (v.desc ? '<span>' + esc(v.desc) + '</span>' : '') + '</small></div></div>';
        }).join('') + '</div>' + U.field('备注（可选）', '<input type="text" id="wr-note" data-enter="wh-recv-do" placeholder="例如 已放中转区，等下一趟车">', { id: 'wr-note', wide: true }),
      foot: U.btn('取消', 'layer-close') + U.btn('确认已收货', 'wh-recv-do', {}, 'primary', 'check') });
  };
  A['wh-recv-do'] = function () {
    var t = S.task(U.val('wr-task'));
    if (!t || t.status !== 'open') { U.closeLayer(); TS.app.render(); return; }
    var trip = S.trip(t.trip);
    S.whReceive(t.id, (U.val('wr-note') || '').trim());
    U.closeLayer(); TS.app.render();
    var n = S.nextStep(trip);
    if (n && !S.mine(n)) U.handoff('已确认收货。', n, whereNext(n, trip)); else U.toast('已确认收货。');
  };

  /* =================================================================== driver */
  /* The runs as a table, one truck to a line: when it loads, where it goes, who drives, how it stands, what comes next
     and the button for it. A line opens to its stops with the comments, the navigation and the papers.
     In the address: ?f= which runs, ?d= whose, ?t= the open one (0: closed by hand). */
  var RUNS = [
    ['', '进行中', function (t) { return t.status !== 'done'; }],
    ['go', '待出发', function (t) { return t.status === 'confirmed' || t.status === 'loading'; }],
    ['road', '运输中', function (t) { return t.status === 'transit'; }],
    ['done', '已完成', function (t) { return t.status === 'done'; }]
  ];
  var LEFT = { pickup: '已发车', via: '已离开', drop: '已卸完' };
  function runHash(o) {
    var q = { f: V.q.f, d: V.q.d, t: '' };                             // another filter closes the open line
    Object.keys(o).forEach(function (k) { q[k] = o[k]; });
    var s = ['f', 'd', 't'].filter(function (k) { return q[k]; }).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    return '#/driver' + (s ? '?' + s : '');
  }
  function runNext(trip, role) {
    var ack = S.tripTasks(trip.id, role.id).filter(function (t) { return t.type === 'driver_ack' && t.status === 'open'; })[0], d = S.driverNext(trip);
    if (ack) return { text: '确认行程', small: '截止 ' + E.dt(ack.due), btn: U.btn('确认', 'driver-ack', { task: ack.id }, 'small primary', 'check') };
    if (!d) return { text: '全部送达' };
    if (d.waiting) return { text: d.stop.kind === 'pickup' ? '等仓库装车' : '等仓库收货', small: S.seatOf(d.waiting).label, wait: true, btn: U.btn('提醒', 'nudge', { task: d.waiting.id }, 'small', 'bell') };
    return { text: d.label, small: '计划 ' + E.dt(d.due), btn: U.btn(d.kind === 'arrive' ? '已到达' : LEFT[d.stop.kind], 'driver-step', { trip: trip.id }, 'small primary', d.kind === 'arrive' ? 'pin' : 'check') };
  }
  function runRow(trip, role, open) {
    var n = runNext(trip, role), late = trip.delayMin && trip.status === 'transit';
    var said = trip.stops.reduce(function (k, s) {                      // what is still being discussed at the stops
      return S.comments(trip.id, 'stop:' + s.loc + ':' + s.kind, role.id).reduce(function (m, c) { return c.resolved ? m : m + 1 + c.replies.length; }, k);
    }, 0);
    return '<tr class="run' + (open ? ' on' : '') + '" data-act="run-open" data-trip="' + trip.id + '">' +
      '<td class="c-when"><b>' + E.hm(trip.stops[0].arrive) + '</b><div class="s">' + E.dayName(E.tripDay(trip)) + '</div></td>' +
      '<td class="c-lane"><b>' + U.lane(trip) + '</b><div class="s">' + trip.id + (said ? '<span class="said">' + ic('msg') + said + '</span>' : '') + '</div></td>' +
      '<td class="c-who"><b>' + esc(trip.driver || '—') + '</b><div class="s">' + esc(trip.truckNo || '') + '</div></td>' +
      '<td class="c-qty"><b>' + sum(E.cargoOf(trip), function (c) { return c.actual != null ? c.actual : c.pallets; }) + '</b><small class="s">板</small></td>' +
      '<td class="c-st">' + U.status(trip) + (late ? '<div class="s late">晚 ' + trip.delayMin + ' 分钟</div>' : S.openExceptions(trip).length ? '<div class="s late">有异常</div>' : '') + '</td>' +
      '<td class="c-next' + (n.wait ? ' wait' : '') + '"><b>' + esc(n.text) + '</b>' + (n.small ? '<div class="s">' + n.small + '</div>' : '') + '</td>' +
      '<td class="c-act">' + (n.btn || '') + '</td>' +
      '<td class="c-x"><button type="button" class="hbtn x" data-act="run-open" data-trip="' + trip.id + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-label="停靠站和留言">' + ic('down') + '</button></td></tr>';
  }
  function runMore(trip, role) {
    var ex = trip.exec || { i: 0 }, rest = trip.stops.slice(Math.max(0, ex.i - (ex.phase === 'enroute' ? 1 : 0)));
    return '<tr class="run-more"><td colspan="8">' + U.stops(trip, { after: P.stopThread(trip) }) + '<div class="a">' + (trip.status === 'done' ? '' : U.navLink(rest, '导航')) +
      (S.can(role.id, 'report', trip) ? U.btn('报告延误', 'delay-open', { trip: trip.id }, 'small', 'clock') + U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small', 'alert') : '') +
      U.btn('DO 派车单', 'do-open', { trip: trip.id }, 'small', 'file') + U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small', 'right') + '</div></td></tr>';
  }
  P.driver = function () {
    var role = S.role(), q = V.q, who = q.d || '';
    if (role.kind !== 'driver') return '<div class="page">' + U.empty('truck', '这是司机的页面', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var all = S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled'; }).sort(function (a, b) { return a.stops[0].arrive - b.stops[0].arrive; });
    var names = all.map(function (t) { return t.driver; }).filter(function (n, i, l) { return n && l.indexOf(n) === i; }).sort();
    if (names.indexOf(who) < 0) who = '';
    var his = who ? all.filter(function (t) { return t.driver === who; }) : all, cur = RUNS.filter(function (r) { return r[0] === (q.f || ''); })[0] || RUNS[0], list = his.filter(cur[2]);
    if (cur[0] === 'done') list.reverse();
    V.run = q.t || (list.length === 1 ? list[0].id : '');                // the only run is shown open
    return '<div class="page">' + head('我的行程', '点一行，看停靠站、留言和派车单') + '<div class="toolbar">' +
      U.seg('run-set', 'f', RUNS.map(function (r) { return [r[0], r[1] + '<i>' + his.filter(r[2]).length + '</i>']; }), cur[0], '状态') + '<span class="sp"></span>' +
      (names.length > 1 ? '<select data-in="run-set" data-k="d" aria-label="司机">' + U.opts([['', '全部司机']].concat(names.map(function (n) { return [n, n]; })), who) + '</select>' : '') + '</div>' +
      (list.length ? '<div class="runs"><table class="run-t"><thead><tr><th>装车时间</th><th>路线</th><th>司机 · 拖车</th><th class="r">板数</th><th>状态</th><th>下一步</th><th></th><th></th></tr></thead><tbody>' +
        list.map(function (t) { return runRow(t, role, t.id === V.run) + (t.id === V.run ? runMore(t, role) : ''); }).join('') + '</tbody></table></div>' : quiet('现在没有要跑的行程')) + '</div>';
  };
  A['run-set'] = function (el) { var o = {}; o[el.getAttribute('data-k')] = el.tagName === 'SELECT' ? el.value : el.getAttribute('data-v'); TS.app.go(runHash(o)); };
  A['run-open'] = function (el) { var id = el.getAttribute('data-trip'); TS.app.go(runHash({ t: V.run === id ? '0' : id })); };
  A['driver-ack'] = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    S.driverAck(t.id); TS.app.render();
    U.toast(t.trip + '：行程已确认。');
  };
  A['driver-step'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id), d = S.driverNext(trip);
    if (!d) { TS.app.render(); return; }
    if (d.waiting) { U.toast('要先等仓库确认。', { tone: 'warn' }); return; }
    S.driverStep(id); TS.app.render();
    var n = S.nextStep(trip), said = trip.status === 'done' ? id + ' 全部送达，车次完成。' : d.kind === 'arrive' ? '已打卡：到达 ' + E.locLabel(d.stop.loc) + '。' : '已打卡：' + d.label + '。';
    if (n && !S.mine(n)) U.handoff(said, n, TS.ROLES[n.role].kind === 'fin' ? '#/trip/' + id + '?f=money' : whereNext(n, trip)); else U.toast(said);
  };
  /* ================================================== the DO (派车单 / Delivery Order) */
  /* The paper that goes with a confirmed trip: one DO number for the load, every stop, every line with its booking
     number. A sample of the document a real build would issue; it shows each reader only what that reader may see. */
  P.doNo = function (trip) { return 'DO-' + trip.id.replace(/^T-/, ''); };
  A['do-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), role = S.role();
    if (!trip || !S.canSee(role.id, trip)) return;
    var off = office(role), day = E.tripDay(trip), lines = E.cargoOf(trip), owner = TS.seat(TS.opsRole(trip.owner), trip.branch);
    var consol = off && role.co === 'AGS' && trip.cw && trip.cw.consolNo ? trip.cw.consolNo : '';
    var stops = trip.stops.map(function (s, i) {
      var l = TS.LOCS[s.loc], load = { AGS: 0, SPX: 0 };
      lines.forEach(function (c) { if (s.kind !== 'via' && (s.kind === 'pickup' ? c.from : c.to) === s.loc) load[c.owner] += c.actual != null ? c.actual : c.pallets; });
      var what = ['AGS', 'SPX'].filter(function (co) { return load[co]; }).map(function (co) { return TS.CO[co].name + ' ' + load[co] + ' 板'; }).join(' + ');
      return '<tr><td>' + (i + 1) + '</td><td><b>' + (s.kind === 'pickup' ? '提货 Pickup' : s.kind === 'via' ? '途经 Via' : '卸货 Delivery') + '</b></td><td><b>' + esc(l.name) + '</b><small>' + esc(l.city) + (s.note ? ' · ' + esc(s.note) : '') + '</small></td>' +
        '<td>' + (s.kind === 'pickup' ? E.dt(s.arrive) + '–' + E.hm(s.depart) : '预计 ' + E.dt(s.arrive + (trip.delayMin || 0))) + '</td><td>' + (what ? (s.kind === 'pickup' ? '装 ' : '卸 ') + what : '—') + '</td></tr>';
    }).join('');
    var cargo = lines.map(function (c, i) {
      var v = S.cargoView(role.id, c, trip), own = off && role.co === c.owner, n = c.actual != null ? c.actual : c.pallets;
      return '<tr><td>' + (i + 1) + '</td><td>' + (own && c.booking ? '<b>' + c.booking + '</b>' : c.req ? '<b>' + c.req + '</b>' : '—') + '</td><td>' + (v.ref ? esc(v.ref) : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>') + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') + '</td>' +
        '<td>' + TS.CO[c.owner].name + '</td><td class="r"><b>' + n + '</b></td><td class="r">' + E.num(c.weight) + '</td><td>' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + '<small>' + esc(E.locLabel(c.to)) + '</small></td><td>' + lp(trip, c, n) + '</td></tr>';
    }).join('');
    var notes = (trip.comments || []).filter(function (m) { return !m.parent && !m.resolved && m.anchor.indexOf('stop:') === 0; });
    U.modal({ title: '派车单 DO · ' + trip.id, icon: 'file', wide: true,
      body: '<div class="doc" id="doc"><div class="doc-h"><div class="brand"><span class="t">TRUCK</span><span class="s">SHARE</span><small>' + TS.CFG.partners + '</small></div>' +
        '<div class="doc-t"><b>派车单 DELIVERY ORDER</b><span>' + P.doNo(trip) + '</span><em class="doc-sample">演示样张 SAMPLE</em></div></div>' +
        U.kv([['DO #', '<b>' + P.doNo(trip) + '</b>'], ['Load / Consol', trip.id + (consol ? ' · ' + TS.CFG.erp + ' ' + esc(consol) : '')], ['日期 Date', E.dateFull(day)], ['开单方 Issued by', TS.CO[trip.owner].name + ' · ' + trip.branch + ' 站 · ' + esc(owner.person)],
          ['承运商 Carrier', esc(trip.carrier || '—')], ['司机 Driver', esc(trip.driver || '—') + (trip.truckNo ? ' · ' + esc(trip.truckNo) : '')], ['车型 Equipment', E.veh(trip).name],
          ['合计 Total', sum(lines, function (c) { return c.actual != null ? c.actual : c.pallets; }) + ' 板 · ' + E.num(sum(lines, function (c) { return c.weight; })) + ' lbs']]) +
        '<h4 class="sect">停靠 Stops</h4><div class="tablewrap"><table class="tbl"><thead><tr><th>#</th><th>作业</th><th>地点</th><th>时间</th><th>装 / 卸</th></tr></thead><tbody>' + stops + '</tbody></table></div>' +
        '<h4 class="sect">货物 Cargo</h4><div class="tablewrap"><table class="tbl"><thead><tr><th>#</th><th>Booking # / 申请号</th><th>运单号 · 货物</th><th>货主</th><th class="r">板数</th><th class="r">lbs</th><th>装 → 卸</th><th>板标签</th></tr></thead><tbody>' + cargo + '</tbody></table></div>' +
        (notes.length ? '<h4 class="sect">各站交接要求 Instructions</h4><ul class="doc-notes">' + notes.map(function (m) { return '<li><b>' + esc(S.anchorLabel(trip, m.anchor)) + '</b>：' + esc(m.text) + '（' + esc(m.who) + '）</li>'; }).join('') + '</ul>' : '') +
        '<div class="doc-sign"><div><span>发货仓 Shipper</span></div><div><span>司机 Driver</span></div><div><span>收货 Consignee</span></div></div>' +
        '</div>',
      foot: (TS.CFG.framed ? '' : '') + U.btn('关闭', 'layer-close', {}, TS.CFG.framed ? 'primary' : '') +
        (TS.CFG.framed ? '' : U.btn('打印 / 存为 PDF', 'do-print', {}, 'primary', 'file')) });
  };
  A['do-print'] = function () { try { window.print(); } catch (e) { U.toast('这里不能打印。把页面单独在浏览器里打开再试。', { tone: 'warn' }); } };
})(typeof window !== 'undefined' ? window : globalThis);
