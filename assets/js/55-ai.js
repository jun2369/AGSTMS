/* Reading a message into fields: with OpenAI when the local server has a key, with the built-in rules otherwise.
   The browser never holds the key. It asks the local server (server.js), which calls OpenAI and answers with fields.
   Either way the result has the shape E.parse gives, so everything after it (questions, matching) is the same code. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E;
  var AI = TS.AI = { st: { server: false, configured: false, model: '', keyHint: '', fromEnv: false, checked: false } };
  /* Only the copy that the local server (server.js) serves talks to it. A file opened by itself, a shared copy or a
     hosted copy never calls out: it reads messages with the built-in rules. */
  var online = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) &&
               typeof fetch === 'function' && !(TS.CFG && TS.CFG.standalone);

  function call(method, path, body) {
    return fetch(path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json(); });
  }
  function take(j) {
    AI.st = { server: !!(j && j.ok), configured: !!(j && j.configured), model: (j && j.model) || '', keyHint: (j && j.keyHint) || '', fromEnv: !!(j && j.fromEnv), checked: true };
    return AI.st;
  }
  /* is the local server there, and does it have a key? */
  AI.refresh = function () {
    if (!online) { AI.st.checked = true; return Promise.resolve(AI.st); }
    return call('GET', '/api/ai/status').then(take, function () { return take(null); });
  };
  AI.saveKey = function (key, model) {
    return call('POST', '/api/ai/key', { key: key, model: model }).then(function (j) { if (j.ok) take(j); return j; }, function () { return { ok: false, error: '连不上本地服务端。' }; });
  };
  AI.removeKey = function () {
    return call('DELETE', '/api/ai/key', {}).then(function (j) { if (j.ok) take(j); return j; }, function () { return { ok: false, error: '连不上本地服务端。' }; });
  };
  AI.test = function () { return call('POST', '/api/ai/test', {}).catch(function () { return { ok: false, error: '连不上本地服务端。' }; }); };

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function str(v) { return typeof v === 'string' && v.trim() !== ''; }
  function code(v) { return str(v) ? v.trim().toUpperCase() : null; }
  function drop(list, x) { var i = list.indexOf(x); if (i >= 0) list.splice(i, 1); }
  function dayOf(iso) {
    var m = str(iso) && iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - E.realDate(0)) / 86400000) : null;
  }
  function clock(v) {
    var m = str(v) && v.match(/^(\d{1,2}):(\d{2})$/);
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
  }
  function isoToday() { var d = E.realDate(0); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  /* Lay the model's fields over what the rules read. Only values the model actually gave are taken, and every place
     is checked against the station list, so a made-up code cannot get through. */
  AI.merge = function (p, f) {
    if (f.owner === 'AGS' || f.owner === 'SPX') p.owner = f.owner;
    if (num(f.pallets) && f.pallets > 0) { p.pallets = Math.round(f.pallets); drop(p.missing, 'pallets'); }
    if (num(f.weight_lbs) && f.weight_lbs > 0) p.weight = Math.round(f.weight_lbs);
    var o = code(f.origin);
    if (o && TS.BRANCHES[o]) { p.fromHub = o; drop(p.missing, 'from'); }
    if (p.fromHub) p.from = TS.whOf(p.owner, p.fromHub);
    var d = code(f.destination);
    if (d && TS.BRANCHES[d] && d !== p.fromHub) { p.to = TS.whOf(p.owner, d); p.toHub = d; }
    else if (d && TS.LOCS['ST_' + d]) { p.to = 'ST_' + d; p.toHub = null; }
    else if (p.to && TS.LOCS[p.to].type === 'wh') p.to = TS.whOf(p.owner, TS.LOCS[p.to].hub);
    if (p.to) { drop(p.missing, 'to'); p.unclear.to = false; } else if (f.destination_unclear) p.unclear.to = true;

    var day = dayOf(f.date);
    if (day != null && day >= 0 && day < 370) { p.day = day; p.date = E.md(day); }
    if (TS.WINDOWS[f.ready_window]) { p.win = f.ready_window; p.unclear.win = false; }
    else if (f.ready_window_unclear) { p.win = null; p.unclear.win = true; }
    var rt = clock(f.ready_time);
    if (rt != null) p.readyAt = (p.day != null ? p.day : 0) * 1440 + rt;
    else if (p.win && p.day != null) p.readyAt = p.day * 1440 + TS.WINDOWS[p.win].from;
    else if (p.unclear.win) p.readyAt = null;
    var dt = clock(f.due_time), dd = dayOf(f.due_date);
    if (dt != null) p.dueBy = (dd != null ? dd : p.day != null ? p.day : 0) * 1440 + dt;

    if (typeof f.stackable === 'boolean') p.stackable = f.stackable;
    if (TS.PALLETS[f.pallet_type]) p.ptype = f.pallet_type;
    if (f.fragile === true) p.fragile = true;
    if (str(f.client)) p.client = f.client.trim().slice(0, 60);
    if (str(f.contact)) p.contact = f.contact.trim().slice(0, 40);
    if (f.settle === 'bill' || f.settle === 'pay') { p.settle = f.settle; p.unclear.settle = false; }
    else if (f.settle_unclear) { p.settle = null; p.unclear.settle = true; }
    if (num(f.bill_amount) && f.bill_amount > 0) p.bill = f.bill_amount;
    if (num(f.pay_amount) && f.pay_amount > 0) p.pay = f.pay_amount;

    var notes = (Array.isArray(f.notes) ? f.notes : []).filter(str).slice(0, 4).map(function (n) { return n.trim().slice(0, 120); });
    if (p.stackable == null) notes.push('没有说明能否堆叠，按不可堆叠估算。');
    if (p.weight == null) notes.push('没有重量，按 ' + TS.RULES.defaultLbs + ' lbs/板 估算。');
    if (p.day == null) notes.push('没有说明日期，在所有可申请的车次里找。');
    p.notes = notes;
    return p;
  };

  /* Reads a message. Resolves with { p, by: 'openai' | 'rules', model, note }; it never rejects: when the model
     cannot be reached the rules answer, and the note says so. */
  AI.read = function (text, ctx) {
    var rules = E.parse(text, ctx);
    if (!online || !AI.st.configured) return Promise.resolve({ p: rules, by: 'rules' });
    var hubs = TS.BRANCH_ORDER.slice(), stations = TS.STATIONS.map(function (id) { return TS.LOCS[id].code; });
    return call('POST', '/api/ai/parse', { text: text, co: ctx.co, today: isoToday(), hubs: hubs, stations: stations }).then(function (j) {
      if (!j || !j.ok || !j.fields) return { p: rules, by: 'rules', note: (j && j.error ? j.error : 'OpenAI 没有给出结果。') + ' 这一次改用本地规则解析。' };
      try { return { p: AI.merge(rules, j.fields), by: 'openai', model: j.model }; }
      catch (e) { return { p: E.parse(text, ctx), by: 'rules', note: 'OpenAI 的回答无法使用，这一次改用本地规则解析。' }; }
    }, function () { return { p: rules, by: 'rules', note: '连不上本地服务端，这一次改用本地规则解析。' }; });
  };
})(typeof window !== 'undefined' ? window : globalThis);
