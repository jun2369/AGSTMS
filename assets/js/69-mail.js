/* The e-mails that Power Automate will send once it is connected: which event sends one, who gets it and what it says;
   the addresses behind "AGS 运营" or "出发仓"; and what would have gone out so far. Nothing is sent from here: the
   settings are ready before the connection is. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  /* what can be filled in, with the word for it; the text between the braces is what a template carries. Then the ones
     that mean something in each e-mail */
  var FIELDS = { lane: '路线', departed: '发车时间', eta: '预计到达', truck: '车次号', carrier: '承运商', pallets: '板数', from: '起点', to: '终点', orders: '订单清单', order: '订单号', by: '创建人', prior: '上一封的主题', before: '原来的预计到达', issue: '原因' };
  var USES = { preload: 'lane departed eta truck carrier pallets from to orders', delay: 'prior lane departed eta before issue truck carrier pallets from to orders', arrive: 'lane departed truck carrier pallets from to orders', order: 'order by lane pallets from to', issue: 'truck lane issue orders' };

  /* the office of the platform sets the rules; an office always looks after its own addresses */
  function canEdit(role) { return role.id === 'ags_ops'; }
  function canAddress(role, b) { return role.kind === 'ops' && (canEdit(role) || b.co === role.co); }

  function rules(role) {
    var can = canEdit(role);
    return '<div class="rows">' + TS.MAILS.map(function (m) {
      var x = S.mailSet(m.id);
      return '<div class="row mrule' + (x.on ? '' : ' off') + '"><label class="switch"><input type="checkbox" data-in="mail-on" data-id="' + x.id + '"' + (x.on ? ' checked' : '') + (can ? '' : ' disabled') + ' aria-label="' + esc(x.name) + '"><i></i></label>' +
        '<div class="g"><b>' + esc(x.name) + '</b><small><span>' + esc(x.when) + '</span></small></div>' + (x.same ? '<div class="mto same">' + ic('users') + '收件人和上一封一样</div>' : '<div class="mto" role="group" aria-label="收件人">' + TS.MAIL_GROUPS.map(function (g) {
          var on = x.to.indexOf(g[0]) >= 0;
          return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-act="mail-to" data-id="' + x.id + '" data-g="' + g[0] + '" aria-pressed="' + on + '"' + (can && x.on ? '' : ' disabled') + '>' + (on ? ic('check') : '') + g[1] + '</button>';
        }).join('') + '</div>') + '<div class="a">' + U.btn('模板', 'mail-open', { id: x.id }, 'small', 'edit') + '</div></div>';
    }).join('') + '</div>';
  }
  function book(role) {
    function part(title, list) {
      return '<section class="block"><h2>' + title + '</h2><div class="fgrid">' + list.map(function (b) {
        return U.field(esc(b.label), '<input type="text" id="mb-' + b.k + '" data-in="mail-book" data-k="' + b.k + '" value="' + esc(b.mail) + '" spellcheck="false" autocapitalize="off" translate="no"' + (canAddress(role, b) ? '' : ' disabled') + '>', { id: 'mb-' + b.k });
      }).join('') + '</div></section>';
    }
    var all = S.mailBook();
    return part('办公室', all.filter(function (b) { return !!TS.ROLES[b.k]; })) + part('仓库', all.filter(function (b) { return !TS.ROLES[b.k]; })) + '<p class="soft">一格可以填几个地址，用逗号分开。</p>';
  }
  function outbox() {
    var list = S.get().outbox.slice().reverse();
    if (!list.length) return '<p class="quietline">' + ic('okc') + '还没有邮件</p>';
    return '<div class="mouts">' + list.map(function (m) {
      return '<details class="mout" data-k="' + m.id + '"><summary>' + ic('mail') + '<span class="g"><b translate="no">' + esc(m.subject) + '</b><small><span>' + esc(S.mailSet(m.type).name) + '</span><span>' + E.dt(m.at) + '</span><span>' + m.to.length + ' 个收件人</span></small></span>' + U.pill('gray', '等接通') + '</summary>' + letter(m) + '</details>';
    }).join('') + '</div>';
  }
  function letter(m) {
    return '<div class="letter" translate="no"><p class="to"><b>To</b> ' + (m.to.length ? esc(m.to.join(', ')) : '—') + '</p><p class="sj">' + esc(m.subject) + '</p><pre>' + esc(m.body) + '</pre></div>';
  }
  P.mail = function () {
    var role = S.role(), f = V.q.f === 'who' || V.q.f === 'out' ? V.q.f : 'rule', n = S.get().outbox.length;
    return P.pageHead('', '邮件设置', '') + '<div class="note sun">' + ic('clock') + '<div><b>' + TS.CFG.robot + ' 还没有接通，现在不会真的发邮件。</b>这里先定好规则和模板，接通后直接生效。</div></div>' +
      P.tabs([['rule', '#/mail', '什么时候发给谁'], ['who', '#/mail?f=who', '收件人地址'], ['out', '#/mail?f=out', '等着发的邮件', n]], f) +
      (f === 'who' ? book(role) : f === 'out' ? outbox() : rules(role) + (canEdit(role) ? '' : '<p class="soft">' + ic('lock') + ' 规则由 AGS 运营维护</p>')) + '</div>';
  };
  A['mail-on'] = function (el) { if (canEdit(S.role())) S.setMail(el.getAttribute('data-id'), { on: el.checked }); TS.app.render(); };
  A['mail-to'] = function (el) {
    var id = el.getAttribute('data-id'), g = el.getAttribute('data-g'), to = S.mailSet(id).to.slice(), i = to.indexOf(g);
    if (!canEdit(S.role())) return;
    if (i >= 0) to.splice(i, 1); else to.push(g);
    if (!to.length) { U.toast('至少要有一个收件人。不想发就关掉这一条。', { tone: 'warn' }); return; }
    S.setMail(id, { to: TS.MAIL_GROUPS.map(function (x) { return x[0]; }).filter(function (k) { return to.indexOf(k) >= 0; }) });
    TS.app.render();
  };
  A['mail-book'] = function (el, ev) {
    var k = el.getAttribute('data-k'), b = S.mailBook().filter(function (x) { return x.k === k; })[0], bad;
    if (ev.type !== 'change' || !b || !canAddress(S.role(), b) || el.value.trim() === b.mail) return;
    bad = el.value.split(/[,;，；\s]+/).filter(function (m) { return m && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m); });
    if (bad.length) { U.toast('「' + bad[0] + '」不是邮箱地址。', { tone: 'warn' }); return; }
    S.setMailBook(k, el.value);
    U.toast('收件人已保存。');
  };

  /* ---------------------------------------------------------------- a template */
  /* a trip (or an order) of the demo to show the template with */
  function sample(id) {
    var d = S.get().demo || {}, t = S.trip(d.road) || S.get().trips[0];
    if (id === 'order') return { booking: S.booking((d.orders || {}).mine) || S.get().bookings[0] };
    return { trip: t, issue: id === 'delay' ? 'Road work' : '1 pallet short' };
  }
  function preview(id, draft) { return letter(S.writeMail(id, sample(id), draft)); }
  A['mail-open'] = function (el) {
    var id = el.getAttribute('data-id'), x = S.mailSet(id), can = canEdit(S.role()), dis = can ? '' : ' disabled';
    U.modal({ title: '模板 · ' + x.name, icon: 'mail', wide: true, body: '<input type="hidden" id="mt-id" value="' + id + '"><div class="cols2"><div>' +
      U.field('主题', '<input type="text" id="mt-subject" data-in="mail-draft" translate="no" value="' + esc(x.subject) + '"' + dis + '>', { id: 'mt-subject', wide: true }) +
      U.field('正文', '<textarea id="mt-body" data-in="mail-draft" rows="10" translate="no"' + dis + '>' + esc(x.body) + '</textarea>', { id: 'mt-body', wide: true }) +
      (can ? '<div class="field wide"><span class="lab">点一下插入</span><div class="chips">' + USES[id].split(' ').map(function (k) { return '<button type="button" class="chip" data-act="mail-field" data-v="' + k + '">' + FIELDS[k] + '</button>'; }).join('') + '</div></div>' : '') +
      '</div><div><div class="field wide"><span class="lab">预览</span><div id="mt-view">' + preview(id) + '</div></div></div></div>',
      foot: (can && x.changed ? U.btn('恢复默认', 'mail-reset', {}, 'ghost', 'reset') : '') + '<span class="sp"></span>' + (can ? U.btn('取消', 'layer-close') + U.btn('保存', 'mail-save', {}, 'primary', 'check') : U.btn('关闭', 'layer-close', {}, 'primary')) });
  };
  /* inside the dialog that sends one off: the subject as it will read, and how many people get it */
  P.mailBox = function (id, x) {
    var set = S.mailSet(id), m = set.on ? S.writeMail(id, x) : null;
    return !m || !m.to.length ? '' : '<div class="mailbox">' + ic('mail') + '<div class="g"><small>确认后发邮件给 ' + m.to.length + ' 个收件人（' + TS.CFG.robot + ' 接通前先放进待发列表）</small><b translate="no">' + esc(m.subject) + '</b></div></div>';
  };
  var last = 'mt-body';                              // the field of the template that was typed in last: where a click inserts
  function draft() { return { subject: U.val('mt-subject'), body: U.val('mt-body') }; }
  A['mail-draft'] = function (el) { last = el.id; var v = document.getElementById('mt-view'); if (v) v.innerHTML = preview(U.val('mt-id'), draft()); };
  A['mail-field'] = function (el) {
    var t = document.getElementById(document.getElementById(last) ? last : 'mt-body'), text = '{{' + el.getAttribute('data-v') + '}}', a = t.selectionStart, b = t.selectionEnd;
    t.value = t.value.slice(0, a) + text + t.value.slice(b);
    t.focus(); t.setSelectionRange(a + text.length, a + text.length);
    A['mail-draft'](t);
  };
  A['mail-save'] = function () {
    var id = U.val('mt-id'), d = draft();
    if (!canEdit(S.role())) return;
    if (!d.subject.trim() || !d.body.trim()) { U.toast('主题和正文都要写。', { tone: 'warn' }); return; }
    S.setMail(id, d); U.closeLayer(); TS.app.render();
    U.toast('模板已保存。');
  };
  A['mail-reset'] = function () { S.resetMail(U.val('mt-id')); U.closeLayer(); TS.app.render(); U.toast('模板已恢复默认。'); };
  if (typeof document !== 'undefined') document.addEventListener('focusin', function (ev) { if (ev.target.id === 'mt-subject' || ev.target.id === 'mt-body') last = ev.target.id; });
})(typeof window !== 'undefined' ? window : globalThis);
