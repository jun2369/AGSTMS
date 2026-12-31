/* Two languages: English and 中文. The demo opens in English; the button at the top right switches to 中文 and back.

   The pages are written in Chinese, and everything that is stored (trips, tasks, the activity log, comments) stays in
   Chinese whichever language is on screen. English is laid over the page after it is drawn: every piece of text is
   looked up in a table (46-i18n-en.js) and replaced. Nothing in the store depends on the language, so switching back
   simply shows the Chinese again.

   How a piece of text finds its English:
     0. a text that is in the table exactly as it stands (今天的车) takes that English
     1. words that vary are put into English first: 今天 → today, 12月31日 → 12/31, AGS ORD 仓 → AGS ORD WH, AGS 运营 → AGS Ops
     2. the text is cut at " · ", at sentence ends and at "：", and each piece is looked up on its own
     3. the key of a piece is its Chinese, with everything that is not Chinese (numbers, codes, names) replaced by {}:
            "还能放 6 板"   key "还能放{}板"   table "Room for {0} more pallets"   →  "Room for 6 more pallets"
     4. a piece that is not in the table is cut once more at commas and brackets; what is still not found stays Chinese

   TS.I18N.misses (when collecting) lists the pieces that were not found; tools/i18n-scan.js prints them. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var I = TS.I18N = { lang: 'zh', misses: null };
  var KEY = 'truckshare.language';
  function table() { return TS.I18N_EN || {}; }

  /* ------------------------------------------------------------ characters */
  var HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\u3005\u3007\uF900-\uFAFF]/;
  function han(n) { return (n >= 0x4E00 && n <= 0x9FFF) || (n >= 0x3400 && n <= 0x4DBF) || n === 0x3005 || n === 0x3007 || (n >= 0xF900 && n <= 0xFAFF); }
  function wide(n) { return (n >= 0x3000 && n <= 0x303F && n !== 0x3005 && n !== 0x3007) || (n >= 0xFF00 && n <= 0xFFEF); }   // ，。：（）「」…
  I.hasHan = function (s) { return HAN.test(s); };

  /* ------------------------------------------------- 1. words that vary */
  var WD = { '一': 'Mon', '二': 'Tue', '三': 'Wed', '四': 'Thu', '五': 'Fri', '六': 'Sat', '日': 'Sun' };
  var CITY = { '芝加哥': 'Chicago', '洛杉矶': 'Los Angeles', '纽约': 'New York', '达拉斯': 'Dallas', '亚特兰大': 'Atlanta' };
  var VARY = [
    [/(\d{4})年(\d{1,2})月(\d{1,2})日/g, '$2/$3/$1'],
    [/(\d{1,2})月(\d{1,2})日/g, '$1/$2'],
    [/周([一二三四五六日])/g, function (m, d) { return WD[d]; }],
    [/今晚/g, 'tonight'], [/今天/g, 'today'], [/明天/g, 'tomorrow'], [/后天/g, 'in 2 days'], [/昨天/g, 'yesterday'], [/前天/g, '2 days ago'], [/次日/g, 'next day'],
    [/(\d+)\s*天\s*(\d+)\s*小时/g, '$1 d $2 h'],
    [/(\d+)\s*小时\s*(\d+)\s*分钟?/g, '$1 h $2 min'],
    [/(\d+)\s*小时/g, '$1 h'],
    [/(\d+)\s*分钟/g, '$1 min'],
    [/(\d+)\s*分(?![\u4E00-\u9FFF])/g, '$1 min'],
    [/(\d+)\s*天(?![\u4E00-\u9FFF])/g, '$1 d'],
    [/(AGS|SpeedX) ([A-Z]{3}) 仓(?!库)/g, '$1 $2 WH'],
    [/([A-Z]{3}) 站(?![点内台长位])/g, '$1 station'],
    [/(AGS|SpeedX) 运营/g, '$1 Ops'], [/(AGS|SpeedX) 仓库/g, '$1 Warehouse'], [/AGS 财务 \/ 管理员/g, 'AGS Finance / Admin'], [/司机 \/ 调度/g, 'Driver / Dispatch'],
    [/(芝加哥|洛杉矶|纽约|达拉斯|亚特兰大)站?/g, function (m, c) { return CITY[c]; }]
  ];
  function vary(s) {
    VARY.forEach(function (rule) {
      var src = s;
      s = src.replace(rule[0], function (m) {
        var a = arguments, off = a[a.length - 2];
        var out = typeof rule[1] === 'function' ? rule[1].apply(null, a) : rule[1].replace(/\$(\d)/g, function (_, d) { return a[+d]; });
        if (!/\S/.test(src.slice(0, off))) out = out.charAt(0).toUpperCase() + out.slice(1);      // first word of the text
        return out;
      });
    });
    return s;
  }

  /* ---------------------------------------------------- 3. the key of a piece */
  I.keyOf = function (s) {
    var k = '', v = [], buf = '', i, n;
    function flush() {
      var t = buf.trim(); buf = '';
      if (!t) return;
      if (/[A-Za-z0-9$%#@&]/.test(t)) { k += '{}'; v.push(t); } else k += t.replace(/\s+/g, '');
    }
    for (i = 0; i < s.length; i++) {
      n = s.charCodeAt(i);
      if (han(n) || wide(n)) { flush(); k += s.charAt(i); } else buf += s.charAt(i);
    }
    flush();
    return { k: k, v: v };
  };
  var DAY = /^(Today|Tomorrow|Tonight|Yesterday|In 2 days|2 days ago|Next day)\b/;
  function look(s) {
    var q = I.keyOf(s), t = q.k ? table()[q.k] : null;
    if (t == null) return null;
    return t.replace(/\{(\d+)\}/g, function (_, d, at) {
      var v = q.v[+d] != null ? q.v[+d] : '';
      return at > 0 && DAY.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v;       // "due today", not "due Today"
    });
  }
  function miss(s) {
    if (!I.misses) return;
    var k = I.keyOf(s).k;
    if (I.misses[k]) I.misses[k].n++; else I.misses[k] = { zh: s, n: 1 };
  }

  /* --------------------------------------------- punctuation and small repairs */
  var WIDE = { '，': ', ', '、': ', ', '。': '. ', '：': ': ', '；': '; ', '（': ' (', '）': ') ', '！': '! ', '？': '? ', '「': '"', '」': '"', '『': '"', '』': '"',
               '《': '"', '》': '"', '～': '~', '【': '[', '】': '] ', '　': ' ' };
  function ascii(s) { return s.replace(/[，、。：；（）！？「」『』《》～【】　]/g, function (c) { return WIDE[c]; }); }
  var ONE = /\b1 (?:more )?(pallets|positions|trips|trucks|stops|bookings|orders|requests|tasks|items|lines|parties|pieces|legs|stations|docks|bills|charges|comments|replies|notes|times|changes|rows|shipments|files|reminders|messages|skids|packages|cartons|rests)\b/g;
  function tidy(s) {
    return s.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:!?)\]])/g, '$1').replace(/([(\[]) +/g, '$1')
      .replace(/\b([A-Za-z]+(?: [A-Za-z]+)?) \1\b/gi, '$1')                         // 司机 Driver: the same word in both languages
      .replace(/\/ (item|pallet)s\b/g, '/ $1')
      .replace(/\b(2 days ago|in 2 days) (morning|afternoon|evening)\b/gi, '$1, $2')
      .replace(/\b([Tt])oday (morning|afternoon|evening)\b/g, function (m, t, w) { return (t === 'T' ? 'This ' : 'this ') + w; })
      .replace(ONE, function (m, w) { return m.slice(0, m.length - w.length) + (w === 'parties' ? 'party' : w === 'replies' ? 'reply' : w.replace(/s$/, '')); });
  }

  /* ------------------------------------------------ 2 and 4. cutting into pieces */
  /* parts: a split that kept its delimiters (pieces at even places). A delimiter turns English when what stands before it did. */
  function join(parts, f, en) {
    var out = [], s = '', i;
    for (i = 0; i < parts.length; i += 2) out.push(parts[i] ? f(parts[i]) : '');
    for (i = 0; i < out.length; i++) {
      s += out[i];
      if (i < out.length - 1) s += HAN.test(out[i]) ? parts[2 * i + 1] : en(parts[2 * i + 1]);
    }
    return s;
  }
  function cut(s, re, next, en) {
    if (!HAN.test(s)) return ascii(s);
    var hit = look(s);
    if (hit != null) return hit;
    var parts = s.split(re);
    return parts.length > 1 ? join(parts, next, en) : next(s);
  }
  function leaf(s) { if (!HAN.test(s)) return ascii(s); var hit = look(s); return hit != null ? hit : s; }
  function bracket(s) { return cut(s, /([（）])/, leaf, function (d) { return d === '（' ? ' (' : ') '; }); }
  function comma(s) { return cut(s, /([，、])/, bracket, function () { return ', '; }); }
  function piece(s) {                                   // the size the table is written in
    if (!HAN.test(s)) return ascii(s);
    var hit = look(s);
    if (hit != null) return hit;
    var out = comma(s);
    if (HAN.test(out)) miss(s);
    return out;
  }
  function clause(s) { return cut(s, /(：)/, piece, function () { return ': '; }); }
  function sentence(s) { return cut(s, /([。；！？\n])/, clause, function (d) { return d === '\n' ? '\n' : WIDE[d]; }); }
  function whole(s) { return cut(s, /(\s*·\s*)/, sentence, function (d) { return d; }); }

  /* a seat (AGS Ops · ORD) is one name: it is not cut at its dot, so "等 AGS 仓库 · ORD 收货" is looked up as "等{}收货" */
  var SEAT = /\b((?:AGS|SpeedX) (?:Ops|Warehouse)) · ([A-Z]{3})\b/g, HOLD = '\u2063';

  /* one text node or one attribute, Chinese in, English out (Chinese again where the table has nothing) */
  I.tr = function (s) {
    if (!s || !HAN.test(s)) return s;
    var lead = /^\s*/.exec(s)[0], trail = /\s*$/.exec(s)[0];
    var core = s.slice(lead.length, s.length - trail.length), exact = table()[core.replace(/\s+/g, '')];
    if (exact != null) return lead + exact + trail;
    return lead + tidy(whole(vary(core).replace(SEAT, '$1' + HOLD + '$2')).split(HOLD).join(' · ')).replace(/\s+$/, '').replace(/^(today|tomorrow|tonight|yesterday|next day|in 2 days)\b/, function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }) + trail;
  };
  /* for the few places that put text on the page themselves */
  I.t = function (s) { return I.lang === 'en' ? I.tr(s) : s; };

  if (typeof document === 'undefined') return;                     // the checks use only what is above

  /* ------------------------------------------------------------- the page */
  var ATTRS = ['placeholder', 'title', 'aria-label', 'data-tip', 'alt'];
  var SKIP = 'textarea, script, style, noscript, [translate="no"], .raw';
  var BLOCK = /^(DIV|P|UL|OL|LI|TABLE|TR|TD|TH|THEAD|TBODY|SECTION|ARTICLE|HEADER|FOOTER|NAV|ASIDE|MAIN|H[1-6]|BR|HR|FORM|FIELDSET|DL|DT|DD|FIGURE|PRE|BLOCKQUOTE)$/;
  function beside(n) { return n && (n.nodeType === 3 ? /\S/.test(n.nodeValue) : n.nodeType === 1 && !BLOCK.test(n.tagName)); }
  /* a label starts with a capital letter; a piece in the middle of a line, or a unit after a figure, does not */
  function opens(n) {
    var q = n.previousSibling, p = n.parentNode, b;
    while (q && q.nodeType === 3 && !/\S/.test(q.nodeValue)) q = q.previousSibling;
    if (q && (q.nodeType === 3 || (!BLOCK.test(q.tagName) && String(q.tagName).toLowerCase() !== 'svg'))) return false;
    b = p.previousSibling;
    if (BLOCK.test(p.tagName) || !b) return true;
    return b.nodeType === 3 ? !/\S/.test(b.nodeValue) : !(b.tagName === 'B' && /^(SMALL|EM|I|B)$/.test(p.tagName));
  }
  function cap(t) { return t.replace(/^(\s*)([a-z])/, function (_, w, c) { return w + c.toUpperCase(); }); }
  function text(n) {
    var s = n.nodeValue;
    if (!s || s === n.__en || !HAN.test(s)) return;
    var p = n.parentNode;
    if (!p || (p.closest && p.closest(SKIP))) return;
    var t = I.tr(s);
    if (t === s) return;
    if (opens(n)) t = cap(t);
    /* Chinese needs no space beside a number or a name in bold; English does */
    if (!/^\s/.test(s) && /^[A-Za-z0-9($"]/.test(t) && beside(n.previousSibling)) t = ' ' + t;
    if (!/\s$/.test(s) && /[A-Za-z0-9).,:;!?%"]$/.test(t) && beside(n.nextSibling)) t += ' ';
    n.__zh = s; n.__en = t; n.nodeValue = t;
  }
  function attrs(el) {
    /* what was filled in for the person (the text of a charge) is shown in English too; what is stored changes only when somebody types */
    if (el.tagName === 'INPUT' && el.type === 'text' && el.hasAttribute('data-in') && HAN.test(el.value) && el.value === el.defaultValue) { var f = cap(I.tr(el.value)); if (!HAN.test(f)) el.value = f; }
    for (var i = 0; i < ATTRS.length; i++) {
      var s = el.getAttribute(ATTRS[i]);
      if (!s || !HAN.test(s) || (el.__en && el.__en[ATTRS[i]] === s)) continue;
      if (el.closest && el.closest('[translate="no"]')) return;
      var t = cap(I.tr(s));
      if (t === s) continue;
      (el.__zh = el.__zh || {})[ATTRS[i]] = s; (el.__en = el.__en || {})[ATTRS[i]] = t;
      el.setAttribute(ATTRS[i], t);
    }
  }
  function each(node, fText, fEl) {
    if (node.nodeType === 3) { fText(node); return; }
    if (node.nodeType !== 1) return;
    fEl(node);
    var w = document.createTreeWalker(node, 5 /* elements and text */, null), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) fText(n); else fEl(n); }
  }
  var watch = null;
  /* put what is on the page (or under one element) into English */
  I.apply = function (node) {
    if (I.lang !== 'en') return;
    each(node || document.body, text, attrs);
    if (HAN.test(document.title)) document.title = I.tr(document.title);
  };
  /* and back: every text that was replaced gets its Chinese again */
  function back(node) {
    each(node, function (n) { if (n.__zh != null) { if (n.nodeValue === n.__en) n.nodeValue = n.__zh; n.__zh = n.__en = null; } },
      function (el) { if (el.__zh) { Object.keys(el.__zh).forEach(function (a) { if (el.getAttribute(a) === el.__en[a]) el.setAttribute(a, el.__zh[a]); }); el.__zh = el.__en = null; } });
  }
  function save(lang) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, lang); } catch (e) { /* no storage here: the choice lasts for this visit */ } }
  function saved() { try { return typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null; } catch (e) { return null; } }

  /* lang: "zh" or "en". Text that appears later (a dialog, a toast, a tooltip) is put into English as it arrives. */
  I.set = function (lang, quiet) {
    lang = lang === 'en' ? 'en' : 'zh';
    var was = I.lang;
    I.lang = lang;
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    if (!quiet) save(lang);
    if (lang === 'en') {
      if (!watch && typeof MutationObserver !== 'undefined') {
        watch = new MutationObserver(function (recs) {
          if (I.lang !== 'en') return;
          for (var i = 0; i < recs.length; i++) {
            var r = recs[i];
            if (r.type === 'childList') { for (var j = 0; j < r.addedNodes.length; j++) each(r.addedNodes[j], text, attrs); }
            else if (r.type === 'characterData') text(r.target);
            else attrs(r.target);
          }
          if (HAN.test(document.title)) document.title = I.tr(document.title);
        });
        watch.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      }
      I.apply(document.body);
    } else if (was === 'en') back(document.body);
  };
  /* the language to start in: the one asked for, else the one chosen before, else English */
  I.boot = function (asked) {
    var lang = asked === 'en' || asked === 'zh' ? asked : saved();
    I.set(lang === 'zh' ? 'zh' : 'en', !asked);
  };
})(typeof window !== 'undefined' ? window : globalThis);
