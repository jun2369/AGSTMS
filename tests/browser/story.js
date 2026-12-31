/* the whole demo, clicked through like a person would: runs inside the page, returns what happened */
(async function () {
  const log = [], fails = [], left = {};
  const EN = TS.I18N.lang === 'en', HAN = /[\u3400-\u9fff]/;
  const $$ = (s) => [...document.querySelectorAll(s)], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const S = TS.S, E = TS.E, here = () => TS.app.route(), text = () => document.getElementById('app').innerText;
  function scan(at) {
    if (!EN) return;
    const w = document.createTreeWalker(document.body, 5, null); let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { const p = n.parentElement; if ((HAN.test(n.nodeValue) || /[^.]\.\.(?!\.)|\?\?|\.,|,\./.test(n.nodeValue)) && p && !p.closest('textarea,script,style,noscript,[translate="no"],.raw') && !left[n.nodeValue.trim()]) left[n.nodeValue.trim()] = at; }
      else if (!n.closest('[translate="no"]')) { ['placeholder', 'title', 'aria-label'].forEach((a) => { const v = n.getAttribute(a); if (v && HAN.test(v) && !left['@' + v]) left['@' + v] = at; }); }
    }
  }
  function find(sel, i) { const es = $$(sel).filter(vis), e = es[i || 0]; if (!e) throw new Error('not on the page: ' + sel); return e; }
  async function press(e) { e.scrollIntoView({ block: 'center' }); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); e.click(); await sleep(25); }
  async function click(sel, i) { const e = find(sel, i); if (e.disabled) throw new Error('disabled: ' + sel); await press(e); }
  async function change(e, v) { if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); const f = e.id && document.getElementById(e.id) || e; f.dispatchEvent(new Event('change', { bubbles: true })); await sleep(25); }
  async function set(id, v) { const e = document.getElementById(id); if (!e) throw new Error('no field ' + id); await change(e, v); }
  const toast = () => $$('.toast').map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | ');
  const ok = (c, m) => { if (!c) throw new Error(m); };
  async function step(name, fn) {
    document.getElementById('toasts').innerHTML = '';
    try {
      await fn(); await sleep(40); scan(name);
      const t = toast(), page = document.getElementById('app').innerText;
      if (/没有显示出来|did not show/.test(page)) throw new Error('crash page');
      if (/undefined|NaN|\[object/.test(page)) throw new Error('bad text on the page');
      if (/没有完成|did not finish|not completed/.test(t)) throw new Error('action failed: ' + t);
      if (document.documentElement.scrollWidth > innerWidth) throw new Error('wider than the screen: ' + document.documentElement.scrollWidth);
      log.push('ok   ' + name + '  ' + here() + (t ? '  «' + t + '»' : ''));
    } catch (e) { fails.push(name + ': ' + e.message + '  ' + here()); log.push('FAIL ' + name + ': ' + e.message + '  ' + here() + ' «' + toast() + '»'); if (TS.U.layer().innerHTML) TS.U.closeLayer(); }
  }
  async function signIn(role) {
    if (S.role().id === role && !/^#\/login/.test(here())) return;
    if (!/^#\/login/.test(here())) { await click('[data-act=me-open]'); await click('[data-act=login-open]'); }
    if (!find('.lg-who').open) await click('.lg-who summary');
    await click('[data-act=login-set][data-v=' + role + ']'); await click('[data-act=login-do]');
    ok(S.role().id === role && here() === S.role().home, 'signed in as ' + role);
  }
  const go = async (to) => { TS.app.go(to); await sleep(30); };
  const row = (id) => $$('tr.ord').filter((r) => r.getAttribute('data-bk') === id)[0];
  const state = (id) => S.bookingState(S.booking(id)).status;
  /* photos as a phone would hand them over */
  async function photos(n, i) {
    const files = new DataTransfer(), before = TS.V.pics.list.length;
    for (let k = 0; k < n; k++) { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = ['#2563eb', '#16a34a', '#dc2626'][k % 3]; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#fff'; x.font = '200px Arial'; x.fillText('PHOTO ' + (k + 1), 200, 660); files.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8))], 'IMG_' + k + '.jpg', { type: 'image/jpeg' })); }
    const f = $$('#photo-draft input[type=file]')[i || 0]; f.files = files.files; f.dispatchEvent(new Event('change', { bubbles: true }));
    for (let k = 0; k < 100 && (TS.V.pics.busy || TS.V.pics.list.length < before + n); k++) await sleep(40);
    ok(TS.V.pics.list.length === before + n && $$('#photo-draft .ph img').length === before + n, n + ' photos are in the dialog');
  }
  let mine, theirs, trip;

  /* 1 sign in: one button, nothing to type, no station to choose */
  await step('the sign-in page', async () => { ok(/^#\/login/.test(here()), 'comes first'); ok(!$$('input, textarea, select').filter(vis).length, 'nothing to type or choose'); ok($$('.login img').length === 2 && $$('.login img').every((i) => i.complete && i.naturalWidth > 600), 'the logo and the photo are there'); ok(/Microsoft/.test(find('.lg-go').innerText) && /@agslogistics\.com/.test(text()), 'the company account'); });
  await step('one click on Sign in', async () => { await click('[data-act=login-do]'); ok(here() === '#/home' && S.role().id === 'ags_ops', 'AGS operations'); });
  await step('notifications', async () => { await click('[data-act=bell-open]'); scan('bell'); await click('[data-act=notes-read]'); });

  /* 2 Inbound Order: everybody's orders, who entered them, how far they are */
  await step('the list of all orders', async () => {
    await click('a[href="#/inbound"]'); const rows = $$('tr.ord'), all = S.get().bookings.length;
    ok(rows.length === all && all >= 10, 'all ' + all + ' orders'); ok(rows.every((r) => /@(agslogistics\.com|speedx\.io)/.test(r.innerText)), 'each says who entered it');
    ok(['AGS', 'SPX'].every((co) => rows.some((r) => S.booking(r.getAttribute('data-bk')).co === co)), 'of both companies'); ok(rows.every((r) => r.querySelector('.ost')), 'each has a state');
  });
  await step('a state filters the list', async () => { for (const s of ['open', 'planned', 'transit', 'delivered']) { await click('[data-act=ord-tile][data-v=' + s + ']'); const n = Number(find('[data-act=ord-tile][data-v=' + s + '] b').innerText); ok(n > 0 && $$('tr.ord').length === n && $$('tr.ord').every((r) => state(r.getAttribute('data-bk')) === s), s + ' ' + n); } await click('[data-act=ord-tile][data-v=""]'); });
  await step('company, station, my own, search', async () => {
    const all = $$('tr.ord').length; await click('[data-act=ord-set][data-k=co][data-v=SPX]'); ok($$('tr.ord').length < all && $$('tr.ord').every((r) => S.booking(r.getAttribute('data-bk')).co === 'SPX'), 'SpeedX only'); await click('[data-act=ord-set][data-k=co][data-v=""]');
    const h = find('select[data-in=ord-set]'); await change(h, 'LAX'); ok($$('tr.ord').length > 0, 'LAX'); await change(find('select[data-in=ord-set]'), '');
    await change(find('input[data-k=mine]'), true); ok($$('tr.ord').length > 0 && $$('tr.ord').every((r) => S.booking(r.getAttribute('data-bk')).by === S.role().person), 'mine'); await change(find('input[data-k=mine]'), false);
    await set('ord-q', 'zzz'); scan('nothing found'); ok(!$$('tr.ord').length, 'nothing'); await click('[data-act=ord-reset]'); ok($$('tr.ord').length === all, 'all again');
  });
  await step('new order without a destination', async () => { await click('[data-act=bk-new]'); scan('order form'); await click('[data-act=bk-save]'); ok(find('#bk-msg .note.err'), 'is told what is missing'); });
  await step('new order', async () => {
    const before = S.get().bookings.length; await set('bk-from', 'WH_AGS_ORD'); await set('bk-to', 'WH_AGS_LAX'); await set('bk-pallets', 7); await set('bk-day', 1); await click('.modal .more-d summary'); await set('bk-ref', '160-5588'); await set('bk-client', 'Sunrise Trading'); await click('[data-act=bk-save]');
    ok(S.get().bookings.length === before + 1, 'saved'); mine = TS.V.ord.fresh; ok(row(mine) && S.booking(mine).by === S.role().person && state(mine) === 'open', 'on the list, by me, waiting for a truck');
  });
  await step('order from a pasted message', async () => {
    const before = S.get().bookings.length; await click('[data-act=ai-open]'); await click('[data-act=ai-chip]', 0); await sleep(700); scan('reading');
    for (let n = 0; n < 6; n++) { const q = $$('[data-act=ai-pick]').filter((b) => vis(b) && !b.parentElement.querySelector('.on'))[0]; if (!q) break; await press(q); }
    await click('[data-act=ai-save]'); ok(S.get().bookings.length === before + 1, 'one order more');
  });
  await step('the message box: clear, empty, settings', async () => { if (!$$('[data-act=ai-run]').filter(vis).length) await click('[data-act=ai-open]'); await click('[data-act=ai-chip]', 1); await sleep(700); await click('[data-act=ai-clear]'); await click('[data-act=ai-run]'); ok(toast(), 'asks for a message'); await click('[data-act=ai-settings]'); scan('ai settings'); await click('.modal [data-act=layer-close]'); });
  await step('everybody sees my order', async () => {
    for (const r of ['ags_wh', 'ags_fin', 'spx_ops', 'spx_wh']) {
      await signIn(r); await go('#/inbound'); ok(row(mine), r + ' has it on the list'); ok(row(mine).innerText.indexOf(S.booking(mine).by) >= 0, r + ' sees who entered it'); await press(row(mine)); scan('order as ' + r);
      const t = find('.modal').innerText; ok(/Sunrise/.test(t) === (r === 'ags_fin'), r + (r === 'ags_fin' ? ' sees' : ' does not see') + ' the client'); await click('.modal [data-act=layer-close]');
    }
  });

  /* 3 a truck: from one place to one place */
  await step('a truck for it', async () => {
    await signIn('ags_ops'); await go('#/inbound'); await press(row(mine).querySelector('button.btn') || row(mine)); await click('[data-act=bk-newtrip]'); ok(here() === '#/new', 'the form');
    ok(document.getElementById('f-origin').value === 'WH_AGS_ORD' && document.getElementById('f-dest').value === 'WH_AGS_LAX', 'both ends are filled in'); ok(!$$('[data-act=form-stop]').length && $$('.ends select').length === 2, 'no other stop can be added'); ok($$('.cline').length === 1, 'and the freight is on it');
  });
  await step('the same place twice is refused', async () => { await set('f-dest', 'WH_AGS_ORD'); await click('[data-act=form-save][data-mode=ready]'); ok(find('#f-issues'), 'says why'); await set('f-dest', 'WH_AGS_LAX'); });
  await step('carrier, driver, cost, a line by hand', async () => { await set('f-carrier', 'Prairie Star Transport'); const d = find('.formcol > .panel:nth-of-type(2) .more-d, .panel .more-d'); if (!d.open) await press(d.querySelector('summary')); await set('f-driver', 'Sam Ortiz'); await set('f-truckNo', 'TRL 5301'); await set('f-linehaul', 4650); await click('[data-act=form-line][data-op=add]'); await set('f-cargo-1-pallets', 3); await set('f-cargo-1-desc', 'Electronics'); await click('[data-act=view3d][data-v="1"]'); await click('[data-act=view3d][data-v="0"]'); });
  await step('save and publish', async () => { await click('[data-act=form-save][data-mode=publish]'); trip = here().match(/T-\d+/)[0]; ok(S.serial(trip) === S.serial(mine), 'the truck has the number of its first order'); await click('[data-act=publish-do]'); ok(S.trip(trip).status === 'open' && state(mine) === 'planned', 'open; the order is planned'); });
  await step('back from sharing and again', async () => { await click('[data-act=trip-menu]'); scan('trip menu'); await click('[data-act=unpublish]'); ok(S.trip(trip).status === 'ready', 'ready'); await click('[data-act=publish-open]'); await click('[data-act=publish-do]'); ok(S.trip(trip).status === 'open', 'open'); });

  /* 4 SpeedX rides along */
  await step('SpeedX enters an order and asks for a ride', async () => {
    await signIn('spx_ops'); await go('#/inbound'); await click('[data-act=bk-new]'); await set('bk-from', 'WH_SPX_ORD'); await set('bk-to', 'WH_SPX_LAX'); await set('bk-pallets', 4); await set('bk-day', 1); await click('[data-act=bk-save]'); theirs = TS.V.ord.fresh; ok(S.booking(theirs).co === 'SPX', 'their order');
    await go('#/trip/' + trip); ok(!/4,650|Sunrise|160-5588/.test(text()), 'no cost, client or number of AGS'); await click('[data-act=go][data-to$="/apply"]'); await set('ap-bk', theirs); ok(/apply$/.test(here()) && find('.verdict, .vd, [class*=verdict]'), 'the page says whether it fits');
  });
  await step('too many pallets are refused', async () => { await set('ap-pallets', 26); ok($$('.formbar .btn.primary')[0].disabled, 'cannot be sent'); await set('ap-pallets', 4); });
  await step('the other choices of the request', async () => { await click('[data-act=apply-settle][data-v=pay]'); await click('[data-act=apply-settle][data-v=bill]'); await click('[data-act=apply-win][data-v=am]'); await click('[data-act=apply-win][data-v=""]'); });
  await step('sent', async () => { await click('[data-act=apply-submit]'); ok(S.activeReq(trip) && state(theirs) === 'requested', 'asked for'); });
  await step('AGS asks for a change', async () => { await signIn('ags_ops'); await go('#/plan?f=req'); ok(find('[data-act=req-accept], [data-act=go][data-to*="f=share"]'), 'on the list of requests'); await go('#/trip/' + trip + '?f=share'); await click('[data-act=req-decide-open][data-mode=changes]'); await click('[data-act=req-decide-do]'); ok(find('#rq-msg').innerHTML || $$('.modal').length, 'a reason is needed'); await set('rq-note', '3 at most'); await click('[data-act=req-decide-do]'); ok(S.activeReq(trip).status === 'changes', 'sent back'); });
  await step('SpeedX changes it', async () => { await signIn('spx_ops'); await go('#/trip/' + trip + '/apply'); await set('ap-pallets', 3); await click('[data-act=apply-submit]'); ok(S.activeReq(trip).cargo.pallets === 3, '3 pallets'); });
  await step('AGS accepts', async () => { await signIn('ags_ops'); await go('#/trip/' + trip + '?f=share'); await click('[data-act=req-accept]'); ok(E.cargoOf(S.trip(trip)).some((c) => c.owner === 'SPX') && state(theirs) === 'planned', 'on the truck'); });
  await step('confirm', async () => { if (S.trip(trip).status !== 'confirmed') { await go('#/trip/' + trip); await click('[data-act=trip-menu], [data-act=confirm-trip]'); if ($$('[data-act=confirm-trip]').filter(vis).length) await click('[data-act=confirm-trip]'); } ok(S.trip(trip).status === 'confirmed', S.trip(trip).status); });
  await step('no e-mail before it leaves', async () => { ok(!S.get().outbox.some((x) => x.trip === trip), 'none'); await go('#/inbound'); ok(!row(mine).querySelector('[data-act=wh-go-open]'), 'planned: nothing to press in the line'); await press(row(mine)); ok(find('.modal [data-act=wh-go-open]') && find('.modal [data-act=delay-open]'), 'the order offers both'); scan('planned order'); await click('.modal .foot [data-act=layer-close], .modal [data-act=layer-close]'); });
  await step('every tab of the truck', async () => { for (const f of ['', '?f=cargo', '?f=route', '?f=share', '?f=photo', '?f=money', '?f=talk']) { await go('#/trip/' + trip + f); scan('tab ' + f); } });
  await step('delivery order', async () => { await click('[data-act=trip-menu]'); await click('[data-act=do-open]'); scan('DO'); const t = find('#doc').innerText; ok(/AGS-1/.test(t) && /SPEEDX-1/.test(t), 'names the labels'); await click('.modal [data-act=layer-close]'); });

  /* 5 the docks: labels, loading, leaving, arriving, with photos */
  await step('both docks put their freight ready', async () => { for (const r of ['spx_wh', 'ags_wh']) { await signIn(r); ok(here() === '#/warehouse', 'the dock'); const b = $$('[data-act=wh-stage]').filter((x) => S.task(x.getAttribute('data-task')).trip === trip)[0]; ok(b, r + ' has the button'); await press(b); } });
  await step('a filter of the dock', async () => { for (const f of ['stage', 'load', 'go', 'recv', 'done', '']) { await click('.toolbar [data-act=dock-set][data-v="' + f + '"]'); scan('dock ' + f); } await change(find('select[data-in=dock-hub]'), 'LAX'); await change(find('select[data-in=dock-hub]'), ''); });
  await step('labels, one to a pallet', async () => {
    await go('#/warehouse?t=' + trip); await click('.dockacts [data-act=label-open]'); await click('[data-act=label-set][data-k=co][data-v=""]'); const n = E.cargoOf(S.trip(trip)).reduce((a, c) => a + E.loaded(c), 0), nos = $$('.modal .lb-no').map((x) => x.textContent);
    ok(n === 13 && nos.length === n, n + ' pallets, ' + nos.length + ' labels'); ok(nos.slice(0, 10).join() === Array.from({ length: 10 }, (x, i) => 'AGS-' + (i + 1)).join() && nos.slice(10).join() === 'SPEEDX-1,SPEEDX-2,SPEEDX-3', nos.join());
    ok($$('.modal .lb').every((l) => /ORD\s*→\s*LAX/.test(l.innerText)), 'ORD → LAX on each'); await click('[data-act=label-set][data-k=size][data-v="2x3"]'); ok($$('.modal .lgrid.s2x3 .lb').length === 13, '2 × 3'); await click('[data-act=label-set][data-k=co][data-v=SPX]'); ok($$('.modal .lb').length === 3, 'only SpeedX'); await click('.modal [data-act=layer-close]');
  });
  await step('loaded, with photos', async () => {
    const b = $$('[data-act=wh-load-open]').filter((x) => x.getAttribute('data-trip') === trip)[0]; ok(b, 'the button'); await press(b); scan('load'); await photos(2, 0); await photos(1, 1); await click('[data-act=photo-drop]', 0); ok(TS.V.pics.list.length === 2, 'one taken out again');
    await set('wd-note', '1 pallet re-wrapped'); await click('[data-act=wh-load-do]'); ok(S.trip(trip).status === 'loading' || S.trip(trip).status === 'loaded', S.trip(trip).status); ok(S.trip(trip).photos.length === 2 && state(mine) === 'loaded', '2 photos; the order is loaded');
  });
  await step('gone: the time is filled in and stands in the subject', async () => {
    await go('#/inbound'); const b = row(mine).querySelector('[data-act=wh-go-open]'); ok(b, 'the button is in the line of the order'); await press(b); scan('go'); const sj = () => find('.mailbox b').innerText, was = document.getElementById('wd-time').value;
    ok(/^\d\d:\d\d$/.test(was) && new RegExp('^Mid-mile ORD-LAX Departure Time \\d\\d/\\d\\d/\\d{4} ' + was + '$').test(sj()), sj()); const p = was.split(':'), to = p[0] + ':' + String((Number(p[1]) + 7) % 60).padStart(2, '0'); await set('wd-time', to); ok(sj().slice(-5) === to, 'the subject follows: ' + sj());
    await photos(1); await click('[data-act=wh-go-do]'); ok(S.trip(trip).status === 'transit' && state(mine) === 'transit' && state(theirs) === 'transit', 'on the road'); const m = S.get().outbox.filter((x) => x.trip === trip); ok(m.length === 1 && m[0].subject.slice(-5) === to, 'one e-mail');
  });
  await step('late, and something is broken', async () => {
    const before = S.trip(trip).delayMin; await signIn('spx_ops'); await go('#/inbound'); await press(row(theirs).querySelector('[data-act=delay-open]')); scan('delay'); const eta = document.getElementById('dl-eta').innerText; await set('dl-min', 120); ok(document.getElementById('dl-eta').innerText !== eta, 'the new arrival is shown'); ok(/\(Updated\)$/.test(find('.mailbox b').innerText), 'and the subject'); await click('.modal .chip'); await click('[data-act=delay-do]'); ok(S.trip(trip).delayMin === before + 120, 'late');
    const m = S.get().outbox.filter((x) => x.trip === trip); ok(m.length === 2 && m[1].subject === m[0].subject + ' (Updated)' && !HAN.test(m[1].body), 'the updated e-mail: ' + m[1].body); ok(row(theirs).querySelector('small.late'), 'the list says late');
    await go('#/mail?f=out'); ok(text().indexOf(m[1].subject) >= 0, 'on the list of e-mails'); await click('.mout summary'); scan('letter'); await signIn('ags_wh'); await go('#/trip/' + trip); await click('[data-act=trip-menu]'); await click('[data-act=exc-report-open]'); scan('report'); await set('xr-kind', 'damage'); await set('xr-text', '1 box open'); await photos(1); await click('[data-act=exc-report-do]'); ok(S.openExceptions(S.trip(trip)).length === 1, 'reported');
    await signIn('ags_ops'); await go('#/trip/' + trip); await click('[data-act=exc-open]'); scan('handle'); await set('ex-note', 'Bill what arrived'); await click('[data-act=exc-do]'); ok(!S.openExceptions(S.trip(trip)).length, 'handled');
  });
  await step('received, with a photo', async () => { await signIn('ags_wh'); await go('#/warehouse?t=' + trip); const b = $$('[data-act=wh-recv-open]').filter((x) => x.getAttribute('data-trip') === trip)[0]; await press(b); scan('receive'); await photos(1); await click('[data-act=wh-recv-do]'); ok(S.trip(trip).status === 'done' && state(mine) === 'delivered' && state(theirs) === 'delivered', 'delivered'); });
  await step('the photos, step by step', async () => {
    await signIn('spx_ops'); await go('#/trip/' + trip + '?f=photo'); ok($$('.pstep .ph img').length === 5, '5 photos for SpeedX too'); await click('.pstep [data-act=photo-view]', 0); await sleep(150); scan('viewer'); const n = () => document.getElementById('v-no').textContent; ok(n() === '1 / 5', n());
    ok($$('.vtrack img')[0].naturalWidth > 1000, 'the large picture'); if ($$('.vgo.r').filter(vis).length) await click('.vgo.r'); else find('.vtrack').scrollTo({ left: innerWidth }); await sleep(700); ok(n() === '2 / 5', n()); ok(!$$('[data-act=photo-del]').length, 'only the one who took it may delete it'); await click('.vbar [data-act=layer-close]');
  });
  await step('photos on their own', async () => { await signIn('ags_wh'); await go('#/trip/' + trip + '?f=photo'); await click('.pstep [data-act=photo-open]', 0); await click('[data-act=photo-do]'); ok(toast(), 'asks for a photo'); await click('[data-act=photo-phase][data-v=arrive]'); await photos(2, 1); await click('[data-act=photo-do]'); ok(S.trip(trip).photos.length === 7, '7'); await click('.pstep [data-act=photo-view]', 0); await click('[data-act=photo-del]'); ok(S.trip(trip).photos.length === 6, 'one deleted'); });
  await step('the list says delivered, to everybody', async () => { for (const r of ['ags_ops', 'spx_wh']) { await signIn(r); await go('#/inbound'); await click('[data-act=ord-tile][data-v=delivered]'); ok(row(mine) && row(theirs), r); } });

  /* 6 money: each company its own */
  await step('the bill', async () => { await signIn('ags_fin'); await go('#/trip/' + trip + '?f=money'); await click('[data-act=bill-issue]'); ok(S.bill(trip).no, 'issued'); await signIn('spx_ops'); await go('#/trip/' + trip + '?f=money'); scan('their money'); ok(!/4,650/.test(text()), 'no cost of AGS'); await click('[data-act=bill-confirm]'); await signIn('ags_fin'); await go('#/trip/' + trip + '?f=money'); await click('[data-act=bill-settle]'); ok(S.bill(trip).status === 'settled', 'settled'); });
  await step('a note on the fee', async () => { const d = $$('details').filter((x) => x.querySelector('[data-act=bill-note]'))[0]; if (d) d.open = true; document.getElementById('fee-note-' + trip).value = 'Agreed on the phone'; await click('[data-act=bill-note]'); });
  await step('cost by order', async () => { await go('#/alloc/' + trip); for (const b of ['weight', 'volume', 'pallets']) await click('[data-act=alloc-basis][data-v=' + b + ']'); });
  await step('push to CargoWise', async () => { const ids = S.get().trips.filter((x) => S.cwRelevant(x)).map((x) => x.id); for (const id of ids.slice(0, 4)) { await go('#/cw/' + id); scan('cw'); const b = $$('[data-act=cw-push]').filter(vis)[0]; if (b && !b.disabled) { await press(b); await sleep(120); scan('pushed'); } } await go('#/billing?f=rule'); });

  /* 7 the e-mail settings */
  await step('who gets which e-mail', async () => { await signIn('ags_ops'); await click('[data-act=me-open]'); await click('.meitem[data-to="#/mail"]'); const id = find('[data-act=mail-to]').getAttribute('data-id'), before = S.mailSet(id).to.length, off = $$('[data-act=mail-to][data-id=' + id + ']').filter((b) => !b.classList.contains('on'))[0]; await press(off); ok(S.mailSet(id).to.length === before + 1, 'one more'); const sw = $$('input[data-in=mail-on]')[1]; await change(sw, !sw.checked); });
  await step('a template', async () => { await click('[data-act=mail-open]'); scan('template'); await set('mt-subject', 'Preload {{truck}} {{lane}}'); await click('[data-act=mail-field][data-v=eta]'); ok(/\{\{eta\}\}/.test(document.getElementById('mt-subject').value + document.getElementById('mt-body').value), 'inserted'); ok(!/\{\{/.test(document.querySelector('#mt-view .sj').innerText), 'the preview is filled in'); await click('[data-act=mail-save]'); await click('[data-act=mail-open]'); await click('[data-act=mail-reset]'); });
  await step('the addresses', async () => { await go('#/mail?f=who'); const i = find('input[data-in=mail-book]'); await change(i, 'not an address'); ok(toast(), 'a wrong one is refused'); await change(find('input[data-in=mail-book]'), 'demo.lena@agslogistics.com, demo.iris@agslogistics.com'); });

  /* 8 talk */
  await step('a message and a comment', async () => {
    await go('#/trip/' + trip + '?f=talk'); await set('msg-text', 'Truck is on time'); await click('[data-act=msg-send]'); ok(text().indexOf('Truck is on time') >= 0, 'there'); await go('#/trip/' + S.get().demo.main + '?f=route'); if (!$$('[data-enter=cm-send]').filter(vis).length) await click('[data-act=cm-toggle]'); find('[data-enter=cm-send]').value = 'Use door 4'; await click('[data-act=cm-send]');
    await click('[data-act=cm-reply]'); const i = $$('[data-enter=cm-send]').filter((x) => x.getAttribute('data-parent'))[0]; i.value = 'OK'; await press(i.parentElement.querySelector('[data-act=cm-send]')); await click('[data-act=cm-resolve]');
  });

  /* 9 the other ways it can go */
  await step('plan everything with one click', async () => { await go('#/plan'); await click('[data-act=bk-auto-open]'); scan('auto'); const b = $$('[data-act=bk-auto-do]').filter(vis)[0]; if (b) await press(b); else await click('.modal [data-act=layer-close]'); });
  await step('refuse a request, take one back', async () => {
    const q = S.get().requests.filter((x) => x.status === 'pending')[0]; ok(q, 'there is one'); const t = S.trip(q.trip); await signIn(TS.opsRole(t.owner)); await go('#/trip/' + t.id + '?f=share'); await click('[data-act=req-decide-open][data-mode=reject]'); scan('reject'); await set('rq-note', 'No space'); await click('[data-act=req-decide-do]'); ok(S.req(q.id).status === 'rejected', 'refused');
    const o = S.get().trips.filter((x) => S.can('spx_ops', 'apply', x))[0]; if (o) { await signIn('spx_ops'); await go('#/trip/' + o.id + '/apply'); await set('ap-pallets', 1); await click('[data-act=apply-submit]'); await click('[data-act=req-withdraw]'); ok(!S.activeReq(o.id), 'taken back'); }
  });
  await step('cancel a truck: its orders wait again', async () => { await signIn('ags_ops'); const t = S.get().trips.filter((x) => S.can('ags_ops', 'cancel', x) && x.cargo.some((c) => c.booking && S.booking(c.booking).co === 'AGS'))[0], b = t.cargo.filter((c) => c.booking && S.booking(c.booking).co === 'AGS')[0].booking; await go('#/trip/' + t.id); await click('[data-act=trip-menu]'); await click('[data-act=trip-cancel-open]'); scan('cancel'); await click('[data-act=trip-cancel-do]'); ok(S.trip(t.id).status === 'canceled' && state(b) === 'open', 'the order is free'); });
  await step('change and cancel an order', async () => { await go('#/inbound'); const b = S.get().bookings.filter((x) => S.canEditOrder('ags_ops', x))[0]; await press(row(b.id)); await click('[data-act=bk-edit]'); scan('edit'); await set('bk-pallets', 5); await click('[data-act=bk-save]'); ok(S.booking(b.id).pallets === 5, 'changed'); await press(row(b.id)); await click('[data-act=bk-cancel]'); ok(state(b.id) === 'canceled', 'canceled'); });
  await step('the same truck tomorrow', async () => { await go('#/trip/' + trip); await click('[data-act=trip-menu]'); await click('[data-act=trip-copy]'); ok(here() === '#/new' && document.getElementById('f-dest').value === 'WH_AGS_LAX', 'the form'); });
  await step('search trucks', async () => { await go('#/trips'); await click('[data-act=board-more]'); await set('board-q', 'zzz'); scan('no truck'); await click('[data-act=board-reset]'); });
  await step('the guide', async () => { await click('[data-act=me-open]'); await click('[data-act=guide-open]'); scan('guide'); const n = $$('.gsteps [data-act=seat]').length; for (let i = 0; i < n; i++) { if (!$$('.gsteps').length) { await click('[data-act=me-open]'); await click('[data-act=guide-open]'); } await click('.gsteps [data-act=seat]', i); ok(!/没有权限|找不到|not allowed|cannot find/i.test(text()), 'button ' + i + ' leads to ' + here()); } await signIn('ags_ops'); });

  /* 10 every page of every role */
  await step('every role, every page', async () => {
    for (const r of TS.ROLE_ORDER) {
      await signIn(r);
      const routes = ['#/home', '#/inbound', '#/plan', '#/plan?f=req', '#/trips', '#/tasks', '#/billing', '#/billing?f=ledger', '#/billing?f=rule', '#/cw', '#/alloc', '#/warehouse', '#/mail', '#/mail?f=who', '#/mail?f=out'];
      S.get().trips.forEach((t) => { if (S.canSee(r, t)) ['', '?f=route', '?f=cargo', '?f=share', '?f=photo', '?f=money', '?f=talk'].forEach((f) => routes.push('#/trip/' + t.id + f)); });
      for (const x of routes) { TS.app.go(x); scan(r + ' ' + x); if (/undefined|NaN|\[object|没有显示出来/.test(text())) throw new Error('bad text on ' + x + ' as ' + r); if (document.documentElement.scrollWidth > innerWidth) throw new Error(x + ' as ' + r + ' is ' + document.documentElement.scrollWidth + ' wide'); }
      await sleep(0);
    }
  });
  await step('reset', async () => { await click('[data-act=me-open]'); await click('[data-act=reset-open]'); scan('reset'); await click('[data-act=reset-do]'); ok(/^#\/login/.test(here()) && !S.booking(mine), 'back at the sign-in, as before'); });
  return { log, fails, left };
})()
