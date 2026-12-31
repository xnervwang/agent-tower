// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command on a Claude Code or OpenCode request card in lines, words and steps (media/command-lines.js,
 * media/command-lines.css and their wiring in media/chat.js and src/ui/page-files.js), as the Claude Code panel's new
 * look wraps a long command: each line 2ch in from the box's padding, the "$" in those 2ch of the first line and a hooked
 * arrow in those of every row a line wraps onto; a short word with a hyphen in it unbroken, a step of a chain unbroken
 * while the line is wider than the step's size; both wrap once an unbroken run is wider than the box; the command as it
 * is while VS Code reads the page out for a screen reader. A Codex page keeps its own command box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at, ORDER } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const MODULE = path.join(ROOT, 'media', 'command-lines.js');
const C = require(MODULE);
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'command-lines.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = chatText.script();
const P = 'body[data-agent]';
const BOX = `${P} .permission:not(.settled) .perm-what.mono`;

/* ---------- the lines, words and steps of a command ---------- */

/* The parts of `parts` as short strings: "w:<word>", "s<size>[<lead>](...)" for a step, the plain text as it is. */
const shape = (parts) => parts.map((p) => (p.word !== undefined ? `w:${p.word}` : p.step !== undefined ? `s${p.step}[${p.lead}](${shape(p.parts).join('|')})` : p.text));

test('a short word with a hyphen in it is kept whole, and the words around it are plain text', () => {
  assert.deepEqual(shape(C.wordParts('grep --line-number -i a-b x-y-z.txt plain words')),
    ['grep ', 'w:--line-number', ' ', 'w:-i', ' ', 'w:a-b', ' ', 'w:x-y-z.txt', ' plain words']);
  /* Two to eighteen printable characters: a lone hyphen, a longer word and one with other characters stay plain. */
  assert.deepEqual(shape(C.wordParts('- ab -- a-very-long-option-name x-é')), ['- ab ', 'w:--', ' a-very-long-option-name x-é']);
  assert.deepEqual(shape(C.wordParts('eighteen-char-word nineteen-char-words')), ['w:eighteen-char-word', ' nineteen-char-words']);
  /* A word is a run between any spaces, tabs among them. */
  assert.deepEqual(shape(C.wordParts('a\t--x-y\tb')), ['a\t', 'w:--x-y', '\tb']);
  /* Only the first SHAPED_CHARS characters are split into words. */
  const long = `${'x'.repeat(C.SHAPED_CHARS - 6)} ab-cd ef-gh`;
  assert.deepEqual(shape(C.wordParts(long)), [`${'x'.repeat(C.SHAPED_CHARS - 6)} `, 'w:ab-cd', ' ef-gh']);
});

test('a line chaining commands splits into steps before && || and |, and after a ;, each with the size that holds it', () => {
  const line = 'cd notes && grep --line-number alpha-beta file-one.txt | sort --numeric-sort | head -n 20 ; echo done > out-1.txt';
  assert.deepEqual(shape(C.stepParts(line)), [
    's16[](cd notes)', ' ',
    's48[&& grep]( |w:--line-number| |w:alpha-beta| |w:file-one.txt)', ' ',
    's24[| sort]( |w:--numeric-sort)', ' ',
    's16[| head]( |w:-n| 20 ;)', ' ',
    's24[](echo done > |w:out-1.txt)',
  ]);
  /* || too, and every run of spaces before the operator is the gap. */
  assert.deepEqual(shape(C.stepParts('make || echo failed')), ['s16[](make)', ' ', 's16[|| echo]( failed)']);
  assert.deepEqual(shape(C.stepParts('a   && b')), ['s16[](a)', '   ', 's16[&& b]()']);
  /* The word after the operator goes with it only while it is short; else its first character does. */
  assert.deepEqual(shape(C.stepParts('a && sixteen-letters x')).slice(2), ['s20[&& s](w:ixteen-letters| x)']);
});

