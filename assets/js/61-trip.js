/* One trip from plan to bill, laid out the way the work goes: who is on this lane and what each party does
   (参与方与分工), the route with a comment thread on every step, the manifest and the load diagram, the share request,
   the money, and the trip's own conversation, addressed to roles instead of to people in a chat group.
   What each seat sees follows S.canSee / S.cargoView / S.feed: nothing here widens it. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  V.msg = { trip: null, to: {}, tab: 'all' };       // the composer: which roles a message is addressed to, which part of the feed is shown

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
      if (!list.length && !S.canComment(role.id, trip, anchor)) return '';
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
    var said = (c.parent ? '回复已发出' : '评论已发出') + '（' + S.anchorLabel(trip, anchor, S.role().id) + '），相关的人会收到通知。';
    if (to) U.handoff(said, to, S.canSee(to.role, trip, to.branch || null) ? '#/trip/' + id + '?f=route' : ''); else U.toast(said);
  };
  A['cm-resolve'] = function (el) {
    S.resolveComment(el.getAttribute('data-trip'), el.getAttribute('data-id'), el.getAttribute('data-on') === '1');
    TS.app.render();
  };

  /* ================================================================== header */
  function headActs(trip, role) {
    var b = U.btn, id = trip.id, out = '';
    if (S.can(role.id, 'apply', trip)) out += b('申请搭车', 'go', { to: '#/trip/' + id + '/apply' }, 'primary', 'send');
    if (S.can(role.id, 'revise', trip)) out += b('修改申请', 'go', { to: '#/trip/' + id + '/apply' }, 'primary', 'edit');
    if (S.can(role.id, 'publish', trip)) out += b('发布共享空间', 'publish-open', { trip: id }, 'primary', 'share');
    if (S.can(role.id, 'confirm', trip)) out += b(trip.status === 'open' ? '确认车次，关闭申请' : '直接确认，不共享', 'confirm-trip', { trip: id }, '', 'check');
    if (S.can(role.id, 'edit', trip)) out += b('编辑', 'go', { to: '#/edit/' + id }, '', 'edit');
    if (S.can(role.id, 'unpublish', trip)) out += b('撤回共享', 'unpublish', { trip: id }, 'ghost');
    if (running(trip)) out += b('DO 派车单', 'do-open', { trip: id }, '', 'file');
    if (S.can(role.id, 'cw', trip)) out += b(TS.CFG.erp, 'go', { to: '#/cw/' + id }, '', 'upload');
    if (role.kind === 'ops' && role.co === trip.owner && role.branch === trip.branch) out += b('复制为新车次', 'trip-copy', { trip: id }, 'ghost', 'plus');
    if (S.can(role.id, 'cancel', trip)) out += b('取消车次', 'trip-cancel-open', { trip: id }, 'ghost danger', 'x');
    return out;
  }
  function hidden(trip, role) {
    var why, btn = U.btn('返回', 'go', { to: role.home }, 'primary');
    if (role.kind === 'ops' && !S.touches(trip, role.branch) && S.canSee(role.id, trip, trip.branch)) {
      why = '这趟车不经过 ' + role.branch + ' 站。它从 ' + trip.branch + ' 站出发（' + esc(E.lane(trip)) + '），由 ' + trip.branch + ' 站的同事处理。';
      btn = U.btn('切换到 ' + trip.branch + ' 站查看', 'seat', { role: role.id, branch: trip.branch, to: '#/trip/' + trip.id }, 'primary', 'swap') + U.btn('返回', 'go', { to: role.home });
    } else if (office(role)) why = '这趟车还没有对外发布，上面也没有你们的货。对方发布共享空间后，它才会出现在你这里。';
    else if (role.kind === 'wh') why = '这趟车不在你的仓库装卸，或者还没有确认。仓库只会看到和本仓有关、已经确认的车次。';
    else why = '司机只会看到已经确认的行程。';
    return '<div class="page">' + U.empty('lock', '这趟车现在不对你开放', why, '<div class="a">' + btn + '</div>') + '</div>';
  }

  /* =============================================================== manifest */
  function manifest(trip, role) {
    var off = office(role), lines = E.cargoOf(trip), ags = off && role.co === 'AGS' && S.cwRelevant(trip), shNo = {};
    if (ags) S.cwOf(trip).shipments.forEach(function (x) { shNo[x.cargo] = x.no; });
    var cols = 6 + (off ? 3 : 0) + (ags ? 1 : 0);
    var head = '<tr><th>#</th><th>货主</th>' + (off ? '<th>订单 Booking</th>' : '') + '<th>运单号 · 货物</th><th class="r">板数</th><th>板型 · 重量</th><th>装 → 卸</th>' +
      (ags ? '<th>Shipment #</th>' : '') + (off ? '<th>客户 · 向客户收 ' + ic('lock') + '</th><th><span class="sr">评论</span></th>' : '') + '</tr>';
    var rows = lines.map(function (c, i) {
      var v = S.cargoView(role.id, c, trip), own = role.co === c.owner, b = own && off && c.booking ? S.booking(c.booking) : null, pt = E.ptype(c);
      var anchor = 'line:' + c.id, th = off ? S.comments(trip.id, anchor, role.id) : [], open = off && cmOpen(trip, anchor, th), bk = '';
      if (off) {
        if (b) {
          var st = S.bookingState(b), legs = st.links.length + (st.next ? 1 : 0), k = st.links.map(function (l) { return l.trip.id; }).indexOf(trip.id) + 1;
          bk = '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + b.id + '" data-tip="查看订单">' + b.id + '</button>' + (legs > 1 ? '<small>第 ' + k + ' 段 / 共 ' + legs + ' 段</small>' : '');
        } else bk = own ? '<span class="soft">—</span>' : U.lockcell('对方的订单号不对你开放');
        if (c.req) bk += '<small>申请 ' + c.req + '</small>';
      }
      var what = v.ref || v.desc ? '<b>' + esc(v.ref || '未填运单号') + '</b>' + (v.desc ? '<small>' + esc(v.desc) + '</small>' : '') : '<span class="soft">' + TS.CO[c.owner].name + ' 的货</span>';
      var qty = c.actual == null ? '<b>' + c.pallets + '</b>' : c.actual !== c.pallets ? '<b class="warn-t">' + c.actual + '</b><small>计划 ' + c.pallets + '</small>' : '<b>' + c.actual + '</b><small>已装车</small>';
      return '<tr data-row-cargo="' + c.id + '"><td class="soft">' + (i + 1) + '</td><td>' + U.co(c.owner) + '</td>' + (off ? '<td>' + bk + '</td>' : '') + '<td>' + what + '</td><td class="r">' + qty + '</td>' +
        '<td>' + pt.name + (c.stackable ? ' · 可叠' : '') + '<small>' + E.num(c.weight) + ' lbs</small></td><td>' + U.od(c) + '</td>' +
        (ags ? '<td>' + (c.owner === 'AGS' ? (shNo[c.id] ? '<b>' + esc(shNo[c.id]) + '</b>' : '<span class="soft">未推送</span>') : '<span class="soft">—</span>') + '</td>' : '') +
        (off ? '<td>' + (own ? esc(v.client || '—') + (v.bill != null ? '<small>' + E.usd(v.bill) + '</small>' : '') : U.lockcell()) + '</td><td class="r">' + cmBtn(trip, anchor, th, open, true) + '</td>' : '') + '</tr>' +
        (open ? '<tr class="cmrow"><td colspan="' + cols + '">' + P.thread(trip, anchor) + '</td></tr>' : '');
    }).join('');
    if (!lines.length) return note('', 'info', '这趟车还没有货物。' + (S.can(role.id, 'edit', trip) ? '点右上角「编辑」加货，或者在工作台把订单配到这趟车上。' : ''));
    return '<div class="tablewrap"><table class="tbl manifest"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="tbl-foot">共 ' + lines.length + ' 行 · ' + sum(lines, function (c) { return c.pallets; }) + ' 板 · ' + E.num(sum(lines, function (c) { return c.weight; })) + ' lbs' +
      (off ? ' · 每一行是一条订单（Booking）在这趟车上的一段；鼠标移到某一行，车厢图里对应的货会亮起来' : '') + '</p>';
  }

  /* ========================================================== share requests */
  var HIST = { submit: '提交申请', resubmit: '修改后重新提交', withdraw: '撤回申请', accept: '接受', changes: '要求修改', reject: '拒绝' };
  function hist(q) {
    return '<ol class="hist">' + q.history.map(function (h) {
      var r = TS.ROLES[h.role];
      return '<li><time>' + E.dt(h.at) + '</time><span><b>' + esc(h.by) + '</b>' + (r ? '（' + r.label + '）' : '') + ' ' + HIST[h.action] + (h.note ? '：' + esc(h.note) : '') + '</span></li>';
    }).join('') + '</ol>';
  }
  function reqCard(trip, q, role) {
    var v = S.reqView(role.id, q), c = v.cargo, st = TS.REQ_STATUS[q.status], live = q.status === 'pending' || q.status === 'changes';
    var mineCo = role.co === q.from, own = role.co === trip.owner, pt = TS.PALLETS[c.ptype] || TS.PALLETS.std;
    var ownerSeat = TS.seat(TS.opsRole(trip.owner), trip.branch), asker = TS.seat(TS.opsRole(q.from), q.branch);
    var html = '<div class="reqcard ' + q.status + '"><div class="reqcard-h"><b class="tid">' + q.id + '</b>' + U.co(q.from, '申请搭车') + U.pill(st.tone, st.label) +
      '<span class="soft">' + esc(q.by) + ' · ' + E.dt(q.at) + ' 提交</span></div>';
    html += '<div class="prog"><span class="done">' + asker.label + ' 已提交</span><i></i><span class="' + (q.status === 'pending' ? 'now' : 'done') + '">' + ownerSeat.label + (q.status === 'pending' ? ' 审批中' : ' 已处理') + '</span><i></i>' +
      '<span class="' + (q.status === 'pending' ? '' : q.status === 'accepted' ? 'done' : q.status === 'changes' ? 'now' : 'bad') + '">' + (q.status === 'pending' ? '结果' : q.status === 'changes' ? '等 ' + asker.label + ' 修改' : st.label) + '</span></div>';
    if (q.note && q.status !== 'pending') {
      html += note(q.status === 'accepted' ? 'ok' : 'warn', q.status === 'accepted' ? 'okc' : 'alert',
        '<b>' + TS.CO[trip.owner].name + (q.status === 'changes' ? ' 要求修改：' : q.status === 'rejected' ? ' 的答复：' : ' 的备注：') + '</b>' + esc(q.note));
    }
    var facts = U.kv([
      ['货', '<b>' + c.pallets + ' 板</b> · ' + pt.name + ' ' + pt.size + ' in' + (c.stackable ? ' · 可堆叠' : '') + (c.fragile ? ' · 易碎' : '') + ' · ' + (c.weight != null ? E.num(c.weight) + ' lbs' : '约 ' + E.num(c.pallets * TS.RULES.defaultLbs) + ' lbs')],
      ['从 → 到', esc(E.locLabel(c.from)) + ' → ' + esc(E.locLabel(c.to))],
      ['备货', U.readyText(c)],
      c.ref || c.desc ? ['运单号 · 货物', esc([c.ref, c.desc].filter(Boolean).join(' · '))] : null,
      ['结算', '<b>' + TS.SETTLE[c.settle || 'bill'].short + '</b>' + (c.quote != null ? ' · 双方议定 ' + E.usd(c.quote) : ' · 按结算规则计算')],
      c.note ? ['备注', esc(c.note)] : null,
      mineCo && c.booking ? ['订单', '<button type="button" class="tid sm" data-act="bk-open" data-bk="' + c.booking + '">' + c.booking + '</button>'] : null,
      mineCo && (c.client || c.bill != null) ? ['客户 · 向客户收' + U.priv(q.from), esc(c.client || '—') + (c.bill != null ? ' · ' + E.usd(c.bill) : '')] : null
    ]);
    if (live) {
      var ev = E.evaluate(trip, S.reqInput(q), { now: S.now() }), fee = P.feeGuess(trip, ev, Object.assign({}, q.cargo)), acts = '';
      html += '<div class="req-grid"><div class="g">' + facts + '<div class="feeline"><span>预计搭车费</span><b class="num">' + E.usd(fee.amount) + '</b><small>' + esc(fee.formula) + (fee.quoted ? '' : ' · 估算') + '</small></div>' +
        U.verdict(ev) + U.impact(ev) + U.reasons(ev) + '</div><div class="g"><h4 class="sect">' + ic('grid') + '加上这批货以后</h4>' +
        U.loadPanel(trip, ev.lp, { noBasis: true, noBlockNote: true, dim: function (x) { return x.id !== '__new'; } }) + '</div></div>';
      if (S.can(role.id, 'decide', trip)) {
        acts = (ev.level === 'ok' ? U.btn('接受', 'req-accept', { req: q.id }, 'primary', 'check') : ev.level === 'review' ? U.btn('接受…', 'req-decide-open', { req: q.id, mode: 'accept' }, 'primary', 'check')
          : '<span data-tip="现在明显不匹配，不能接受；可以要求对方修改"><button type="button" class="btn primary" disabled>' + ic('check') + '接受</button></span>') +
          U.btn('要求修改', 'req-decide-open', { req: q.id, mode: 'changes' }, '', 'edit') + U.btn('拒绝', 'req-decide-open', { req: q.id, mode: 'reject' }, 'ghost danger', 'x');
      } else if (own) acts = '<span class="soft">' + (q.status === 'pending' ? '由 ' + ownerSeat.label + '（' + esc(ownerSeat.person) + '）审批' : '等 ' + asker.label + ' 修改后重新提交') + '</span>';
      if (S.can(role.id, 'revise', trip)) acts += U.btn('修改申请', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'primary', 'edit');
      if (S.can(role.id, 'withdraw', trip)) {
        var task = S.tripTasks(trip.id, role.id).filter(function (t) { return t.type === 'approve_request' && t.status === 'open'; })[0];
        acts += (task ? U.btn('提醒 ' + TS.CO[trip.owner].name + ' 审批', 'nudge', { task: task.id }, '', 'bell') : '') + U.btn('撤回申请', 'req-withdraw', { req: q.id }, 'ghost danger');
      }
      if (acts) html += '<div class="reqcard-a">' + acts + '</div>';
    } else html += facts;
    return html + hist(q) + '</div>';
  }
  function sharePanel(trip, role) {
    if (!office(role)) return '';
    var reqs = S.reqsOf(trip.id), q = S.activeReq(trip.id), own = role.co === trip.owner, sh = trip.share, other = TS.CO[TS.other(trip.owner)].name, body = '';
    if (sh.publishedAt != null && (trip.status === 'open' || trip.status === 'pending')) {
      var t = ['<span class="tag ' + (sh.open ? 'ok' : '') + '">' + ic('share') + '开放 ' + (trip.status === 'open' ? E.openPositions(trip) : sh.positions) + ' 个板位</span>'];
      if (sh.reserve) t.push('<span class="tag">自己预留 ' + sh.reserve + ' 个</span>');
      if (sh.deadline != null) t.push('<span class="tag">' + ic('clock') + '申请截止 ' + E.dt(sh.deadline) + '</span>');
      t.push('<span class="tag">' + (sh.allowPickup ? ic('check') + '可以到对方仓库加提' : ic('x') + '不加提货点') + '</span>');
      t.push('<span class="tag">' + (sh.allowDrop ? ic('check') + '可以就近加送' : ic('x') + '不加送货点') + '</span>');
      body += '<div class="sharebar">' + t.join('') + '</div>' + (sh.note ? '<p class="soft">' + ic('msg') + ' ' + TS.CO[trip.owner].name + ' 的说明：' + esc(sh.note) + '</p>' : '');
    }
    if (trip.status === 'draft' || trip.status === 'ready') {
      body += note('', 'info', own ? '<b>还没有发布。</b>发布后 ' + other + ' ' + trip.branch + ' 站的运营才能看到这趟车并申请；现在预计还能放 ' + E.loadPlan(trip).free + ' 板。' +
        (S.can(role.id, 'publish', trip) ? '<div class="a">' + U.btn('发布共享空间', 'publish-open', { trip: trip.id }, 'small primary', 'share') + '</div>' : '') : '这趟车还没有发布共享空间。');
    } else if (trip.status === 'open') {
      if (S.can(role.id, 'apply', trip)) body += note('sun', 'spark', '<b>你可以申请搭这趟车。</b>填几板货、送到哪，系统马上告诉你能不能搭、为什么。<div class="a">' + U.btn('申请搭车', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'send') + '</div>');
      else if (own) body += note('', 'clock', '已发布，等 ' + other + ' 提交申请。没有人申请，也可以随时点「确认车次」发车。');
      else body += note('', 'info', '这趟车开放共享中。搭车申请由货物出发站（' + trip.branch + ' 站）的运营提交。');
    }
    if (q) body += reqCard(trip, q, role);
    reqs.filter(function (x) { return x !== q; }).reverse().forEach(function (x) { body += reqCard(trip, x, role); });
    if (!body) body = note('', 'info', sh.publishedAt != null ? '共享已经关闭。' : '这趟车没有开放共享。');
    return U.panel('共享空间与搭车申请', body, { icon: 'share', id: 'share', sub: reqs.length ? reqs.length + ' 个申请' : '' });
  }

  var DEC = { accept: ['接受搭车申请', 'check', '确认接受'], changes: ['要求修改申请', 'edit', '发回修改'], reject: ['拒绝搭车申请', 'x', '确认拒绝'] };
  var DEC_CHIPS = { accept: [], changes: ['请减少 1 板，预留位不能释放', '提货时间请提前 30 分钟', '请改搭明天的车'], reject: ['空间已经留给自己的货', '路线不顺路', '时间赶不上'] };
  function decide(reqId, mode, text) {
    var q = S.req(reqId), trip = q && S.trip(q.trip), role = S.role();
    if (!q || !S.can(role.id, 'decide', trip)) { U.closeLayer(); TS.app.render(); U.toast('这个申请已经处理过了，或者不是由你审批。', { tone: 'warn' }); return; }
    if (mode === 'accept' && E.evaluate(trip, S.reqInput(q), { now: S.now() }).level === 'no') { U.closeLayer(); TS.app.render(); U.toast('现在明显不匹配，不能接受。可以要求对方修改。', { tone: 'warn' }); return; }
    S.decide(reqId, mode, text);
    U.closeLayer(); TS.app.render();
    var asker = { role: TS.opsRole(q.from), branch: q.branch }, from = TS.CO[q.from].name;
    if (mode === 'accept') {
      var n = S.nextStep(trip), k = n ? TS.ROLES[n.role].kind : '';
      U.handoff('已接受 ' + from + ' 的申请：' + q.cargo.pallets + ' 板加入 ' + trip.id + '，装卸任务已下发给仓库和司机。', n || asker, k === 'wh' || k === 'driver' ? TS.ROLES[n.role].home : '#/trip/' + trip.id);
    } else if (mode === 'changes') U.handoff('已要求 ' + from + ' 修改申请。', asker, '#/trip/' + trip.id + '/apply');
    else U.handoff('已拒绝这个申请，车次恢复「可申请」。', asker, '#/trip/' + trip.id + '?f=share');
  }
  A['req-accept'] = function (el) { decide(el.getAttribute('data-req'), 'accept', ''); };
  A['req-decide-open'] = function (el) {
    var q = S.req(el.getAttribute('data-req')), mode = el.getAttribute('data-mode'), trip = S.trip(q.trip), d = DEC[mode];
    var body = '<input type="hidden" id="rq-id" value="' + q.id + '"><input type="hidden" id="rq-mode" value="' + mode + '">' +
      '<p class="lead">' + U.co(q.from) + ' 申请搭 ' + trip.id + '：<b>' + q.cargo.pallets + ' 板</b> → ' + esc(E.locLabel(q.cargo.to)) + '</p>';
    if (mode === 'accept') body += note('warn', 'alert', '<b>系统判断：需要人工确认。</b>接受之前请看一下这几项：') + U.reasons(E.evaluate(trip, S.reqInput(q), { now: S.now() }), true);
    body += U.field(mode === 'accept' ? '给对方的备注（可选）' : mode === 'changes' ? '要对方改什么' : '拒绝原因', '<input type="text" id="rq-note" data-enter="req-decide-do" placeholder="' + (mode === 'accept' ? '例如 请 18:10 前把货推到 2 号门' : '对方会看到这句话') + '">', { id: 'rq-note', wide: true }) +
      (DEC_CHIPS[mode].length ? chips('rq-note', DEC_CHIPS[mode]) : '') + '<div id="rq-msg"></div>';
    if (mode === 'accept') body += note('', 'info', '接受后：这批货加入舱单，路线和时间按变化更新，装卸任务下发给仓库和司机，共享申请关闭。');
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
    U.toast('申请 ' + q.id + ' 已撤回，订单回到「待配载」。');
  };

  /* ==================================================================== money */
  /* the part only the viewer's own company sees: what its customers pay, what the truck or the ride costs */
  function internal(trip, role, fee) {
    var co = role.co, own = co === trip.owner, mine = E.cargoOf(trip).filter(function (c) { return c.owner === co; });
    if (!own && !mine.length) return '';
    var rev = sum(mine, function (c) { return c.bill; }), rows = [['向客户收（' + mine.length + ' 票）', rev ? E.usd(rev) : '未填']], total;
    if (own) {
      var line = Number(trip.cost.linehaul) || 0, got = fee ? fee.amount : 0;
      if (fee) rows.push([fee.settle === 'pay' ? TS.CO[fee.rider].name + ' 直接付卡车公司（冲减干线）' : '共享空间收入（' + TS.CO[fee.rider].name + '）', E.usd(got)]);
      rows.push(['干线成本' + (trip.carrier ? ' · ' + esc(trip.carrier) : ''), line ? '−' + E.usd(line) : '未填']);
      total = rev + got - line;
    } else {
      rows.push(['搭车成本' + (fee && fee.settle === 'pay' ? '（直接付卡车公司）' : '（付 ' + TS.CO[trip.owner].name + '）'), fee ? '−' + E.usd(fee.amount) : '—']);
      total = rev - (fee ? fee.amount : 0);
    }
    return '<div class="internal"><div class="int-h"><b>' + TS.CO[co].name + ' 内部账</b>' + U.priv(co) + '</div><div class="money">' +
      rows.map(function (r) { return '<div class="row"><span>' + r[0] + '</span><b class="num">' + r[1] + '</b></div>'; }).join('') +
      '<div class="row total"><span>这趟车的毛利（估算）</span>' + (mine.length && !rev ? '<span class="soft">填了「向客户收」才算得出</span>' : '<b class="num">' + E.usd(total) + '</b>') + '</div></div>' +
      (own && trip.cost.note ? '<p class="soft">付款备注：' + esc(trip.cost.note) + '</p>' : '') +
      (mine.length || own ? '<p class="soft">' + ic('layers') + ' <a href="#/alloc/' + trip.id + '">成本分摊到每行货、每个 Booking</a></p>' : '') +
      '<div class="row locked"><span>' + TS.CO[TS.other(co)].name + ' 的成本、客户报价和利润</span>' + U.lockcell() + '</div></div>';
  }
  function moneyPanel(trip, role) {
    if (!office(role)) return '';
    var fee = S.fee(trip), b = S.bill(trip.id), inv = involved(trip, role.co), body = '';
    if (!fee) body += note('', 'info', inv ? '这趟车目前没有搭车方，没有需要两家对账的费用。' : '提交搭车申请时会看到按规则估算的费用；对方接受后在这里对账。');
    else {
      var payee = TS.CO[fee.payee].name, payer = TS.CO[fee.rider].name, pay = fee.settle === 'pay', stt = TS.BILL_STATUS[b.status || 'none'], est = fee.estimate && (b.status || 'none') === 'none';
      body += '<div class="feebox"><div class="fee-main"><span>搭车费用 · 两家都能看到</span><b class="num">' + E.usd(b.amount != null ? b.amount : fee.amount) + '</b><small>' + esc(b.formula || fee.formula) +
        (est ? ' · 估算，按' + (S.rule().basis === 'actual' ? '实际装车' : '计划') + '板数结算' : '') + '</small></div>' + U.kv([
          ['结算方式', '<b>' + TS.SETTLE[fee.settle].short + '</b> · ' + (pay ? payer + ' 按分摊金额直接付给卡车公司' + (fee.carrier ? ' ' + esc(fee.carrier) : '') : payee + ' 开账单，' + payer + ' 确认后结算')],
          ['费用归属方', U.co(fee.payee) + ' 提供卡车的一方'],
          ['付款方', U.co(fee.rider) + ' 搭车 ' + fee.pallets + ' 板' + (fee.actual != null && fee.actual !== fee.planned ? '（计划 ' + fee.planned + ' 板）' : '')],
          ['账单', U.pill(stt.tone, stt.label) + (b.no ? ' <b>' + b.no + '</b>' : '')],
          b.issuedAt != null ? ['财务操作', esc(b.issuedBy) + ' ' + E.dt(b.issuedAt) + ' 出账' + (b.confirmedAt != null ? '；' + esc(b.confirmedBy) + ' ' + E.dt(b.confirmedAt) + ' 确认' : '') + (b.settledAt != null ? '；' + E.dt(b.settledAt) + ' 结算' : '')] : null
        ]) + '</div>';
      var task = S.tripTasks(trip.id, role.id).filter(function (t) { return t.status === 'open' && ['issue_bill', 'confirm_bill', 'settle_bill'].indexOf(t.type) >= 0; })[0];
      if (task && S.mine(task)) {
        body += '<div class="a">' + (task.type === 'issue_bill' ? U.btn((pay ? '核对并出分摊单 ' : '核对并出账 ') + E.usd(fee.amount), 'bill-issue', { trip: trip.id }, 'primary', 'file')
          : task.type === 'confirm_bill' ? U.btn('确认账单 ' + E.usd(b.amount), 'bill-confirm', { trip: trip.id }, 'primary', 'check') : U.btn('标记已结算', 'bill-settle', { trip: trip.id }, 'primary', 'check')) +
          (task.type === 'confirm_bill' ? '<span class="soft">金额有疑问，先在下面留备注。</span>' : '') + '</div>';
      } else if (task) {
        var r = S.seatOf(task);
        body += '<div class="a"><span class="soft">' + ic('clock') + ' 等 ' + r.label + '（' + esc(r.person) + '）' + esc(task.title) + '</span>' + U.btn('提醒一下', 'nudge', { task: task.id }, 'small', 'bell') + '</div>';
      } else if ((b.status || 'none') === 'none') body += '<p class="soft">' + ic('info') + ' 车次完成后由 ' + payee + ' 的财务操作人员核对并出账；现在看到的是估算。</p>';
    }
    if (inv && trip.status !== 'canceled' && (fee || (b.notes && b.notes.length))) {
      var notes = b.notes || [];
      body += '<div class="fnotes"><h4 class="sect">' + ic('msg') + '费用备注 · 两家都能看到</h4>' +
        (notes.length ? notes.map(function (n) { return '<div class="fnote"><div class="cm-h"><b>' + esc(n.by) + '</b>' + U.co(n.co) + '<time>' + E.dt(n.at) + '</time></div><p>' + esc(n.text) + '</p></div>'; }).join('')
          : '<p class="soft">还没有备注。金额有疑问就写在这里，对方的运营和财务会收到通知。</p>') +
        '<div class="cm-new"><input type="text" id="fee-note-' + trip.id + '" data-keep="1" data-enter="bill-note" data-trip="' + trip.id + '" placeholder="例如 实际装了 4 板，请按 4 板结算" aria-label="写费用备注">' +
        U.btn('留备注', 'bill-note', { trip: trip.id }, 'small', 'send') + '</div></div>';
    }
    if (inv) body += internal(trip, role, fee);
    return U.panel('费用', body, { icon: 'dollar', id: 'money', sub: fee ? TS.SETTLE[fee.settle].short : '' });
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
    if (S.role().id === 'ags_fin') U.toast(said + '下一步：到账后标记已结算。'); else U.handoff(said, { role: 'ags_fin', branch: null }, '#/trip/' + id + '?f=money');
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
    U.toast('备注已留在费用上，对方的运营和财务会收到通知。');
  };

  function cwPanel(trip, role) {
    if (!(office(role) && role.co === 'AGS') || !involved(trip, 'AGS') || trip.status === 'canceled') return '';
    var o = { icon: 'upload', sub: 'Push to ' + TS.CFG.erp, right: U.priv('AGS'), cls: 'internal', id: 'cw' };
    if (!S.can(role.id, 'cw', trip)) return U.panel(TS.CFG.erp, note('', 'info', '车次确认后，可以把它推送到 ' + TS.CFG.erp + ' 开文件：这趟车是一个 Consol，AGS 的每条订单是一个 Shipment，每一段路是一个 Leg。'), o);
    var cw = S.cwOf(trip), st = TS.CW_STATUS[cw.status], miss = S.cwMissing(cw);
    var rev = sum(cw.lines.filter(function (l) { return l.kind === 'rev'; }), function (l) { return l.amount; }), cost = sum(cw.lines.filter(function (l) { return l.kind === 'cost'; }), function (l) { return l.amount; });
    return U.panel(TS.CFG.erp, '<div class="cwcard"><div class="cw-top">' + U.pill(st.tone, st.label, 'upload') + (cw.consolNo ? '<b class="cw-no">' + esc(cw.consolNo) + '</b>' : '<span class="soft">还没有 Consol 号</span>') + '</div>' + U.kv([
      ['结构', '1 个 Consol · ' + cw.shipments.length + ' 个 Shipment · ' + (trip.stops.length - 1) + ' 段 Leg'],
      ['费用', cw.lines.length + ' 条 · 应收 ' + E.usd(rev) + ' · 应付 ' + E.usd(cost)],
      miss.length && cw.status !== 'completed' ? ['还差', '<span class="warn-t">' + miss.length + ' 项没填</span>'] : null,
      cw.pushedAt != null ? ['上次推送', E.dt(cw.pushedAt)] : null
    ]) + '<div class="a">' + U.btn(cw.status === 'none' ? '填写并推送' : '打开文件', 'go', { to: '#/cw/' + trip.id }, cw.status === 'none' || cw.status === 'stale' ? 'small primary' : 'small', 'upload') + '</div></div>', o);
  }

  /* ============================================ parties: who does what on this lane */
  var DUTY = [['发起方', '发起车次、发布空位、审批申请、处理异常'], ['搭车方', '提交搭车申请、协调备货、确认费用'], ['装货', '备货、装车、确认实际板数'], ['目的站', '跟进到站、安排收货或转运'],
              ['收货', '收货、确认到货板数'], ['费用', '出账或确认账单、推送 ' + TS.CFG.erp], ['司机', '确认行程、到站和发车打卡、报告延误']];
  function dutyOf(part) { return DUTY.filter(function (d) { return part.indexOf(d[0]) >= 0; }).map(function (d) { return d[1]; }).join('；'); }
  function partiesPanel(trip, role) {
    var tasks = S.tripTasks(trip.id, role.id), next = S.nextStep(trip), off = office(role), people = S.people(trip);
    var rows = people.map(function (p) {
      var r = S.seatOf(p), me = same(p, role), own = tasks.filter(function (t) { return t.role === p.role && (t.branch || null) === (p.branch || null); });
      var open = own.filter(function (t) { return t.status === 'open'; }).sort(function (a, b) { return a.due - b.due; }), done = own.filter(function (t) { return t.status === 'done'; });
      var turn = !!next && !next.wait && next.role === p.role && (next.branch || null) === (p.branch || null);
      /* the seat is the dispatcher's account; the driver of this truck is named next to it, so the name matches "下一步" and the feed */
      var sub = r.person + ' · ' + (r.kind === 'driver' && trip.driver && trip.driver !== r.person ? '调度 · 本车司机 ' + trip.driver : p.part), vis = S.canSee(p.role, trip, p.branch || null);
      var state = turn ? '<span class="you">' + ic('spark') + (me ? '轮到你' : '轮到这一方') + '</span>' : open.length ? '<span class="tag warn">' + open.length + ' 件待办</span>'
        : done.length ? '<span class="tag ok">' + ic('check') + '已完成 ' + done.length + ' 件</span>' : '';
      var body = me ? open.map(function (t) { return U.task(t); }).join('') : open.map(function (t) {
        var d = E.due(t.due, S.now());
        return '<div class="pt-task">' + ic(U.taskIcon(t)) + '<span>' + esc(t.title) + '<small class="' + (d.late ? 'late' : '') + '">截止 ' + E.dt(t.due) + ' · ' + d.text + (t.nudges ? ' · 已提醒 ' + t.nudges + ' 次' : '') + '</small></span>' +
          (off ? U.btn('提醒', 'nudge', { task: t.id }, 'small ghost', 'bell') : '') + '</div>';
      }).join('');
      return '<div class="party' + (me ? ' me' : '') + (turn ? ' turn' : '') + '"><div class="party-h">' + U.av(r) + '<div class="g"><b>' + r.label + (me ? '<span class="you sm">你</span>' : '') + '</b><small>' + esc(sub) + '</small></div>' + state +
        (me ? '' : '<button type="button" class="hbtn sm" data-act="seat" data-role="' + p.role + '" data-branch="' + (p.branch || '') + '" data-to="' + (vis ? '#/trip/' + trip.id : '') + '" aria-label="切换到 ' + r.label + '" data-tip="演示：切换到这个角色，看这一方看到的页面">' + ic('eye') + '</button>') +
        '</div><p class="duty">' + dutyOf(p.part) + '</p>' + body + '</div>';
    }).join('');
    return U.panel('参与方与分工', '<div class="parties">' + rows + '</div><p class="basis">' + ic('info') + '<span>按角色分工：每一方是「公司 + 站点 + 岗位」，换人当班也不影响；各方只看到和自己有关的内容。</span></p>',
      { icon: 'users', sub: people.length + ' 方 · 谁做什么、做到哪了', id: 'parties' });
  }

  /* ================================================================ exceptions */
  var EXC_ICON = { delay: 'clock', qty: 'box', nofit: 'alert', cancel: 'x', other: 'alert' };
  function excPanel(trip, role) {
    var list = trip.exceptions || [], can = S.can(role.id, 'report', trip), handler = role.kind === 'ops' && role.co === trip.owner && role.branch === trip.branch;
    if (!list.length && !can) return '';
    var owner = TS.seat(TS.opsRole(trip.owner), trip.branch), open = S.openExceptions(trip).length;
    var body = list.length ? '<div class="excs">' + list.slice().reverse().map(function (x) {
      var tail = x.info ? ' · 已通知相关的人' : x.resolved ? ' · 已处理' + (x.resolution ? '：' + esc(x.resolution) : '') + (x.resolvedBy ? '（' + esc(x.resolvedBy) + '）' : '') : ' · 等 ' + owner.label + ' 处理';
      return '<div class="exc ' + (x.resolved ? 'done' : 'open') + '">' + ic(x.resolved && !x.info ? 'okc' : EXC_ICON[x.kind] || 'alert') + '<div><b>' + esc(x.text) + '</b><small>' + esc(x.by) + ' · ' + E.dt(x.at) + tail + '</small>' +
        (!x.resolved && handler ? '<div class="a">' + U.btn('标记已处理', 'exc-open', { trip: trip.id, exc: x.id }, 'small primary', 'check') + '</div>' : '') + '</div></div>';
    }).join('') + '</div>' : '<p class="soft">没有异常。晚点、货量变化、装不下，都在这里一键上报，相关的人马上收到通知。</p>';
    if (can) body += '<div class="a">' + U.btn('报告延误', 'delay-open', { trip: trip.id }, 'small', 'clock') + U.btn('报告异常', 'exc-report-open', { trip: trip.id }, 'small', 'alert') + '</div>';
    return U.panel('异常', body, { icon: 'alert', sub: open ? open + ' 件待处理' : list.length ? '都已处理' : '', id: 'exc' });
  }
  A['delay-open'] = function (el) {
    var id = el.getAttribute('data-trip');
    U.modal({ title: '报告延误 · ' + id, icon: 'clock', body: '<input type="hidden" id="dl-trip" value="' + id + '"><div class="fgrid">' +
      U.field('预计晚到', '<select id="dl-min">' + U.opts([[15, '15 分钟'], [30, '30 分钟'], [45, '45 分钟'], [60, '1 小时'], [90, '1.5 小时'], [120, '2 小时']], 30) + '</select>', { id: 'dl-min' }) +
      U.field('原因', '<input type="text" id="dl-note" data-enter="delay-do" placeholder="例如 高速堵车">', { id: 'dl-note' }) + '</div>' + chips('dl-note', ['高速堵车', '装车排队', '天气原因', '车辆检修']) +
      note('', 'info', '提交后，两家运营、还没完成的仓库和司机都会收到通知，后面各站的预计到达时间一起顺延。'),
      foot: U.btn('取消', 'layer-close') + U.btn('通知所有相关方', 'delay-do', {}, 'primary', 'send') });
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
      chips('xr-text', ['少到 1 板', '多出 1 板，需要确认能否上车', '有 1 板超高，叠不了', '外包装破损，已拍照']) + '<div id="xr-msg"></div>' +
      note('', 'info', '上报后会给发起方运营生成一条「处理异常」的待办，其他相关方同时收到通知。'),
      foot: U.btn('取消', 'layer-close') + U.btn('上报', 'exc-report-do', {}, 'primary', 'send') });
  };
  A['exc-report-do'] = function () {
    var id = U.val('xr-trip'), text = (U.val('xr-text') || '').trim(), trip = S.trip(id), role = S.role();
    if (!text) { document.getElementById('xr-msg').innerHTML = note('err', 'alert', '请写一下具体情况。'); return; }
    S.reportException(id, U.val('xr-kind'), text);
    U.closeLayer(); TS.app.render();
    var owner = { role: TS.opsRole(trip.owner), branch: trip.branch };
    if (same(owner, role)) U.toast('异常已记录，并通知了相关方。'); else U.handoff('异常已上报，等发起方运营处理。', owner, '#/trip/' + id + '?f=exc');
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
  var QUICK = { ops: ['车到仓了吗？', '货已备好，可以来提', '请确认实际装车板数', '预计几点到站？'], fin: ['费用已核对', '请补充实际装车板数'],
                wh: ['货已备好', '车到了，正在装车', '装车完成，可以发车', '门口排队，大约要等 20 分钟'], driver: ['大约 15 分钟后到仓', '已到门口', '路上堵车，会晚一点'] };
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
    var all = S.feed(trip.id, role.id), tab = V.msg.tab, off = office(role), run = running(trip);
    var list = all.filter(function (a) { return tab === 'all' || (tab === 'talk' ? ['msg', 'cmt', 'exc'].indexOf(a.kind) >= 0 : ['act', 'sys'].indexOf(a.kind) >= 0); });
    var body = '<div class="feedbox" id="feedbox">' + (list.length ? list.map(function (a) { return fdItem(trip, a, role); }).join('') : '<p class="soft">' + (tab === 'talk' ? '还没有人说话。' : '还没有记录。') + '</p>') + '</div>';
    if (S.can(role.id, 'message', trip)) {
      var others = S.people(trip).filter(function (p) { return !same(p, role) && (run || office(TS.ROLES[p.role])) && S.canSee(p.role, trip, p.branch || null); });
      var none = !Object.keys(V.msg.to).length, internalOn = V.internal && off;
      body += '<div class="composer">' + (internalOn ? '' : '<div class="to-row"><span>发给</span><button type="button" class="chip' + (none ? ' on' : '') + '" data-act="msg-to" data-seat="">所有相关方</button>' +
        others.map(function (p) { var r = S.seatOf(p), k = seatKey(p); return '<button type="button" class="chip' + (V.msg.to[k] ? ' on' : '') + '" data-act="msg-to" data-seat="' + k + '" data-tip="' + esc(r.person) + ' · ' + esc(p.part) + '">' + r.label + '</button>'; }).join('') + '</div>') +
        '<div class="row"><input type="text" id="msg-text" data-keep="1" data-enter="msg-send" data-trip="' + trip.id + '" placeholder="' + (internalOn ? '写一条内部备注，只有 ' + TS.CO[role.co].name + ' 的运营和财务看得到' : '写一条消息，回车发送') + '" aria-label="写消息">' +
        U.btn('发送', 'msg-send', { trip: trip.id }, 'primary', 'send') + '</div>' +
        '<div class="quick">' + (QUICK[role.kind] || []).map(function (t) { return '<button type="button" class="chip" data-act="fill" data-for="msg-text" data-text="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' +
        (off ? '<label class="check"><input type="checkbox" id="msg-internal" data-in="msg-internal"' + (V.internal ? ' checked' : '') + '>内部备注：只有 ' + TS.CO[role.co].name + ' 的运营和财务看得到</label>' : '') +
        '<small class="soft">' + (internalOn ? '对方公司、仓库和司机都看不到内部备注。' : run ? '两家运营、相关仓库和司机都会收到；点上面的角色可以点名发给某一方。' : '车次确认前只有两家运营能看到；确认后仓库和司机才加入。') + '</small></div>';
    }
    return U.panel('动态与沟通', body, { icon: 'msg', id: 'feed', sub: '代替微信群：按车次、按角色', right: U.seg('feed-tab', 'tab', [['all', '全部'], ['talk', '消息'], ['ops', '操作']], tab, '筛选动态') });
  }
  A['feed-tab'] = function (el) { V.msg.tab = el.getAttribute('data-v'); TS.app.render(); };
  A['msg-to'] = function (el) { var k = el.getAttribute('data-seat'); if (!k) V.msg.to = {}; else if (V.msg.to[k]) delete V.msg.to[k]; else V.msg.to[k] = 1; TS.app.render(); };
  A['msg-internal'] = function (el, ev) { if (ev.type !== 'change') return; V.internal = el.checked; TS.app.render(); };
  A['msg-send'] = function (el) {
    var id = el.getAttribute('data-trip'), input = document.getElementById('msg-text'), text = input ? input.value.trim() : '', role = S.role(), trip = S.trip(id);
    if (!text) { U.toast('先写一句话再发送。', { tone: 'warn' }); if (input) input.focus(); return; }
    if (!S.can(role.id, 'message', trip)) return;
    var internalOn = V.internal && office(role);
    input.value = '';
    var sent = S.message(id, text, { internal: internalOn, to: internalOn ? [] : Object.keys(V.msg.to) }) || [];
    V.msg.to = {}; V.msg.tab = V.msg.tab === 'ops' ? 'all' : V.msg.tab;
    TS.app.render();
    var again = document.getElementById('msg-text'); if (again) again.focus();
    if (sent.length) {
      var p = sent[0].split('@');
      U.handoff('已发给 ' + sent.map(function (k) { return keySeat(k).label; }).join('、') + '。', { role: p[0], branch: p[1] || null }, '#/trip/' + id + '?f=feed');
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
    U.toast('已恢复智能排列：后卸的货靠车头。');
  };
  A['trip-cancel-open'] = function (el) {
    var id = el.getAttribute('data-trip');
    U.modal({ title: '取消车次 ' + id, icon: 'x', body: '<input type="hidden" id="cx-trip" value="' + id + '">' +
      note('warn', 'alert', '<b>取消后不能恢复。</b>这趟车上的每一方都会收到通知，还没处理的搭车申请自动关闭，车上的订单回到「待配载」重新配车。') +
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
  P.trip = function (id) {
    var role = S.role(), trip = S.trip(id);
    if (!trip) return '<div class="page">' + U.empty('truck', '找不到车次 ' + esc(id), '演示数据重置后，新建的车次会被清掉。', U.btn('返回', 'go', { to: role.home }, 'primary')) + '</div>';
    if (!S.canSee(role.id, trip)) return hidden(trip, role);
    if (V.msg.trip !== trip.id) V.msg = { trip: trip.id, to: {}, tab: 'all' };
    var off = office(role), lp = E.loadPlan(trip), day = E.tripDay(trip), first = trip.stops[0], last = trip.stops[trip.stops.length - 1], veh = E.veh(trip);
    var lines = E.cargoOf(trip), pallets = sum(lines, function (c) { return c.pallets; });
    var myTask = S.tripTasks(trip.id, role.id).filter(function (t) { return t.status === 'open' && S.mine(t); }).sort(function (a, b) { return a.due - b.due; })[0];
    var d = role.kind === 'driver' && running(trip) && trip.status !== 'done' ? S.driverNext(trip) : null;
    var nextBtn = myTask ? U.taskActs(myTask) : S.can(role.id, 'apply', trip) ? U.btn('申请搭车', 'go', { to: '#/trip/' + trip.id + '/apply' }, 'small primary', 'send')
      : d && !d.waiting ? U.btn(d.label, 'driver-step', { trip: trip.id }, 'small primary', 'check') : '';
    var consol = off && role.co === 'AGS' && trip.cw && trip.cw.consolNo ? trip.cw.consolNo : '';

    var html = '<div class="page trip"><a class="back" href="' + role.home + '">' + ic('left') + (role.kind === 'ops' ? '返回工作台' : '返回') + '</a>' +
      '<section class="triphead"><div class="th-top"><h1>' + trip.id + '</h1><span class="tag src" data-tip="一趟车就是一个 Load / Consol：带很多条订单，走很多段路">Load / Consol</span>' + U.status(trip) + U.flags(trip) + U.co(trip.owner, '的车') + U.dirTag(trip) +
      (consol ? '<span class="tag" data-tip="' + TS.CFG.erp + ' 的 Consol 号">' + esc(consol) + '</span>' : '') + '<span class="sp"></span><div class="th-acts">' + headActs(trip, role) + '</div></div>' +
      '<div class="th-lane">' + U.lane(trip) + '<small>' + esc(E.routeText(trip)) + '</small></div>' +
      '<div class="meta"><span>' + ic('clock') + E.dateFull(day) + ' ' + E.hm(first.arrive) + ' 开始装车</span>' +
      '<span>' + ic('pin') + '预计 ' + E.dt(last.arrive + (trip.delayMin || 0)) + ' 到 ' + TS.LOCS[last.loc].code + '</span>' +
      '<span>' + ic('truck') + veh.name + (trip.carrier ? ' · ' + esc(trip.carrier) : '') + '</span>' +
      (trip.driver || trip.truckNo ? '<span>' + ic('user') + (trip.driver ? '司机 ' + esc(trip.driver) : '') + (trip.truckNo ? (trip.driver ? ' · ' : '') + esc(trip.truckNo) : '') + '</span>' : '') +
      '<span>' + ic('route') + trip.stops.length + ' 站 · ' + E.num(E.routeMiles(trip.stops)) + ' mi</span>' +
      '<span>' + ic('box') + pallets + ' 板 · 还能放 ' + lp.free + ' 板</span></div>' + U.flow(trip) + U.next(trip, nextBtn);

    /* the page, top to bottom: who is on this trip · the route and what is said at each stop · what is on the truck · sharing, money, talk */
    var hasVia = trip.stops.some(function (s) { return s.kind === 'via'; });
    var pRoute = U.panel('路线', '<div class="maprow"><div class="g">' + U.map(trip, { truck: true }) + U.mapLegend(false, hasVia) + '<div class="a">' + U.navLink(trip.stops) + '</div></div>' +
      '<div class="g">' + U.stops(trip, { after: P.stopThread(trip) }) + '<p class="basis">' + ic('msg') + '<span>每一站都可以留评论，对方看到后直接在下面回复。评论跟着这一站走，不会淹没在群聊里。</span></p></div></div>',
      { icon: 'route', id: 'route', sub: 'Stops & Legs · ' + trip.stops.length + ' 站 ' + (trip.stops.length - 1) + ' 段' });
    var pLoad = U.panel('舱单与装载', U.loadPanel(trip, lp, { drag: S.can(role.id, 'order', trip) ? 'trip:' + trip.id : null }) + manifest(trip, role),
      { icon: 'grid', id: 'load', sub: 'Manifest · ' + lines.length + ' 行 ' + pallets + ' 板', right: U.viewToggle() });
    var pShare = sharePanel(trip, role), pMoney = moneyPanel(trip, role), pCw = cwPanel(trip, role);
    var pParties = partiesPanel(trip, role), pExc = excPanel(trip, role), pFeed = feedPanel(trip, role);
    var jump = [['parties', '参与方与分工', 'users', pParties], ['route', '路线 · 每站评论', 'route', pRoute], ['load', '舱单与装载', 'grid', pLoad], ['share', '搭车申请', 'share', pShare],
                ['money', '费用', 'dollar', pMoney], ['exc', '异常', 'alert', pExc], ['feed', '动态与沟通', 'msg', pFeed]].filter(function (j) { return j[3]; });
    html += '<nav class="jump" aria-label="这一页的内容"><span>这一页：</span>' + jump.map(function (j) { return '<a href="#/trip/' + trip.id + '?f=' + j[0] + '">' + ic(j[2]) + j[1] + '</a>'; }).join('') + '</nav></section>';
    html += pParties + pRoute + pLoad;
    var left = pShare + pMoney + pCw, right = pExc + pFeed;
    html += left && right ? '<div class="cols"><div class="stack">' + left + '</div><aside class="stack">' + right + '</aside></div>' : left + right;
    return html + '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
