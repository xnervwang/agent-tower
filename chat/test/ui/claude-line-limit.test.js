// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long a line of an edit's or a write's change is on a Claude Code page, as the Claude Code panel's new look cuts
 * it when it builds a change: every line, added, removed or not, cut to 500 characters the way its box cuts it, the
 * words after it counting from the line's own length, the cut kept once the row's Show more is pressed, and the same
 * cut on a box the page does not fold (a request card). The extension gives a Claude Code page 4000 characters of a
 * line and counts the rest (src/ui/view-model.js, src/engines/claude/edit-patch.js); other pages keep 400 and an
 * ellipsis. Open diff still tells a line given in part from a whole one (src/host/tool-diff.js, write-text.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const { patchOf } = require('../../../src/engines/claude/edit-patch');
const { toolDiffSides } = require('../../src/host/tool-diff');
const { writeText } = require('../../src/host/write-text');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const FONT = 13 * 0.85;

/* A line of `count` short quoted pairs after `head`, as long lines of settings are written. */
const pairs = (head, prefix, count) => `${head}${Array.from({ length: count }, (_, i) => `"${prefix}${String(i + 1).padStart(2, '0')}": "${'abcdefgh'.slice(0, ((i + 1) % 8) + 1)}"`).join(', ')}}`;
/* 951 characters with a key 11 in; 866 with none changed; 949 with the key 629 in; 2398 with a key 9 in. */
const EARLY = pairs('CONFIG = {"alpha_key": 1, ', 'w', 60);
const SAME = pairs('CONTEXT = {', 'c', 55);
const LATE = `LATE = {${pairs('', 'm', 40).slice(0, -1)}, "omega_key": 2, ${pairs('', 'n', 20)}`;
const WIDE = pairs('WIDE = {"beta_key": 3, ', 'v', 150);
const swapped = (t, a, b) => t.replace(a, b);
const edit = (before, after, extra = []) => ({ kind: 'edit', rows: [{ k: ' ', t: 'import json', o: 1, n: 1 }, { k: '-', t: before, o: 2 }, { k: '+', t: after, n: 2 }, ...extra] });
const shapes = (rows) => rows.map((r) => (r.cut ? [r.k, r.t.length, r.cut[0], r.cut[1]] : [r.k, String(r.t || '').length]));

test('the lines the checks use are as long as the panel was measured with', () => {
  assert.deepEqual([EARLY.length, SAME.length, LATE.length, WIDE.length], [951, 866, 949, 2398]);
  assert.equal(LATE.indexOf('omega_key'), 629);
});

test('every line of a change, changed or not, is cut to 500 characters as the panel builds it, counted from its own length', () => {
  const { rows, shortened } = L.capped(edit(EARLY, swapped(EARLY, 'alpha_key', 'alpha_value'), [{ k: ' ', t: SAME, o: 3, n: 3 }]).rows);
  assert.equal(shortened, true);
  assert.deepEqual(shapes(rows), [[' ', 11], ['-', 498, 0, 453], ['+', 500, 0, 453], [' ', 495, 0, 371]], 'the panel: 498 + 453 = 951, 500 + 453 = 953, 495 + 371 = 866');
  assert.equal(L.endWords(rows[1].cut), '… 453 more characters');
  const late = L.capped(edit(LATE, swapped(LATE, 'omega_key', 'omega_value')).rows).rows;
  assert.deepEqual(shapes(late).slice(1), [['-', 370, 579, 0], ['+', 372, 579, 0]], 'a change far in starts 60 characters before it, at a space, to the end both share');
  const wide = L.capped(edit(WIDE, swapped(WIDE, 'beta_key', 'beta_value')).rows).rows;
  assert.equal(L.endWords(wide[1].cut), '… 1,903 more characters', 'grouped in thousands, from the line\'s 2398 characters');
  const short = edit('a = 1', 'a = 2');
  assert.equal(L.capped(short.rows).rows, short.rows, 'a change with no line over 500 is left as it is');
});

test('a line the page was given in part counts what was left off, cut or not', () => {
  const given = { k: '+', t: 'x'.repeat(4000), n: 1, gone: 1500 };
  const [r] = L.capped([given]).rows;
  assert.equal(r.t.length + r.cut[1], 5500, 'what it shows and what it says is left out make the whole line');
  assert.deepEqual(given.cut, undefined, 'the row given is left as it is');
});

test('the row keeps the cut once its Show more is pressed, and its box cuts on top of it before that', () => {
  const change = edit(EARLY, swapped(EARLY, 'alpha_key', 'alpha_value'), [{ k: ' ', t: SAME, o: 3, n: 3 }]);
  const narrow = F.fold(change, { width: 513, fontSize: FONT });
  assert.deepEqual(shapes(narrow.change.rows), [[' ', 11], ['-', 184, 0, 767], ['+', 186, 0, 767], [' ', 495, 0, 371]], 'the panel at 565px: 184 + 767 = 951');
  assert.equal(F.footWords(narrow).words, 'Show more');
  const pressed = F.fold(change, { width: 513, fontSize: FONT, more: 1 });
  assert.deepEqual(shapes(pressed.change.rows), [[' ', 11], ['-', 498, 0, 453], ['+', 500, 0, 453], [' ', 495, 0, 371]], 'after Show more: 498 and "… 453 more characters" still');
  const wide = F.fold(change, { width: 1190, fontSize: FONT });
  assert.deepEqual(shapes(wide.change.rows), shapes(pressed.change.rows), 'a box wide enough for 500 characters cuts no more');
  assert.equal(F.footWords(wide), null, 'and has no Show more, as the panel\'s has none');
  const late = F.fold(edit(LATE, swapped(LATE, 'omega_key', 'omega_value')), { width: 513, fontSize: FONT });
  assert.deepEqual(shapes(late.change.rows).slice(1), [['-', 184, 579, 186], ['+', 186, 579, 186]], 'the panel at 565px: "… " and 184 + "… 186 more characters"');
});

test('dressed, the text painted from the whole line is cut to what is drawn, after both cuts', () => {
  const change = edit(EARLY, swapped(EARLY, 'alpha_key', 'alpha_value'));
  const late = edit(LATE, swapped(LATE, 'omega_key', 'omega_value'));
  for (const c of [change, late]) {
    const kept = F.fold(c, { width: 513, fontSize: FONT });
    const doc = standIn();
    for (const i of [1, 2]) {
      const row = kept.change.rows[i];
      const span = doc.span(c.rows[i].t);
      L.dress(doc, span, row, '', false);
      const words = span.children.filter((e) => /diff-cut/.test(e.className)).map((e) => e.textContent);
      const text = span.childNodes.filter((e) => !/diff-cut|diff-indent/.test(e.className || '')).map((e) => e.textContent).join('');
      assert.equal(text, c.rows[i].t.slice(row.cut[0], row.cut[0] + row.t.length), 'the characters drawn are those the cuts left');
      assert.deepEqual(words, [...(row.cut[0] ? ['… '] : []), L.endWords(row.cut)].filter(Boolean));
    }
  }
});

test('a box the page does not fold cuts its lines to 500 characters with their words, and nothing else of them', () => {
  const docs = standIn();
  const folds = F.folds({ document: docs, navigator: {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), innerWidth: 800 });
  const change = edit(WIDE, swapped(WIDE, 'beta_key', 'beta_value'), [{ k: ' ', t: '    indented', o: 3, n: 3 }]);
  const capped = folds.capOf(change, false);
  assert.deepEqual(shapes(capped.change.rows), [[' ', 11], ['-', 495, 0, 1903], ['+', 497, 0, 1903], [' ', 12]]);
  assert.deepEqual(capped.index, [0, 1, 2, 3]);
  assert.equal(folds.capOf(edit('a = 1', 'a = 2'), false), null, 'a change with no long line is drawn as it was');
  const paint = folds.cutWordsOf(capped, null)(capped.change.rows);
  const spans = capped.change.rows.map((r) => { const s = docs.span(r.t); paint(capped.change.rows.indexOf(r), s); return s; });
  assert.deepEqual(spans[2].children.map((e) => [e.className, e.textContent]), [['diff-cut diff-cut-end', '… 1,903 more characters']]);
  assert.equal(spans[3].textContent, '    indented', 'its indent is left as it is');
  assert.deepEqual(spans[3].vars, {}, 'and no line is given the rows it wraps onto');
});

test('the extension gives a Claude Code page 4000 characters of a line and counts the rest; other pages 400 and an ellipsis', () => {
  const long = `x = "${'y'.repeat(5200)}"`;
  const input = { file_path: '/w/a.py', old_string: 'a = 1', new_string: long };
  const claude = vm.changeOf('Edit', input, 'claude');
  const row = claude.rows.find((r) => r.k === '+');
  assert.deepEqual([row.t.length, row.gone, row.t + 'y'.repeat(row.gone - 1) + '"' === long], [4000, long.length - 4000, true]);
  for (const engine of ['opencode', 'codex', '']) {
    const r = vm.changeOf('Edit', input, engine).rows.find((x) => x.k === '+');
    assert.deepEqual([r.t.length, r.t.endsWith('…'), 'gone' in r], [401, true, false], `${engine || 'no agent'}: as before`);
  }
  const pair = `${'a'.repeat(3999)}\u{1F600}${'b'.repeat(10)}`;
  const cut = vm.changeOf('Write', { file_path: '/w/b', content: pair }, 'claude').rows[0];
  assert.deepEqual([cut.t.length, cut.gone], [3999, 12], 'not half of a pair of code units');
  const texts = vm.changeOfTexts('/w/a.py', 'a = 1\n', `${long}\n`, 'claude');
  assert.equal(texts.rows.find((r) => r.k === '+').gone, long.length - 4000, 'a request\'s whole texts the same');
});

test('the engine gives a line of an edit\'s result 4000 characters and counts the rest, which the row keeps', () => {
  const long = 'z'.repeat(5000);
  const meta = { filePath: '/w/a.py', structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${long}`, `+${long}!`] }] };
  const p = patchOf('Edit', meta);
  assert.deepEqual(p.rows.map((r) => [r.k, r.t.length, r.gone]), [['-', 4000, 1000], ['+', 4000, 1001]]);
  assert.ok(!p.rows.some((r) => r.t.endsWith('…')), 'no ellipsis in place of what is left out');
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'turnStart', at: 1 });
  s = vm.reduce(s, { type: 'toolCall', id: 't1', name: 'Edit', input: { file_path: '/w/a.py', old_string: long, new_string: `${long}!` }, at: 2 });
  s = vm.reduce(s, { type: 'toolResult', id: 't1', content: 'ok', isError: false, display: { patch: p }, at: 3 });
  const item = s.items.find((it) => it.kind === 'tool');
  assert.deepEqual(item.change.rows.map((r) => [r.k, r.t.length, r.gone]), [['-', 4000, 1000], ['+', 4000, 1001]]);
});

test('Open diff does not take a line given in part for a whole one', () => {
  const long = 'q'.repeat(4500);
  const after = `head\n${long}\ntail\n`;
  const rows = [{ k: ' ', t: 'head', o: 1, n: 1 }, { k: '-', t: 'old', o: 2 }, { k: '+', t: long.slice(0, 4000), n: 2, gone: 500 }, { k: ' ', t: 'tail', o: 3, n: 3 }];
  const item = { kind: 'tool', name: 'Write', input: '', state: 'done', change: { kind: 'edit', rows } };
  assert.deepEqual(toolDiffSides(item, after), { before: 'head\nold\ntail\n', after, whole: true }, 'a line added given in part matches the file\'s whole line');
  const removed = [{ k: '-', t: long.slice(0, 4000), o: 1, gone: 500 }, { k: '+', t: 'new', n: 1 }];
  const sides = toolDiffSides({ kind: 'tool', name: 'Write', input: '', state: 'done', change: { kind: 'edit', rows: removed } }, 'new\n');
  assert.equal(sides.whole, false, 'a line removed given in part is not written back as the whole line');
  const whole = { kind: 'tool', name: 'Write', input: '', state: 'done', change: { kind: 'write', rows: [{ k: '+', t: long.slice(0, 4000), n: 1, gone: 500 }] } };
  assert.deepEqual(writeText(whole, `${long}\n`), { title: 'Write file', text: `${long}\n` }, 'the file as it is, whose line the row has the start of');
  assert.notDeepEqual(writeText(whole, `${long}x\n`), { title: 'Write file', text: `${long}x\n` }, 'not a file whose line is longer');
});

test('the request card\'s cut words have the row\'s look, in a sheet after the row\'s', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-card-cut.css'), 'utf8');
  assert.match(css, /body\[data-agent\] \.tool-diff\.perm-diff \.diff-cut \{[^}]*color: var\(--cc-quiet\);[^}]*white-space: nowrap;/);
  assert.match(css, /\.tool-diff\.perm-diff \.diff-cut-end \{[^}]*display: inline-block;/);
  assert.ok(pageFiles.STYLES.some((e) => e[1] === 'claude-card-cut.css'));
  assert.ok(at('claude-card-cut.css') > at('claude-line-cut.css'));
});

test('the page draws a box it does not fold with those cuts, and a row it folds with them first', () => {
  const page = chatText.script();
  assert.ok(page.includes("const cuts = typeof DF !== 'undefined' && DF ? DF : cut;"), 'DF, else what the page gives a box of its own (a Codex page\'s request card)');
  assert.ok(page.includes("const capped = !kept && cuts && cuts.capOf ? cuts.capOf(change, !!whole) : null;"));
  assert.ok(page.includes('if (capped) { painter = cuts.painterOf(capped, painter, change.rows); change = capped.change; }'));
  /* A request card's lines get the cut's words with their long words' breaks (cardDressOf, which dresses them bare too);
     any other box it does not fold the cut's words alone. */
  assert.ok(page.includes("painter = DF.cardDressOf(box, change, painter, box.classList.contains('not-applied'), !!whole);\n    else if (capped) painter = cuts.cutWordsOf(capped, painter);"));
  const fold = fs.readFileSync(path.join(MEDIA, 'claude-diff-fold.js'), 'utf8');
  assert.ok(fold.includes('const base = LC ? LC.capped(given).rows : given;'));
});

/* ---------- a stand-in DOM, enough for dress ---------- */

function standIn() {
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, parentNode: null, vars: {} });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
      this.classList = { contains: (c) => this.className.split(' ').includes(c) };
    }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
  }
  const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v), body: new El('body') };
  doc.span = (t) => { const s = new El('span'); s.className = 'diff-text'; s.append(new Text(t)); return s; };
  return doc;
}
