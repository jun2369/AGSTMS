/* Clicks through the whole demo in a real browser (Edge), from the sign-in page to the settled bill, then prints the labels
   to PDF and measures the pages.
     node tests/browser/e2e.js <project folder | html file | http address> <zh | en> [width]
   In English it also lists texts that are still Chinese. Nothing is written into the project. */
'use strict';
const { spawn } = require('node:child_process'); const { pathToFileURL } = require('node:url'); const path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const web = /^https?:/.test(process.argv[2]) ? process.argv[2] : '', target = path.resolve(web ? '.' : process.argv[2]), lang = process.argv[3] || 'zh', W = Number(process.argv[4]) || 1366, story = process.argv[5] || 'story.js';
const PORT = 9400 + (lang === 'en' ? 1 : 0) + (W < 800 ? 10 : 0) + (story === 'story.js' ? 0 : 100);
const page = fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target, address = web || pathToFileURL(page).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (url) => new Promise((resolve, reject) => { http.get(url, (res) => { let s = ''; res.on('data', (d) => (s += d)); res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } }); }).on('error', reject); });
(async () => {
  const child = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(require('node:os').tmpdir(), 'truckshare-check', 'e' + PORT), '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let list = null; for (let i = 0; i < 60 && !list; i++) { await sleep(200); try { list = await getJson('http://127.0.0.1:' + PORT + '/json/list'); } catch (e) { /* not yet */ } }
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const waits = new Map(), events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data);
    if (d.id && waits.has(d.id)) { const w = waits.get(d.id); waits.delete(d.id); d.error ? w.j(new Error(JSON.stringify(d.error))) : w.r(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') events.push('EXCEPTION ' + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && /error|warning/.test(d.params.type)) events.push('console.' + d.params.type + ' ' + d.params.args.map((a) => a.value || a.description || '').join(' '));
    if (d.method === 'Network.requestWillBeSent' && !/^(file:|data:|about:|blob:)/.test(d.params.request.url) && !(web && d.params.request.url.indexOf(web) === 0)) events.push('NETWORK ' + d.params.request.url); };
  const send = (method, params) => new Promise((r, j) => { const id = ++seq; waits.set(id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(d + '.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: 860, deviceScaleFactor: 1, mobile: W < 800 });
  await send('Page.navigate', { url: address + '?reset=1&lang=' + lang + (lang === 'en' ? '&collect=1' : '') }); await sleep(900);
  const t0 = Date.now(), res = await send('Runtime.evaluate', { expression: fs.readFileSync(path.join(__dirname, story), 'utf8'), awaitPromise: true, returnByValue: true });
  /* opened again: the sign-in page comes first; after signing in, a refresh stays on the page. Opened for the first time: English */
  const say = async (expression) => { const x = await send('Runtime.evaluate', { expression, returnByValue: true }); return x.exceptionDetails ? 'error' : x.result.value; }, again = [];
  if (!res.exceptionDetails) {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: address }); await sleep(700);
    again.push(['opened again: sign-in first', await say('TS.app.route()') === '#/login']);
    await say('document.querySelector("[data-act=login-do]").click()'); await say('TS.app.go("#/trip/"+TS.S.get().demo.main)'); await send('Page.reload'); await sleep(700);
    again.push(['a refresh stays on the page', await say('TS.app.route()==="#/trip/"+TS.S.get().demo.main') === true]);
    const shown = 'TS.I18N.lang + " " + document.documentElement.lang + " " + /[\u3400-\u9fff]/.test(document.querySelector("h1").innerText + document.title)';
    await say('localStorage.clear()'); await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: address }); await sleep(700);
    again.push(['the first time it opens in English', await say(shown) === 'en en false']);
    await say('document.querySelector("[data-act=lang]").click()'); await sleep(100);
    again.push(['one click shows Chinese', await say(shown) === 'zh zh-CN true']);
    await send('Page.reload'); await sleep(700);
    again.push(['the chosen language is kept', await say(shown) === 'zh zh-CN true']);
    /* the labels on paper: one page for each, of exactly the label's size, with nothing else on it */
    await say('TS.S.reset();document.querySelector("[data-act=login-do]")?document.querySelector("[data-act=login-do]").click():0'); await say('window.print=function(){}');
    for (const [size, w, h] of [['4x6', 288, 432], ['2x3', 144, 216]]) {
      const n = await say('(function(){var d=TS.S.get().demo;TS.S.setRole("ags_wh");TS.app.go("#/warehouse?t="+d.load);document.querySelector(".dockacts [data-act=label-open]").click();document.querySelector("[data-act=label-set][data-k=size][data-v=\\"' + size + '\\"]").click();document.querySelector("[data-act=label-print]").click();return document.querySelectorAll("#print .lb").length})()');
      const pdf = Buffer.from((await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })).data, 'base64').toString('latin1');
      const pages = (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length, box = [...new Set((pdf.match(/\/MediaBox\s*\[[^\]]*\]/g) || []).map((x) => x.match(/[\d.]+/g).slice(2).map((v) => Math.round(Number(v))).join('x')))];
      again.push(['labels ' + size + ': ' + n + ' labels on ' + pages + ' pages of ' + box.join(' ') + ' pt', n > 0 && pages === n && box.length === 1 && box[0] === w + 'x' + h]);
      await say('dispatchEvent(new Event("afterprint"));TS.U.closeLayer()');
      again.push(['the page is back after printing', await say('!document.getElementById("print")&&!document.documentElement.classList.contains("print-labels")') === true]);
    }
  }
  try { await send('Browser.close'); } catch (e) { /* closing */ } await sleep(200); try { child.kill(); } catch (e) { /* gone */ }
  if (res.exceptionDetails) { console.log('STORY CRASHED', res.exceptionDetails.exception && res.exceptionDetails.exception.description); process.exit(1); }
  const v = res.result.value;
  again.forEach(([name, good]) => { v.log.push((good ? 'ok   ' : 'FAIL ') + name); if (!good) v.fails.push(name); });
  if (v.fails.length || Object.keys(v.left).length) process.exitCode = 1;
  console.log('== ' + lang + ' ' + W + ': ' + v.log.filter((l) => /^ok/.test(l)).length + ' steps ok, ' + v.fails.length + ' failed, ' + Object.keys(v.left).length + ' texts still Chinese, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  Object.keys(v.left).slice(0, 20).forEach((t) => console.log('  CHINESE ' + JSON.stringify(t) + '  @ ' + v.left[t]));
  if (v.fails.length) console.log(v.fails.map((x) => '  FAIL ' + x).join('\n')); if (events.length) console.log('  EVENTS\n  ' + [...new Set(events)].slice(0, 12).join('\n  '));
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAILED', e); process.exit(1); });
