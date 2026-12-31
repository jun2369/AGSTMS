/* Where things are typed in: the trip form (vehicle, the steps of the route, the freight), the dialog that publishes
   spare space, and the page that asks for a ride on the other company's truck. Each shows the trailer and the route
   beside the form and redraws them from the same engine as every other screen, so what is typed is what is drawn. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc, R = TS.RULES;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};

  function num(v) { return v === '' || v == null || isNaN(Number(v)) ? null : Number(v); }
  function dwellOf(kind) { return kind === 'pickup' ? R.pickupDwell : kind === 'via' ? R.viaDwell : R.dropDwell; }
  function hm(min) { return E.hm(min); }

  /* =============================================================== trip form */
  function blankLine(f) {
    var drops = f.stops.filter(function (s) { return s.kind === 'drop' && s.loc; });
    return { booking: null, ref: '', desc: '', pallets: 4, ptype: 'std', stackable: false, h: '', weight: '', from: f.stops[0].loc, to: drops.length ? drops[drops.length - 1].loc : '', client: '', bill: '', contact: '', sheet: false };
  }
  function newForm() {
    delete V.hist.form;
    var role = S.role(), now = S.now(), late = now % 1440 > 19 * 60;
    return { id: null, owner: role.co, vehicle: '53', day: late ? 1 : 0, start: late ? '18:00' : hm(Math.ceil((now % 1440 + 120) / 60) * 60), carrier: '', driver: '', truckNo: '', linehaul: '', payNote: '',
      stops: [{ loc: TS.whOf(role.co, role.branch), kind: 'pickup', note: '' }, { loc: '', kind: 'drop', note: '' }], cargo: [], manualOrder: false, layout: null, tried: false };
  }
  function formOfTrip(t) {
    delete V.hist.form;
    return { id: t.id, owner: t.owner, vehicle: t.vehicle, day: E.tripDay(t), start: hm(t.stops[0].arrive), carrier: t.carrier, driver: t.driver, truckNo: t.truckNo,
      linehaul: t.cost.linehaul || '', payNote: t.cost.note || '', manualOrder: !!t.manualOrder, layout: t.layout || null, tried: false,
      stops: t.stops.map(function (s) { return { loc: s.loc, kind: s.kind, note: s.note || '' }; }),
      cargo: t.cargo.map(function (c) {
        return { lid: c.id, booking: c.booking, ref: c.ref, desc: c.desc, pallets: c.pallets, ptype: c.ptype || 'std', stackable: !!c.stackable, h: c.h || '', weight: c.weight != null ? c.weight : '', from: c.from, to: c.to,
                 client: c.client || '', bill: c.bill != null ? c.bill : '', contact: c.contact || '', sheet: !!c.sheet };
      }) };
  }
  function lineOfBooking(b) {
    var c = S.bookingCargo(b);
    return { booking: b.id, ref: c.ref || '', desc: c.desc || '', pallets: c.pallets, ptype: c.ptype || 'std', stackable: !!c.stackable, h: c.h || '', weight: c.weight != null ? c.weight : '', from: c.from, to: c.to,
             client: c.client || '', bill: c.bill != null ? c.bill : '', contact: c.contact || '', sheet: b.src === 'sheet' };
  }
  /* make sure the route calls where a line needs it to */
  function routeFor(f, line) {
    if (!f.stops.some(function (s) { return s.kind === 'pickup' && s.loc === line.from; })) {
      var last = 0;
      f.stops.forEach(function (s, i) { if (s.kind === 'pickup') last = i; });
      f.stops.splice(last + 1, 0, { loc: line.from, kind: 'pickup', note: '' });
    }
    if (!f.stops.some(function (s) { return s.kind === 'drop' && s.loc === line.to; })) {
      var empty = f.stops.filter(function (s) { return s.kind === 'drop' && !s.loc; })[0];
      if (empty) empty.loc = line.to; else f.stops.push({ loc: line.to, kind: 'drop', note: '' });
    }
  }
  /* a new trip that already carries these bookings */
  P.formFromBookings = function (list) {
    var f = newForm(), day = list[0].day;
    if (day != null && day >= 0 && !S.bookingLinks(list[0]).length) f.day = day;
    list.forEach(function (b) { var line = lineOfBooking(b); routeFor(f, line); f.cargo.push(line); });
    V.form = f;
    TS.app.go('#/new');
  };
  /* tomorrow's run of the same lane: the route, the truck and the carrier are kept, the freight is not */
  A['trip-copy'] = function (el) {
    var t = S.trip(el.getAttribute('data-trip')), f = formOfTrip(t);
    f.id = null; f.cargo = []; f.driver = ''; f.truckNo = ''; f.manualOrder = false; f.layout = null;
    f.day = Math.max(E.tripDay(t) + 1, S.now() % 1440 > 19 * 60 ? 1 : 0);
    f.stops = t.stops.filter(function (s) { return !s.added; }).map(function (s) { return { loc: s.loc, kind: s.kind, note: s.note || '' }; });
    V.form = f;
    TS.app.go('#/new');
    U.toast('已按 ' + t.id + ' 的路线和车型新建，只差货物。');
  };

  /* a name for a line of the form that stays with it while lines are added, removed and moved: the drawing knows its pallets by it */
  function lid(f, c) { return c.lid || (c.lid = 'n' + (f.seq = (f.seq || 0) + 1)); }
  /* the trip the form describes, as far as it can be drawn */
  function formTrip(f) {
    var startAt = Number(f.day) * 1440 + (U.toMin(f.start || '18:00', 0) || 0);
    var stops = f.stops.filter(function (s) { return s.loc; }).map(function (s) { return { loc: s.loc, kind: s.kind, dwell: dwellOf(s.kind), note: s.note || '' }; });
    var picks = {}, drops = {};
    stops.forEach(function (s) { (s.kind === 'pickup' ? picks : s.kind === 'drop' ? drops : {})[s.loc] = 1; });
    return { id: f.id || '新车次', owner: f.owner, branch: TS.hubOf(f.stops[0].loc), status: 'draft', vehicle: f.vehicle, carrier: f.carrier, stops: E.schedule(stops, startAt), manualOrder: !!f.manualOrder, layout: f.layout || null,
      cargo: f.cargo.map(function (c, i) {
        return { id: lid(f, c), owner: f.owner, ref: c.ref || '第 ' + (i + 1) + ' 行', desc: c.desc, pallets: Number(c.pallets) || 0, ptype: c.ptype, stackable: !!c.stackable, h: num(c.h),
                 weight: num(c.weight) != null ? num(c.weight) : (Number(c.pallets) || 0) * R.defaultLbs, from: c.from, to: c.to, bad: !picks[c.from] || !drops[c.to] };
      }).filter(function (c) { return c.pallets > 0 && !c.bad; }),
      share: { open: false, positions: 0, reserve: 0 }, cost: { linehaul: num(f.linehaul) || 0 }, delayMin: 0, exceptions: [], exec: { i: 0, phase: 'enroute' } };
  }
  /* what stops the form from being saved as a finished trip */
  function formIssues(f, t, lp) {
    var out = [], seen = {};
    f.stops.forEach(function (s, i) {
      if (!s.loc) out.push('第 ' + (i + 1) + ' 站还没有选地点。');
      else if (seen[s.loc + s.kind]) out.push('第 ' + (i + 1) + ' 站和前面的站重复了。');
      seen[s.loc + s.kind] = 1;
    });
    if (!f.stops.some(function (s) { return s.kind === 'drop' && s.loc; })) out.push('至少要有一个卸货点。');
    else if (f.stops[f.stops.length - 1].kind !== 'drop') out.push('最后一站应该是卸货点。');
    if (!f.cargo.length) out.push('还没有货物。');
    f.cargo.forEach(function (c, i) {
      var n = '货物第 ' + (i + 1) + ' 行';
      if (!(Number(c.pallets) >= 1)) out.push(n + '的板数至少 1 板。');
      var pi = -1, di = -1;
      f.stops.forEach(function (s, k) { if (s.kind === 'pickup' && s.loc === c.from) pi = k; if (s.kind === 'drop' && s.loc === c.to) di = k; });
      if (pi < 0) out.push(n + '的装货点不在路线里。');
      if (di < 0) out.push(n + '的卸货点不在路线里。');
      else if (pi >= 0 && di < pi) out.push(n + '的卸货点排在装货点前面了。');
    });
    if (lp.overflow) out.push('装不下：超出约 ' + E.pos(lp.overflow) + ' 个板位。');
    if (lp.overweight) out.push('超重：' + E.num(lp.weight) + ' lbs，限重 ' + E.num(lp.maxLbs) + ' lbs。');
    return out;
  }

  function fid(g, i, k) { return 'f-' + g + '-' + i + '-' + k; }
  function inAttr(g, i, k) { return ' id="' + fid(g, i, k) + '" data-in="form-set" data-g="' + g + '" data-i="' + i + '" data-k="' + k + '"'; }
  function locOpts(f, s, i) {
    var co = f.owner, own = TS.BRANCH_ORDER.map(function (h) { var id = TS.whOf(co, h); return [id, TS.LOCS[id].name + ' · ' + TS.BRANCHES[h].name]; });
    var sts = TS.STATIONS.map(function (id) { return [id, TS.LOCS[id].code + ' 站 · ' + TS.LOCS[id].city]; });
    if (i === 0) own = own.filter(function (o) { return TS.hubOf(o[0]) === S.role().branch; });
    return '<option value="">选择地点</option><optgroup label="' + TS.CO[co].name + ' 的仓库">' + U.opts(own, s.loc) + '</optgroup>' +
      (s.kind === 'pickup' ? '' : '<optgroup label="派送站 / 途经城市">' + U.opts(sts, s.loc) + '</optgroup>');
  }
  P.form = function (id) {
    var role = S.role(), f = V.form;
    if (id) {
      var cur = S.trip(id);
      if (!cur || !S.can(role.id, 'edit', cur)) return '<div class="page">' + U.empty('lock', '这趟车现在不能编辑', '', U.btn('返回', 'go', { to: '#/trip/' + id }, 'primary')) + '</div>';
      if (!f || f.id !== id) f = V.form = formOfTrip(cur);
    } else if (!f || f.id) f = V.form = newForm();
    if (role.kind !== 'ops' || role.co !== f.owner) return '<div class="page">' + U.empty('lock', '只有运营可以发起车次', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';

    var t = formTrip(f), lp = E.loadPlan(t), issues = formIssues(f, t, lp);
    var picks = f.stops.filter(function (s) { return s.kind === 'pickup' && s.loc; }), drops = f.stops.filter(function (s) { return s.kind === 'drop' && s.loc; });
    var sched = {};
    t.stops.forEach(function (s) { sched[s.loc + s.kind] = s; });
    var pool = P.todoBookings(role).filter(function (x) { return !x.st.req && !f.cargo.some(function (c) { return c.booking === x.b.id; }); });

    var html = '<div class="page"><a class="back" href="' + (f.id ? '#/trip/' + f.id : '#/plan') + '">' + ic('left') + '返回</a><header class="pagehead"><h1>' + (f.id ? '编辑 ' + f.id : '发起车次') + '</h1></header><div class="formgrid"><div class="formcol">';

    /* 1 the truck; its driver and its cost can wait */
    var known = f.driver || f.truckNo || f.linehaul || f.payNote;
    html += U.panel('车辆', '<div class="fgrid">' +
      U.field('车型', '<select id="f-vehicle" data-in="form-set" data-k="vehicle">' + U.opts(Object.keys(TS.VEHICLES).map(function (k) { return [k, TS.VEHICLES[k].name + '（' + TS.VEHICLES[k].positions + ' 板位）']; }), f.vehicle) + '</select>', { id: 'f-vehicle' }) +
      U.field('日期', '<select id="f-day" data-in="form-set" data-k="day">' + U.dayOpts(f.day) + '</select>', { id: 'f-day' }) +
      U.field('到仓时间', '<input type="time" id="f-start" data-in="form-set" data-k="start" value="' + esc(f.start) + '">', { id: 'f-start' }) +
      U.field('承运商', '<input type="text" id="f-carrier" list="f-carriers" data-in="form-set" data-k="carrier" value="' + esc(f.carrier) + '"><datalist id="f-carriers">' +
        Object.keys(TS.CARRIERS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist>', { id: 'f-carrier' }) + '</div>' +
      '<details class="more-d"' + (known ? ' open' : '') + '><summary>司机和成本（可以稍后填）</summary><div class="fgrid">' +
      U.field('司机', '<input type="text" id="f-driver" data-in="form-set" data-k="driver" value="' + esc(f.driver) + '">', { id: 'f-driver' }) +
      U.field('挂车号 / 车牌', '<input type="text" id="f-truckNo" data-in="form-set" data-k="truckNo" value="' + esc(f.truckNo) + '">', { id: 'f-truckNo' }) +
      U.field('卡车成本 $', '<input type="number" id="f-linehaul" min="0" step="50" data-in="form-set" data-k="linehaul" value="' + esc(f.linehaul) + '">', { id: 'f-linehaul', priv: f.owner }) +
      U.field('付款备注', '<input type="text" id="f-payNote" data-in="form-set" data-k="payNote" value="' + esc(f.payNote) + '">', { id: 'f-payNote', priv: f.owner }) + '</div></details>', { step: 1 });

    /* 2 the route, step by step */
    var rows = f.stops.map(function (s, i) {
      var sc = s.loc ? sched[s.loc + s.kind] : null, last = i === f.stops.length - 1;
      var leg = i > 0 && s.loc && f.stops[i - 1].loc ? '<div class="steplink">' + E.num(E.miles(f.stops[i - 1].loc, s.loc)) + ' mi · 约 ' + E.dur(E.legMin(f.stops[i - 1].loc, s.loc)) +
        (E.rests(f.stops[i - 1].loc, s.loc) ? '（含 ' + E.rests(f.stops[i - 1].loc, s.loc) + ' 次休息）' : '') + '</div>' : '';
      return leg + '<div class="steprow ' + s.kind + '"><span class="n ' + (s.kind === 'pickup' ? 'pick' : s.kind) + '">' + (i + 1) + '</span>' +
        (i === 0 ? '<span class="kindfix">起点 · 提货</span>' : '<select aria-label="第 ' + (i + 1) + ' 站做什么"' + inAttr('stop', i, 'kind') + '>' + U.opts([['pickup', '提货'], ['drop', '卸货'], ['via', '途经 / 中转']], s.kind) + '</select>') +
        '<select aria-label="第 ' + (i + 1) + ' 站地点"' + inAttr('stop', i, 'loc') + '>' + locOpts(f, s, i) + '</select>' +
        (s.kind === 'via' ? '<input type="text" placeholder="例如 换司机、加油"' + inAttr('stop', i, 'note') + ' value="' + esc(s.note) + '">' : '<span class="when">' + (sc ? (s.kind === 'pickup' ? E.dt(sc.arrive) + '–' + hm(sc.depart) : '预计 ' + E.dt(sc.arrive)) : '') + '</span>') +
        '<span class="rowbtns">' + (i > 1 ? '<button type="button" class="hbtn" data-act="form-stop" data-op="up" data-i="' + i + '" aria-label="上移" data-tip="上移">' + ic('up') + '</button>' : '') +
        (i > 0 && !last ? '<button type="button" class="hbtn" data-act="form-stop" data-op="down" data-i="' + i + '" aria-label="下移" data-tip="下移">' + ic('down') + '</button>' : '') +
        (i > 0 ? '<button type="button" class="hbtn" data-act="form-stop" data-op="del" data-i="' + i + '" aria-label="删除这一站" data-tip="删除这一站">' + ic('trash') + '</button>' : '') + '</span></div>';
    }).join('');
    html += U.panel('路线', '<div class="steps">' + rows + '</div><div class="addrow"><span>加一站</span>' +
      U.btn('提货点', 'form-stop', { op: 'add', kind: 'pickup' }, 'small', 'plus') + U.btn('卸货点', 'form-stop', { op: 'add', kind: 'drop' }, 'small', 'plus') +
      U.btn('途经', 'form-stop', { op: 'add', kind: 'via' }, 'small', 'plus') + '</div>', { step: 2 });

    /* 3 the freight */
    function code(l) { return l && TS.LOCS[l] ? TS.LOCS[l].code : '?'; }
    var lines = f.cargo.map(function (c, i) {
      return '<div class="cline"><div class="cl-h"><span class="qty ' + TS.CO[f.owner].cls + '"><b>' + (Number(c.pallets) || 0) + '</b>板</span><div class="g"><b>' + esc([c.ref, c.desc].filter(Boolean).join(' · ') || '新的一行') + '</b><small>' + code(c.from) + ' → ' + code(c.to) + (c.booking ? ' · ' + c.booking : '') + '</small></div>' +
        '<button type="button" class="hbtn" data-act="form-line" data-op="del" data-i="' + i + '" aria-label="删除这一行">' + ic('trash') + '</button></div><details class="more-d" data-k="line' + i + '"' + (c.booking ? '' : ' open') + '><summary>修改</summary><div class="fgrid tight">' +
        U.field('板数', U.stepper(fid('cargo', i, 'pallets'), Number(c.pallets) || 0, 1, 30, 'data-in="form-set" data-g="cargo" data-i="' + i + '" data-k="pallets"', true), {}) +
        U.field('卸货点', '<select' + inAttr('cargo', i, 'to') + '>' + (drops.some(function (s) { return s.loc === c.to; }) ? '' : '<option value="">请选择</option>') + U.opts(drops.map(function (s) { return [s.loc, E.locLabel(s.loc)]; }), c.to) + '</select>', { id: fid('cargo', i, 'to') }) +
        U.field('重量 lbs', '<input type="number" min="0" step="50"' + inAttr('cargo', i, 'weight') + ' value="' + esc(c.weight) + '" placeholder="' + (Number(c.pallets) || 0) * R.defaultLbs + '">', { id: fid('cargo', i, 'weight') }) +
        U.field('运单号 / 参考号', '<input type="text"' + inAttr('cargo', i, 'ref') + ' value="' + esc(c.ref) + '">', { id: fid('cargo', i, 'ref') }) +
        U.field('货物', '<input type="text"' + inAttr('cargo', i, 'desc') + ' value="' + esc(c.desc) + '">', { id: fid('cargo', i, 'desc') }) +
        U.field('板型', '<select' + inAttr('cargo', i, 'ptype') + '>' + U.opts(TS.PALLET_ORDER.map(function (k) { return [k, TS.PALLETS[k].name + ' ' + TS.PALLETS[k].size]; }), c.ptype) + '</select>', { id: fid('cargo', i, 'ptype') }) +
        U.field('可堆叠', '<label class="check"><input type="checkbox"' + inAttr('cargo', i, 'stackable') + (c.stackable ? ' checked' : '') + '>2 板叠 1 位</label>', {}) +
        (picks.length > 1 ? U.field('装货点', '<select' + inAttr('cargo', i, 'from') + '>' + U.opts(picks.map(function (s) { return [s.loc, E.locLabel(s.loc)]; }), c.from) + '</select>', { id: fid('cargo', i, 'from') }) : '') +
        U.field('客户', '<input type="text" list="f-clients"' + inAttr('cargo', i, 'client') + ' value="' + esc(c.client) + '">', { id: fid('cargo', i, 'client'), priv: f.owner }) +
        U.field('向客户收 $', '<input type="number" min="0" step="10"' + inAttr('cargo', i, 'bill') + ' value="' + esc(c.bill) + '">', { id: fid('cargo', i, 'bill'), priv: f.owner }) +
        '</div></details></div>';
    }).join('');
    html += U.panel('货物', lines +
      '<datalist id="f-clients">' + (f.owner === 'AGS' ? Object.keys(TS.CLIENTS).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') : '') + '</datalist>' +
      '<div class="addrow">' + U.btn('选待配车的订单' + (pool.length ? '（' + pool.length + '）' : ''), 'form-pick-open', {}, pool.length ? 'small primary' : 'small', 'inbox') + U.btn('手工加', 'form-line', { op: 'add' }, 'small', 'plus') + '</div>', { step: 3 });

    if (f.tried && issues.length) html += '<div class="note err" id="f-issues">' + ic('alert') + '<div><b>还差这几处：</b><ul>' + issues.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>';
    html += '<div class="formbar">' + U.btn('保存草稿', 'form-save', { mode: 'draft' }, 'ghost') + '<span class="sp"></span>' + U.btn('保存', 'form-save', { mode: 'ready' }, '', 'check') + U.btn('保存并发布空位', 'form-save', { mode: 'publish' }, 'primary', 'share') + '</div></div>';

    /* the picture beside the form */
    html += '<aside class="formside"><div class="sticky">' + U.panel('装载图', (t.cargo.length ? U.loadPanel(t, lp, { drag: 'form' }) :
      '<div class="trailer-box">' + U.trailer(lp) + '<div class="loadstats"><div class="ls good"><span>空车</span><b class="num">' + lp.cap + '</b><small>板位</small></div></div></div>'), { right: U.viewToggle() }) +
      (t.stops.length > 1 ? U.panel('', '<details class="why"><summary>时间表</summary>' + U.stops(t) + '</details>', {}) : '') + '</div></aside></div></div>';
    return html;
  };

  var LIVE = { vehicle: 1, day: 1, start: 1, kind: 1, loc: 1, pallets: 1, ptype: 1, stackable: 1, weight: 1, from: 1, to: 1 };
  A['form-set'] = function (el, ev) {
    var f = V.form, g = el.getAttribute('data-g'), k = el.getAttribute('data-k'), i = Number(el.getAttribute('data-i'));
    if (!f) return;
    var o = g === 'stop' ? f.stops[i] : g === 'cargo' ? f.cargo[i] : f, was = o[k];
    o[k] = el.type === 'checkbox' ? el.checked : el.value;
    if (g === 'stop' && k === 'kind' && o.kind === 'pickup' && o.loc && TS.LOCS[o.loc].type !== 'wh') o.loc = '';
    /* a stop that moved takes its freight with it */
    if (g === 'stop' && k === 'loc' && was) f.cargo.forEach(function (c) { if (o.kind === 'pickup' && c.from === was) c.from = o.loc; if (o.kind === 'drop' && c.to === was) c.to = o.loc; });
    if (LIVE[k] && ev.type === 'change') TS.app.render();
  };
  A['form-stop'] = function (el) {
    var f = V.form, op = el.getAttribute('data-op'), i = Number(el.getAttribute('data-i'));
    if (op === 'add') {
      var kind = el.getAttribute('data-kind'), s = { loc: '', kind: kind, note: '' };
      if (kind === 'drop') f.stops.push(s);
      else {                                          // a pickup goes after the last pickup, a step on the way before the last drop
        var at = f.stops.length;
        if (kind === 'pickup') { at = 1; f.stops.forEach(function (x, k) { if (x.kind === 'pickup') at = k + 1; }); }
        else if (f.stops[f.stops.length - 1].kind === 'drop') at = f.stops.length - 1;
        f.stops.splice(Math.max(1, at), 0, s);
      }
    } else if (op === 'del') {
      var gone = f.stops.splice(i, 1)[0];
      f.cargo.forEach(function (c) { if (gone.kind === 'drop' && c.to === gone.loc) c.to = ''; if (gone.kind === 'pickup' && c.from === gone.loc) c.from = f.stops[0].loc; });
    } else {
      var j = op === 'up' ? i - 1 : i + 1;
      if (j >= 1 && j < f.stops.length) { var tmp = f.stops[i]; f.stops[i] = f.stops[j]; f.stops[j] = tmp; }
    }
    TS.app.render();
  };
  A['form-line'] = function (el) {
    var f = V.form, op = el.getAttribute('data-op');
    if (op === 'add') f.cargo.push(blankLine(f)); else f.cargo.splice(Number(el.getAttribute('data-i')), 1);
    TS.app.render();
  };
  A['form-pick-open'] = function () {
    var role = S.role(), f = V.form;
    var pool = P.todoBookings(role).filter(function (x) { return !x.st.req && !f.cargo.some(function (c) { return c.booking === x.b.id; }); });
    U.modal({ title: '待配车的订单', icon: 'inbox', wide: true,
      body: pool.length ? '<p class="lead">' + (role.co === 'AGS' ? '货从 Tracking Sheet、客户消息或手工录入进来，在 ① Inbound Order 转成订单。勾选要放上这趟车的。' : '货从 SpeedX TMS、客户消息或手工录入进来，在 ① Inbound Order 转成订单。勾选要放上这趟车的。') + '</p><div class="rows">' +
        pool.map(function (x) {
          var b = x.b, c = S.bookingCargo(b);
          return '<label class="row pickrow"><input type="checkbox" class="f-pick" value="' + b.id + '"><span class="qty ' + TS.CO[b.co].cls + '"><b>' + b.pallets + '</b>板</span><div class="g"><b>' + TS.LOCS[b.from].code + ' → ' + TS.LOCS[b.to].code + '</b><small>' + P.srcTag(b) + '<span>' + b.id + '</span>' + (b.ref ? '<span>' + esc(b.ref) + '</span>' : '') +
            (c.to !== b.to ? '<span>这一段到 ' + TS.LOCS[c.to].code + '</span>' : '') + '<span>' + (c.readyAt != null ? E.dt(c.readyAt) : U.readyText(b)) + '</span></small></div></label>';
        }).join('') + '</div>' : '<p class="quietline">' + ic('okc') + '没有等着配车的订单</p>',
      foot: U.btn('取消', 'layer-close') + (pool.length ? U.btn('放上这趟车', 'form-pick', {}, 'primary', 'check') : '') });
  };
  A['form-pick'] = function () {
    var f = V.form, picks = document.querySelectorAll('.f-pick:checked'), n = 0;
    for (var i = 0; i < picks.length; i++) { var line = lineOfBooking(S.booking(picks[i].value)); routeFor(f, line); f.cargo.push(line); n++; }
    U.closeLayer(); TS.app.render();
    if (n) U.toast('已放上 ' + n + ' 票订单。');
  };
  A['form-save'] = function (el) {
    var f = V.form, mode = el.getAttribute('data-mode'), t = formTrip(f), lp = E.loadPlan(t), issues = formIssues(f, t, lp);
    if (mode === 'draft') {
      if (!f.stops.some(function (s) { return s.kind === 'drop' && s.loc; })) { f.tried = true; TS.app.render(); U.toast('草稿也至少要有一个卸货点。', { tone: 'warn' }); return; }
    } else if (issues.length) {
      f.tried = true; TS.app.render();
      U.toast('还差 ' + issues.length + ' 处没填好。', { tone: 'warn' });
      A.jump(null, null, 'f-issues');
      return;
    }
    var stops = f.stops.filter(function (s) { return s.loc; }).map(function (s) { return { loc: s.loc, kind: s.kind, note: s.note }; });
    var ok = {};
    stops.forEach(function (s) { ok[s.kind + s.loc] = 1; });
    var lids = [], d = { owner: f.owner, vehicle: f.vehicle, carrier: f.carrier.trim(), driver: f.driver.trim(), truckNo: f.truckNo.trim(), linehaul: num(f.linehaul) || 0, payNote: f.payNote, manualOrder: f.manualOrder,
      startAt: Number(f.day) * 1440 + (U.toMin(f.start || '18:00', 0) || 0), stops: stops,
      cargo: f.cargo.filter(function (c) { return Number(c.pallets) >= 1 && ok['pickup' + c.from] && ok['drop' + c.to]; }).map(function (c) {
        lids.push(lid(f, c));
        return { booking: c.booking, ref: c.ref.trim(), desc: c.desc.trim(), pallets: Number(c.pallets), ptype: c.ptype, stackable: c.stackable, h: num(c.h), weight: num(c.weight), from: c.from, to: c.to,
                 client: c.client.trim(), bill: num(c.bill), contact: c.contact, sheet: c.sheet };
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
        '<p class="lead">预计还能放 <b>' + free + ' 板</b><em class="est">估算</em>，发布后 ' + other + ' 就能申请。</p><div class="fgrid">' +
        U.field('开放几板', U.stepper('pb-open', Math.max(0, free - reserve), 0, free), {}) +
        U.field('自己预留', U.stepper('pb-reserve', reserve, 0, free), {}) +
        U.field('申请截止', '<div class="two"><select id="pb-day" aria-label="申请截止日期">' + U.dayOpts(E.dayOf(dl), Math.min(0, day)) + '</select><input type="time" id="pb-time" value="' + hm(dl) + '" aria-label="申请截止时间"></div>', { wide: true }) + '</div>' +
        '<details class="more-d"><summary>更多（可选）</summary><div class="fgrid">' +
        U.field('加站', '<label class="check"><input type="checkbox" id="pb-pick" checked>可以到对方仓库提货</label><label class="check"><input type="checkbox" id="pb-drop">可以就近加送货点</label>', { wide: true }) +
        U.field('说明', '<input type="text" id="pb-note" placeholder="例如 18:00 准时发车">', { id: 'pb-note', wide: true }) + '</div></details>' +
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
    S.publish(id, { positions: open, reserve: reserve, deadline: deadline, allowPickup: U.val('pb-pick'), allowDrop: U.val('pb-drop'), note: (U.val('pb-note') || '').trim() });
    U.closeLayer(); TS.app.render();
    U.handoff(id + ' 已发布，开放 ' + open + ' 板。', { role: TS.opsRole(TS.other(trip.owner)), branch: trip.branch }, '#/trip/' + id);
  };
  A['confirm-trip'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id);
    if (!S.can(S.role().id, 'confirm', trip)) return;
    S.confirmTrip(id); U.closeLayer(); TS.app.render();
    U.toast(id + ' 已确认，任务已发给仓库和司机。');
  };
  A['unpublish'] = function (el) { var id = el.getAttribute('data-trip'); S.unpublish(id); TS.app.render(); U.toast(id + ' 已撤回共享。'); };

  /* ================================================================ apply page */
  function blankApply(trip, role) {
    var drops = E.drops(trip), d = drops[0].loc;
    if (TS.LOCS[d].type === 'wh') d = TS.whOf(role.co, TS.LOCS[d].hub);                      // freight for a station goes to one's own dock there
    return { pallets: 3, ptype: 'std', stackable: false, h: '', weight: '', from: TS.whOf(role.co, role.branch), to: d, day: E.tripDay(trip), readyAt: null, win: '', dueBy: null,
             fragile: false, client: '', contact: '', settle: 'bill', quote: '', bill: '', ref: '', desc: '', note: '' };
  }
  function applyCargo(c, trip) {
    var day = E.tripDay(trip), ready = c.win ? (c.day != null ? c.day : day) * 1440 + TS.WINDOWS[c.win].from : c.readyAt;
    return { booking: V.apply.booking || null, ref: (c.ref || '').trim(), desc: (c.desc || '').trim(), client: (c.client || '').trim(), contact: (c.contact || '').trim(), pallets: Number(c.pallets) || 0,
      stackable: !!c.stackable, ptype: c.ptype, h: num(c.h), weight: num(c.weight), from: c.from, to: c.to, day: c.day != null ? c.day : day, readyAt: ready, win: c.win || null, dueBy: c.dueBy,
      fragile: !!c.fragile, settle: c.settle || 'bill', quote: num(c.quote), bill: num(c.bill), note: (c.note || '').trim() };
  }
  /* what the ride would cost under the rule in force, before anyone has agreed anything */
  function feeGuess(trip, ev, cargo) {
    if (cargo.quote != null) return { amount: cargo.quote, formula: '双方议定金额', quoted: true };
    var added = trip.stops.filter(function (s) { return s.added; }).length + (ev.plan.addPickup ? 1 : 0) + (ev.plan.addDrop ? 1 : 0);
    return E.shareFee(S.rule(), { pallets: cargo.pallets, positions: ev.need, capacity: E.veh(trip).positions, loaded: E.cargoOf(trip).reduce(function (n, c) { return n + E.loaded(c); }, 0), linehaul: (trip.cost && trip.cost.linehaul) || 0, miles: E.miles(cargo.from, cargo.to), addedStops: added });
  }
  P.feeGuess = feeGuess;
  P.apply = function (tripId) {
    var role = S.role(), trip = S.trip(tripId);
    if (!trip || !S.canSee(role.id, trip)) return '<div class="page">' + U.empty('lock', '找不到这趟车', '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    var q = S.activeReq(tripId), revising = !!q && S.can(role.id, 'revise', trip), can = revising || S.can(role.id, 'apply', trip);
    if (!can) {
      var why = role.kind !== 'ops' ? '只有运营可以申请。' : role.co === trip.owner ? '这是你们自己的车，直接加货就行。' : q ? '已经有一个申请在处理。' : trip.status !== 'open' ? '它现在不开放申请。' : '由 ' + trip.branch + ' 站申请。';
      return '<div class="page">' + U.empty('info', '现在不能申请这趟车', why, U.btn('回到车次', 'go', { to: '#/trip/' + tripId }, 'primary')) + '</div>';
    }
    if (!V.apply || V.apply.trip !== tripId || (revising && V.apply.req !== q.id)) {
      V.apply = revising ? { trip: tripId, req: q.id, booking: q.cargo.booking, c: Object.assign(blankApply(trip, role), q.cargo, { h: q.cargo.h || '', weight: q.cargo.weight != null ? q.cargo.weight : '',
        quote: q.cargo.quote != null ? q.cargo.quote : '', bill: q.cargo.bill != null ? q.cargo.bill : '', win: q.cargo.win || '' }) } : { trip: tripId, booking: null, c: blankApply(trip, role) };
    }
    var a = V.apply, c = a.c, cargo = applyCargo(c, trip), bk = a.booking ? S.booking(a.booking) : null;
    var ev = E.evaluate(trip, Object.assign({ owner: role.co }, cargo), { now: S.now() }), fee = feeGuess(trip, ev, cargo), owner = TS.CO[trip.owner].name, day = E.tripDay(trip);
    var first = E.drops(trip).map(function (s) { var l = TS.LOCS[s.loc], id = l.type === 'wh' ? TS.whOf(role.co, l.hub) : s.loc; return [id, E.locLabel(id) + (l.type === 'wh' ? '（车到 ' + l.hub + ' 站）' : '')]; })
      .filter(function (o, i, arr) { return arr.map(function (x) { return x[0]; }).indexOf(o[0]) === i; });
    var relay = bk && c.to !== bk.to && TS.LOCS[c.to].type === 'wh' && TS.LOCS[c.to].co === bk.co;
    var pool = revising ? [] : P.todoBookings(role).filter(function (x) { return !x.st.req; });

    var html = '<div class="page"><a class="back" href="#/trip/' + tripId + '">' + ic('left') + tripId + '</a><header class="pagehead"><h1>' + (revising ? '修改申请' : '申请搭车') + '<small>' + E.lane(trip) + ' · ' + E.dayName(day) + ' ' + hm(trip.stops[0].arrive) + '</small></h1></header>';
    if (revising && q.note) html += '<div class="note warn">' + ic('alert') + '<div><b>' + owner + '：</b>' + esc(q.note) + '</div></div>';
    html += '<div class="formgrid"><div class="formcol">';

    html += U.panel('你的货', (bk ? '<p class="quietline">' + ic('inbox') + '订单 ' + bk.id + (bk.ref ? ' · ' + esc(bk.ref) : '') + '</p>'
      : pool.length ? U.field('从订单带入', '<select id="ap-bk" data-in="apply-bk"><option value="">直接填</option>' + U.opts(pool.map(function (x) {
        return [x.b.id, x.b.id + ' · ' + x.b.pallets + ' 板 → ' + E.locLabel(x.st.next.to)]; }), '') + '</select>', { id: 'ap-bk', wide: true }) : '') +
      '<div class="fgrid">' +
      U.field('板数', U.stepper('ap-pallets', Number(c.pallets) || 1, 1, 26, 'data-in="apply-set" data-k="pallets"'), {}) +
      U.field('送到', '<select id="ap-to" data-in="apply-set" data-k="to">' + U.destOpts(role.co, c.to, { first: first, not: role.branch }) + '</select>', { id: 'ap-to' }) +
      U.field('备货', U.seg('apply-win', 'win', [['', '不限'], ['am', '上午'], ['pm', '下午'], ['eve', '晚上']], c.win || ''), { hint: !c.win && c.readyAt != null ? E.dt(c.readyAt) + ' 备好' : '' }) +
      U.field('结算 ' + U.q(TS.SETTLE[c.settle].desc), U.seg('apply-settle', 'settle', [['bill', 'BILL'], ['pay', 'PAY trucker']], c.settle), {}) + '</div>' +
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
      (relay ? '<p class="soft">' + ic('route') + ' 这一段到 ' + TS.hubOf(c.to) + '，剩下的由 ' + TS.hubOf(c.to) + ' 站接着配车。</p>' : '') +
      '<div class="feeline"><span>预计搭车费</span><b class="num">' + E.usd(fee.amount) + '</b>' + (fee.quoted ? '' : '<em class="est">估算</em>') + U.q(fee.formula) + '</div>', {});

    html += '<div class="formbar">' + U.btn('取消', 'go', { to: '#/trip/' + tripId }, 'ghost') + '<span class="sp"></span>' +
      (ev.level === 'no' ? '<button type="button" class="btn primary" disabled>' + ic('send') + '提交申请</button>'
        : U.btn(revising ? '重新提交' : '提交申请', 'apply-submit', {}, 'primary', 'send')) + '</div></div>';

    html += '<aside class="formside"><div class="sticky">' + U.panel('', U.verdict(ev) + '<details class="why"' + (ev.level === 'ok' ? '' : ' open') + '><summary>判断依据</summary>' + U.impact(ev) + U.reasons(ev) + '</details>' +
      U.loadPanel(trip, ev.lp, { dim: function (x) { return x.id !== '__new'; }, toggle: true }) +
      '<details class="why"><summary>路线变化</summary>' + U.map(trip, { stops: ev.plan.stops, extra: [ev.cargo] }) + U.stops(trip, { stops: ev.plan.stops, extra: [ev.cargo] }) + '</details>', {}) + '</div></aside></div></div>';
    return html;
  };
  var APPLY_LIVE = { pallets: 1, ptype: 1, weight: 1, stackable: 1, fragile: 1, to: 1, quote: 1 };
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
    P.applyFrom(S.booking(el.value), V.apply.trip);                 // fills the page from the booking and redraws it
  };
  A['apply-submit'] = function () {
    var a = V.apply, trip = S.trip(a.trip), role = S.role(), cargo = applyCargo(a.c, trip);
    var ev = E.evaluate(trip, Object.assign({ owner: role.co }, cargo), { now: S.now() });
    if (ev.level === 'no') return;
    var q = a.req ? S.reviseRequest(a.req, cargo) : S.submitRequest(a.trip, cargo);
    V.apply = null;
    TS.app.go('#/trip/' + trip.id + '?f=share');
    U.handoff((a.req ? '已重新提交，等 ' : '已提交，等 ') + TS.CO[trip.owner].name + ' 审批。', S.nextStep(trip), '#/trip/' + trip.id + '?f=share');
  };
})(typeof window !== 'undefined' ? window : globalThis);