test('no step starts inside quotes or after an escaped ;, and a line of one step or too long has no steps', () => {
  assert.deepEqual(shape(C.stepParts('echo "a && b" \'c | d\' && x')), [`s24[](echo "a && b" 'c | d')`, ' ', 's16[&& x]()']);
  assert.equal(C.stepParts('echo a\\; b'), null, 'an escaped ; does not end a step');
  assert.equal(C.stepParts('echo one two three'), null);
  assert.equal(C.stepParts('a &&b'), null, 'the operator needs a space after it');
  assert.equal(C.stepParts(`${'x'.repeat(C.SHAPED_CHARS)} && y`), null);
  /* An unclosed quote quotes nothing; a backslash before the line's end escapes nothing. */
  assert.deepEqual(shape(C.stepParts('echo "x && y')), ['s16[](echo "x)', ' ', 's16[&& y]()']);
  /* A step longer than the largest size, or with characters outside printable ASCII, has none. */
  const parts = C.stepParts(`echo ${'y'.repeat(90)} && echo é`);
  assert.deepEqual(parts.filter((p) => p.step !== undefined).map((p) => p.step), [null, null]);
  assert.deepEqual(C.STEP_WIDTHS, [16, 20, 24, 28, 32, 36, 40, 48, 56, 80]);
});

test('each line of a command is a line of its own, and the lines after the first SHAPED_LINES are left whole', () => {
  const lines = C.lineParts('cd a && make\n\necho long-flag');
  assert.deepEqual(lines.map((l) => [l.text, l.chain]), [['cd a && make', true], ['', false], ['echo long-flag', false]]);
  assert.deepEqual(lines[1].parts, []);
  assert.deepEqual(shape(lines[2].parts), ['echo ', 'w:long-flag']);
  const many = C.lineParts(Array.from({ length: C.SHAPED_LINES + 2 }, (_, i) => `l${i} && a-b`).join('\n'));
  assert.equal(many.length, C.SHAPED_LINES + 2);
  assert.ok(many[C.SHAPED_LINES - 1].chain);
  assert.deepEqual(many.slice(C.SHAPED_LINES).map((l) => [l.chain, shape(l.parts)]), [[false, [`l${C.SHAPED_LINES} && a-b`]], [false, [`l${C.SHAPED_LINES + 1} && a-b`]]]);
});

/* ---------- the box on the page ---------- */

/* A document of elements enough for command-lines.js: its root, and ResizeObserver and MutationObserver that record what
   they are asked to watch and are fired by hand. */
function page() {
  const sizes = [];
  const styles = [];
  class Text { constructor(t) { this.data = String(t); this.parentNode = null; } get textContent() { return this.data; } }
  class El {
    constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = new Map(); this.dataset = {}; this.className = ''; this.parentNode = null; this.over = 0; }
    get children() { return this.childNodes.filter((n) => n instanceof El); }
    get firstChild() { return this.childNodes[0] || null; }
    append(...nodes) { for (const n of nodes) { n.parentNode = this; this.childNodes.push(n); } }
    replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.append(...nodes); }
    remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    toggleAttribute(k, force) { const on = force === undefined ? !this.attrs.has(k) : !!force; if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(t) { this.replaceChildren(new Text(t)); }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
    /* How far its words run past its side: `over` while its words are unbroken, none once the box is marked too wide. */
    get clientWidth() { return 300; }
    get scrollWidth() { let n = this; while (n && !n.hasAttribute('data-too-wide')) n = n.parentNode instanceof El ? n.parentNode : null; return 300 + (n ? 0 : this.over); }
  }
  const doc = { createElement: (tag) => new El(doc, tag), createTextNode: (t) => new Text(t) };
  doc.documentElement = new El(doc, 'html');
  doc.body = new El(doc, 'body');
  doc.documentElement.append(doc.body);
  doc.defaultView = {
    ResizeObserver: class { constructor(cb) { this.cb = cb; this.seen = new Set(); this.unseen = []; sizes.push(this); } observe(e) { this.seen.add(e); } unobserve(e) { this.seen.delete(e); this.unseen.push(e); } },
    MutationObserver: class { constructor(cb) { this.cb = cb; this.watched = []; styles.push(this); } observe(target, options) { this.watched.push([target, options]); } },
  };
  /* The classes of the page's body, as VS Code sets the theme's and the screen reader's there. */
  const classes = new Set();
  doc.body.classList = { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) };
  const box = () => { const b = doc.createElement('div'); b.className = 'perm-what mono'; doc.body.append(b); return b; };
  return { doc, sizes, styles, box };
}
/* A fresh copy of the module, with no boxes watched yet. */
const fresh = () => { delete require.cache[require.resolve(MODULE)]; return require(MODULE); };
/* The box's lines as the page shows them: class, role and the words and steps in each. */
const drawn = (b) => b.children.map((d) => ({ cls: d.className, role: d.getAttribute('role'), text: d.textContent,
  parts: d.childNodes.map((n) => (n.className === 'cmd-word' ? `w:${n.textContent}` : n.className === 'cmd-step' ? `s${n.dataset.upTo || ''}(${n.childNodes.map((m) => (m.className === 'cmd-word' ? `w:${m.textContent}` : m.textContent)).join('|')})` : n.textContent)) }));

