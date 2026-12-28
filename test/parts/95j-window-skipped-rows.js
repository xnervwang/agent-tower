// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's page skips laying out the rows of its log out of sight (chat/media/chat.css, content-visibility: auto
 * on #log's children), and the browser leaves a skipped row's words out of innerText. The window steps that compare
 * Codex's own page with Agent Tower's (test/vscode/chat/lib/cx-compare.js) check the words of every row, in sight or
 * not, so they read them with PAGE_TEXT, which lays the log's rows out for the one read. Here: PAGE_TEXT, on a stand-in
 * of a page, reads the words while its sheet lays out #log's children, leaves the page's own sheets as they were and
 * takes its sheet away again, also when the read throws; every rule of the chat page's style sheets that turns
 * content-visibility on skips #log's children alone, and only as auto, which that sheet undoes; no script of the page
 * sets content-visibility; and cx-compare.js reads the words of the page's body or #log through PAGE_TEXT alone, but in
 * the two places named below.
 */
const fs = require('fs');
const path = require('path');

const LAYS_OUT = '#log > * { content-visibility: visible !important; }';

/* A stand-in page: the words of `el` are `near`, and `far` too while a sheet laying out the log's rows is adopted. */
function standIn({ log = true, throws = false } = {}) {
  const own = { text: 'the page\'s own sheet' };
  const doc = { adoptedStyleSheets: [own], seen: [] };
  const laid = () => doc.adoptedStyleSheets.some((s) => s.text === LAYS_OUT);
  const el = (name) => ({ get innerText() { doc.seen.push(laid()); if (throws) throw new Error('read failed'); return laid() ? `${name} near far` : `${name} near`; } });
  doc.body = el('body');
  doc.getElementById = (id) => (id === 'log' && log ? el('log') : null);
  class Sheet { replaceSync(text) { this.text = text; } }
  return { doc, own, Sheet };
}

module.exports = ({ ok, bad, eq, root }) => {
  const LIB = path.join(root, 'test', 'vscode', 'chat', 'lib', 'cx-compare.js');
  const { PAGE_TEXT } = require(LIB);
  if (typeof PAGE_TEXT !== 'function') { bad('cx-compare.js exports PAGE_TEXT, the reader of a page\'s words with its log\'s rows laid out'); return; }
  // eslint-disable-next-line no-new-func
  const inPage = (p) => new Function('document', 'CSSStyleSheet', `return (${PAGE_TEXT.toString()});`)(p.doc, p.Sheet);

  let p = standIn();
  eq([inPage(p)('body'), p.doc.seen, p.doc.adoptedStyleSheets], ['body near far', [true], [p.own]],
    'PAGE_TEXT reads the body\'s words with the log\'s rows laid out, and leaves the page\'s own sheets as they were');
  p = standIn();
  eq([inPage(p)('log'), p.doc.adoptedStyleSheets], ['log near far', [p.own]], 'PAGE_TEXT reads #log\'s words the same way');
  p = standIn({ log: false });
  eq([inPage(p)('log'), p.doc.adoptedStyleSheets], ['', [p.own]], 'PAGE_TEXT gives no words for a page with no #log');
  p = standIn({ throws: true });
  let threw = false;
  try { inPage(p)('body'); } catch (_) { threw = true; }
  eq([threw, p.doc.adoptedStyleSheets], [true, [p.own]], 'a read that throws still takes PAGE_TEXT\'s sheet away');

  /* Each rule of `css` (no at-rules inside it) as { selector, value } of its content-visibility, comments left out. */
  const skips = (css) => {
    const out = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
    while ((m = re.exec(bare))) {
      const d = m[2].split(';').map((x) => x.split(':')).find((x) => x[0].trim() === 'content-visibility');
      if (d) out.push({ selector: m[1].trim().replace(/\s+/g, ' '), value: d.slice(1).join(':').trim() });
    }
    return out;
  };
  /* Whether every selector of the list `sel` has a child of #log as its subject. */
  const logChild = (sel) => {
    let s = sel;
    for (let k = 0; k < 5; k++) s = s.replace(/\([^()]*\)/g, '');
    return s.split(',').every((one) => /#log\s*>\s*[^\s>+~]*$/.test(one.trim()));
  };
  const media = path.join(root, 'chat', 'media');
  const sheets = fs.readdirSync(media).filter((f) => f.endsWith('.css')).sort();
  const found = [];
  for (const f of sheets) for (const r of skips(fs.readFileSync(path.join(media, f), 'utf8'))) if (r.value !== 'visible') found.push({ file: f, ...r });
  if (!found.length) bad('chat/media/chat.css skips the log\'s rows out of sight; this part checks the readers of those rows against it');
  const wrong = found.filter((r) => r.value !== 'auto' || !logChild(r.selector));
  eq(wrong.map((r) => `${r.file}: ${r.selector} { content-visibility: ${r.value} }`), [],
    'every rule of the chat page\'s style sheets that turns content-visibility on skips #log\'s children alone, as auto, which PAGE_TEXT lays out');
  const scripted = fs.readdirSync(media).filter((f) => f.endsWith('.js') && /content-?visibility/i.test(fs.readFileSync(path.join(media, f), 'utf8')));
  eq(scripted, [], 'no script of the chat page sets content-visibility, which PAGE_TEXT would not know of');

  /* Two in-page readers of cx-compare.js read innerText as the page stands: CAME_UP, on Codex's own page, which has no
     #log, and restOf, which only measures whether the page is still changing. */
  const src = fs.readFileSync(LIB, 'utf8');
  /* Each one's definition, from its name to the next statement or comment at the top of the file. */
  const spans = ['const PAGE_TEXT = ', 'const CAME_UP = ', 'const restOf = '].map((head) => {
    const at = src.indexOf(head);
    const next = at < 0 ? -1 : src.slice(at + 1).search(/\n(const |let |async function |function |\/\*|module\.exports)/);
    return [at, next < 0 ? -1 : at + 1 + next];
  });
  if (spans.some(([a, b]) => a < 0 || b < 0)) { bad(`cx-compare.js defines PAGE_TEXT, CAME_UP and restOf: ${JSON.stringify(spans)}`); return; }
  const raw = [];
  const re = /(document\.body|document\.getElementById\('log'\)|\blog)\s*\.innerText/g;
  let m;
  while ((m = re.exec(src))) if (!spans.some(([a, b]) => m.index >= a && m.index <= b)) raw.push(`line ${src.slice(0, m.index).split('\n').length}: ${m[0]}`);
  eq(raw, [], 'cx-compare.js reads the words of a page\'s body or #log through PAGE_TEXT, but in CAME_UP and restOf');
};
