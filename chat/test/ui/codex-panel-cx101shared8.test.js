// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page the request card draws the lines of its change the way the cards on the Claude Code and OpenCode
 * pages do: added and removed lines get the same fills (media/claude-look.css, from the formulas media/chat.css gives
 * the other pages), and a long line is cut short with a note saying how many characters are left out (media/chat.js
 * CARD_CUT and drawChange, media/claude-card-cut.css). The page's call rows keep their own fills and do not cut their
 * lines.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-diff-fold.js');
const { STYLES } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const PAGE = chatText.script();

/* Splits selector list `head` at the commas that are not inside brackets. */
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
/* Lists the sheet's rules outside @media and @supports blocks, in order, as one { selector, decl } entry per selector. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    const head = m[1].trim();
    if (head.startsWith('@')) continue;
    const decl = {};
    for (const part of m[2].split(';')) {
      const k = part.indexOf(':');
      if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
  }
  return out;
}
const setBy = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
/* The specificity of selector `s` as [ids, classes, elements], :not() counting its argument. */
function weights(s) {
  const out = [0, 0, 0];
  const rest = s.replace(/:not\(([^()]*)\)/g, (_, inner) => { const x = weights(inner); for (let i = 0; i < 3; i++) out[i] += x[i]; return ' '; })
    .replace(/\[[^\]]*\]/g, () => { out[1]++; return ' '; }).replace(/[.:][\w-]+/g, () => { out[1]++; return ' '; });
  rest.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, () => { out[2]++; return ''; });
  return out;
}
const specificity = (s) => weights(s).join();

test("a Codex page's request card fills added and removed lines as the other pages do, while its call rows keep the theme's fills", () => {
  const chat = rulesOf(chatText.style());
  const look = rulesOf(read('claude-look.css'));
  const fills = (set) => [set['--at-diff-add-bg'], set['--at-diff-del-bg']];
  /* The three selectors chat.css sets the fills on for the other pages, each paired with the card's selector that
     takes its place. */
  const pairs = [[':root', 'body[data-look="codex"] .permission'], ['body.vscode-light', 'body.vscode-light[data-look="codex"] .permission'],
    ['body.vscode-high-contrast', 'body.vscode-high-contrast[data-look="codex"] .permission']];
  for (const [page, card] of pairs) {
    assert.ok(fills(setBy(chat, page)).every(Boolean), `chat.css gives ${page} both fills`);
    assert.deepEqual(fills(setBy(look, card)), fills(setBy(chat, page)), `${card}: the same fills as ${page} gives the other pages`);
  }
  const at = (sel) => look.findIndex((r) => r.selector === sel && r.decl['--at-diff-add-bg']);
  assert.ok(at(pairs[0][1]) < at(pairs[1][1]) && at(pairs[1][1]) < at(pairs[2][1]), 'in the order chat.css has them, the high contrast fills last');
  assert.equal(specificity(pairs[1][1]), specificity(pairs[2][1]), 'the light and high contrast fills have the same specificity, as on the other pages');
  assert.deepEqual(look.filter((r) => r.decl['--at-diff-add-bg'] || r.decl['--at-diff-del-bg']).map((r) => r.selector), pairs.map((p) => p[1]),
    'claude-look.css sets these fills on nothing else');
  assert.deepEqual(fills(setBy(chat, 'body[data-look="codex"]')),
    ['var(--vscode-diffEditor-insertedLineBackground, rgba(155, 185, 85, 0.2))', 'var(--vscode-diffEditor-removedLineBackground, rgba(255, 0, 0, 0.2))'],
    "the rest of a Codex page, call rows included, keeps the theme's fills for inserted and removed lines");
  assert.equal(setBy(chat, '.diff-row.d-add').background, 'var(--at-diff-add-bg)');
  assert.ok(STYLES.findIndex((e) => e[1] === 'claude-look.css') > STYLES.findIndex((e) => e[1] === 'chat.css'), 'claude-look.css after chat.css');
});