test('the box gets a block for each line of the command, its words and steps in it, and keeps them for the same command', () => {
  const M = fresh();
  const p = page();
  const b = p.box();
  M.fill(b, 'cd notes && grep --max-count 2 x\necho done-now');
  assert.deepEqual(drawn(b), [
    { cls: 'cmd-line cmd-chain', role: 'none', text: 'cd notes && grep --max-count 2 x', parts: ['s16(cd notes)', ' ', 's24(w:&& grep| |w:--max-count| 2 x)'] },
    { cls: 'cmd-line', role: 'none', text: 'echo done-now', parts: ['echo ', 'w:done-now'] },
  ]);
  const first = b.firstChild;
  M.fill(b, 'cd notes && grep --max-count 2 x\necho done-now');
  assert.equal(b.firstChild, first, 'the same command again leaves the lines as they are');
  M.fill(b, 'ls');
  assert.deepEqual(drawn(b), [{ cls: 'cmd-line', role: 'none', text: 'ls', parts: ['ls'] }]);
  b.textContent = 'plain words';
  M.fill(b, 'ls');
  assert.deepEqual(drawn(b).map((l) => l.text), ['ls'], 'a box whose words were put in another way is filled again');
});

test('the box is marked too wide while an unbroken run is wider than its words\' room, worked out with the runs unbroken', () => {
  const M = fresh();
  const p = page();
  const b = p.box();
  M.fill(b, 'echo alpha-beta-gamma');
  assert.equal(b.hasAttribute('data-too-wide'), false);
  /* A run that reaches into the box's right padding: the box itself does not overflow, its line does. */
  b.firstChild.over = 7;
  M.markTooWide(b);
  assert.equal(b.hasAttribute('data-too-wide'), true, 'marked, though its runs no longer overflow once they wrap');
  M.markTooWide(b);
  assert.equal(b.hasAttribute('data-too-wide'), true, 'and it stays marked, as it is worked out with the mark taken off');
  b.firstChild.over = 1;
  M.markTooWide(b);
  assert.equal(b.hasAttribute('data-too-wide'), false, 'a pixel is not too wide');
  b.over = 5;
  M.markTooWide(b);
  assert.equal(b.hasAttribute('data-too-wide'), true, 'nor is the box itself let overflow');
});

test('the mark is worked out again when a box changes size and when the page\'s root changes its style, and a box gone is let go', () => {
  const M = fresh();
  const p = page();
  const one = p.box();
  const two = p.box();
  M.fill(one, 'echo a-b');
  M.fill(two, 'echo c-d');
  M.fill(one, 'echo a-b');
  assert.equal(p.sizes.length, 1, 'one ResizeObserver for every box');
  assert.deepEqual([...p.sizes[0].seen], [one, two], 'each box watched once');
  assert.equal(p.styles.length, 1);
  assert.deepEqual(p.styles[0].watched, [[p.doc.documentElement, { attributeFilter: ['style'] }], [p.doc.body, { attributeFilter: ['class'] }]]);

  one.firstChild.over = 9;
  p.sizes[0].cb([{ target: one }]);
  assert.equal(one.hasAttribute('data-too-wide'), true, 'a box that changed size');
  assert.equal(two.hasAttribute('data-too-wide'), false);
  two.firstChild.over = 9;
  one.firstChild.over = 0;
  p.styles[0].cb([]);
  assert.deepEqual([one.hasAttribute('data-too-wide'), two.hasAttribute('data-too-wide')], [false, true], 'every box, once the fonts changed');

  one.remove();
  p.sizes[0].cb([{ target: one }]);
  assert.deepEqual(p.sizes[0].unseen, [one], 'a box no longer on the page is let go');
  two.remove();
  const three = p.box();
  M.fill(three, 'ls');
  assert.deepEqual([...p.sizes[0].seen], [three], 'and one that went without a word from the observer, when the next box is filled');
});

