// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long line of an edit's or a write's change on its call row, on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look draws it (media/claude-line-cut.js and .css, the fold that cuts with it in media/claude-diff-fold.js,
 * the wiring in media/chat.js): until the row's button is pressed a line added or removed that it or the line across
 * from it holds more than 5 rows of characters is cut to 3 of them, "… N more characters" after it, the row's button
 * then saying Show more; the rows a line wraps onto start 2 columns past its indent; the text is a whole number of
 * columns wide and half a column more; an unchanged line stays on one row; Open diff goes at the right of the buttons.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const ROW = `${P} .tool-diff.cc-row`;

/* The panel's edit of one line 125 characters long, with the line across 126, and its rows' characters a row in a box
   265px wide (a page 346px wide) and 339px (393px), at the meta size of a 13px page. */
const BEFORE = 'SUMMARY = "monthly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"';
const AFTER = 'SUMMARY = "weekly grocery and household expense summary for the december statements of twenty twenty six, with every receipt"';
const edit = () => ({ kind: 'edit', rows: [{ k: '-', t: BEFORE, o: 1 }, { k: '+', t: AFTER, n: 1 }, { k: ' ', t: 'COUNT = 1', o: 2, n: 2 }] });
const FONT = 13 * 0.85;
const per = (w) => F.perLine(w, FONT);

test('a line over 5 rows of characters, or across from one, is cut to 3 of them, at a space, where the two end alike', () => {
  const change = edit();
  const { rows, shortened } = L.cut(change.rows, { per: per(265) });
  assert.equal(shortened, true);
  assert.deepEqual(rows.map((r) => r.t.length), [74, 73, 9], 'the panel at 346px: up to "december", the unchanged line as it is');
  assert.ok(rows[0].t.endsWith(' the december ') && rows[1].t.endsWith(' the december '), 'both after the same word and its space');
  assert.deepEqual([rows[0].cut, rows[1].cut, rows[2].cut], [[0, 52, undefined], [0, 52, undefined], undefined]);
  assert.equal(L.endWords(rows[0].cut), '… 52 more characters', 'what the panel writes after it');
  assert.deepEqual(change.rows.map((r) => r.t), [BEFORE, AFTER, 'COUNT = 1'], 'the change itself is left as it is');
  const wide = L.cut(change.rows, { per: per(339) });
  assert.deepEqual([wide.shortened, wide.rows === change.rows], [false, true], 'at 393px 126 characters are not over 5 rows of 36');
});

test('what a cut takes off a line\'s end says when it is not the end of the line across, or holds characters that do not show', () => {
  const head = `const message = "${'word '.repeat(40)}`;
  const across = [{ k: '-', t: `${head}one" + tail("first part");` }, { k: '+', t: `${head}two" + tail("second part");` }];
  const [a, b] = L.cut(across, { per: 24 }).rows;
  assert.ok(a.cut[0] > 0 && b.cut[0] > 0, 'cut off its start too, far from where the two differ');
  assert.equal(head.slice(a.cut[0] - 1, a.cut[0]), ' ', 'just after a space');
  assert.ok(a.t.length <= 72 && a.cut[1] > 0, 'no more than 3 rows of 24 left');
  assert.deepEqual([a.cut[2], b.cut[2]], ['changed', 'changed']);
  assert.match(L.endWords(a.cut), /^… \d+ more characters, with changes$/);
  const lone = `${'plain words '.repeat(12)}zero\u200Bwidth ${'more words '.repeat(4)}`;
  const [h] = L.cut([{ k: '+', t: lone }], { per: 24 }).rows;
  assert.deepEqual([h.cut[0], h.cut[2]], [0, 'hidden'], 'a line on its own is cut from its start');
  assert.match(L.endWords(h.cut), /, including hidden characters$/);
  assert.equal(L.endWords([0, 3, 'both']), '… 3 more characters, including hidden characters, with changes');
  const [esc] = L.cut([{ k: '+', t: `${'plain words '.repeat(12)}x = "\\u202E" ${'more words '.repeat(4)}` }], { per: 24 }).rows;
  assert.equal(esc.cut[2], 'hidden', 'an escape that writes one in code counts too');
  const [emoji] = L.cut([{ k: '+', t: `${'plain words '.repeat(12)}\u{1F44D}\uFE0F ${'more words '.repeat(4)}` }], { per: 24 }).rows;
  assert.equal(emoji.cut[2], undefined, 'the selector of an emoji\'s form is no hidden character');
});

