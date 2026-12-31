/* Bookings (订单): one piece of freight a company has to move. A message, a Tracking Sheet row or a TMS order becomes
   a booking; putting it on a truck makes it a line of that trip's manifest. This file draws a booking wherever it
   appears (the workbench pool, the bookings page, its own dialog) and holds the one-click ways to give it a truck. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  var SRC_ICON = { ai: 'msg', manual: 'edit', sheet: 'table', api: 'link', trip: 'truck' };
  function bkPill(st) { var s = TS.BK_STATUS[st.status]; return U.pill(s.tone, s.label); }
  function srcTag(b) { return '<span class="tag src">' + ic(SRC_ICON[b.src] || 'edit') + (TS.BK_SRC[b.src] || b.src) + '</span>'; }
  P.srcTag = srcTag;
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
    if (!trip || !S.canAssign(role.id, trip)) { TS.app.render(); U.toast('这趟车现在不能加货。', { tone: 'warn' }); return false; }
    var r = S.assignBooking(b.id, tripId);
    U.closeLayer(); TS.app.render();
    if (!r.ok) { U.toast(r.why, { tone: 'warn' }); return false; }
    U.toast('订单 ' + b.id + ' 已放上卡车 ' + tripId + '（' + E.codes(trip.stops).join(' → ') + '），还能放 ' + r.free + ' 板。',
      { btn: { label: '打开车次', act: 'go', data: { to: '#/trip/' + tripId } } });
    return true;
  };
  /* onto the other company's truck, in one click: the request goes out with what the booking already says */
  P.quickApply = function (b, tripId) {
    var trip = S.trip(tripId), role = S.role();
    if (!trip || !S.can(role.id, 'apply', trip)) { TS.app.render(); U.toast('这趟车现在不能申请了。', { tone: 'warn' }); return null; }
    var q = S.submitRequest(tripId, S.bookingCargo(b));
    U.closeLayer(); TS.app.render();
    U.handoff('订单 ' + b.id + ' 已申请搭卡车 ' + tripId + '（' + E.codes(trip.stops).join(' → ') + '），等 ' + TS.CO[trip.owner].name + ' 审批。', S.nextStep(trip), '#/trip/' + tripId + '?f=share');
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
  function sugBtns(b, m, one) {
    var d = { bk: b.id, trip: m.trip.id };
    if (m.own) return U.btn('加入', 'bk-assign', d, 'small primary', 'plus');
    if (m.level === 'ok') return (one ? '' : U.btn('装载图', 'bk-apply', d, 'small')) + U.btn('申请', 'bk-quick', d, 'small primary', 'send');
    return U.btn(m.level === 'review' ? '查看' : '为什么', 'bk-apply', d, m.level === 'review' ? 'small primary' : 'small', 'right');
  }
  /* the truck on offer, in one line */
  function sugLine(m) {
    var t = m.trip, L = m.own ? null : E.LEVELS[m.level], why = m.own || m.level === 'ok' ? [] : m.ev.reasons.filter(function (r) { return r.lv === m.level; }).map(function (r) { return r.title; });
    why = why.filter(function (x, i) { return why.indexOf(x) === i; });
    return '<span class="sug ' + (m.own ? 'own' : m.level) + '">' + ic(m.own ? 'truck' : L.icon) + '<b>' + t.id + '</b><span>' + (m.own ? '自己的车' : TS.CO[t.owner].name + ' 的车') + '</span><span>' + E.dayName(E.tripDay(t)) + ' ' + E.hm(t.stops[0].arrive) + '</span><span class="lv">' +
      (m.own ? '还能放 ' + m.lp.free + ' 板' + (m.lp.reserve ? ' · 预留 ' + m.lp.reserve + ' 板' : '') : L.label + (why.length ? '：' + why.join('、') : '')) + '</span></span>';
  }
  /* one leg of a booking: the truck it rides and how far that truck takes it */
  function legLine(l, i, many) {
    var t = l.trip, c = l.cargo, drop = t.stops.filter(function (x) { return x.kind === 'drop' && x.loc === c.to; })[0];
    var off = t.status === 'done' || (drop && drop.act && drop.act.depart != null);
    return '<span class="sug on">' + ic(off ? 'okc' : 'truck') + (many ? '<i class="legno">' + (i + 1) + '</i><span>' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + '</span>' : '') + '<a href="#/trip/' + t.id + '"><b>' + t.id + '</b></a><span>' +
      (off ? '已到 ' + TS.LOCS[c.to].code : drop ? E.dt(drop.arrive + (t.delayMin || 0)) + ' 到 ' + TS.LOCS[c.to].code : TS.STATUS[t.status].label) + '</span></span>';
  }
  /* a row: what it is, the best truck for it, and the one thing to do next. o.st: its state when already worked out */
  P.bkRow = function (b, o) {
    o = o || {};
    var role = S.role(), st = o.st || S.bookingState(b), can = planner(role, b, st), acts = '';
    var many = st.links.length > 1 || (st.links.length > 0 && !!st.next), n = st.links.length + 1, sug = st.links.map(function (l, i) { return legLine(l, i, many); }).join('');
    var leg = many && st.next ? '<i class="legno todo">' + n + '</i><span>' + TS.LOCS[st.next.from].code + ' → ' + TS.LOCS[st.next.to].code + '</span>' : '';
    if (st.req) {
      var q = st.req, t = S.trip(q.trip), task = S.get().tasks.filter(function (k) { return k.trip === t.id && k.type === 'approve_request' && k.status === 'open'; })[0];
      if (q.status === 'pending') {
        sug += '<span class="sug wait">' + ic('clock') + leg + '<b>' + t.id + '</b><span>等 ' + TS.CO[t.owner].name + ' 审批</span></span>';
        acts = (can && task ? U.btn('提醒', 'nudge', { task: task.id }, 'small', 'bell') : '') + U.btn('打开', 'go', { to: '#/trip/' + t.id + '?f=share' }, 'small ghost');
      } else {
        sug += '<span class="sug review">' + ic('alert') + leg + '<b>' + t.id + '</b><span>' + TS.CO[t.owner].name + ' 要求修改' + (q.note ? '：' + esc(q.note) : '') + '</span></span>';
        acts = can ? U.btn('修改申请', 'go', { to: '#/trip/' + t.id + '/apply' }, 'small primary', 'edit') : '';
      }
    } else if (st.next && st.status !== 'canceled') {
      if (!can) sug += '<span class="sug none">' + ic('clock') + leg + '<span>等 ' + TS.hubOf(st.next.from) + ' 站配车</span></span>';
      else {
        var list = S.suggest(b, role.id), m = list[0] && list[0].level !== 'no' ? list[0] : null;
        sug += m ? leg + sugLine(m) : '<span class="sug none">' + ic('info') + leg + '<span>没有合适的车</span></span>';
        acts = m ? (list.length > 1 ? '<button type="button" class="linkbtn" data-act="bk-open" data-bk="' + b.id + '">其他 ' + (list.length - 1) + ' 趟</button>' : '') + sugBtns(b, m, true) : U.btn('发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus');
      }
    }
    return '<div class="row bk ' + st.status + '"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + TS.LOCS[b.from].code + ' → ' + TS.LOCS[b.to].code + '</b>' +
      '<small><button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : b.desc ? '<span>' + esc(b.desc) + '</span>' : '') + '<span>' + U.readyText(b) + '</span>' +
      (many ? '<span>分 ' + (st.next ? n : st.links.length) + ' 段</span>' : '') + (st.next || st.status === 'planned' ? '' : bkPill(st)) + '</small>' + (sug ? '<div class="sugs">' + sug + '</div>' : '') + '</div>' + (acts ? '<div class="a">' + acts + '</div>' : '') + '</div>';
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
        if (m.level === 'ok' && taken[t.id]) why = t.id + ' 正在审批别的申请';
        else if (m.level === 'review' && !why) why = t.id + ' 需要人工确认';
        return false;
      });
      steps.push(pick ? { b: b, kind: pick.kind, trip: pick.trip, ev: pick.ev } : { b: b, kind: 'skip', why: why || '没有合适的车' });
    });
    return steps;
  }
  A['bk-auto-open'] = function () {
    var steps = autoPlan(S.role()), go = steps.filter(function (s) { return s.kind !== 'skip'; });
    var rows = steps.map(function (s) {
      var b = s.b, what = s.kind === 'assign' ? '<span class="tag accent">' + ic('plus') + '加入 ' + s.trip.id + '</span>'
        : s.kind === 'apply' ? '<span class="tag ok">' + ic('send') + '申请 ' + TS.CO[s.trip.owner].name + ' 的 ' + s.trip.id + '</span>'
          : '<span class="tag">' + ic('clock') + '先不动</span>';
      return '<div class="row line"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + TS.LOCS[b.from].code + ' → ' + TS.LOCS[b.to].code + '</b><small><span>' + b.id + '</span>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : '') + '</small></div>' +
        '<span class="st">' + what + (s.kind === 'skip' ? '<small class="soft">' + esc(s.why) + '</small>' : s.kind === 'apply' ? '<small class="soft">预计 ' + E.dt(s.ev.plan.etaDest) + ' 到</small>' : '') + '</span></div>';
    }).join('');
    U.modal({ title: '一键配车', icon: 'spark',
      body: '<div class="rows">' + rows + '</div>',
      foot: U.btn('取消', 'layer-close') + (go.length ? U.btn('确认，配 ' + go.length + ' 票', 'bk-auto-do', {}, 'primary', 'check') : '') });
  };
  A['bk-auto-do'] = function () {
    var role = S.role(), n = { assign: 0, apply: 0, fail: 0 }, lastTrip = null;
    autoPlan(role).forEach(function (s) {
      if (s.kind === 'assign') { if (S.assignBooking(s.b.id, s.trip.id).ok) n.assign++; else n.fail++; }
      else if (s.kind === 'apply' && S.can(role.id, 'apply', s.trip)) { S.submitRequest(s.trip.id, S.bookingCargo(s.b)); n.apply++; lastTrip = s.trip; }
    });
    U.closeLayer(); TS.app.render();
    var text = [n.assign ? n.assign + ' 票加入自己的车' : '', n.apply ? n.apply + ' 票已申请搭车' : '', n.fail ? n.fail + ' 票没有放上去' : ''].filter(Boolean).join('，') + '。';
    if (lastTrip) U.handoff(text, S.nextStep(lastTrip), '#/plan?f=req'); else U.toast(text);
  };

  /* --------------------------------------------------------- booking dialog */
  function timeline(b, st) {
    var steps = [['收单', '', true], ['配车', '', false], ['运输', '', false], ['送达', '', false]];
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
      body += '<h4 class="sect">运输段（Leg）</h4>' + st.links.map(function (l, i) {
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
        }).join('') : '<p class="quietline">' + ic('info') + '没有合适的车</p>') +
          '<div class="a">' + U.btn('发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus') + '</div>';
      } else body += '<h4 class="sect">' + head + '待配车</h4><p class="quietline">' + ic('clock') + '等 ' + TS.hubOf(st.next.from) + ' 站配车</p>';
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
    var more = d.ref || d.desc || d.client || d.contact || d.note || d.bill != null || d.fragile || (d.ptype && d.ptype !== 'std') || d.settle === 'pay';
    return '<input type="hidden" id="bk-id" value="' + (b ? b.id : '') + '"><div class="fgrid">' +
      U.field('从', '<input type="text" value="' + esc(E.locLabel(from)) + '" disabled>', {}) +
      U.field('到', '<select id="bk-to">' + U.destOpts(co, d.to || '', { blank: '请选择', not: TS.hubOf(from) }) + '</select>', { id: 'bk-to' }) +
      U.field('板数', U.stepper('bk-pallets', d.pallets, 1, 26), {}) +
      U.field('重量（lbs）', '<input type="number" id="bk-weight" min="0" step="50" value="' + (d.weight != null ? d.weight : '') + '" placeholder="不填按 ' + TS.RULES.defaultLbs + ' lbs/板">', { id: 'bk-weight' }) +
      U.field('哪天发', '<select id="bk-day">' + U.dayOpts(d.day != null ? d.day : 0) + '</select>', { id: 'bk-day' }) +
      U.field('备货时段', '<select id="bk-win">' + U.opts([['', '不限']].concat(['am', 'pm', 'eve'].map(function (k) { return [k, TS.WINDOWS[k].label + ' ' + TS.WINDOWS[k].en]; })), d.win || '') + '</select>', { id: 'bk-win' }) +
      '</div><details class="more-d"' + (b && more ? ' open' : '') + '><summary>更多（可选）</summary><div class="fgrid">' +
      U.field('运单号 / 参考号', '<input type="text" id="bk-ref" value="' + esc(d.ref || '') + '">', { id: 'bk-ref' }) +
      U.field('货物', '<input type="text" id="bk-desc" value="' + esc(d.desc || '') + '">', { id: 'bk-desc' }) +
      U.field('板型', '<select id="bk-ptype">' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size + ' in']; }), d.ptype || 'std') + '</select>', { id: 'bk-ptype' }) +
      U.field('货物要求', '<label class="check"><input type="checkbox" id="bk-stack"' + (d.stackable ? ' checked' : '') + '>可堆叠</label><label class="check"><input type="checkbox" id="bk-fragile"' + (d.fragile ? ' checked' : '') + '>易碎</label>', {}) +
      U.field('客户', '<input type="text" id="bk-client" list="bk-clients" value="' + esc(d.client || '') + '"><datalist id="bk-clients">' + (co === 'AGS' ? Object.keys(TS.CLIENTS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '') + '</datalist>', { id: 'bk-client', priv: co }) +
      U.field('向客户收（$）', '<input type="number" id="bk-bill" min="0" step="10" value="' + (d.bill != null ? d.bill : '') + '">', { id: 'bk-bill', priv: co }) +
      U.field('联系人', '<input type="text" id="bk-contact" value="' + esc(d.contact || '') + '">', { id: 'bk-contact' }) +
      U.field('搭车时结算', '<select id="bk-settle">' + U.opts(['bill', 'pay'].map(function (k) { return [k, TS.SETTLE[k].label]; }), d.settle || 'bill') + '</select>', { id: 'bk-settle' }) +
      U.field('备注', '<input type="text" id="bk-note" value="' + esc(d.note || '') + '">', { id: 'bk-note', wide: true }) +
      '</div></details><div id="bk-msg"></div>';
  }
  A['bk-new'] = function () {
    U.modal({ title: '新建订单', icon: 'inbox', wide: true, body: bkForm(null),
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
    U.toast(cur ? '订单 ' + b.id + ' 已更新。' : '已生成订单 ' + b.id + '。');
  };

  /* ---------------------------------------------------------- how it fits together */
  /* the product's data model, with the name each thing has on these screens */
  P.modelCard = function () {
    function box(en, cn, where, cls) { return '<div class="mbox ' + (cls || '') + '"><b>' + en + '</b><span>' + cn + '</span><small>' + where + '</small></div>'; }
    function arrow(t) { return '<span class="marrow"><i>' + t + '</i>' + ic('right') + '</span>'; }
    return '<div class="model"><div class="mrow">' + box('Inbound Order', '消息 / 表格行 / TMS 单', '第 1 步') + arrow('Convert 1:1') +
      box('Booking / Shipment', '订单', '第 2 步 · 配车', 'hot') + arrow('M:N') + box('Load / Consol', '车次', '第 3 步 · 车次', 'hot') + '</div>' +
      '<div class="mrow sub">' + box('Shipment Lines', '货物明细', '订单') + box('Warehouse Order → Handling Units', '仓库作业 · 板标签', '仓库') +
      box('Manifest', '舱单', '车次 · 货物') + box('Stops · Transport Legs', '停靠站 · 运输段', '车次 · 路线') + '</div></div>';
  };

  /* -------------------------------------------------------------- the page */
  A['bk-set'] = function (el) { V.bk[el.getAttribute('data-k')] = el.tagName === 'INPUT' ? el.value : el.getAttribute('data-v'); TS.app.render(); };
  var TABS = [['todo', '待配车'], ['planned', '已配车'], ['transit', '运输中'], ['delivered', '已送达'], ['all', '全部']];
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
    var html = '<div class="page">' + (ops ? '<a class="back" href="#/inbound">' + ic('left') + 'Inbound Order</a>' : '') + '<header class="pagehead"><h1>订单</h1>' + (ops ? '<div class="a">' + U.btn('新建', 'bk-new', {}, 'primary', 'plus') + '</div>' : '') + '</header>' +
      '<div class="toolbar"><span class="seg scroll" role="tablist">' + TABS.map(function (t) {
        var n = all.filter(function (x) { return inTab(x, t[0]); }).length;
        return '<button type="button" role="tab" data-act="bk-set" data-k="tab" data-v="' + t[0] + '" class="' + (f.tab === t[0] && !q ? 'on' : '') + '">' + t[1] + '<i>' + n + '</i></button>';
      }).join('') + '</span><span class="sp"></span><span class="search">' + ic('filter') + '<input type="search" id="bk-q" data-in="bk-set" data-k="q" value="' + esc(f.q || '') + '" placeholder="搜索" aria-label="搜索订单"></span></div>';
    return html + (list.length ? '<div class="rows">' + list.map(function (x) { return P.bkRow(x.b, { st: x.st }); }).join('') + '</div>' : U.empty('inbox', q ? '没有找到「' + esc(f.q) + '」' : '这里没有订单', '', '')) + '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
