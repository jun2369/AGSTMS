/* The picture on the sign-in page: a sunny morning, a highway, and an AGS truck on its way. Everything is drawn here as
   SVG; the logo on the trailer is the company's own file (assets/img/ags-logo.png). What moves (wheels, road, clouds)
   moves by transform only and stands still for people who ask their system for less motion. */
(function (root) {
  'use strict';
  var TS = root.TS = root.TS || {};
  var U = TS.U = TS.U || {};

  function f(n) { return String(Math.round(n * 10) / 10); }

  /* ------------------------------------------------------------ sky and land */
  var SUN = { x: 610, y: 356, r: 108 };
  function rays() {
    var out = '', i, n = 13;
    for (i = 0; i < n; i++) {
      var a = Math.PI + (i + 0.5) * Math.PI / n, w = i % 2 ? 0.05 : 0.075, far = 1150;
      out += '<path d="M' + SUN.x + ' ' + SUN.y + 'L' + f(SUN.x + far * Math.cos(a - w)) + ' ' + f(SUN.y + far * Math.sin(a - w)) + 'L' + f(SUN.x + far * Math.cos(a + w)) + ' ' + f(SUN.y + far * Math.sin(a + w)) + 'Z"/>';
    }
    return out;
  }
  /* a city far away: [left, width, height] from the horizon up; its feet stand behind the hills */
  var CITY = [[40, 46, 74], [92, 34, 112], [132, 52, 88], [190, 30, 150], [226, 44, 104], [276, 38, 168], [320, 56, 92], [382, 32, 128], [420, 48, 70],
    [830, 40, 84], [876, 34, 138], [916, 54, 98], [976, 40, 206], [1022, 46, 120], [1074, 34, 164], [1114, 58, 90], [1178, 36, 132], [1220, 50, 78], [1276, 38, 110], [1320, 60, 66]];
  function city() {
    return CITY.map(function (b, i) {
      var y = 440 - b[2], top = b[2] > 190 ? '<path d="M' + (b[0] + 10) + ' ' + y + 'v-34h3v34zM' + (b[0] + b[1] - 13) + ' ' + y + 'v-34h3v34z"/>' : b[2] > 160 ? '<path d="M' + b[0] + ' ' + y + 'l' + b[1] / 2 + ' -20l' + b[1] / 2 + ' 20z"/>' : '';
      return '<g fill="' + (i % 3 === 1 ? '#a9d2ef' : '#bcdff6') + '"><rect x="' + b[0] + '" y="' + y + '" width="' + b[1] + '" height="' + (b[2] + 80) + '"/>' + top + '</g>';
    }).join('');
  }
  function tree(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><path d="M-2.5 0h5v-20h-5z" fill="#8a6b4a"/><circle cy="-30" r="17" fill="#4fae66"/><path d="M-12 -18a17 17 0 0 0 28 -5a17 17 0 0 1 -28 5z" fill="#3d9655"/><circle cx="5" cy="-36" r="6" fill="#74c787"/></g>';
  }
  function land() {
    return '<svg class="sc-land" viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>' +
      '<radialGradient id="sg-halo"><stop offset="0" stop-color="#fffbe0" stop-opacity="1"/><stop offset=".35" stop-color="#ffeda6" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="sg-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffdf5a"/><stop offset="1" stop-color="#ffb526"/></linearGradient>' +
      '<linearGradient id="sg-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3ebbb"/><stop offset="1" stop-color="#97d7a0"/></linearGradient>' +
      '<linearGradient id="sg-near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8bd493"/><stop offset="1" stop-color="#57b56e"/></linearGradient></defs>' +
      '<circle cx="' + SUN.x + '" cy="' + SUN.y + '" r="430" fill="url(#sg-halo)"/><g fill="#fff" opacity=".2">' + rays() + '</g>' +
      '<circle cx="' + SUN.x + '" cy="' + SUN.y + '" r="' + SUN.r + '" fill="url(#sg-sun)"/>' + city() +
      '<path d="M0 424C170 372 340 366 520 412S880 462 1080 404S1350 366 1440 386V520H0Z" fill="url(#sg-far)"/>' + tree(1010, 424, 0.8) + tree(1046, 418, 1) + tree(196, 392, 0.8) + tree(164, 394, 0.65) +
      '<path d="M0 474C240 424 440 436 700 468S1190 498 1440 436V520H0Z" fill="url(#sg-near)"/>' + tree(70, 470, 1.15) + tree(110, 462, 0.9) + tree(1310, 474, 1.3) + tree(1356, 466, 1) + tree(884, 488, 0.9) + '</svg>';
  }
  function cloud(cls) {
    return '<svg class="cloud ' + cls + '" viewBox="0 0 200 84" aria-hidden="true"><g fill="#fff"><circle cx="54" cy="52" r="27"/><circle cx="96" cy="37" r="36"/><circle cx="143" cy="50" r="28"/><rect x="22" y="46" width="156" height="36" rx="18"/></g><rect x="30" y="68" width="140" height="14" rx="7" fill="#dcefff"/></svg>';
  }

  /* --------------------------------------------------------------- the truck */
  function wheel(x) {
    var nuts = '';
    for (var i = 0; i < 5; i++) { var a = i * Math.PI * 2 / 5; nuts += '<circle cx="' + f(9.4 * Math.cos(a)) + '" cy="' + f(9.4 * Math.sin(a)) + '" r="1.9" fill="#7b8da6"/>'; }
    return '<g transform="translate(' + x + ' 206)"><circle r="26" fill="#22314a"/><circle r="22.5" fill="none" stroke="#3a4c69" stroke-width="2"/><g class="tk-wheel"><circle r="14.5" fill="#e4ecf5"/><circle r="14.5" fill="none" stroke="#b9c8da" stroke-width="2"/>' + nuts + '<circle r="4.6" fill="#8fa2bb"/></g></g>';
  }
  U.truck = function () {
    return '<svg class="truck" viewBox="0 0 784 244" role="img" aria-label="AGS 的卡车"><defs>' +
      '<linearGradient id="tk-box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".84" stop-color="#ffffff"/><stop offset="1" stop-color="#dde8f3"/></linearGradient>' +
      '<linearGradient id="tk-cab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d8bf2"/><stop offset=".55" stop-color="#1f6fe0"/><stop offset="1" stop-color="#1558bb"/></linearGradient>' +
      '<linearGradient id="tk-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eaf7ff"/><stop offset="1" stop-color="#8fcaf3"/></linearGradient>' +
      '<linearGradient id="tk-chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f9fc"/><stop offset=".5" stop-color="#c3d0e0"/><stop offset="1" stop-color="#93a5bc"/></linearGradient></defs>' +
      '<ellipse cx="392" cy="233" rx="378" ry="9" fill="#14233b" opacity=".28"/>' +
      '<g class="tk-body">' +
      /* chassis, landing gear, skirt */
      '<path d="M24 180h496v9H24z" fill="#33455f"/><path d="M372 189h7v24h9v5h-25v-5h9z" fill="#5c6f8a"/><path d="M204 189h142l-12 24H214z" fill="#d7e2ef"/><path d="M204 189h142l-2 5H206z" fill="#b9c8da"/><path d="M34 189h5v36h-5z" fill="#22314a"/>' +
      /* trailer */
      '<rect x="12" y="18" width="494" height="164" rx="7" fill="url(#tk-box)" stroke="#c2d1e2" stroke-width="1.5"/><path d="M13 24q0-5 6-5h480q6 0 6 5v3H13z" fill="#d9e5f2"/>' +
      '<path d="M12.8 157h492.4v11H12.8z" fill="#0b3264"/><path d="M12.8 168h492.4v5H12.8z" fill="#e8182a"/>' +
      '<path d="M40 30v124M66 30v124M92 30v124M426 30v124M452 30v124M478 30v124" stroke="#e6eef7" stroke-width="2"/>' +
      '<image href="' + TS.CFG.logo + '" x="133" y="30" width="248" height="124" preserveAspectRatio="xMidYMid meet"/>' +
      '<rect x="12" y="150" width="6" height="14" rx="2" fill="#ff5a4d"/><path d="M506 40h7v112h-7z" fill="#93a5bc"/>' +
      /* tractor: stack, sleeper and cab, hood */
      '<rect x="516" y="22" width="8" height="150" rx="3" fill="url(#tk-chrome)"/><path d="M516 26q0-14 10-16l2 6q-4 2-4 10z" fill="#93a5bc"/>' +
      '<path d="M528 188V64q0-24 22-28l52-8q16-2 26 8l20 20q6 6 9 14l13 38 66 10q22 4 26 26l4 28v16z" fill="url(#tk-cab)"/>' +
      '<path d="M528 60q2-20 22-24l52-8q16-2 26 8l12 12q-60-8-112 12z" fill="#6aa9f8"/>' +
      '<path d="M528 150h236l1 9H528z" fill="#e8182a"/><path d="M528 159h237l.6 4H528z" fill="#fff"/>' +
      '<rect x="546" y="74" width="40" height="34" rx="7" fill="url(#tk-glass)" stroke="#1558bb" stroke-width="2"/>' +
      '<path d="M604 72h36q6 0 8 6l11 32q1 4-3 4h-52q-5 0-5-5V77q0-5 5-5z" fill="url(#tk-glass)" stroke="#1558bb" stroke-width="2"/>' +
      /* the driver, waving distance */
      '<g><path d="M612 113q2-16 15-16t15 16z" fill="#e8182a"/><circle cx="627" cy="89" r="8.5" fill="#f3c7a0"/><path d="M618 87q1-10 10-10 8 0 9 7l5 1.5q0 2-3 2z" fill="#0b3264"/></g>' +
      '<path d="M608 76l14 0-16 32v-28q0-4 2-4z" fill="#fff" opacity=".45"/>' +
      '<path d="M598 64v120M664 112v72" stroke="#0f4ea9" stroke-width="2" opacity=".55"/><rect x="606" y="126" width="16" height="4.5" rx="2" fill="#dbe8f8"/>' +
      '<path d="M668 78h9q3 0 3 3v24q0 3-3 3h-6z" fill="#22314a"/>' +
      '<path d="M690 124l54 9M692 133l55 8" stroke="#0f4ea9" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>' +
      '<path d="M750 132q9 5 10 14l1 8h-18v-14q0-6 7-8z" fill="#fff6c8" stroke="#f0c94d" stroke-width="1.5"/>' +
      '<path d="M668 188q2-32 38-32t38 32h-12q-3-20-26-20t-26 20z" fill="#0f4ea9"/>' +
      '<path d="M740 176h28q6 0 6 6v14q0 6-6 6h-22z" fill="url(#tk-chrome)"/><rect x="560" y="180" width="86" height="26" rx="11" fill="url(#tk-chrome)"/><path d="M582 180v26M624 180v26" stroke="#7b8da6" stroke-width="2"/>' +
      '</g>' + [88, 150, 446, 508, 706].map(wheel).join('') + '</svg>';
  };

  U.scene = function () {
    return '<div class="scene" aria-hidden="true">' + cloud('c1') + cloud('c2') + cloud('c3') + land() + '<div class="sc-road"><i></i></div></div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
