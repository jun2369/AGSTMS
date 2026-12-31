/* The load editor: picking up a pallet on the floor plan, putting it somewhere else, turning it, and going back again.
   It works on a saved trip ("trip:T-1042") and on the trip form ("form"). Where a pallet can stand and what still fits
   beside it comes from the engine (E.landing, E.loadPlan); this file only follows the pointer and keeps undo and redo.

   Two ways to work, switched in the bar above the drawing: one pallet at a time, or a whole line of freight, which
   changes the loading order and packs the rows again. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  var KEEP = 60;                                                       // steps of undo

  function tripOf(ctx) { return ctx === 'form' ? P.formTrip() : S.trip(String(ctx).split(':')[1]); }
  function histOf(ctx) { return V.hist[ctx] || (V.hist[ctx] = { undo: [], redo: [] }); }
  function warn(text) { U.toast(text, { tone: 'warn' }); }
  function write(ctx, plan) {
    if (ctx === 'form') { P.formArrange(plan); return true; }
    var r = S.arrange(ctx.split(':')[1], plan);
    if (!r.ok) warn(r.why);
    return r.ok;
  }
  /* keep a new arrangement. What it leads to (room left, freight in the way) is on the page, so nothing pops up */
  function change(ctx, plan) {
    var trip = tripOf(ctx), was = E.arrangement(trip), before = E.loadPlan(trip), h = histOf(ctx);
    if (E.picture(before) === E.picture(E.loadPlan(E.arranged(trip, plan)))) { TS.app.render(); return false; }
    if (!write(ctx, plan)) { TS.app.render(); return false; }
    h.undo.push(was);
    if (h.undo.length > KEEP) h.undo.shift();
    h.redo = [];
    TS.app.render();
    return true;
  }
  function step(ctx, from, to) {
    var h = histOf(ctx), plan = h[from].pop();
    if (!plan) return;
    var was = E.arrangement(tripOf(ctx));
    if (write(ctx, plan)) h[to].push(was); else h[from].push(plan);
    TS.app.render();
  }
  function ctxOf(el) { return el.getAttribute('data-ctx'); }

  A['load-way'] = function (el) { V.loadLine = el.getAttribute('data-v') === '1'; TS.app.render(); };
  A['load-undo'] = function (el) { step(ctxOf(el), 'undo', 'redo'); };
  A['load-redo'] = function (el) { step(ctxOf(el), 'redo', 'undo'); };
  A['load-close'] = function (el) { var c = E.closedUp(tripOf(ctxOf(el))); if (c) change(ctxOf(el), c.arrangement); };
  A['order-auto'] = function (el) {
    var ctx = ctxOf(el), plan = E.arrangement(tripOf(ctx));
    plan.layout = null; plan.manualOrder = false;
    plan.order.sort(function (a, b) { return a.charCodeAt(0) - b.charCodeAt(0) || Number(a.slice(1)) - Number(b.slice(1)); });      // as the lines were entered
    V.sel = null;
    if (!change(ctx, plan)) write(ctx, plan);
    TS.app.render();
  };
  function turn(ctx) {
    var sel = V.sel, trip = tripOf(ctx);
    if (!sel || sel.ctx !== ctx || !trip || !trip.cargo.some(function (c) { return c.id === sel.cargo; })) { warn('先点一块板，再转向。'); return; }
    var plan = V.loadLine ? E.turnedLine(trip, sel.cargo) : E.turned(trip, sel.key);
    if (!plan) { warn(V.loadLine ? '转过来就装不下了。' : '这里转不开，先腾出一点位置。'); return; }
    change(ctx, plan);
  }
  A['load-turn'] = function (el) { turn(ctxOf(el)); };

  /* ------------------------------------------------------------ the pointer */
  var NS = 'http://www.w3.org/2000/svg', d = null;                     // d: the drag going on, null when there is none
  function closest(t, sel) { return t && t.closest ? t.closest(sel) : null; }
  function attr(el, k) { return Number(el.getAttribute(k)); }
  function make(name, a, into) {
    var el = document.createElementNS(NS, name);
    Object.keys(a).forEach(function (k) { el.setAttribute(k, a[k]); });
    if (into) into.appendChild(el);
    return el;
  }
  function drop(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }
  /* the pointer on the trailer floor, in inches from the nose and from the far wall */
  function floorAt(p) {
    var r = d.svg.getBoundingClientRect(), z = attr(d.svg, 'data-vw') / Math.max(1, r.width), k = attr(d.svg, 'data-k');
    return { x: ((p.x - r.left) * z - attr(d.svg, 'data-x0')) / k, y: ((p.y - r.top) * z - attr(d.svg, 'data-yp')) / k };
  }
  function sx(x) { return attr(d.svg, 'data-x0') + x * attr(d.svg, 'data-k'); }
  function sy(y) { return attr(d.svg, 'data-yp') + y * attr(d.svg, 'data-k'); }
  function put(rect, x, y, l, w) {
    var k = attr(d.svg, 'data-k');
    rect.setAttribute('x', sx(x) + 1); rect.setAttribute('y', sy(y) + 1);
    rect.setAttribute('width', l * k - 2); rect.setAttribute('height', w * k - 2);
  }
  function begin() {
    d.on = true;
    document.body.classList.add('is-dragging');
    d.tag = document.createElement('div');
    d.tag.className = 'dragtag';
    document.body.appendChild(d.tag);
    if (d.line) {
      d.cg.classList.add('dragging');
      d.tag.textContent = d.cg.getAttribute('data-label') || '';
      d.mark = make('line', { 'class': 'dropmark', y1: attr(d.svg, 'data-y0') + 3, y2: attr(d.svg, 'data-y0') + attr(d.svg, 'data-bh') - 3 }, d.svg);
      return;
    }
    d.trip = tripOf(d.ctx); d.lp = E.loadPlan(d.trip);
    d.me = d.lp.items.filter(function (it) { return it.key === d.key; })[0];
    if (!d.me) { P.drag.up(null); return; }
    V.sel = { ctx: d.ctx, key: d.key, cargo: d.id };
    d.r = d.me.r; d.l = d.me.l; d.w = d.me.w;
    /* it is held where it was taken; a pallet standing outside the doors is drawn off its place, so take that one by its middle */
    var at = floorAt(d.from);
    d.gx = d.me.out ? d.l / 2 : at.x - d.me.x; d.gy = d.me.out ? d.w / 2 : at.y - d.me.y;
    d.pl.classList.add('pl-up');
    var cells = d.svg.querySelector('.cells') || d.svg;
    d.land = make('rect', { 'class': 'pl-land', rx: 4 }, cells);
    d.ghost = make('g', { 'class': 'pl-hand ' + (d.me.owner === 'AGS' ? 'ags' : 'spx') }, cells);
    d.gr = make('rect', { rx: 4 }, d.ghost);
    d.gt = make('text', { 'class': 'tl' }, d.ghost);
    d.gt.textContent = TS.LOCS[d.me.to].code;
  }
  function follow() {
    d.raf = 0;
    if (!d || !d.on) return;
    d.tag.style.left = Math.min(d.at.x + 14, document.documentElement.clientWidth - d.tag.offsetWidth - 6) + 'px';
    d.tag.style.top = (d.at.y + (d.touch ? -46 : 16)) + 'px';
    var f = floorAt(d.at);
    if (d.line) {
      var g = gapAt(f.x), x = sx(g.at);
      d.idx = g.idx;
      d.mark.setAttribute('x1', x); d.mark.setAttribute('x2', x);
      return;
    }
    var px = f.x - d.gx, py = f.y - d.gy, off = f.x < -30 || f.x > d.lp.len + 30 || f.y < -45 || f.y > d.lp.wid + 45;
    put(d.gr, px, py, d.l, d.w);
    d.gt.setAttribute('x', sx(px + d.l / 2)); d.gt.setAttribute('y', sy(py + d.w / 2) + 4);
    var to = off ? null : E.landing(d.lp, d.key, px, py, d.r), sig = to ? [to.x, to.y, to.r, to.swap].join() : 'none';
    if (sig === d.sig) return;
    d.sig = sig; d.to = to;
    d.land.setAttribute('visibility', to ? 'visible' : 'hidden');
    d.land.setAttribute('class', 'pl-land' + (to && to.swap ? ' swap' : ''));
    if (!to) { d.tag.textContent = '放不下，松手回到原处'; return; }
    put(d.land, to.x, to.y, to.l, to.w);
    d.plan = E.moved(d.trip, d.lp, d.key, to);
    var np = E.loadPlan(E.arranged(d.trip, d.plan));
    d.tag.textContent = (to.swap ? '和这块交换' : '放这里') + ' · ' + (np.overflow ? '装不下' : '还能放 ' + np.free + ' 板');
  }
  /* between which lines the pointer is, for moving a whole line */
  function gapAt(x) {
    var rest = [], gs = d.svg.querySelectorAll('.cg[data-drag]');
    for (var i = 0; i < gs.length; i++) if (gs[i] !== d.cg) rest.push({ a: attr(gs[i], 'data-gx0'), b: attr(gs[i], 'data-gx1'), gi: attr(gs[i], 'data-gi') });
    rest.sort(function (p, q) { return p.gi - q.gi; });
    var idx = 0;
    rest.forEach(function (g) { if (x > (g.a + g.b) / 2) idx++; });
    return { idx: idx, at: !rest.length ? 0 : idx === 0 ? rest[0].a : rest[idx - 1].b };
  }

  function picked(o) { return !!V.sel && V.sel.ctx === o.ctx && (V.loadLine ? V.sel.cargo === o.id : V.sel.key === o.key); }

  P.drag = {
    held: function () { return !!d; },
    on: function () { return !!(d && d.on); },
    down: function (ev) {
      if (ev.button || d) return;
      var pl = closest(ev.target, '.pl[data-p]'), svg = closest(ev.target, 'svg[data-ctx]');
      if (!svg) return;
      if (!pl) { if (V.sel) { V.sel = null; mark(svg); } return; }
      var cg = closest(pl, '.cg');
      d = { pl: pl, cg: cg, svg: svg, ctx: svg.getAttribute('data-ctx'), key: pl.getAttribute('data-p'), id: cg.getAttribute('data-cargo'), line: V.loadLine, pid: ev.pointerId,
            touch: ev.pointerType === 'touch', from: { x: ev.clientX, y: ev.clientY }, at: { x: ev.clientX, y: ev.clientY }, on: false, idx: null, to: null, sig: '', raf: 0 };
    },
    move: function (ev) {
      if (!d || ev.pointerId !== d.pid) return;
      if (!d.on) {
        var dx = Math.abs(ev.clientX - d.from.x), dy = Math.abs(ev.clientY - d.from.y);
        if (dx + dy < 6) return;
        /* a finger going up or down over the drawing scrolls the page, unless the pallet under it was picked first */
        if (d.touch && dy > dx && !picked(d)) { d = null; return; }
        begin();
        if (!d) return;
      }
      ev.preventDefault();
      d.at = { x: ev.clientX, y: ev.clientY };
      if (!d.raf) d.raf = root.requestAnimationFrame(follow);
    },
    /* ev: where it was let go, null to call the drag off */
    up: function (ev, any) {
      if (!d || (any && any.pointerId !== d.pid)) return;
      if (ev && d.on) { d.at = { x: ev.clientX, y: ev.clientY }; follow(); }
      var o = d;
      d = null;
      if (o.raf) root.cancelAnimationFrame(o.raf);
      document.body.classList.remove('is-dragging');
      [o.mark, o.tag, o.land, o.ghost].forEach(drop);
      o.pl.classList.remove('pl-up'); o.cg.classList.remove('dragging');
      if (!ev) return;
      if (!o.on) {                                                        // a tap: pick this pallet, or let it go again
        V.sel = picked(o) ? null : { ctx: o.ctx, key: o.key, cargo: o.id };
        mark(o.svg);
        return;
      }
      try {
        if (!o.line) { if (o.to) change(o.ctx, o.plan); else TS.app.render(); return; }
        if (o.idx == null) return;
        var trip = tripOf(o.ctx), r = E.reorder(trip, o.id, o.idx);
        if (!r.ok) { warn(r.why); return; }
        if (!r.same) change(o.ctx, E.reordered(trip, r.order));
      } catch (e) {
        if (root.console) console.error(e);
        warn('这一步没有完成，请再试一次。');
      }
    },
    /* R turns, Ctrl+Z goes back, Ctrl+Y forward again; true when the key meant something here */
    key: function (ev) {
      var svg = document.querySelector('#app svg[data-ctx]'), k = String(ev.key || '').toLowerCase(), ctrl = ev.ctrlKey || ev.metaKey;
      if (!svg || ev.altKey) return false;
      var ctx = svg.getAttribute('data-ctx');
      if (ctrl && (k === 'z' || k === 'y')) {
        if (d) return true;
        if (k === 'y' || ev.shiftKey) step(ctx, 'redo', 'undo'); else step(ctx, 'undo', 'redo');
        return true;
      }
      if (ctrl || k !== 'r') return false;
      if (d && d.on && !d.line) {                                         // in the hand: turned about the point it is held by
        var gx = d.gx, l = d.l;
        d.gx = d.gy; d.gy = gx; d.l = d.w; d.w = l; d.r = !d.r; d.sig = '';
        follow();
        return true;
      }
      if (d || !V.sel || V.sel.ctx !== ctx) return false;
      turn(ctx);
      return true;
    }
  };
  /* show which pallet is picked without painting the whole page again */
  function mark(svg) {
    var all = svg.querySelectorAll('.pl[data-p]'), sel = V.sel, ctx = svg.getAttribute('data-ctx');
    for (var i = 0; i < all.length; i++) {
      var on = !!sel && sel.ctx === ctx && (V.loadLine ? closest(all[i], '.cg').getAttribute('data-cargo') === sel.cargo : all[i].getAttribute('data-p') === sel.key);
      all[i].classList.toggle('sel', on);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