test('an unchanged line of an edit is not cut and any line of a whole file is; a short line across from a long one stays', () => {
  const long = 'x'.repeat(200);
  assert.equal(L.cut([{ k: ' ', t: long }], { per: 24 }).shortened, false);
  const whole = L.cut([{ k: '+', t: 'short', n: 1 }, { k: '+', t: long, n: 2 }], { per: 24, whole: true });
  assert.deepEqual([whole.shortened, whole.rows[1].t.length, whole.rows[1].cut[1]], [true, 72, 128]);
  const pair = L.cut([{ k: '-', t: 'x = 1' }, { k: '+', t: `x = ${long}` }], { per: 24 }).rows;
  assert.deepEqual([pair[0].t, pair[0].cut], ['x = 1', undefined], 'the short line as it is');
  assert.ok(pair[1].cut[1] > 0);
});

test('the words after a cut', () => {
  assert.equal(L.endWords([0, 1]), '… 1 more character');
  assert.equal(L.endWords([0, 1234, 'changed']), '… 1,234 more characters, with changes');
  assert.equal(L.endWords([4, 0]), '');
  assert.equal(L.endWords(undefined), '');
});

test('the rows a line wraps onto keep its indent, a tab two columns, at most 8', () => {
  assert.deepEqual(['', 'x', '    x', '\tx', '\t x', '\t\t  x', `${' '.repeat(12)}x`, '\t'.repeat(6)].map(L.hangOf), [0, 0, 4, 2, 4, 6, 8, 8]);
  assert.equal(L.HANG, 8);
  assert.deepEqual([L.LONG, L.KEEP, L.AROUND, L.WORD], [5, 3, 60, 16], 'the panel\'s measures');
});

/* ---------- the page: a stand-in DOM ---------- */

function standIn(width = 265) {
  const doc = { activeElement: null, scrollingElement: { scrollTop: 0 } };
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
    closest() { return null; }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, dataset: {}, on: {}, parentNode: null, type: '', vars: {} });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; }, getPropertyValue: (k) => this.vars[k] || '' };
    }
    get parentElement() { return this.parentNode; }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
    clear() { this.childNodes = []; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    contains(n) { for (let e = n; e; e = e.parentNode) if (e === this) return true; return false; }
    addEventListener(k, fn) { (this.on[k] = this.on[k] || []).push(fn); }
    fire(k, e = {}) { for (const fn of this.on[k] || []) fn({ detail: 1, target: this, preventDefault() {}, ...e }); }
    closest(sel) { const cls = sel.replace(/^\./, ''); for (let e = this; e; e = e.parentNode) if (e.classList && e.classList.contains(cls)) return e; return null; }
    focus() { doc.activeElement = this; }
    getBoundingClientRect() { return { top: 100 }; }
    scrollIntoView() {}
    querySelector(sel) {
      const [, a, b] = /^:scope > \.([\w-]+) > \.([\w-]+)$/.exec(sel);
      for (const c of this.children) if (c.classList.contains(a)) for (const d of c.children) if (d.classList.contains(b)) return d;
      return null;
    }
  }
  doc.createElement = (tag) => new El(tag);
  doc.createElementNS = (ns, tag) => new El(tag);
  doc.createTextNode = (v) => new Text(v);
  doc.body = new El('body');
  const win = { document: doc, innerWidth: 346, innerHeight: 900, navigator: { userAgent: 'Linux' },
    getComputedStyle: (e) => (e === doc.body ? { fontSize: '13px', getPropertyValue: () => '' } : { overflowY: 'visible' }) };
  const box = new El('div');
  box.clientWidth = width;
  const span = (...parts) => {
    const s = new El('span');
    s.className = 'diff-text';
    for (const p of parts) {
      if (typeof p === 'string') s.append(new Text(p));
      else { const c = new El('span'); c.className = p.cls; c.append(new Text(p.text)); s.append(c); }
    }
    return s;
  };
  return { doc, win, box, span };
}

