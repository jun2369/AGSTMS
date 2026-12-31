/* The pages where work is picked up: the requests to share a truck, everybody's to-do list, and the warehouse: one table,
   a truck to a line, with the one thing to do next. A line opens to the freight, the drawing, the photos and the comments. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  function office(role) { return role.kind === 'ops' || role.kind === 'fin'; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (Number(f(x)) || 0); }, 0); }
  function quiet(text) { return '<p class="quietline">' + ic('okc') + text + '</p>'; }
  function block(title, n, body) { return '<section class="block"><h2>' + title + (n ? '<i class="cnt">' + n + '</i>' : '') + '</h2>' + body + '</section>'; }
  function fold(title, body, open) { return '<details class="why"' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + body + '</details>'; }
  /* after a step: whoever is next, where they would look at it */
  function passOn(text, trip) { var n = S.nextStep(trip); if (n && !S.mine(n)) U.handoff(text, n, U.placeFor(n.role, trip)); else U.toast(text); }

  /* ================================================================= requests */
  function reqRow(q, role) {
    var trip = S.trip(q.trip), c = S.reqView(role.id, q).cargo, st = TS.REQ_STATUS[q.status], live = q.status === 'pending' || q.status === 'changes', acts = '', open = '#/trip/' + trip.id + '?f=share';
    var lv = live ? E.evaluate(trip, S.reqInput(q), { now: S.now() }).level : q.level, L = E.LEVELS[lv] || E.LEVELS.ok, mine = q.status === 'pending' && S.can(role.id, 'decide', trip);
    if (mine) acts = (lv === 'ok' ? U.btn('装载图', 'go', { to: open }, 'small') + U.btn('接受', 'req-accept', { req: q.id }, 'small primary', 'check') : U.btn('查看并决定', 'go', { to: open }, 'small primary', 'right'));
    else if (live && role.kind === 'ops' && q.from === role.co) {
      var task = S.openTask(trip, 'approve_request');
      if (q.status === 'changes') { mine = true; acts = U.btn('修改申请', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'edit'); }
      else acts = (task ? U.btn('提醒', 'nudge', { task: task.id }, 'small', 'bell') : '') + U.btn('撤回', 'req-withdraw', { req: q.id }, 'small ghost danger');
    }
    return '<div class="row' + (mine ? ' mine' : '') + '"><span class="qty ' + TS.CO[q.from].cls + '"><b>' + c.pallets + '</b>板</span><div class="g"><b>' + U.lane(trip) + '</b>' +
      '<small><a href="' + open + '">' + trip.id + '</a>' + U.co(trip.owner, '的车') + '<span>' + E.dt(trip.stops[0].arrive) + ' 装车</span></small></div>' +
      '<span class="st">' + (live && q.status === 'pending' ? U.pill(L.tone, L.label, L.icon) : U.pill(st.tone, st.label)) + '</span>' + (acts ? '<div class="a">' + acts + '</div>' : '') + '</div>';
  }
  /* theirs for our trucks, ours for theirs, and what is behind us */
  P.requestList = function (role) {
    var other = TS.CO[TS.other(role.co)].name;
    var all = S.get().requests.filter(function (q) { var t = S.trip(q.trip); return !!t && S.canSee(role.id, t); });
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
    return '<div class="page"><a class="back" href="' + role.home + '">' + ic('left') + '返回</a><header class="pagehead"><h1>待办</h1></header>' +
      block('轮到你', open.length, open.length ? rows(open) : quiet('都处理完了')) +
      (waiting.length ? block('等别人处理', waiting.length, rows(waiting.slice(0, 20))) : '') +
      (done.length ? fold('最近完成（' + done.length + '）', '<div class="tasks">' + done.map(function (t) { return U.task(t, { trip: true }); }).join('') + '</div>') : '') + '</div>';
  };

  /* ================================================================ warehouse */
  /* what a truck is to this dock: the step it is at ('stage', 'load', 'go', 'recv'), 'done' when nothing is left to do, or
     'soon' while the plan can still change */
  var STEP = { wh_stage: 'stage', wh_load: 'load', wh_depart: 'go', wh_receive: 'recv' };
  function mineTask(trip, role) {
    return S.tripTasks(trip.id, role.id).filter(function (t) { return t.role === role.id && t.status === 'open' && STEP[t.type]; }).sort(function (a, b) { return S.DOCK.indexOf(a.type) - S.DOCK.indexOf(b.type); })[0] || null;
  }
  function stepOf(trip, role) { var t = mineTask(trip, role); return t ? STEP[t.type] : trip.status === 'done' ? 'done' : S.running(trip) ? (role.co === trip.owner ? 'wait' : 'done') : 'soon'; }
  var FILTERS = [['', '未完成', function (s) { return s !== 'done'; }], ['stage', '待备货'], ['load', '待装车'], ['go', '待发车'], ['recv', '待收货'], ['done', '已完成']];
  function inFilter(f, s) { return f[2] ? f[2](s) : s === f[0]; }
  /* the pallets this dock has to do with on a truck: its own company's when it rides along, everything on its own truck */
  function handled(trip, role) { return sum(E.cargoOf(trip), function (c) { return role.co === trip.owner || c.owner === role.co ? E.loaded(c) : 0; }); }
  function dockHash(o) {
    var q = { f: V.q.f, t: '' };                                       // another filter closes the open line
    Object.keys(o).forEach(function (k) { q[k] = o[k]; });
    var s = ['f', 't'].filter(function (k) { return q[k]; }).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    return '#/warehouse' + (s ? '?' + s : '');
  }
  function dockRow(trip, role, open) {
    var t = mineTask(trip, role), step = stepOf(trip, role), next = S.nextStep(trip), o = E.origin(trip), d = E.dest(trip), recv = trip.status === 'transit' || trip.status === 'done', at = recv ? (d.act && d.act.arrive != null ? d.act.arrive : d.arrive + (trip.delayMin || 0)) : o.arrive;
    var text = t ? { stage: '备货、贴标签', load: '装车', go: '发车', recv: '收货' }[step] : step === 'done' ? '已完成' : step === 'soon' ? '等确认' : next ? '等 ' + TS.ROLES[next.role].label : '';
    var small = t ? (E.due(t.due, S.now()).late ? '<div class="s late">' + E.due(t.due, S.now()).text + '</div>' : '<div class="s">截止 ' + E.dt(t.due) + '</div>') : '';
    var late = trip.delayMin && trip.status === 'transit', pics = (trip.photos || []).length;
    return '<tr class="run' + (open ? ' on' : '') + '" data-act="dock-open" data-trip="' + trip.id + '">' +
      '<td class="c-when"><b>' + E.hm(at) + '</b><div class="s">' + E.dayName(E.dayOf(at)) + (recv ? ' 到' : ' 装') + '</div></td>' +
      '<td class="c-lane"><b>' + U.lane(trip) + '</b><div class="s">' + trip.id + (pics ? '<span class="said">' + ic('camera') + pics + '</span>' : '') + '</div></td>' +
      '<td class="c-qty"><b>' + handled(trip, role) + '</b><small class="s">板</small></td>' +
      '<td class="c-who">' + U.chips(trip) + '</td>' +
      '<td class="c-st">' + U.status(trip) + (late ? '<div class="s late">晚 ' + E.dur(trip.delayMin) + '</div>' : S.openExceptions(trip).length ? '<div class="s late">有异常</div>' : '') + '</td>' +
      '<td class="c-next' + (t ? '' : ' wait') + '"><b>' + text + '</b>' + small + '</td>' +
      '<td class="c-act">' + (t ? U.taskActs(t) : '') + '</td>' +
      '<td class="c-x"><button type="button" class="hbtn x" data-act="dock-open" data-trip="' + trip.id + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-label="货物、照片和留言">' + ic('down') + '</button></td></tr>';
  }
  /* the open line: what is on it, where it stands on the floor, the photos, the comments at both ends */
  function dockMore(trip, role) {
    var lines = E.cargoOf(trip), run = S.running(trip), talk = ['origin', 'dest'].map(function (k) { var s = E[k](trip), a = 'stop:' + s.loc + ':' + s.kind; return { a: a, n: S.comments(trip.id, a, role.id) }; });
    var here = trip.status === 'transit' || trip.status === 'done' ? talk[1] : talk[0], said = sum(talk, function (x) { return sum(x.n, function (m) { return 1 + m.replies.length; }); });
    return '<tr class="run-more"><td colspan="8">' + U.dockSteps(trip) +
      '<div class="a dockacts">' + (S.can(role.id, 'label', trip) ? U.btn('打印标签', 'label-open', { trip: trip.id }, 'small', 'tag') : '') + (S.can(role.id, 'photo', trip) ? U.btn('拍照', 'photo-open', { trip: trip.id, phase: S.phaseNow(trip) }, 'small', 'camera') : '') +
      (run ? U.btn('DO 派车单', 'do-open', { trip: trip.id }, 'small', 'file') : '') + (S.can(role.id, 'report', trip) ? U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small', 'alert') : '') + U.btn('打开车次', 'go', { to: '#/trip/' + trip.id }, 'small', 'right') + '</div>' +
      '<div class="cols2"><div><h4 class="sect">货物</h4><div class="rows">' + lines.map(function (c) {
        var v = S.cargoView(role.id, c), pt = E.ptype(c), n = E.loaded(c);
        return '<div class="row line" data-row-cargo="' + c.id + '"><span class="qty ' + TS.CO[c.owner].cls + '"><b>' + n + '</b>板</span><div class="g"><b>' + esc([v.ref, v.desc].filter(Boolean).join(' · ') || TS.CO[c.owner].name + ' 的货') + '</b><small>' +
          (c.booking ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + c.booking + '">' + c.booking + '</button>' : '') + (pt.id === 'std' ? '' : '<span>' + pt.name + '</span>') + (c.stackable ? '<span>可叠</span>' : '') +
          (c.actual != null && c.actual !== c.pallets ? '<span class="warn-t">计划 ' + c.pallets + ' 板</span>' : '') + '<span class="lp">' + S.labelSpan(trip, c) + '</span></small></div></div>';
      }).join('') + '</div></div><div><h4 class="sect">装载图</h4><div class="trailer-box">' + U.trailer(E.loadPlan(trip)) + '</div></div></div>' +
      (run ? '<h4 class="sect">照片</h4>' + P.photoStrip(trip, role) : '') + fold('留言' + (said ? '（' + said + '）' : ''), P.thread(trip, here.a), here.n.some(function (m) { return !m.resolved; })) + '</td></tr>';
  }
  P.warehouse = function () {
    var role = S.role();
    if (role.kind !== 'wh') return '<div class="page">' + U.empty('wh', '这是仓库的页面', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var hub = S.get().hub, all = S.visibleTrips(role.id).filter(function (t) { return t.status !== 'canceled' && (!hub || S.touches(t, hub)); });
    var cur = FILTERS.filter(function (f) { return f[0] === (V.q.f || ''); })[0] || FILTERS[0];
    var list = all.filter(function (t) { return inFilter(cur, stepOf(t, role)); }).sort(function (a, b) {
      var x = mineTask(a, role), y = mineTask(b, role);
      return cur[0] === 'done' ? b.lastAt - a.lastAt : (x ? x.due : 1e9) - (y ? y.due : 1e9) || a.stops[0].arrive - b.stops[0].arrive;
    });
    V.dock.t = V.q.t || '';
    /* today's work in two numbers: what goes on trucks, what comes off */
    var today = E.dayOf(S.now()), owned = all.filter(function (t) { return role.co === t.owner; });
    function isToday(min) { return E.dayOf(min) <= today; }
    var out = all.filter(function (t) { return ['stage', 'load', 'go'].indexOf(stepOf(t, role)) >= 0 && isToday(E.origin(t).arrive); }), into = owned.filter(function (t) { return stepOf(t, role) === 'recv' && isToday(E.dest(t).arrive + (t.delayMin || 0)); });
    function big(icon, label, trips, f) {
      return '<button type="button" class="dayno" data-act="dock-set" data-v="' + f + '"><span class="tile-ic">' + ic(icon) + '</span><span class="g"><small>' + label + '</small><b>' + sum(trips, function (t) { return handled(t, role); }) + '<i>板</i></b></span><span class="soft">' + trips.length + ' 车</span></button>';
    }
    return '<div class="page"><header class="pagehead"><h1>装卸</h1><div class="a"><select data-in="dock-hub" aria-label="站点">' + U.hubOpts(hub) + '</select></div></header>' +
      '<div class="daynos">' + big('up', '今天要装', out, '') + big('down', '今天要收', into, 'recv') + '</div>' +
      '<div class="toolbar"><span class="seg scroll" role="group" aria-label="按下一步筛选">' + FILTERS.map(function (f) {
        return '<button type="button" data-act="dock-set" data-v="' + f[0] + '" class="' + (f === cur ? 'on' : '') + '">' + f[1] + '<i>' + all.filter(function (t) { return inFilter(f, stepOf(t, role)); }).length + '</i></button>';
      }).join('') + '</span></div>' +
      (list.length ? '<div class="runs"><table class="run-t dock"><thead><tr><th>时间</th><th>路线</th><th class="r">板数</th><th>货主</th><th>状态</th><th>下一步</th><th></th><th></th></tr></thead><tbody>' +
        list.map(function (t) { var on = t.id === V.dock.t; return dockRow(t, role, on) + (on ? dockMore(t, role) : ''); }).join('') + '</tbody></table></div>' : quiet(cur[0] === '' ? '现在没有要装卸的车' : '这里没有车')) + '</div>';
  };
  A['dock-set'] = function (el) { TS.app.go(dockHash({ f: el.getAttribute('data-v') })); };
  A['dock-open'] = function (el) { var id = el.getAttribute('data-trip'); TS.app.go(dockHash({ t: V.dock.t === id ? '' : id })); };
  A['dock-hub'] = function (el) { S.setHub(el.value); TS.app.render(); };

  A['wh-stage'] = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    var trip = S.trip(t.trip);
    S.whStage(t.id); TS.app.render();
    U.toast(trip.id + ' 已备好货。', S.can(S.role().id, 'label', trip) ? { btn: { label: '打印标签', act: 'label-open', data: { trip: trip.id } } } : {});
  };
  /* the three steps at the dock door: loaded, gone, arrived. Each can take photos along */
  function lineRow(role, c, right) {
    var v = S.cargoView(role.id, c);
    return '<div class="row line"><div class="g"><b>' + esc([v.ref, v.desc].filter(Boolean).join(' · ') || TS.CO[c.owner].name + ' 的货') + '</b><small>' + U.co(c.owner) + (c.booking ? '<span>' + c.booking + '</span>' : '') + '<span>计划 ' + c.pallets + ' 板</span></small></div>' + right + '</div>';
  }
  function stepDialog(trip, o) {
    P.photoDraft(null);
    U.modal({ title: o.title + ' · ' + trip.id, icon: o.icon, wide: !!o.wide, body: '<input type="hidden" id="wd-trip" value="' + trip.id + '"><p class="lead">' + U.lane(trip) + (o.lead ? ' · ' + o.lead : '') + '</p>' + (o.body || '') + P.photoField(o.phase) +
      U.field('备注（可选）', '<input type="text" id="wd-note" placeholder="' + o.hint + '">', { id: 'wd-note', wide: true }), foot: U.btn('取消', 'layer-close') + U.btn(o.go, o.act, {}, 'primary', 'check') });
  }
  /* the trip of the open dialog while the step can still be done, and what was typed there */
  function stepOn(type) { var trip = S.trip(U.val('wd-trip')); if (trip && (type === 'wh_depart' ? S.can(S.role().id, 'depart', trip) : S.openTask(trip, type))) return trip; U.closeLayer(); TS.app.render(); return null; }
  function said() { return (U.val('wd-note') || '').trim(); }
  A['wh-load-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), role = S.role();
    if (!trip || !S.openTask(trip, 'wh_load')) { TS.app.render(); return; }
    stepDialog(trip, { title: '装车', icon: 'layers', go: '确认已装车', act: 'wh-load-do', phase: 'load', lead: '实际装了几板？', hint: '例如 有 1 板破损，已拍照',
      body: '<div class="rows">' + E.cargoOf(trip).map(function (c) { return lineRow(role, c, U.stepper('wl-' + c.id, c.pallets, 0, c.pallets + 6, 'aria-label="实际装车板数"')); }).join('') + '</div>' });
  };
  A['wh-load-do'] = function () {
    var trip = stepOn('wh_load'), actuals = {}, diff = false;
    if (!trip || P.photoBusy()) return;
    E.cargoOf(trip).forEach(function (c) {
      var v = Number(U.val('wl-' + c.id));
      actuals[c.id] = isNaN(v) || v < 0 ? c.pallets : Math.round(v);
      if (actuals[c.id] !== c.pallets) diff = true;
    });
    S.whLoad(trip.id, actuals, said()); P.photoSave(trip.id, 'load');
    U.closeLayer(); TS.app.render();
    if (diff) U.handoff('已装车。板数和计划不一样，已通知运营。', TS.opsRole(trip.owner), '#/trip/' + trip.id + '?f=talk'); else passOn(trip.id + ' 已装车，可以发车了。', trip);
  };
  A['wh-go-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), at;
    if (!trip || !S.can(S.role().id, 'depart', trip)) { TS.app.render(); return; }
    at = S.departTime(trip);
    stepDialog(trip, { title: '确认发车', icon: 'truck', go: '确认已发车', act: 'wh-go-do', phase: 'depart', lead: '车上 ' + sum(E.cargoOf(trip), E.loaded) + ' 板，预计 ' + E.dt(E.dest(trip).arrive + (trip.delayMin || 0)) + ' 到', hint: '例如 封条号 SL-20418',
      body: (trip.status === 'confirmed' ? '<div class="note warn">' + ic('alert') + '<div>还没有点「装车」，确认后按计划板数算。</div></div>' : '') +
        U.field('发车时间', '<div class="two"><select id="wd-day" data-in="wh-go-time" aria-label="发车日期">' + U.dayOpts(E.dayOf(at), Math.min(-1, E.dayOf(at))) + '</select><input type="time" id="wd-time" data-in="wh-go-time" value="' + E.hm(at) + '" aria-label="发车时间"></div>', { wide: true }) +
        '<div id="wd-mail">' + P.mailBox('preload', { trip: trip, at: at }) + '</div>' });
  };
  function goneAt() { return U.toMin(U.val('wd-time') || '', Number(U.val('wd-day'))); }
  /* the time stands in the subject: it follows what is typed */
  A['wh-go-time'] = function () {
    var trip = S.trip(U.val('wd-trip')), at = goneAt(), box = document.getElementById('wd-mail');
    if (!trip || at == null || !box) return;
    box.innerHTML = P.mailBox('preload', { trip: trip, at: at });
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(box);
  };
  A['wh-go-do'] = function () {
    var trip = stepOn('wh_depart'), at = goneAt(), n = S.get().seq.mail;
    if (!trip || P.photoBusy()) return;
    if (at == null) { U.toast('请填发车时间。', { tone: 'warn' }); return; }
    S.depart(trip.id, said(), at); P.photoSave(trip.id, 'depart');
    U.closeLayer(); TS.app.render();
    passOn(trip.id + (S.get().seq.mail > n ? ' 已发车，邮件已写好。' : ' 已发车，相关的人都收到通知。'), trip);
  };
  A['wh-recv-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), role = S.role();
    if (!trip || !S.can(role.id, 'receive', trip)) { TS.app.render(); return; }
    stepDialog(trip, { title: role.kind === 'wh' ? '收货' : '确认送达', icon: 'wh', go: '确认已收货', act: 'wh-recv-do', phase: 'arrive', lead: '共 ' + sum(E.cargoOf(trip), E.loaded) + ' 板', hint: '例如 已放 3 号区',
      body: '<div class="rows">' + E.cargoOf(trip).map(function (c) { return lineRow(role, c, '<b class="num">' + E.loaded(c) + ' 板</b>'); }).join('') + '</div>' });
  };
  A['wh-recv-do'] = function () {
    var trip = stepOn('wh_receive');
    if (!trip || P.photoBusy()) return;
    S.receive(trip.id, said()); P.photoSave(trip.id, 'arrive');
    U.closeLayer(); TS.app.render();
    passOn(trip.id + ' 已收货，车次完成。', trip);
  };

  /* ================================================== the DO (派车单 / Delivery Order) */
  /* The paper that goes with a confirmed trip: one DO number for the load, both ends, every line with its order number and
     its labels. A sample of the document a real build would issue; it shows each reader only what that reader may see. */
  P.doNo = function (trip) { return 'DO-' + S.serial(trip.id); };
  A['do-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), role = S.role();
    if (!trip || !S.canSee(role.id, trip)) return;
    var off = office(role), lines = E.cargoOf(trip), o = E.origin(trip), d = E.dest(trip), consol = off && role.co === 'AGS' && trip.cw && trip.cw.consolNo ? trip.cw.consolNo : '';
    var what = ['AGS', 'SPX'].map(function (co) { var n = sum(lines, function (c) { return c.owner === co ? E.loaded(c) : 0; }); return n ? TS.CO[co].name + ' ' + n + ' 板' : ''; }).filter(Boolean).join(' + ') || '—';
    function stop(s, kind, time, verb) { var l = TS.LOCS[s.loc]; return '<tr><td><b>' + kind + '</b></td><td><b>' + esc(l.name) + '</b><small>' + esc(l.city) + '</small></td><td>' + time + '</td><td>' + verb + ' ' + what + '</td></tr>'; }
    var cargo = lines.map(function (c, i) {
      var v = S.cargoView(role.id, c);
      return '<tr><td>' + (i + 1) + '</td><td><b>' + (c.booking || '—') + '</b></td><td>' + (v.ref ? esc(v.ref) : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>') + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') + '</td>' +
        '<td>' + TS.CO[c.owner].name + '</td><td class="r"><b>' + E.loaded(c) + '</b></td><td class="r">' + E.num(c.weight) + '</td><td><span class="lp">' + S.labelSpan(trip, c) + '</span></td></tr>';
    }).join('');
    var notes = (trip.comments || []).filter(function (m) { return !m.parent && !m.resolved && m.anchor.indexOf('stop:') === 0; });
    U.modal({ title: '派车单 DO · ' + trip.id, icon: 'file', wide: true,
      body: '<div class="doc" id="doc"><div class="doc-h"><div class="brand"><span class="t">TRUCK</span><span class="s">SHARE</span><small>' + TS.CFG.partners + '</small></div>' +
        '<div class="doc-t"><b>派车单 DELIVERY ORDER</b><span>' + P.doNo(trip) + '</span><em class="doc-sample">演示样张 SAMPLE</em></div></div>' +
        U.kv([['DO #', '<b>' + P.doNo(trip) + '</b>'], ['Load / Consol', trip.id + (consol ? ' · ' + TS.CFG.erp + ' ' + esc(consol) : '')], ['日期 Date', E.dateFull(E.tripDay(trip))], ['开单 Issued by', U.mail(trip.lead)],
          ['承运商 Carrier', esc(trip.carrier || '—')], ['司机 Driver', esc(trip.driver || '—') + (trip.truckNo ? ' · ' + esc(trip.truckNo) : '')], ['车型 Equipment', E.veh(trip).name],
          ['合计 Total', sum(lines, E.loaded) + ' 板 · ' + E.num(sum(lines, function (c) { return c.weight; })) + ' lbs']]) +
        '<h4 class="sect">起点和终点 Stops</h4><div class="tablewrap"><table class="tbl"><thead><tr><th>作业</th><th>地点</th><th>时间</th><th>装 / 卸</th></tr></thead><tbody>' +
        stop(o, '提货 Pickup', E.dt(o.arrive) + '–' + E.hm(o.depart), '装') + stop(d, '卸货 Delivery', '预计 ' + E.dt(d.arrive + (trip.delayMin || 0)), '卸') + '</tbody></table></div>' +
        '<h4 class="sect">货物 Cargo</h4><div class="tablewrap"><table class="tbl"><thead><tr><th>#</th><th>订单号</th><th>运单号 · 货物</th><th>货主</th><th class="r">板数</th><th class="r">lbs</th><th>标签</th></tr></thead><tbody>' + cargo + '</tbody></table></div>' +
        (notes.length ? '<h4 class="sect">交接要求 Instructions</h4><ul class="doc-notes">' + notes.map(function (m) { return '<li><b>' + esc(S.anchorLabel(trip, m.anchor)) + '</b>：' + esc(m.text) + '（' + U.mail(m.who) + '）</li>'; }).join('') + '</ul>' : '') +
        '<div class="doc-sign"><div><span>发货仓 Shipper</span></div><div><span>司机 Driver</span></div><div><span>收货 Consignee</span></div></div>' +
        '</div>',
      foot: U.btn('关闭', 'layer-close', {}, TS.CFG.framed ? 'primary' : '') + (TS.CFG.framed ? '' : U.btn('打印 / 存为 PDF', 'do-print', {}, 'primary', 'printer')) });
  };
  A['do-print'] = function () { try { window.print(); } catch (e) { U.toast('这里不能打印。把页面单独在浏览器里打开再试。', { tone: 'warn' }); } };
})(typeof window !== 'undefined' ? window : globalThis);