test("the card's cut-off note is drawn on a Codex page too, in the page's own font", () => {
  const css = read('claude-card-cut.css');
  const rules = rulesOf(css);
  assert.deepEqual(rules.map((r) => r.selector), ['body[data-agent] .tool-diff.perm-diff .diff-cut', 'body[data-agent] .tool-diff.perm-diff .diff-cut-end']);
  assert.ok(!/data-look="(?:codex|panel)"/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no rule excludes a Codex page');
  for (const r of rules) {
    assert.equal(specificity(r.selector), specificity(r.selector.replace('body[data-agent]', 'body[data-look="panel"]')), `${r.selector}: the same specificity as with [data-look="panel"]`);
  }
  assert.deepEqual(rules[0].decl, { color: 'var(--cc-quiet)', 'font-family': 'var(--at-page-font)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * .85)',
    'white-space': 'nowrap', 'user-select': 'none' });
  /* --at-page-font is set on the body only. On a Claude Code or OpenCode page it is the chat font; on a Codex page it
     is the workbench font, the same as the rest of its card. */
  const chat = rulesOf(chatText.style());
  assert.deepEqual(chat.filter((r) => r.decl['--at-page-font']).map((r) => [r.selector, r.decl['--at-page-font']]),
    [['body', 'var(--vscode-font-family)'], ['body[data-look="panel"]', 'var(--vscode-chat-font-family, var(--vscode-font-family))']]);
  const look = rulesOf(read('claude-look.css'));
  assert.ok(look.some((r) => r.selector === 'body[data-look="codex"] .permission' && r.decl['--cc-quiet']), 'a Codex page\'s card sets --cc-quiet, the colour of the note');
});

/* ---------- a stand-in DOM for drawChange and the cut-off note ---------- */

function standIn() {
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, parentNode: null, vars: {} });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
    }
    get classList() { return { contains: (c) => this.className.split(' ').includes(c) }; }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    replaceChildren(...xs) { this.childNodes = []; this.append(...xs); }
    insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
  }
  const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v), body: new El('body') };
  doc.el = (tag, cls, text) => { const e = new El(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  return doc;
}
/* chat.js's drawChange on its own, as on a Codex page, where DF is not defined. */
function pageDraw(doc) {
  const a = PAGE.indexOf('  function drawChange(');
  const b = PAGE.indexOf('  function changeLabel(', a);
  assert.ok(a > 0 && b > a, 'the page has drawChange');
  return new Function('el', 'fileHead', 'splitRows', `${PAGE.slice(a, b)}\nreturn drawChange;`)(doc.el, () => doc.el('div'), () => []);
}
const cutsOf = (box) => {
  const out = [];
  const walk = (n) => { for (const c of n.children) { if (/\bdiff-cut\b/.test(c.className)) out.push([c.className, c.textContent]); walk(c); } };
  walk(box);
  return out;
};

test("only a Codex page's request card cuts its long lines, with the note, as the cards on the other pages do", () => {
  assert.match(PAGE, /\n {2}const CARD_CUT = LOOK === 'codex' && window\.ClaudeDiffFold \? window\.ClaudeDiffFold\.folds\(window, SIDES \? SIDES\.widthOf : null\) : null;\n/,
    "CARD_CUT exists only on a Codex page, which has no DF");
  assert.match(PAGE, /\n {2}const DF = LOOK === 'panel' && CD && window\.ClaudeDiffFold \? /, "DF is off on a Codex page, so its call rows are not cut");
  const given = PAGE.match(/drawChange\([^\n]*CARD_CUT\)/g) || [];
  assert.deepEqual(given, ['drawChange(entry.cardDiff, shown, false, file ? RC.signOf : null, file ? cardPainter(req.path) : null, CARD_CUT)'], 'only the card gets CARD_CUT');
  assert.ok(/\n    const cuts = typeof DF !== 'undefined' && DF \? DF : cut;\n/.test(PAGE), 'drawChange uses DF where there is one');

  const doc = standIn();
  const drawChange = pageDraw(doc);
  const cut = F.folds({ document: doc, navigator: {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), innerWidth: 800 });
  const long = `x = "${'y'.repeat(900)}"`;
  const change = { rows: [{ k: ' ', t: 'a = 1', o: 1, n: 1 }, { k: '-', t: 'b = 2', o: 2 }, { k: '+', t: long, n: 2 }] };
  const card = doc.el('div', 'tool-diff perm-diff');
  drawChange(card, change, false, null, null, cut);
  const added = card.children[0].children[2].children.find((c) => c.className === 'diff-text');
  assert.deepEqual(cutsOf(card), [['diff-cut diff-cut-end', `… ${(long.length - 500).toLocaleString('en-US')} more characters, with changes`]],
    'the card: its long line cut to 500 characters and followed by the note');
  assert.equal(added.childNodes[0].textContent.length, 500);
  const row = doc.el('div', 'tool-diff');
  drawChange(row, change);
  assert.deepEqual(cutsOf(row), [], 'a call row on a Codex page: nothing cut');
  assert.equal(row.children[0].children[2].textContent, `2+${long}`);
  const short = doc.el('div', 'tool-diff perm-diff');
  drawChange(short, { rows: [{ k: '-', t: 'b = 2', o: 2 }, { k: '+', t: 'b = 3', n: 2 }] }, false, null, null, cut);
  assert.deepEqual([cutsOf(short), short.children[0].children.map((r) => r.textContent)], [[], ['2-b = 2', '2+b = 3']], 'a card with no long line: nothing cut');
});
