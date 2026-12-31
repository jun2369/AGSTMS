/* The rules engine: every number the mockup shows about space, route, time and money comes from here, so the
   picture of the trailer and the figures beside it can never disagree. Pure functions, no DOM, no storage.

   Time is minutes from 00:00 today (ORD local). Day 0 is today, 1440 is tomorrow 00:00, negatives are the past. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E = {};
  var R = TS.RULES;

  /* ------------------------------------------------------------------ time */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var WK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  E.at = function (day, h, m) { return day * 1440 + h * 60 + (m || 0); };
  E.dayOf = function (min) { return Math.floor(min / 1440); };
  E.hm = function (min) { var m = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  E.realDate = function (day) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + day); return d; };
  E.md = function (day) { var d = E.realDate(day); return (d.getMonth() + 1) + '/' + d.getDate(); };
  E.dayName = function (day) {
    return day === 0 ? '今天' : day === 1 ? '明天' : day === 2 ? '后天' : day === -1 ? '昨天' : day === -2 ? '前天' : E.md(day);
  };
  E.dateFull = function (day) { var d = E.realDate(day); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WK[d.getDay()]; };
  E.dt = function (min) { return E.dayName(E.dayOf(min)) + ' ' + E.hm(min); };
  /* a time shown beside a trip: the day is only spelled out when it differs from the trip's own day */
  E.tRel = function (min, refDay) {
    var d = E.dayOf(min);
    return d === refDay ? E.hm(min) : (d - refDay === 1 ? '次日 ' : E.dayName(d) + ' ') + E.hm(min);
  };
  E.dur = function (m) {
    m = Math.abs(Math.round(m));
    var h = Math.floor(m / 60), r = m % 60;
    if (h >= 24) { var d = Math.floor(h / 24), hh = h % 24 + (r >= 30 ? 1 : 0); return d + ' 天' + (hh ? ' ' + hh + ' 小时' : ''); }
    return h ? (h + ' 小时' + (r ? ' ' + r + ' 分' : '')) : (r + ' 分钟');
  };
  E.due = function (min, now) {
    var d = min - now;
    return d >= 0 ? { late: false, text: '还剩 ' + E.dur(d) } : { late: true, text: '已超时 ' + E.dur(d) };
  };
  E.usd = function (n) {
    if (n == null || isNaN(n)) return '—';
    return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  E.num = function (n) { return Number(n || 0).toLocaleString('en-US'); };

  /* -------------------------------------------------------- distance, time */
  var milesCache = {};
  /* road miles, estimated: great-circle distance x 1.15 */
  E.miles = function (a, b) {
    if (a === b) return 0;
    var k = a < b ? a + '|' + b : b + '|' + a;
    if (milesCache[k] != null) return milesCache[k];
    var A = TS.LOCS[a], B = TS.LOCS[b], rad = Math.PI / 180;
    var dLat = (B.lat - A.lat) * rad, dLon = (B.lon - A.lon) * rad;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(A.lat * rad) * Math.cos(B.lat * rad) * Math.pow(Math.sin(dLon / 2), 2);
    return (milesCache[k] = Math.max(1, Math.round(3958.8 * 2 * Math.asin(Math.sqrt(h)) * 1.15)));
  };
  /* minutes on the road, rounded to 5: 24 mph inside a station's area, 58 mph on the highway, and a 10 hour rest after
     every 11 hours at the wheel, so a lane across the country takes days, not hours */
  E.rests = function (a, b) {
    var mi = E.miles(a, b);
    return mi < 20 ? 0 : Math.max(0, Math.floor((mi / R.roadMph * 60 - 1) / (R.driveHours * 60)));
  };
  E.legMin = function (a, b) {
    var mi = E.miles(a, b);
    if (!mi) return 0;
    if (mi < 20) return Math.max(5, Math.round(mi / R.localMph * 60 / 5) * 5);
    return Math.round((mi / R.roadMph * 60 + E.rests(a, b) * R.restHours * 60) / 5) * 5;
  };
  /* arrival and departure of every stop, from the first arrival and each stop's dwell */
  E.schedule = function (stops, startAt) {
    var t = startAt, prev = null;
    return stops.map(function (s) {
      var o = Object.assign({}, s);
      if (prev) t += E.legMin(prev.loc, o.loc);
      o.arrive = t; t += o.dwell; o.depart = t;
      prev = o;
      return o;
    });
  };
  E.routeMiles = function (stops) {
    var mi = 0;
    for (var i = 1; i < stops.length; i++) mi += E.miles(stops[i - 1].loc, stops[i].loc);
    return mi;
  };

  /* ------------------------------------------------------------ trip facts */
  E.veh = function (trip) { return TS.VEHICLES[trip.vehicle] || TS.VEHICLES['53']; };
  E.pickups = function (trip) { return trip.stops.filter(function (s) { return s.kind === 'pickup'; }); };
  E.drops = function (trip) { return trip.stops.filter(function (s) { return s.kind === 'drop'; }); };
  E.tripDay = function (trip) { return E.dayOf(trip.stops[0].arrive); };
  E.departAt = function (stops) {
    var t = null;
    stops.forEach(function (s) { if (s.kind === 'pickup') t = s.depart; });
    return t;
  };
  E.cargoOf = function (trip) { return trip.cargo.filter(function (c) { return c.state !== 'removed'; }); };
  E.riders = function (trip) { return E.cargoOf(trip).filter(function (c) { return c.owner !== trip.owner; }); };
  E.locLabel = function (id) { var l = TS.LOCS[id]; return l ? l.name : id; };
  E.routeText = function (trip) {
    return trip.stops.map(function (s) { return E.locLabel(s.loc); }).join(' → ');
  };
  /* station codes along a list of stops, a station named once however many docks the truck visits there */
  E.codes = function (stops) {
    var out = [];
    stops.forEach(function (s) { var c = TS.LOCS[s.loc].code; if (out[out.length - 1] !== c) out.push(c); });
    return out;
  };
  E.destText = function (trip) { return E.codes(E.drops(trip)).join(' · '); };
  E.lane = function (trip) { var c = E.codes(trip.stops); return c[0] + ' → ' + c[c.length - 1]; };
  /* how a trip concerns a station: it leaves from there, or it calls there on the way */
  E.dirFor = function (trip, branch) {
    if (TS.hubOf(trip.stops[0].loc) === branch) return 'out';
    return trip.stops.some(function (s) { return TS.hubOf(s.loc) === branch; }) ? 'in' : null;
  };

  /* ------------------------------------------------------------ the trailer */
  /* The floor is laid out with real sizes (inches): pallets stand in rows across the trailer, nose first. "Positions"
     are how people talk about it: one position is one standard 48x40 pallet on the floor. */
  E.ptype = function (c) { return TS.PALLETS[c.ptype] || TS.PALLETS.std; };
  E.palletH = function (c) { var h = Number(c.h); return h > 0 ? h : R.palletH; };
  /* may two of these stand on each other in this trailer? */
  E.canStack = function (c, veh) {
    veh = veh || TS.VEHICLES['53'];
    return !!c.stackable && !E.ptype(c).noStack && E.palletH(c) * R.stackPer <= veh.hgt;
  };
  function across(w, veh) { return Math.max(1, Math.floor((veh.wid + 0.01) / w)); }      // how many stand side by side
  function perStack(pt, veh) { return (pt.l / R.slotL) * (across(R.slotW, veh) / across(pt.w, veh)); }
  function half(n) { return Math.ceil(n * 2 - 1e-9) / 2; }
  /* floor positions a line of cargo takes, to the half position */
  E.positionsFor = function (c, veh) {
    veh = veh || TS.VEHICLES['53'];
    var p = Math.max(0, Number(c.pallets) || 0), stacks = E.canStack(c, veh) ? Math.ceil(p / R.stackPer) : p;
    return half(stacks * perStack(E.ptype(c), veh));
  };
  E.pos = function (n) { return String(Math.round(n * 2) / 2); };

  /* ---- standing pallets on the floor: rectangles { x, y, l, w } in inches, x from the nose, y across */
  var EPS = 0.01, TOL = 0.3;                       // hand-placed pallets are kept to a tenth of an inch, so edges may touch
  function r1(n) { return Math.round(n * 10) / 10; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function hits(a, b) { return a.x < b.x + b.l - TOL && b.x < a.x + a.l - TOL && a.y < b.y + b.w - TOL && b.y < a.y + a.w - TOL; }
  function behind(a, b) { return b.x >= a.x + a.l - TOL; }                                  // b stands nearer the doors than a
  function sameLane(a, b) { return Math.min(a.y + a.w, b.y + b.w) - Math.max(a.y, b.y) > 4; }
  /* the stretches across the trailer that are open all the way from x to x + l */
  function gapsAt(obs, x, l, W) {
    var out = [], y = 0;
    obs.filter(function (o) { return o.x < x + l - TOL && x < o.x + o.l - TOL; }).sort(function (a, b) { return a.y - b.y; })
      .forEach(function (o) { if (o.y - y > 1) out.push([y, o.y]); y = Math.max(y, o.y + o.w); });
    if (W - y > 1) out.push([y, W]);
    return out;
  }
  /* as many pallets of width w as such a stretch takes, evenly apart */
  function spread(gap, w) {
    var room = gap[1] - gap[0], n = Math.floor((room + TOL) / w), s = clamp((room - n * w) / (n + 1), 0, 10), ys = [];
    for (var i = 0; i < n; i++) ys.push(gap[0] + s + i * (w + s));
    return ys;
  }
  /* where a pallet of length l could begin: at the nose, or right behind another one */
  function startsOf(obs, l, L) {
    var seen = {}, out = [];
    [0].concat(obs.map(function (o) { return o.x + o.l; })).forEach(function (x) {
      var k = Math.round(x * 10);
      if (!seen[k] && x + l <= L + TOL) { seen[k] = 1; out.push(x); }
    });
    return out.sort(function (a, b) { return a - b; });
  }
  /* what still fits between pallets that somebody placed by hand, in standard pallets */
  function slotsBetween(obs, L, W) {
    var all = obs.slice(), slots = [], from = -1, hit;
    function open(x) {
      if (hit || x < from - 0.05) return;
      var ys = [];
      gapsAt(all, x, R.slotL, W).forEach(function (g) { ys = ys.concat(spread(g, R.slotW)); });
      if (ys.length) hit = { x: x, ys: ys };
    }
    for (var guard = 0; guard < 200; guard++) {
      hit = null;
      startsOf(all, R.slotL, L).forEach(open);
      if (!hit) break;
      from = hit.x;
      for (var i = 0; i < hit.ys.length; i++) { var s = { x: hit.x, y: hit.ys[i], l: R.slotL, w: R.slotW }; slots.push(s); all.push(s); }
    }
    return slots;
  }
  /* a pallet nobody placed yet, in a load that was placed by hand: the first place from the nose where it is in nobody's
     way, else the first it can be brought to, else the first where it fits */
  function seatFor(it, obs, L, W) {
    var xs = startsOf(obs, it.l, L);
    function clash(c, pass) {
      return obs.some(function (o) {
        if (!sameLane(c, o)) return false;
        var inner = behind(c, o) ? c : behind(o, c) ? o : null, outer = inner === c ? o : c;
        return !!inner && (outer.pi < inner.pi || (pass === 0 && outer.di > inner.di));
      });
    }
    for (var pass = 0; pass < 3; pass++) {
      for (var i = 0; i < xs.length; i++) {
        var gs = gapsAt(obs, xs[i], it.l, W);
        for (var g = 0; g < gs.length; g++) {
          var ys = spread(gs[g], it.w);
          for (var k = 0; k < ys.length; k++) {
            var c = { x: xs[i], y: ys[k], l: it.l, w: it.w, pi: it.pi, di: it.di };
            if (pass === 2 || !clash(c, pass)) return c;
          }
        }
      }
    }
    return null;
  }
  /* the place closest to (x, y) where a pallet of l x w can stand; it settles against its neighbours. null: none within reach */
  function closestSpot(l, w, x, y, obs, L, W, reach) {
    if (l > L + EPS || w > W + EPS) return null;
    function uniq(raw, list, max) {
      var seen = {}, out = [{ v: raw, raw: true }];
      list.forEach(function (v) { var k = Math.round(v * 10); if (!seen[k] && v >= -EPS && v <= max + EPS) { seen[k] = 1; out.push({ v: clamp(v, 0, max) }); } });
      return out;
    }
    x = clamp(x, 0, L - l); y = clamp(y, 0, W - w);
    var ax = [0, L - l], ay = [0, W - w];
    obs.forEach(function (o) { ax.push(o.x + o.l, o.x - l, o.x, o.x + o.l - l); ay.push(o.y + o.w, o.y - w, o.y, o.y + o.w - w); });
    var xs = uniq(x, ax, L - l), ys = uniq(y, ay, W - w), cands = [], i, j;
    for (i = 0; i < xs.length; i++) {
      for (j = 0; j < ys.length; j++) {
        var dx = xs[i].v - x, dy = ys[j].v - y, d = dx * dx + dy * dy;
        if (d <= reach * reach) cands.push({ x: xs[i].v, y: ys[j].v, l: l, w: w, cost: d + (xs[i].raw ? 81 : 0) + (ys[j].raw ? 81 : 0) });
      }
    }
    cands.sort(function (a, b) { return (a.cost - b.cost) || (a.x - b.x) || (a.y - b.y); });
    for (i = 0; i < cands.length; i++) {
      for (j = 0; j < obs.length; j++) if (hits(cands[i], obs[j])) break;
      if (j === obs.length) return cands[i];
    }
    return null;
  }

  /* Lay the cargo out on the trailer floor, nose first.
     Order: what is picked up first goes in first; within one pickup, what comes off last goes in first
     (or the order the planner dragged it into, when trip.manualOrder is set).
     trip.layout holds the places of pallets somebody moved or turned by hand, { "c1#0": { x, y, r } }: line and stack,
     inches, r = 1 when it stands turned by 90 degrees. Pallets without a place there are given one.
     opt.extra: lines being tried out (drawn as "proposed"); opt.stops: the route they would ride on;
     opt.layout: other places than the trip's own, null for none; opt.seq, opt.turns: pack the rows in this sequence of
     pallets, with these turned. Returns the pallets as rectangles (items), what still fits (slots) and the figures. */
  E.loadPlan = function (trip, opt) {
    opt = opt || {};
    var veh = E.veh(trip), L = veh.len, W = veh.wid;
    var stops = opt.stops || trip.stops, hand = opt.layout !== undefined ? opt.layout : trip.layout, turns = opt.turns || {};
    var pOrder = {}, dOrder = {};
    stops.forEach(function (s, i) { if (s.kind !== 'via') (s.kind === 'pickup' ? pOrder : dOrder)[s.loc] = i; });
    function pi(c) { return pOrder[c.from] != null ? pOrder[c.from] : 50; }
    function di(c) { return dOrder[c.to] != null ? dOrder[c.to] : 99; }

    var lines = E.cargoOf(trip).map(function (c, i) { return { c: c, proposed: false, seq: i }; });
    (opt.extra || []).forEach(function (c, i) { lines.push({ c: c, proposed: true, seq: 1000 + i }); });
    var manual = opt.manual != null ? opt.manual : !!trip.manualOrder;
    lines.sort(function (a, b) {
      return (pi(a.c) - pi(b.c)) || (manual ? 0 : (di(b.c) - di(a.c))) || (a.seq - b.seq);
    });

    var rows = [], items = [], groups = [], slots = [], weight = 0, cur = null, outPos = 0;
    var byOwner = { AGS: { pallets: 0, positions: 0 }, SPX: { pallets: 0, positions: 0 } };
    function share(it) { return perStack({ l: it.l, w: it.w }, veh); }              // floor positions under one stack, the way it stands
    lines.forEach(function (ln, gi) {
      var c = ln.c, pt = E.ptype(c), n = Math.max(0, Number(c.pallets) || 0), stack = E.canStack(c, veh);
      var stacks = stack ? Math.ceil(n / R.stackPer) : n, left = n, h = Math.min(E.palletH(c), veh.hgt);
      var g = { cargo: c, proposed: ln.proposed, need: 0, di: di(c), pi: pi(c), items: [], stacks: stacks,
                stackDenied: !!c.stackable && !stack, x0: null, x1: null };
      for (var k = 0; k < stacks; k++) {
        var lv = stack ? Math.min(R.stackPer, left) : 1, key = c.id + '#' + k, at = hand && !ln.proposed ? hand[key] : null, r = at ? !!at.r : !!turns[key];
        left -= lv;
        var it = { key: key, cargo: c.id, owner: c.owner, to: c.to, state: ln.proposed ? 'proposed' : 'cargo', gi: gi, pi: g.pi, di: g.di, x: 0, y: 0,
                   l: r ? pt.w : pt.l, w: r ? pt.l : pt.w, r: r, h: h, levels: lv, ptype: pt.id, out: false };
        items.push(it); g.items.push(it);
      }
      groups.push(g);
      weight += Number(c.weight) || 0;
      if (byOwner[c.owner]) byOwner[c.owner].pallets += n;
    });

    var usedLen = 0, j, s;
    if (!hand) {
      /* row by row across the trailer: a pallet joins the row while there is width left for it */
      var line = items;
      if (opt.seq) {
        var rank = {};
        opt.seq.forEach(function (k2, i2) { rank[k2] = i2; });
        line = items.map(function (it2, i2) { return { it: it2, k: rank[it2.key] != null ? rank[it2.key] : 9999 + i2 }; }).sort(function (a, b) { return a.k - b.k; }).map(function (o) { return o.it; });
      }
      line.forEach(function (it2) {
        if (!cur || cur.used + it2.w > W + EPS) { cur = { x: cur ? cur.x + cur.depth : 0, depth: 0, used: 0, items: [], slots: [] }; rows.push(cur); }
        it2.x = cur.x; cur.items.push(it2); cur.used += it2.w; cur.depth = Math.max(cur.depth, it2.l);
      });
      usedLen = cur ? cur.x + cur.depth : 0;
      items.forEach(function (it2) { it2.out = it2.x + it2.l > L + EPS; });
      /* what still fits, counted in standard pallets: beside the last pallet first, then row by row to the doors */
      var front = usedLen, sl = R.slotL, sw = R.slotW;
      if (cur && cur.x + Math.max(cur.depth, sl) <= L + EPS) {
        var beside = Math.floor((W - cur.used + EPS) / sw);
        for (j = 0; j < beside; j++) { s = { x: cur.x, y: 0, l: sl, w: sw }; cur.slots.push(s); slots.push(s); }
        if (beside) front = cur.x + Math.max(cur.depth, sl);
      }
      for (var x = front; x + sl <= L + EPS; x += sl) {
        var row = { x: x, depth: sl, used: 0, items: [], slots: [] };
        for (j = 0; j < across(sw, veh); j++) { s = { x: x, y: 0, l: sl, w: sw }; row.slots.push(s); slots.push(s); }
        rows.push(row);
      }
      /* spread each row across the width */
      rows.forEach(function (r2) {
        var all = r2.items.concat(r2.slots), total = all.reduce(function (n2, e) { return n2 + e.w; }, 0);
        var gap = clamp((W - total) / (all.length + 1), 0, 10), y = gap;
        all.forEach(function (e) { e.y = y; y += e.w + gap; });
      });
    } else {
      /* placed by hand: every pallet where it was put, as long as it fits there; the others find a place around them */
      var stand = [], loose = [], wait = 0;
      items.forEach(function (it2) {
        var a = it2.state === 'proposed' ? null : hand[it2.key];
        if (a) { it2.x = a.x; it2.y = a.y; }
        if (a && a.x >= -TOL && a.y >= -TOL && a.x + it2.l <= L + TOL && a.y + it2.w <= W + TOL && !stand.some(function (o) { return hits(it2, o); })) stand.push(it2);
        else loose.push(it2);
      });
      loose.forEach(function (it2) {
        var a = seatFor(it2, stand, L, W);
        if (a) { it2.x = a.x; it2.y = a.y; stand.push(it2); }
        else { it2.out = true; it2.x = L + 4 + Math.floor(wait / 2) * 50; it2.y = wait % 2 ? W - it2.w : 0; wait++; }
      });
      stand.forEach(function (it2) { usedLen = Math.max(usedLen, it2.x + it2.l); });
      slots = slotsBetween(stand, L, W);
    }
    items.forEach(function (it2) { if (it2.out) outPos += share(it2); });
    groups.forEach(function (g) {
      g.need = half(g.items.reduce(function (n, it2) { return n + share(it2); }, 0));
      if (byOwner[g.cargo.owner]) byOwner[g.cargo.owner].positions += g.need;
      g.items.forEach(function (it2) { g.x0 = g.x0 == null ? it2.x : Math.min(g.x0, it2.x); g.x1 = g.x1 == null ? it2.x + it2.l : Math.max(g.x1, it2.x + it2.l); });
    });

    var used = groups.reduce(function (n, g) { return n + g.need; }, 0);
    var proposedPos = groups.reduce(function (n, g) { return n + (g.proposed ? g.need : 0); }, 0);
    var freeAll = slots.length;
    var reserve = Math.max(0, Math.min((trip.share && trip.share.reserve) || 0, freeAll));
    slots.forEach(function (sl2, i) { sl2.state = i < reserve ? 'reserved' : 'free'; });

    /* blocks: freight nearer the doors that leaves later than freight deeper in. stuck: freight that is loaded later than
       freight standing between it and the doors (only possible when somebody placed the pallets) */
    var blocks = [], stuck = [], a, b;
    if (!hand) {
      for (a = 0; a < groups.length; a++) for (b = a + 1; b < groups.length; b++) if (groups[a].di < groups[b].di) blocks.push({ blocked: groups[a], by: groups[b] });
    } else {
      var seen = {}, once = function (list, tag, inn, outer) {
        inn.bad = true;
        var k = tag + inn.gi + '|' + outer.gi;
        if (!seen[k]) { seen[k] = 1; list.push({ blocked: groups[inn.gi], by: groups[outer.gi] }); }
      };
      items.forEach(function (p) {
        items.forEach(function (q) {
          if (p.out || q.out || !behind(p, q) || !sameLane(p, q)) return;
          if (p.di < q.di) once(blocks, 'b', p, q);
          if (p.pi > q.pi) once(stuck, 's', p, q);
        });
      });
    }
    return {
      cap: veh.positions, len: L, wid: W, hgt: veh.hgt, rows: rows, items: items, slots: slots, groups: groups, manual: manual, hand: !!hand,
      used: used, usedConfirmed: used - proposedPos, proposedPos: proposedPos, usedLen: usedLen,
      reserve: reserve, free: freeAll - reserve, freeAll: freeAll, overflow: outPos ? half(outPos) : 0,
      weight: weight, maxLbs: veh.maxLbs, overweight: weight > veh.maxLbs, blocks: blocks, stuck: stuck, byOwner: byOwner,
      stackDenied: groups.filter(function (g) { return g.stackDenied; })
    };
  };

  /* positions the other company may still ask for */
  E.openPositions = function (trip, lp) {
    if (!trip.share || !trip.share.open) return 0;
    lp = lp || E.loadPlan(trip);
    return Math.max(0, Math.floor(Math.min(trip.share.positions, lp.free)));
  };

  /* the lines as they stand from the nose to the doors */
  E.lineOrder = function (lp) {
    var gs = lp.groups.filter(function (g) { return !g.proposed; });
    if (!lp.hand) return gs;
    function mid(g) { return g.items.length ? g.items.reduce(function (n, it) { return n + it.x + it.l / 2; }, 0) / g.items.length : 9999; }
    return gs.map(function (g, i) { return { g: g, m: mid(g), i: i }; }).sort(function (a, b) { return (a.m - b.m) || (a.i - b.i); }).map(function (o) { return o.g; });
  };
  /* Moving one line of cargo to another place in the loading order (dragging it on the floor plan).
     toIndex counts the gaps between the other lines, 0 = deepest, at the nose. Freight is loaded dock by dock, so a
     line can only move among the lines loaded at the same dock: a refusal always says why. */
  E.reorder = function (trip, cargoId, toIndex) {
    var gs = E.lineOrder(E.loadPlan(trip));
    var ids = gs.map(function (g) { return g.cargo.id; }), me = gs[ids.indexOf(cargoId)];
    if (!me) return { ok: false, why: '找不到这批货。' };
    var rest = gs.filter(function (g) { return g !== me; });
    toIndex = Math.max(0, Math.min(rest.length, toIndex));
    var before = rest[toIndex - 1], after = rest[toIndex], dock = E.locLabel(me.cargo.from);
    if (before && before.pi > me.pi) return { ok: false, why: '这批货在 ' + dock + ' 先装车，只能排在后装的货里面（靠车头一侧）。' };
    if (after && after.pi < me.pi) return { ok: false, why: '这批货到 ' + dock + ' 才装车，那时先装的货已经在里面了，只能排在靠车尾一侧。' };
    var order = rest.map(function (g) { return g.cargo.id; });
    order.splice(toIndex, 0, cargoId);
    return { ok: true, order: order, same: order.join() === ids.join() };
  };
  /* keep that order: from now on the cargo list is the loading order */
  E.applyOrder = function (trip, order) {
    var rank = {};
    order.forEach(function (id, i) { rank[id] = i; });
    trip.cargo.sort(function (a, b) { return (rank[a.id] != null ? rank[a.id] : 999) - (rank[b.id] != null ? rank[b.id] : 999); });
    trip.manualOrder = true;
    return trip;
  };

  /* ---- placing single pallets by hand.  An arrangement { layout, manualOrder, order } says how the load stands: it is
     what undo goes back to, and what a drag, a turn or a new order produces. Nothing here changes the trip itself. */
  E.arrangement = function (trip) {
    return { layout: trip.layout ? JSON.parse(JSON.stringify(trip.layout)) : null, manualOrder: !!trip.manualOrder, order: trip.cargo.map(function (c) { return c.id; }) };
  };
  E.arrange = function (trip, a) {
    E.applyOrder(trip, a.order);
    trip.manualOrder = !!a.manualOrder;
    trip.layout = a.layout ? JSON.parse(JSON.stringify(a.layout)) : null;
    return trip;
  };
  /* the trip as it would stand with this arrangement */
  E.arranged = function (trip, a) { return E.arrange(Object.assign({}, trip, { cargo: trip.cargo.slice() }), a); };
  /* what the load looks like, whichever pallet of a line stands where: two arrangements with the same picture are the same */
  E.picture = function (lp) {
    return lp.items.map(function (it) { return [it.cargo, it.levels, r1(it.x), r1(it.y), r1(it.l), r1(it.w), it.out ? 1 : 0].join(','); }).sort().join('|');
  };
  function placesOf(lp) {
    var lay = {};
    lp.items.forEach(function (it) { if (!it.out && it.state !== 'proposed') lay[it.key] = { x: r1(it.x), y: r1(it.y), r: it.r ? 1 : 0 }; });
    return lay;
  }
  function itemOf(lp, key) { return lp.items.filter(function (it) { return it.key === key; })[0] || null; }
  function wellInside(cx, cy, o) { return Math.abs(cx - o.x - o.l / 2) < o.l * 0.32 && Math.abs(cy - o.y - o.w / 2) < o.w * 0.32; }

  /* Where a pallet lands when it is let go with its corner at (x, y): the closest place it fits, or, over the middle of
     another pallet, that one's place while the other takes its own. null: nowhere near.
     turned: which way it should stand (left out: the way it stands now) */
  E.landing = function (lp, key, x, y, turned) {
    var me = itemOf(lp, key), L = lp.len, W = lp.wid;
    if (!me) return null;
    var flip = turned != null && !!turned !== me.r, l = flip ? me.w : me.l, w = flip ? me.l : me.w, r = flip ? !me.r : me.r;
    var obs = lp.items.filter(function (o) { return !o.out && o.key !== key; });
    x = clamp(x, 0, Math.max(0, L - l)); y = clamp(y, 0, Math.max(0, W - w));
    var over = me.out ? null : obs.filter(function (o) { return wellInside(x + l / 2, y + w / 2, o); })[0];
    if (over && over.state !== 'proposed') {
      var rest = obs.filter(function (o) { return o !== over; });
      var a = closestSpot(l, w, over.x + (over.l - l) / 2, over.y + (over.w - w) / 2, rest, L, W, 14);
      var b = a && closestSpot(over.l, over.w, me.x + (me.l - over.l) / 2, me.y + (me.w - over.w) / 2, rest.concat([a]), L, W, 14);
      if (b) return { x: a.x, y: a.y, l: l, w: w, r: r, swap: over.key, back: { x: b.x, y: b.y } };
    }
    var p = closestSpot(l, w, x, y, obs, L, W, 60);
    return p ? { x: p.x, y: p.y, l: l, w: w, r: r } : null;
  };
  function handed(trip, layout) { var a = E.arrangement(trip); a.layout = layout; return a; }
  /* the arrangement after that landing */
  E.moved = function (trip, lp, key, land) {
    var lay = placesOf(lp);
    lay[key] = { x: r1(land.x), y: r1(land.y), r: land.r ? 1 : 0 };
    if (land.swap) lay[land.swap] = { x: r1(land.back.x), y: r1(land.back.y), r: lay[land.swap].r };
    return handed(trip, lay);
  };
  /* turned by 90 degrees where it stands, or as close to it as there is room. null: no room */
  E.turned = function (trip, key) {
    var lp = E.loadPlan(trip), me = itemOf(lp, key);
    if (!me) return null;
    var obs = lp.items.filter(function (o) { return !o.out && o.key !== key; });
    var p = closestSpot(me.w, me.l, me.x + (me.l - me.w) / 2, me.y + (me.w - me.l) / 2, obs, lp.len, lp.wid, 60);
    return p ? E.moved(trip, lp, key, { x: p.x, y: p.y, r: !me.r }) : null;
  };
  /* all pallets packed again row by row, in the sequence they stand in now; flags: which are turned */
  function repack(trip, lp, turns, seq) {
    seq = seq || lp.items.filter(function (it) { return it.state !== 'proposed'; }).slice().sort(function (a, b) { return (a.x - b.x) || (a.y - b.y); }).map(function (it) { return it.key; });
    var np = E.loadPlan(trip, { layout: null, seq: seq, turns: turns });
    return { lp: np, layout: np.items.some(function (it) { return it.out; }) ? null : placesOf(np) };
  }
  function turnsOf(lp) { var t = {}; lp.items.forEach(function (it) { if (it.r) t[it.key] = 1; }); return t; }
  /* a whole line turned (back, when all of it already is). null: it would not fit any more */
  E.turnedLine = function (trip, cargoId) {
    var lp = E.loadPlan(trip), t = turnsOf(lp), mine = lp.items.filter(function (it) { return it.cargo === cargoId; }), on = mine.some(function (it) { return !it.r; });
    mine.forEach(function (it) { if (on) t[it.key] = 1; else delete t[it.key]; });
    var p = repack(trip, lp, t);
    return p.layout ? handed(trip, p.layout) : null;
  };
  /* the gaps closed, nose first; null when that gains nothing */
  E.closedUp = function (trip, lp) {
    lp = lp || E.loadPlan(trip);
    if (!lp.hand) return null;
    var p = repack(trip, lp, turnsOf(lp));
    return p.layout && p.lp.freeAll > lp.freeAll ? { arrangement: handed(trip, p.layout), gain: p.lp.freeAll - lp.freeAll } : null;
  };
  /* a whole line at another place in the order: the rows are packed again, turned pallets stay turned */
  E.reordered = function (trip, order) {
    var lp = E.loadPlan(trip), t = turnsOf(lp), a = { layout: null, manualOrder: true, order: order };
    if (!Object.keys(t).length) return a;
    var seq = [];
    order.forEach(function (id) {
      lp.items.filter(function (it) { return it.cargo === id; }).sort(function (p, q) { return (p.x - q.x) || (p.y - q.y); }).forEach(function (it) { seq.push(it.key); });
    });
    var p = repack(trip, lp, t, seq);
    a.layout = p.layout;
    return a;
  };

  /* --------------------------------------------------- trying a request out */
  /* The route with this pickup and this destination added where they cost least. */
  E.planStops = function (trip, from, to) {
    var stops = trip.stops.map(function (s) { return Object.assign({}, s); });
    var addPickup = !stops.some(function (s) { return s.kind === 'pickup' && s.loc === from; });
    var addDrop = !stops.some(function (s) { return s.kind === 'drop' && s.loc === to; });
    var pickMiles = 0, dropMiles = 0;
    if (addPickup) {
      var last = -1;
      stops.forEach(function (s, i) { if (s.kind === 'pickup') last = i; });
      pickMiles = E.miles(stops[last].loc, from);
      stops.splice(last + 1, 0, { loc: from, kind: 'pickup', dwell: R.addedPickupDwell, added: true });
    }
    if (addDrop) {
      var first = 1;                                   // anywhere after the last pickup, steps on the way included
      stops.forEach(function (s, i) { if (s.kind === 'pickup') first = i + 1; });
      var cands = [];
      for (var pos = first; pos <= stops.length; pos++) {
        var prev = stops[pos - 1], next = stops[pos];
        cands.push({ pos: pos, extra: E.miles(prev.loc, to) + (next ? E.miles(to, next.loc) - E.miles(prev.loc, next.loc) : 0) });
      }
      var least = Math.min.apply(null, cands.map(function (c) { return c.extra; }));
      /* freight picked up last stands at the doors: it comes off first whenever that costs no more than a few miles */
      var best = cands.filter(function (c) { return c.extra <= least + (addPickup ? R.nearby : 0); })[0];
      dropMiles = best.extra;
      stops.splice(best.pos, 0, { loc: to, kind: 'drop', dwell: R.dropDwell, added: true });
    }
    var sched = E.schedule(stops, trip.stops[0].arrive);
    var delays = [];
    trip.stops.forEach(function (o) {
      if (o.kind !== 'drop') return;
      var n = sched.filter(function (s) { return s.kind === 'drop' && s.loc === o.loc; })[0];
      delays.push({ loc: o.loc, was: o.arrive, now: n.arrive, diff: n.arrive - o.arrive });
    });
    var pickStop = sched.filter(function (s) { return s.kind === 'pickup' && s.loc === from; })[0];
    var dropStop = sched.filter(function (s) { return s.kind === 'drop' && s.loc === to; })[0];
    return {
      stops: sched, addPickup: addPickup, addDrop: addDrop, pickMiles: pickMiles, dropMiles: dropMiles,
      addMiles: E.routeMiles(sched) - E.routeMiles(trip.stops),
      departWas: E.departAt(trip.stops), departNow: E.departAt(sched),
      pickupAt: pickStop.arrive, pickupUntil: pickStop.depart, etaDest: dropStop.arrive,
      delays: delays, maxDelay: delays.reduce(function (m, d) { return Math.max(m, d.diff); }, 0)
    };
  };

  var LV = { ok: 0, review: 1, no: 2 };
  E.LEVELS = {
    ok: { label: '可申请', tone: 'ok', icon: 'okc' },
    review: { label: '需要人工确认', tone: 'warn', icon: 'alert' },
    no: { label: '明显不匹配', tone: 'err', icon: 'xc' }
  };

  /* Can this freight ride on this trip? Returns a verdict, the reasons behind it and the plan it was judged on.
     req: { owner, pallets, stackable, ptype, weight, from, to, day, readyAt, dueBy, fragile } */
  E.evaluate = function (trip, req, ctx) {
    ctx = ctx || {};
    var cargo = {
      id: '__new', owner: req.owner, ref: req.ref || '拟加入', desc: req.desc || '', pallets: req.pallets, stackable: !!req.stackable,
      ptype: req.ptype || 'std', h: req.h, weight: req.weight != null && req.weight !== '' ? Number(req.weight) : req.pallets * R.defaultLbs,
      from: req.from, to: req.to
    };
    var plan = E.planStops(trip, req.from, req.to);
    var base = E.loadPlan(trip);
    var lp = E.loadPlan(trip, { extra: [cargo], stops: plan.stops });
    var veh = E.veh(trip), need = E.positionsFor(cargo, veh);
    var freeAll = base.freeAll;
    var open = trip.share ? Math.max(0, Math.min(trip.share.positions, base.free)) : 0;
    var rs = [];
    function add(k, lv, title, text) { rs.push({ k: k, lv: lv, title: title, text: text }); }
    var toName = E.locLabel(req.to), fromName = E.locLabel(req.from), tripDay = E.tripDay(trip);
    function who(c) { return TS.CO[c.owner].name + ' 送 ' + TS.LOCS[c.to].code + ' 的 ' + c.pallets + ' 板'; }

    /* space */
    if (need > freeAll) add('space', 'no', '空间', '需要 ' + E.pos(need) + ' 个板位，车上只剩 ' + freeAll + ' 个，装不下。');
    else if (lp.overflow) add('space', 'no', '空间', '按实际尺寸排下来，会超出车厢约 ' + E.pos(lp.overflow) + ' 个板位，装不下。');
    else if (need > open) add('space', 'review', '空间', '需要 ' + E.pos(need) + ' 个板位，开放申请的只有 ' + open + ' 个；多出的 ' + E.pos(need - open) + ' 个要发起方同意释放预留位。');
    else add('space', 'ok', '空间', '需要 ' + E.pos(need) + ' 个板位，开放 ' + open + ' 个；搭车后还剩 ' + E.pos(Math.floor(open - need)) + ' 个可申请。');

    /* weight */
    var wAfter = base.weight + cargo.weight, assumed = (req.weight == null || req.weight === '');
    if (wAfter > base.maxLbs) add('weight', 'no', '重量', '加上这批货总重约 ' + E.num(wAfter) + ' lbs，超过限重 ' + E.num(base.maxLbs) + ' lbs。');
    else add('weight', 'ok', '重量', '加上这批货总重约 ' + E.num(wAfter) + ' lbs，在限重 ' + E.num(base.maxLbs) + ' lbs 以内' + (assumed ? '（未填重量，按 ' + R.defaultLbs + ' lbs/板 估算）' : '') + '。');

    /* destination */
    if (!plan.addDrop) add('route', 'ok', '路线', toName + ' 已在这趟车的路线上，不用绕行。');
    else if (plan.dropMiles <= R.nearby && trip.stops.some(function (s) { return s.kind === 'drop' && TS.hubOf(s.loc) === TS.hubOf(req.to); })) {
      var near = !!(trip.share && trip.share.allowDrop);
      add('route', near ? 'ok' : 'review', '路线', toName + ' 和这趟车的卸货点在同一个站，多停 1 站（约 +' + plan.dropMiles + ' mi，后面的站晚到约 ' + E.dur(plan.maxDelay) + '）。' +
        (near ? '发起方已允许就近加送。' : '发起方没有开放加送，需要人工确认。'));
    }
    else if (plan.dropMiles <= R.detourReview) add('route', 'review', '路线', toName + ' 不在现有路线上，要增加 1 个送货点：绕行约 +' + plan.dropMiles + ' mi，后面的站晚到约 ' + E.dur(plan.maxDelay) + '。');
    else add('route', 'no', '路线', toName + ' 偏离现有路线约 +' + plan.dropMiles + ' mi，明显不顺路。');

    /* pickup */
    if (!plan.addPickup) add('pickup', 'ok', '提货', fromName + ' 已是这趟车的提货点。');
    else {
      var allowed = !!(trip.share && trip.share.allowPickup);
      add('pickup', allowed ? 'ok' : 'review', '提货',
        '要在 ' + fromName + ' 增加 1 个提货点（约 +' + plan.pickMiles + ' mi，车辆预计 ' + E.hm(plan.pickupAt) + ' 到仓）；整车发车从 ' +
        E.hm(plan.departWas) + ' 推迟到 ' + E.hm(plan.departNow) + '。' + (allowed ? '发起方已允许就近加提。' : '发起方没有开放加提，需要人工确认。'));
    }

    /* time */
    if (req.day != null && req.day !== tripDay) {
      add('day', 'review', '时间', '这趟车' + E.dayName(tripDay) + '发车，需求写的是' + E.dayName(req.day) + '。');
    }
    if (req.readyAt != null && req.readyAt !== '') {
      if (req.readyAt <= plan.pickupAt) add('ready', 'ok', '时间', '货物 ' + E.tRel(req.readyAt, tripDay) + ' 备好，早于车辆到仓的 ' + E.hm(plan.pickupAt) + '。');
      else if (req.readyAt <= plan.pickupUntil + 30) add('ready', 'review', '时间', '货物 ' + E.tRel(req.readyAt, tripDay) + ' 才备好，车辆 ' + E.hm(plan.pickupAt) + ' 到仓，要等约 ' + E.dur(req.readyAt - plan.pickupAt) + '。');
      else add('ready', 'no', '时间', '提货时间冲突：货物 ' + E.tRel(req.readyAt, tripDay) + ' 才备好，车辆 ' + E.hm(plan.pickupUntil) + ' 就要离开。');
    } else add('ready', 'ok', '时间', '车辆预计 ' + E.hm(plan.pickupAt) + ' 到 ' + fromName + '，请在此之前备好货。');
    if (req.dueBy != null && req.dueBy !== '') {
      if (plan.etaDest <= req.dueBy) add('due', 'ok', '时间', '预计 ' + E.dt(plan.etaDest) + ' 到 ' + toName + '，早于要求的 ' + E.dt(req.dueBy) + '。');
      else if (plan.etaDest <= req.dueBy + 60) add('due', 'review', '时间', '预计 ' + E.dt(plan.etaDest) + ' 到 ' + toName + '，比要求的 ' + E.dt(req.dueBy) + ' 晚约 ' + E.dur(plan.etaDest - req.dueBy) + '。');
      else add('due', 'no', '时间', '预计 ' + E.dt(plan.etaDest) + ' 才到 ' + toName + '，赶不上要求的 ' + E.dt(req.dueBy) + '。');
    }
    if (trip.share && trip.share.deadline != null && ctx.now != null && ctx.now > trip.share.deadline) {
      add('deadline', 'review', '时间', '已过申请截止时间（' + E.dt(trip.share.deadline) + '），需要直接联系发起方。');
    }

    /* unloading order */
    var bl = lp.blocks.filter(function (b) { return b.blocked.cargo.id === '__new' || b.by.cargo.id === '__new'; });
    if (bl.length) {
      add('order', 'review', '装卸顺序', '到 ' + E.locLabel(bl[0].blocked.cargo.to) + ' 卸货时，靠车尾的「' + who(bl[0].by.cargo) + '」会挡住「' + who(bl[0].blocked.cargo) +
        '」。需要调整提货顺序，或在该站倒板。');
    } else add('order', 'ok', '装卸顺序', '后卸的货靠车头，各站卸货互不阻挡。');

    /* the freight itself */
    var pt = E.ptype(cargo);
    if (pt.id === 'over') add('cargo', 'review', '货物要求', '超规板（' + pt.size + ' in）每板约占 1.5 个板位，装载方式要仓库确认。');
    if (cargo.stackable && !E.canStack(cargo, veh)) {
      add('cargo', 'review', '货物要求', pt.noStack ? '超规板不能堆叠，已按单层计算。' : '板高 ' + E.palletH(cargo) + ' in，叠两层会超过车厢内高 ' + veh.hgt + ' in，已按单层计算。');
    }
    if (req.fragile) add('cargo', 'review', '货物要求', '易碎货物，不能被压，需仓库确认摆放位置。');

    var level = rs.reduce(function (m, r) { return LV[r.lv] > LV[m] ? r.lv : m; }, 'ok');
    function titles(lv) {
      var seen = [];
      rs.forEach(function (r) { if (r.lv === lv && seen.indexOf(r.title) < 0) seen.push(r.title); });
      return seen.join('、');
    }
    var summary = level === 'ok' ? '路线顺路、空间足够，搭车后还剩 ' + E.pos(Math.floor(open - need)) + ' 个可申请板位。'
      : level === 'review' ? '可以提交，但这几项要人工确认：' + titles('review') + '。'
        : '不建议申请，原因：' + titles('no') + '。';
    return { level: level, summary: summary, reasons: rs, plan: plan, lp: lp, base: base, need: need, open: open, cargo: cargo, leftOpen: Math.max(0, Math.floor(open - need)) };
  };

  /* Every trip this freight could ride on, best first. Trips of the same company are offered as "your own truck". */
  E.match = function (trips, req, ctx) {
    var out = [], hub = TS.hubOf(req.from);
    trips.forEach(function (t) {
      if (!t.stops.some(function (s) { return s.kind === 'pickup' && TS.hubOf(s.loc) === hub; })) return;     // it has to load at the freight's station
      if (t.owner === req.owner) {
        if (['draft', 'ready', 'open'].indexOf(t.status) < 0) return;                         // still being planned: freight can be added
        if (!t.stops.some(function (s) { return s.kind === 'drop' && s.loc === req.to; })) return;
        if (req.day != null && E.tripDay(t) !== req.day) return;
        var dock = t.stops.filter(function (s) { return s.kind === 'pickup' && s.loc === req.from; })[0];
        if (dock && req.readyAt != null && req.readyAt !== '' && req.readyAt > dock.depart) return;      // it would leave before the freight is there
        var lp = E.loadPlan(t);
        if (lp.freeAll < E.positionsFor(req, E.veh(t))) return;
        out.push({ trip: t, own: true, level: 'own', lp: lp });
        return;
      }
      if (t.status !== 'open' || !t.share || !t.share.open) return;
      var ev = E.evaluate(t, req, ctx);
      out.push({ trip: t, own: false, level: ev.level, ev: ev });
    });
    var rank = { own: 0, ok: 1, review: 2, no: 3 };          // the company's own truck first: no request, no fee
    out.sort(function (a, b) { return (rank[a.level] - rank[b.level]) || (a.trip.stops[0].arrive - b.trip.stops[0].arrive); });
    return out;
  };

  /* ------------------------------------------------------------------ money */
  /* rule: { mode: per_pallet | pro_rata | per_mile, perPallet, perPalletMile, extraStop, basis: actual | planned } */
  E.shareFee = function (rule, x) {
    var base, formula;
    if (rule.mode === 'alloc') {                              // the rider's share of the freight on the truck, before it is aboard
      var all = (Number(x.loaded) || 0) + x.pallets;
      base = all ? Math.round(x.linehaul * x.pallets / all) : 0;
      formula = '主车费用 × ' + x.pallets + '/' + all + ' 板（按成本分摊）';
    } else if (rule.mode === 'pro_rata') {
      base = Math.round(x.linehaul * x.positions / x.capacity);
      formula = '主车费用 × ' + x.positions + '/' + x.capacity + ' 板位';
    } else if (rule.mode === 'per_mile') {
      base = Math.round(x.pallets * x.miles * rule.perPalletMile);
      formula = x.pallets + ' 板 × ' + x.miles + ' mi × $' + rule.perPalletMile;
    } else {
      base = x.pallets * rule.perPallet;
      formula = x.pallets + ' 板 × $' + rule.perPallet;
    }
    var extra = (x.addedStops || 0) * rule.extraStop;
    if (extra) formula += ' + 额外停靠 ' + x.addedStops + ' × $' + rule.extraStop;
    return { amount: base + extra, base: base, extra: extra, formula: formula };
  };

  /* the fee for whoever rides on this trip, or null when nobody does */
  E.tripFee = function (trip, rule) {
    var riders = E.riders(trip);
    if (!riders.length) return null;
    var actualKnown = riders.every(function (c) { return c.actual != null; });
    var useActual = rule.basis === 'actual' && actualKnown;
    var pallets = 0, planned = 0, actual = 0, positions = 0, miles = 0;
    riders.forEach(function (c) {
      var n = useActual ? c.actual : c.pallets;
      pallets += n; planned += c.pallets; actual += (c.actual != null ? c.actual : 0);
      positions += E.positionsFor(Object.assign({}, c, { pallets: n }), E.veh(trip));
      miles = Math.max(miles, E.miles(c.from, c.to));
    });
    var added = trip.stops.filter(function (s) { return s.added; }).length;
    var quoted = riders.every(function (c) { return c.quote != null; });
    var f = quoted ? (function (n) { return { amount: n, base: n, extra: 0, formula: '双方议定金额' }; })(riders.reduce(function (n, c) { return n + Number(c.quote); }, 0))
      : rule.mode === 'alloc' ? allocFee(trip, rule, useActual, added) : E.shareFee(rule, { pallets: pallets, positions: positions, capacity: E.veh(trip).positions, linehaul: (trip.cost && trip.cost.linehaul) || 0, miles: miles, addedStops: added });
    f.pallets = pallets; f.planned = planned; f.actual = actualKnown ? actual : null; f.usedActual = useActual;
    f.rider = riders[0].owner; f.payee = trip.owner; f.estimate = !quoted && (trip.status !== 'done' || !useActual && rule.basis === 'actual');
    f.quoted = quoted; f.settle = riders[0].settle || 'bill'; f.carrier = trip.carrier || '';
    return f;
  };

  /* ------------------------------------------------------- cost allocation */
  /* How the TMS costs a shared truck: the truck's cost is spread over every line of freight on it, by pallets, by
     volume or by weight (or by hand), and a booking's cost is the sum of its lines. */
  E.ALLOC = [['pallets', '按托盘数', '板'], ['volume', '按体积', 'ft³'], ['weight', '按重量', 'lbs'], ['manual', '手动分配', '%']];
  E.allocName = function (basis) { var a = E.ALLOC.filter(function (x) { return x[0] === basis; })[0] || E.ALLOC[0]; return a[1]; };
  var PCS = { '末端派送包裹': 180, '电商小包': 60, '服装': 24, '家居用品': 16, '3C 配件': 40, '汽配': 12 };   // packages on one pallet: sample values
  E.loaded = function (c) { return c.actual != null ? c.actual : c.pallets; };
  E.pcs = function (c) { return c.pcs != null ? Number(c.pcs) : Math.round(E.loaded(c) * (PCS[c.desc] || 20)); };
  E.cube = function (c) { var p = E.ptype(c); return Math.round(E.loaded(c) * p.l * p.w * E.palletH(c) / 1728); };       // cubic feet
  E.allocQty = function (c, basis, manual) {
    if (basis === 'manual') return Math.max(0, Number(manual && manual[c.id]) || 0);
    if (basis === 'volume') return E.cube(c);
    if (basis === 'weight') return Number(c.weight) || E.loaded(c) * R.defaultLbs;
    return E.loaded(c);
  };
  /* lines: the freight the cost is spread over. opt: { basis, manual: { cargoId: percent } }
     → { basis, cost, rows: [{ c, qty, pct, cost, pcs, each }], total, given, left, pct }. Whole dollars that add up
     to the cost: what rounding loses goes to the lines that lost most. By hand, the percentages may not reach 100:
     "left" is what is still to be given out (negative when they pass 100). */
  E.allocate = function (lines, cost, opt) {
    opt = opt || {};
    var basis = opt.basis || 'pallets', total = 0, given = 0;
    cost = Math.max(0, Number(cost) || 0);
    var rows = lines.map(function (c) { var q = E.allocQty(c, basis, opt.manual); total += q; return { c: c, qty: q }; });
    var denom = basis === 'manual' ? 100 : total;
    rows.forEach(function (r) { r.pct = denom ? r.qty / denom * 100 : 0; r.raw = cost * r.pct / 100; r.cost = Math.floor(r.raw + 1e-9); given += r.cost; });
    var target = Math.round(cost * (denom ? Math.min(total, denom) / denom : 0));
    rows.slice().sort(function (a, b) { return (b.raw - b.cost) - (a.raw - a.cost); }).forEach(function (r) { if (given < target) { r.cost++; given++; } });
    rows.forEach(function (r) { r.pcs = E.pcs(r.c); r.each = r.pcs ? r.cost / r.pcs : 0; delete r.raw; });
    return { basis: basis, cost: cost, rows: rows, total: total, given: given, left: cost - given, pct: denom ? total / denom * 100 : 0 };
  };
  /* the lines of one allocation, added up per booking (freight without a booking stands on its own) */
  E.allocBookings = function (rows) {
    var map = {}, out = [];
    rows.forEach(function (r) {
      var k = r.c.booking || r.c.ref || r.c.id, g = map[k];
      if (!g) { g = map[k] = { key: k, booking: r.c.booking || '', ref: r.c.ref || '', owner: r.c.owner, lines: 0, pallets: 0, pcs: 0, cost: 0, bill: 0 }; out.push(g); }
      g.lines++; g.pallets += E.loaded(r.c); g.pcs += r.pcs; g.cost += r.cost; g.bill += Number(r.c.bill) || 0;
    });
    return out;
  };
  /* the ride fee when the rule is "按成本分摊": what the truck's cost spreads onto the rider's lines */
  function allocFee(trip, rule, useActual, added) {
    var lines = E.cargoOf(trip).map(function (c) { return useActual ? c : Object.assign({}, c, { actual: null }); });
    var a = E.allocate(lines, (trip.cost && trip.cost.linehaul) || 0, (trip.alloc && trip.alloc[trip.owner]) || {}), base = 0, pct = 0;
    a.rows.forEach(function (r) { if (r.c.owner !== trip.owner) { base += r.cost; pct += r.pct; } });
    var extra = added * rule.extraStop, formula = '主车费用 × ' + pct.toFixed(1) + '%（搭车货物' + E.allocName(a.basis) + '的占比）';
    if (extra) formula += ' + 额外停靠 ' + added + ' × $' + rule.extraStop;
    return { amount: base + extra, base: base, extra: extra, formula: formula };
  }

  /* --------------------------------------------- plain words to a request */
  var CN = { '零': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  var NUM = '(\\d+|[零一二两三四五六七八九十]+)';
  function cnNum(s) {
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (s === '十') return 10;
    var m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
    if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
    return s.length === 1 && CN[s] != null ? CN[s] : null;
  }
  /* every station or delivery point named in a sentence, in the order they appear */
  function places(t) {
    var hits = [];
    function scan(table, kind) {
      Object.keys(table).forEach(function (id) {
        table[id].forEach(function (a) {
          var latin = /^[A-Za-z .']+$/.test(a);
          var re = latin ? new RegExp('(^|[^A-Za-z])' + a.replace(/\./g, '\\.?') + '(?![A-Za-z])', 'i') : new RegExp(a);
          var m = re.exec(t);
          if (m) hits.push({ kind: kind, id: id, word: a, at: m.index + (latin && m[1] ? m[1].length : 0), len: a.length });
        });
      });
    }
    scan(TS.HUB_ALIASES, 'hub'); scan(TS.ALIASES, 'st');
    hits.sort(function (a, b) { return a.at - b.at; });
    return hits.filter(function (h, i) { return !hits.slice(0, i).some(function (x) { return x.id === h.id; }); });
  }
  E.dayFromMD = function (mo, d) {
    var base = E.realDate(0), day = new Date(base.getFullYear(), mo - 1, d);
    var diff = Math.round((day - base) / 86400000);
    if (diff < -200) diff = Math.round((new Date(base.getFullYear() + 1, mo - 1, d) - base) / 86400000);
    return diff;
  };

  /* Stands in for the language model in the mockup. It reads a request written the way people write it, in Chinese
     or as a lane line ("Lane LAX to ORD, 4 skids / 1000 kgs, ready 12/31 Morning, Client: ..., BILL / PAY trucker"):
     who, how much, from which station to where, when it is ready, the customer and how it is paid, and it says what
     it could not find or could not tell apart. ctx: { co, branch } of whoever is typing. */
  E.parse = function (text, ctx) {
    ctx = ctx || {};
    var t = String(text || '').trim(), home = ctx.branch || 'ORD';
    var out = { text: t, owner: null, pallets: null, tickets: null, fromHub: null, from: null, to: null, day: null, readyAt: null, dueBy: null, win: null,
                stackable: null, ptype: 'std', weight: null, fragile: false, contact: '', client: '', settle: null, bill: null, pay: null,
                notes: [], missing: [], unclear: {} };
    var CO = '(ags|speed\\s*-?\\s*[xs]|spx)', m;
    function coOf(s) { return /ags/i.test(s) ? 'AGS' : 'SPX'; }

    /* money first: in "SPEEDX : BILL / PAY trucker" the company is the other side of the bill, not the sender */
    var mb = t.match(/\bbill\b\s*[:：]?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)?/i), mp = t.match(/\bpay\b(?:\s+(?:the\s+)?trucker)?\s*[:：]?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)?/i);
    if (!mb && /开账单|出账单|走账单/.test(t)) mb = ['账单'];
    if (!mp && /付卡车|付司机|付给卡车|直接付/.test(t)) mp = ['付卡车'];
    if (mb && mb[1]) out.bill = parseFloat(mb[1].replace(/,/g, ''));
    if (mp && mp[1]) out.pay = parseFloat(mp[1].replace(/,/g, ''));
    if (mb && mp) {
      if (out.bill != null && out.pay != null) out.settle = 'pay';
      else { out.unclear.settle = true; out.notes.push('BILL 和 PAY trucker 都写了，没有说选哪一种结算方式。'); }
    } else if (mb) out.settle = 'bill';
    else if (mp) out.settle = 'pay';
    var body = t.replace(new RegExp(CO + '\\s*[:：]\\s*(?=bill|pay)', 'i'), ' ');

    if ((m = body.match(new RegExp(CO + '[^，,。.；;]{0,8}?(有|要发|想发|需要)', 'i')))) out.owner = coOf(m[1]);
    else if ((m = body.match(new RegExp('(搭|拼|上|坐|用|蹭)\\s*' + CO + '\\s*的?\\s*(现有的?)?(车|卡车|truck)', 'i')))) out.owner = TS.other(coOf(m[2]));
    else if ((m = body.match(new RegExp(CO, 'i')))) out.owner = coOf(m[1]);
    if (!out.owner) { out.owner = ctx.co || 'AGS'; out.notes.push('没有写是哪家的货，按当前角色（' + TS.CO[out.owner].name + '）处理。'); }

    if ((m = t.match(new RegExp(NUM + '\\s*(?:个|块)?\\s*(?:标准)?(?:板|托盘|托|卡板|栈板|pallets?|plts?|skids?)', 'i')))) out.pallets = cnNum(m[1]);
    if ((m = t.match(new RegExp(NUM + '\\s*票')))) out.tickets = cnNum(m[1]);
    if ((m = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(lbs?|磅|kgs?|公斤|千克)/i))) {
      var w = parseFloat(m[1].replace(/,/g, ''));
      out.weight = Math.round(/kg|公斤|千克/i.test(m[2]) ? w * 2.2046 : w);
    }
    if (/不(?:能|可|可以|要)?\s*(?:堆叠|叠放|叠|压)|勿压|non-?stack/i.test(t)) out.stackable = false;
    else if (/可(?:以)?\s*(?:堆叠|叠放|叠)|能叠|stackable/i.test(t)) out.stackable = true;
    if (/超规|超大|大板|oversize/i.test(t)) out.ptype = 'over';
    else if (/欧标|欧板|euro/i.test(t)) out.ptype = 'eur';
    else if (/方板|48\s*[x×*]\s*48/i.test(t)) out.ptype = 'sq';
    if (/易碎|fragile/i.test(t)) out.fragile = true;

    if ((m = t.match(/(?:client|customer|客户)\s*[:：]\s*([^,，;；\n]+?)(?=\s{2,}|[,，;；]|\s+(?:ags|speed\s*-?\s*[xs]|spx)\b|$)/i))) out.client = m[1].trim();
    if ((m = t.match(/(?:联系人|contact)\s*[:：]?\s*([A-Za-z\u4e00-\u9fa5][A-Za-z\u4e00-\u9fa5 .'-]{0,20}?)(?=\s{2,}|[,，;；]|\s+\d|$)/i))) out.contact = m[1].trim();
    else if ((m = t.match(/(?:^|[,，\s])([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s*[,，]?\s*(?=\d+\s*(?:skids?|pallets?|plts?))/))) out.contact = m[1];

    /* the day: a word, or a date like 12/31 */
    if (/今晚|今天|今日|今夜|tonight|today/i.test(t)) out.day = 0;
    else if (/明天|明晚|明日|明早|tomorrow/i.test(t)) out.day = 1;
    else if (/后天/.test(t)) out.day = 2;
    else if ((m = t.match(/(?:^|[^\d\/])(\d{1,2})\s*(?:\/|月)\s*(\d{1,2})(?![\d\/])/)) && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
      var dd = E.dayFromMD(+m[1], +m[2]);
      if (dd < 0) out.notes.push('写的日期 ' + m[1] + '/' + m[2] + ' 已经过去，请确认是哪一天。');
      else { out.day = dd; out.date = m[1] + '/' + m[2]; }
    }

    /* from which station to where: "Lane LAX to ORD", "从 ORD 仓送到 IND 站", "LAX→ORD" */
    var hits = places(t), origin = null, dest = null, LINK = /(送到|送往|送去|送|发往|发到|运到|运往|去|到|至|to|→|->|—|–|-)\s*$/i;
    hits.forEach(function (h) {
      var before = t.slice(Math.max(0, h.at - 7), h.at), after = t.slice(h.at + h.len, h.at + h.len + 8);
      h.linked = LINK.test(before);
      if (!origin && h.kind === 'hub' && !h.linked && (/(从|from|lane|自)\s*$/i.test(before) || /^\s*(仓|出发|发|起|to\b|→|->|—|–|-)/i.test(after))) origin = h;
    });
    hits.forEach(function (h) { if (!dest && h !== origin && h.linked) dest = h; });
    if (!dest) dest = hits.filter(function (h) { return h !== origin && h.kind === 'st'; })[0] || hits.filter(function (h) { return h !== origin; })[0] || null;
    out.fromHub = origin ? origin.id : home;
    out.from = TS.whOf(out.owner, out.fromHub);
    if (origin && /^ood$/i.test(origin.word)) out.notes.push('“OOD”按 ORD 理解。');
    if (!origin) out.notes.push('没有写出发站，按你所在的站处理：从 ' + E.locLabel(out.from) + ' 出发。');
    if (dest && dest.kind === 'hub' && dest.id === out.fromHub) dest = null;
    if (dest) { out.to = dest.kind === 'hub' ? TS.whOf(out.owner, dest.id) : dest.id; out.toHub = dest.kind === 'hub' ? dest.id : null; }
    else if (/某(个)?(站|地|城市|地方|处)/.test(t)) { out.unclear.to = true; out.notes.push('目的地写的是“某站”，没有具体站点。'); }

    /* "ready 12/31 Morning / afternoon / Evening": one word is the window, all three is a form nobody filled in */
    if ((m = t.match(/(?:ready|备好|备货|可提|能提)[^,，。;；]{0,48}/i))) {
      var wins = [];
      if (/morning|上午|早上/i.test(m[0])) wins.push('am');
      if (/afternoon|下午/i.test(m[0])) wins.push('pm');
      if (/evening|晚上|傍晚/i.test(m[0])) wins.push('eve');
      if (wins.length === 1) out.win = wins[0];
      else if (wins.length > 1) { out.unclear.win = true; out.notes.push('备货时段写了 ' + wins.map(function (k) { return TS.WINDOWS[k].en; }).join(' / ') + '，没有选定是哪一个。'); }
    }

    /* clock times: "明早 6 点前送到" is a deadline, "18:30 备好" is when the freight is ready */
    var re = /(今晚|今天|明早|明天早上|明天上午|明天|明晚|后天)?\s*(凌晨|早上|上午|中午|下午|晚上|傍晚)?\s*(\d{1,2})\s*(?:[:：](\d{2})|点半|点|时)\s*(之前|以前|前)?/g, tm;
    while ((tm = re.exec(t))) {
      var h = parseInt(tm[3], 10), mi = tm[4] ? parseInt(tm[4], 10) : (/点半/.test(tm[0]) ? 30 : 0);
      if (h > 24 || mi > 59) continue;
      var dayWord = tm[1] || '', part = tm[2] || '';
      if ((/下午|晚上|傍晚/.test(part) || /今晚|明晚/.test(dayWord)) && h < 12) h += 12;
      var after2 = t.slice(tm.index + tm[0].length, tm.index + tm[0].length + 8), before2 = t.slice(Math.max(0, tm.index - 8), tm.index);
      var isDue = (!!tm[5] && /送|到|达|交/.test(after2 + before2)) || /^\s*(送到|送达|到达|到站)/.test(after2) || /(送到|送达|到达|到站)\s*$/.test(before2);
      var isReady = /备好|备货|可提|能提|来提|提货|ready/i.test(after2 + before2);
      var d = /明/.test(dayWord) ? 1 : /后天/.test(dayWord) ? 2 : /今/.test(dayWord) ? 0 : (out.day != null ? out.day : 0);
      var abs = d * 1440 + h * 60 + mi;
      if (isDue || (tm[5] && !isReady)) { if (!dayWord && h < 12) abs += 1440; out.dueBy = abs; }
      else if (isReady) out.readyAt = abs;
    }
    if (out.readyAt == null && out.win && out.day != null) out.readyAt = out.day * 1440 + TS.WINDOWS[out.win].from;

    if (out.pallets == null) out.missing.push('pallets');
    if (out.to == null) out.missing.push('to');
    if (out.stackable == null) out.notes.push('没有说明能否堆叠，按不可堆叠估算。');
    if (out.weight == null) out.notes.push('没有重量，按 ' + R.defaultLbs + ' lbs/板 估算。');
    if (out.day == null) out.notes.push('没有说明日期，在所有可申请的车次里找。');
    return out;
  };

  E.reqFromParsed = function (p) {
    return { owner: p.owner, pallets: p.pallets, stackable: !!p.stackable, ptype: p.ptype, h: p.h, weight: p.weight, from: p.from, to: p.to,
             day: p.day, readyAt: p.readyAt, dueBy: p.dueBy, win: p.win, fragile: p.fragile, client: p.client, contact: p.contact,
             settle: p.settle, quote: p.pay, bill: p.bill };
  };
})(typeof window !== 'undefined' ? window : globalThis);