test('while the page is read out for a screen reader the box holds the command as it is, and is laid out again once that changes', () => {
  const M = fresh();
  const p = page();
  const b = p.box();
  p.doc.body.classList.add('vscode-using-screen-reader');
  M.fill(b, 'cd a && make\necho x-y');
  assert.deepEqual([b.children.length, b.textContent], [0, 'cd a && make\necho x-y'], 'one run of text');
  const first = b.firstChild;
  M.fill(b, 'cd a && make\necho x-y');
  assert.equal(b.firstChild, first, 'and kept for the same command');
  p.doc.body.classList.remove('vscode-using-screen-reader');
  p.styles[0].cb([]);
  assert.deepEqual(drawn(b).map((l) => [l.cls, l.text]), [['cmd-line cmd-chain', 'cd a && make'], ['cmd-line', 'echo x-y']], 'in lines once it is not');
  p.doc.body.classList.add('vscode-using-screen-reader');
  p.styles[0].cb([]);
  assert.deepEqual([b.children.length, b.textContent], [0, 'cd a && make\necho x-y'], 'and as it is again');
});

test('without the observers the box is still marked as it is filled', () => {
  const M = fresh();
  const p = page();
  delete p.doc.defaultView.ResizeObserver;
  const b = p.box();
  b.over = 4;
  M.fill(b, 'echo x');
  assert.equal(b.hasAttribute('data-too-wide'), true);
});

/* ---------- the style ---------- */

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The rules of style sheet `css` in order, { at, selector, decl }: `at` the conditions of the blocks it is in. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, within) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@')) read(inner, [...within, head.replace(/\s+/g, ' ')]);
      else {
        const decl = {};
        for (const part of inner.split(/;(?![^(]*\))/)) {
          const colon = part.indexOf(':');
          if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: within, selector, decl });
      }
      i = j;
    }
  };
  read(text, []);
  return out;
}
const RULES = rulesOf(CSS);
const of = (selector, within = []) => Object.assign({}, ...RULES.filter((r) => r.selector === selector && JSON.stringify(r.at) === JSON.stringify(within)).map((r) => r.decl));

test('every line 2ch in from the box\'s padding, the "$" in the first 2ch, out of the run of the words and not read out', () => {
  assert.equal(of(BOX).position, 'relative');
  const dollar = of(`${BOX}::before`);
  assert.deepEqual(dollar, { content: "'$' / ''", position: 'absolute', left: '8px' });
  /* At the box's own left padding. */
  const box = Object.assign({}, ...rulesOf(LOOK).filter((r) => r.selector === BOX && !r.at.length).map((r) => r.decl));
  const pad = String(box.padding).split(' ');
  assert.equal(box['padding-left'] || pad[3] || pad[1] || pad[0], '8px');
  assert.deepEqual(of(`${BOX} > .cmd-line`), { position: 'relative', 'min-height': '1.5em', 'padding-left': '2ch' });
  assert.deepEqual(of(`${BOX}:not(:has(> .cmd-line))`), { 'padding-left': 'calc(8px + 2ch)' }, 'a box of plain words starts them after the "$" too');
});

test('a hooked arrow a line high in the 2ch before every row a line wraps onto, in the control edge\'s colour', () => {
  assert.deepEqual(of(`${BOX} > .cmd-line::after`), {
    content: "''", position: 'absolute', inset: '1lh auto 0 -.25ch', width: '1.5ch', background: 'var(--cc-control-border)',
    mask: 'var(--cc-goes-on-sign) 0 0 / 100% 1lh repeat-y', 'pointer-events': 'none',
  });
  assert.deepEqual(of(`${BOX} > .cmd-line::after`, ['@media (forced-colors: active)']), { 'forced-color-adjust': 'none', background: 'CanvasText' });
  const sign = of(P)['--cc-goes-on-sign'];
  assert.match(sign, /^url\("data:image\/svg\+xml,.+"\)$/);
  const svg = decodeURIComponent(sign.slice(5, -2).replace(/^data:image\/svg\+xml,/, ''));
  assert.match(svg, /viewBox='0 -4 16 26'/);
  assert.match(svg, /fill='none' stroke='black'/);
  assert.equal((svg.match(/<path /g) || []).length, 1);
  /* The control edge's colour is the Claude Code panel's: its quiet ink at 75%, the contrast border in a high contrast theme. */
  const look = rulesOf(LOOK);
  assert.equal(Object.assign({}, ...look.filter((r) => r.selector === 'body[data-look="panel"]' && !r.at.length).map((r) => r.decl))['--cc-control-border'], 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)');
  assert.ok(look.some((r) => /vscode-high-contrast/.test(r.selector) && r.decl['--cc-control-border'] === 'var(--vscode-contrastBorder)'));
});

