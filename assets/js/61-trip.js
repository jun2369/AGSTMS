/* One trip from plan to bill. The top says what it is, how it stands and whose move it is; everything else is one tab
   away: 总览 (the truck and what still fits), 路线 (stops, with comments), 货物, 搭车, 费用, 沟通. A dock and a driver get
   only the tabs that concern them. What each seat sees follows S.canSee / S.cargoView / S.feed: nothing here widens it. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  V.msg = { trip: null, to: {}, tab: 'talk' };      // the composer: which roles a message is addressed to, which part of the feed is shown

  function office(role) { return role.kind === 'ops' || role.kind === 'fin'; }
  function running(trip) { return ['confirmed', 'loading', 'transit', 'done'].indexOf(trip.status) >= 0; }
  function sum(list, f) { return list.reduce(function (n, x) { return n + (Number(f(x)) || 0); }, 0); }
  function seatKey(x) { return x.role + '@' + (x.branch || ''); }
  function keySeat(k) { var p = k.split('@'); return TS.seat(p[0], p[1] || null); }
  function same(x, role) { return x.role === role.id && (x.branch || null) === (role.branch || null); }
  function involved(trip, co) { return co === trip.owner || trip.cargo.some(function (c) { return c.owner === co; }) || S.reqsOf(trip.id).some(function (q) { return q.from === co; }); }
  function note(tone, icon, html) { return '<div class="note ' + tone + '">' + ic(icon) + '<div>' + html + '</div></div>'; }
  A.fill = function (el) { var i = document.getElementById(el.getAttribute('data-for')); if (i) { i.value = el.getAttribute('data-text'); i.focus(); } };
  function chips(forId, list) {
    return '<div class="chips">' + list.map(function (t) { return '<button type="button" class="chip" data-act="fill" data-for="' + forId + '" data-text="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>';
  }

  /* ============================================== comments on a step, with replies */
  function cmKey(trip, anchor) { return trip.id + '|' + anchor; }
  function cmOpen(trip, anchor, list) { var k = cmKey(trip, anchor); return V.cm.open[k] != null ? V.cm.open[k] : list.some(function (m) { return !m.resolved; }); }
  function cmCount(list) { return list.reduce(function (n, m) { return n + 1 + m.replies.length; }, 0); }
  function cmItem(trip, anchor, m, can, reply) {
    var r = TS.seat(m.role, m.branch), mine = same(m, S.role());
    var h = '<div class="cm' + (reply ? ' re' : '') + (!reply && m.resolved ? ' resolved' : '') + (mine ? ' mine' : '') + '">' + U.av(r, 'xs') + '<div class="cm-b"><div class="cm-h"><b>' + esc(m.who) + '</b><span>' + r.label + '</span>' +
      '<time>' + E.dt(m.at) + '</time>' + (!reply && m.resolved ? '<span class="tag ok">' + ic('check') + '已解决</span>' : '') + '</div><p>' + esc(m.text) + '</p>';
    if (!reply) {
      h += m.replies.map(function (x) { return cmItem(trip, anchor, x, can, true); }).join('');
      if (can && V.cm.reply === m.id) {
        var id = 'cm-re-' + trip.id + '-' + m.id;
        h += '<div class="cm-new"><input type="text" id="' + id + '" data-keep="1" data-enter="cm-send" data-trip="' + trip.id + '" data-anchor="' + esc(anchor) + '" data-parent="' + m.id + '" placeholder="回复 ' + esc(m.who) + '…" aria-label="回复 ' + esc(m.who) + '">' +
          U.btn('回复', 'cm-send', { trip: trip.id, anchor: anchor, parent: m.id, 'for': id }, 'small primary', 'send') + U.btn('取消', 'cm-reply', { id: '' }, 'small ghost') + '</div>';
      } else if (can) {
        h += '<div class="cm-a"><button type="button" class="linkbtn" data-act="cm-reply" data-trip="' + trip.id + '" data-id="' + m.id + '">' + ic('msg') + '回复</button>' +
          '<button type="button" class="linkbtn" data-act="cm-resolve" data-trip="' + trip.id + '" data-id="' + m.id + '" data-on="' + (m.resolved ? 0 : 1) + '">' + (m.resolved ? '重新打开' : ic('check') + '标记已解决') + '</button></div>';
      }
    }
    return h + '</div></div>';
  }
  /* the thread of one anchor: "stop:<loc>:<kind>" for a step of the route, "line:<cargo id>" for a line of freight */
  P.thread = function (trip, anchor) {
    var role = S.role(), list = S.comments(trip.id, anchor, role.id), can = S.canComment(role.id, trip, anchor), id = 'cm-new-' + cmKey(trip, anchor);
    return '<div class="thread">' + list.map(function (m) { return cmItem(trip, anchor, m, can, false); }).join('') +
      (can ? '<div class="cm-new">' + U.av(role, 'xs') + '<input type="text" id="' + esc(id) + '" data-keep="1" data-enter="cm-send" data-trip="' + trip.id + '" data-anchor="' + esc(anchor) + '" placeholder="' +
        (anchor.indexOf('stop:') === 0 ? '在这一站留言：改门、改时间、交接要求…' : '对这一行货留言…') + '" aria-label="写评论">' + U.btn('发送', 'cm-send', { trip: trip.id, anchor: anchor, 'for': id }, 'small primary', 'send') + '</div>' : '') + '</div>';
  };
  function cmBtn(trip, anchor, list, open, small) {
    var n = cmCount(list), todo = list.filter(function (m) { return !m.resolved; }).length;
    return '<button type="button" class="cmbtn' + (todo ? ' has' : '') + (open ? ' on' : '') + (small ? ' sm' : '') + '" data-act="cm-toggle" data-trip="' + trip.id + '" data-anchor="' + esc(anchor) + '" aria-expanded="' + (open ? 'true' : 'false') + '"' +
      (small ? ' aria-label="这一行货的评论" data-tip="这一行货的评论' + (n ? '（' + n + ' 条）' : '') + '"' : '') + '>' + ic('msg') + (small ? (n || '') : n ? n + ' 条评论' + (todo ? '' : ' · 已解决') : '加评论') + '</button>';
  }
  /* what goes under a stop in the stop list: the button and, when open, the thread. Used by every page that lists stops */
  P.stopThread = function (trip) {
    var role = S.role();
    return function (s) {
      var anchor = 'stop:' + s.loc + ':' + s.kind, list = S.comments(trip.id, anchor, role.id);
      if (!list.length && (!S.canComment(role.id, trip, anchor) || (s.act && s.act.depart != null))) return '';      // nothing said, and the truck has left
      var open = cmOpen(trip, anchor, list);
      return '<div class="stop-x">' + cmBtn(trip, anchor, list, open) + (open ? P.thread(trip, anchor) : '') + '</div>';
    };
  };
  A['cm-toggle'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), anchor = el.getAttribute('data-anchor'), k = cmKey(trip, anchor);
    V.cm.open[k] = !cmOpen(trip, anchor, S.comments(trip.id, anchor, S.role().id));
    TS.app.render();
    if (V.cm.open[k]) { var i = document.getElementById('cm-new-' + k); if (i) i.focus(); }
  };
  A['cm-reply'] = function (el) {
    V.cm.reply = el.getAttribute('data-id') || null;
    TS.app.render();
    if (V.cm.reply) { var i = document.getElementById('cm-re-' + el.getAttribute('data-trip') + '-' + V.cm.reply); if (i) i.focus(); }
  };
  /* who is most likely to answer: the writer of the comment replied to, the dock at that step, or the other office */
  function cmTarget(trip, anchor, c) {
    var role = S.role(), people = S.people(trip).filter(function (p) { return !same(p, role); });
    if (c.parent) {
      var th = trip.comments.filter(function (x) { return (x.id === c.parent || x.parent === c.parent) && !same(x, role); });
      if (th.length) return { role: th[th.length - 1].role, branch: th[th.length - 1].branch };
    }
    var a = anchor.split(':');
    if (a[0] === 'stop' && role.kind !== 'wh') {
      var dock = people.filter(function (p) { return p.role === TS.whRole(a[1]) && p.branch === TS.hubOf(a[1]) && S.canSee(p.role, trip, p.branch); })[0];
      if (dock) return dock;
    }
    var ops = people.filter(function (p) { return TS.ROLES[p.role].kind === 'ops'; });
    return ops.filter(function (p) { return TS.ROLES[p.role].co !== role.co; })[0] || ops[0] || null;
  }
  A['cm-send'] = function (el) {
    var input = el.tagName === 'INPUT' ? el : document.getElementById(el.getAttribute('data-for')), text = input ? input.value.trim() : '';
    if (!text) { U.toast('先写一句话再发送。', { tone: 'warn' }); if (input) input.focus(); return; }
    var id = el.getAttribute('data-trip'), anchor = el.getAttribute('data-anchor'), trip = S.trip(id);
    if (!S.canComment(S.role().id, trip, anchor)) return;
    input.value = '';
    var c = S.addComment(id, anchor, text, el.getAttribute('data-parent') || null), to = cmTarget(trip, anchor, c);
    V.cm.reply = null; V.cm.open[cmKey(trip, anchor)] = true;
    TS.app.render();
    var said = c.parent ? '回复已发出，相关的人会收到通知。' : '评论已发出，相关的人会收到通知。';
    if (to) U.handoff(said, to, S.canSee(to.role, trip, to.branch || null) ? '#/trip/' + id + '?f=route' : ''); else U.toast(said);
  };
  A['cm-resolve'] = function (el) {
    S.resolveComment(el.getAttribute('data-trip'), el.getAttribute('data-id'), el.getAttribute('data-on') === '1');
    TS.app.render();
  };

  /* ================================================================== header */
  /* everything that can be done to a trip besides its next step, behind "⋯" */
  function menuActs(trip, role) {
    var id = trip.id, out = '';
    function item(icon, label, act, data, cls) {
      var d = '';
      Object.keys(data).forEach(function (k) { d += ' data-' + k + '="' + esc(data[k]) + '"'; });
      return '<button type="button" class="meitem ' + (cls || '') + '" data-act="' + act + '"' + d + '>' + ic(icon) + label + '</button>';
    }
    if (S.can(role.id, 'edit', trip)) out += item('edit', '编辑', 'go', { to: '#/edit/' + id });
    if (S.can(role.id, 'confirm', trip)) out += item('check', trip.status === 'open' ? '停止共享，确认车次' : '不共享，直接确认', 'confirm-trip', { trip: id });
    if (S.can(role.id, 'unpublish', trip)) out += item('left', '撤回共享', 'unpublish', { trip: id });
    if (running(trip)) out += item('file', 'DO 派车单', 'do-open', { trip: id });
    if (S.can(role.id, 'cw', trip)) out += item('upload', 'Push to ' + TS.CFG.erp, 'go', { to: '#/cw/' + id });
    if (S.can(role.id, 'report', trip)) out += item('clock', '报告延误', 'delay-open', { trip: id }) + item('alert', '报告异常', 'exc-report-open', { trip: id });
    if (role.kind === 'ops' && role.co === trip.owner && role.branch === trip.branch) out += item('plus', '复制成新车次', 'trip-copy', { trip: id });
    if (S.can(role.id, 'cancel', trip)) out += item('x', '取消车次', 'trip-cancel-open', { trip: id }, 'danger');
    return out;
  }
  A['trip-menu'] = function (el) { var t = S.trip(el.getAttribute('data-trip')); if (t) U.pop(el, 'me', menuActs(t, S.role())); };
  function hidden(trip, role) {
    var why, btn = U.btn('返回', 'go', { to: role.home }, 'primary');
    if (role.kind === 'ops' && !S.touches(trip, role.branch) && S.canSee(role.id, trip, trip.branch)) {
      why = '它不经过 ' + role.branch + '，由 ' + trip.branch + ' 站处理。';
      btn = U.btn('切到 ' + trip.branch + ' 站', 'seat', { role: role.id, branch: trip.branch, to: '#/trip/' + trip.id }, 'primary', 'swap') + U.btn('返回', 'go', { to: role.home });
    } else why = office(role) ? '对方发布空位后才会出现。' : role.kind === 'wh' ? '仓库只看到在本仓装卸、已经确认的车。' : '司机只看到已经确认的行程。';
    return '<div class="page">' + U.empty('lock', '这趟车现在不对你开放', why, '<div class="a">' + btn + '</div>') + '</div>';
  }

  /* =============================================================== manifest */
  function manifest(trip, role) {
    var off = office(role), lines = E.cargoOf(trip), shNo = {};
    if (!lines.length) return note('', 'info', '这趟车还没有货。' + (S.can(role.id, 'edit', trip) ? '<div class="a">' + U.btn('去配车', 'go', { to: '#/plan' }, 'small primary', 'box') + '</div>' : ''));
    if (off && role.co === 'AGS' && S.cwRelevant(trip)) S.cwOf(trip).shipments.forEach(function (x) { shNo[x.cargo] = x.no; });
    return '<div class="rows">' + lines.map(function (c) {
      var v = S.cargoView(role.id, c, trip), b = role.co === c.owner && off && c.booking ? S.booking(c.booking) : null, pt = E.ptype(c), n = c.actual == null ? c.pallets : c.actual;
      var anchor = 'line:' + c.id, th = off ? S.comments(trip.id, anchor, role.id) : [], open = off && cmOpen(trip, anchor, th), leg = '';
      if (b) {
        var st = S.bookingState(b), legs = st.links.length + (st.next ? 1 : 0), k = st.links.map(function (l) { return l.trip.id; }).indexOf(trip.id) + 1;
        if (legs > 1) leg = '<span>第 ' + k + ' 段 / 共 ' + legs + ' 段</span>';
      }
      return '<div class="row line" data-row-cargo="' + c.id + '"><span class="qty ' + TS.CO[c.owner].cls + '"><b>' + n + '</b>板</span>' +
        '<div class="g"><b>' + (v.ref || v.desc ? esc([v.ref, v.desc].filter(Boolean).join(' · ')) : TS.CO[c.owner].name + ' 的货') + '</b><small>' + U.co(c.owner) + '<span>' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + '</span><span>' + E.num(c.weight) + ' lbs</span>' +
        (pt.id === 'std' ? '' : '<span>' + pt.name + '</span>') + (c.stackable ? '<span>可叠</span>' : '') + (c.actual != null && c.actual !== c.pallets ? '<span class="warn-t">计划 ' + c.pallets + ' 板</span>' : '') + leg + (shNo[c.id] ? '<span>' + esc(shNo[c.id]) + '</span>' : '') + '</small></div>' +
        '<div class="a">' + (b ? '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '">' + b.id + '</button>' : '') + (off ? cmBtn(trip, anchor, th, open, true) : '') + '</div></div>' +
        (open ? '<div class="row-x">' + P.thread(trip, anchor) + '</div>' : '');
    }).join('') + '</div><p class="tbl-foot">共 ' + sum(lines, function (c) { return c.actual == null ? c.pallets : c.actual; }) + ' 板 · ' + E.num(sum(lines, function (c) { return c.weight; })) + ' lbs</p>';
  }

  /* ========================================================== share requests */
  var HIST = { submit: '提交申请', resubmit: '修改后重新提交', withdraw: '撤回申请', accept: '接受', changes: '要求修改', reject: '拒绝' };
  function hist(q) {
    return '<ol class="hist">' + q.history.map(function (h) {
      var r = TS.ROLES[h.role];
      return '<li><time>' + E.dt(h.at) + '</time><span><b>' + esc(h.by) + '</b>' + (r ? '（' + r.label + '）' : '') + ' ' + HIST[h.action] + (h.note ? '：' + esc(h.note) : '') + '</span></li>';
    }).join('') + '</ol>';
  }
  function fact(k, v) { return '<div class="slot"><span>' + k + '</span><b>' + v + '</b></div>'; }
  function reqCard(trip, q, role) {
    var v = S.reqView(role.id, q), c = v.cargo, st = TS.REQ_STATUS[q.status], live = q.status === 'pending' || q.status === 'changes';
    var mineCo = role.co === q.from, pt = TS.PALLETS[c.ptype] || TS.PALLETS.std, ownerSeat = TS.seat(TS.opsRole(trip.owner), trip.branch), asker = TS.seat(TS.opsRole(q.from), q.branch);
    var html = '<div class="reqcard ' + q.status + '"><div class="reqcard-h">' + U.co(q.from) + '<b>' + c.pallets + ' 板 · ' + TS.LOCS[c.from].code + ' → ' + TS.LOCS[c.to].code + '</b>' + U.pill(st.tone, st.label) + '<span class="sp"></span><small class="soft">' + q.id + '</small></div>';
    if (q.note && q.status !== 'pending') html += note(q.status === 'accepted' ? 'ok' : 'warn', q.status === 'accepted' ? 'okc' : 'alert', '<b>' + TS.CO[trip.owner].name + '：</b>' + esc(q.note));
    var ev = live ? E.evaluate(trip, S.reqInput(q), { now: S.now() }) : null, fee = ev ? P.feeGuess(trip, ev, Object.assign({}, q.cargo)) : null, acts = '';
    if (ev) html += U.verdict(ev);
    html += '<div class="slots">' + fact('备货', U.readyText(c)) + fact('重量', c.weight != null ? E.num(c.weight) + ' lbs' : '约 ' + E.num(c.pallets * TS.RULES.defaultLbs) + ' lbs') + fact('板型', pt.name + (c.stackable ? ' · 可叠' : '') + (c.fragile ? ' · 易碎' : '')) +
      (ev ? fact('预计送达', E.dt(ev.plan.etaDest)) + fact('搭车费' + (fee.quoted ? '' : '（估算）') + ' ' + U.q(fee.formula), E.usd(fee.amount) + ' · ' + TS.SETTLE[c.settle || 'bill'].short) : fact('结算', TS.SETTLE[c.settle || 'bill'].short)) + '</div>';
    if (c.note) html += '<p class="soft">' + ic('msg') + ' ' + esc(c.note) + '</p>';
    if (ev) {
      html += '<details class="why"' + (ev.level === 'ok' ? '' : ' open') + '><summary>判断依据</summary>' + U.impact(ev) + U.reasons(ev) + '</details>' + U.loadPanel(trip, ev.lp, { noBasis: true, noBlockNote: true, dim: function (x) { return x.id !== '__new'; } });
      if (S.can(role.id, 'decide', trip)) {
        acts = (ev.level === 'ok' ? U.btn('接受', 'req-accept', { req: q.id }, 'primary', 'check') : ev.level === 'review' ? U.btn('接受…', 'req-decide-open', { req: q.id, mode: 'accept' }, 'primary', 'check')
          : '<span data-tip="现在不匹配，可以要求对方修改"><button type="button" class="btn primary" disabled>' + ic('check') + '接受</button></span>') +
          U.btn('要求修改', 'req-decide-open', { req: q.id, mode: 'changes' }, '', 'edit') + U.btn('拒绝', 'req-decide-open', { req: q.id, mode: 'reject' }, 'ghost danger', 'x');
      } else if (role.co === trip.owner) acts = '<span class="soft">' + (q.status === 'pending' ? '由 ' + ownerSeat.label + ' 审批' : '等 ' + asker.label + ' 修改') + '</span>';
      if (S.can(role.id, 'revise', trip)) acts += U.btn('修改申请', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'primary', 'edit');
      if (S.can(role.id, 'withdraw', trip)) {
        var task = S.tripTasks(trip.id, role.id).filter(function (t) { return t.type === 'approve_request' && t.status === 'open'; })[0];
        acts += (task ? U.btn('提醒审批', 'nudge', { task: task.id }, '', 'bell') : '') + U.btn('撤回申请', 'req-withdraw', { req: q.id }, 'ghost danger');
      }
      if (acts) html += '<div class="reqcard-a">' + acts + '</div>';
    }
    var own = mineCo && (c.booking || c.client || c.bill != null) ? U.kv([
      c.booking ? ['订单', '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + c.booking + '">' + c.booking + '</button>'] : null,
      c.client || c.bill != null ? ['客户' + U.priv(q.from), esc(c.client || '—') + (c.bill != null ? ' · ' + E.usd(c.bill) : '')] : null]) : '';
    return html + '<details class="why"><summary>记录</summary>' + own + hist(q) + '</details></div>';
  }
  function sharePanel(trip, role) {
    if (!office(role)) return '';
    var reqs = S.reqsOf(trip.id), q = S.activeReq(trip.id), own = role.co === trip.owner, sh = trip.share, other = TS.CO[TS.other(trip.owner)].name, body = '';
    if (sh.publishedAt != null && (trip.status === 'open' || trip.status === 'pending')) {
      body += '<div class="slots">' + fact('开放', (trip.status === 'open' ? E.openPositions(trip) : sh.positions) + ' 板' + (sh.reserve ? '（自己预留 ' + sh.reserve + '）' : '')) + (sh.deadline != null ? fact('申请截止', E.dt(sh.deadline)) : '') +
        fact('加停', [sh.allowPickup ? '可加提货' : '', sh.allowDrop ? '可加送货' : ''].filter(Boolean).join('、') || '不加停') + '</div>' + (sh.note ? '<p class="soft">' + ic('msg') + ' ' + esc(sh.note) + '</p>' : '');
    }
    if (trip.status === 'draft' || trip.status === 'ready') {
      body += own ? note('', 'info', '还没有发布，' + other + ' 看不到这趟车。' + (S.can(role.id, 'publish', trip) ? '<div class="a">' + U.btn('发布空位', 'publish-open', { trip: trip.id }, 'primary', 'share') + '</div>' : '')) : note('', 'info', '还没有发布空位。');
    } else if (trip.status === 'open') {
      if (S.can(role.id, 'apply', trip)) body += '<div class="a">' + U.btn('申请搭车', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'primary', 'send') + '</div>';
      else body += '<p class="quietline">' + ic('clock') + (own ? '已发布，等 ' + other + ' 申请' : '由 ' + trip.branch + ' 站申请') + '</p>';
    }
    if (q) body += reqCard(trip, q, role);
    var past = reqs.filter(function (x) { return x !== q; }).reverse();
    if (past.length) body += (q || trip.status === 'open' ? '<h3 class="mini-h">之前的申请</h3>' : '') + past.map(function (x) { return reqCard(trip, x, role); }).join('');
    return body || '<p class="quietline">' + ic('info') + '这趟车没有开放共享</p>';
  }

  var DEC = { accept: ['接受搭车申请', 'check', '确认接受'], changes: ['要求修改申请', 'edit', '发回修改'], reject: ['拒绝搭车申请', 'x', '确认拒绝'] };
  var DEC_CHIPS = { accept: [], changes: ['请减少 1 板，预留位不能释放', '提货时间请提前 30 分钟', '请改搭明天的车'], reject: ['空间已经留给自己的货', '路线不顺路', '时间赶不上'] };
  function decide(reqId, mode, text) {
    var q = S.req(reqId), trip = q && S.trip(q.trip), role = S.role();
    if (!q || !S.can(role.id, 'decide', trip)) { U.closeLayer(); TS.app.render(); U.toast('这个申请已经处理过了。', { tone: 'warn' }); return; }
    if (mode === 'accept' && E.evaluate(trip, S.reqInput(q), { now: S.now() }).level === 'no') { U.closeLayer(); TS.app.render(); U.toast('现在不匹配，不能接受。', { tone: 'warn' }); return; }
    S.decide(reqId, mode, text);
    U.closeLayer(); TS.app.render();
    var asker = { role: TS.opsRole(q.from), branch: q.branch }, from = TS.CO[q.from].name;
    if (mode === 'accept') {
      var n = S.nextStep(trip), k = n ? TS.ROLES[n.role].kind : '';
      U.handoff('已接受，' + from + ' 的 ' + q.cargo.pallets + ' 板加入 ' + trip.id + '。', n || asker, k === 'wh' || k === 'driver' ? TS.ROLES[n.role].home : '#/trip/' + trip.id);
    } else if (mode === 'changes') U.handoff('已要求 ' + from + ' 修改申请。', asker, '#/trip/' + trip.id + '/apply');
    else U.handoff('已拒绝这个申请。', asker, '#/trip/' + trip.id + '?f=share');
  }
  A['req-accept'] = function (el) { decide(el.getAttribute('data-req'), 'accept', ''); };
  A['req-decide-open'] = function (el) {
    var q = S.req(el.getAttribute('data-req')), mode = el.getAttribute('data-mode'), trip = S.trip(q.trip), d = DEC[mode];
    var body = '<input type="hidden" id="rq-id" value="' + q.id + '"><input type="hidden" id="rq-mode" value="' + mode + '">' +
      '<p class="lead">' + U.co(q.from) + ' 申请搭 ' + trip.id + '：<b>' + q.cargo.pallets + ' 板</b> → ' + esc(E.locLabel(q.cargo.to)) + '</p>';
    if (mode === 'accept') body += note('warn', 'alert', '<b>需要人工确认</b>，请看一下：') + U.reasons(E.evaluate(trip, S.reqInput(q), { now: S.now() }), true);
    body += U.field(mode === 'accept' ? '给对方的备注（可选）' : mode === 'changes' ? '要对方改什么' : '拒绝原因', '<input type="text" id="rq-note" data-enter="req-decide-do" placeholder="' + (mode === 'accept' ? '例如 请 18:10 前把货推到 2 号门' : '对方会看到这句话') + '">', { id: 'rq-note', wide: true }) +
      (DEC_CHIPS[mode].length ? chips('rq-note', DEC_CHIPS[mode]) : '') + '<div id="rq-msg"></div>';
    U.modal({ title: d[0], icon: d[1], body: body, foot: U.btn('取消', 'layer-close') + U.btn(d[2], 'req-decide-do', {}, mode === 'reject' ? 'primary danger' : 'primary', d[1]) });
  };
  A['req-decide-do'] = function () {
    var mode = U.val('rq-mode'), text = (U.val('rq-note') || '').trim();
    if (mode !== 'accept' && !text) { document.getElementById('rq-msg').innerHTML = note('err', 'alert', mode === 'changes' ? '请写清楚要对方改什么。' : '请写一下原因，对方会看到。'); return; }
    decide(U.val('rq-id'), mode, text);
  };
  A['req-withdraw'] = function (el) {
    var q = S.req(el.getAttribute('data-req')), trip = S.trip(q.trip);
    if (!S.can(S.role().id, 'withdraw', trip)) return;
    S.withdrawRequest(q.id); TS.app.render();
    U.toast('申请 ' + q.id + ' 已撤回。');
  };

  /* ==================================================================== money */
  /* the part only the viewer's own company sees: what its customers pay, what the truck or the ride costs */
  function internal(trip, role, fee) {
    var co = role.co, own = co === trip.owner, mine = E.cargoOf(trip).filter(function (c) { return c.owner === co; });
    if (!own && !mine.length) return '';
    var rev = sum(mine, function (c) { return c.bill; }), rows = [['向客户收 · ' + mine.length + ' 票', rev ? E.usd(rev) : '未填']], total;
    if (own) {
      var line = Number(trip.cost.linehaul) || 0, got = fee ? fee.amount : 0;
      if (fee) rows.push(['搭车费 · ' + TS.CO[fee.rider].name, E.usd(got)]);
      rows.push(['卡车成本' + (trip.carrier ? ' · ' + esc(trip.carrier) : ''), line ? '−' + E.usd(line) : '未填']);
      total = rev + got - line;
    } else {
      rows.push(['搭车费', fee ? '−' + E.usd(fee.amount) : '—']);
      total = rev - (fee ? fee.amount : 0);
    }
    return U.panel(TS.CO[co].name + ' 内部账', '<div class="money">' + rows.map(function (r) { return '<div class="row"><span>' + r[0] + '</span><b class="num">' + r[1] + '</b></div>'; }).join('') +
      '<div class="row total"><span>毛利（估算）</span><b class="num">' + (mine.length && !rev ? '—' : E.usd(total)) + '</b></div></div>' + (own && trip.cost.note ? '<p class="soft">付款备注：' + esc(trip.cost.note) + '</p>' : '') +
      '<div class="a">' + U.btn('成本分摊到每票货', 'go', { to: '#/alloc/' + trip.id }, 'small', 'layers') + '</div>', { right: U.priv(co), cls: 'internal' });
  }
  function moneyPanel(trip, role) {
    if (!office(role)) return '';
    var fee = S.fee(trip), b = S.bill(trip.id), inv = involved(trip, role.co), body = '', none = (b.status || 'none') === 'none';
    if (!fee) body = '<p class="quietline">' + ic('info') + '没有搭车，不用对账</p>';
    else {
      var payer = TS.CO[fee.rider].name, payee = TS.CO[fee.payee].name, pay = fee.settle === 'pay', stt = TS.BILL_STATUS[b.status || 'none'];
      body += '<div class="feehead"><b class="num">' + E.usd(b.amount != null ? b.amount : fee.amount) + '</b>' + (fee.estimate && none ? '<em class="est">估算</em>' : '') + U.q(b.formula || fee.formula) + '<span class="sp"></span>' + U.pill(stt.tone, stt.label) + '</div>' +
        '<div class="slots">' + fact('主车费用', U.co(trip.owner)) + fact('搭车方付', U.co(fee.rider) + ' ' + fee.pallets + ' 板') + fact('结算', TS.SETTLE[fee.settle].short + ' ' + U.q(pay ? payer + ' 直接付给卡车公司' : payee + ' 开账单，' + payer + ' 确认后结算')) + (b.no ? fact('账单号', b.no) : '') + '</div>';
      var task = S.tripTasks(trip.id, role.id).filter(function (t) { return t.status === 'open' && ['issue_bill', 'confirm_bill', 'settle_bill'].indexOf(t.type) >= 0; })[0];
      if (task && S.mine(task)) {
        body += '<div class="a">' + (task.type === 'issue_bill' ? U.btn((pay ? '出分摊单 ' : '出账 ') + E.usd(fee.amount), 'bill-issue', { trip: trip.id }, 'primary', 'file')
          : task.type === 'confirm_bill' ? U.btn('确认账单 ' + E.usd(b.amount), 'bill-confirm', { trip: trip.id }, 'primary', 'check') : U.btn('标记已结算', 'bill-settle', { trip: trip.id }, 'primary', 'check')) + '</div>';
      } else if (task) body += '<div class="a"><span class="soft">等 ' + S.seatOf(task).label + ' ' + esc(task.title) + '</span>' + U.btn('提醒', 'nudge', { task: task.id }, 'small', 'bell') + '</div>';
      else if (none) body += '<p class="soft">车次完成后出账。</p>';
    }
    if (inv && trip.status !== 'canceled' && (fee || (b.notes && b.notes.length))) {
      var notes = b.notes || [];
      body += '<details class="why"' + (notes.length ? ' open' : '') + '><summary>备注' + (notes.length ? '（' + notes.length + '）' : '') + '</summary>' +
        notes.map(function (n) { return '<div class="fnote"><div class="cm-h"><b>' + esc(n.by) + '</b>' + U.co(n.co) + '<time>' + E.dt(n.at) + '</time></div><p>' + esc(n.text) + '</p></div>'; }).join('') +
        '<div class="cm-new"><input type="text" id="fee-note-' + trip.id + '" data-keep="1" data-enter="bill-note" data-trip="' + trip.id + '" placeholder="两家都能看到" aria-label="写费用备注">' + U.btn('发送', 'bill-note', { trip: trip.id }, 'small', 'send') + '</div></details>';
    }
    return U.panel('搭车费用', body, { right: '<span class="tag">两家都能看到</span>' }) + (inv ? internal(trip, role, fee) : '') + cwPanel(trip, role) +
      '<p class="lockline">' + U.lockcell() + TS.CO[TS.other(role.co)].name + ' 的成本、客户报价和利润</p>';
  }
  A['bill-issue'] = function (el) {
    var id = el.getAttribute('data-trip'), trip = S.trip(id);
    if (!S.fee(trip) || (S.bill(id).status || 'none') !== 'none') { TS.app.render(); return; }
    var b = S.issueBill(id);
    TS.app.render();
    U.handoff((b.mode === 'pay' ? '已出分摊单 ' : '已出账 ') + b.no + '：' + E.usd(b.amount) + '，等 ' + TS.CO[b.payer].name + ' 确认。', S.nextStep(trip), '#/trip/' + id + '?f=money');
  };
  A['bill-confirm'] = function (el) {
    var id = el.getAttribute('data-trip'), b = S.bill(id);
    if (b.status !== 'issued') { TS.app.render(); return; }
    S.confirmBill(id); TS.app.render();
    var said = '已确认账单 ' + b.no + '（' + E.usd(b.amount) + '）。';
    if (S.role().id === 'ags_fin') U.toast(said); else U.handoff(said, { role: 'ags_fin', branch: null }, '#/trip/' + id + '?f=money');
  };
  A['bill-settle'] = function (el) {
    var id = el.getAttribute('data-trip'), b = S.bill(id);
    if (b.status !== 'confirmed') { TS.app.render(); return; }
    S.settleBill(id); TS.app.render();
    U.toast('账单 ' + b.no + ' 已结算。');
  };
  A['bill-note'] = function (el) {
    var id = el.getAttribute('data-trip'), input = document.getElementById('fee-note-' + id), text = input ? input.value.trim() : '';
    if (!text) { U.toast('先写一句备注。', { tone: 'warn' }); if (input) input.focus(); return; }
    input.value = '';
    S.billNote(id, text); TS.app.render();
    U.toast('备注已发出。');
  };

  function cwPanel(trip, role) {
    if (!(office(role) && role.co === 'AGS') || !involved(trip, 'AGS') || trip.status === 'canceled' || !S.can(role.id, 'cw', trip)) return '';
    var cw = S.cwOf(trip), st = TS.CW_STATUS[cw.status], todo = cw.status === 'none' || cw.status === 'stale';
    return U.panel(TS.CFG.erp, '<div class="cw-top">' + U.pill(st.tone, st.label, 'upload') + (cw.consolNo ? '<b class="cw-no">' + esc(cw.consolNo) + '</b>' : '') + '<span class="soft">1 Consol · ' + cw.shipments.length + ' Shipment · ' + (trip.stops.length - 1) + ' Leg</span><span class="sp"></span>' +
      U.btn(cw.status === 'none' ? '填写并推送' : '打开', 'go', { to: '#/cw/' + trip.id }, todo ? 'small primary' : 'small', 'upload') + '</div>', { right: U.priv('AGS'), cls: 'internal' });
  }

  /* ============================================ parties: who does what on this lane */
  var DUTY = [['发起方', '发起车次、发布空位、审批申请、处理异常'], ['搭车方', '提交搭车申请、协调备货、确认费用'], ['装货', '备货、装车、确认实际板数'], ['目的站', '跟进到站、安排收货或转运'],
              ['收货', '收货、确认到货板数'], ['费用', '出账或确认账单、推送 ' + TS.CFG.erp], ['司机', '确认行程、到站和发车打卡、报告延误']];
  function dutyOf(part) { return DUTY.filter(function (d) { return part.indexOf(d[0]) >= 0; }).map(function (d) { return d[1]; }).join('；'); }
  /* every party on this lane on one line: who has the next move, who still has work. A tap addresses the next message */
  function parties(trip, role) {
    var tasks = S.tripTasks(trip.id, role.id), next = S.nextStep(trip), run = running(trip), talk = S.can(role.id, 'message', trip);
    return '<div class="parts">' + S.people(trip).map(function (p) {
      var r = S.seatOf(p), me = same(p, role), k = seatKey(p), mineT = tasks.filter(function (t) { return t.role === p.role && (t.branch || null) === (p.branch || null); });
      var open = mineT.filter(function (t) { return t.status === 'open'; }).length, turn = !!next && !next.wait && next.role === p.role && (next.branch || null) === (p.branch || null);
      var can = talk && !me && !V.internal && (run || office(TS.ROLES[p.role])) && S.canSee(p.role, trip, p.branch || null);
      return '<button type="button" class="part' + (V.msg.to[k] ? ' on' : '') + (turn ? ' turn' : '') + '" data-tip="' + esc(r.person + ' · ' + (dutyOf(p.part) || p.part)) + '"' + (can ? ' data-act="msg-to" data-seat="' + k + '" aria-pressed="' + !!V.msg.to[k] + '"' : ' data-act="tip"') + '>' + U.av(r, 'xs') +
        '<span><b>' + r.label + '</b><small>' + (me ? '你' : turn ? '轮到这一方' : open ? open + ' 件待办' : mineT.length ? '已完成' : esc(p.part)) + '</small></span></button>';
    }).join('') + '</div>';
  }

  /* ================================================================ exceptions */
  var EXC_ICON = { delay: 'clock', qty: 'box', nofit: 'alert', cancel: 'x', other: 'alert' };
  function excPanel(trip, role) {
    var list = trip.exceptions || [], handler = role.kind === 'ops' && role.co === trip.owner && role.branch === trip.branch;
    if (!list.length) return '';
    var owner = TS.seat(TS.opsRole(trip.owner), trip.branch);
    return '<div class="excs">' + list.slice().reverse().map(function (x) {
      var tail = x.info ? '' : x.resolved ? ' · 已处理' + (x.resolution ? '：' + esc(x.resolution) : '') : ' · 等 ' + owner.label + ' 处理';
      return '<div class="exc ' + (x.resolved ? 'done' : 'open') + '">' + ic(x.resolved && !x.info ? 'okc' : EXC_ICON[x.kind] || 'alert') + '<div><b>' + esc(x.text) + '</b><small>' + esc(x.by) + ' · ' + E.dt(x.at) + tail + '</small></div>' +
        (!x.resolved && handler ? U.btn('标记已处理', 'exc-open', { trip: trip.id, exc: x.id }, 'small primary', 'check') : '') + '</div>';
    }).join('') + '</div>';
  }
  A['delay-open'] = function (el) {
    var id = el.getAttribute('data-trip');
    U.modal({ title: '报告延误 · ' + id, icon: 'clock', body: '<input type="hidden" id="dl-trip" value="' + id + '"><div class="fgrid">' +
      U.field('预计晚到', '<select id="dl-min">' + U.opts([[15, '15 分钟'], [30, '30 分钟'], [45, '45 分钟'], [60, '1 小时'], [90, '1.5 小时'], [120, '2 小时']], 30) + '</select>', { id: 'dl-min' }) +
      U.field('原因', '<input type="text" id="dl-note" data-enter="delay-do" placeholder="例如 高速堵车">', { id: 'dl-note' }) + '</div>' + chips('dl-note', ['高速堵车', '装车排队', '天气原因', '车辆检修']),
      foot: U.btn('取消', 'layer-close') + U.btn('通知大家', 'delay-do', {}, 'primary', 'send') });
  };
  A['delay-do'] = function () {
    var id = U.val('dl-trip'), min = Number(U.val('dl-min'));
    S.reportDelay(id, min, (U.val('dl-note') || '').trim());
    U.closeLayer(); TS.app.render();
    U.toast(id + '：预计晚到 ' + min + ' 分钟，已通知所有相关方。');
  };
  A['exc-report-open'] = function (el) {
    var id = el.getAttribute('data-trip');
    U.modal({ title: '报告异常 · ' + id, icon: 'alert', body: '<input type="hidden" id="xr-trip" value="' + id + '"><div class="fgrid">' +
      U.field('是什么情况', '<select id="xr-kind">' + U.opts([['qty', '货量变化'], ['nofit', '装不下'], ['other', '其他']], 'qty') + '</select>', { id: 'xr-kind' }) +
      U.field('具体情况', '<input type="text" id="xr-text" data-enter="exc-report-do" placeholder="例如 少到 1 板，实际只有 2 板">', { id: 'xr-text' }) + '</div>' +
      chips('xr-text', ['少到 1 板', '多出 1 板', '有 1 板超高', '外包装破损，已拍照']) + '<div id="xr-msg"></div>',
      foot: U.btn('取消', 'layer-close') + U.btn('上报', 'exc-report-do', {}, 'primary', 'send') });
  };
  A['exc-report-do'] = function () {
    var id = U.val('xr-trip'), text = (U.val('xr-text') || '').trim(), trip = S.trip(id), role = S.role();
    if (!text) { document.getElementById('xr-msg').innerHTML = note('err', 'alert', '请写一下具体情况。'); return; }
    S.reportException(id, U.val('xr-kind'), text);
    U.closeLayer(); TS.app.render();
    var owner = { role: TS.opsRole(trip.owner), branch: trip.branch };
    if (same(owner, role)) U.toast('异常已记录，并通知了相关方。'); else U.handoff('异常已上报，等发起方运营处理。', owner, '#/trip/' + id + '?f=talk');
  };
  A['exc-open'] = function (el) {
    var id = el.getAttribute('data-trip'), xid = el.getAttribute('data-exc'), trip = S.trip(id), x = (trip.exceptions || []).filter(function (e) { return e.id === xid; })[0];
    if (!x || x.resolved) { TS.app.render(); return; }
    U.modal({ title: '处理异常 · ' + id, icon: 'check', body: '<input type="hidden" id="ex-trip" value="' + id + '"><input type="hidden" id="ex-id" value="' + xid + '">' + note('warn', 'alert', '<b>' + esc(x.text) + '</b><br>' + esc(x.by) + ' · ' + E.dt(x.at)) +
      U.field('怎么处理的', '<input type="text" id="ex-note" data-enter="exc-do" placeholder="相关方都会看到这句话">', { id: 'ex-note', wide: true }) +
      chips('ex-note', ['已和对方确认，按实际板数结算', '已重新排板，可以装下', '剩下的货改到下一趟车']),
      foot: U.btn('取消', 'layer-close') + U.btn('标记已处理', 'exc-do', {}, 'primary', 'check') });
  };
  A['exc-do'] = function () {
    S.resolveException(U.val('ex-trip'), U.val('ex-id'), (U.val('ex-note') || '').trim());
    U.closeLayer(); TS.app.render();
    U.toast('异常已处理，已通知相关方。');
  };

  /* ============================================================ conversation */
  var QUICK = { ops: ['车到仓了吗？', '预计几点到站？'], fin: ['费用已核对'], wh: ['货已备好', '车到了，正在装车', '门口排队，大约等 20 分钟'], driver: ['大约 15 分钟后到仓', '已到门口', '路上堵车，会晚一点'] };
  function fdItem(trip, a, role) {
    var r = TS.seat(a.role, a.branch), time = '<time>' + E.dt(a.at) + '</time>';
    if (a.kind === 'sys') return '<div class="fd sys"><span class="av xs sys">' + ic('spark') + '</span><span class="x">' + esc(a.text) + '</span>' + time + '</div>';
    var lock = a.aud !== 'all' && a.aud !== 'ops' ? '<span class="lock">' + ic('lock') + '仅 ' + TS.CO[a.aud].name + ' 可见</span>' : '';
    var mineTo = a.to && a.to.indexOf(role.id + '@' + (role.branch || '')) >= 0;
    var to = a.to && a.to.length ? '<span class="to' + (mineTo ? ' me' : '') + '">' + ic('send') + '发给 ' + a.to.map(function (k) { return keySeat(k).label; }).join('、') + (mineTo ? '（你）' : '') + '</span>' : '';
    var x = a.kind === 'exc' ? '<div class="x">' + ic('alert') + '<span>' + esc(a.text) + '</span></div>'
      : a.kind === 'cmt' ? '<div class="x"><small>' + ic('msg') + esc(S.anchorLabel(trip, a.anchor, role.id)) + '</small>' + esc(a.text) + '</div>' : '<div class="x">' + esc(a.text) + '</div>';
    return '<div class="fd ' + a.kind + (same(a, role) ? ' mine' : '') + (mineTo ? ' tome' : '') + '">' + U.av(r, 'xs') + '<div><div class="h"><b>' + esc(a.who) + '</b><span class="r">' + r.label + '</span>' + lock + to + time + '</div>' + x + '</div></div>';
  }
  function feedPanel(trip, role) {
    var tab = V.msg.tab, off = office(role), inner = V.internal && off, to = Object.keys(V.msg.to);
    var list = S.feed(trip.id, role.id).filter(function (a) { return tab === 'all' || ['msg', 'cmt', 'exc'].indexOf(a.kind) >= 0; });
    var body = '<div class="feedbox" id="feedbox">' + (list.length ? list.map(function (a) { return fdItem(trip, a, role); }).join('') : '<p class="soft">还没有消息</p>') + '</div>';
    if (S.can(role.id, 'message', trip)) {
      body += '<div class="composer"><div class="row"><input type="text" id="msg-text" data-keep="1" data-enter="msg-send" data-trip="' + trip.id + '" placeholder="' + (inner ? '内部备注，只有 ' + TS.CO[role.co].name + ' 看得到' : to.length ? '发给 ' + to.map(function (k) { return keySeat(k).label; }).join('、') : '发给所有人') + '" aria-label="写消息">' +
        U.btn('发送', 'msg-send', { trip: trip.id }, 'primary', 'send') + '</div><div class="quick">' +
        (QUICK[role.kind] || []).map(function (t) { return '<button type="button" class="chip" data-act="fill" data-for="msg-text" data-text="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') +
        (off ? '<span class="sp"></span><label class="check"><input type="checkbox" id="msg-internal" data-in="msg-internal"' + (V.internal ? ' checked' : '') + '>内部备注</label>' : '') + '</div></div>';
    }
    return U.panel('消息', body, { right: U.seg('feed-tab', 'tab', [['talk', '消息'], ['all', '全部记录']], tab, '筛选') });
  }
  A['feed-tab'] = function (el) { V.msg.tab = el.getAttribute('data-v'); TS.app.render(); };
  A['msg-to'] = function (el) { var k = el.getAttribute('data-seat'); if (!k) V.msg.to = {}; else if (V.msg.to[k]) delete V.msg.to[k]; else V.msg.to[k] = 1; TS.app.render(); };
  A['msg-internal'] = function (el, ev) { if (ev.type !== 'change') return; V.internal = el.checked; if (V.internal) V.msg.to = {}; TS.app.render(); };
  A['msg-send'] = function (el) {
    var id = el.getAttribute('data-trip'), input = document.getElementById('msg-text'), text = input ? input.value.trim() : '', role = S.role(), trip = S.trip(id);
    if (!text) { U.toast('先写一句话再发送。', { tone: 'warn' }); if (input) input.focus(); return; }
    if (!S.can(role.id, 'message', trip)) return;
    var internalOn = V.internal && office(role);
    input.value = '';
    var sent = S.message(id, text, { internal: internalOn, to: internalOn ? [] : Object.keys(V.msg.to) }) || [];
    V.msg.to = {};
    TS.app.render();
    var again = document.getElementById('msg-text'); if (again) again.focus();
    if (sent.length) {
      var p = sent[0].split('@');
      U.handoff('已发给 ' + sent.map(function (k) { return keySeat(k).label; }).join('、') + '。', { role: p[0], branch: p[1] || null }, '#/trip/' + id + '?f=talk');
    }
  };

  /* ================================================================ small acts */
  A.nudge = function (el) {
    var t = S.task(el.getAttribute('data-task'));
    if (!t || t.status !== 'open') { TS.app.render(); return; }
    S.nudge(t.id); TS.app.render();
    var r = S.seatOf(t), k = TS.ROLES[t.role].kind;
    U.handoff('已提醒 ' + r.label + '（' + r.person + '）：' + t.title, { role: t.role, branch: t.branch }, k === 'wh' || k === 'driver' ? TS.ROLES[t.role].home : '#/trip/' + t.trip);
  };
  A['order-auto'] = function (el) {
    var ctx = el.getAttribute('data-ctx');
    if (ctx === 'form') P.formAutoOrder(); else S.autoOrder(ctx.split(':')[1]);
    TS.app.render();
    U.toast('已恢复智能排列。');
  };
  A['trip-cancel-open'] = function (el) {
    var id = el.getAttribute('data-trip');
    U.modal({ title: '取消车次 ' + id, icon: 'x', body: '<input type="hidden" id="cx-trip" value="' + id + '">' +
      note('warn', 'alert', '<b>取消后不能恢复。</b>车上的订单会回到「待配车」。') +
      U.field('取消原因', '<input type="text" id="cx-why" data-enter="trip-cancel-do" placeholder="相关方都会看到">', { id: 'cx-why', wide: true }) + chips('cx-why', ['货量不足，并到明天的车', '车辆故障', '客户改期']),
      foot: U.btn('先不取消', 'layer-close') + U.btn('确认取消车次', 'trip-cancel-do', {}, 'primary danger', 'x') });
  };
  A['trip-cancel-do'] = function () {
    var id = U.val('cx-trip');
    if (!S.can(S.role().id, 'cancel', S.trip(id))) { U.closeLayer(); return; }
    S.cancelTrip(id, (U.val('cx-why') || '').trim());
    U.closeLayer(); TS.app.render();
    U.toast(id + ' 已取消，已通知相关方。');
  };

  /* ================================================================= the page */
  var TABS = [['load', '总览'], ['route', '路线'], ['cargo', '货物'], ['share', '搭车'], ['money', '费用'], ['talk', '沟通']];
  var ALSO = { cw: 'money', feed: 'talk', parties: 'talk', exc: 'talk' };
  P.trip = function (id) {
    var role = S.role(), trip = S.trip(id), off = office(role);
    if (!trip) return '<div class="page">' + U.empty('truck', '找不到车次 ' + esc(id), '', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    if (!S.canSee(role.id, trip)) return hidden(trip, role);
    if (V.msg.trip !== trip.id) V.msg = { trip: trip.id, to: {}, tab: 'talk' };
    var lp = E.loadPlan(trip), day = E.tripDay(trip), tabs = TABS.filter(function (t) { return off || (t[0] !== 'share' && t[0] !== 'money'); });
    var tab = ALSO[V.q.f] || V.q.f || 'load';
    if (!tabs.some(function (t) { return t[0] === tab; })) tab = 'load';
    var myTask = S.tripTasks(trip.id, role.id).filter(function (t) { return t.status === 'open' && S.mine(t); }).sort(function (a, b) { return a.due - b.due; })[0];
    var d = role.kind === 'driver' && running(trip) && trip.status !== 'done' ? S.driverNext(trip) : null;
    var nextBtn = myTask ? U.taskActs(myTask) : S.can(role.id, 'apply', trip) ? U.btn('申请搭车', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'send')
      : d && !d.waiting ? U.btn(d.label, 'driver-step', { trip: trip.id }, 'small primary', 'check') : '';
    var count = { share: S.activeReq(trip.id) ? 1 : 0, talk: S.openExceptions(trip).length };

    var html = '<div class="page trip"><a class="back" href="' + (off ? '#/trips' : role.home) + '">' + ic('left') + (off ? '车次' : '返回') + '</a>' +
      '<section class="triphead"><div class="th-top"><h1>' + U.lane(trip) + '</h1>' + U.status(trip) + U.flags(trip) + '<span class="sp"></span>' +
      (menuActs(trip, role) ? '<button type="button" class="btn menu" data-act="trip-menu" data-trip="' + trip.id + '" aria-haspopup="dialog">' + ic('dots') + '更多</button>' : '') + '</div>' +
      '<p class="th-sub">' + U.co(trip.owner, '的车') + '<b>' + trip.id + '</b><span>' + E.dateFull(day) + ' ' + E.hm(trip.stops[0].arrive) + ' 装车</span><span>' + E.veh(trip).short + '</span>' + (trip.carrier ? '<span>' + esc(trip.carrier) + '</span>' : '') + (trip.driver ? '<span>' + esc(trip.driver) + '</span>' : '') + '</p>' +
      U.flow(trip) + U.next(trip, nextBtn) + '</section>' + P.tabs(tabs.map(function (t) { return [t[0], '#/trip/' + trip.id + (t[0] === 'load' ? '' : '?f=' + t[0]), t[1], count[t[0]]]; }), tab);

    if (tab === 'load') html += U.panel('', U.strip(trip) + U.loadPanel(trip, lp, { drag: S.can(role.id, 'order', trip) ? 'trip:' + trip.id : null, toggle: true }), { id: 'load' });
    else if (tab === 'route') html += U.panel('', '<div class="maprow"><div class="g">' + U.map(trip, { truck: true }) + '<div class="a">' + U.navLink(trip.stops) + '</div></div><div class="g">' + U.stops(trip, { after: P.stopThread(trip) }) + '</div></div>', { id: 'route' });
    else if (tab === 'cargo') html += U.panel('', manifest(trip, role), { id: 'cargo' });
    else if (tab === 'share') html += U.panel('', sharePanel(trip, role), { id: 'share' });
    else if (tab === 'money') html += '<div class="stack" id="money">' + moneyPanel(trip, role) + '</div>';
    else html += '<div class="stack" id="talk">' + parties(trip, role) + excPanel(trip, role) + feedPanel(trip, role) + '</div>';
    return html + '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
