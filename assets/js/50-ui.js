/* Shared pieces of the screens: pills and chips, the trailer drawings (flat and simplified 3D), the route sketch,
   the stop list, the status steps, tasks, dialogs and toasts. Everything returns HTML strings; the app wires the
   clicks through data-act attributes. Drawings are built from E.loadPlan / E.planStops, never from their own sums. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, ic = TS.icon;
  var U = TS.U = {};

  /* what the screens remember between repaints (not saved) */
  var V = TS.V = {
    board: { day: 'near', dir: 'all', owner: 'all', status: 'all', space: false, mine: false, q: '' },
    ai: { text: '', busy: false, res: null, pick: {}, bk: null },
    bk: { tab: 'todo', q: '' },                 // the bookings page
    apply: null, form: null, cw: null,          // what is being typed into the apply page, the trip form, the CargoWise form
    cm: { open: {}, reply: null },              // comment threads: which are open, which comment is being replied to
    internal: false,                            // the composer's "内部备注" switch
    view3d: false, soft: null, seen: {},
    loadLine: false, sel: null, hist: {},       // the load editor: move whole lines or single pallets; the pallet picked; undo and redo per drawing
    q: {}, login: null                          // the ?key=value part of the route; what is picked on the sign-in page
  };

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  var esc = U.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); };

  /* ----------------------------------------------------------- small bits */
  var ST_ICON = { draft: 'edit', ready: 'upload', open: 'share', pending: 'clock', confirmed: 'check', loading: 'box', transit: 'truck', done: 'okc', canceled: 'x' };
  U.pill = function (tone, label, icon) {
    return '<span class="pill ' + tone + '">' + (tone === 'live' ? '<i class="pulse"></i>' : icon ? ic(icon) : '') + esc(label) + '</span>';
  };
  U.status = function (trip) { var s = TS.STATUS[trip.status]; return U.pill(s.tone, s.label, ST_ICON[trip.status]); };
  U.flags = function (trip) {
    var out = '';
    if (trip.delayMin && (trip.status === 'transit' || trip.status === 'loading')) out += '<span class="tag warn">' + ic('clock') + '晚 ' + trip.delayMin + ' 分钟</span>';
    if (S.openExceptions(trip).length) out += '<span class="tag err">' + ic('alert') + '异常待处理</span>';
    return out;
  };
  U.co = function (co, suffix) { var c = TS.CO[co]; return '<span class="co ' + c.cls + '">' + c.name + (suffix ? ' ' + suffix : '') + '</span>'; };
  /* who: a seat, something addressed to a seat ({ role, branch }), or a role id (at the station on screen) */
  U.seat = function (who) { return who && who.person ? who : typeof who === 'string' ? TS.seat(who, S.branch()) : S.seatOf(who); };
  U.av = function (who, size) {
    var r = U.seat(who);
    return '<span class="av ' + (r.co ? TS.CO[r.co].cls : 'drv') + (size ? ' ' + size : '') + '" data-tip="' + esc(r.label + ' · ' + r.person) + '">' + esc(r.ini) + '</span>';
  };
  U.btn = function (label, act, data, cls, icon) {
    var d = '';
    Object.keys(data || {}).forEach(function (k) { d += ' data-' + k + '="' + esc(data[k]) + '"'; });
    return '<button type="button" class="btn ' + (cls || '') + '" data-act="' + act + '"' + d + '>' + (icon ? ic(icon) : '') + esc(label) + '</button>';
  };
  /* the explanation of something, behind a small "?" */
  U.q = function (text) { return '<button type="button" class="qm" data-act="tip" data-tip="' + esc(text) + '" aria-label="' + esc(text) + '">?</button>'; };
  U.route = function (stops) {
    return '<span class="route">' + stops.map(function (s) {
      var l = TS.LOCS[s.loc];
      return '<span class="' + (l.type === 'wh' ? 'wh' : 'st') + '">' + esc(l.name) + '</span>';
    }).join(ic('chevron')) + '</span>';
  };
  U.stepper = function (id, val, min, max, attrs, small) {
    return '<span class="stepper' + (small ? ' sm' : '') + '"><button type="button" data-act="step" data-for="' + id + '" data-d="-1" aria-label="减少"' + (val <= min ? ' disabled' : '') + '>' + ic('minus') + '</button>' +
      '<input type="number" id="' + id + '" value="' + val + '" min="' + min + '" max="' + max + '" inputmode="numeric" ' + (attrs || '') + '>' +
      '<button type="button" data-act="step" data-for="' + id + '" data-d="1" aria-label="增加"' + (val >= max ? ' disabled' : '') + '>' + ic('plus') + '</button></span>';
  };
  U.opts = function (list, val) {
    return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  };
  U.hmVal = function (min) { return min == null || min === '' ? '' : E.hm(min); };
  /* "HH:MM" on a given day → minutes */
  U.toMin = function (hm, day) {
    if (!hm) return null;
    var p = String(hm).split(':');
    return day * 1440 + parseInt(p[0], 10) * 60 + parseInt(p[1] || 0, 10);
  };
  /* what a viewer may know about a line of cargo: its owner sees everything, the other company only size and destination */
  U.canDetail = function (role, c) { return role.kind !== 'driver' && role.co === c.owner; };
  /* "ORD → DEN → LAX": the station codes along a route, a step on the way in a lighter weight */
  U.lane = function (trip, stops) {
    var out = [], last = null;
    (stops || trip.stops).forEach(function (s) {
      var c = TS.LOCS[s.loc].code;
      if (c === last) return;
      last = c;
      out.push('<span class="' + (s.kind === 'via' ? 'via' : 'c') + '">' + c + '</span>');
    });
    return '<span class="lane">' + out.join('<i>→</i>') + '</span>';
  };
  /* how a trip concerns the station on screen */
  U.dirTag = function (trip) {
    var b = S.role().branch, d = b ? E.dirFor(trip, b) : null;
    return d === 'out' ? '<span class="tag dir out">' + ic('up') + '本站出发</span>' : d === 'in' ? '<span class="tag dir in">' + ic('down') + '到达本站</span>' : '';
  };
  U.priv = function (co) {
    return '<span class="priv" data-tip="只有 ' + TS.CO[co].name + ' 的运营和财务能看到。对方公司、仓库和司机都看不到。">' + ic('lock') + '仅 ' + TS.CO[co].name + ' 可见</span>';
  };
  U.lockcell = function (text) { return '<span class="lockcell" data-tip="' + esc(text || '对方公司的内部数据，不对你开放') + '">' + ic('lock') + '不可见</span>'; };
  U.empty = function (icon, title, text, btn) {
    return '<div class="empty"><span class="tile-ic big">' + ic(icon) + '</span><h3>' + esc(title) + '</h3>' + (text ? '<p>' + text + '</p>' : '') + (btn || '') + '</div>';
  };
  /* a titled card. o: { icon, sub, right, cls, id, flush } */
  U.panel = function (title, body, o) {
    o = o || {};
    return '<section class="panel ' + (o.cls || '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '>' + (title || o.right ? '<div class="panel-h">' +
      '<h2>' + (o.step ? '<span class="stepno">' + o.step + '</span>' : '') + (o.icon ? '<span class="tile-ic">' + ic(o.icon) + '</span>' : '') + esc(title) + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</h2>' +
      (o.right ? '<div class="panel-r">' + o.right + '</div>' : '') + '</div>' : '') + '<div class="panel-b' + (o.flush ? ' flush' : '') + '">' + body + '</div></section>';
  };
  U.kv = function (rows) {
    return '<dl class="kv">' + rows.filter(Boolean).map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>';
  };

  /* a labelled control. o: { id, hint, wide, cls, priv } */
  U.field = function (label, control, o) {
    o = o || {};
    return '<div class="field' + (o.wide ? ' wide' : '') + (o.cls ? ' ' + o.cls : '') + '"><label' + (o.id ? ' for="' + o.id + '"' : '') + '>' + label + (o.priv ? U.priv(o.priv) : '') + '</label>' +
      control + (o.hint ? '<small>' + o.hint + '</small>' : '') + '</div>';
  };
  /* a row of buttons where one is on. opts: [[value, label, tip]] */
  U.seg = function (act, k, opts, cur, label) {
    return '<span class="seg" role="group"' + (label ? ' aria-label="' + esc(label) + '"' : '') + '>' + opts.map(function (o) {
      return '<button type="button" data-act="' + act + '" data-k="' + k + '" data-v="' + esc(o[0]) + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '"' +
        (o[2] ? ' data-tip="' + esc(o[2]) + '"' : '') + '>' + o[1] + '</button>';
    }).join('') + '</span>';
  };
  /* every place freight can go for a company: its warehouse at each station, then the delivery stations.
     o: { blank, not (a station to leave out), first: [[id, label]] offered on top } */
  U.destOpts = function (co, val, o) {
    o = o || {};
    var hubs = TS.BRANCH_ORDER.filter(function (h) { return h !== o.not; }).map(function (h) { var id = TS.whOf(co, h); return [id, TS.LOCS[id].name + ' · ' + TS.BRANCHES[h].name]; });
    var sts = TS.STATIONS.map(function (id) { return [id, TS.LOCS[id].code + ' 站 · ' + TS.LOCS[id].city]; });
    return (o.blank ? '<option value="">' + esc(o.blank) + '</option>' : '') +
      (o.first && o.first.length ? '<optgroup label="' + esc(o.firstLabel || '这趟车已经去的站') + '">' + U.opts(o.first, val) + '</optgroup>' : '') +
      '<optgroup label="各站仓库">' + U.opts(hubs, val) + '</optgroup><optgroup label="派送站">' + U.opts(sts, val) + '</optgroup>';
  };
  U.dayOpts = function (val, from) {
    var out = [];
    for (var d = from || 0; d <= 3; d++) out.push([d, E.dayName(d) + '（' + E.md(d) + '）']);
    if (val != null && val !== '' && (val < (from || 0) || val > 3)) out.unshift([val, E.dayName(Number(val)) + '（' + E.md(Number(val)) + '）']);
    return U.opts(out, val);
  };
  /* when a line of freight is ready, in words */
  U.readyText = function (c) {
    if (c.win && TS.WINDOWS[c.win]) return (c.day != null ? E.dayName(c.day) + ' ' : c.readyAt != null ? E.dayName(E.dayOf(c.readyAt)) + ' ' : '') + TS.WINDOWS[c.win].label + '（' + E.hm(TS.WINDOWS[c.win].from) + ' 起）';
    if (c.readyAt != null) return E.dt(c.readyAt) + ' 备好';
    return c.day != null ? E.dayName(c.day) : '时间未定';
  };
  /* from → to of a line of freight, as station codes */
  U.od = function (c) {
    var a = TS.LOCS[c.from], b = TS.LOCS[c.to];
    return '<span class="od"><b>' + a.code + '</b><i>→</i><b>' + b.code + '</b><small>' + esc(b.type === 'wh' ? b.name : b.city) + '</small></span>';
  };

  /* the patterns the drawings share */
  U.defs = function () {
    return '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<pattern id="hx-ags" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#eaf2ff"/><rect width="3" height="7" fill="#1f6fe0" opacity=".5"/></pattern>' +
      '<pattern id="hx-spx" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fdeee5"/><rect width="3" height="7" fill="#ef6a25" opacity=".55"/></pattern>' +
      '<pattern id="hx-res" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f1f5fa"/><rect width="2" height="6" fill="#b9c6d8"/></pattern>' +
      '</defs></svg>';
  };

  /* ------------------------------------------------------------- trailer */
  /* All three drawings read the same plan (E.loadPlan): pallets as rectangles in inches, nose at x = 0. */
  function coCls(o) { return o === 'AGS' ? 'ags' : 'spx'; }
  var PT_MARK = { sq: '方板', eur: '欧标', over: '超规' };
  function tipFor(g, role, drag) {
    var c = g.cargo, co = TS.CO[c.owner].name, pt = E.ptype(c), dest = E.locLabel(c.to);
    var size = c.pallets + ' 板 · ' + pt.name + ' ' + pt.size + ' in → ' + dest + '\n占 ' + E.pos(g.need) + ' 个板位' + (g.stacks < c.pallets ? '（叠成 ' + g.stacks + ' 垛）' : '');
    var tail = drag ? '\n按住拖动；点一下选中，再按「转向」' : '';
    if (g.proposed) return '拟加入 · ' + co + '\n' + size;
    if (!U.canDetail(role, c)) return co + ' 的货\n' + size + tail;
    return co + ' · ' + c.ref + (c.desc ? ' · ' + c.desc : '') + '\n' + size + '\n' + E.num(c.weight) + ' lbs' + tail;
  }
  function fillOf(e) {
    if (e.state === 'reserved') return 'fill="url(#hx-res)" class="c-res"';
    if (e.state === 'free') return 'class="c-free"';
    if (e.state === 'proposed') return 'fill="url(#hx-' + coCls(e.owner) + ')" class="c-p-' + coCls(e.owner) + '"';
    return 'class="c-' + coCls(e.owner) + '"';
  }
  function f1(n) { return (Math.round(n * 10) / 10).toString(); }

  /* a small trailer for cards, to scale: a 26 ft truck is drawn shorter than a 53 */
  U.mini = function (lp) {
    var k = 0.25, x0 = 21, bw = lp.len * k, bh = lp.wid * k, w = x0 + bw + 4, h = bh + 5;
    var s = '<svg class="mini" width="' + f1(w) + '" height="' + f1(h) + '" viewBox="0 0 ' + f1(w) + ' ' + f1(h) + '" aria-hidden="true">' +
      '<rect x="1" y="5" width="13" height="' + f1(h - 10) + '" rx="3" class="c-cab"/><rect x="14" y="' + f1(h / 2 - 1.5) + '" width="6" height="3" class="c-cab"/>' +
      '<rect x="' + (x0 - 2) + '" y=".75" width="' + f1(bw + 4) + '" height="' + f1(h - 1.5) + '" rx="3.5" class="c-body"/>';
    lp.slots.concat(lp.items.filter(function (it) { return !it.out; })).forEach(function (e) {
      s += '<rect x="' + f1(x0 + e.x * k + 0.5) + '" y="' + f1(2.5 + e.y * k + 0.5) + '" width="' + f1(e.l * k - 1) + '" height="' + f1(e.w * k - 1) + '" rx="1.5" ' + fillOf(e) + '/>';
    });
    return s + '</svg>';
  };

  /* The floor seen from above, to scale: nose on the left, doors on the right.
     opt.drag: a context ("trip:T-1042" or "form") that makes the cargo draggable; opt.dim(cargo): fade a line. */
  U.trailer = function (lp, opt) {
    opt = opt || {};
    var role = S.role(), k = 1.04, cab = 72, pad = 8, top = 24;
    var bw = lp.len * k + pad * 2, bh = lp.wid * k + pad * 2;
    var outs = lp.items.filter(function (it) { return it.out; });
    var extra = outs.length ? Math.min(Math.max.apply(null, outs.map(function (it) { return it.x + it.l; })) - lp.len, 150) * k + 30 : 0;
    var W = cab + bw + 14 + extra, H = top + bh + 28;
    function X(x) { return cab + pad + x * k; }
    function Y(y) { return top + pad + y * k; }
    var s = '<svg class="trailer-svg" style="max-width:' + Math.round(W * 1.3) + 'px" viewBox="0 0 ' + f1(W) + ' ' + f1(H) + '" role="img" aria-label="车厢平面图：已占 ' +
      E.pos(lp.used) + ' 个板位，共 ' + lp.cap + ' 个，还能放 ' + lp.free + ' 板"' +
      (opt.drag ? ' data-ctx="' + esc(opt.drag) + '" data-x0="' + (cab + pad) + '" data-k="' + k + '" data-vw="' + f1(W) + '" data-y0="' + top + '" data-bh="' + f1(bh) + '" data-vh="' + f1(H) + '" data-yp="' + (top + pad) + '"' : '') + '>' +
      '<text class="t-cap" x="33" y="15" text-anchor="middle">车头</text><text class="t-cap" x="' + f1(cab + bw) + '" y="15" text-anchor="end">车尾 · 车门</text>' +
      '<rect x="8" y="' + (top + 9) + '" width="50" height="' + f1(bh - 18) + '" rx="11" class="c-cab"/>' +
      '<rect x="14" y="' + (top + 20) + '" width="13" height="' + f1(bh - 40) + '" rx="4" class="c-glass"/>' +
      '<rect x="58" y="' + f1(top + bh / 2 - 5) + '" width="' + (cab - 58) + '" height="10" class="c-hitch"/>' +
      '<rect x="' + cab + '" y="' + top + '" width="' + f1(bw) + '" height="' + f1(bh) + '" rx="7" class="c-body"/>' +
      '<line class="c-door" x1="' + f1(cab + bw) + '" y1="' + (top + 9) + '" x2="' + f1(cab + bw) + '" y2="' + f1(top + bh - 9) + '" stroke-dasharray="' + f1(bh / 2 - 13) + ' 8"/>';
    /* a ruler in feet under the floor */
    s += '<text class="t-axis" x="' + (cab - 6) + '" y="' + f1(top + bh + 17) + '" text-anchor="end">距车头</text>';
    for (var ft = 10; ft * 12 <= lp.len; ft += 10) {
      s += '<line class="t-tick" x1="' + f1(X(ft * 12)) + '" y1="' + f1(top + bh) + '" x2="' + f1(X(ft * 12)) + '" y2="' + f1(top + bh + 5) + '"/>' +
        '<text class="t-axis" x="' + f1(X(ft * 12)) + '" y="' + f1(top + bh + 17) + '">' + ft + ' 尺</text>';
    }
    s += '<g class="cells">';
    lp.slots.forEach(function (e) {
      s += '<g' + (e.state === 'reserved' ? ' data-tip="预留板位：不开放申请"' : ' data-tip="空位：还能放 1 块标准板（48×40 in）"') + '><rect x="' + f1(X(e.x) + 1.5) + '" y="' + f1(Y(e.y) + 1.5) + '" width="' + f1(e.l * k - 3) +
        '" height="' + f1(e.w * k - 3) + '" rx="4" ' + fillOf(e) + (e.state === 'free' ? ' stroke-dasharray="3 3"' : '') + '/>' +
        (e.state === 'reserved' ? '<text class="tl res" x="' + f1(X(e.x) + e.l * k / 2) + '" y="' + f1(Y(e.y) + e.w * k / 2 + 4) + '">' + (TS.I18N && TS.I18N.lang === 'en' ? 'Rsv' : '预留') + '</text>' : '') + '</g>';
    });
    var sel = opt.drag && V.sel && V.sel.ctx === opt.drag ? V.sel : null, place = {};
    E.lineOrder(lp).forEach(function (g, i) { place[g.cargo.id] = i; });
    lp.groups.forEach(function (g) {
      var off = opt.dim && opt.dim(g.cargo), drag = !!opt.drag && !g.proposed;
      s += '<g class="cg' + (off ? ' off' : '') + '" data-cargo="' + esc(g.cargo.id) + '" data-tip="' + esc(tipFor(g, role, drag)) + '"' +
        (drag ? ' data-drag="1" data-gi="' + place[g.cargo.id] + '" data-gx0="' + f1(g.x0) + '" data-gx1="' + f1(g.x1) + '" data-label="' + esc(TS.CO[g.cargo.owner].name + ' · ' + g.cargo.pallets + ' 板 → ' + TS.LOCS[g.cargo.to].code) + '"' : '') + '>';
      g.items.forEach(function (it) {
        var co = coCls(it.owner), pcls = it.state === 'proposed' ? ' p-' + co : '', sub = it.levels > 1 ? '叠×' + it.levels : (PT_MARK[it.ptype] || '');
        var x = X(it.out ? Math.min(it.x, lp.len + 150 - it.l) : it.x) + (it.out ? 22 : 0), y = Y(it.y), w = it.l * k, h = it.w * k;
        var on = sel && (V.loadLine ? sel.cargo === it.cargo : sel.key === it.key);
        s += '<g class="pl' + (on ? ' sel' : '') + (it.bad ? ' blk' : '') + '"' + (drag ? ' data-p="' + esc(it.key) + '"' : '') + '>' +
          '<rect x="' + f1(x + 1) + '" y="' + f1(y + 1) + '" width="' + f1(w - 2) + '" height="' + f1(h - 2) + '" rx="4" ' + fillOf(it) + (it.out ? ' stroke="var(--err)" stroke-width="2"' : '') + '/>' +
          '<text class="tl' + pcls + '" x="' + f1(x + w / 2) + '" y="' + f1(y + (sub ? h / 2 - 1 : h / 2 + 4)) + '">' + TS.LOCS[it.to].code + '</text>' +
          (sub ? '<text class="tl sub' + pcls + '" x="' + f1(x + w / 2) + '" y="' + f1(y + h / 2 + 11) + '">' + sub + '</text>' : '') + '</g>';
      });
      s += '</g>';
    });
    s += '</g>';
    if (outs.length) s += '<text class="t-over" x="' + f1(cab + bw + 22) + '" y="15">装不下</text>';
    return s + '</svg>';
  };

  /* The same plan as boxes, seen from the driver's side: real footprints, real heights, two levels where stacked. */
  U.trailer3d = function (lp, opt) {
    opt = opt || {};
    var role = S.role(), kx = 0.86, dx = 0.34, dy = 0.23, kz = 0.5, ox = 92, Wd = lp.wid, Hz = lp.hgt, N = lp.len;
    var oy = 26 + Hz * kz + Wd * dy, W = ox + N * kx + Wd * dx + 16, H = oy + 36;
    function pt(x, d, z) { return [ox + x * kx + d * dx, oy - z * kz - d * dy]; }       // d: distance from the near side
    function P(x, d, z) { var q = pt(x, d, z); return f1(q[0]) + ',' + f1(q[1]); }
    function poly(pts, attr) { return '<polygon points="' + pts.join(' ') + '" ' + attr + '/>'; }
    var byId = {}, boxes = lp.items.filter(function (it) { return !it.out; }), T = 0.3;
    lp.groups.forEach(function (g) { byId[g.cargo.id] = g; });
    /* does a hide behind b, seen from the near side at the doors? */
    function before(a, b) { return (a.x + a.l <= b.x + T || a.y + a.w <= b.y + T) && !(b.x + b.l <= a.x + T || b.y + b.w <= a.y + T); }
    /* far boxes first, so nearer ones cover them */
    function farFirst() {
      var done = [], state = boxes.map(function () { return 0; });
      function visit(i) {
        if (state[i]) return;
        state[i] = 1;
        boxes.forEach(function (o, j) { if (j !== i && before(o, boxes[i])) visit(j); });
        done.push(boxes[i]);
      }
      boxes.map(function (it, i) { return i; }).sort(function (i, j) { return (boxes[i].y - boxes[j].y) || (boxes[i].x - boxes[j].x); }).forEach(visit);
      return done;
    }
    function faceOpen(it) { return !boxes.some(function (o) { return o !== it && o.y >= it.y + it.w - T && o.x < it.x + it.l - 8 && o.x + o.l > it.x + 8; }); }

    var s = '<svg class="trailer-svg" style="max-width:' + Math.round(W * 1.3) + 'px" viewBox="0 0 ' + f1(W) + ' ' + f1(H) + '" role="img" aria-label="车厢立体示意图：已占 ' +
      E.pos(lp.used) + ' 个板位，共 ' + lp.cap + ' 个">' +
      '<text class="t-cap" x="44" y="' + f1(oy - 72) + '" text-anchor="middle">车头</text><text class="t-cap" x="' + f1(W - 6) + '" y="15" text-anchor="end">车尾 · 车门</text>' +
      '<rect x="12" y="' + f1(oy - 64) + '" width="64" height="68" rx="10" class="c-cab"/><rect x="19" y="' + f1(oy - 56) + '" width="26" height="24" rx="4" class="c-glass"/>' +
      '<rect x="12" y="' + f1(oy + 2) + '" width="' + f1(ox + N * kx - 12) + '" height="6" class="c-hitch"/>' +
      [30, 66, ox + N * kx - 104, ox + N * kx - 62].map(function (x) { return '<circle cx="' + f1(x) + '" cy="' + f1(oy + 14) + '" r="10" class="c-wheel"/><circle cx="' + f1(x) + '" cy="' + f1(oy + 14) + '" r="4" class="c-hub"/>'; }).join('') +
      poly([P(0, 0, 0), P(N, 0, 0), P(N, Wd, 0), P(0, Wd, 0)], 'class="b3-floor"') +
      poly([P(0, Wd, 0), P(N, Wd, 0), P(N, Wd, Hz), P(0, Wd, Hz)], 'class="b3-wall"') +
      poly([P(0, 0, 0), P(0, Wd, 0), P(0, Wd, Hz), P(0, 0, Hz)], 'class="b3-nose"') + '<g class="cells">';

    lp.slots.forEach(function (e) {
      var x0 = e.x + 2, x1 = e.x + e.l - 2, d0 = Wd - e.y - e.w + 2, d1 = Wd - e.y - 2, flat = [P(x0, d0, 0), P(x1, d0, 0), P(x1, d1, 0), P(x0, d1, 0)];
      s += e.state === 'reserved' ? '<g data-tip="预留板位：不开放申请">' + poly(flat, 'fill="url(#hx-res)" class="b3-res"') + '</g>' : poly(flat, 'class="b3-free"');
    });
    farFirst().forEach(function (it) {
      var g = byId[it.cargo], co = coCls(it.owner), prop = it.state === 'proposed', kc = prop ? 'b3p' : 'b3', off = opt.dim && opt.dim(g.cargo);
      var x0 = it.x + 1.5, x1 = it.x + it.l - 1.5, d0 = Wd - it.y - it.w + 1.5, d1 = Wd - it.y - 1.5, z = Math.min(it.h * it.levels, Hz);
      s += '<g class="cg' + (off ? ' off' : '') + '" data-cargo="' + esc(it.cargo) + '" data-tip="' + esc(tipFor(g, role, false)) + '">' +
        poly([P(x1, d0, 0), P(x1, d1, 0), P(x1, d1, z), P(x1, d0, z)], 'class="' + kc + ' side ' + co + '"') +
        poly([P(x0, d0, z), P(x1, d0, z), P(x1, d1, z), P(x0, d1, z)], 'class="' + kc + ' top ' + co + '"') +
        poly([P(x0, d0, 0), P(x1, d0, 0), P(x1, d0, z), P(x0, d0, z)], (prop ? 'fill="url(#hx-' + co + ')" ' : '') + 'class="' + kc + ' front ' + co + '"');
      if (it.levels > 1) {
        var a = pt(x0, d0, z / 2), b = pt(x1, d0, z / 2), c = pt(x1, d1, z / 2);
        s += '<polyline class="b3-seam" points="' + f1(a[0]) + ',' + f1(a[1]) + ' ' + f1(b[0]) + ',' + f1(b[1]) + ' ' + f1(c[0]) + ',' + f1(c[1]) + '"/>';
      }
      var code = TS.LOCS[it.to].code, m;
      if (faceOpen(it)) { m = pt((x0 + x1) / 2, d0, z / 2); s += '<text class="tl b3t' + (prop ? ' p-' + co : '') + '" x="' + f1(m[0]) + '" y="' + f1(m[1] + 3.5) + '">' + code + '</text>'; }
      else { m = pt((x0 + x1) / 2, (d0 + d1) / 2, z); s += '<text class="tl b3t top' + (prop ? ' p-' + co : '') + '" x="' + f1(m[0]) + '" y="' + f1(m[1] + 3) + '">' + code + '</text>'; }
      s += '</g>';
    });
    var e0 = pt(0, 0, Hz), e1 = pt(N, 0, Hz);
    s += '</g><polyline class="b3-frame" points="' + [P(N, 0, 0), P(N, 0, Hz), P(N, Wd, Hz)].join(' ') + '"/>' +
      '<line class="b3-frame" stroke-dasharray="5 5" x1="' + f1(e0[0]) + '" y1="' + f1(e0[1]) + '" x2="' + f1(e1[0]) + '" y2="' + f1(e1[1]) + '"/>';
    return s + '</svg>';
  };

  /* drawing + legend + the numbers it stands for + the basis of the estimate.
     opt.drag: see U.trailer; opt.dim; opt.noBasis; opt.noBlockNote */
  U.loadPanel = function (trip, lp, opt) {
    opt = opt || {};
    function ls(k, v, unit, cls) { return '<div class="ls ' + (cls || '') + '"><span>' + k + '</span><b class="num">' + v + '</b><small>' + unit + '</small></div>'; }
    var hasProp = lp.proposedPos > 0;
    var html = '<div class="trailer-box">' + U.loadTools(lp, opt) + (V.view3d ? U.trailer3d(lp, opt) : U.trailer(lp, opt)) + '<div class="legend">' +
      (lp.byOwner.AGS.positions ? '<span><i class="l-ags"></i>AGS</span>' : '') + (lp.byOwner.SPX.positions ? '<span><i class="l-spx"></i>SpeedX</span>' : '') +
      (hasProp ? '<span><i class="l-prop"></i>要加的货</span>' : '') + (lp.reserve ? '<span><i class="l-res"></i>预留</span>' : '') +
      (lp.slots.length > lp.reserve ? '<span><i class="l-free"></i>空位</span>' : '') +
      '</div>';
    var tight = opt.drag && lp.hand ? E.closedUp(trip, lp) : null;
    if (tight) html += '<div class="note ok">' + ic('spark') + '<div>把空隙靠紧，还能多放 ' + tight.gain + ' 板。</div>' + U.btn('靠紧', 'load-close', { ctx: opt.drag }, 'small') + '</div>';
    html += '<div class="loadstats">' +
      (lp.overflow ? ls('装不下', E.pos(lp.overflow), '板超出', 'bad') : ls((hasProp ? '加入后还能放' : '预计还能放') + '<em class="est">估算</em>' + (opt.noBasis ? '' : U.q(TS.RULES.text(E.veh(trip)))), lp.free, '板', lp.free ? 'good' : '')) +
      (hasProp ? ls('要加的货', E.pos(lp.proposedPos), '板位', 'hot') : ls('已装', E.pos(lp.usedConfirmed), '/ ' + lp.cap + ' 板位' + (lp.reserve ? ' · 预留 ' + lp.reserve : ''))) +
      ls('重量', E.num(lp.weight), '/ ' + E.num(lp.maxLbs) + ' lbs', lp.overweight ? 'bad' : '') + '</div>';
    if (lp.overflow) html += '<div class="note err">' + ic('alert') + '<div><b>装不下。</b>减少板数，或换更大的车。</div></div>';
    if (lp.overweight) html += '<div class="note err">' + ic('alert') + '<div><b>超重。</b>限重 ' + E.num(lp.maxLbs) + ' lbs。</div></div>';
    var own = lp.blocks.filter(function (b) { return !b.blocked.proposed && !b.by.proposed; });
    if (own.length && !opt.noBlockNote) {
      html += '<div class="note warn">' + ic('alert') + '<div>到 ' + esc(E.locLabel(own[0].blocked.cargo.to)) + ' 卸货时，会被送 ' + TS.LOCS[own[0].by.cargo.to].code + ' 的货挡住。</div></div>';
    }
    var late = lp.stuck.filter(function (b) { return !b.blocked.proposed && !b.by.proposed; });
    if (late.length && !opt.noBlockNote) {
      html += '<div class="note warn">' + ic('alert') + '<div>到 ' + esc(E.locLabel(late[0].blocked.cargo.from)) + ' 装车时，送 ' + TS.LOCS[late[0].blocked.cargo.to].code + ' 的货进不去：外面已经有先装的货。</div></div>';
    }
    if (lp.stackDenied.length) html += '<div class="note">' + ic('info') + '<div>' + lp.stackDenied.length + ' 批货叠两层会超高，已按单层计算。</div></div>';
    return html + '</div>';
  };
  /* the bar above the drawing: what can be done by hand (see 66-load.js), and the two views */
  U.loadTools = function (lp, opt) {
    var ctx = opt.drag, h = V.hist[ctx] || { undo: [], redo: [] }, c = ' data-ctx="' + esc(ctx) + '"', html = '';
    function tool(act, icon, label, off, cls) {
      return '<button type="button" class="ltool ' + (cls || '') + '" data-act="' + act + '"' + c + (off ? ' disabled' : '') + ' title="' + label + '" aria-label="' + label + '">' + ic(icon) + '<span>' + label + '</span></button>';
    }
    function way(v, label) { var on = V.loadLine === (v === '1'); return '<button type="button" data-act="load-way" data-v="' + v + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + label + '</button>'; }
    if (ctx && !V.view3d) {
      html = '<span class="seg sm" role="group" aria-label="拖动单块还是整批">' + way('0', '单块') + way('1', '整批') + '</span>' +
        tool('load-turn', 'turn', '转向') + tool('load-undo', 'undo', '撤销', !h.undo.length, 'ico') + tool('load-redo', 'redo', '重做', !h.redo.length, 'ico') +
        (lp.hand || lp.manual ? tool('order-auto', 'spark', '智能排列') : '') +
        (lp.blocks.length || lp.stuck.length ? '<span class="lhint warn">' + ic('alert') + '有货会被挡住</span>' : lp.hand || lp.manual ? '' : '<span class="lhint">按住一块板拖动</span>');
    }
    if (opt.toggle) html += '<span class="end">' + U.viewToggle() + '</span>';
    return html ? '<div class="loadtools">' + html + '</div>' : '';
  };
  U.viewToggle = function () {
    return '<span class="seg" role="group" aria-label="车厢视图"><button type="button" data-act="view3d" data-v="0" class="' + (V.view3d ? '' : 'on') + '">' + ic('grid') + ' 平面</button>' +
      '<button type="button" data-act="view3d" data-v="1" class="' + (V.view3d ? 'on' : '') + '">' + ic('cube') + ' 立体</button></span>';
  };

  /* ----------------------------------------------------------- route map */
  /* A coarse outline of the lower 48 states and the big lakes, only to give the dots a place to stand. [lat, lon] */
  var USA = [[48.4, -124.7], [46.2, -124.0], [43.0, -124.4], [40.4, -124.4], [38.0, -123.0], [36.6, -121.9], [34.5, -120.5], [34.0, -118.5], [32.5, -117.1],
    [32.7, -114.7], [31.3, -111.0], [31.3, -108.2], [31.8, -106.5], [29.6, -104.4], [29.0, -103.1], [29.8, -101.4], [27.5, -99.5], [25.9, -97.2],
    [27.8, -97.1], [29.3, -94.8], [29.7, -93.8], [29.5, -92.0], [29.1, -90.2], [29.0, -89.2], [30.3, -88.4], [30.4, -87.2], [30.1, -85.7], [29.7, -85.0], [30.0, -84.0],
    [29.1, -83.0], [27.8, -82.8], [26.5, -82.1], [25.2, -81.1], [25.3, -80.3], [26.7, -80.0], [28.5, -80.5], [30.3, -81.4], [32.0, -80.9], [33.0, -79.4], [33.9, -78.0],
    [34.7, -76.5], [35.2, -75.5], [36.9, -76.0], [38.0, -75.2], [38.9, -75.0], [39.5, -74.2], [40.5, -74.0], [40.6, -73.6], [41.05, -71.9], [41.3, -72.0], [41.5, -71.3],
    [41.6, -70.0], [42.05, -70.2], [42.3, -71.0], [43.6, -70.2], [44.3, -68.3], [44.8, -66.95], [47.2, -68.0], [47.4, -69.0], [46.4, -70.0], [45.3, -71.0], [45.0, -71.5],
    [45.0, -74.7], [44.2, -76.2], [43.5, -76.3], [43.3, -77.6], [43.3, -79.0], [42.9, -78.9], [42.5, -79.5], [41.5, -81.7], [41.7, -83.5], [42.3, -83.1], [43.0, -82.4],
    [44.0, -83.0], [43.7, -83.9], [45.0, -83.4], [45.8, -84.7], [46.5, -84.4], [46.5, -87.4], [47.4, -87.9], [46.8, -90.0], [46.7, -92.1], [48.0, -89.6], [48.6, -93.4],
    [49.4, -95.15], [49.0, -97.2], [49.0, -104.0], [49.0, -111.0], [49.0, -116.0], [49.0, -123.3]];
  var LAKES = [
    /* Lake Michigan */
    [[41.62, -87.25], [41.70, -87.52], [41.88, -87.61], [42.10, -87.72], [42.50, -87.80], [43.04, -87.88], [43.40, -87.86], [43.75, -87.70], [44.15, -87.55], [44.60, -87.40],
     [44.90, -87.20], [45.30, -86.95], [45.75, -86.90], [45.95, -86.25], [46.05, -85.50], [45.85, -84.75], [45.75, -84.95], [45.37, -85.00], [45.20, -85.40], [45.00, -85.65],
     [44.75, -86.10], [44.25, -86.32], [43.95, -86.46], [43.65, -86.53], [43.23, -86.33], [42.78, -86.21], [42.40, -86.28], [42.10, -86.48], [41.80, -86.75], [41.72, -86.90]]
  ];
  var STATES = [['WA', 47.4, -120.5], ['OR', 43.9, -120.6], ['CA', 37.2, -119.5], ['NV', 39.3, -116.9], ['ID', 44.2, -114.5], ['MT', 47.0, -109.6], ['WY', 43.0, -107.5],
    ['UT', 39.3, -111.7], ['AZ', 34.3, -111.7], ['CO', 39.0, -105.5], ['NM', 34.4, -106.1], ['ND', 47.4, -100.5], ['SD', 44.4, -100.2], ['NE', 41.5, -99.8], ['KS', 38.5, -98.4],
    ['OK', 35.6, -97.5], ['TX', 31.5, -99.3], ['MN', 46.3, -94.3], ['IA', 42.0, -93.5], ['MO', 38.4, -92.5], ['AR', 34.9, -92.4], ['LA', 31.0, -92.0], ['WI', 44.6, -89.9],
    ['IL', 40.0, -89.2], ['IN', 39.9, -86.3], ['MI', 43.6, -84.7], ['OH', 40.3, -82.8], ['KY', 37.5, -85.3], ['TN', 35.8, -86.4], ['MS', 32.7, -89.7], ['AL', 32.8, -86.8],
    ['GA', 32.7, -83.4], ['FL', 28.6, -81.8], ['SC', 33.9, -80.9], ['NC', 35.5, -79.4], ['VA', 37.5, -78.8], ['WV', 38.6, -80.6], ['PA', 40.9, -77.8], ['NY', 42.9, -75.5], ['ME', 45.3, -69.2]];

  function ownersAt(cargo, s) {
    var o = { AGS: 0, SPX: 0 };
    if (s.kind === 'via') return o;
    cargo.forEach(function (c) { if ((s.kind === 'pickup' ? c.from : c.to) === s.loc) o[c.owner] += c.pallets; });
    return o;
  }
  /* a stop's mark: a square where freight goes on, a circle where it comes off, a diamond for a step on the way;
     filled with the colour of whoever's freight it is, split in two when both companies load or unload there */
  function shape(x, y, kind, o, r) {
    var a = o.AGS > 0, b = o.SPX > 0, fill = a && !b ? 'var(--ags)' : b && !a ? 'var(--spx)' : a && b ? 'var(--ags)' : 'var(--idle)', s = '';
    if (kind === 'via') {
      return '<rect class="m-via" x="' + (x - r + 2) + '" y="' + (y - r + 2) + '" width="' + (2 * r - 4) + '" height="' + (2 * r - 4) + '" rx="3" transform="rotate(45 ' + x + ' ' + y + ')"/>';
    }
    if (kind === 'pickup') {
      s += '<rect x="' + (x - r) + '" y="' + (y - r) + '" width="' + 2 * r + '" height="' + 2 * r + '" rx="6" fill="' + fill + '"/>';
      if (a && b) s += '<path d="M' + x + ' ' + (y - r) + 'h' + (r - 6) + 'a6 6 0 0 1 6 6v' + (2 * r - 12) + 'a6 6 0 0 1 -6 6h-' + (r - 6) + 'z" fill="var(--spx)"/>';
      s += '<rect class="m-ring" x="' + (x - r) + '" y="' + (y - r) + '" width="' + 2 * r + '" height="' + 2 * r + '" rx="6"/>';
    } else {
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>';
      if (a && b) s += '<path d="M' + x + ' ' + (y - r) + 'a' + r + ' ' + r + ' 0 0 1 0 ' + 2 * r + 'z" fill="var(--spx)"/>';
      s += '<circle class="m-ring" cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
    }
    return s;
  }

  /* A sketch of the route, not a map service: stations at their real bearings, straight legs with estimated miles.
     The two docks of a station share one mark; the strip underneath shows them apart.
     opt.stops: a proposed route to draw instead; opt.extra: cargo being tried out; opt.truck: show where the truck is. */
  U.map = function (trip, opt) {
    opt = opt || {};
    var stops = opt.stops || trip.stops, W = 560, H = 330;
    var cargo = E.cargoOf(trip).concat(opt.extra || []);
    function isNew(s) { return !!opt.stops && !trip.stops.some(function (t) { return t.loc === s.loc && t.kind === s.kind; }); }
    function fx(n) { return n.toFixed(1); }

    var nodes = [], nodeOf = [], hubs = {};
    stops.forEach(function (s, i) {
      var l = TS.LOCS[s.loc], n;
      if (l.type === 'wh') {
        n = hubs[l.hub];
        if (!n) {
          var wa = TS.LOCS['WH_AGS_' + l.hub], wb = TS.LOCS['WH_SPX_' + l.hub];
          n = hubs[l.hub] = { hub: l.hub, lat: (wa.lat + wb.lat) / 2, lon: (wa.lon + wb.lon) / 2, items: [] };
          nodes.push(n);
        }
      } else { n = { lat: l.lat, lon: l.lon, items: [], loc: l }; nodes.push(n); }
      n.items.push({ s: s, n: i + 1 }); nodeOf[i] = n;
    });
    var lats = nodes.map(function (n) { return n.lat; }), lons = nodes.map(function (n) { return n.lon; });
    var cLat = (Math.min.apply(null, lats) + Math.max.apply(null, lats)) / 2, cLon = (Math.min.apply(null, lons) + Math.max.apply(null, lons)) / 2;
    var k = Math.cos(cLat * Math.PI / 180);
    var sx = Math.max((Math.max.apply(null, lons) - Math.min.apply(null, lons)) * k, 1.5), sy = Math.max(Math.max.apply(null, lats) - Math.min.apply(null, lats), 1.1);
    var sc = Math.min((W - 200) / sx, (H - 150) / sy);
    function px(lat, lon) { return [W / 2 + (lon - cLon) * k * sc, H / 2 - (lat - cLat) * sc]; }
    nodes.forEach(function (n) { var p = px(n.lat, n.lon); n.x = p[0]; n.y = p[1]; });
    function near(x, y, d) { return nodes.some(function (n) { return Math.hypot(n.x - x, n.y - y) < d; }); }
    function pts(list) { return list.map(function (q) { var p = px(q[0], q[1]); return fx(p[0]) + ',' + fx(p[1]); }).join(' '); }

    var hubList = nodes.filter(function (n) { return n.hub; }), insetH = hubList.length ? 108 : 0;
    var s = '<svg viewBox="0 0 ' + W + ' ' + (H + insetH) + '" role="img" aria-label="路线示意图：' + esc(stops.map(function (x) { return E.locLabel(x.loc); }).join(' 到 ')) + '">' +
      '<defs><clipPath id="mclip"><rect width="' + W + '" height="' + H + '" rx="10"/></clipPath></defs><g clip-path="url(#mclip)">' +
      '<rect class="m-bg" width="' + W + '" height="' + H + '"/><polygon class="m-land" points="' + pts(USA) + '"/>';
    LAKES.forEach(function (lake) { s += '<polygon class="m-lake" points="' + pts(lake) + '"/>'; });
    STATES.forEach(function (st) {
      var p = px(st[1], st[2]);
      if (p[0] > 20 && p[0] < W - 20 && p[1] > 16 && p[1] < H - 8 && !near(p[0], p[1], 52)) s += '<text class="m-state" x="' + p[0].toFixed(0) + '" y="' + p[1].toFixed(0) + '">' + st[0] + '</text>';
    });
    /* the other stations, faint, so the route has a setting */
    var others = TS.STATIONS.map(function (id) { return TS.LOCS[id]; }).concat(TS.BRANCH_ORDER.filter(function (h) { return !hubs[h]; }).map(function (h) {
      var wa = TS.LOCS['WH_AGS_' + h], wb = TS.LOCS['WH_SPX_' + h];
      return { id: 'HUB_' + h, code: h, lat: (wa.lat + wb.lat) / 2, lon: (wa.lon + wb.lon) / 2, isHub: true };
    }));
    var placed = [];
    others.forEach(function (l) {
      if (stops.some(function (x) { return x.loc === l.id; })) return;
      var p = px(l.lat, l.lon);
      if (p[0] < 16 || p[0] > W - 16 || p[1] < 14 || p[1] > H - 22 || near(p[0], p[1], 44)) return;
      if (placed.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < 26; })) return;
      placed.push(p);
      s += (l.isHub ? '<rect class="m-other" x="' + fx(p[0] - 3.5) + '" y="' + fx(p[1] - 3.5) + '" width="7" height="7" rx="2"/>' : '<circle class="m-other" cx="' + fx(p[0]) + '" cy="' + fx(p[1]) + '" r="3"/>') +
        '<text class="m-other-t" x="' + fx(p[0]) + '" y="' + fx(p[1] + 13) + '">' + l.code + '</text>';
    });

    /* legs between the marks */
    for (var i = 1; i < stops.length; i++) {
      var a = nodeOf[i - 1], b = nodeOf[i];
      if (a === b) continue;
      var fresh = isNew(stops[i]) || isNew(stops[i - 1]);
      var ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      var mi = E.miles(stops[i - 1].loc, stops[i].loc);
      if (fresh) s += '<line class="m-glow" x1="' + fx(a.x) + '" y1="' + fx(a.y) + '" x2="' + fx(b.x) + '" y2="' + fx(b.y) + '"/>';
      s += '<line class="m-route' + (fresh ? ' new' : '') + '" x1="' + fx(a.x) + '" y1="' + fx(a.y) + '" x2="' + fx(b.x) + '" y2="' + fx(b.y) + '"/>' +
        '<polygon class="m-arrow' + (fresh ? ' new' : '') + '" points="-6,-5 6,0 -6,5" transform="translate(' + fx(mx) + ',' + fx(my) + ') rotate(' + (ang * 180 / Math.PI).toFixed(1) + ')"/>';
      if (Math.hypot(b.x - a.x, b.y - a.y) > 56) {
        var up = Math.cos(ang) >= 0 ? 1 : -1;
        s += '<text class="m-leg" x="' + fx(mx + Math.sin(ang) * 15 * up) + '" y="' + fx(my - Math.cos(ang) * 15 * up + 4) + '">' + E.num(mi) + ' mi</text>';
      }
    }

    /* the truck, when it is on the road */
    var truck = '';
    if (opt.truck && trip.exec && trip.exec.phase !== 'end' && (trip.status === 'transit' || trip.status === 'loading')) {
      var ex = trip.exec, to = nodeOf[ex.i], from = nodeOf[Math.max(0, ex.i - 1)], f = 1;
      if (ex.phase === 'enroute' && ex.i > 0 && from !== to) {
        var prev = stops[ex.i - 1], dep = prev.act && prev.act.depart != null ? prev.act.depart : prev.depart;
        f = Math.max(0.12, Math.min(0.88, (S.now() - dep) / Math.max(1, stops[ex.i].arrive + (trip.delayMin || 0) - dep)));
      }
      var tx = from.x + (to.x - from.x) * f, ty = from.y + (to.y - from.y) * f;
      if (ex.phase === 'at' || ex.i === 0 || from === to) { tx = to.x + 26; ty = to.y - 20; }
      truck = '<g data-tip="车辆当前位置（按时间估算）"><circle class="m-truck" cx="' + fx(tx) + '" cy="' + fx(ty) + '" r="13"/>' +
        '<g transform="translate(' + fx(tx - 8) + ',' + fx(ty - 8) + ') scale(.67)" fill="none" stroke="var(--red)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + TS.iconInner('truck') + '</g></g>';
    }

    /* the marks */
    nodes.forEach(function (n, i) {
      var o = { AGS: 0, SPX: 0 }, vy = 0, kind = n.items[0].s.kind;
      n.items.forEach(function (it) { var q = ownersAt(cargo, it.s); o.AGS += q.AGS; o.SPX += q.SPX; });
      [nodes[i - 1], nodes[i + 1]].forEach(function (m) { if (m) vy += (m.y - n.y) / Math.max(1, Math.hypot(m.x - n.x, m.y - n.y)); });
      var above = vy > 0.15, r = 11, fresh = !n.hub && isNew(n.items[0].s), x = +fx(n.x), y = +fx(n.y);
      var bits = [];
      if (o.AGS) bits.push('AGS ' + o.AGS);
      if (o.SPX) bits.push('SpeedX ' + o.SPX);
      var label = n.hub ? n.hub + ' 站' : n.loc.name, sub;
      if (kind === 'via') sub = '途经' + (n.items[0].s.note ? ' · ' + esc(n.items[0].s.note) : '');
      else if (n.hub) sub = (n.items.length > 1 ? n.items.length + ' 个' + (kind === 'pickup' ? '提货点' : '卸货点') : esc(E.locLabel(n.items[0].s.loc))) + (bits.length ? ' · ' + (kind === 'pickup' ? '装 ' : '卸 ') + bits.join(' + ') : '');
      else sub = bits.length ? '卸 ' + bits.join(' + ') + ' 板' : n.loc.city;
      if (fresh) s += '<circle class="m-halo" cx="' + x + '" cy="' + y + '" r="19"/><circle class="m-new" cx="' + x + '" cy="' + y + '" r="17"/>';
      s += shape(x, y, kind, o, r) +
        '<text class="m-num' + (kind === 'via' ? ' via' : '') + '" x="' + x + '" y="' + (y + 4) + '"' + (n.items.length > 1 ? ' style="font-size:9.5px"' : '') + '>' + n.items.map(function (it) { return it.n; }).join('·') + '</text>' +
        '<text class="m-name" x="' + x + '" y="' + fx(above ? n.y - r - 21 : n.y + r + 17) + '">' + esc(label) + (fresh ? '（拟新增）' : '') + '</text>' +
        '<text class="m-sub" x="' + x + '" y="' + fx(above ? n.y - r - 8 : n.y + r + 30) + '">' + sub + '</text>';
    });
    s += truck + '</g>';

    /* each station the truck uses, enlarged: its two docks, which of them are on the route and in what order */
    var iw = Math.min(200, (W - 10 * (hubList.length - 1)) / Math.max(1, hubList.length));
    hubList.forEach(function (n, j) {
      var ix = j * (iw + 10), iy = H + 10, ih = insetH - 12, whs = ['WH_AGS_' + n.hub, 'WH_SPX_' + n.hub], xs = [ix + iw * 0.25, ix + iw * 0.75], cy = iy + 52;
      var its = whs.map(function (w) { return n.items.filter(function (it) { return it.s.loc === w; })[0] || null; });
      var bothIn = its[0] && its[1], anyNew = its.some(function (it) { return it && isNew(it.s); });
      s += '<rect class="m-inset" x="' + fx(ix + 0.5) + '" y="' + iy + '" width="' + fx(iw - 1) + '" height="' + ih + '" rx="10"/>' +
        '<text class="m-inset-t" x="' + fx(ix + 12) + '" y="' + (iy + 18) + '">' + n.hub + ' 站内 · 两个仓相距 ' + E.miles(whs[0], whs[1]) + ' mi</text>' +
        '<line x1="' + fx(xs[0] + 13) + '" y1="' + cy + '" x2="' + fx(xs[1] - 13) + '" y2="' + cy + '" stroke="' + (bothIn || anyNew ? 'var(--ink)' : 'var(--line-strong)') + '" stroke-width="' + (bothIn ? 2.5 : 1.5) + '"' + (anyNew || !bothIn ? ' stroke-dasharray="5 4"' : '') + '/>' +
        '<text class="m-inset-n soft" x="' + fx(ix + iw / 2) + '" y="' + (cy - 8) + '">约 ' + E.legMin(whs[0], whs[1]) + ' 分</text>';
      if (bothIn) s += '<polygon points="-5,-4 5,0 -5,4" fill="var(--ink)" transform="translate(' + fx(ix + iw / 2) + ',' + cy + ') rotate(' + (its[0].n < its[1].n ? 0 : 180) + ')"/>';
      whs.forEach(function (w, q) {
        var it = its[q], x = +fx(xs[q]);
        if (it) {
          if (isNew(it.s)) s += '<rect class="m-halo" x="' + (x - 17) + '" y="' + (cy - 17) + '" width="34" height="34" rx="10"/><rect class="m-new" x="' + (x - 15) + '" y="' + (cy - 15) + '" width="30" height="30" rx="8"/>';
          s += shape(x, cy, it.s.kind, ownersAt(cargo, it.s), 10) + '<text class="m-num" x="' + x + '" y="' + (cy + 4) + '">' + it.n + '</text>';
        } else s += '<rect class="m-idle" x="' + (x - 8) + '" y="' + (cy - 8) + '" width="16" height="16" rx="4"/>';
        s += '<text class="m-inset-n' + (it ? '' : ' off') + '" x="' + x + '" y="' + (cy + 28) + '">' + (q ? 'SpeedX 仓' : 'AGS 仓') + (it ? (isNew(it.s) ? '（拟新增）' : '') : ' · 不停') + '</text>';
      });
    });
    return '<div class="map">' + s + '</svg></div>';
  };
  U.mapLegend = function (hasNew, hasVia) {
    return '<div class="legend"><span><i class="l-sq"></i>提货点</span><span><i class="l-ci"></i>卸货点</span>' + (hasVia ? '<span><i class="l-via"></i>途经</span>' : '') +
      '<span><i class="l-ags"></i>AGS 的货</span><span><i class="l-spx"></i>SpeedX 的货</span>' +
      '<span><i class="l-line"></i>计划路线</span>' + (hasNew ? '<span><i class="l-dash"></i>拟新增</span>' : '') + '<span class="faint">示意图，里程为估算</span></div>';
  };
  /* Directions in Google Maps for a list of stops. Only ever used as a link the person clicks; it carries the cities
     of the stops and nothing else. */
  U.navUrl = function (stops) {
    function q(s) { return encodeURIComponent(TS.LOCS[s.loc].city); }
    var url = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + q(stops[0]) + '&destination=' + q(stops[stops.length - 1]);
    var mid = stops.slice(1, -1).map(q);
    return mid.length ? url + '&waypoints=' + mid.join('%7C') : url;
  };
  U.navLink = function (stops, label, cls) {
    if (!stops || stops.length < 2) return '';
    return '<a class="btn ' + (cls || 'small') + '" href="' + U.navUrl(stops) + '" target="_blank" rel="noopener noreferrer" data-tip="在新窗口打开 Google 地图导航（需要联网，只会带上这几站的城市名）">' +
      ic('route') + esc(label || '在 Google 地图中导航') + ic('link', 'ext') + '</a>';
  };

  /* --------------------------------------------------------- stops, flow */
  var KIND = { pickup: '提货', drop: '卸货', via: '途经' };
  U.stops = function (trip, opt) {
    opt = opt || {};
    var stops = opt.stops || trip.stops, day = E.tripDay(trip), cargo = E.cargoOf(trip).concat(opt.extra || []);
    var live = !opt.stops && ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0, ex = trip.exec || {}, delay = trip.delayMin || 0;
    var html = '<ol class="stops">', lastPick = -1;
    stops.forEach(function (s, i) { if (s.kind === 'pickup') lastPick = i; });
    stops.forEach(function (s, i) {
      var l = TS.LOCS[s.loc], fresh = !!opt.stops && !trip.stops.some(function (t) { return t.loc === s.loc && t.kind === s.kind; });
      var o = ownersAt(cargo, s), cls = s.kind === 'via' ? 'via' : o.AGS && o.SPX ? 'both' : o.AGS ? 'ags' : o.SPX ? 'spx' : '';
      var act = s.act || {}, gone = act.depart != null, here = live && ex.i === i && ex.phase === 'at';
      if (i > 0) {
        var rests = E.rests(stops[i - 1].loc, s.loc);
        html += '<li class="leg' + (i === lastPick + 1 ? ' go' : '') + '"><i class="lg">Leg ' + i + '</i>' + (i === lastPick + 1 ? '<b>发车 ' + E.tRel(stops[i - 1].depart, day) + '</b> · ' : '') +
          E.num(E.miles(stops[i - 1].loc, s.loc)) + ' mi · 约 ' + E.dur(E.legMin(stops[i - 1].loc, s.loc)) + (rests ? '（含 ' + rests + ' 次休息）' : '') + '</li>';
      }
      var chips = '';
      ['AGS', 'SPX'].forEach(function (co) { if (o[co]) chips += U.co(co, o[co] + ' 板'); });
      var time, small = '';
      if (s.kind === 'pickup') time = E.tRel(s.arrive, day) + '–' + E.hm(s.depart);
      else time = '预计 ' + E.tRel(s.arrive + (live && act.arrive == null ? delay : 0), day);
      if (live && s.kind !== 'pickup' && delay && act.arrive == null) small = '<small class="late">原定 ' + E.tRel(s.arrive, day) + '，晚 ' + delay + ' 分钟</small>';
      if (act.arrive != null) {
        var lateBy = act.arrive - s.arrive;
        small = '<small class="' + (lateBy > 10 ? 'late' : 'okk') + '">实际 ' + E.tRel(act.arrive, day) + ' 到' + (gone ? ' · ' + E.hm(act.depart) + (s.kind === 'pickup' ? ' 离开' : s.kind === 'via' ? ' 离开' : ' 卸完') : '') + '</small>';
      }
      var tags = (fresh ? '<span class="tag sun">拟新增</span>' : s.added ? '<span class="tag">加停' + (s.by ? ' · ' + TS.CO[s.by].name : '') + '</span>' : '') + (here ? '<span class="tag accent">' + ic('truck') + '车辆在此</span>' : '');
      html += '<li class="stop' + (fresh ? ' new' : '') + (here ? ' now' : '') + '"><span class="n ' + (s.kind === 'pickup' ? 'pick ' : '') + cls + (gone ? ' past' : '') + '">' + (gone ? ic('check') : (i + 1)) + '</span>' +
        '<div><h4><span class="kind">' + KIND[s.kind] + '</span>' + esc(l.name) + tags + '</h4>' +
        '<div class="sub">' + esc(l.city) + (s.kind === 'via' && s.note ? ' · ' + esc(s.note) : '') + '</div>' + (chips ? '<div class="load">' + (s.kind === 'pickup' ? '装' : '卸') + chips + '</div>' : '') + '</div>' +
        '<div class="time"><b>' + time + '</b>' + small + '</div>' + (opt.after ? opt.after(s, i) : '') + '</li>';
    });
    return html + '</ol>';
  };

  /* the whole route on one line: where, when, what goes on and off */
  U.strip = function (trip) {
    var day = E.tripDay(trip), cargo = E.cargoOf(trip), ex = trip.exec || {}, delay = trip.delayMin || 0;
    var live = ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0;
    return '<ol class="strip">' + trip.stops.map(function (s, i) {
      var act = s.act || {}, gone = act.depart != null || trip.status === 'done', here = live && ex.i === i && ex.phase === 'at', o = ownersAt(cargo, s), what = '';
      ['AGS', 'SPX'].forEach(function (co) { if (o[co]) what += '<span class="co ' + TS.CO[co].cls + '">' + TS.CO[co].name + ' ' + (s.kind === 'pickup' ? '+' : '−') + o[co] + '</span>'; });
      return '<li class="' + (gone ? 'done' : here ? 'now' : '') + '"><span class="pt">' + (gone ? ic('check') : here ? ic('truck') : (i + 1)) + '</span><b>' + TS.LOCS[s.loc].code + '</b>' +
        '<small>' + E.tRel((act.arrive != null ? act.arrive : s.arrive + (live && s.kind !== 'pickup' ? delay : 0)), day) + '</small><span class="wh2">' + (what || KIND[s.kind]) + '</span></li>';
    }).join('') + '</ol>';
  };

  U.flow = function (trip) {
    var idx = TS.FLOW.indexOf(trip.status), off = trip.status === 'canceled';
    var skipped = {};
    if (idx > 2 && !(trip.share && trip.share.publishedAt != null)) skipped.open = 1;
    if (idx > 3 && !S.reqsOf(trip.id).length) skipped.pending = 1;
    return '<ol class="flow' + (off ? ' off' : '') + '" aria-label="车次状态">' + TS.FLOW.map(function (kk, i) {
      var cls = off ? 'todo' : i < idx || (trip.status === 'done' && i === idx) ? (skipped[kk] ? 'skip' : 'done') : i === idx ? 'now' : 'todo';
      return '<li class="' + cls + '"' + (cls === 'skip' ? ' data-tip="这趟车没有经过这一步"' : '') + '><span class="d">' + (cls === 'done' ? ic('check') : cls === 'skip' ? '–' : (i + 1)) + '</span>' + TS.STATUS[kk].label + '</li>';
    }).join('') + '</ol>';
  };

  /* "下一步由谁处理" as one line. btn: html for the action the viewer can take. When it is somebody else's move, the
     demo offers to look at the trip as that party */
  U.next = function (trip, btn) {
    var n = S.nextStep(trip);
    if (!n) return '<div class="next calm">' + ic(trip.status === 'canceled' ? 'x' : 'okc') + '<div class="who"><b>' + (trip.status === 'canceled' ? '这趟车已取消' : '这趟车已处理完') + '</b></div></div>';
    var r = S.seatOf(n), mine = S.mine(n), due = '', k = r.kind;
    if (n.due != null) { var d = E.due(n.due, S.now()), late = d.late && !n.wait; due = '<small class="' + (late ? 'late' : '') + '">' + (late ? d.text : '截止 ' + E.dt(n.due)) + '</small>'; }
    var to = k === 'wh' || k === 'driver' ? r.home : S.canSee(n.role, trip, n.branch || null) ? '#/trip/' + trip.id : '';
    return '<div class="next' + (mine ? ' mine' : '') + '">' + U.av(r, 'sm') + '<div class="who"><b>' + (mine ? '轮到你' : '等 ' + r.label) + '</b><span>' + esc(n.text) + '</span>' + due + '</div>' +
      '<div class="end">' + (btn || '') + (mine ? '' : U.btn(asLabel(r), 'seat', { role: n.role, branch: n.branch || '', to: to }, 'small' + (across(r) ? '' : ' ghost'), 'swap')) + '</div></div>';
  };
  /* the other company's office is the one people ask about: "what do they see?" */
  function across(r) { var me = S.role(); return me.kind === 'ops' && r.kind === 'ops' && r.co !== me.co; }
  function asLabel(r) { return across(r) ? '看 ' + TS.CO[r.co].name + ' 看到的页面' : '切到 ' + r.label; }
  /* the same thing, small, for a card */
  U.nextLine = function (trip, canApply) {
    var n = S.nextStep(trip);
    if (!n) return '<div class="card-next idle">' + ic(trip.status === 'canceled' ? 'x' : 'okc') + '<span>' + (trip.status === 'canceled' ? '已取消' : '已处理完') + '</span></div>';
    var r = S.seatOf(n), mine = S.mine(n);
    if (canApply && !mine) return '<div class="card-next can">' + ic('send') + '<span class="txt"><b>可以申请搭车</b></span></div>';
    return '<div class="card-next' + (mine ? ' mine' : '') + '">' + U.av(r, 'xs') + '<span class="txt"><b>' + (mine ? '轮到你' : '等 ' + r.label) + '</b> ' + esc(n.text) + '</span></div>';
  };

  /* ------------------------------------------------- verdict of a request */
  U.verdict = function (ev) {
    var L = E.LEVELS[ev.level];
    return '<div class="verdict ' + ev.level + '"><div class="v">' + ic(L.icon) + L.label + '</div><p>' + esc(ev.summary) + '</p></div>';
  };
  U.reasons = function (ev, onlyIssues) {
    var icon = { ok: 'check', review: 'alert', no: 'x' };
    var list = ev.reasons.filter(function (r) { return !onlyIssues || r.lv !== 'ok'; });
    return '<div class="reasons">' + list.map(function (r) {
      return '<div class="reason ' + r.lv + '">' + ic(icon[r.lv]) + '<b>' + r.title + '</b><span>' + esc(r.text) + '</span></div>';
    }).join('') + '</div>';
  };
  U.impact = function (ev) {
    var p = ev.plan, t = [];
    if (p.addPickup) t.push('<span class="tag accent">' + ic('plus') + '加 1 个提货点</span>');
    if (p.addDrop) t.push('<span class="tag accent">' + ic('plus') + '加 1 个送货点</span>');
    if (p.departNow !== p.departWas) t.push('<span class="tag">' + ic('clock') + '发车 ' + E.hm(p.departWas) + ' → ' + E.hm(p.departNow) + '</span>');
    t.push('<span class="tag">' + ic('pin') + '预计 ' + E.dt(p.etaDest) + ' 到 ' + TS.LOCS[ev.cargo.to].code + '</span>');
    if (p.addMiles) t.push('<span class="tag">' + ic('route') + '全程 +' + p.addMiles + ' mi</span>');
    return '<div class="impact">' + t.join('') + '</div>';
  };

  /* ---------------------------------------------------------------- tasks */
  var TASK_ICON = { complete_draft: 'edit', publish: 'share', approve_request: 'inbox', revise_request: 'edit', wh_stage: 'box', wh_load: 'truck', wh_receive: 'wh', driver_ack: 'route',
                    handle_exception: 'alert', issue_bill: 'file', confirm_bill: 'file', settle_bill: 'dollar', cw_push: 'upload' };
  U.taskIcon = function (t) { return TASK_ICON[t.type] || 'clip'; };
  U.taskActs = function (t) {
    var b = U.btn;
    switch (t.type) {
      case 'complete_draft': return b('去完善', 'go', { to: '#/edit/' + t.trip }, 'small primary');
      case 'publish': return b('发布空位', 'publish-open', { trip: t.trip }, 'small primary', 'share') + b('不共享，直接确认', 'confirm-trip', { trip: t.trip }, 'small');
      case 'approve_request':
        var q = S.req(t.data.req);
        return q && q.status === 'pending' && E.evaluate(S.trip(q.trip), S.reqInput(q), { now: S.now() }).level === 'ok'
          ? b('接受', 'req-accept', { req: q.id }, 'small primary', 'check') + b('看装载图', 'go', { to: '#/trip/' + t.trip + '?f=share' }, 'small')
          : b('去审批', 'go', { to: '#/trip/' + t.trip + '?f=share' }, 'small primary', 'inbox');
      case 'revise_request': return b('修改申请', 'go', { to: '#/trip/' + t.trip + '/apply' }, 'small primary', 'edit');
      case 'wh_stage': return b('确认已备货', 'wh-stage', { task: t.id }, 'small primary', 'check');
      case 'wh_load': return b('确认已装车', 'wh-load-open', { task: t.id }, 'small primary', 'check');
      case 'wh_receive': return b('确认已收货', 'wh-recv-open', { task: t.id }, 'small primary', 'check');
      case 'driver_ack': return b('确认行程', 'driver-ack', { task: t.id }, 'small primary', 'check');
      case 'handle_exception': return b('标记已处理', 'exc-open', { trip: t.trip, exc: t.data.exc }, 'small primary', 'check');
      case 'issue_bill': return b('核对并出账', 'go', { to: '#/trip/' + t.trip + '?f=money' }, 'small primary', 'file');
      case 'confirm_bill': return b('确认账单', 'bill-confirm', { trip: t.trip }, 'small primary', 'check');
      case 'settle_bill': return b('标记已结算', 'bill-settle', { trip: t.trip }, 'small primary', 'check');
      case 'cw_push': return b('去推送', 'go', { to: '#/cw/' + t.trip }, 'small primary', 'upload');
    }
    return '';
  };
  /* opt.trip: name the trip; opt.nudge: offer a reminder on somebody else's task */
  U.task = function (t, opt) {
    opt = opt || {};
    var r = S.seatOf(t), done = t.status === 'done', mine = !done && S.mine(t);
    var m = '<span>' + U.av(r, 'xs') + r.label + ' · ' + esc(r.person) + '</span>';
    if (done) m += '<span>完成于 ' + E.dt(t.doneAt) + (t.doneBy ? ' · ' + esc(t.doneBy) : '') + '</span>';
    else { var d = E.due(t.due, S.now()); m += '<span>截止 ' + E.dt(t.due) + '</span><span class="' + (d.late ? 'late' : '') + '">' + d.text + '</span>'; }
    if (opt.trip) { var trip = S.trip(t.trip); m += '<span><a href="#/trip/' + t.trip + '">' + t.trip + ' · ' + esc(E.lane(trip)) + '</a></span>'; }
    if (!done && t.nudges) m += '<span class="nudged">' + ic('bell') + '已提醒 ' + t.nudges + ' 次</span>';
    var acts = mine ? U.taskActs(t) : (!done && opt.nudge ? U.btn('提醒一下', 'nudge', { task: t.id }, 'small ghost', 'bell') : '');
    return '<div class="task' + (mine ? ' mine' : '') + (done ? ' done' : '') + '"><span class="state">' + ic(done ? 'check' : U.taskIcon(t)) + '</span><div>' +
      '<div class="t">' + esc(t.title) + (mine ? '<span class="you">轮到你</span>' : '') + '</div><div class="m">' + m + '</div>' + (acts ? '<div class="a">' + acts + '</div>' : '') + '</div></div>';
  };

  /* ------------------------------------------------------ dialogs, toasts */
  U.layer = function () { return document.getElementById('layer'); };
  U.modal = function (o) {
    U.layer().innerHTML = '<div class="scrim dark" data-act="layer-close" data-self="1"><div class="modal' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '">' +
      '<div class="modal-h"><h2>' + (o.icon ? '<span class="tile-ic">' + ic(o.icon) + '</span>' : '') + esc(o.title) + '</h2><button type="button" class="hbtn x" data-act="layer-close" aria-label="关闭">' + ic('x') + '</button></div>' +
      '<div class="modal-b">' + o.body + '</div><div class="modal-f">' + (o.foot || U.btn('关闭', 'layer-close')) + '</div></div></div>';
    var first = U.layer().querySelector('[autofocus], .modal-b input:not([type=checkbox]):not([type=radio]), .modal-b textarea, .modal-b select');
    if (first) { try { first.focus(); } catch (e) { /* not focusable */ } }
  };
  U.closeLayer = function () {
    var l = U.layer(), b = document.querySelectorAll('.hbtn.on, .mebtn.on, .btn.menu.on');
    if (l) l.innerHTML = '';
    for (var i = 0; i < b.length; i++) b[i].classList.remove('on');
  };
  /* a small menu under the button that opened it; on a phone it comes up from the bottom edge instead (app.css) */
  U.pop = function (el, cls, html) {
    var was = el.classList.contains('on'), r = el.getBoundingClientRect();
    U.closeLayer();
    if (was) return;
    U.layer().innerHTML = '<div class="scrim pops" data-act="layer-close" data-self="1"><div class="pop ' + cls + '" role="dialog" aria-label="' + esc(el.getAttribute('aria-label') || el.textContent || '') + '" style="top:' + Math.round(r.bottom + 8) +
      'px;right:' + Math.max(8, Math.round(document.documentElement.clientWidth - r.right)) + 'px">' + html + '</div></div>';
    el.classList.add('on');
  };
  U.val = function (id) { var el = document.getElementById(id); return el ? (el.type === 'checkbox' ? el.checked : el.value) : null; };

  U.toast = function (text, o) {
    o = o || {};
    var box = document.getElementById('toasts'), el = document.createElement('div');
    el.className = 'toast' + (o.tone === 'warn' ? ' warn' : '');
    var d = '';
    if (o.btn) Object.keys(o.btn.data || {}).forEach(function (k) { d += ' data-' + k + '="' + esc(o.btn.data[k]) + '"'; });
    el.innerHTML = ic(o.tone === 'warn' ? 'alert' : 'okc') + '<span>' + esc(text) + '</span>' + (o.btn ? '<button type="button" data-act="' + o.btn.act + '"' + d + '>' + esc(o.btn.label) + '</button>' : '');
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, o.btn ? 9000 : 5000);
  };
  /* after a step that hands the trip to someone else: offer to look at it as them. who: { role, branch } or "role@branch" */
  U.handoff = function (text, who, to) {
    if (typeof who === 'string') { var p = who.split('@'); who = { role: p[0], branch: p[1] || null }; }
    var r = S.seatOf(who);
    U.toast(text, { btn: { label: asLabel(r), act: 'seat', data: { role: who.role, branch: who.branch || '', to: to || '' } } });
  };
})(typeof window !== 'undefined' ? window : globalThis);