test('a short word with a hyphen in it, and a step shorter than its line, unbroken until the box is too wide', () => {
  assert.deepEqual(of(`${BOX}:not([data-too-wide]) .cmd-word`), { 'white-space': 'pre' });
  assert.deepEqual(of(`${BOX}:not([data-too-wide]) > .cmd-chain`), { 'container-type': 'inline-size' });
  const queries = RULES.filter((r) => r.at.some((a) => a.startsWith('@container')));
  assert.deepEqual(queries.map((r) => r.at), C.STEP_WIDTHS.map((n) => [`@container (width > ${n}ch)`]), 'a query for each of the steps\' sizes, in order');
  for (const [i, n] of C.STEP_WIDTHS.entries()) {
    assert.equal(queries[i].selector, `${BOX}:not([data-too-wide]) > .cmd-chain > .cmd-step[data-up-to="${n}"]`);
    assert.deepEqual(queries[i].decl, { 'white-space': 'pre' });
  }
  /* Nothing here unbreaks a run once the box is marked too wide. */
  assert.deepEqual(RULES.filter((r) => r.decl['white-space'] && !/:not\(\[data-too-wide\]\)/.test(r.selector)).map((r) => r.selector), []);
});

test('the rules reach every page but a Codex one, and leave the box\'s edges, padding and scrolling to the sheets before', () => {
  assert.deepEqual(RULES.filter((r) => !r.selector.startsWith(`${P} `) && r.selector !== P).map((r) => r.selector), []);
  const box = RULES.filter((r) => r.selector === BOX);
  assert.deepEqual(box.map((r) => Object.keys(r.decl)), [['position']]);
  assert.deepEqual(RULES.filter((r) => ['overflow', 'overflow-x', 'overflow-y', 'scrollbar-gutter', 'max-height', 'border', 'margin'].some((k) => k in r.decl)).map((r) => r.selector), []);
});

test('the page loads the sheet after the new look\'s sheets and the script before chat.js, and fills a command on every page', () => {
  assert.ok(at('claude-look.css') >= 0 && at('command-lines.css') > at('claude-look.css'), 'command-lines.css after claude-look.css');
  assert.deepEqual(ORDER.slice(at('claude-look.css') + 1, at('command-lines.css')), ['claude-command-cap.css'],
    'nothing between them but the sheet that caps the command box, which sets no property this one sets on the same element');
  assert.ok(at('command-lines.js') >= 0 && at('command-lines.js') < at('chat.js'));
  const lines = PAGE.split('\n');
  const fill = lines.findIndex((l) => /window\.CommandLines\.fill\(entry\.what, AGENT !== 'Claude Code' && window\.CommandOdd \? window\.CommandOdd\.visible\(inFolder\(lines\.what\)\) : inFolder\(lines\.what\)\)/.test(l));
  assert.ok(fill > 0, 'chat.js fills the box with the command');
  assert.match(lines[fill], /if \(lines\.mono && window\.CommandLines\) window\.CommandLines\.fill/);
  assert.match(lines[fill + 1], /else entry\.what\.textContent = inFolder\(lines\.what\);/);
  /* A Claude Code page's command, which the user can change on the card (claude-command-edit.js), is filled in the line
     before: with the command as the call has it, and not while the user is typing in the box. */
  assert.match(lines[fill - 1], /if \(typed !== null\) \{ if \(!CE\.typing\(entry\.what, item\.requestId\)\) window\.CommandLines\.fill\(entry\.what, typed\); \}/);
  assert.match(lines[fill - 2], /entry\.what\.classList\.toggle\('mono', lines\.mono\);/, 'as a command box, before it is measured');
});

test('an empty line of the command holds a break, for a caret to be put in once the box can be typed in', () => {
  const M = fresh();
  const p = page();
  const b = p.box();
  M.fill(b, 'echo a\n\necho b');
  assert.deepEqual(b.children.map((d) => d.childNodes.map((n) => n.tagName || n.textContent)), [['echo a'], ['BR'], ['echo b']]);
});
