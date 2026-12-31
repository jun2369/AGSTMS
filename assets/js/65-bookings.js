/* Bookings (订单): one piece of freight a company has to move. A message, a Tracking Sheet row or a TMS order becomes
   a booking; putting it on a truck makes it a line of that trip's manifest. This file draws a booking wherever it
   appears (the workbench pool, the bookings page, its own dialog) and holds the one-click ways to give it a truck. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  var SRC_ICON = { ai: 'spark', manual: 'edit', sheet: 'table', api: 'link', trip: 'truck' };
  function bkPill(st) { var s = TS.BK_STATUS[st.status]; return U.pill(s.tone, s.label); }
  function srcTag(b) { return '<span class="tag src">' + ic(SRC_ICON[b.src] || 'edit') + (TS.BK_SRC[b.src] || b.src) + '</span>'; }
  function weightOf(b) { return b.weight != null ? E.num(b.weight) + ' lbs' : '约 ' + E.num(b.pallets * TS.RULES.defaultLbs) + ' lbs'; }
  /* who gives a booking its next truck: the office at the station where its next leg starts */
  function planner(role, b, st) { return role.kind === 'ops' && role.co === b.co && !!st.next && role.branch === TS.hubOf(st.next.from); }

  /* the truck to offer first for a booking, or null when nothing fits */
  P.bestFor = function (b, role) {
    var m = S.suggest(b, role.id)[0];
    return m && m.level !== 'no' ? m : null;
  };
  /* ------------------------------------------------- the three ways onto a truck */
  /* onto one of the company's own trucks: no request, no fee */
  P.assign = function (b, tripId) {
    var trip = S.trip(tripId), role = S.role();
    if (!trip || !S.canAssign(role.id, trip)) { TS.app.render(); U.toast('这趟车现在不能直接加货（已经确认，或不是本站的车）。', { tone: 'warn' }); return false; }
    var r = S.assignBooking(b.id, tripId);
    U.closeLayer(); TS.app.render();
    if (!r.ok) { U.toast(r.why, { tone: 'warn' }); return false; }
    U.toast('订单 ' + b.id + ' 已加入 ' + tripId + (r.addDrop ? '（新增卸货点 ' + E.locLabel(b.to) + '）' : '') + '，这趟车还能放 ' + r.free + ' 板。',
      { btn: { label: '打开车次', act: 'go', data: { to: '#/trip/' + tripId } } });
    return true;
  };
  /* onto the other company's truck, in one click: the request goes out with what the booking already says */
  P.quickApply = function (b, tripId) {
    var trip = S.trip(tripId), role = S.role();
    if (!trip || !S.can(role.id, 'apply', trip)) { TS.app.render(); U.toast('这趟车现在不能申请了（可能已有别的申请在审批）。', { tone: 'warn' }); return null; }
    var q = S.submitRequest(tripId, S.bookingCargo(b));
    U.closeLayer(); TS.app.render();
    U.handoff('已提交搭车申请 ' + q.id + '：' + b.pallets + ' 板 → ' + E.locLabel(q.cargo.to) + '，搭 ' + tripId + '。等 ' + TS.CO[trip.owner].name + ' 审批。', S.nextStep(trip), '#/trip/' + tripId + '?f=share');
    return q;
  };
  /* the same, through the page that shows the load diagram first */
  P.applyFrom = function (b, tripId) {
    var c = S.bookingCargo(b);
    V.apply = { trip: tripId, booking: b.id, c: { pallets: c.pallets, ptype: c.ptype || 'std', stackable: !!c.stackable, h: c.h || '', weight: c.weight != null ? c.weight : '', from: c.from, to: c.to,
      day: c.day, readyAt: c.readyAt, win: c.win || '', dueBy: c.dueBy, fragile: !!c.fragile, client: c.client || '', contact: c.contact || '', settle: c.settle || 'bill',
      quote: c.quote != null ? c.quote : '', bill: c.bill != null ? c.bill : '', ref: c.ref || '', desc: c.desc || '', note: c.note || '' } };
    U.closeLayer();
    TS.app.go('#/trip/' + tripId + '/apply');
  };

  /* ------------------------------------------------------------ one booking */
  function sugBtns(b, m) {
    var d = { bk: b.id, trip: m.trip.id };
    if (m.own) return U.btn('加入这趟车', 'bk-assign', d, 'small primary', 'plus');
    if (m.level === 'ok') return U.btn('一键申请', 'bk-quick', d, 'small primary', 'send') + U.btn('看装载图', 'bk-apply', d, 'small');
    if (m.level === 'review') return U.btn('查看并申请', 'bk-apply', d, 'small primary', 'right');
    return U.btn('看看为什么', 'bk-apply', d, 'small');
  }
  function sugLine(m, head) {
    var t = m.trip, when = E.dayName(E.tripDay(t)) + ' ' + E.hm(t.stops[0].arrive) + ' 装车';
    head = head || '';
    if (m.own) return '<span class="sug own">' + ic('truck') + '<span>' + head + '<b>' + t.id + '</b> 自己的车 · ' + when + ' · 还能放 ' + m.lp.freeAll + ' 板 · 不用申请</span></span>';
    var L = E.LEVELS[m.level], why = m.ev.reasons.filter(function (r) { return r.lv === m.level; }).map(function (r) { return r.title; });
    why = why.filter(function (x, i) { return why.indexOf(x) === i; });
    return '<span class="sug ' + m.level + '">' + ic(L.icon) + '<span>' + head + '<b>' + t.id + '</b> ' + TS.CO[t.owner].name + ' 的车 · ' + when + ' · ' + L.label +
      (m.level === 'ok' ? ' · 预计 ' + E.dt(m.ev.plan.etaDest) + ' 到' : '：' + why.join('、')) + '</span></span>';
  }
  /* one leg of a booking: the truck it rides and how far that truck takes it */
  function legLine(l, i, many) {
    var t = l.trip, c = l.cargo, drop = t.stops.filter(function (x) { return x.kind === 'drop' && x.loc === c.to; })[0];
    var off = t.status === 'done' || (drop && drop.act && drop.act.depart != null);
    return '<span class="sug on">' + ic(off ? 'okc' : 'truck') + '<span>' + (many ? '<i class="legno">第 ' + (i + 1) + ' 段</i>' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + ' · ' : '在 ') +
      '<a href="#/trip/' + t.id + '"><b>' + t.id + '</b></a>（' + TS.CO[t.owner].name + ' 的车）' + (many ? '' : '上') + ' · ' + (off ? '已到 ' + TS.LOCS[c.to].code : TS.STATUS[t.status].label +
      (drop ? ' · 预计 ' + E.dt(drop.arrive + (t.delayMin || 0)) + ' 到 ' + TS.LOCS[c.to].code : '')) + '</span></span>';
  }
  /* a row: what it is, where it stands, the one thing to do next. o.st: its state when already worked out */
  P.bkRow = function (b, o) {
    o = o || {};
    var role = S.role(), st = o.st || S.bookingState(b), can = planner(role, b, st), right = '';
    var many = st.links.length > 1 || (st.links.length > 0 && !!st.next), n = st.links.length + 1;
    right += st.links.map(function (l, i) { return legLine(l, i, many); }).join('');
    var legHead = many && st.next ? '<i class="legno todo">第 ' + n + ' 段</i>' + TS.LOCS[st.next.from].code + ' → ' + TS.LOCS[st.next.to].code + ' · ' : '';
    if (st.req) {
      var q = st.req, t = S.trip(q.trip), owner = TS.seat(TS.opsRole(t.owner), t.branch);
      if (q.status === 'pending') {
        var task = S.get().tasks.filter(function (k) { return k.trip === t.id && k.type === 'approve_request' && k.status === 'open'; })[0];
        right += '<span class="sug wait">' + ic('clock') + '<span>' + legHead + '已申请搭 <b>' + t.id + '</b> · 等 ' + owner.label + '（' + esc(owner.person) + '）审批' + (task && task.nudges ? ' · 已提醒 ' + task.nudges + ' 次' : '') + '</span></span>' +
          '<span class="a">' + (can && task ? U.btn('提醒一下', 'nudge', { task: task.id }, 'small', 'bell') : '') + U.btn('打开车次', 'go', { to: '#/trip/' + t.id + '?f=share' }, 'small ghost') + '</span>';
      } else {
        right += '<span class="sug review">' + ic('alert') + '<span>' + legHead + TS.CO[t.owner].name + ' 要求修改' + (q.note ? '：' + esc(q.note) : '') + '</span></span>' +
          '<span class="a">' + (can ? U.btn('修改申请', 'go', { to: '#/trip/' + t.id + '/apply' }, 'small primary', 'edit') : '') + '</span>';
      }
    } else if (st.next && st.status !== 'canceled') {
      var wait = st.next.after && st.next.readyAt != null ? '货预计 ' + E.dt(st.next.readyAt) + ' 到 ' + TS.LOCS[st.next.from].code + ' · ' : '';
      if (!can) right += '<span class="sug none">' + ic('clock') + '<span>' + legHead + wait + '等 ' + TS.hubOf(st.next.from) + ' 站配车</span></span>';
      else {
        var list = S.suggest(b, role.id), m = list[0] && list[0].level !== 'no' ? list[0] : null;
        right += m ? sugLine(m, legHead + wait) + '<span class="a">' + sugBtns(b, m) + (list.length > 1 ? '<button type="button" class="linkbtn" data-act="bk-open" data-bk="' + b.id + '">另有 ' + (list.length - 1) + ' 趟</button>' : '') + '</span>'
          : '<span class="sug none">' + ic('info') + '<span>' + legHead + wait + '现在没有合适的车' + (list.length ? '（' + list.length + ' 趟都不匹配）' : '') + '</span></span><span class="a">' + U.btn('为它发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus') + '</span>';
      }
    }
    var incoming = role.kind === 'ops' && b.branch !== role.branch;
    return '<div class="bk ' + st.status + (many ? ' relay' : '') + '"><div class="bk-main"><div class="bk-h"><button type="button" class="tid" data-act="bk-open" data-bk="' + b.id + '" data-tip="查看订单详情">' + b.id + '</button>' + bkPill(st) + srcTag(b) +
      (many ? '<span class="tag accent" data-tip="一条订单分几段、搭几趟车">' + ic('route') + '分 ' + (st.next ? n : st.links.length) + ' 段</span>' : '') +
      (incoming ? '<span class="tag dir in">' + ic('down') + (TS.hubOf(b.to) === role.branch ? '发往本站' : '经本站中转') + '</span>' : '') +
      '<span class="ref">' + esc(b.ref || '未填运单号') + (b.desc ? ' · ' + esc(b.desc) : '') + '</span></div>' +
      '<div class="bk-m">' + U.od(b) + '<span>' + ic('box') + b.pallets + ' 板' + (b.ptype && b.ptype !== 'std' ? ' · ' + TS.PALLETS[b.ptype].name : '') + (b.stackable ? ' · 可叠' : '') + ' · ' + weightOf(b) + '</span>' +
      '<span>' + ic('clock') + U.readyText(b) + '</span>' + (b.client ? '<span class="int" data-tip="客户名只有 ' + TS.CO[b.co].name + ' 自己看得到">' + ic('lock') + esc(b.client) + '</span>' : '') +
      (b.cwNo ? '<span class="tag" data-tip="' + TS.CFG.erp + ' 的 Shipment 号">' + esc(b.cwNo) + '</span>' : '') +
      (b.settle === 'pay' ? '<span class="tag">PAY trucker' + (b.quote != null ? ' ' + E.usd(b.quote) : '') + '</span>' : '') + '</div></div>' +
      (right ? '<div class="bk-sug">' + right + '</div>' : '') + '</div>';
  };

  A['bk-assign'] = function (el) { P.assign(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  A['bk-quick'] = function (el) { P.quickApply(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  A['bk-apply'] = function (el) { P.applyFrom(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  /* nothing fits: start a trip that already carries this booking */
  A['bk-newtrip'] = function (el) {
    var b = S.booking(el.getAttribute('data-bk'));
    U.closeLayer();
    P.formFromBookings([b]);
  };

  /* --------------------------------------------- one click for the whole pool */
  /* what "按建议一键配车" would do, worked out without changing anything: own trucks are filled as far as they have
     room; a truck of the other company takes one request at a time; anything that needs a human look is left alone */
  function autoPlan(role) {
    var taken = {}, used = {}, steps = [];
    P.todoBookings(role).forEach(function (x) {
      if (x.st.req) return;
      var b = x.b, list = S.suggest(b, role.id), pick = null, why = '';
      list.some(function (m) {
        var t = m.trip;
        if (m.own) {
          var need = E.positionsFor(b, E.veh(t));
          if (TS.hubOf(t.stops[0].loc) !== role.branch) return false;
          if (!S.canAssign(role.id, t) || m.lp.freeAll - (used[t.id] || 0) < need) return false;
          used[t.id] = (used[t.id] || 0) + need; pick = { kind: 'assign', trip: t };
          return true;
        }
        if (m.level === 'ok' && !taken[t.id] && S.can(role.id, 'apply', t)) { taken[t.id] = 1; pick = { kind: 'apply', trip: t, ev: m.ev }; return true; }
        if (m.level === 'ok' && taken[t.id]) why = t.id + ' 一次只能审批一个申请，这一票等它批完再配';
        else if (m.level === 'review' && !why) why = t.id + ' 需要人工确认，请单独查看';
        return false;
      });
      steps.push(pick ? { b: b, kind: pick.kind, trip: pick.trip, ev: pick.ev } : { b: b, kind: 'skip', why: why || '现在没有合适的车' });
    });
    return steps;
  }
  A['bk-auto-open'] = function () {
    var steps = autoPlan(S.role()), go = steps.filter(function (s) { return s.kind !== 'skip'; });
    var rows = steps.map(function (s) {
      var b = s.b, what = s.kind === 'assign' ? '<span class="tag accent">' + ic('plus') + '加入自己的车 ' + s.trip.id + '</span>'
        : s.kind === 'apply' ? '<span class="tag ok">' + ic('send') + '申请搭 ' + TS.CO[s.trip.owner].name + ' 的 ' + s.trip.id + '</span>'
          : '<span class="tag">' + ic('clock') + '先不动</span>';
      return '<tr><td><b>' + b.id + '</b><small>' + esc(b.ref || '') + '</small></td><td>' + b.pallets + ' 板 · ' + U.od(b) + '</td><td>' + what +
        (s.kind === 'skip' ? '<small>' + esc(s.why) + '</small>' : s.kind === 'apply' ? '<small>预计 ' + E.dt(s.ev.plan.etaDest) + ' 到 · 需要对方审批</small>' : '<small>不用申请，没有搭车费</small>') + '</td></tr>';
    }).join('');
    U.modal({ title: '按建议一键配车', icon: 'spark', wide: true,
      body: '<p class="lead">系统给每一票挑了最合适的车。确认后一次做完；需要人工确认的不会自动提交。</p>' +
        '<div class="tablewrap"><table class="tbl"><thead><tr><th>订单</th><th>货</th><th>将要做的事</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="basis">' + ic('info') + '<span>自己的车优先（不用申请、没有搭车费），其次是对方「可申请」的车。对方的同一趟车一次只接受一个申请。</span></p>',
      foot: U.btn('取消', 'layer-close') + (go.length ? U.btn('确认，配好这 ' + go.length + ' 票', 'bk-auto-do', {}, 'primary', 'check') : '') });
  };
  A['bk-auto-do'] = function () {
    var role = S.role(), n = { assign: 0, apply: 0, fail: 0 }, lastTrip = null;
    autoPlan(role).forEach(function (s) {
      if (s.kind === 'assign') { if (S.assignBooking(s.b.id, s.trip.id).ok) n.assign++; else n.fail++; }
      else if (s.kind === 'apply' && S.can(role.id, 'apply', s.trip)) { S.submitRequest(s.trip.id, S.bookingCargo(s.b)); n.apply++; lastTrip = s.trip; }
    });
    U.closeLayer(); TS.app.render();
    var text = '配好 ' + (n.assign + n.apply) + ' 票：' + [n.assign ? n.assign + ' 票加入自己的车' : '', n.apply ? n.apply + ' 票已提交搭车申请' : ''].filter(Boolean).join('，') + '。' + (n.fail ? n.fail + ' 票没有放上去。' : '');
    if (lastTrip) U.handoff(text, S.nextStep(lastTrip), '#/requests'); else U.toast(text);
  };

  /* --------------------------------------------------------- booking dialog */
  function timeline(b, st) {
    var steps = [['收单', '订单已建立', true], ['配车', '', false], ['运输', '', false], ['送达', '', false]];
    var s = st.status, i = s === 'open' ? 1 : s === 'requested' || s === 'changes' ? 1 : s === 'planned' ? 2 : s === 'transit' ? 2 : s === 'delivered' ? 4 : 0;
    steps[1][1] = s === 'open' ? '等待配车' : s === 'requested' ? '已申请，等对方审批' : s === 'changes' ? '对方要求修改' : st.trip ? '在 ' + st.trip.id + ' 上' : '';
    steps[2][1] = s === 'transit' ? '在路上' : s === 'delivered' ? '已完成' : s === 'planned' ? '等待发车' : '';
    steps[3][1] = s === 'delivered' ? '已送达' : '';
    return '<ol class="flow mini">' + steps.map(function (x, k) {
      var cls = s === 'canceled' ? 'todo' : k < i ? 'done' : k === i ? (s === 'transit' && k === 2 ? 'now' : s === 'planned' && k === 2 ? 'now' : k === 1 ? 'now' : 'todo') : 'todo';
      return '<li class="' + cls + '"><span class="d">' + (cls === 'done' ? ic('check') : (k + 1)) + '</span>' + x[0] + (x[1] ? '<small>' + x[1] + '</small>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  A['bk-open'] = function (el) {
    var b = S.booking(el.getAttribute('data-bk')), role = S.role();
    if (!b || b.co !== role.co) return;
    var st = S.bookingState(b), can = planner(role, b, st), body, many = st.links.length > 1 || (st.links.length > 0 && !!st.next);
    body = '<div class="bk-head">' + bkPill(st) + srcTag(b) + (b.cwNo ? '<span class="tag">' + TS.CFG.erp + ' Shipment ' + esc(b.cwNo) + '</span>' : '') +
      '<span class="soft">' + esc(b.by) + ' · ' + E.dt(b.at) + ' 建立</span></div>' + timeline(b, st) +
      '<div class="cols2"><div>' + U.kv([
        ['货主', U.co(b.co)], ['Booking #', '<b>' + b.id + '</b>'], ['运单号 / 参考号', esc(b.ref || '—')], ['货物', esc(b.desc || '—')],
        ['板数', b.pallets + ' 板 · ' + (TS.PALLETS[b.ptype] || TS.PALLETS.std).name + (b.stackable ? ' · 可堆叠' : ' · 不可堆叠') + (b.fragile ? ' · 易碎' : '')],
        ['重量', weightOf(b)], ['从 → 到', esc(E.locLabel(b.from)) + ' → ' + esc(E.locLabel(b.to))], ['备货', U.readyText(b)],
        b.dueBy != null ? ['最晚送达', E.dt(b.dueBy)] : null,
        ['客户' + U.priv(b.co), esc(b.client || '—')], ['向客户收' + U.priv(b.co), b.bill != null ? E.usd(b.bill) : '—'],
        b.contact ? ['联系人', esc(b.contact)] : null,
        ['搭车时结算', TS.SETTLE[b.settle || 'bill'].label + (b.quote != null ? ' · 议定 ' + E.usd(b.quote) : '')],
        b.note ? ['备注', esc(b.note)] : null
      ]) + (b.raw ? '<h4 class="sect">原始消息（Inbound）</h4><blockquote class="raw">' + esc(b.raw) + '</blockquote>' : '') + '</div><div>';
    if (st.links.length) {
      body += '<h4 class="sect">运输段（Transport Legs）· 一条订单可以搭几趟车</h4>' + st.links.map(function (l, i) {
        var t = l.trip;
        return '<a class="leglink" href="#/trip/' + t.id + '" data-act="layer-close">' + (many ? '<i class="legno">第 ' + (i + 1) + ' 段</i>' : '') + '<b>' + t.id + '</b>' + U.lane(t) + U.status(t) +
          '<small>' + esc(E.locLabel(l.cargo.from)) + ' → ' + esc(E.locLabel(l.cargo.to)) + ' · ' + TS.CO[t.owner].name + ' 的车 · ' + E.dayName(E.tripDay(t)) + ' ' + E.hm(t.stops[0].arrive) + ' 装车</small></a>';
      }).join('');
    }
    if (st.req) {
      var rt = S.trip(st.req.trip);
      body += '<h4 class="sect">搭车申请' + (many ? '（第 ' + (st.links.length + 1) + ' 段）' : '') + '</h4><a class="leglink" href="#/trip/' + rt.id + '?f=share" data-act="layer-close"><b>' + st.req.id + '</b>' + U.lane(rt) +
        U.pill(TS.REQ_STATUS[st.req.status].tone, TS.REQ_STATUS[st.req.status].label) + '<small>搭 ' + TS.CO[rt.owner].name + ' 的 ' + rt.id + ' · ' + E.dt(st.req.at) + ' 提交</small></a>';
    } else if (st.next && st.status !== 'canceled') {
      var head = many ? '第 ' + (st.links.length + 1) + ' 段 ' + TS.LOCS[st.next.from].code + ' → ' + TS.LOCS[st.next.to].code + '：' : '';
      if (can) {
        var list = S.suggest(b, role.id);
        body += '<h4 class="sect">' + head + '可以配的车</h4>' + (list.length ? list.map(function (m) {
          return '<div class="sugrow">' + sugLine(m) + '<span class="a">' + sugBtns(b, m) + '</span></div>';
        }).join('') : '<div class="note">' + ic('info') + '<div>现在没有从 ' + TS.hubOf(st.next.from) + ' 站出发、能带上这批货的车。可以为它发一趟车。</div></div>') +
          '<div class="a">' + U.btn('为它发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus') + '</div>';
      } else body += '<h4 class="sect">' + head + '待配车</h4><div class="note">' + ic('info') + '<div>这一段由 ' + TS.hubOf(st.next.from) + ' 站的运营配车。</div></div>';
    }
    body += '</div></div>';
    U.modal({ title: '订单 ' + b.id, icon: 'inbox', wide: true, body: body,
      foot: (can && st.status === 'open' && !st.links.length ? U.btn('取消订单', 'bk-cancel', { bk: b.id }, 'ghost danger', 'trash') + U.btn('编辑', 'bk-edit', { bk: b.id }, '', 'edit') : '') + '<span class="sp"></span>' + U.btn('关闭', 'layer-close', {}, 'primary') });
  };
  A['bk-cancel'] = function (el) {
    var id = el.getAttribute('data-bk');
    S.cancelBooking(id); U.closeLayer(); TS.app.render();
    U.toast('订单 ' + id + ' 已取消。');
  };

  /* ------------------------------------------------------- new / edit dialog */
  function bkForm(b) {
    var role = S.role(), co = role.co, from = b ? b.from : TS.whOf(co, role.branch);
    var d = b || { pallets: 4, ptype: 'std', stackable: false, day: 0, win: '', settle: 'bill' };
    return '<input type="hidden" id="bk-id" value="' + (b ? b.id : '') + '">' +
      '<div class="fgrid">' +
      U.field('运单号 / 参考号', '<input type="text" id="bk-ref" value="' + esc(d.ref || '') + '" placeholder="例如 176-48213419">', { id: 'bk-ref' }) +
      U.field('货物', '<input type="text" id="bk-desc" value="' + esc(d.desc || '') + '" placeholder="例如 电商小包">', { id: 'bk-desc' }) +
      U.field('板数', U.stepper('bk-pallets', d.pallets, 1, 26), {}) +
      U.field('板型', '<select id="bk-ptype">' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size + ' in']; }), d.ptype || 'std') + '</select>', { id: 'bk-ptype' }) +
      U.field('重量（lbs）', '<input type="number" id="bk-weight" min="0" step="50" value="' + (d.weight != null ? d.weight : '') + '" placeholder="不填按 ' + TS.RULES.defaultLbs + ' lbs/板">', { id: 'bk-weight' }) +
      U.field('货物要求', '<label class="check"><input type="checkbox" id="bk-stack"' + (d.stackable ? ' checked' : '') + '>可堆叠</label><label class="check"><input type="checkbox" id="bk-fragile"' + (d.fragile ? ' checked' : '') + '>易碎</label>', {}) +
      U.field('从', '<input type="text" value="' + esc(E.locLabel(from)) + '" disabled>', { hint: '订单从你所在的站发出' }) +
      U.field('到', '<select id="bk-to">' + U.destOpts(co, d.to || '', { blank: '请选择目的地', not: TS.hubOf(from) }) + '</select>', { id: 'bk-to' }) +
      U.field('哪天发', '<select id="bk-day">' + U.dayOpts(d.day != null ? d.day : 0) + '</select>', { id: 'bk-day' }) +
      U.field('备货时段', '<select id="bk-win">' + U.opts([['', '不限']].concat(['am', 'pm', 'eve'].map(function (k) { return [k, TS.WINDOWS[k].label + ' ' + TS.WINDOWS[k].en + '（' + E.hm(TS.WINDOWS[k].from) + ' 起）']; })), d.win || '') + '</select>', { id: 'bk-win' }) +
      U.field('客户', '<input type="text" id="bk-client" list="bk-clients" value="' + esc(d.client || '') + '"><datalist id="bk-clients">' + (co === 'AGS' ? Object.keys(TS.CLIENTS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '') + '</datalist>', { id: 'bk-client', priv: co }) +
      U.field('向客户收（$）', '<input type="number" id="bk-bill" min="0" step="10" value="' + (d.bill != null ? d.bill : '') + '">', { id: 'bk-bill', priv: co }) +
      U.field('联系人', '<input type="text" id="bk-contact" value="' + esc(d.contact || '') + '">', { id: 'bk-contact' }) +
      U.field('搭对方车时怎么结算', '<select id="bk-settle">' + U.opts(['bill', 'pay'].map(function (k) { return [k, TS.SETTLE[k].label]; }), d.settle || 'bill') + '</select>', { id: 'bk-settle' }) +
      U.field('备注', '<input type="text" id="bk-note" value="' + esc(d.note || '') + '" placeholder="给配车的人或对方看的话">', { id: 'bk-note', wide: true }) +
      '</div><div id="bk-msg"></div>';
  }
  A['bk-new'] = function () {
    U.modal({ title: '新建订单', icon: 'inbox', wide: true, body: '<p class="lead">一条订单 = 一批要运的货。更快的办法：把消息直接粘贴到工作台的收单框。</p>' + bkForm(null),
      foot: U.btn('取消', 'layer-close') + U.btn('保存订单', 'bk-save', {}, 'primary', 'check') });
  };
  A['bk-edit'] = function (el) {
    var b = S.booking(el.getAttribute('data-bk'));
    U.modal({ title: '编辑订单 ' + b.id, icon: 'edit', wide: true, body: bkForm(b), foot: U.btn('取消', 'layer-close') + U.btn('保存', 'bk-save', {}, 'primary', 'check') });
  };
  A['bk-save'] = function () {
    var role = S.role(), id = U.val('bk-id'), cur = id ? S.booking(id) : null, n = function (v) { return v === '' || v == null ? null : Number(v); };
    var day = Number(U.val('bk-day')), win = U.val('bk-win'), to = U.val('bk-to'), pallets = Number(U.val('bk-pallets')) || 0;
    var msg = document.getElementById('bk-msg');
    if (!to || pallets < 1) { msg.innerHTML = '<div class="note err">' + ic('alert') + '<div>' + (!to ? '请选择目的地。' : '板数至少 1 板。') + '</div></div>'; return; }
    var d = { ref: U.val('bk-ref').trim(), desc: U.val('bk-desc').trim(), pallets: pallets, ptype: U.val('bk-ptype'), stackable: U.val('bk-stack'), fragile: U.val('bk-fragile'), weight: n(U.val('bk-weight')),
      from: cur ? cur.from : TS.whOf(role.co, role.branch), to: to, day: day, win: win || null, readyAt: win ? day * 1440 + TS.WINDOWS[win].from : (cur && cur.day === day && !cur.win ? cur.readyAt : null),
      dueBy: cur ? cur.dueBy : null, client: U.val('bk-client').trim(), bill: n(U.val('bk-bill')), contact: U.val('bk-contact').trim(), settle: U.val('bk-settle'), quote: cur ? cur.quote : null, note: U.val('bk-note').trim() };
    var b = cur ? S.updateBooking(id, d) : S.createBooking(d, { src: 'manual' });
    U.closeLayer(); TS.app.render();
    U.toast(cur ? '订单 ' + b.id + ' 已更新。' : '已生成订单 ' + b.id + '，在「待配载」里。');
  };

  /* ---------------------------------------------- from the Tracking Sheet (AGS) */
  function sheetRows(role) {
    var have = {};
    S.get().bookings.forEach(function (b) { if (b.ref) have[b.ref] = 1; });
    return TS.SHEET_ROWS.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return x.r.hub === role.branch && !have[x.r.ref]; });
  }
  A['bk-import-open'] = function () {
    var role = S.role(), rows = sheetRows(role);
    U.modal({ title: '从 ' + TS.CFG.sheet + ' 带入订单', icon: 'table', wide: true,
      body: '<p class="lead">' + role.branch + ' 站的 ' + TS.CFG.sheet + ' 里已经清关、可以提货、还没配车的货。勾选后变成订单，不用再手工录一遍。</p>' +
        (rows.length ? '<div class="tablewrap"><table class="tbl"><thead><tr><th></th><th>MAWB / 运单号</th><th>货物</th><th>客户</th><th>板数</th><th>去向</th><th>表格状态</th></tr></thead><tbody>' +
          rows.map(function (x) {
            var r = x.r;
            return '<tr><td><input type="checkbox" class="bk-pick" value="' + x.i + '" checked aria-label="选择 ' + esc(r.ref) + '"></td><td><b>' + esc(r.ref) + '</b><small>' + esc(r.tab) + '</small></td><td>' + esc(r.desc) + '</td><td>' +
              esc(r.client) + '</td><td>' + r.pallets + ' 板<small>' + E.num(r.weight) + ' lbs</small></td><td>' + esc(E.locLabel(r.to)) + '</td><td>' + esc(r.note) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<div class="note">' + ic('okc') + '<div>这个站的表格里没有还没带入的货。</div></div>') +
        '<p class="basis">' + ic('info') + '<span>演示里这几行是写在本地的示例数据。正式系统里通过 ' + TS.CFG.sheet + ' 的接口按 MAWB 读取，车次状态和到站时间再写回表格。</span></p>',
      foot: U.btn('取消', 'layer-close') + (rows.length ? U.btn('带入选中的货', 'bk-import', {}, 'primary', 'check') : '') });
  };
  A['bk-import'] = function () {
    var role = S.role(), picks = document.querySelectorAll('.bk-pick:checked'), n = 0;
    for (var i = 0; i < picks.length; i++) {
      var r = TS.SHEET_ROWS[Number(picks[i].value)];
      S.createBooking({ ref: r.ref, desc: r.desc, client: r.client, pallets: r.pallets, weight: r.weight, from: TS.whOf('AGS', role.branch), to: r.to, day: 0, settle: 'bill' }, { src: 'sheet' });
      n++;
    }
    U.closeLayer(); TS.app.render();
    U.toast(n ? '已从 ' + TS.CFG.sheet + ' 带入 ' + n + ' 票订单。' : '没有选中任何一行。', n ? {} : { tone: 'warn' });
  };

  /* ---------------------------------------------------------- how it fits together */
  /* the product's data model, with the name each thing has on these screens */
  P.modelCard = function () {
    function box(en, cn, where, cls) { return '<div class="mbox ' + (cls || '') + '"><b>' + en + '</b><span>' + cn + '</span><small>' + where + '</small></div>'; }
    function arrow(t) { return '<span class="marrow"><i>' + t + '</i>' + ic('right') + '</span>'; }
    return '<div class="model"><div class="mrow">' + box('Inbound Order', '进来的消息 / 表格行 / TMS 订单', '工作台 · 收单') + arrow('Convert 1:1') +
      box('Booking / Shipment', '订单', '订单页 · 待配载', 'hot') + arrow('M:N') + box('Load / Consol', '车次', '车次页', 'hot') + '</div>' +
      '<div class="mrow sub">' + box('Shipment Lines', '货物明细', '订单里的板数、板型、重量') + box('Warehouse Order → Handling Units', '仓库作业 · 板 / LP 标签', '仓库任务页') +
      box('Manifest', '舱单：这趟车带的每一行货', '车次页 · 舱单与装载') + box('Stops · Transport Legs', '停靠站 · 运输段', '车次页 · 路线') + '</div></div>';
  };

  /* -------------------------------------------------------------- the page */
  A['bk-set'] = function (el) { V.bk[el.getAttribute('data-k')] = el.tagName === 'INPUT' ? el.value : el.getAttribute('data-v'); TS.app.render(); };
  var TABS = [['todo', '待配载'], ['planned', '已配载'], ['transit', '运输中'], ['delivered', '已送达'], ['all', '全部']];
  P.bookings = function () {
    var role = S.role(), ops = role.kind === 'ops', f = V.bk, q = (f.q || '').trim().toLowerCase();
    var all = S.bookingsFor(role.id).map(function (b) { return { b: b, st: S.bookingState(b) }; });
    function inTab(x, tab) {
      var s = x.st.status;
      return tab === 'all' || (tab === 'todo' ? !!x.st.next && s !== 'canceled' : tab === 'planned' ? s === 'planned' && !x.st.next : s === tab);
    }
    var list = all.filter(function (x) {
      if (q) return [x.b.id, x.b.ref, x.b.desc, x.b.client, TS.LOCS[x.b.from].code, TS.LOCS[x.b.to].code, TS.LOCS[x.b.to].city, x.st.trip ? x.st.trip.id : ''].join(' ').toLowerCase().indexOf(q) >= 0;
      return inTab(x, f.tab);
    }).sort(function (a, c) { return c.b.at - a.b.at; });
    var html = '<div class="page"><header class="pagehead"><div><h1>' + ic('inbox') + '订单<small>Booking</small></h1>' +
      '<p>每一批要运的货是一条订单：消息、' + TS.CFG.sheet + ' 的一行、TMS 推来的一单，都先变成订单；配到车上，就是那趟车舱单里的一行。</p></div>' +
      '<div class="a">' + (ops && role.co === 'AGS' ? U.btn('从 ' + TS.CFG.sheet + ' 带入', 'bk-import-open', {}, '', 'table') : '') + (ops ? U.btn('新建订单', 'bk-new', {}, 'primary', 'plus') : '') + '</div></header>' +
      '<div class="tabbar"><span class="seg" role="tablist">' + TABS.map(function (t) {
        var n = all.filter(function (x) { return inTab(x, t[0]); }).length;
        return '<button type="button" role="tab" data-act="bk-set" data-k="tab" data-v="' + t[0] + '" class="' + (f.tab === t[0] && !q ? 'on' : '') + '">' + t[1] + '<i>' + n + '</i></button>';
      }).join('') + '</span><span class="sp"></span><span class="search">' + ic('filter') + '<input type="search" id="bk-q" data-in="bk-set" data-k="q" value="' + esc(f.q || '') + '" placeholder="搜订单号、运单号、客户、站点…" aria-label="搜索订单"></span></div>';
    html += list.length ? '<div class="bk-list">' + list.map(function (x) { return P.bkRow(x.b, { st: x.st }); }).join('') + '</div>'
      : U.empty('inbox', q ? '没有找到「' + esc(f.q) + '」' : '这里没有订单', q ? '换一个词试试。' : (f.tab === 'todo' ? '所有货都已经配好车了。' : ''), '');
    html += U.panel('这些东西是怎么连起来的', P.modelCard() + '<p class="basis">' + ic('info') + '<span>名称按产品的数据结构图对齐。一条订单可以分几段、搭几趟车，一趟车带很多条订单（多对多）；推送 ' + TS.CFG.erp + ' 时，车次是 Consol，订单是 Shipment，每一段是 Leg。</span></p>', { icon: 'layers', cls: 'quiet' });
    return html + '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