test('a line cut is drawn cut whether or not its colours were painted from the whole line, its words after it', () => {
  const { doc, span } = standIn();
  const [row] = L.cut(edit().rows, { per: per(265) }).rows;
  const painted = span('SUMMARY = ', { cls: 'cc-code-string', text: BEFORE.slice(10) });
  L.dress(doc, painted, row);
  assert.equal(painted.textContent, `${row.t}… 52 more characters`);
  assert.deepEqual(painted.children.map((c) => c.className), ['cc-code-string', 'diff-cut diff-cut-end']);
  assert.equal(painted.children[0].textContent, row.t.slice(10), 'the colour kept on what is left of its piece');
  assert.equal(painted.vars['--hang'], '0');
  const plain = span(row.t);
  L.dress(doc, plain, row);
  assert.equal(plain.textContent, `${row.t}… 52 more characters`, 'drawn before its colours: its text is the cut one');

  const front = { k: '+', t: 'middle of it', cut: [10, 5, 'changed'] };
  const whole = span({ cls: 'cc-code-keyword', text: 'const' }, ' x = middle of it.rest');
  L.dress(doc, whole, front);
  assert.equal(whole.textContent, '… middle of it… 5 more characters, with changes');
  assert.equal(whole.children[0].className, 'diff-cut', '"… " for what was cut off its start');
  assert.equal(whole.children.some((c) => c.className === 'cc-code-keyword'), false, 'a piece cut away whole is gone');

  const indented = span('        return value;');
  L.dress(doc, indented, { k: ' ', t: '        return value;' });
  assert.deepEqual([indented.vars['--hang'], indented.textContent], ['8', '        return value;'], 'a line not cut: only its indent');
});

test('the painter of a row\'s lines paints them as given, then dresses each, with no painter too', () => {
  const { doc, span } = standIn();
  const rows = L.cut(edit().rows, { per: per(265) }).rows;
  const seen = [];
  const painter = (given) => (i, s) => { seen.push([given.length, i]); s.childNodes = []; s.append(doc.createTextNode(i === 2 ? 'COUNT = 1' : (i ? AFTER : BEFORE))); };
  const paint = L.painterOf(doc, rows, painter)(rows);
  const s = span('');
  paint(1, s);
  assert.deepEqual(seen, [[3, 1]]);
  assert.equal(s.textContent, `${rows[1].t}… 52 more characters`);
  const bare = span(rows[0].t);
  L.painterOf(doc, rows, null)(rows)(0, bare);
  assert.equal(bare.textContent, `${rows[0].t}… 52 more characters`);
});

test('a row whose lines are cut says Show more, which once pressed shows them whole, then Show less', () => {
  const o = { width: 265, fontSize: FONT };
  const kept = F.fold(edit(), o);
  assert.deepEqual([kept.shortened, kept.left, kept.index.length], [true, 0, 3]);
  assert.deepEqual(kept.change.rows.map((r) => r.t.length), [74, 73, 9], 'drawn cut');
  assert.deepEqual(F.footWords(kept), { words: 'Show more', kind: 'more', less: false });
  assert.equal(F.nextMore(edit(), kept), 1, 'one pressing shows the lines whole');
  const pressed = F.fold(edit(), { ...o, more: 1 });
  assert.deepEqual([pressed.shortened, pressed.change.rows[0].t], [false, BEFORE]);
  assert.deepEqual(F.footWords(pressed), { words: 'Show less', kind: 'less', less: false });
  assert.equal(F.footWords(F.fold(edit(), { width: 339, fontSize: FONT })), null, 'no line cut and none left out: no button');
  const many = { kind: 'edit', rows: [...edit().rows.slice(0, 2), ...Array.from({ length: 20 }, (_, i) => ({ k: '+', t: `${'long words '.repeat(12)}${i}`, n: i + 2 }))] };
  const cut = F.fold(many, o);
  assert.equal(F.footWords(cut).words, `${cut.behind} more lines`, 'lines left out too: the button counts them');
  assert.ok(cut.rest.split('\n').every((l) => l.startsWith('+') && l.endsWith('…')), 'the rest\'s text cut as drawn, an ellipsis where cut');
  assert.notEqual(F.fold(edit(), { ...o, width: 300 }).sig, kept.sig, 'a wider box cuts them elsewhere');
  assert.equal(F.fold(edit(), { ...o, width: 300 }).index.length, kept.index.length);
});

