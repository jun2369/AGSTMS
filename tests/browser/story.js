/* the whole demo, clicked through like a person would: runs inside the page, returns what happened */
(async function () {
  const log = [], fails = [], left = {};
  const EN = TS.I18N.lang === 'en', HAN = /[\u3400-\u9fff]/;
  const $$ = (s) => [...document.querySelectorAll(s)], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const S = TS.S, E = TS.E, here = () => TS.app.route();
  function scan(at) {
    if (!EN) return;
    const w = document.createTreeWalker(document.body, 5, null); let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { const p = n.parentElement; if (HAN.test(n.nodeValue) && p && !p.closest('textarea,script,style,noscript,[translate="no"],.raw') && !left[n.nodeValue.trim()]) left[n.nodeValue.trim()] = at; }
      else if (!n.closest('[translate="no"]')) { if (n.tagName === 'INPUT' && n.type === 'text' && n.hasAttribute('data-in') && HAN.test(n.value) && !left['=' + n.value]) left['=' + n.value] = at; ['placeholder', 'title', 'aria-label', 'data-tip', 'alt'].forEach((a) => { const v = n.getAttribute(a); if (v && HAN.test(v) && !left['@' + v]) left['@' + v] = at; }); }
    }
  }
  function find(sel, i) { const es = $$(sel).filter(vis), e = es[i || 0]; if (!e) throw new Error('not on the page: ' + sel); return e; }
  async function click(sel, i) { const e = find(sel, i); if (e.disabled) throw new Error('disabled: ' + sel); e.scrollIntoView({ block: 'center' }); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); e.click(); await sleep(25); }
  async function set(id, v) { const e = document.getElementById(id); if (!e) throw new Error('no field ' + id); if (e.type === 'checkbox') e.checked = v; else e.value = v; if (/^(text|search|number|time)?$/.test(e.type) || e.tagName === 'TEXTAREA') e.dispatchEvent(new Event('input', { bubbles: true })); const f = document.getElementById(id); if (f) f.dispatchEvent(new Event('change', { bubbles: true })); await sleep(25); }
  const toast = () => $$('.toast').map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | ');
  const ok = (c, m) => { if (!c) throw new Error(m); };
  const clearToasts = () => { document.getElementById('toasts').innerHTML = ''; };
  async function step(name, fn, want) {
    clearToasts();
    try {
      await fn(); await sleep(50); scan(name);
      const t = toast(), bad = $$('.page .empty').length && !/closed|lock/.test(want || '') && /没有显示出来|did not show/.test(document.getElementById('app').innerText);
      if (bad) throw new Error('crash page');
      if (/没有完成|did not finish|not completed/.test(t)) throw new Error('action failed: ' + t);
      log.push('ok   ' + name + '  ' + here() + (t ? '  «' + t + '»' : ''));
    } catch (e) { fails.push(name + ': ' + e.message + '  ' + here()); log.push('FAIL ' + name + ': ' + e.message + '  ' + here() + ' «' + toast() + '»'); if (TS.U.layer().innerHTML) TS.U.closeLayer(); }
  }
  async function signIn(co, kind, branch) {
    if (!/^#\/login/.test(here())) { await click('[data-act=me-open]'); await click('[data-act=login-open]'); }
    if (!find('.lg-who').open) await click('.lg-who summary');
    await click('[data-act=login-set][data-k=co][data-v=' + co + ']');
    if (co !== 'DRV') await click('[data-act=login-set][data-k=kind][data-v=' + kind + ']');
    if (co !== 'DRV' && kind !== 'fin') await click('[data-act=login-set][data-k=branch][data-v=' + branch + ']');
    await click('[data-act=login-do]');
  }
  const go = async (to) => { TS.app.go(to); await sleep(30); };
  let trip, before;

  /* 1 sign in, home */
  await step('one click on Sign in', async () => { ok(/^#\/login/.test(here()), 'starts at the sign-in'); ok(!$$('input, textarea').filter(vis).length, 'nothing to type'); ok($$('.login img').length === 2 && $$('.login img').every((i) => i.complete && i.naturalWidth > 600), 'the logo and the photo are there'); await click('[data-act=login-do]'); ok(here() === '#/home' && S.role().id === 'ags_ops' && S.branch() === 'ORD', 'AGS ops, ORD'); });
  await step('sign in as AGS ops', async () => { await signIn('AGS', 'ops', 'ORD'); ok(here() === '#/home', 'lands on home'); ok(S.role().id === 'ags_ops', 'role'); });
  await step('notifications', async () => { await click('[data-act=bell-open]'); });
  await step('close notifications', async () => { await click('[data-act=notes-read]'); });
  await step('flow tile 1', async () => { await click('.flowtiles a', 0); ok(here() === '#/inbound', 'inbound'); });
  /* 2 inbound order */
  await step('read a message', async () => { await click('[data-act=ai-chip]', 0); scan('reading'); await sleep(700); find('[data-act=ai-save]'); });
  await step('clear', async () => { await click('[data-act=ai-clear]'); });
  const num = (x) => x.replace(/^[A-Z]+-/, '');
  await step('the message in the list keeps its number', async () => { const no = $$('.rows .row').filter((r) => r.querySelector('[data-act=ai-chip]'))[0].innerText.match(/IB-\d+/)[0]; await click('.rows [data-act=ai-chip]'); await sleep(700); scan('reading'); await click('[data-act=ai-pick][data-k=win][data-v=eve]'); await click('[data-act=ai-pick][data-k=settle][data-v=bill]'); ok($$('.cand').filter(vis).length, 'a truck for it'); await click('[data-act=ai-save]'); ok(S.booking('B-' + num(no)), 'B-' + num(no)); ok(document.body.innerText.indexOf(no) < 0 || !$$('.rows [data-act=ai-chip]').length, 'and has left the list'); });
  await step('read the second example', async () => { await click('[data-act=ai-chip]', 1); await sleep(700); find('.slots, .ai-out, .ai-res'); });
  await step('answer what is open', async () => { let n = 0; while (n++ < 6) { const q = $$('[data-act=ai-pick]').filter(vis)[0]; if (!q || q.classList.contains('on')) break; q.click(); await sleep(60); if ($$('[data-act=ai-save]').filter(vis).length && !$$('.ask, .slot.ask, .need').length) break; } find('[data-act=ai-save]'); });
  await step('make the booking', async () => { before = S.get().bookings.length; await click('[data-act=ai-save]'); ok(S.get().bookings.length === before + 1, 'one booking more'); });
  await step('convert all', async () => { const nos = $$('[data-act=ib-convert]').map((b) => b.getAttribute('data-no')); ok(nos.length === 2, 'two rows'); await click('[data-act=ib-all]'); ok(nos.every((n) => S.booking('B-' + num(n))), 'each keeps its number'); });
  await step('empty message', async () => { await click('[data-act=ai-run]'); });
  await step('manual booking', async () => { await click('[data-act=bk-new]'); scan('booking dialog'); });
  await step('manual booking without a destination', async () => { await click('[data-act=bk-save]'); });
  await step('manual booking saved', async () => { const to = document.getElementById('nb-to') || $$('.modal select')[0]; to.value = [...to.options].map((o) => o.value).filter((v) => /ST_IND/.test(v))[0] || to.options[2].value; to.dispatchEvent(new Event('change', { bubbles: true })); before = S.get().bookings.length; await click('[data-act=bk-save]'); ok(S.get().bookings.length === before + 1, 'saved'); });
  await step('ai settings', async () => { await click('[data-act=ai-settings]'); });
  await step('close', async () => { await click('[data-act=layer-close]', 1); });
  /* 3 planning */
  await step('planning', async () => { await go('#/plan'); find('[data-act=bk-auto-open]'); });
  await step('booking detail', async () => { await click('[data-act=bk-open]', 0); scan('booking'); await click('.modal [data-act=layer-close]'); });
  await step('auto plan', async () => { await click('[data-act=bk-auto-open]'); });
  await step('auto plan done', async () => { await click('[data-act=bk-auto-do]'); });
  await step('requests tab', async () => { await click('.tabs a', 1); });
  /* 4 new trip and publish */
  await step('new trip', async () => { await go('#/new'); });
  await step('save empty', async () => { await click('[data-act=form-save][data-mode=publish]'); });
  await step('pick a drop', async () => { await set('f-stop-1-loc', 'ST_IND'); });
  await step('add a drop', async () => { await click('[data-act=form-stop][data-op=add][data-kind=drop]'); await set('f-stop-2-loc', 'ST_STL'); });
  await step('add a via', async () => { await click('[data-act=form-stop][data-op=add][data-kind=via]'); });
  await step('remove it', async () => { const k = $$('[data-act=form-stop][data-op=del]').filter(vis); k[1].click(); await sleep(30); });
  await step('pick bookings', async () => { await click('[data-act=form-pick-open]'); const rows = $$('.modal .pickrow'); ok(rows.length && rows.every(r => r.querySelector('.tag.src')), 'each booking says where it came from'); });
  await step('close the list', async () => { await click('.modal [data-act=layer-close]'); });
  await step('freight by hand', async () => { await click('[data-act=form-line][data-op=add]'); const i = TS.V.form.cargo.length - 1; await set('f-cargo-' + i + '-to', 'ST_IND'); await set('f-cargo-' + i + '-pallets', 6); await click('[data-act=form-line][data-op=add]'); await set('f-cargo-' + (i + 1) + '-to', 'ST_STL'); });
  await step('3D in the form', async () => { await click('[data-act=view3d][data-v="1"]'); scan('3d'); await click('[data-act=view3d][data-v="0"]'); });
  await step('save and publish', async () => { await click('[data-act=form-save][data-mode=publish]'); trip = here().match(/T-[\d-]+/)[0]; ok(num(S.trip(trip).cargo[0].booking) === num(trip), 'the truck has the number of its first booking'); ok(document.getElementById('pb-trip').value === trip, 'publish dialog'); });
  await step('publish', async () => { await click('[data-act=publish-do]'); ok(S.trip(trip).status === 'open', 'open now'); });
  await step('see it as SpeedX and back', async () => { await click('.next [data-act=seat][data-role=spx_ops]'); ok(S.role().id === 'spx_ops' && here() === '#/trip/' + trip, 'their page of the same trip'); scan('as SpeedX'); ok(!/\$1,180/.test(document.body.innerText), 'no AGS cost'); await click('.toast [data-act=seat]'); ok(S.role().id === 'ags_ops' && S.branch() === 'ORD' && here() === '#/trip/' + trip, 'back where it was'); });
  await step('trip menu', async () => { await click('[data-act=trip-menu]'); scan('menu'); TS.U.closeLayer(); });
  await step('unpublish and publish again', async () => { await click('[data-act=trip-menu]'); await click('[data-act=unpublish]'); ok(S.trip(trip).status === 'ready', 'ready'); await click('.next [data-act=publish-open]'); await click('[data-act=publish-do]'); ok(S.trip(trip).status === 'open', 'open'); });
  /* 5 SpeedX asks */
  await step('sign in as SpeedX', async () => { await signIn('SPX', 'ops', 'ORD'); ok(here() === '#/home', 'home'); });
  await step('SpeedX opens the trip', async () => { await go('#/trip/' + trip); ok(!/\$1,180/.test(document.body.innerText), 'no AGS cost'); await click('.next [data-act=go], [data-act=go][data-to$="/apply"]'); ok(/apply$/.test(here()), 'apply page'); });
  await step('fill the request', async () => { await set('ap-pallets', 3); await set('ap-to', 'ST_IND'); await click('[data-act=apply-win][data-v=eve]'); await click('[data-act=apply-settle][data-v=pay]'); await click('[data-act=apply-settle][data-v=bill]'); });
  await step('too many', async () => { await set('ap-pallets', 26); });
  await step('back to 3', async () => { await set('ap-pallets', 3); await click('[data-act=apply-win][data-v=""]'); });
  await step('send the request', async () => { await click('[data-act=apply-submit]'); ok(S.activeReq(trip), 'request exists'); });
  await step('nudge', async () => { const b = $$('[data-act=nudge]').filter(vis)[0]; if (b) b.click(); await sleep(30); });
  /* 6 AGS sends back, SpeedX revises, AGS accepts */
  await step('AGS sees it', async () => { await signIn('AGS', 'ops', 'ORD'); await go('#/plan?f=req'); find('[data-act=req-accept], [data-act=req-decide-open]'); });
  await step('ask for a change', async () => { await go('#/trip/' + trip + '?f=share'); await click('[data-act=req-decide-open][data-mode=changes]'); });
  await step('without a reason', async () => { await click('[data-act=req-decide-do]'); });
  await step('sent back', async () => { await set('rq-note', 'Please send 2 pallets'); await click('[data-act=req-decide-do]'); ok(S.activeReq(trip).status === 'changes', 'changes'); });
  await step('SpeedX revises', async () => { await signIn('SPX', 'ops', 'ORD'); scan('spx home'); await go('#/trip/' + trip + '/apply'); await set('ap-pallets', 2); await click('[data-act=apply-submit]'); ok(S.activeReq(trip).cargo.pallets === 2, 'two pallets'); });
  await step('AGS accepts', async () => { await signIn('AGS', 'ops', 'ORD'); await go('#/trip/' + trip + '?f=share'); const b = $$('[data-act=req-accept], [data-act=req-decide-open][data-mode=accept]').filter(vis)[0]; b.click(); await sleep(30); if (document.getElementById('rq-id')) { scan('accept dialog'); await click('[data-act=req-decide-do]'); } ok(E.cargoOf(S.trip(trip)).some((c) => c.owner === 'SPX'), 'their freight is on the truck'); });
  await step('trip tabs', async () => { for (const f of ['', '?f=route', '?f=cargo', '?f=share', '?f=money', '?f=talk']) { await go('#/trip/' + trip + f); scan('tab ' + f); } });
  await step('delivery order', async () => { await click('[data-act=trip-menu]'); await click('[data-act=do-open]'); });
  await step('close it', async () => { await click('.modal [data-act=layer-close]'); });
  await step('message', async () => { await go('#/trip/' + trip + '?f=talk'); const i = $$('#msg-text, .msgbox input, .composer input, [data-enter=msg-send]').filter(vis)[0]; i.value = 'Truck is on time'; await click('[data-act=msg-send]'); });
  await step('comment on a stop', async () => { await go('#/trip/' + trip + '?f=route'); await click('[data-act=cm-toggle]'); scan('thread'); });
  await step('comment empty', async () => { await click('[data-act=cm-send]'); });
  await step('comment sent', async () => { const i = $$('[data-enter=cm-send]').filter(vis)[0]; i.value = 'Use door 4'; await click('[data-act=cm-send]'); });
  await step('reply', async () => { await click('[data-act=cm-reply]'); const i = $$('[data-enter=cm-send]').filter(vis)[0]; i.value = 'OK'; const b = i.parentElement.querySelector('[data-act=cm-send]'); b.click(); await sleep(30); });
  await step('resolve', async () => { await click('[data-act=cm-resolve]'); });
  await step('the table of runs', async () => {
    await signIn('DRV'); const n = () => $$('.run-t .run').length, more = () => $$('.run-more').length, all = n(); ok(all >= 2 && !more(), 'a line for each run, nothing open');
    await click('.run-t .run .c-lane'); ok(more() === 1 && $$('.run-more .stops').length === 1, 'a click on the line opens it'); scan('a run open');
    await click('.run-t .run .c-x button', 1); ok(more() === 1 && $$('.run-t .run')[1].classList.contains('on'), 'the next one opens instead');
    await click('.run-t .run .c-x button', 1); ok(!more(), 'and closes');
    await click('[data-act=run-set][data-v=road]'); ok(n() > 0 && n() < all, 'only those on the road'); await click('[data-act=run-set][data-v=done]'); ok(n() === 1 && more() === 1, 'the finished one, shown open'); scan('runs done');
    await click('[data-act=run-set][data-v=""]'); const s = find('.toolbar select'); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); await sleep(30); ok(n() > 0 && n() < all, 'one driver'); scan('one driver');
  });
  /* 7 docks and driver, until everything is delivered */
  async function whole(id) {
    for (let guard = 0; guard < 60; guard++) {
      const t = S.trip(id); if (t.status === 'done') return;
      const task = S.get().tasks.filter((k) => k.trip === id && k.status === 'open' && ['stage', 'load', 'receive', 'driver_ack', 'drive', 'prep', 'wh_stage', 'wh_load', 'wh_recv'].concat([k.type]).includes(k.type) && !/bill|cw|approve|exc/.test(k.type))[0];
      const seat = task ? S.seatOf(task) : null, d = S.driverNext(t);
      if (d && !d.waiting && !S.get().tasks.some((k) => k.trip === id && k.status === 'open' && k.role === 'driver' && k.type === 'driver_ack')) {
        await signIn('DRV'); await sleep(20); const b = $$('[data-act=driver-step][data-trip="' + id + '"]')[0]; if (!b) throw new Error('driver has no button for ' + id); b.click(); await sleep(40); scan('driver'); log.push('       driver ' + d.label + '  «' + toast() + '»'); clearToasts(); continue;
      }
      if (!task) throw new Error('nothing to do but status ' + t.status);
      const role = TS.ROLES[task.role];
      if (role.kind === 'driver') await signIn('DRV'); else await signIn(role.co, role.kind, task.branch || 'ORD');
      const sel = '[data-task="' + task.id + '"]', b = $$(sel).filter(vis)[0];
      if (!b) throw new Error(S.role().label + ' has no button for ' + task.type + ' ' + task.title + ' at ' + here());
      const act = b.getAttribute('data-act'); b.click(); await sleep(40); scan(act);
      if (act === 'wh-load-open') { const st = $$('.modal .stepper button, .modal .step button').filter(vis); await click('[data-act=wh-load-do]'); }
      if (act === 'wh-recv-open') await click('[data-act=wh-recv-do]');
      log.push('       ' + S.role().label + ' ' + act + '  «' + toast() + '»'); clearToasts();
    }
    throw new Error('never finished: ' + S.trip(id).status);
  }
  await step('confirm if needed', async () => { await signIn('AGS', 'ops', 'ORD'); const t = S.trip(trip); if (t.status === 'open') { await go('#/trip/' + trip); await click('[data-act=trip-menu]'); await click('[data-act=confirm-trip]'); } ok(/confirmed|loading|staging/.test(S.trip(trip).status), 'status ' + S.trip(trip).status); });
  await step('docks and driver', async () => { await whole(trip); ok(S.trip(trip).status === 'done', 'done'); });
  /* the truck from LAX unloads at a warehouse, so the driver has to wait for the dock */
  await step('a truck that unloads at a warehouse', async () => { const id = S.get().demo.lax; await signIn('AGS', 'ops', 'LAX'); await go('#/trip/' + id); await click('[data-act=trip-menu]'); await click('[data-act=confirm-trip]'); await whole(id); ok(S.trip(id).status === 'done', 'done'); });
  /* 8 money */
  await step('issue the bill', async () => { await signIn('AGS', 'fin'); await click('[data-act=bill-issue], .row a[href*="f=money"], .row [data-act=go]'); if (!S.bill(trip).no) { await go('#/trip/' + trip + '?f=money'); await click('[data-act=bill-issue]'); } ok(S.bill(trip).no, 'bill number'); });
  await step('SpeedX confirms', async () => { await signIn('SPX', 'ops', 'ORD'); await go('#/trip/' + trip + '?f=money'); scan('spx money'); await click('[data-act=bill-confirm]'); ok(S.bill(trip).status === 'confirmed', 'confirmed'); });
  await step('AGS settles', async () => { await signIn('AGS', 'fin'); await go('#/trip/' + trip + '?f=money'); await click('[data-act=bill-settle]'); ok(S.bill(trip).status === 'settled', 'settled'); });
  await step('fee note', async () => { const d = $$('details').filter((x) => x.querySelector('[data-act=bill-note]'))[0]; if (d) d.open = true; const i = document.getElementById('fee-note-' + trip); i.value = 'Agreed on the phone'; await click('[data-act=bill-note]'); });
  await step('cost allocation', async () => { await go('#/alloc/' + trip); scan('alloc'); await click('[data-act=alloc-basis][data-v=weight]'); await click('[data-act=alloc-basis][data-v=volume]'); await click('[data-act=alloc-basis][data-v=pallets]'); });
  await step('CargoWise page', async () => { await go('#/cw/' + trip); });
  await step('add a charge', async () => { const b = $$('[data-act=cw-line]').filter(vis); if (b.length) { b[b.length - 1].click(); await sleep(30); } });
  await step('push', async () => { const b = $$('[data-act=cw-push]').filter(vis)[0]; if (b) { b.click(); await sleep(200); } scan('push result'); });
  await step('push a clean trip', async () => { const t = S.get().trips.filter((x) => S.cwRelevant(x) && x.id !== trip).map((x) => x.id); for (const id of t.slice(0, 6)) { await go('#/cw/' + id); scan('cw ' + id); const b = $$('[data-act=cw-push]').filter(vis)[0]; if (b && !b.disabled) { b.click(); await sleep(150); scan('pushed ' + id); log.push('       push ' + id + ' «' + toast() + '»'); clearToasts(); } } });
  await step('fee rules', async () => { await go('#/billing?f=rule'); const i = $$('[data-in=rule-set]').filter(vis)[0]; if (i) { i.dispatchEvent(new Event('change', { bubbles: true })); await sleep(30); } });
  /* 9 when something goes wrong */
  await step('report a delay', async () => { await signIn('DRV'); await click('.run-t .run .c-x button'); await click('[data-act=delay-open]'); scan('delay'); await click('[data-act=delay-do]'); });
  await step('report a problem', async () => { await signIn('AGS', 'wh', 'ORD'); await click('[data-act=exc-report-open]'); scan('exc'); const n = $$('.modal input[type=text], .modal textarea').filter(vis)[0]; if (n) { n.value = '1 pallet too tall'; } await click('[data-act=exc-report-do]'); });
  await step('handle it', async () => { const x = S.get().trips.filter((t) => S.openExceptions(t).length)[0]; const r = TS.opsRole(x.owner); await signIn(x.owner, 'ops', x.branch); await go('#/trip/' + x.id); const b = $$('[data-act=exc-open]').filter(vis)[0]; if (!b) throw new Error('no button for the exception on ' + x.id + ' as ' + r); b.click(); await sleep(30); scan('exc-open'); const i = $$('.modal input[type=text], .modal textarea').filter(vis)[0]; i.value = 'Agreed, next truck'; await click('[data-act=exc-do]'); });
  await step('cancel a trip', async () => { await signIn('AGS', 'ops', 'ORD'); const t = S.get().trips.filter((x) => S.can('ags_ops', 'cancel', x))[0]; await go('#/trip/' + t.id); await click('[data-act=trip-menu]'); await click('[data-act=trip-cancel-open]'); scan('cancel'); await click('[data-act=trip-cancel-do]'); ok(S.trip(t.id).status === 'canceled', 'canceled'); });
  await step('reject a request', async () => { const q = S.get().requests.filter((x) => x.status === 'pending')[0]; if (!q) { log.push('       (no pending request left)'); return; } const t = S.trip(q.trip); await signIn(t.owner, 'ops', t.branch); await go('#/trip/' + t.id + '?f=share'); await click('[data-act=req-decide-open][data-mode=reject]'); scan('reject'); await set('rq-note', 'No space'); await click('[data-act=req-decide-do]'); });
  await step('withdraw a request', async () => { await signIn('AGS', 'ops', 'ORD'); const t = S.get().trips.filter((x) => S.can('ags_ops', 'apply', x))[0]; if (!t) { log.push('       (no open SpeedX truck left)'); return; } await go('#/trip/' + t.id + '/apply'); await set('ap-pallets', 1); await click('[data-act=apply-submit]'); await click('[data-act=req-withdraw]'); });
  /* 10 the rest */
  await step('tasks', async () => { await go('#/tasks'); });
  await step('trips filter', async () => { await go('#/trips'); await click('[data-act=board-more]'); scan('filter'); await set('board-q', 'zzz'); scan('nothing found'); await click('[data-act=board-reset]'); });
  await step('station switch', async () => { await click('[data-act=me-open]'); await click('[data-act=station][data-branch=LAX]'); ok(S.role().branch === 'LAX', 'LAX'); for (const r of ['#/home', '#/inbound', '#/plan', '#/trips', '#/billing']) { await go(r); scan('LAX ' + r); } });
  await step('guide', async () => { await click('[data-act=me-open]'); await click('[data-act=guide-open]'); scan('guide'); await click('.gsteps [data-act=seat]', 2); });
  await step('copy a trip', async () => { await signIn('AGS', 'ops', 'ORD'); await go('#/trip/' + trip); await click('[data-act=trip-menu]'); await click('[data-act=trip-copy]'); ok(here() === '#/new', 'the form'); });
  await step('every seat, every page', async () => {
    for (const [co, kind, b] of [['AGS', 'ops', 'ORD'], ['SPX', 'ops', 'ORD'], ['AGS', 'fin'], ['AGS', 'wh', 'ORD'], ['SPX', 'wh', 'ORD'], ['DRV'], ['AGS', 'wh', 'JFK'], ['SPX', 'ops', 'LAX']]) {
      await signIn(co, kind, b);
      const routes = ['#/home', '#/inbound', '#/plan', '#/plan?f=req', '#/trips', '#/tasks', '#/bookings', '#/billing', '#/billing?f=ledger', '#/billing?f=rule', '#/billing?f=openq', '#/cw', '#/alloc', '#/warehouse', '#/driver'];
      S.get().trips.slice(0, 40).forEach((t) => { if (S.canSee(S.role().id, t)) ['', '?f=route', '?f=cargo', '?f=share', '?f=money', '?f=talk'].forEach((f) => routes.push('#/trip/' + t.id + f)); });
      for (const r of routes) { TS.app.go(r); scan(S.role().id + ' ' + r); if (/undefined|NaN|\[object|没有显示出来/.test(document.getElementById('app').innerText)) throw new Error('bad text on ' + r + ' as ' + S.role().id); }
      await sleep(0);
    }
  });
  await step('reset', async () => { await click('[data-act=me-open]'); await click('[data-act=reset-open]'); scan('reset'); await click('[data-act=reset-do]'); ok(/^#\/login/.test(here()), 'back at the sign-in'); });
  return { log, fails, left, misses: TS.I18N.misses ? Object.keys(TS.I18N.misses).map((k) => ({ k, zh: TS.I18N.misses[k].zh })) : [] };
})()
