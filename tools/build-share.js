/* Builds one self-contained HTML file from the mockup, for people who only want to open it and click.

     node tools/build-share.js        ->  share/TruckShare-Demo.html

   The shared copy needs no server and makes no network requests: the stylesheet and every script are written
   into the page, and TS.CFG.standalone makes the "收单" box use the local rules only (no API key is asked for).
   The source files are copied as they are, not minified, so the page stays readable. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'share', 'TruckShare-Demo.html');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^\uFEFF/, '');

let html = read('index.html');
let styles = 0, scripts = 0, pictures = 0;

html = html.replace(/[ \t]*<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  styles++;
  return '<style>\n' + read(href).trim() + '\n</style>';
});
html = html.replace(/[ \t]*<script src="([^"]+)"><\/script>/g, (m, src) => {
  scripts++;
  let code = read(src).trim().replace(/<\/(script)/gi, '<\\/$1');             // a closing tag inside a string would end the block
  if (/10-data\.js$/.test(src)) code += '\n/* the shared copy: no server behind it, nothing leaves the page */\nTS.CFG.standalone = true;';
  code = code.replace(/'(assets\/img\/[\w.-]+\.(png|jpg|webp))'/g, (q, file, ext) => {                    // pictures travel inside the page
    pictures++;
    return "'data:image/" + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync(path.join(ROOT, file)).toString('base64') + "'";
  });
  return '<script>\n' + code + '\n</script>';
});
html = html.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- Truck Share demo, built into one file by tools/build-share.js. All trips, customers and amounts are made up. -->');

const problems = [];
if (!/^<!DOCTYPE html>/.test(html)) problems.push('the page does not start with <!DOCTYPE html>');
if (!styles) problems.push('no stylesheet was found to inline');
if (scripts < 10) problems.push('only ' + scripts + ' scripts were inlined');
if (/<script[^>]+src=/.test(html)) problems.push('a script is still loaded from a file');
if (/<link[^>]+rel="stylesheet"/.test(html)) problems.push('a stylesheet is still loaded from a file');
if (!/<title>[^<]+<\/title>\s*<meta name="claude:search"/.test(html)) problems.push('the title or the description line is missing');
if (pictures !== 3 || /['"]assets\//.test(html)) problems.push('a picture is still loaded from a file');
if (html.indexOf('TS.CFG.standalone = true;') < 0) problems.push('the shared-copy switch is missing');
if (problems.length) { console.error('Build stopped:\n  ' + problems.join('\n  ')); process.exit(1); }

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
console.log('Wrote ' + OUT);
console.log(styles + ' stylesheet and ' + scripts + ' scripts and ' + pictures + ' pictures inlined, ' + Math.round(Buffer.byteLength(html, 'utf8') / 1024) + ' KB.');
