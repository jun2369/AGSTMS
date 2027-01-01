/* Pallet labels: one to a pallet, numbered company by company over the truck: AGS-1, AGS-2, ... SPEEDX-1, SPEEDX-2, ...
   with the way it goes, the truck and the order. They print on 4×6 or 2×3 inch label stock: the two sizes have the same
   proportions, so it is one layout at two scales. Black on white only, as a label printer has it. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var E = TS.E, S = TS.S, U = TS.U, V = TS.V, ic = TS.icon, esc = U.esc;
  var P = TS.P = TS.P || {}, A = TS.A = TS.A || {};
  TS.LABEL_SIZES = [['4x6', '4 × 6 in', 4, 6], ['2x3', '2 × 3 in', 2, 3]];
  V.label = { size: '4x6', co: '' };

  /* ---------------------------------------------------- Code 128, subset B */
  var BARS = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');
  /* the widths of bars and gaps for a text, bar first */
  E.code128 = function (text) {
    var codes = [104], sum = 104;
    String(text).split('').forEach(function (ch, i) { var v = ch.charCodeAt(0) - 32; if (v < 0 || v > 94) v = 0; codes.push(v); sum += v * (i + 1); });
    return codes.concat([sum % 103, 106]).map(function (c) { return BARS[c]; }).join('').split('').map(Number);
  };
  function barcode(text) {
    var w = E.code128(text), x = 0, s = '';
    w.forEach(function (n, i) { if (i % 2 === 0) s += '<rect x="' + x + '" y="0" width="' + n + '" height="40"/>'; x += n; });
    return '<svg class="lb-bar" viewBox="0 0 ' + x + ' 40" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="' + esc(text) + '">' + s + '</svg>';
  }

  /* ---------------------------------------------------------------- one label */
  /* the labels a truck needs: not the ones of pallets that turned out to be missing */
  P.labels = function (trip, co) { return E.labels(trip).filter(function (l) { return !l.missing && (!co || l.co === co); }); };
  function sheet(trip, l) {
    var o = E.origin(trip), d = E.dest(trip), code = trip.id.replace('-', '') + '-' + l.co + '-' + l.no;   // short, so that the bars stay wide enough for a 203 dpi printer on 2×3
    return '<div class="lb" translate="no"><div class="lb-top"><b>' + TS.CO[l.co].tag + '</b><span>' + trip.id + '</span></div>' +
      '<div class="lb-lane"><b>' + TS.LOCS[o.loc].code + '</b><i>→</i><b>' + TS.LOCS[d.loc].code + '</b></div>' +
      '<div class="lb-no' + (l.code.length > 6 ? ' long' : '') + '">' + l.code + '</div><div class="lb-of">' + (l.of ? l.no + ' / ' + l.of : l.no) + '</div>' +
      barcode(code) + '<div class="lb-code">' + code + '</div>' +
      '<div class="lb-foot"><span>Order <b>' + (l.order || '—') + '</b></span><span>' + E.md(E.tripDay(trip)) + ' ' + E.hm(o.arrive) + '</span></div></div>';
  }
  P.labelSheet = sheet;

  /* --------------------------------------------------------------- the dialog */
  function dialogBody(trip) {
    var v = V.label, list = P.labels(trip, v.co), sz = TS.LABEL_SIZES.filter(function (x) { return x[0] === v.size; })[0], both = P.labels(trip, 'AGS').length && P.labels(trip, 'SPX').length;
    return '<div class="lbar"><div>' + U.field('尺寸', U.seg('label-set', 'size', TS.LABEL_SIZES.map(function (x) { return [x[0], x[1]]; }), v.size, '标签尺寸'), {}) + '</div>' +
      (both ? '<div>' + U.field('打谁的', U.seg('label-set', 'co', [['', '全部'], ['AGS', 'AGS'], ['SPX', 'SpeedX']], v.co, '公司'), {}) + '</div>' : '') +
      '<p class="lsum"><b>' + list.length + '</b> 张 · 每板一张</p></div>' +
      '<div class="lgrid s' + v.size + '" style="--w:' + sz[2] + '">' + list.map(function (l) { return sheet(trip, l); }).join('') + '</div>' +
      (TS.CFG.framed ? '<div class="note">' + ic('info') + '<div>在线演示里不能打印。把 HTML 文件下载到电脑上打开，就可以打印。</div></div>' : '<p class="soft">' + ic('printer') + ' 打印时选标签打印机（例如 Zebra），边距选「无」，比例 100%。</p>');
  }
  function repaint(trip) {
    var box = document.getElementById('label-box'), go = document.getElementById('label-go');
    if (!box) return;
    box.innerHTML = dialogBody(trip);
    if (go) go.innerHTML = printBtn(trip);
    if (TS.I18N && TS.I18N.apply) TS.I18N.apply(U.layer());
  }
  function printBtn(trip) { return TS.CFG.framed ? '' : U.btn('打印 ' + P.labels(trip, V.label.co).length + ' 张', 'label-print', { trip: trip.id }, 'primary', 'printer'); }
  A['label-open'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), role = S.role();
    if (!trip || !S.can(role.id, 'label', trip)) return;
    V.label.co = role.co !== trip.owner && P.labels(trip, role.co).length ? role.co : '';        // a rider's dock labels its own freight
    U.modal({ title: '标签 · ' + trip.id, icon: 'tag', wide: true, body: '<div id="label-box">' + dialogBody(trip) + '</div><input type="hidden" id="label-trip" value="' + trip.id + '">',
      foot: U.btn('关闭', 'layer-close', {}, TS.CFG.framed ? 'primary' : '') + '<span id="label-go">' + printBtn(trip) + '</span>' });
  };
  A['label-set'] = function (el) { V.label[el.getAttribute('data-k')] = el.getAttribute('data-v'); repaint(S.trip(U.val('label-trip'))); };
  /* the labels alone, one to a page of exactly the label's size; everything is put back when the print dialog closes */
  A['label-print'] = function (el) {
    var trip = S.trip(el.getAttribute('data-trip')), sz = TS.LABEL_SIZES.filter(function (x) { return x[0] === V.label.size; })[0];
    var box = document.createElement('div'), page = document.createElement('style'), html = document.documentElement;
    function clear() { if (box.parentNode) box.parentNode.removeChild(box); if (page.parentNode) page.parentNode.removeChild(page); html.classList.remove('print-labels'); root.removeEventListener('afterprint', clear); }
    box.id = 'print'; box.style.setProperty('--w', sz[2]);
    box.innerHTML = P.labels(trip, V.label.co).map(function (l) { return sheet(trip, l); }).join('');
    page.textContent = '@page { size: ' + sz[2] + 'in ' + sz[3] + 'in; margin: 0; }';
    document.head.appendChild(page); document.body.appendChild(box); html.classList.add('print-labels');
    root.addEventListener('afterprint', clear);
    try { root.print(); } catch (e) { clear(); U.toast('这里不能打印。把页面单独在浏览器里打开再试。', { tone: 'warn' }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
