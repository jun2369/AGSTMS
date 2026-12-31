/* The pages where work is picked up: the share requests of a station, everybody's to-do list, the dock's jobs
   (a dock only ever sees the freight that crosses its own floor) and the driver's run (confirmed trips only). */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  function office(role) { return role.kind === 'ops' || role.kind === 'fin'; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (Number(f(x)) || 0); }, 0); }
  function note(tone, icon, html) { return '<div class="note ' + tone + '">' + ic(icon) + '<div>' + html + '</div></div>'; }
  function head(icon, title, en, text, right) {
    return '<header class="pagehead"><div><h1>' + ic(icon) + title + (en ? '<small>' + en + '</small>' : '') + '</h1><p>' + text + '</p></div>' + (right ? '<div class="a">' + right + '</div>' : '') + '</header>';
  }
  function section(title, n, body, sub) { return '<section class="listsec"><h2>' + title + '<small>' + n + (sub ? ' · ' + sub : '') + '</small></h2>' + body + '</section>'; }
  function whereNext(n, trip) { var k = n ? TS.ROLES[n.role].kind : ''; return k === 'wh' || k === 'driver' ? TS.ROLES[n.role].home : '#/trip/' + trip.id; }

  /* ================================================================= requests */
  function reqRow(q, role) {
    var trip = S.trip(q.trip), c = S.reqView(role.id, q).cargo, st = TS.REQ_STATUS[q.status], live = q.status === 'pending' || q.status === 'changes';
    var lv = live ? E.evaluate(trip, S.reqInput(q), { now: S.now() }).level : q.level, L = E.LEVELS[lv] || E.LEVELS.ok, acts;
    if (q.status === 'pending' && S.can(role.id, 'decide', trip)) {
      acts = (lv === 'ok' ? U.btn('一键接受', 'req-accept', { req: q.id }, 'small primary', 'check') : '') +
        U.btn(lv === 'ok' ? '看装载图再决定' : '查看并决定', 'go', { to: '#/trip/' + trip.id + '?f=share' }, lv === 'ok' ? 'small' : 'small primary', 'right');
    } else if (live && role.kind === 'ops' && q.from === role.co && q.branch === role.branch) {
      var task = S.get().tasks.filter(function (t) { return t.trip === trip.id && t.type === 'approve_request' && t.status === 'open'; })[0];
      acts = (q.status === 'changes' ? U.btn('修改申请', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'edit') : task ? U.btn('提醒一下', 'nudge', { task: task.id }, 'small', 'bell') : '') +
        U.btn('撤回', 'req-withdraw', { req: q.id }, 'small ghost danger') + U.btn('打开', 'go', { to: '#/trip/' + trip.id + '?f=share' }, 'small ghost');
    } else acts = U.btn('打开车次', 'go', { to: '#/trip/' + trip.id + '?f=share' }, 'small ghost');
    return '<div class="rq ' + q.status + '"><div class="rq-main"><div class="rq-h"><b class="tid">' + q.id + '</b>' + U.co(q.from, '申请搭') + '<a href="#/trip/' + trip.id + '?f=share"><b>' + trip.id + '</b></a>' + U.lane(trip) +
      U.pill(st.tone, st.label) + (live ? U.pill(L.tone, '系统判断：' + L.label, L.icon) : '') + '</div>' +
      '<div class="rq-m">' + U.od(c) + '<span>' + ic('box') + c.pallets + ' 板' + (c.stackable ? ' · 可叠' : '') + '</span><span>' + ic('clock') + U.readyText(c) + '</span>' +
      '<span>' + ic('dollar') + TS.SETTLE[c.settle || 'bill'].short + (c.quote != null ? ' ' + E.usd(c.quote) : '') + '</span><span class="soft">' + esc(q.by) + ' · ' + E.dt(q.at) + ' 提交</span></div>' +
      (live && q.status === 'changes' && q.note ? '<p class="rq-s warn-t">' + ic('alert') + ' ' + TS.CO[trip.owner].name + ' 要求修改：' + esc(q.note) + '</p>' : live && q.summary ? '<p class="rq-s">' + esc(q.summary) + '</p>'
        : q.note ? '<p class="rq-s">' + TS.CO[trip.owner].name + '：' + esc(q.note) + '</p>' : '') + '</div><div class="rq-a">' + acts + '</div></div>';
  }
  P.requests = function () {
    var role = S.role(), mine = TS.CO[role.co].name, other = TS.CO[TS.other(role.co)].name;
    var all = S.get().requests.filter(function (q) { var t = S.trip(q.trip); return !!t && S.canSee(role.id, t) && (role.co === t.owner || role.co === q.from); });
    var live = all.filter(function (q) { return q.status === 'pending' || q.status === 'changes'; });
    var inbox = live.filter(function (q) { return S.trip(q.trip).owner === role.co; }), outbox = live.filter(function (q) { return q.from === role.co; });
    var past = all.filter(function (q) { return live.indexOf(q) < 0; }).sort(function (a, b) { return (b.decidedAt || b.at) - (a.decidedAt || a.at); });
    function rows(list) { return '<div class="rq-list">' + list.map(function (q) { return reqRow(q, role); }).join('') + '</div>'; }
    var html = '<div class="page">' + head('inbox', '搭车申请', 'Share requests', '对方想搭我们的车、我们想搭对方的车，都在这里。系统已经按空间、路线、时间和装卸顺序核对过；判断为「可申请」的可以一键接受。');
    html += section(other + ' 想搭 ' + mine + ' 的车', inbox.length + ' 个', inbox.length ? rows(inbox) : note('', 'okc', '没有等 ' + mine + ' 审批的申请。'), role.kind === 'ops' ? '等你审批' : '等运营审批');
    html += section(mine + ' 想搭 ' + other + ' 的车', outbox.length + ' 个', outbox.length ? rows(outbox) : note('', 'info', '没有在等对方答复的申请。' + (role.kind === 'ops' ? '想搭车：在工作台的「待配载」里点「一键申请」。' : '')), '等对方答复');
    html += section('已结束', past.length + ' 个', past.length ? rows(past.slice(0, 12)) : '<p class="soft">还没有处理过的申请。</p>');
    return html + '</div>';
  };

  /* ==================================================================== tasks */
  P.tasks = function () {
    var role = S.role(), open = S.tasksFor(role.id), done = S.tasksFor(role.id, 'done').slice(0, 8), waiting = [];
    if (office(role)) {
      S.visibleTrips(role.id).forEach(function (t) { S.tripTasks(t.id, role.id).forEach(function (k) { if (k.status === 'open' && !S.mine(k)) waiting.push(k); }); });
      waiting.sort(function (a, b) { return a.due - b.due; });
    }
    function list(ts, o) { return '<div class="tasks">' + ts.map(function (t) { return U.task(t, o); }).join('') + '</div>'; }
    var html = '<div class="page narrow">' + head('clip', '待办', 'To-do', '每件事都写明负责人、截止时间和下一步。轮到你的在最上面；卡在别人那里的，可以一键提醒。');
    html += section('轮到你处理', open.length + ' 件', open.length ? list(open, { trip: true }) : note('ok', 'okc', '<b>都处理完了。</b>有新任务时会出现在这里和右上角的通知里。'));
    if (office(role)) html += section('在等别人处理', waiting.length + ' 件', waiting.length ? list(waiting.slice(0, 20), { trip: true, nudge: true }) : '<p class="soft">没有卡在别人那里的事。</p>', '可以提醒');
    html += section('最近完成', done.length + ' 件', done.length ? list(done, { trip: true }) : '<p class="soft">还没有完成的任务。</p>');
    return html + '</div>';
  };

  /* ================================================================ warehouse */
  function lp(trip, c, n) {
    var no = trip.id.replace(/^T-/, ''), line = trip.cargo.indexOf(c) + 1, tag = function (i) { return 'LP-' + no + '-' + line + '-' + (i < 10 ? '0' : '') + i; };
    return '<span class="lp">' + tag(1) + '</span>' + (n > 1 ? '<span class="soft">…</span><span class="lp">' + tag(n) + '</span>' : '');
  }
  function steps(list, role) {
    return '<div class="steps">' + list.map(function (t) {
      var done = t.status === 'done', d = E.due(t.due, S.now());
      return '<div class="step ' + (done ? 'done' : 'now') + '"><span class="state">' + ic(done ? 'check' : U.taskIcon(t)) + '</span><div class="tx"><b>' + esc(t.title) + '</b><small class="' + (!done && d.late ? 'late' : '') + '">' +
        (done ? '完成于 ' + E.dt(t.doneAt) + (t.doneBy ? ' · ' + esc(t.doneBy) : '') : '截止 ' + E.dt(t.due) + ' · ' + d.text + (t.nudges ? ' · 被提醒 ' + t.nudges + ' 次' : '')) + '</small></div>' +
        (!done && S.mine(t) ? '<div class="end">' + U.taskActs(t) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function job(trip, role) {
    var wh = role.wh, tasks = S.tripTasks(trip.id, role.id), day = E.tripDay(trip), plan = E.loadPlan(trip), run = ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0, html = '';
    trip.stops.filter(function (s) { return s.loc === wh && s.kind !== 'via'; }).forEach(function (s) {
      var pick = s.kind === 'pickup', lines = E.cargoOf(trip).filter(function (c) { return (pick ? c.from : c.to) === wh; });
      if (!lines.length) return;
      var mine = tasks.filter(function (t) { return t.data.loc === wh && (pick ? ['wh_stage', 'wh_load'] : ['wh_receive']).indexOf(t.type) >= 0; });
      var n = sum(lines, function (c) { return c.actual != null ? c.actual : c.pallets; }), delay = trip.delayMin || 0, act = s.act || {};
      var wo = 'WO-' + trip.id.replace(/^T-/, '') + '-' + TS.LOCS[wh].code + (pick ? '-OUT' : '-IN');
      html += '<section class="panel job' + (mine.some(function (t) { return t.status === 'open'; }) ? ' live' : '') + '"><div class="job-h"><a class="tid" href="#/trip/' + trip.id + '">' + trip.id + '</a>' + U.status(trip) + U.flags(trip) + U.co(trip.owner, '的车') + U.lane(trip) +
        '<span class="sp"></span><span class="tag src" data-tip="仓库作业单：这趟车在本仓' + (pick ? '装' : '卸') + '的货">Warehouse Order ' + wo + '</span></div>' +
        '<div class="bigtime">' + (pick
          ? '<div><span>车辆到仓</span><b>' + E.tRel(s.arrive, 0) + '</b>' + (act.arrive != null ? '<small class="okk">实际 ' + E.hm(act.arrive) + ' 到</small>' : '') + '</div><div><span>装完发车</span><b>' + E.tRel(s.depart, 0) + '</b></div>'
          : '<div><span>预计到站</span><b>' + E.tRel(s.arrive + (act.arrive == null ? delay : 0), 0) + '</b>' + (act.arrive != null ? '<small class="okk">实际 ' + E.tRel(act.arrive, 0) + ' 到</small>' : delay ? '<small class="late">晚 ' + delay + ' 分钟</small>' : '') + '</div>') +
        '<div><span>本仓' + (pick ? '装' : '收') + '</span><b>' + n + ' 板</b></div><div><span>车型</span><b>' + E.veh(trip).short + '</b></div>' +
        (trip.driver ? '<div><span>司机</span><b>' + esc(trip.driver) + '</b>' + (trip.truckNo ? '<small>' + esc(trip.truckNo) + '</small>' : '') + '</div>' : '') + '</div>';
      html += '<div class="job-grid"><div class="g">' + (run ? steps(mine, role) : note('sun', 'info', '<b>预告：车次还没有最终确认。</b>确认后这里会出现备货和装车任务。')) +
        '<div class="tablewrap"><table class="tbl"><thead><tr><th>货主</th><th>运单号 · 货物</th><th class="r">板数</th><th>板型</th><th>' + (pick ? '去向' : '来自') + '</th><th>板标签 Handling Units</th></tr></thead><tbody>' +
        lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip), pt = E.ptype(c), q = c.actual != null ? c.actual : c.pallets;
          return '<tr><td>' + U.co(c.owner) + '</td><td>' + (v.ref || v.desc ? '<b>' + esc(v.ref || '未填运单号') + '</b>' + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>') + '</td>' +
            '<td class="r"><b>' + q + '</b>' + (c.actual != null && c.actual !== c.pallets ? '<small>计划 ' + c.pallets + '</small>' : '') + '</td><td>' + pt.name + (c.stackable ? '<small>可叠 2 层</small>' : '') + '</td>' +
            '<td>' + esc(E.locLabel(pick ? c.to : c.from)) + '</td><td>' + lp(trip, c, q) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<h4 class="sect">' + ic('msg') + '这一站的评论</h4>' + P.thread(trip, 'stop:' + wh + ':' + s.kind) + '</div>' +
        '<div class="g"><h4 class="sect">' + ic('grid') + (pick ? '装在哪：本仓的货是亮的' : '卸哪几板：本仓的货是亮的') + '</h4><div class="trailer-box">' + U.trailer(plan, { dim: function (c) { return (pick ? c.from : c.to) !== wh; } }) +
        '<div class="legend"><span><i class="l-ags"></i>AGS 的货</span><span><i class="l-spx"></i>SpeedX 的货</span><span class="faint">字母是卸货站 · 后卸的货靠车头</span></div></div>' +
        '<div class="a">' + (run ? U.btn('DO 派车单', 'do-open', { trip: trip.id }, 'small', 'file') : '') + (S.can(role.id, 'report', trip) ? U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small', 'alert') : '') +
        U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small ghost', 'right') + '</div></div></div></section>';
    });
    return html;
  }
  P.warehouse = function () {
    var role = S.role(), wh = role.wh;
    if (role.kind !== 'wh') return '<div class="page">' + U.empty('wh', '这是仓库的页面', '切换到「AGS 仓库」或「SpeedX 仓库」就能看到本仓的装卸任务。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    function at(t) { var s = t.stops.filter(function (x) { return x.loc === wh; })[0]; return s ? s.arrive : 0; }
    var trips = S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled'; }).sort(function (a, b) { return at(a) - at(b); });
    function openFor(t) { return S.tripTasks(t.id, role.id).some(function (k) { return k.status === 'open'; }); }
    var live = trips.filter(function (t) { return t.status !== 'done' && openFor(t); }), soon = trips.filter(function (t) { return t.status !== 'done' && !openFor(t); }), done = trips.filter(function (t) { return t.status === 'done'; });
    var open = S.tasksFor(role.id);
    var html = '<div class="page">' + head('wh', E.locLabel(wh) + ' · 装卸任务', 'Warehouse', '这里只有经过本仓的车：到仓时间、要装或要收哪几板、装在车上哪里。费用、客户和对方公司的内部信息不在这里。');
    html += '<div class="hero-stats flat"><div class="stat"><span class="tile-ic">' + ic('clip') + '</span><b class="num">' + open.length + '</b><span class="l">待办</span><small>' + (open.length ? '最早截止 ' + E.dt(open[0].due) : '都处理完了') + '</small></div>' +
      '<div class="stat"><span class="tile-ic">' + ic('truck') + '</span><b class="num">' + live.length + '</b><span class="l">进行中的车</span><small>要在本仓装或卸</small></div>' +
      '<div class="stat"><span class="tile-ic">' + ic('box') + '</span><b class="num">' + sum(live, function (t) { return sum(E.cargoOf(t).filter(function (c) { return c.from === wh || c.to === wh; }), function (c) { return c.pallets; }); }) + '</b><span class="l">板</span><small>这些车在本仓过手的货</small></div></div>';
    html += live.length ? live.map(function (t) { return job(t, role); }).join('') : note('ok', 'okc', '<b>现在没有要装卸的车。</b>车次确认后，备货和装车任务会出现在这里。');
    if (soon.length) html += '<h2 class="sub-h">之后的车<small>' + soon.length + ' 趟 · 没有待办</small></h2>' + soon.map(function (t) { return job(t, role); }).join('');
    if (done.length) html += '<h2 class="sub-h">已完成<small>' + done.length + ' 趟</small></h2><div class="donelist">' + done.map(function (t) {
      return '<a href="#/trip/' + t.id + '"><b>' + t.id + '</b>' + U.lane(t) + '<span class="soft">' + E.dateFull(E.tripDay(t)) + '</span>' + U.status(t) + '</a>';
    }).join('') + '</div>';
    return html + '</div>';
  };

  A['wh-stage'] = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    S.whStage(t.id); TS.app.render();
    U.toast(E.locLabel(t.data.loc) + ' 已确认备货，两家运营已经收到通知。');
  };
  A['wh-load-open'] = function (el) {
    var t = S.task(el.getAttribute('data-task')), trip = S.trip(t.trip), role = S.role(), lines = E.cargoOf(trip).filter(function (c) { return c.from === t.data.loc; });
    var stop = trip.stops.filter(function (s) { return s.kind === 'pickup' && s.loc === t.data.loc; })[0], here = stop && stop.act && stop.act.arrive != null;
    U.modal({ title: '确认已装车 · ' + trip.id, icon: 'truck', wide: true,
      body: '<input type="hidden" id="wl-task" value="' + t.id + '"><p class="lead">按实际装上车的板数填。和计划不一样时，系统会自动上报「货量变化」，两家运营马上知道，费用也按实际板数结算。</p>' +
        (here ? '' : note('', 'info', '司机还没有在本仓打卡到达。可以先确认，系统会按计划到仓时间记录。')) +
        '<div class="tablewrap"><table class="tbl"><thead><tr><th>货主</th><th>运单号 · 货物</th><th>去向</th><th class="r">计划</th><th>实际装车</th></tr></thead><tbody>' + lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip);
          return '<tr><td>' + U.co(c.owner) + '</td><td>' + (v.ref ? '<b>' + esc(v.ref) + '</b>' : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>') + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') + '</td><td>' + esc(E.locLabel(c.to)) + '</td>' +
            '<td class="r"><b>' + c.pallets + '</b> 板</td><td>' + U.stepper('wl-' + c.id, c.pallets, 0, c.pallets + 6, 'aria-label="实际装车板数"', true) + '</td></tr>';
        }).join('') + '</tbody></table></div>' + U.field('备注（可选）', '<input type="text" id="wl-note" placeholder="例如 有 1 板外包装破损，已拍照">', { id: 'wl-note', wide: true }),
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
    if (diff) U.handoff('已确认装车。实际板数和计划不一样，已自动上报「货量变化」。', { role: TS.opsRole(trip.owner), branch: trip.branch }, '#/trip/' + trip.id + '?f=exc');
    else if (n && !S.mine(n)) U.handoff('已确认装车，实际板数和计划一致。', n, whereNext(n, trip));
    else U.toast('已确认装车，实际板数和计划一致。');
  };
  A['wh-recv-open'] = function (el) {
    var t = S.task(el.getAttribute('data-task')), trip = S.trip(t.trip), role = S.role(), lines = E.cargoOf(trip).filter(function (c) { return c.to === t.data.loc; });
    var stop = trip.stops.filter(function (s) { return s.kind === 'drop' && s.loc === t.data.loc; })[0], here = stop && stop.act && stop.act.arrive != null;
    U.modal({ title: '确认已收货 · ' + trip.id, icon: 'wh',
      body: '<input type="hidden" id="wr-task" value="' + t.id + '">' + (here ? '' : note('', 'info', '司机还没有在本仓打卡到达。可以先确认，系统会按预计到站时间记录。')) +
        '<div class="tablewrap"><table class="tbl"><thead><tr><th>货主</th><th>运单号 · 货物</th><th class="r">应收</th></tr></thead><tbody>' + lines.map(function (c) {
          var v = S.cargoView(role.id, c, trip);
          return '<tr><td>' + U.co(c.owner) + '</td><td>' + (v.ref ? '<b>' + esc(v.ref) + '</b>' : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>') + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') + '</td><td class="r"><b>' + (c.actual != null ? c.actual : c.pallets) + '</b> 板</td></tr>';
        }).join('') + '</tbody></table></div>' + U.field('备注（可选）', '<input type="text" id="wr-note" data-enter="wh-recv-do" placeholder="例如 已放中转区，等下一趟车">', { id: 'wr-note', wide: true }),
      foot: U.btn('取消', 'layer-close') + U.btn('确认已收货', 'wh-recv-do', {}, 'primary', 'check') });
  };
  A['wh-recv-do'] = function () {
    var t = S.task(U.val('wr-task'));
    if (!t || t.status !== 'open') { U.closeLayer(); TS.app.render(); return; }
    var trip = S.trip(t.trip);
    S.whReceive(t.id, (U.val('wr-note') || '').trim());
    U.closeLayer(); TS.app.render();
    var n = S.nextStep(trip);
    if (n && !S.mine(n)) U.handoff('已确认收货，两家运营已经收到通知。', n, whereNext(n, trip)); else U.toast('已确认收货，两家运营已经收到通知。');
  };

  /* =================================================================== driver */
  function run(trip, role) {
    var tasks = S.tripTasks(trip.id, role.id), ack = tasks.filter(function (t) { return t.type === 'driver_ack' && t.status === 'open'; })[0];
    var d = S.driverNext(trip), ex = trip.exec, lines = E.cargoOf(trip), big;
    if (ack) big = U.btn('确认行程', 'driver-ack', { task: ack.id }, 'primary big', 'check') + '<small>确认后，两家运营会看到「司机已确认」。</small>';
    else if (!d) big = '<span class="tag ok">' + ic('okc') + '全部送达</span>';
    else if (d.waiting) {
      var w = S.seatOf(d.waiting);
      big = '<button type="button" class="btn primary big" disabled>' + ic('clock') + esc(d.label) + '</button><small>要等 ' + w.label + '（' + esc(w.person) + '）' + (d.stop.kind === 'pickup' ? '确认已装车' : '确认已收货') + '。</small>' +
        U.btn('提醒仓库', 'nudge', { task: d.waiting.id }, 'small', 'bell');
    } else big = U.btn(d.label, 'driver-step', { trip: trip.id }, 'primary big', d.kind === 'arrive' ? 'pin' : 'check') + '<small>计划 ' + E.dt(d.due) + '</small>';
    var rest = trip.stops.slice(Math.max(0, ex.i - (ex.phase === 'enroute' ? 1 : 0)));
    return '<section class="panel job live"><div class="job-h"><a class="tid" href="#/trip/' + trip.id + '">' + trip.id + '</a>' + U.status(trip) + U.flags(trip) + U.lane(trip) + '<span class="sp"></span>' +
      '<span class="soft">' + E.veh(trip).name + (trip.carrier ? ' · ' + esc(trip.carrier) : '') + (trip.truckNo ? ' · ' + esc(trip.truckNo) : '') + '</span></div>' +
      '<div class="runbox"><div class="run-next"><span class="k">' + ic('spark') + '下一步</span>' + big + '</div><div class="bigtime"><div><span>开始装车</span><b>' + E.tRel(trip.stops[0].arrive, 0) + '</b></div>' +
      '<div><span>全程</span><b>' + trip.stops.length + ' 站</b><small>' + E.num(E.routeMiles(trip.stops)) + ' mi</small></div><div><span>车上</span><b>' + sum(lines, function (c) { return c.actual != null ? c.actual : c.pallets; }) + ' 板</b><small>' + E.num(sum(lines, function (c) { return c.weight; })) + ' lbs</small></div></div></div>' +
      '<div class="job-grid"><div class="g">' + U.stops(trip, { after: P.stopThread(trip) }) + '</div><div class="g">' + U.map(trip, { truck: true }) +
      '<div class="a">' + U.navLink(rest, rest.length < trip.stops.length ? '导航剩下的路' : '在 Google 地图中导航') + (S.can(role.id, 'report', trip) ? U.btn('报告延误', 'delay-open', { trip: trip.id }, 'small', 'clock') + U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small', 'alert') : '') +
      U.btn('DO 派车单', 'do-open', { trip: trip.id }, 'small', 'file') + U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small ghost', 'right') + '</div></div></div></section>';
  }
  P.driver = function () {
    var role = S.role();
    if (role.kind !== 'driver') return '<div class="page">' + U.empty('truck', '这是司机的页面', '切换到「司机 / 调度」就能看到已确认的行程。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var trips = S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled'; }).sort(function (a, b) { return a.stops[0].arrive - b.stops[0].arrive; });
    var live = trips.filter(function (t) { return t.status !== 'done'; }), done = trips.filter(function (t) { return t.status === 'done'; });
    var html = '<div class="page">' + head('truck', '我的行程', 'Driver', '只有已经确认的行程：去哪几站、几点到、每站装卸多少板。到站和发车各点一下，两家运营和仓库就都知道了。');
    html += live.length ? live.map(function (t) { return run(t, role); }).join('') : note('ok', 'okc', '<b>现在没有要跑的行程。</b>运营确认车次后会出现在这里。');
    if (done.length) html += '<h2 class="sub-h">已完成<small>' + done.length + ' 趟</small></h2><div class="donelist">' + done.map(function (t) {
      return '<a href="#/trip/' + t.id + '"><b>' + t.id + '</b>' + U.lane(t) + '<span class="soft">' + E.dateFull(E.tripDay(t)) + '</span>' + U.status(t) + '</a>';
    }).join('') + '</div>';
    return html + '</div>';
  };
  A['driver-ack'] = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    S.driverAck(t.id); TS.app.render();
    U.toast(t.trip + '：行程已确认。');
  };
  A['driver-step'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id), d = S.driverNext(trip);
    if (!d) { TS.app.render(); return; }
    if (d.waiting) { U.toast('要等仓库确认' + (d.stop.kind === 'pickup' ? '已装车' : '已收货') + '，才能离开这一站。', { tone: 'warn' }); return; }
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
        '<p class="basis">' + ic('info') + '<span>演示样张，数据为示例。正式系统里 DO 会带公司抬头和条款，按 Booking # 关联订单，发给卡车公司，并收回电子签收（POD）。你现在看到的内容按「' + esc(role.label) + '」的权限显示。</span></p></div>',
      foot: (TS.CFG.framed ? '<span class="soft">' + ic('info') + ' 把这个页面单独在浏览器里打开，就可以打印或存为 PDF。</span><span class="sp"></span>' : '') + U.btn('关闭', 'layer-close', {}, TS.CFG.framed ? 'primary' : '') +
        (TS.CFG.framed ? '' : U.btn('打印 / 存为 PDF', 'do-print', {}, 'primary', 'file')) });
  };
  A['do-print'] = function () { try { window.print(); } catch (e) { U.toast('这里不能打印。把页面单独在浏览器里打开再试。', { tone: 'warn' }); } };
})(typeof window !== 'undefined' ? window : globalThis);