test('Open diff goes at the right of the buttons while the row has it, as words the box acts on, as it does a click on a line\'s cut end', () => {
  const { doc, win, box } = standIn(265);
  const DF = F.folds(win);
  DF.hold(box);
  let can = true;
  const ran = [];
  DF.opens(box, () => (can ? { label: 'Open diff', run: () => ran.push('run') } : null));
  const draws = [];
  const end = doc.createElement('span');
  end.className = 'diff-cut diff-cut-end';
  const draw = () => { box.clear(); const kept = DF.fold(box, edit(), false, false); draws.push(kept.shortened); box.append(end); DF.foot(box, kept, draw); };
  draw();
  const foot = () => box.children.find((c) => c.classList.contains('diff-foot'));
  assert.deepEqual(foot().children.map((b) => [b.className, b.textContent]), [['diff-fold-more', 'Show more'], ['diff-foot-open', 'Open diff']]);
  assert.deepEqual([foot().children[1].tagName, foot().children[1].getAttribute('aria-hidden')], ['SPAN', 'true'], 'no control of its own');
  box.fire('click', { target: foot().children[1] });
  assert.deepEqual(ran, ['run']);
  box.fire('click', { target: end });
  box.fire('click', { target: { nodeType: 1, closest: () => null } });
  assert.deepEqual(ran, ['run', 'run'], 'a click on the words after a cut too, not one outside the box');
  can = false;
  DF.recheck(box);
  assert.equal(draws.length, 2, 'drawn again once it cannot be opened');
  assert.deepEqual(foot().children.map((b) => b.textContent), ['Show more']);
  box.fire('click', { target: end });
  assert.equal(ran.length, 2);
  DF.recheck(box);
  assert.equal(draws.length, 2, 'not drawn again while nothing changed');
  foot().children[0].fire('click');
  assert.deepEqual([draws.at(-1), foot().children.map((b) => b.textContent)], [false, ['Show less']]);

  const other = standIn(265);
  const bare = F.folds(other.win);
  bare.hold(other.box);
  const kept = bare.fold(other.box, edit(), false, false);
  bare.foot(other.box, kept, () => {});
  assert.deepEqual(other.box.children.at(-1).children.map((b) => b.textContent), ['Show more'], 'a row that cannot be opened: the buttons alone');
});

/* ---------- the sheet and the wiring ---------- */

function rulesOf(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const part of m[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
  }
  return out;
}
const CUT = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-line-cut.css'), 'utf8'));
const declOf = (selector) => Object.assign({}, ...CUT.filter((r) => r.selector === selector).map((r) => r.decl));

test('a line\'s text is laid out as the panel\'s: its wrapped rows 2 columns past its indent, whole columns wide and half one more', () => {
  const text = declOf(`${ROW} .diff-text`);
  assert.deepEqual([text['padding-left'], text['text-indent']], ['calc((var(--hang, 0) + 2) * 1ch)', 'calc((var(--hang, 0) + 2) * -1ch)'], 'the panel\'s 13.3px at 2 columns of the meta size');
  assert.equal(text.width, 'calc(round(down, 100% - (var(--digits) + 3) * 1ch, 1ch) + .5ch)', 'the number\'s and the sign\'s columns taken off first');
  assert.deepEqual([text.flex, text['box-sizing']], ['none', 'border-box']);
  assert.equal(declOf(`${ROW} > .diff-rows.whole-file .diff-text`).width, 'calc(round(down, 100% - (var(--digits) + 1.5) * 1ch, 1ch) + .5ch)', 'a whole file\'s sign takes 1.5 columns');
  assert.equal(declOf(`${ROW} > .diff-rows`)['tab-size'], '2');
  const same = declOf(`${ROW} > .diff-rows:not(.whole-file) .d-ctx > .diff-text`);
  assert.deepEqual([same.overflow, same['white-space'], same['text-overflow']], ['hidden', 'pre', 'ellipsis'], 'an unchanged line on one row');
});

