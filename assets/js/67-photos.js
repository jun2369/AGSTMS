/* Photos of the freight and the truck: taken when it is loaded, when it leaves, when it arrives, and of anything that is
   wrong. On a phone "拍照" opens the camera, as often as one likes; "从相册选" takes several at once. A small picture is
   kept with the trip; the large one stays in this browser (IndexedDB, or only in memory where that is not allowed).
   Everybody on the trip sees them. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  var MAX = 12, SMALL = 320, LARGE = 1280;                              // photos in one go; the longer side in pixels

  /* the sample pictures of the demo (stock photos, marked as samples wherever they are shown) */
  TS.PICS = {
    staged: 'assets/img/ph-staged.webp', loaded: 'assets/img/ph-loaded.webp', wrapped: 'assets/img/ph-wrapped.webp',
    truck: 'assets/img/ph-truck.webp', truck2: 'assets/img/ph-truck2.webp', dropped: 'assets/img/ph-dropped.webp'
  };

  /* ------------------------------------------------------ the large pictures */
  var held = {}, db = null, tried = false;
  function store(mode, fn) {
    if (!db) return;
    try { fn(db.transaction('full', mode).objectStore('full')); } catch (e) { db = null; }
  }
  function open(then) {
    if (tried) { then(); return; }
    tried = true;
    try {
      var q = root.indexedDB.open('truckshare-photos', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('full'); };
      q.onsuccess = function () { db = q.result; then(); };
      q.onerror = q.onblocked = function () { then(); };
    } catch (e) { then(); }                                              // not allowed here: they last as long as the page is open
  }
  function keep(key, url) { held[key] = url; open(function () { store('readwrite', function (s) { s.put(url, key); }); }); }
  function large(p, then) {
    if (p.pic) { then(TS.PICS[p.pic]); return; }
    if (held[p.key]) { then(held[p.key]); return; }
    open(function () {
      store('readonly', function (s) { var q = s.get(p.key); q.onsuccess = function () { if (q.result) { held[p.key] = q.result; then(q.result); } }; });
    });
  }
  P.photoReset = function () { held = {}; open(function () { store('readwrite', function (s) { s.clear(); }); }); };

  /* ------------------------------------------------------- reading a file */
  function sized(img, max, q) {
    var k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  }
  /* a picture file → { thumb, full }, or null when the browser cannot read it */
  function read(file) {
    return new Promise(function (done) {
      var url = URL.createObjectURL(file), img = new Image();
      function end(r) { URL.revokeObjectURL(url); done(r); }
      img.onload = function () { var r = null; try { r = { thumb: sized(img, SMALL, 0.72), full: sized(img, LARGE, 0.82) }; } catch (e) { r = null; } end(r); };
      img.onerror = function () { end(null); };
      img.src = url;
    });
  }

  /* ------------------------------------------------- choosing them in a dialog */
  /* what was taken in the open dialog and not saved yet */
  P.photoDraft = function (list) { V.pics = { list: list || [], busy: 0, phase: V.pics ? V.pics.phase : 'load' }; };
  P.photoDraft(null);
  function pickers() {
    return '<label class="pickpic main">' + ic('camera') + '<span>拍照</span><input type="file" accept="image/*" capture="environment" data-in="photo-add"></label>' +
      '<label class="pickpic">' + ic('image') + '<span>从相册选</span><input type="file" accept="image/*" multiple data-in="photo-add"></label>';
  }
  function draftTiles() {
    return V.pics.list.map(function (p, i) {
      return '<span class="ph"><img src="' + p.thumb + '" alt="照片 ' + (i + 1) + '"><button type="button" class="del" data-act="photo-drop" data-i="' + i + '" aria-label="去掉这张照片">' + ic('x') + '</button></span>';
    }).join('') + (V.pics.busy ? '<span class="ph wait"><i class="spin"></i></span>' : '') + (V.pics.list.length < MAX ? pickers() : '');
  }
  function paint() {
    var box = document.getElementById('photo-draft');
    if (!box) return;
    box.innerHTML = draftTiles();
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(box);
  }
  /* the part of a dialog where photos are added */
  P.photoField = function (phase) {
    V.pics.phase = phase;
    return '<div class="field wide"><span class="lab">照片（可选，可以拍多张）</span><div class="pics" id="photo-draft">' + draftTiles() + '</div></div>';
  };
  A['photo-add'] = function (el) {
    var files = Array.prototype.slice.call(el.files || []), room = MAX - V.pics.list.length - V.pics.busy, mine = V.pics, bad = 0;
    el.value = '';
    if (!files.length) return;
    if (files.length > room) U.toast('一次最多 ' + MAX + ' 张，多出的没有加进来。', { tone: 'warn' });
    files = files.slice(0, Math.max(0, room));
    mine.busy += files.length; paint();
    files.reduce(function (chain, f) {                                   // one after the other, so a phone does not run out of memory
      return chain.then(function () { return read(f); }).then(function (r) {
        mine.busy--;
        if (r) mine.list.push({ thumb: r.thumb, full: r.full }); else bad++;
        if (V.pics === mine) paint();
      });
    }, Promise.resolve()).then(function () { if (bad) U.toast(bad + ' 张照片打不开，请换成 JPG 或 PNG。', { tone: 'warn' }); });
  };
  A['photo-drop'] = function (el) { V.pics.list.splice(Number(el.getAttribute('data-i')), 1); paint(); };
  /* a dialog waits until its photos are read in */
  P.photoBusy = function () { if (V.pics.busy) U.toast('照片还在处理，稍等一下。', { tone: 'warn' }); return V.pics.busy > 0; };
  /* the photos of the dialog go to the trip; how many there were */
  P.photoSave = function (tripId, phase, exc) {
    var list = V.pics.list;
    if (list.length) {
      list.forEach(function (p) { p.key = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); keep(p.key, p.full); });
      S.addPhotos(tripId, phase, list.map(function (p) { return { thumb: p.thumb, key: p.key }; }), exc);
    }
    P.photoDraft(null);
    return list.length;
  };

  /* ------------------------------------------------- a dialog only for photos */
  A['photo-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), phase = el.getAttribute('data-phase') || S.phaseNow(trip);
    if (!trip || !S.can(S.role().id, 'photo', trip)) return;
    P.photoDraft(null); V.pics.phase = phase;
    U.modal({ title: '拍照 · ' + trip.id, icon: 'camera', body: '<input type="hidden" id="po-trip" value="' + trip.id + '"><p class="lead">' + U.lane(trip) + '</p>' +
      U.field('这是哪一步', '<span class="seg" role="group" id="po-phase">' + phaseBtns() + '</span>', { wide: true }) + P.photoField(phase),
      foot: U.btn('取消', 'layer-close') + U.btn('保存照片', 'photo-do', {}, 'primary', 'check') });
  };
  function phaseBtns() { return S.PHASES.map(function (p) { return '<button type="button" data-act="photo-phase" data-v="' + p[0] + '" class="' + (V.pics.phase === p[0] ? 'on' : '') + '" aria-pressed="' + (V.pics.phase === p[0]) + '">' + p[1] + '</button>'; }).join(''); }
  A['photo-phase'] = function (el) {
    V.pics.phase = el.getAttribute('data-v');
    var box = document.getElementById('po-phase');
    if (box) { box.innerHTML = phaseBtns(); if (TS.I18N && TS.I18N.apply) TS.I18N.apply(box); }
  };
  A['photo-do'] = function () {
    if (P.photoBusy()) return;
    if (!V.pics.list.length) { U.toast('先拍一张，或者从相册选。', { tone: 'warn' }); return; }
    var id = U.val('po-trip'), phase = V.pics.phase, n = P.photoSave(id, phase);
    U.closeLayer(); TS.app.render();
    U.toast(id + ' 已保存 ' + n + ' 张照片（' + S.phaseName(phase) + '），这趟车上的人都能看到。');
  };

  /* ------------------------------------------------------------ showing them */
  function srcOf(p) { return p.pic ? TS.PICS[p.pic] : p.thumb; }
  function thumb(trip, p) {
    return '<button type="button" class="ph" data-act="photo-view" data-trip="' + trip.id + '" data-id="' + p.id + '" aria-label="' + S.phaseName(p.phase) + '的照片，放大看"><img src="' + srcOf(p) + '" alt="" loading="lazy">' + (p.pic ? '<i>示例照片</i>' : '') + '</button>';
  }
  /* the photos somebody attached to something: an exception */
  P.photoRow = function (trip, list) { return list.length ? '<div class="pics sm">' + list.map(function (p) { return thumb(trip, p); }).join('') + '</div>' : ''; };
  function ofPhase(trip, id) { return (trip.photos || []).filter(function (p) { return p.phase === id; }); }
  /* all of a trip's photos in one band, step by step; for the open line of the warehouse table */
  P.photoStrip = function (trip, role) {
    var can = S.can(role.id, 'photo', trip), groups = S.PHASES.filter(function (p) { return ofPhase(trip, p[0]).length; });
    if (!groups.length && !can) return '<p class="soft">还没有照片</p>';
    return '<div class="pband">' + groups.map(function (p) { return '<div class="pgroup"><small>' + p[1] + '</small><div class="pics sm">' + ofPhase(trip, p[0]).map(function (x) { return thumb(trip, x); }).join('') + '</div></div>'; }).join('') +
      (can ? '<div class="pgroup">' + (groups.length ? '<small>&nbsp;</small>' : '') + '<div class="pics sm"><button type="button" class="pickpic main" data-act="photo-open" data-trip="' + trip.id + '" data-phase="' + S.phaseNow(trip) + '">' + ic('camera') + '<span>拍照</span></button></div></div>' : '') + '</div>';
  };
  /* the photo tab of a trip: a section for every step, with a button of its own */
  P.photoPanel = function (trip, role) {
    var can = S.can(role.id, 'photo', trip), run = S.running(trip);
    if (!run && !(trip.photos || []).length) return '<p class="quietline">' + ic('camera') + '车次确认后，取货、出车、到达都可以拍照。</p>';
    return S.PHASES.map(function (p) {
      var list = ofPhase(trip, p[0]);
      if (p[0] === 'issue' && !list.length && !can) return '';
      return '<section class="pstep"><h3>' + p[1] + (list.length ? '<i class="cnt">' + list.length + '</i>' : '') + '<span class="sp"></span>' + (can ? U.btn('拍照', 'photo-open', { trip: trip.id, phase: p[0] }, 'small', 'camera') : '') + '</h3>' +
        (list.length ? '<div class="pics">' + list.map(function (x) { return '<figure>' + thumb(trip, x) + '<figcaption><span>' + E.dt(x.at) + '</span>' + U.mail(x.who) + '</figcaption></figure>'; }).join('') + '</div>' : '<p class="soft">还没有照片</p>') + '</section>';
    }).join('');
  };

  /* full screen: the photos of the trip side by side, moved with a finger, the arrows or the arrow keys */
  function shown(trip) { var out = []; S.PHASES.forEach(function (p) { out = out.concat(ofPhase(trip, p[0])); }); return out; }
  A['photo-view'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), list = trip ? shown(trip) : [], id = el.getAttribute('data-id'), at = 0;
    if (!list.length || !S.canSee(S.role().id, trip)) return;
    list.forEach(function (p, i) { if (p.id === id) at = i; });
    U.layer().innerHTML = '<div class="viewer" role="dialog" aria-modal="true" aria-label="照片"><div class="vtrack" tabindex="0">' + list.map(function (p, i) {
      return '<figure data-i="' + i + '"><img src="' + srcOf(p) + '" alt="' + S.phaseName(p.phase) + '的照片"><figcaption><b>' + S.phaseName(p.phase) + '</b><span>' + E.dt(p.at) + '</span>' + (p.pic ? '<span>示例照片</span>' : U.mail(p.who)) +
        (p.who === S.role().person && !p.pic ? '<button type="button" class="linkbtn" data-act="photo-del" data-trip="' + trip.id + '" data-id="' + p.id + '">' + ic('trash') + '删除</button>' : '') + '</figcaption></figure>';
    }).join('') + '</div><div class="vbar"><b>' + trip.id + '</b><span id="v-no"></span><span class="sp"></span><button type="button" class="hbtn" data-act="layer-close" aria-label="关闭">' + ic('x') + '</button></div>' +
      (list.length > 1 ? '<button type="button" class="vgo l" data-act="photo-go" data-d="-1" aria-label="上一张">' + ic('left') + '</button><button type="button" class="vgo r" data-act="photo-go" data-d="1" aria-label="下一张">' + ic('right') + '</button>' : '') + '</div>';
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(U.layer());
    var track = U.layer().querySelector('.vtrack'), figs = track.querySelectorAll('figure');
    list.forEach(function (p, i) { large(p, function (url) { var img = figs[i].querySelector('img'); if (document.body.contains(img) && img.getAttribute('src') !== url) img.src = url; }); });
    function count() { var n = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + 1, no = document.getElementById('v-no'); if (no) no.textContent = n + ' / ' + list.length; }
    track.addEventListener('scroll', count, { passive: true });
    track.scrollLeft = at * track.clientWidth;
    count();
    try { track.focus({ preventScroll: true }); } catch (e) { /* the arrow keys then need a click first */ }
  };
  function go(d) { var t = document.querySelector('.viewer .vtrack'); if (t) t.scrollTo({ left: (Math.round(t.scrollLeft / Math.max(1, t.clientWidth)) + d) * t.clientWidth, behavior: 'smooth' }); }
  A['photo-go'] = function (el) { go(Number(el.getAttribute('data-d'))); };
  A['photo-del'] = function (el) {
    S.removePhoto(el.getAttribute('data-trip'), el.getAttribute('data-id'));
    U.closeLayer(); TS.app.render();
    U.toast('照片已删除。');
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', function (ev) {
      if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && document.querySelector('.viewer')) { ev.preventDefault(); go(ev.key === 'ArrowLeft' ? -1 : 1); }
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
