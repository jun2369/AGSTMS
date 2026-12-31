/* Where things are typed in: the trip form (from where to where, the truck, the freight), the dialog that publishes spare
   space, and the page that asks for a ride on the other company's truck. A truck has one origin and one destination, set
   here and nowhere else. The trailer beside each form is redrawn from the same engine as every other screen, so what is
   typed is what is drawn. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc, R = TS.RULES;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  function num(v) { return v === '' || v == null || isNaN(Number(v)) ? null : Number(v); }
  function hm(min) { return E.hm(min); }
  function hub(loc) { return TS.hubOf(loc); }
  function startOf(f) { return Number(f.day) * 1440 + (U.toMin(f.start || '18:00', 0) || 0); }
  /* the place a company uses at a station: its own dock there, or the delivery station itself */
  function placeAt(co, loc) { return TS.BRANCHES[hub(loc)] ? TS.whOf(co, hub(loc)) : loc; }

  /* =============================================================== trip form */
  function newForm() {
    delete V.hist.form;
    var role = S.role(), now = S.now(), late = now % 1440 > 19 * 60;
    return { id: null, owner: role.co, origin: '', dest: '', vehicle: '53', day: late ? 1 : 0, start: late ? '18:00' : hm(Math.ceil((now % 1440 + 120) / 60) * 60), carrier: '', driver: '', truckNo: '', linehaul: '', payNote: '',
      cargo: [], manualOrder: false, layout: null, tried: false };
  }
  function formOfTrip(t) {
    delete V.hist.form;
    return { id: t.id, owner: t.owner, origin: E.origin(t).loc, dest: E.dest(t).loc, vehicle: t.vehicle, day: E.tripDay(t), start: hm(t.stops[0].arrive), carrier: t.carrier, driver: t.driver, truckNo: t.truckNo,
      linehaul: t.cost.linehaul || '', payNote: t.cost.note || '', manualOrder: !!t.manualOrder, layout: t.layout || null, tried: false,
      cargo: t.cargo.map(function (c) {
        return { lid: c.id, booking: c.booking, from: c.from, to: c.to, ref: c.ref, desc: c.desc, pallets: c.pallets, ptype: c.ptype || 'std', stackable: !!c.stackable, h: c.h || '', weight: c.weight != null ? c.weight : '',
                 client: c.client || '', bill: c.bill != null ? c.bill : '', contact: c.contact || '' };
      }) };
  }
  function lineOfBooking(b) {
    var c = S.bookingCargo(b);
    return { booking: b.id, from: c.from, to: c.to, ref: c.ref || '', desc: c.desc || '', pallets: c.pallets, ptype: c.ptype || 'std', stackable: !!c.stackable, h: c.h || '', weight: c.weight != null ? c.weight : '',
             client: c.client || '', bill: c.bill != null ? c.bill : '', contact: c.contact || '' };
  }
  /* does this freight go the way of the form's truck, as far as that is chosen? */
  function sameWay(f, c) { return (!f.origin || hub(c.from) === hub(f.origin)) && (!f.dest || hub(c.to) === hub(f.dest)); }
  /* an order goes on the truck; the first one also says where an undecided truck goes */
  function put(f, b) {
    var line = lineOfBooking(b);
    if (!f.origin) f.origin = placeAt(f.owner, line.from);
    if (!f.dest) f.dest = placeAt(f.owner, line.to);
    f.cargo.push(line);
  }
  /* a new trip that already carries these orders */
  P.formFromBookings = function (list) {
    var f = newForm(), day = list[0].day;
    if (day != null && day >= 0) f.day = day;
    list.forEach(function (b) { put(f, b); });
    V.form = f;
    TS.app.go('#/new');
  };
  /* tomorrow's run of the same lane: the way, the truck and the carrier are kept, the freight is not */
  A['trip-copy'] = function (el) {
    var t = S.trip(el.getAttribute('data-trip')), f = formOfTrip(t);
    f.id = null; f.cargo = []; f.driver = ''; f.truckNo = ''; f.manualOrder = false; f.layout = null;
    f.day = Math.max(E.tripDay(t) + 1, S.now() % 1440 > 19 * 60 ? 1 : 0);
    V.form = f;
    TS.app.go('#/new');
    U.toast('已按 ' + t.id + ' 的路线和车型新建，只差货物。');
  };

  /* a name for a line of the form that stays with it while lines are added, removed and moved: the drawing knows its pallets by it */
  function lid(f, c) { return c.lid || (c.lid = 'n' + (f.seq = (f.seq || 0) + 1)); }
  /* the trip the form describes; null until it is known where it goes */
  function formTrip(f) {
    if (!f.origin || !f.dest || hub(f.origin) === hub(f.dest)) return null;
    return { id: f.id || '新车次', owner: f.owner, status: 'draft', vehicle: f.vehicle, carrier: f.carrier, manualOrder: !!f.manualOrder, layout: f.layout || null,
      stops: E.schedule([{ loc: f.origin, kind: 'pickup', dwell: R.pickupDwell }, { loc: f.dest, kind: 'drop', dwell: R.dropDwell }], startOf(f)),
      cargo: f.cargo.map(function (c, i) {
        return { id: lid(f, c), owner: f.owner, ref: c.ref || c.booking || '第 ' + (i + 1) + ' 行', desc: c.desc, pallets: Number(c.pallets) || 0, ptype: c.ptype, stackable: !!c.stackable, h: num(c.h),
                 weight: num(c.weight) != null ? num(c.weight) : (Number(c.pallets) || 0) * R.defaultLbs, from: f.origin, to: f.dest };
      }).filter(function (c) { return c.pallets > 0; }),
      share: { open: false, positions: 0, reserve: 0 }, cost: { linehaul: num(f.linehaul) || 0 }, delayMin: 0, exceptions: [] };
  }
  /* an empty truck of the chosen size, to look at until there is something to draw */
  function emptyTruck(f) { return { id: '', owner: f.owner, status: 'draft', vehicle: f.vehicle, stops: [], cargo: [], share: { open: false, positions: 0, reserve: 0 } }; }
  /* what stops the form from being saved as a finished trip */
  function formIssues(f, lp) {
    var out = [];
    if (!f.origin) out.push('还没有选起点。');
    if (!f.dest) out.push('还没有选终点。');
    if (f.origin && f.dest && hub(f.origin) === hub(f.dest)) out.push('起点和终点不能是同一站。');
    if (!f.cargo.length) out.push('还没有货物。');
    f.cargo.forEach(function (c, i) {
      if (!(Number(c.pallets) >= 1)) out.push('货物第 ' + (i + 1) + ' 行的板数至少 1 板。');
      if (c.booking && !sameWay(f, c)) out.push('订单 ' + c.booking + ' 是 ' + hub(c.from) + ' → ' + hub(c.to) + '，和这趟车不同路。');
    });
    if (lp && lp.overflow) out.push('装不下：超出约 ' + E.pos(lp.overflow) + ' 个板位。');
    if (lp && lp.overweight) out.push('超重：' + E.num(lp.weight) + ' lbs，限重 ' + E.num(lp.maxLbs) + ' lbs。');
    return out;
  }

  function fid(i, k) { return 'f-cargo-' + i + '-' + k; }
  function inAttr(i, k) { return ' id="' + fid(i, k) + '" data-in="form-set" data-i="' + i + '" data-k="' + k + '"'; }
  function top(k) { return ' id="f-' + k + '" data-in="form-set" data-k="' + k + '"'; }
  /* the orders that could still go on this truck */
  function waiting(f, role) {
    return P.todoBookings(role).filter(function (x) { return x.st.status === 'open' && sameWay(f, x.b) && !f.cargo.some(function (c) { return c.booking === x.b.id; }); });
  }
  P.form = function (id) {
    var role = S.role(), f = V.form;
    if (id) {
      var cur = S.trip(id);
      if (!cur || !S.can(role.id, 'edit', cur)) return '<div class="page">' + U.empty('lock', '这趟车现在不能编辑', '', U.btn('返回', 'go', { to: '#/trip/' + id }, 'primary')) + '</div>';
      if (!f || f.id !== id) f = V.form = formOfTrip(cur);
    } else if (!f || f.id) f = V.form = newForm();
    if (role.kind !== 'ops' || role.co !== f.owner) return '<div class="page">' + U.empty('lock', '只有运营可以发起车次', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';

    var t = formTrip(f), lp = t ? E.loadPlan(t) : null, issues = formIssues(f, lp), pool = waiting(f, role);
    var html = '<div class="page"><a class="back" href="' + (f.id ? '#/trip/' + f.id : '#/trips') + '">' + ic('left') + '返回</a><header class="pagehead"><h1>' + (f.id ? '编辑 ' + f.id : '发起车次') + '</h1></header><div class="formgrid"><div class="formcol">';

    /* 1 where it goes: two places, and that is the whole way */
    var rests = t ? E.rests(f.origin, f.dest) : 0;
    html += U.panel('起点和终点', '<div class="ends">' + U.field('起点', '<select' + top('origin') + '>' + U.placeOpts(f.owner, f.origin, { blank: '请选择', hubs: true }) + '</select>', { id: 'f-origin' }) + '<span class="to" aria-hidden="true">' + ic('right') + '</span>' +
      U.field('终点', '<select' + top('dest') + '>' + U.placeOpts(f.owner, f.dest, { blank: '请选择' }) + '</select>', { id: 'f-dest' }) + '</div>' +
      (t ? '<p class="soft">' + E.num(E.miles(f.origin, f.dest)) + ' mi · 约 ' + E.dur(E.legMin(f.origin, f.dest)) + (rests ? '（含 ' + rests + ' 次休息）' : '') + ' · 预计 ' + E.dt(E.dest(t).arrive) + ' 到</p>' : ''), { step: 1 });

    /* 2 the truck; its driver and its cost can wait */
    var known = f.driver || f.truckNo || f.linehaul || f.payNote;
    html += U.panel('卡车', '<div class="fgrid">' +
      U.field('车型', '<select' + top('vehicle') + '>' + U.opts(Object.keys(TS.VEHICLES).map(function (k) { return [k, TS.VEHICLES[k].name + '（' + TS.VEHICLES[k].positions + ' 板位）']; }), f.vehicle) + '</select>', { id: 'f-vehicle' }) +
      U.field('日期', '<select' + top('day') + '>' + U.dayOpts(f.day) + '</select>', { id: 'f-day' }) +
      U.field('装车时间', '<input type="time"' + top('start') + ' value="' + esc(f.start) + '">', { id: 'f-start' }) +
      U.field('承运商', '<input type="text" list="f-carriers"' + top('carrier') + ' value="' + esc(f.carrier) + '"><datalist id="f-carriers">' +
        Object.keys(TS.CARRIERS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist>', { id: 'f-carrier' }) + '</div>' +
      '<details class="more-d"' + (known ? ' open' : '') + '><summary>司机和成本（可以稍后填）</summary><div class="fgrid">' +
      U.field('司机', '<input type="text"' + top('driver') + ' value="' + esc(f.driver) + '">', { id: 'f-driver' }) +
      U.field('挂车号 / 车牌', '<input type="text"' + top('truckNo') + ' value="' + esc(f.truckNo) + '">', { id: 'f-truckNo' }) +
      U.field('卡车成本 $', '<input type="number" min="0" step="50"' + top('linehaul') + ' value="' + esc(f.linehaul) + '">', { id: 'f-linehaul', priv: f.owner }) +
      U.field('付款备注', '<input type="text"' + top('payNote') + ' value="' + esc(f.payNote) + '">', { id: 'f-payNote', priv: f.owner }) + '</div></details>', { step: 2 });

    /* 3 the freight: what is on it, and what waits for a truck this way */
    var lines = f.cargo.map(function (c, i) {
      var off = c.booking && !sameWay(f, c);
      return '<div class="cline' + (off ? ' bad' : '') + '"><div class="cl-h"><span class="qty ' + TS.CO[f.owner].cls + '"><b>' + (Number(c.pallets) || 0) + '</b>板</span><div class="g"><b>' + esc([c.ref, c.desc].filter(Boolean).join(' · ') || c.booking || '新的一行') + '</b>' +
        '<small>' + (c.booking ? '<span>' + c.booking + '</span>' : '<span>保存时生成订单号</span>') + (off ? '<span class="late">' + hub(c.from) + ' → ' + hub(c.to) + '，不同路</span>' : '') + '</small></div>' +
        '<button type="button" class="hbtn" data-act="form-line" data-op="del" data-i="' + i + '" aria-label="删除这一行">' + ic('trash') + '</button></div><details class="more-d" data-k="line' + i + '"' + (c.booking ? '' : ' open') + '><summary>修改</summary><div class="fgrid tight">' +
        U.field('板数', U.stepper(fid(i, 'pallets'), Number(c.pallets) || 0, 1, 30, 'data-in="form-set" data-i="' + i + '" data-k="pallets"', true), {}) +
        U.field('重量 lbs', '<input type="number" min="0" step="50"' + inAttr(i, 'weight') + ' value="' + esc(c.weight) + '" placeholder="' + (Number(c.pallets) || 0) * R.defaultLbs + '">', { id: fid(i, 'weight') }) +
        U.field('运单号 / 参考号', '<input type="text"' + inAttr(i, 'ref') + ' value="' + esc(c.ref) + '">', { id: fid(i, 'ref') }) +
        U.field('货物', '<input type="text"' + inAttr(i, 'desc') + ' value="' + esc(c.desc) + '">', { id: fid(i, 'desc') }) +
        U.field('板型', '<select' + inAttr(i, 'ptype') + '>' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size]; }), c.ptype) + '</select>', { id: fid(i, 'ptype') }) +
        U.field('可堆叠', '<label class="check"><input type="checkbox"' + inAttr(i, 'stackable') + (c.stackable ? ' checked' : '') + '>2 板叠 1 位</label>', {}) +
        U.field('客户', '<input type="text" list="f-clients"' + inAttr(i, 'client') + ' value="' + esc(c.client) + '">', { id: fid(i, 'client'), priv: f.owner }) +
        U.field('向客户收 $', '<input type="number" min="0" step="10"' + inAttr(i, 'bill') + ' value="' + esc(c.bill) + '">', { id: fid(i, 'bill'), priv: f.owner }) +
        '</div></details></div>';
    }).join('');
    var more = pool.length ? '<h3 class="mini-h">' + (f.origin && f.dest ? '同一条线上待配车的订单' : '待配车的订单') + '</h3><div class="rows">' + pool.map(function (x) {
      var b = x.b;
      return '<div class="row line"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + U.od(b) + '</b><small><button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : '') +
        '<span' + (b.day != null && b.day !== Number(f.day) ? ' class="warn-t"' : '') + '>' + U.readyText(b) + '</span></small></div><div class="a">' + U.btn('加上', 'form-add', { bk: b.id }, 'small primary', 'plus') + '</div></div>';
    }).join('') + '</div>' : '';
    html += U.panel('货物', lines +
      '<datalist id="f-clients">' + (f.owner === 'AGS' ? Object.keys(TS.CLIENTS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '') + '</datalist>' + more +
      '<div class="addrow">' + U.btn('手工加一行', 'form-line', { op: 'add' }, 'small', 'plus') + '</div>', { step: 3 });

    if (f.tried && issues.length) html += '<div class="note err" id="f-issues">' + ic('alert') + '<div><b>还差这几处：</b><ul>' + issues.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>';
    html += '<div class="formbar">' + U.btn('保存草稿', 'form-save', { mode: 'draft' }, 'ghost') + '<span class="sp"></span>' + U.btn('保存', 'form-save', { mode: 'ready' }, '', 'check') + U.btn('保存并发布空位', 'form-save', { mode: 'publish' }, 'primary', 'share') + '</div></div>';

    /* the picture beside the form */
    var bare = t && t.cargo.length ? null : E.loadPlan(emptyTruck(f));
    html += '<aside class="formside"><div class="sticky">' + U.panel('装载图', bare ? '<div class="trailer-box">' + (V.view3d ? U.trailer3d(bare) : U.trailer(bare)) + '<div class="loadstats"><div class="ls good"><span>空车</span><b class="num">' + bare.cap + '</b><small>板位</small></div></div></div>'
      : U.loadPanel(t, lp, { drag: 'form' }), { right: U.viewToggle() }) + '</div></aside></div></div>';
    return html;
  };

  var LIVE = { origin: 1, dest: 1, vehicle: 1, day: 1, start: 1, pallets: 1, ptype: 1, stackable: 1, weight: 1 };
  A['form-set'] = function (el, ev) {
    var f = V.form, k = el.getAttribute('data-k'), i = el.getAttribute('data-i');
    if (!f) return;
    (i == null ? f : f.cargo[Number(i)])[k] = el.type === 'checkbox' ? el.checked : el.value;
    if (LIVE[k] && ev.type === 'change') TS.app.render();
  };
  A['form-add'] = function (el) { put(V.form, S.booking(el.getAttribute('data-bk'))); TS.app.render(); };
  A['form-line'] = function (el) {
    var f = V.form;
    if (el.getAttribute('data-op') === 'add') f.cargo.push({ booking: null, ref: '', desc: '', pallets: 4, ptype: 'std', stackable: false, h: '', weight: '', client: '', bill: '', contact: '' });
    else f.cargo.splice(Number(el.getAttribute('data-i')), 1);
    TS.app.render();
  };
  A['form-save'] = function (el) {
    var f = V.form, mode = el.getAttribute('data-mode'), t = formTrip(f), issues = formIssues(f, t && E.loadPlan(t));
    if (mode === 'draft' ? !t : issues.length) {
      f.tried = true; TS.app.render();
      U.toast(mode === 'draft' ? '草稿也要先选好起点和终点。' : '还差 ' + issues.length + ' 处没填好。', { tone: 'warn' });
      A.jump(null, null, 'f-issues');
      return;
    }
    var lids = [], d = { owner: f.owner, origin: f.origin, dest: f.dest, startAt: startOf(f), vehicle: f.vehicle, carrier: f.carrier.trim(), driver: f.driver.trim(), truckNo: f.truckNo.trim(), linehaul: num(f.linehaul) || 0, payNote: f.payNote, manualOrder: f.manualOrder,
      cargo: f.cargo.filter(function (c) { return Number(c.pallets) >= 1 && (!c.booking || sameWay(f, c)); }).map(function (c) {
        lids.push(lid(f, c));
        return { booking: c.booking, ref: c.ref.trim(), desc: c.desc.trim(), pallets: Number(c.pallets), ptype: c.ptype, stackable: c.stackable, h: num(c.h), weight: num(c.weight), client: c.client.trim(), bill: num(c.bill), contact: c.contact };
      }) };
    d.layout = placesFor(f.layout, lids);
    var trip = f.id ? S.updateTrip(f.id, d, mode === 'draft' ? 'draft' : 'ready') : S.createTrip(d, mode === 'draft' ? 'draft' : 'ready');
    V.form = null;
    TS.app.go('#/trip/' + trip.id);
    if (mode === 'publish') A['publish-open'](null, null, trip.id);
    else U.toast(mode === 'draft' ? trip.id + ' 已保存为草稿。' : trip.id + ' 已保存，还能放 ' + E.loadPlan(trip).free + ' 板。');
  };
  /* the saved trip numbers its lines c1, c2, ...: the places of the pallets go with them */
  function placesFor(layout, lids) {
    if (!layout) return null;
    var out = {}, n = 0;
    Object.keys(layout).forEach(function (k) {
      var p = k.split('#'), i = lids.indexOf(p[0]);
      if (i >= 0) { out['c' + (i + 1) + '#' + p[1]] = layout[k]; n++; }
    });
    return n ? out : null;
  }
  /* the load editor (66-load.js) works on the form's floor plan through these two */
  P.formTrip = function () { return V.form ? formTrip(V.form) : null; };
  P.formArrange = function (plan) {
    var f = V.form, rank = {};
    if (!f) return;
    plan.order.forEach(function (id, i) { rank[id] = i; });
    f.cargo = f.cargo.map(function (c, i) { var k = rank[lid(f, c)]; return { c: c, k: k != null ? k : 999 + i }; }).sort(function (a, b) { return a.k - b.k; }).map(function (o) { return o.c; });
    f.manualOrder = !!plan.manualOrder;
    f.layout = plan.layout || null;
  };

  /* ============================================================ publish space */
  A['publish-open'] = function (el, ev, id) {
    var trip = S.trip(id || el.getAttribute('data-trip'));
    if (!trip || !S.can(S.role().id, 'publish', trip)) { U.toast('这趟车现在不能发布。', { tone: 'warn' }); return; }
    var lp = E.loadPlan(trip), free = lp.freeAll, day = E.tripDay(trip);
    if (free < 1) { U.toast('这趟车已经装满。', { tone: 'warn' }); return; }
    var reserve = Math.min(2, Math.max(0, free - 1)), dl = Math.max(S.now() + 30, trip.stops[0].arrive - 120);
    var other = TS.CO[TS.other(trip.owner)].name;
    U.modal({ title: '发布空位 · ' + trip.id, icon: 'share',
      body: '<input type="hidden" id="pb-trip" value="' + trip.id + '"><input type="hidden" id="pb-free" value="' + free + '">' +
        '<p class="lead">' + U.lane(trip) + ' 预计还能放 <b>' + free + ' 板</b><em class="est">估算</em>，发布后 ' + other + ' 就能申请。</p><div class="fgrid">' +
        U.field('开放几板', U.stepper('pb-open', Math.max(0, free - reserve), 0, free), {}) +
        U.field('自己预留', U.stepper('pb-reserve', reserve, 0, free), {}) +
        U.field('申请截止', '<div class="two"><select id="pb-day" aria-label="申请截止日期">' + U.dayOpts(E.dayOf(dl), Math.min(0, day)) + '</select><input type="time" id="pb-time" value="' + hm(dl) + '" aria-label="申请截止时间"></div>', { wide: true }) +
        U.field('说明（可选）', '<input type="text" id="pb-note" placeholder="例如 18:00 准时发车">', { id: 'pb-note', wide: true }) + '</div>' +
        '<div class="note">' + ic('bell') + '<div>' + other + ' 运营会收到通知，登录同一个系统就能打开这趟车。对方看不到你的客户、报价和成本。</div></div><div id="pb-msg"></div>',
      foot: U.btn('取消', 'layer-close') + U.btn('发布', 'publish-do', {}, 'primary', 'share') });
  };
  A['publish-do'] = function () {
    var id = U.val('pb-trip'), free = Number(U.val('pb-free')), open = Number(U.val('pb-open')) || 0, reserve = Number(U.val('pb-reserve')) || 0;
    var msg = document.getElementById('pb-msg'), trip = S.trip(id);
    function bad(t) { msg.innerHTML = '<div class="note err">' + ic('alert') + '<div>' + t + '</div></div>'; }
    if (open < 1) return bad('至少开放 1 板。');
    if (open + reserve > free) return bad('开放 ' + open + ' + 预留 ' + reserve + ' 超过了剩余的 ' + free + ' 个板位。');
    var deadline = U.toMin(U.val('pb-time') || '12:00', Number(U.val('pb-day')));
    if (deadline > trip.stops[0].arrive) return bad('申请截止时间要早于装车时间（' + E.dt(trip.stops[0].arrive) + '）。');
    S.publish(id, { positions: open, reserve: reserve, deadline: deadline, note: (U.val('pb-note') || '').trim() });
    U.closeLayer(); TS.app.render();
    U.handoff(id + ' 已发布，开放 ' + open + ' 板。', TS.opsRole(TS.other(trip.owner)), '#/trip/' + id);
  };
  A['confirm-trip'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id);
    if (!S.can(S.role().id, 'confirm', trip)) return;
    S.confirmTrip(id); U.closeLayer(); TS.app.render();
    U.handoff(id + ' 已确认，任务已发给仓库。', S.nextStep(trip) || TS.dockRole(trip.owner), '#/warehouse?t=' + id);
  };
  A['unpublish'] = function (el) { var id = el.getAttribute('data-trip'); S.unpublish(id); TS.app.render(); U.toast(id + ' 已撤回共享。'); };

  /* ================================================================ apply page */
  /* the freight rides from the truck's origin to its destination: the rider brings it to the dock where the truck loads and
     collects it at the dock where it arrives */
  function blankApply(trip, role) {
    return { pallets: 3, ptype: 'std', stackable: false, h: '', weight: '', from: placeAt(role.co, E.origin(trip).loc), to: placeAt(role.co, E.dest(trip).loc), day: E.tripDay(trip), readyAt: null, win: '', dueBy: null,
             fragile: false, client: '', contact: '', settle: 'bill', quote: '', bill: '', ref: '', desc: '', note: '' };
  }
  function applyCargo(c, trip) {
    var day = E.tripDay(trip), ready = c.win ? (c.day != null ? c.day : day) * 1440 + TS.WINDOWS[c.win].from : c.readyAt;
    return { booking: V.apply.booking || null, ref: (c.ref || '').trim(), desc: (c.desc || '').trim(), client: (c.client || '').trim(), contact: (c.contact || '').trim(), pallets: Number(c.pallets) || 0,
      stackable: !!c.stackable, ptype: c.ptype, h: num(c.h), weight: num(c.weight), from: c.from, to: c.to, day: c.day != null ? c.day : day, readyAt: ready, win: c.win || null, dueBy: c.dueBy,
      fragile: !!c.fragile, settle: c.settle || 'bill', quote: num(c.quote), bill: num(c.bill), note: (c.note || '').trim() };
  }
  /* what the ride would cost under the rule in force, before anyone has agreed anything */
  P.feeGuess = function (trip, ev, cargo) {
    if (cargo.quote != null) return { amount: cargo.quote, formula: '双方议定金额', quoted: true };
    return E.shareFee(S.rule(), { pallets: cargo.pallets, positions: ev.need, capacity: E.veh(trip).positions, loaded: E.cargoOf(trip).reduce(function (n, c) { return n + E.loaded(c); }, 0),
      linehaul: (trip.cost && trip.cost.linehaul) || 0, miles: E.miles(E.origin(trip).loc, E.dest(trip).loc) });
  };
  P.apply = function (tripId) {
    var role = S.role(), trip = S.trip(tripId);
    if (!trip || !S.canSee(role.id, trip)) return '<div class="page">' + U.empty('lock', '找不到这趟车', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var q = S.activeReq(tripId), revising = !!q && S.can(role.id, 'revise', trip), can = revising || S.can(role.id, 'apply', trip);
    if (!can) {
      var why = role.kind !== 'ops' ? '只有运营可以申请。' : role.co === trip.owner ? '这是你们自己的车，直接加货就行。' : q ? '已经有一个申请在处理。' : '它现在不开放申请。';
      return '<div class="page">' + U.empty('info', '现在不能申请这趟车', why, U.btn('回到车次', 'go', { to: '#/trip/' + tripId }, 'primary')) + '</div>';
    }
    if (!V.apply || V.apply.trip !== tripId || (revising && V.apply.req !== q.id)) {
      V.apply = revising ? { trip: tripId, req: q.id, booking: q.cargo.booking, c: Object.assign(blankApply(trip, role), q.cargo, { h: q.cargo.h || '', weight: q.cargo.weight != null ? q.cargo.weight : '',
        quote: q.cargo.quote != null ? q.cargo.quote : '', bill: q.cargo.bill != null ? q.cargo.bill : '', win: q.cargo.win || '' }) } : { trip: tripId, booking: null, c: blankApply(trip, role) };
    }
    var a = V.apply, c = a.c, cargo = applyCargo(c, trip), bk = a.booking ? S.booking(a.booking) : null, o = E.origin(trip), d = E.dest(trip);
    var ev = E.evaluate(trip, Object.assign({ owner: role.co }, cargo), { now: S.now() }), fee = P.feeGuess(trip, ev, cargo), owner = TS.CO[trip.owner].name, day = E.tripDay(trip);
    var pool = revising ? [] : P.todoBookings(role).filter(function (x) { return x.st.status === 'open' && hub(x.b.from) === hub(o.loc) && hub(x.b.to) === hub(d.loc); });

    var html = '<div class="page"><a class="back" href="#/trip/' + tripId + '">' + ic('left') + tripId + '</a><header class="pagehead"><h1>' + (revising ? '修改申请' : '申请搭车') + '<small>' + E.lane(trip) + ' · ' + E.dayName(day) + ' ' + hm(o.arrive) + '</small></h1></header>';
    if (revising && q.note) html += '<div class="note warn">' + ic('alert') + '<div><b>' + owner + '：</b>' + esc(q.note) + '</div></div>';
    html += '<div class="formgrid"><div class="formcol">';

    html += U.panel('你的货', (bk ? '<p class="quietline">' + ic('inbox') + '订单 ' + bk.id + (bk.ref ? ' · ' + esc(bk.ref) : '') + '</p>'
      : pool.length ? U.field('从订单带入', '<select id="ap-bk" data-in="apply-bk"><option value="">直接填</option>' + U.opts(pool.map(function (x) { return [x.b.id, x.b.id + ' · ' + x.b.pallets + ' 板']; }), '') + '</select>', { id: 'ap-bk', wide: true }) : '') +
      '<div class="fgrid">' +
      U.field('板数', U.stepper('ap-pallets', Number(c.pallets) || 1, 1, 26, 'data-in="apply-set" data-k="pallets"'), {}) +
      U.field('备好时间', U.seg('apply-win', 'win', [['', '不限'], ['am', '上午'], ['pm', '下午'], ['eve', '晚上']], c.win || ''), { hint: !c.win && c.readyAt != null ? E.dt(c.readyAt) + ' 备好' : '' }) +
      U.field('结算 ' + U.q(TS.SETTLE[c.settle].desc), U.seg('apply-settle', 'settle', [['bill', 'BILL'], ['pay', 'PAY trucker']], c.settle), {}) + '</div>' +
      '<ul class="handover"><li>' + ic('up') + '<span>' + E.dt(o.arrive) + ' 前送到 <b>' + esc(E.locLabel(o.loc)) + '</b></span></li><li>' + ic('down') + '<span>' + E.dt(d.arrive) + ' 起在 <b>' + esc(E.locLabel(d.loc)) + '</b> 提货</span></li></ul>' +
      '<details class="more-d"><summary>更多（可选）</summary><div class="fgrid">' +
      U.field('重量 lbs', '<input type="number" id="ap-weight" min="0" step="50" data-in="apply-set" data-k="weight" value="' + esc(c.weight) + '" placeholder="不填按 ' + R.defaultLbs + ' lbs/板">', { id: 'ap-weight' }) +
      U.field('板型', '<select id="ap-ptype" data-in="apply-set" data-k="ptype">' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size + ' in']; }), c.ptype) + '</select>', { id: 'ap-ptype' }) +
      U.field('货物要求', '<label class="check"><input type="checkbox" id="ap-stack" data-in="apply-set" data-k="stackable"' + (c.stackable ? ' checked' : '') + '>可堆叠</label><label class="check"><input type="checkbox" id="ap-fragile" data-in="apply-set" data-k="fragile"' + (c.fragile ? ' checked' : '') + '>易碎</label>', {}) +
      U.field('议定金额 $', '<input type="number" id="ap-quote" min="0" step="10" data-in="apply-set" data-k="quote" value="' + esc(c.quote) + '" placeholder="留空按规则算">', { id: 'ap-quote' }) +
      U.field('运单号 / 参考号', '<input type="text" id="ap-ref" data-in="apply-set" data-k="ref" value="' + esc(c.ref) + '">', { id: 'ap-ref' }) +
      U.field('货物', '<input type="text" id="ap-desc" data-in="apply-set" data-k="desc" value="' + esc(c.desc) + '">', { id: 'ap-desc' }) +
      U.field('给 ' + owner + ' 的备注', '<input type="text" id="ap-note" data-in="apply-set" data-k="note" value="' + esc(c.note) + '">', { id: 'ap-note', wide: true }) +
      U.field('客户', '<input type="text" id="ap-client" data-in="apply-set" data-k="client" value="' + esc(c.client) + '">', { id: 'ap-client', priv: role.co }) +
      U.field('向客户收 $', '<input type="number" id="ap-bill" min="0" step="10" data-in="apply-set" data-k="bill" value="' + esc(c.bill) + '">', { id: 'ap-bill', priv: role.co }) +
      U.field('联系人', '<input type="text" id="ap-contact" data-in="apply-set" data-k="contact" value="' + esc(c.contact) + '">', { id: 'ap-contact', priv: role.co }) + '</div></details>' +
      '<div class="feeline"><span>预计搭车费</span><b class="num">' + E.usd(fee.amount) + '</b>' + (fee.quoted ? '' : '<em class="est">估算</em>') + U.q(fee.formula) + '</div>', {});

    html += '<div class="formbar">' + U.btn('取消', 'go', { to: '#/trip/' + tripId }, 'ghost') + '<span class="sp"></span>' +
      (ev.level === 'no' ? '<button type="button" class="btn primary" disabled>' + ic('send') + '提交申请</button>' : U.btn(revising ? '重新提交' : '提交申请', 'apply-submit', {}, 'primary', 'send')) + '</div></div>';

    html += '<aside class="formside"><div class="sticky">' + U.panel('', U.verdict(ev) + '<details class="why"' + (ev.level === 'ok' ? '' : ' open') + '><summary>判断依据</summary>' + U.impact(ev) + U.reasons(ev) + '</details>' +
      U.loadPanel(trip, ev.lp, { dim: function (x) { return x.id !== '__new'; }, toggle: true }), {}) + '</div></aside></div></div>';
    return html;
  };
  var APPLY_LIVE = { pallets: 1, ptype: 1, weight: 1, stackable: 1, fragile: 1, quote: 1 };
  A['apply-set'] = function (el, ev) {
    if (!V.apply) return;
    var k = el.getAttribute('data-k');
    V.apply.c[k] = el.type === 'checkbox' ? el.checked : el.value;
    if (APPLY_LIVE[k] && ev.type === 'change') TS.app.render();
  };
  A['apply-win'] = function (el) { V.apply.c.win = el.getAttribute('data-v'); if (!V.apply.c.win) V.apply.c.readyAt = null; TS.app.render(); };
  A['apply-settle'] = function (el) { V.apply.c.settle = el.getAttribute('data-v'); TS.app.render(); };
  A['apply-bk'] = function (el, ev) {
    if (ev.type !== 'change' || !el.value) return;
    P.applyFrom(S.booking(el.value), V.apply.trip);                 // fills the page from the order and redraws it
  };
  A['apply-submit'] = function () {
    var a = V.apply, trip = S.trip(a.trip), role = S.role(), cargo = applyCargo(a.c, trip);
    var ev = E.evaluate(trip, Object.assign({ owner: role.co }, cargo), { now: S.now() });
    if (ev.level === 'no') return;
    if (a.req) S.reviseRequest(a.req, cargo); else S.submitRequest(a.trip, cargo);
    V.apply = null;
    TS.app.go('#/trip/' + trip.id + '?f=share');
    U.handoff((a.req ? '已重新提交，等 ' : '已提交，等 ') + TS.CO[trip.owner].name + ' 审批。', S.nextStep(trip), '#/trip/' + trip.id + '?f=share');
  };
})(typeof window !== 'undefined' ? window : globalThis);