test('the words of a cut and Open diff are the panel\'s, and the row\'s own Open diff gives way to the one under its lines', () => {
  const cut = declOf(`${ROW} .diff-cut`);
  assert.deepEqual([cut.color, cut['font-family'], cut['font-size'], cut['white-space'], cut['user-select']],
    ['var(--cc-quiet)', 'var(--vscode-chat-font-family, var(--vscode-font-family))', 'calc(var(--vscode-chat-font-size, 13px) * .85)', 'nowrap', 'none']);
  const end = declOf(`${ROW} .diff-cut-end`);
  assert.deepEqual([end.display, end['text-indent'], end['white-space'], end.cursor], ['inline-block', '0', 'normal', 'pointer']);
  const open = declOf(`${ROW} > .diff-foot > .diff-foot-open`);
  assert.deepEqual([open['margin-left'], open.padding, open.border, open['border-radius'], open.color, open['font-size'], open['line-height'], open['text-decoration'], open['text-underline-offset']],
    ['auto', '3px 7px', '1px solid transparent', '6px', 'var(--cc-quiet)', 'calc(var(--vscode-chat-font-size, 13px) * .85)', '1.5', 'underline color-mix(in srgb, currentColor 75%, transparent)', '2px']);
  assert.equal(declOf(`${ROW} > .diff-foot > .diff-foot-open:hover`).color, 'var(--cc-primary)');
  assert.deepEqual(declOf(`${HC} .tool-diff.cc-row > .diff-foot > .diff-foot-open`), { color: 'var(--cc-primary)', 'text-decoration-color': 'currentColor' });
  assert.equal(declOf(`${P} .tool:has(> .tool-body > .tool-diff > .diff-foot > .diff-foot-open) > .tool-head > .tool-act.tool-open-diff`).display, 'none');
  for (const r of CUT) assert.ok(r.selector.startsWith(P) || r.selector.startsWith(HC), r.selector);
});

test('the page cuts and dresses a call row\'s lines and gives its box what Open diff does, and loads the files in order', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  const fn = src.slice(src.indexOf('  function drawChange('), src.indexOf('  function changeLabel('));
  assert.match(fn, /if \(kept\) \{ painter = DF\.painterOf\(kept, painter, change\.rows\); change = kept\.change;[^\n]*\}\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(kept && DF\.dressOf\) painter = DF\.dressOf\(kept, painter\);\n(?:\s*\/\*[^\n]*\*\/\n\s*const capped = [^\n]*\n\s*if \(capped\) [^\n]*\n)?(?:\s*\/\*[^\n]*\*\/\n\s*if \(!kept [^\n]*\n\s*painter = DF\.cardDressOf\([^\n]*\n\s*else if \(capped\) [^\n]*\n)?\s*const rows = \[\];/, 'dressed after it is folded, before its lines are drawn');
  assert.match(src, /entry\.diffBox = el\('div', 'tool-diff'\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(DF\) DF\.opens\(entry\.diffBox, \(\) => \(!entry\.diffAct\.hidden \? \{ label: entry\.diffAct\.getAttribute\('aria-label'\), run: \(\) => entry\.diffAct\.click\(\) \} : null\)\);/,
    'as the row\'s own Open diff, while the row has it');
  assert.ok(at('claude-line-cut.js') > at('claude-card-diff.js') && at('claude-line-cut.js') < at('claude-diff-fold.js'), 'after the partners it uses, before the fold that cuts with it');
  assert.ok(at('claude-line-cut.css') > at('claude-diff-fold.css') && at('claude-diff-fold.css') > at('claude-whole-file.css') && at('claude-whole-file.css') > at('chat.css'));
  for (const f of ['claude-line-cut.css']) assert.equal(pageFiles.STYLES.filter((s) => s[1] === f).length, 1);
  for (const f of ['claude-line-cut.js']) assert.equal(pageFiles.SCRIPTS.filter((s) => s[1] === f).length, 1);
});
