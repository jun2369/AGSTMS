/* The load editor with a real mouse, a real finger and the keyboard, in Edge.
     node tests/browser/drag.js <project folder | html file> <folder for screenshots> [zh | en] */
'use strict';
const { spawn } = require('node:child_process'); const { pathToFileURL } = require('node:url'); const path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const target = path.resolve(process.argv[2]), out = path.resolve(process.argv[3]), lang = process.argv[4] || 'zh', PORT = 9611 + (lang === 'en' ? 1 : 0);
const page = fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target;
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (url) => new Promise((resolve, reject) => { http.get(url, (res) => { let s = ''; res.on('data', (d) => (s += d)); res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } }); }).on('error', reject); });
(async () => {
  const child = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(require('node:os').tmpdir(), 'truckshare-check', 'd' + PORT), '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let list = null; for (let i = 0; i < 60 && !list; i++) { await sleep(200); try { list = await getJson('http://127.0.0.1:' + PORT + '/json/list'); } catch (e) { /* not yet */ } }
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const waits = new Map(), events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data);
    if (d.id && waits.has(d.id)) { const w = waits.get(d.id); waits.delete(d.id); d.error ? w.j(new Error(JSON.stringify(d.error))) : w.r(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') events.push('EXCEPTION ' + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && /error|warning/.test(d.params.type)) events.push('console.' + d.params.type + ' ' + d.params.args.map((a) => a.value || a.description || '').join(' ')); };
  const send = (method, params) => new Promise((r, j) => { const id = ++seq; waits.set(id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(x.slice(0, 80) + ' -> ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, n + '-' + lang + '.png'), Buffer.from(r.data, 'base64')); };
  let good = 0, bad = 0; const check = (name, v, more) => { if (v) good++; else { bad++; console.log('  FAIL ' + name + (more !== undefined ? '  ' + JSON.stringify(more) : '')); } };
  for (const d of ['Page', 'Runtime', 'Log']) await send(d + '.enable');
  const mouse = (type, x, y, b) => send('Input.dispatchMouseEvent', { type, x, y, button: b === false ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : b === false ? 0 : 1, clickCount: 1 });
  const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const centre = (key) => ev(`(function(){var r=document.querySelector('.pl[data-p="${key}"] rect').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);
  const slot = (n) => ev(`(function(){var a=document.querySelectorAll('svg[data-ctx] .c-free');var r=a[a.length-1-${n}].getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,n:a.length}})()`);
  const plan = () => ev(`(function(){var c=document.querySelector('svg[data-ctx]').getAttribute('data-ctx'),t=c==='form'?TS.P.formTrip():TS.S.trip(c.split(':')[1]),l=TS.E.loadPlan(t);return {free:l.freeAll,hand:l.hand,pic:TS.E.picture(l),undo:((TS.V.hist[c]||{}).undo||[]).length,redo:((TS.V.hist[c]||{}).redo||[]).length,sel:TS.V.sel&&TS.V.sel.key,blocks:l.blocks.length,items:l.items.map(function(i){return [i.key,Math.round(i.x),Math.round(i.y),i.r?1:0,i.out?1:0]})}})()`);
  const at = (p, key) => p.items.find((i) => i[0] === key);
  const tap = (act, more) => ev(`(function(){var b=document.querySelector('[data-act="${act}"]${more || ''}');if(!b||b.disabled)return false;b.click();return true})()`);
  const drag = async (a, b, opt) => { opt = opt || {}; await mouse('mouseMoved', a.x, a.y, false); await mouse('mousePressed', a.x, a.y); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await sleep(12); } await sleep(40); if (opt.mid) await opt.mid(); if (!opt.hold) await mouse('mouseReleased', b.x, b.y); await sleep(60); };

  /* a truck with three lines of freight, 20 pallets on 26 places */
  const make = () => ev(`(function(){var S=TS.S,k=[6,8,6].map(function(n,i){return S.createBooking({from:'WH_AGS_ORD',to:'WH_AGS_LAX',pallets:n,day:1,readyAt:1980,ref:'L'+i})});S.demo_drag=S.createTrip({owner:'AGS',vehicle:'53',origin:'WH_AGS_ORD',dest:'WH_AGS_LAX',startAt:2160,carrier:'',driver:'',truckNo:'',linehaul:0,cargo:k.map(function(b){return {booking:b.id,ref:b.ref,desc:'',pallets:b.pallets,ptype:'std',stackable:false,weight:b.pallets*800}})},'ready').id;TS.app.go('#/trip/'+S.demo_drag)})()`);

  /* ---- desktop, a saved trip */
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 860, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(page).href + '?reset=1&seat=ags_ops&lang=' + lang }); await sleep(900);
  await make(); await sleep(150);
  let p0 = await plan(); check('starts automatic', !p0.hand && p0.free === 6, p0.free); await shot('d0-start');
  let a = await centre('c1#0'), b = await slot(0);
  await drag(a, b, { mid: async () => { await shot('d1-mid'); check('a tag says what happens', /\d/.test(await ev("(document.querySelector('.dragtag')||{}).textContent||''")), await ev("(document.querySelector('.dragtag')||{}).textContent||''")); } });
  let p1 = await plan(); check('one pallet moved to the doors', p1.hand && at(p1, 'c1#0')[1] > 500 && at(p1, 'c1#1')[1] === 0, at(p1, 'c1#0')); check('undo has one step', p1.undo === 1); check('the others stay', p1.items.filter((i, k) => i[0] !== 'c1#0' && String(i) !== String(p0.items[k])).length === 0);
  await shot('d2-moved');
  await tap('load-undo'); await sleep(60); let p2 = await plan(); check('undo gives the first picture back', p2.pic === p0.pic && p2.undo === 0 && p2.redo === 1 && !p2.hand);
  await tap('load-redo'); await sleep(60); let p3 = await plan(); check('redo puts it there again', p3.pic === p1.pic);
  const left = async (n) => { if (lang !== 'en') return; const t = await ev("(function(){var o=[],w=document.createTreeWalker(document.body,4),n;while(n=w.nextNode()){if(/[\\u4e00-\\u9fff]/.test(n.data)&&!/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentNode.tagName)&&n.data.trim()!=='中文')o.push(n.data.trim())}document.querySelectorAll('[data-tip],[title],[aria-label]').forEach(function(e){['data-tip','title','aria-label'].forEach(function(k){var v=e.getAttribute(k);if(v&&/[\\u4e00-\\u9fff]/.test(v)&&!/中文|切换语言/.test(v))o.push(k+': '+v)})});return o.slice(0,6)})()"); check('all English: ' + n, !t.length, t); };
  /* swap */
  a = await centre('c1#2'); b = await centre('c3#0'); await drag(a, b, { mid: async () => { await shot('d3-swap'); await left('while swapping'); } }); let p4 = await plan();
  check('two pallets change places', String(at(p4, 'c1#2').slice(1, 3)) === String(at(p3, 'c3#0').slice(1, 3)) && String(at(p4, 'c3#0').slice(1, 3)) === String(at(p3, 'c1#2').slice(1, 3)), [at(p4, 'c1#2'), at(p4, 'c3#0')]);
  check('everything goes to one place, so nothing is in the way', p4.blocks === 0 && !(await ev("/挡住|block/i.test(document.querySelector('.trailer-box').innerText)"))); await shot('d4-swapped'); await left('swapped');
  await ev("TS.V.sel=null;TS.app.render()"); await tap('load-turn'); await sleep(40); check('turning without a pallet explains itself', await ev("(document.getElementById('toasts')||{}).innerText||''") !== ''); await left('hint'); await ev("document.getElementById('toasts').innerHTML=''");
  /* tap + turn, R key */
  a = await centre('c2#0'); await mouse('mousePressed', a.x, a.y); await mouse('mouseReleased', a.x, a.y); await sleep(50);
  check('a click picks the pallet', (await plan()).sel === 'c2#0' && await ev("document.querySelectorAll('.pl.sel').length") === 1); await shot('d5-picked');
  await tap('load-turn'); await sleep(60); let p5 = await plan(); check('it turns', at(p5, 'c2#0')[3] === 1, at(p5, 'c2#0'));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'r', code: 'KeyR' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'r', code: 'KeyR' }); await sleep(60); check('R turns it back', at(await plan(), 'c2#0')[3] === 0);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2 }); await sleep(60); check('Ctrl+Z goes back', at(await plan(), 'c2#0')[3] === 1);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'y', code: 'KeyY', modifiers: 2 }); await sleep(60); check('Ctrl+Y goes forward', at(await plan(), 'c2#0')[3] === 0);
  /* drop outside, Escape */
  let q = await plan(); a = await centre('c2#1'); await drag(a, { x: a.x, y: a.y + 330 }, { mid: async () => { await shot('d6-outside'); await left('outside'); } }); check('let go outside: nothing changes', (await plan()).pic === q.pic && (await plan()).undo === q.undo);
  a = await centre('c2#1'); b = await slot(0); await drag(a, b, { hold: true }); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }); await mouse('mouseReleased', b.x, b.y); await sleep(50); check('Escape calls it off', (await plan()).pic === q.pic && !(await ev("!!document.querySelector('.dragtag, .pl-hand, .pl-land, .pl-up, .is-dragging')")), [(await plan()).pic === q.pic, await ev("[].map.call(document.querySelectorAll('.dragtag, .pl-hand, .pl-land, .pl-up, .is-dragging'),function(e){return e.tagName+'.'+(e.getAttribute('class')||'')})"), (await plan()).undo, q.undo]);
  /* R in the hand */
  a = await centre('c2#1'); b = await slot(1); await drag(a, b, { hold: true }); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'r', code: 'KeyR' }); await sleep(50); await shot('d7-turn-in-hand'); await mouse('mouseReleased', b.x, b.y); await sleep(60); check('turned while in the hand', at(await plan(), 'c2#1')[3] === 1, at(await plan(), 'c2#1'));
  /* whole line */
  await tap('order-auto'); await sleep(60); let r0 = await plan(); check('automatic again', !r0.hand && r0.pic === p0.pic);
  await ev("document.querySelector('[data-act=load-way][data-v=\"1\"]').click()"); await sleep(50);
  a = await centre('c1#0'); b = await centre('c2#4'); await drag(a, { x: b.x + 6, y: b.y }, { mid: () => shot('d8-line') }); let r1 = await plan(); check('a whole line moves behind the other', r1.pic !== r0.pic && !r1.hand && at(r1, 'c2#0')[1] === 0, r1.items.slice(0, 7));
  a = await centre('c1#0'); await mouse('mousePressed', a.x, a.y); await mouse('mouseReleased', a.x, a.y); await sleep(50); check('a click picks the line', await ev("document.querySelectorAll('.pl.sel').length") === 6);
  await tap('load-turn'); await sleep(60); let r2 = await plan(); check('the whole line turns', r2.items.filter((i) => /^c1#/.test(i[0]) && i[3] === 1).length === 6); await shot('d9-line-turned');
  await ev("(function(){['c2#0','c3#0'].forEach(function(k){TS.V.sel={ctx:'trip:'+TS.S.demo_drag,key:k,cargo:k.split('#')[0]};TS.A['load-turn'](document.querySelector('[data-act=load-turn]'))});return 1})()"); await sleep(60); let r3 = await plan(); check('all turned: more room', r3.free > r0.free, [r0.free, r3.free]); await shot('d10-all-turned');
  await ev("document.querySelector('[data-act=view3d][data-v=\"1\"]').click()"); await sleep(80); await shot('d11-3d'); await ev("document.querySelector('[data-act=view3d][data-v=\"0\"]').click()"); await sleep(50);
  await tap('order-auto'); await sleep(50); await ev("document.querySelector('[data-act=load-way][data-v=\"0\"]').click()");
  check('back to the start', (await plan()).pic === p0.pic);

  /* ---- the trip form */
  await ev("TS.app.go('#/edit/'+TS.S.get().demo.ready)"); await sleep(200); let f0 = await plan(); a = await centre(f0.items[0][0]); b = await slot(0);
  await drag(a, b, { mid: () => shot('f1-form') }); let f1 = await plan(); check('dragging in the form', f1.hand && f1.pic !== f0.pic); await shot('f2-form');
  await ev("document.querySelector('[data-act=form-save][data-mode=ready]').click()"); await sleep(150); let f2 = await ev("(function(){var t=TS.S.trip(TS.S.get().demo.ready);return {pic:TS.E.picture(TS.E.loadPlan(t)),lay:!!t.layout,free:TS.E.loadPlan(t).freeAll}})()"); check('the saved trip keeps the places', f2.lay && f2.free === f1.free, [f2.free, f1.free]);

  /* ---- a phone: touch */
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 860, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: pathToFileURL(page).href + '?reset=1&quiet=1&seat=ags_ops&lang=' + lang + '&x=2' }); await sleep(900);
  await make(); await sleep(150); await ev("document.querySelector('.loadtools').scrollIntoView({block:'center'})"); await sleep(80); await shot('m0-start');
  let m0 = await plan(); a = await centre('c1#0'); b = await slot(0);
  await touch('touchStart', a.x, a.y); for (let i = 1; i <= 8; i++) { await touch('touchMove', a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await sleep(16); } await sleep(60); await shot('m1-mid'); await touch('touchEnd'); await sleep(90);
  let m1 = await plan(); check('a finger moves a pallet', m1.hand && at(m1, 'c1#0')[1] > 500, at(m1, 'c1#0')); await shot('m2-moved');
  a = await centre('c2#0'); await touch('touchStart', a.x, a.y); await sleep(30); await touch('touchEnd'); await sleep(120); check('a tap picks', (await plan()).sel === 'c2#0', (await plan()).sel); await shot('m3-picked');
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 600, deviceScaleFactor: 2, mobile: true }); await sleep(80); await ev("document.querySelector('.loadtools').scrollIntoView({block:'center'})"); await sleep(80); const y0 = await ev('window.scrollY'); await touch('touchStart', 200, 240); for (let i = 1; i <= 8; i++) { await touch('touchMove', 200, 240 - 14 * i); await sleep(16); } await touch('touchEnd'); await sleep(400); const y1 = await ev('window.scrollY'); console.log('  (control: a swipe on the page scrolls ' + y0 + ' -> ' + y1 + ')'); await ev('window.scrollTo({top:' + y0 + ',behavior:"instant"})'); await sleep(120); a = await centre('c2#0'); await touch('touchStart', a.x, a.y); for (let i = 1; i <= 6; i++) { await touch('touchMove', a.x, a.y + 5 * i); await sleep(16); } await touch('touchEnd'); await sleep(90); check('the picked pallet moves up and down without scrolling the page', Math.abs(await ev('window.scrollY') - y0) < 2, [y0, await ev('window.scrollY')]);
  a = await centre('c3#1'); const u0 = (await plan()).undo; await touch('touchStart', a.x, a.y); for (let i = 1; i <= 8; i++) { await touch('touchMove', a.x + 1, a.y - 14 * i); await sleep(16); } await touch('touchEnd'); await sleep(300); check('a swipe over a pallet that is not picked scrolls the page', await ev('window.scrollY') - y0 > 20 && (await plan()).undo === u0, [y0, await ev('window.scrollY'), u0, (await plan()).undo]);
  check('nothing sticks out on the phone', await ev('document.documentElement.scrollWidth') <= 412, await ev('document.documentElement.scrollWidth'));
  try { await send('Browser.close'); } catch (e) { /* closing */ } await sleep(200); try { child.kill(); } catch (e) { /* gone */ }
  console.log('== drag ' + lang + ': ' + good + ' ok, ' + bad + ' failed'); if (events.length) console.log([...new Set(events)].slice(0, 8).join('\n'));
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAILED', e); process.exit(1); });
