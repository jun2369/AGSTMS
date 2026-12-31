/* Orders (Inbound Order): one piece of freight a company has to move. All orders of both companies stand on one list that
   everybody can read: who entered it, where it goes, and how far it has come (waiting for a truck, on a truck, on the
   road, delivered). This file draws that list, the order's own dialog and its form, and holds the one-click ways an
   operator gives an order a truck. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  var SRC_ICON = { ai: 'msg', manual: 'edit', sheet: 'table', api: 'link', trip: 'truck' };
  function srcTag(b) { return '<span class="tag src">' + ic(SRC_ICON[b.src] || 'edit') + (TS.BK_SRC[b.src] || b.src) + '</span>'; }
  P.srcTag = srcTag;
  function weightOf(b) { return b.weight != null ? E.num(b.weight) + ' lbs' : '约 ' + E.num(b.pallets * TS.RULES.defaultLbs) + ' lbs'; }
  /* who finds an order its truck: the office of the company it belongs to */
  function planner(role, b, st) { return role.kind === 'ops' && role.co === b.co && !!st.next && st.status !== 'canceled'; }
  /* a truck by its number: a link for who may open it, only the number for everybody else */
  function truckNo(role, trip, close) {
    return S.canSee(role.id, trip) ? '<button type="button" class="linkbtn tid" data-act="go" data-to="#/trip/' + trip.id + '">' + trip.id + '</button>' : '<span class="tid">' + trip.id + '</span>';
  }
  /* what the truck is doing with it, in a few words */
  function truckNote(st) {
    var t = st.trip, o, d;
    if (!t) return '';
    o = E.origin(t); d = E.dest(t);
    switch (st.status) {
      case 'requested': return '等 ' + TS.CO[t.owner].name + ' 审批';
      case 'changes': return TS.CO[t.owner].name + ' 要求修改';
      case 'transit': return '预计 ' + E.dt(d.arrive + (t.delayMin || 0)) + ' 到';
      case 'delivered': return d.act && d.act.arrive != null ? E.dt(d.act.arrive) + ' 送达' : '';
      case 'loaded': return '预计 ' + E.dt(o.depart) + ' 发车';
      default: return E.dt(o.arrive) + ' 装车';
    }
  }

  /* the truck to offer first for an order, or null when nothing fits */
  P.bestFor = function (b) { var m = S.suggest(b)[0]; return m && m.level !== 'no' ? m : null; };
  /* ------------------------------------------------- the three ways onto a truck */
  /* onto one of the company's own trucks: no request, no fee */
  P.assign = function (b, tripId) {
    var trip = S.trip(tripId), role = S.role();
    if (!trip || !S.canAssign(role.id, trip)) { TS.app.render(); U.toast('这趟车现在不能加货。', { tone: 'warn' }); return false; }
    var r = S.assignBooking(b.id, tripId);
    U.closeLayer(); TS.app.render();
    if (!r.ok) { U.toast(r.why, { tone: 'warn' }); return false; }
    U.toast('订单 ' + b.id + ' 已放上卡车 ' + tripId + '（' + E.lane(trip) + '），还能放 ' + r.free + ' 板。', { btn: { label: '打开车次', act: 'go', data: { to: '#/trip/' + tripId } } });
    return true;
  };
  /* onto the other company's truck, in one click: the request goes out with what the order already says */
  P.quickApply = function (b, tripId) {
    var trip = S.trip(tripId), role = S.role();
    if (!trip || !S.can(role.id, 'apply', trip)) { TS.app.render(); U.toast('这趟车现在不能申请了。', { tone: 'warn' }); return null; }
    var q = S.submitRequest(tripId, S.bookingCargo(b));
    U.closeLayer(); TS.app.render();
    U.handoff('订单 ' + b.id + ' 已申请搭卡车 ' + tripId + '（' + E.lane(trip) + '），等 ' + TS.CO[trip.owner].name + ' 审批。', S.nextStep(trip), '#/trip/' + tripId + '?f=share');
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

  /* --------------------------------------------- an order that waits for a truck */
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
    return '<span class="sug ' + (m.own ? 'own' : m.level) + '">' + ic(m.own ? 'truck' : L.icon) + '<b>' + t.id + '</b><span>' + (m.own ? '自己的车' : TS.CO[t.owner].name + ' 的车') + '</span><span>' + E.dt(t.stops[0].arrive) + '</span><span class="lv">' +
      (m.own ? '还能放 ' + m.lp.free + ' 板' + (m.lp.reserve ? ' · 预留 ' + m.lp.reserve + ' 板' : '') : L.label + (why.length ? '：' + why.join('、') : '')) + '</span></span>';
  }
  /* a row of the planning page: what it is, the best truck for it, and the one thing to do next */
  P.bkRow = function (b, st) {
    var sug = '', acts = '', q = st.req;
    if (q) {
      var t = S.trip(q.trip), task = S.openTask(t, 'approve_request');
      if (q.status === 'pending') {
        sug = '<span class="sug wait">' + ic('clock') + '<b>' + t.id + '</b><span>等 ' + TS.CO[t.owner].name + ' 审批</span></span>';
        acts = (task ? U.btn('提醒', 'nudge', { task: task.id }, 'small', 'bell') : '') + U.btn('打开', 'go', { to: '#/trip/' + t.id + '?f=share' }, 'small ghost');
      } else {
        sug = '<span class="sug review">' + ic('alert') + '<b>' + t.id + '</b><span>' + TS.CO[t.owner].name + ' 要求修改' + (q.note ? '：' + esc(q.note) : '') + '</span></span>';
        acts = U.btn('修改申请', 'go', { to: '#/trip/' + t.id + '/apply' }, 'small primary', 'edit');
      }
    } else {
      var list = S.suggest(b), m = list[0] && list[0].level !== 'no' ? list[0] : null;
      sug = m ? sugLine(m) : '<span class="sug none">' + ic('info') + '<span>没有合适的车</span></span>';
      acts = m ? (list.length > 1 ? '<button type="button" class="linkbtn" data-act="bk-open" data-bk="' + b.id + '">其他 ' + (list.length - 1) + ' 趟</button>' : '') + sugBtns(b, m, true) : U.btn('发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus');
    }
    return '<div class="row bk ' + st.status + '"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + U.od(b) + '</b>' +
      '<small><button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : b.desc ? '<span>' + esc(b.desc) + '</span>' : '') + '<span>' + U.readyText(b) + '</span></small>' +
      '<div class="sugs">' + sug + '</div></div><div class="a">' + acts + '</div></div>';
  };
  A['bk-assign'] = function (el) { P.assign(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  A['bk-quick'] = function (el) { P.quickApply(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  A['bk-apply'] = function (el) { P.applyFrom(S.booking(el.getAttribute('data-bk')), el.getAttribute('data-trip')); };
  /* nothing fits: start a truck that already carries this order */
  A['bk-newtrip'] = function (el) { var b = S.booking(el.getAttribute('data-bk')); U.closeLayer(); P.formFromBookings([b]); };

  /* ------------------------------------------- one click for everything that waits */
  /* what "一键配车" would do, worked out without changing anything: own trucks are filled as far as they have room; a truck
     of the other company takes one request at a time; anything that needs a human look is left alone */
  function autoPlan(role) {
    var taken = {}, used = {}, steps = [];
    P.todoBookings(role).forEach(function (x) {
      if (x.st.status !== 'open') return;
      var b = x.b, pick = null, why = '';
      S.suggest(b).some(function (m) {
        var t = m.trip;
        if (m.own) {
          var need = E.positionsFor(b, E.veh(t));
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
      return '<div class="row line"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + U.od(b) + '</b><small><span>' + b.id + '</span>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : '') + '</small></div>' +
        '<span class="st">' + what + (s.kind === 'skip' ? '<small class="soft">' + esc(s.why) + '</small>' : s.kind === 'apply' ? '<small class="soft">预计 ' + E.dt(s.ev.plan.etaDest) + ' 到</small>' : '') + '</span></div>';
    }).join('');
    U.modal({ title: '一键配车', icon: 'spark', body: '<div class="rows">' + rows + '</div>',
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

  /* ============================================================ ① Inbound Order */
  /* the list, for every role. A tile per state that counts and filters; then the company, the station, one's own, a search */
  var TILES = [['', '全部'], ['open', '待配车'], ['requested', '已申请'], ['planned', '已配车'], ['loaded', '已装车'], ['transit', '运输中'], ['delivered', '已送达']];
  function inTile(x, k) { var s = x.st.status; return !k || s === k || (k === 'requested' && s === 'changes'); }
  function scope(list, role) {
    var f = V.ord;
    return list.filter(function (x) { return (!f.co || x.b.co === f.co) && (!f.hub || TS.hubOf(x.b.from) === f.hub || TS.hubOf(x.b.to) === f.hub) && (!f.mine || x.b.by === role.person); });
  }
  /* cur: the tile that is on; null on another page, where a tile leads to the list */
  P.orderTiles = function (cur) {
    var role = S.role(), list = S.orders(role.id);
    if (cur != null) list = scope(list, role);
    return '<div class="otiles" role="group" aria-label="按状态筛选">' + TILES.map(function (t) {
      return '<button type="button" data-act="ord-tile" data-v="' + t[0] + '" class="' + (t[0] ? 't-' + TS.BK_STATUS[t[0]].tone : 't-all') + (cur === t[0] ? ' on' : '') + '"' + (cur != null ? ' aria-pressed="' + (cur === t[0]) + '"' : '') + '><b>' +
        list.filter(function (x) { return inTile(x, t[0]); }).length + '</b><span>' + t[1] + '</span></button>';
    }).join('') + '</div>';
  };
  function noFilter() { return { st: '', co: '', hub: '', mine: false, q: '' }; }
  A['ord-tile'] = function (el) {
    var here = /^#\/inbound/.test(TS.app.route());
    if (!here) V.ord = noFilter();
    V.ord.st = el.getAttribute('data-v'); V.ord.q = '';
    if (here) TS.app.render(); else TS.app.go('#/inbound');
  };
  A['ord-set'] = function (el) {
    var k = el.getAttribute('data-k');
    V.ord[k] = k === 'mine' ? el.checked : el.tagName === 'BUTTON' ? el.getAttribute('data-v') : el.value;
    TS.app.render();
  };
  A['ord-reset'] = function () { V.ord = noFilter(); TS.app.render(); };
  function found(x, q) {
    var b = x.b, text = [b.id, b.ref, b.desc, b.client, b.by, TS.CO[b.co].name, TS.LOCS[b.from].code, TS.LOCS[b.from].city, TS.LOCS[b.to].code, TS.LOCS[b.to].city, x.st.trip ? x.st.trip.id : ''].join(' ').toLowerCase();
    return q.split(/\s+/).every(function (w) { return text.indexOf(w) >= 0; });
  }
  /* the one thing this person can do about an order without opening it */
  function rowAct(x, role) {
    var b = x.b, st = x.st, t = st.trip;
    if (!t) return planner(role, b, st) ? '<button type="button" class="btn small" data-act="bk-open" data-bk="' + b.id + '">去配车</button>' : '';
    if (st.status === 'loaded' && S.can(role.id, 'depart', t)) return U.btn('发车', 'wh-go-open', { trip: t.id }, 'small primary', 'truck');
    if (st.status === 'transit' && S.can(role.id, 'delay', t)) return U.btn('延误', 'delay-open', { trip: t.id }, 'small', 'clock');
    return '';
  }
  function lateTag(st) { var t = st.trip; return t && t.delayMin && /^(planned|loaded|transit)$/.test(st.status) ? '<small class="late">晚 ' + E.dur(t.delayMin) + '</small>' : ''; }
  function ordRow(x, role) {
    var b = x.b, st = x.st, note = truckNote(st), go = rowAct(x, role);
    return '<tr class="ord' + (V.ord.fresh === b.id ? ' fresh' : '') + '" data-act="bk-open" data-bk="' + b.id + '">' +
      '<td class="c-id"><button type="button" class="linkbtn tid" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' + U.co(b.co) + '</td>' +
      '<td class="c-lane"><b>' + U.od(b) + '</b><small>' + U.readyText(b) + '</small></td>' +
      '<td class="c-qty"><b>' + b.pallets + '</b> 板</td>' +
      '<td class="c-st">' + U.orderState(st.status) + lateTag(st) + '</td>' +
      '<td class="c-truck">' + (st.trip ? truckNo(role, st.trip) + (note ? '<small>' + note + '</small>' : '') : '<span class="soft">—</span>') + '</td>' +
      '<td class="c-by">' + U.mail(b.by) + '<small>' + E.dt(b.at) + '</small></td><td class="c-go">' + go + '</td></tr>';
  }
  P.inbound = function () {
    var role = S.role(), f = V.ord, q = (f.q || '').trim().toLowerCase(), can = S.canOrder(role.id), all = scope(S.orders(role.id), role);
    var list = all.filter(function (x) { return q ? found(x, q) : inTile(x, f.st); }), any = f.st || f.co || f.hub || f.mine || q;
    return P.pageHead('', 'Inbound Order', can ? '<button type="button" class="btn' + (V.ai.open ? ' on' : '') + '" data-act="ai-open" aria-expanded="' + (V.ai.open ? 'true' : 'false') + '">' + ic('msg') + '粘贴消息</button>' + U.btn('新建订单', 'bk-new', {}, 'primary', 'plus') : '',
      '两家公司、所有站点的订单都在这里，每个人都能看到：谁建的、现在到哪一步。客户和价格只有自己公司的运营和财务能看到。') +
      (can && V.ai.open ? P.aiBox() : '') + P.orderTiles(q ? null : f.st) +
      '<div class="toolbar">' + U.seg('ord-set', 'co', [['', '两家公司'], ['AGS', 'AGS'], ['SPX', 'SpeedX']], f.co, '公司') +
      '<select data-in="ord-set" data-k="hub" aria-label="站点">' + U.hubOpts(f.hub) + '</select>' +
      (can ? '<label class="check"><input type="checkbox" data-in="ord-set" data-k="mine"' + (f.mine ? ' checked' : '') + '>我建的</label>' : '') + '<span class="sp"></span>' +
      '<span class="search">' + ic('filter') + '<input type="search" id="ord-q" data-in="ord-set" data-k="q" value="' + esc(f.q || '') + '" placeholder="搜索" aria-label="搜索订单"></span></div>' +
      (list.length ? '<div class="runs"><table class="ord-t"><thead><tr><th>订单号</th><th>路线</th><th>板数</th><th>状态</th><th>卡车</th><th>创建人</th><th></th></tr></thead><tbody>' + list.map(function (x) { return ordRow(x, role); }).join('') + '</tbody></table></div>'
        : U.empty('inbox', q ? '没有找到「' + f.q + '」' : '这里没有订单', '', any ? U.btn('清除筛选', 'ord-reset', {}, 'small') : '')) + '</div>';
  };

  /* --------------------------------------------------------------- one order */
  /* its way, step by step, with the time each step was done */
  function timeline(b, st) {
    var s = st.status, at = TS.BK_FLOW.indexOf(s === 'requested' || s === 'changes' ? 'open' : s), t = st.trip, o = t ? E.origin(t).act || {} : {}, d = t ? E.dest(t).act || {} : {};
    var steps = [['建单', E.dt(b.at)], ['配车', s === 'requested' || s === 'changes' ? truckNote(st) : t ? t.id : ''], ['装车', o.load != null ? E.dt(o.load) : ''], ['发车', o.depart != null ? E.dt(o.depart) : ''], ['送达', d.arrive != null ? E.dt(d.arrive) : t && S.running(t) ? '预计 ' + E.dt(E.dest(t).arrive + (t.delayMin || 0)) : '']];
    return '<ol class="flow mini">' + steps.map(function (x, k) {
      var cls = s === 'canceled' ? 'todo' : k <= at ? 'done' : k === at + 1 ? 'now' : 'todo';
      return '<li class="' + cls + '"><span class="d">' + (cls === 'done' ? ic('check') : k + 1) + '</span>' + x[0] + (x[1] ? '<small>' + x[1] + '</small>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  /* what can be said about the truck from the order: it has left, it is late, it has arrived */
  function truckActs(role, t) {
    var a = !t ? '' : (S.can(role.id, 'depart', t) ? U.btn('发车', 'wh-go-open', { trip: t.id }, t.status === 'loading' ? 'small primary' : 'small', 'truck') : '') +
      (S.can(role.id, 'delay', t) ? U.btn('延误', 'delay-open', { trip: t.id }, 'small', 'clock') : '') + (S.can(role.id, 'receive', t) ? U.btn('确认送达', 'wh-recv-open', { trip: t.id }, 'small', 'check') : '');
    return a ? '<div class="a">' + a + '</div>' : '';
  }
  A['bk-open'] = function (el) {
    var id = el.getAttribute('data-bk'), role = S.role(), raw = S.booking(id);
    if (!raw) return;
    var b = S.cargoView(role.id, raw), st = S.bookingState(raw), own = role.co === b.co, office = own && role.kind !== 'wh', can = planner(role, raw, st), edit = S.canEditOrder(role.id, raw);
    var body = '<div class="bk-head">' + U.orderState(st.status) + srcTag(b) + (office && b.cwNo ? '<span class="tag">' + TS.CFG.erp + ' Shipment ' + esc(b.cwNo) + '</span>' : '') + '</div>' + timeline(b, st) +
      '<div class="cols2"><div>' + U.kv([
        ['创建人', U.mail(b.by)], ['公司', U.co(b.co)], ['从 → 到', esc(E.locLabel(b.from)) + ' → ' + esc(E.locLabel(b.to))],
        ['板数', b.pallets + ' 板 · ' + (TS.PALLETS[b.ptype] || TS.PALLETS.std).name + (b.stackable ? ' · 可堆叠' : ' · 不可堆叠') + (b.fragile ? ' · 易碎' : '')],
        ['重量', weightOf(b)], ['备好时间', U.readyText(b, true)], b.dueBy != null ? ['最晚送达', E.dt(b.dueBy)] : null,
        b.ref ? ['运单号 / 参考号', esc(b.ref)] : null, b.desc ? ['货物', esc(b.desc)] : null,
        office ? ['客户' + U.priv(b.co), esc(b.client || '—')] : null, office ? ['向客户收' + U.priv(b.co), b.bill != null ? E.usd(b.bill) : '—'] : null,
        office && b.contact ? ['联系人' + U.priv(b.co), esc(b.contact)] : null,
        office ? ['搭车时结算', TS.SETTLE[b.settle || 'bill'].label + (b.quote != null ? ' · 议定 ' + E.usd(b.quote) : '')] : null,
        b.note ? ['备注', esc(b.note)] : null
      ]) + (b.raw ? '<h4 class="sect">原始消息</h4><blockquote class="raw">' + esc(b.raw) + '</blockquote>' : '') + '</div><div>';
    if (st.links.length) {
      body += '<h4 class="sect">卡车</h4>' + st.links.map(function (l) {
        var t = l.trip, sees = S.canSee(role.id, t), inner = '<b>' + t.id + '</b>' + U.lane(t) + U.status(t) + '<small>' + TS.CO[t.owner].name + ' 的车 · ' + E.dt(E.origin(t).arrive) + ' 装车 · 预计 ' + E.dt(E.dest(t).arrive + (t.delayMin || 0)) + ' 到</small>';
        return sees ? '<a class="leglink" href="#/trip/' + t.id + '" data-act="layer-close">' + inner + '</a>' : '<div class="leglink">' + inner + '</div>';
      }).join('') + truckActs(role, st.trip);
    }
    if (st.req) {
      var rt = S.trip(st.req.trip), line = '<b>' + st.req.id + '</b>' + U.lane(rt) + U.pill(TS.REQ_STATUS[st.req.status].tone, TS.REQ_STATUS[st.req.status].label) + '<small>搭 ' + TS.CO[rt.owner].name + ' 的 ' + rt.id + ' · ' + E.dt(st.req.at) + ' 提交</small>';
      body += '<h4 class="sect">搭车申请</h4>' + (S.canSee(role.id, rt) ? '<a class="leglink" href="#/trip/' + rt.id + '?f=share" data-act="layer-close">' + line + '</a>' : '<div class="leglink">' + line + '</div>');
    } else if (can) {
      var list = S.suggest(raw);
      body += '<h4 class="sect">可以配的车</h4>' + (list.length ? list.map(function (m) { return '<div class="sugrow">' + sugLine(m) + '<span class="a">' + sugBtns(raw, m) + '</span></div>'; }).join('') : '<p class="quietline">' + ic('info') + '没有合适的车</p>') +
        '<div class="a">' + U.btn('发一趟车', 'bk-newtrip', { bk: b.id }, 'small', 'plus') + '</div>';
    } else if (st.next && st.status !== 'canceled') body += '<h4 class="sect">卡车</h4><p class="quietline">' + ic('clock') + '等 ' + TS.ROLES[TS.opsRole(b.co)].label + ' 配车</p>';
    body += '</div></div>';
    U.modal({ title: '订单 ' + b.id, icon: 'inbox', wide: true, body: body,
      foot: (edit ? U.btn('取消订单', 'bk-cancel', { bk: b.id }, 'ghost danger', 'trash') + U.btn('编辑', 'bk-edit', { bk: b.id }, '', 'edit') : '') + '<span class="sp"></span>' + U.btn('关闭', 'layer-close', {}, 'primary') });
  };
  A['bk-cancel'] = function (el) {
    var id = el.getAttribute('data-bk');
    S.cancelBooking(id); U.closeLayer(); TS.app.render();
    U.toast('订单 ' + id + ' 已取消。');
  };

  /* ------------------------------------------------------- new / edit dialog */
  function bkForm(b) {
    var role = S.role(), co = role.co, office = role.kind === 'ops';
    var d = b || { from: V.ord.from || '', to: '', pallets: 4, ptype: 'std', stackable: false, day: 0, win: '', settle: 'bill' };
    var more = d.ref || d.desc || d.client || d.contact || d.note || d.bill != null || d.fragile || (d.ptype && d.ptype !== 'std') || d.settle === 'pay';
    return '<input type="hidden" id="bk-id" value="' + (b ? b.id : '') + '"><div class="fgrid">' +
      U.field('从', '<select id="bk-from">' + U.placeOpts(co, d.from || '', { blank: '请选择', hubs: true }) + '</select>', { id: 'bk-from' }) +
      U.field('到', '<select id="bk-to">' + U.placeOpts(co, d.to || '', { blank: '请选择' }) + '</select>', { id: 'bk-to' }) +
      U.field('板数', U.stepper('bk-pallets', d.pallets, 1, 26), {}) +
      U.field('重量（lbs）', '<input type="number" id="bk-weight" min="0" step="50" value="' + (d.weight != null ? d.weight : '') + '" placeholder="不填按 ' + TS.RULES.defaultLbs + ' lbs/板">', { id: 'bk-weight' }) +
      U.field('哪天发', '<select id="bk-day">' + U.dayOpts(d.day != null ? d.day : 0) + '</select>', { id: 'bk-day' }) +
      U.field('备货时段', '<select id="bk-win">' + U.opts([['', '不限']].concat(['am', 'pm', 'eve'].map(function (k) { return [k, TS.WINDOWS[k].label + ' ' + TS.WINDOWS[k].en]; })), d.win || '') + '</select>', { id: 'bk-win' }) +
      '</div><details class="more-d"' + (b && more ? ' open' : '') + '><summary>更多（可选）</summary><div class="fgrid">' +
      U.field('运单号 / 参考号', '<input type="text" id="bk-ref" value="' + esc(d.ref || '') + '">', { id: 'bk-ref' }) +
      U.field('货物', '<input type="text" id="bk-desc" value="' + esc(d.desc || '') + '">', { id: 'bk-desc' }) +
      U.field('板型', '<select id="bk-ptype">' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size + ' in']; }), d.ptype || 'std') + '</select>', { id: 'bk-ptype' }) +
      U.field('货物要求', '<label class="check"><input type="checkbox" id="bk-stack"' + (d.stackable ? ' checked' : '') + '>可堆叠</label><label class="check"><input type="checkbox" id="bk-fragile"' + (d.fragile ? ' checked' : '') + '>易碎</label>', {}) +
      (office ? U.field('客户', '<input type="text" id="bk-client" list="bk-clients" value="' + esc(d.client || '') + '"><datalist id="bk-clients">' + (co === 'AGS' ? Object.keys(TS.CLIENTS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '') + '</datalist>', { id: 'bk-client', priv: co }) +
        U.field('向客户收（$）', '<input type="number" id="bk-bill" min="0" step="10" value="' + (d.bill != null ? d.bill : '') + '">', { id: 'bk-bill', priv: co }) +
        U.field('联系人', '<input type="text" id="bk-contact" value="' + esc(d.contact || '') + '">', { id: 'bk-contact', priv: co }) +
        U.field('搭车时结算', '<select id="bk-settle">' + U.opts(['bill', 'pay'].map(function (k) { return [k, TS.SETTLE[k].label]; }), d.settle || 'bill') + '</select>', { id: 'bk-settle' }) : '') +
      U.field('备注', '<input type="text" id="bk-note" value="' + esc(d.note || '') + '">', { id: 'bk-note', wide: true }) +
      '</div></details><div id="bk-msg"></div>';
  }
  A['bk-new'] = function () {
    if (!S.canOrder(S.role().id)) return;
    U.modal({ title: '新建订单', icon: 'inbox', wide: true, body: bkForm(null), foot: U.btn('取消', 'layer-close') + U.btn('保存订单', 'bk-save', {}, 'primary', 'check') });
  };
  A['bk-edit'] = function (el) {
    var b = S.booking(el.getAttribute('data-bk'));
    U.modal({ title: '编辑订单 ' + b.id, icon: 'edit', wide: true, body: bkForm(b), foot: U.btn('取消', 'layer-close') + U.btn('保存', 'bk-save', {}, 'primary', 'check') });
  };
  A['bk-save'] = function () {
    var role = S.role(), id = U.val('bk-id'), cur = id ? S.booking(id) : null, office = role.kind === 'ops', n = function (v) { return v === '' || v == null ? null : Number(v); };
    var day = Number(U.val('bk-day')), win = U.val('bk-win'), from = U.val('bk-from'), to = U.val('bk-to'), pallets = Number(U.val('bk-pallets')) || 0;
    var bad = !from ? '请选择从哪一站出发。' : !to ? '请选择送到哪里。' : TS.hubOf(from) === TS.hubOf(to) ? '出发和到达不能是同一站。' : pallets < 1 ? '板数至少 1 板。' : '';
    if (bad) { document.getElementById('bk-msg').innerHTML = '<div class="note err">' + ic('alert') + '<div>' + bad + '</div></div>'; if (TS.I18N && TS.I18N.apply) TS.I18N.apply(document.getElementById('bk-msg')); return; }
    var d = { ref: U.val('bk-ref').trim(), desc: U.val('bk-desc').trim(), pallets: pallets, ptype: U.val('bk-ptype'), stackable: U.val('bk-stack'), fragile: U.val('bk-fragile'), weight: n(U.val('bk-weight')),
      from: from, to: to, day: day, win: win || null, readyAt: win ? day * 1440 + TS.WINDOWS[win].from : (cur && cur.day === day && !cur.win ? cur.readyAt : null), note: U.val('bk-note').trim() };
    if (office) { d.client = U.val('bk-client').trim(); d.bill = n(U.val('bk-bill')); d.contact = U.val('bk-contact').trim(); d.settle = U.val('bk-settle'); }
    var b = cur ? S.updateBooking(id, d) : S.createBooking(d, { src: 'manual' });
    if (!cur) { V.ord.from = from; V.ord.fresh = b.id; }
    U.closeLayer(); TS.app.render();
    U.toast(cur ? '订单 ' + b.id + ' 已更新。' : '已生成订单 ' + b.id + '，所有人都能看到。', !cur && office ? { btn: { label: '去配车', act: 'go', data: { to: '#/plan' } } } : {});
  };

  /* ---------------------------------------------------------- how it fits together */
  /* the product's data model, with the name each thing has on these screens */
  P.modelCard = function () {
    function box(en, cn, where, cls) { return '<div class="mbox ' + (cls || '') + '"><b>' + en + '</b><span>' + cn + '</span><small>' + where + '</small></div>'; }
    return '<div class="model"><div class="mrow">' + box('Inbound Order', '订单', '第 1 步', 'hot') + '<span class="marrow"><i>M:N</i>' + ic('right') + '</span>' + box('Load / Consol', '车次', '第 3 步 · 车次', 'hot') + '</div>' +
      '<div class="mrow sub">' + box('Shipment Lines', '货物明细', '订单') + box('Handling Units', '板标签', '仓库') + box('Manifest', '舱单', '车次 · 货物') + box('Stops', '起点、终点', '车次 · 路线') + '</div></div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
