// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * To match the Claude Code panel, media/claude-card-fill.css uses relative colours for non-diff text on Claude Code and
 * OpenCode request cards: in a dark theme with forced colours off and relative colour support, each command line
 * (media/command-lines.js) and each request summary (P.askedBoxes, drawn by paintAskedBoxes in media/chat.js) uses its
 * own colour with a lightness of at least .76 and a chroma of at most .15. The rule excludes the command prompt ("$"),
 * search site restrictions (the box name is a screen reader label for the group and has no visible text), the screen
 * reader command (a single run of text without line breaks), and light and high contrast themes. A Codex page keeps its
 * own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { topLevel } = require('./css-rules');
const { STYLES } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-card-fill.css');
const PAGE = chatText.script();
const LINES = path.join(ROOT, 'media', 'command-lines.js');

/* The sheet's rules in order, { at, selector, decl } for each selector of each rule: `at` the conditions of the @media
   and @supports blocks it is in, joined with " & " ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) walk(inner, [...at, head.replace(/\s+/g, ' ')]);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const k = part.indexOf(':');
          if (k > 0) decl[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ at: at.join(' & '), selector, decl });
      }
      i = j;
    }
  };
  walk(text, []);
  return out;
}
/* A colour written without its spaces and with ".6" for "0.6", to compare two ways of writing one formula. */
const flat = (v) => String(v || '').replace(/\s+/g, '').replace(/(^|[^\d.])0\./g, '$1.');

/* ---------- a page of elements enough for command-lines.js and paintAskedBoxes ---------- */

class Text { constructor(t) { this.data = String(t); this.parentNode = null; } get textContent() { return this.data; } }
class El {
  constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = new Map(); this.dataset = {}; this.className = ''; this.parentNode = null; this.hidden = false; }
  get children() { return this.childNodes.filter((n) => n instanceof El); }
  get firstChild() { return this.childNodes[0] || null; }
  append(...nodes) { for (const n of nodes) { if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((m) => m !== n); n.parentNode = this; this.childNodes.push(n); } }
  replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.append(...nodes); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  toggleAttribute(k, force) { const on = force === undefined ? !this.attrs.has(k) : !!force; if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(t) { this.replaceChildren(new Text(t)); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
  get clientWidth() { return 300; }
  get scrollWidth() { return 300; }
  /* Every element under it, in order. */
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
}
/* The body of a page of `agent` in theme `theme` (its class: dark, light, high-contrast), read out for a screen reader
   when `reader`, with a request card in its log: { doc, card, el }, `el` the page's el(tag, cls, text). */
function page(agent, theme, { reader = false } = {}) {
  const doc = { createElement: (tag) => new El(doc, tag), createTextNode: (t) => new Text(t), defaultView: null };
  doc.documentElement = new El(doc, 'html');
  doc.body = new El(doc, 'body');
  doc.body.className = `vscode-${theme}${reader ? ' vscode-using-screen-reader' : ''}`;
  doc.body.classList = { contains: (c) => doc.body.className.split(/\s+/).includes(c) };
  doc.body.setAttribute('data-agent', agent);
  doc.body.setAttribute('data-look', agent === 'Codex' ? 'codex' : 'panel');
  doc.documentElement.append(doc.body);
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const log = el('div');
  log.id = 'log';
  const card = el('div', 'permission');
  doc.body.append(log);
  log.append(card);
  return { doc, card, el };
}
/* A fresh copy of command-lines.js, with no boxes watched yet. */
const lines = () => { delete require.cache[require.resolve(LINES)]; return require(LINES); };
/* The card's command box, as chat.js fills it for a command (window.CommandLines.fill), with the box's "$" before it. */
function commandCard(agent, theme, command, opts) {
  const p = page(agent, theme, opts);
  const box = p.el('div', 'perm-what mono');
  p.card.append(box);
  lines().fill(box, command);
  return { ...p, box };
}
/* chat.js's paintAskedBoxes with the page's el, drawing the boxes P.askedBoxes gives for request `req` into the card. */
const paintFrom = PAGE.indexOf('  function paintAskedBoxes(');
const paintTo = PAGE.indexOf('\n  }\n', paintFrom) + 4;
function boxesCard(agent, theme, req) {
  assert.ok(paintFrom > 0 && paintTo > paintFrom, 'the page has paintAskedBoxes');
  const p = page(agent, theme);
  const boxes = p.el('div', 'perm-boxes');
  p.card.append(boxes);
  const paint = new Function('el', `${PAGE.slice(paintFrom, paintTo)}\nreturn paintAskedBoxes;`)(p.el);
  paint({ boxes }, P.askedBoxes(req, true));
  return { ...p, boxes };
}

/*
 * A matcher of these elements to selectors, enough for this sheet's: compounds of a tag, classes, [attr="value"] and
 * :not() of such lists, joined by descendant and child combinators.
 */
function compoundOf(text) {
  const parts = [];
  let i = 0;
  const tag = /^[a-z][\w-]*/i.exec(text);
  if (tag) { parts.push({ tag: tag[0] }); i = tag[0].length; }
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if ((m = /^\.([\w-]+)/.exec(rest))) { parts.push({ cls: m[1] }); i += m[0].length; continue; }
    if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest))) { parts.push({ attr: m[1], value: m[2] }); i += m[0].length; continue; }
    if (/^:not\(/.test(rest)) {
      let depth = 1, j = i + 5;
      while (j < text.length && depth) { if (text[j] === '(') depth++; else if (text[j] === ')') depth--; j++; }
      parts.push({ not: topLevel(text.slice(i + 5, j - 1)).map((s) => s.trim()) });
      i = j;
      continue;
    }
    throw new Error(`cannot read the selector part ${rest}`);
  }
  return parts;
}
function stepsOf(sel) {
  const tokens = [];
  let depth = 0, cur = '';
  for (const ch of sel) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && (ch === ' ' || ch === '>')) { if (cur) tokens.push(cur); cur = ''; if (ch === '>') tokens.push('>'); continue; }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  const steps = [];
  let child = false;
  for (const t of tokens) {
    if (t === '>') { child = true; continue; }
    steps.push({ comb: steps.length ? (child ? '>' : ' ') : null, compound: t });
    child = false;
  }
  return steps;
}
const up = (n) => (n.parentNode instanceof El ? n.parentNode : null);
function matchesCompound(node, compound) {
  return compoundOf(compound).every((p) => {
    if (p.tag) return node.tagName === p.tag.toUpperCase();
    if (p.cls) return node.className.split(/\s+/).includes(p.cls);
    if (p.attr) { const v = node.getAttribute(p.attr); return p.value === undefined ? v !== null : v === p.value; }
    return !p.not.some((s) => matchesSel(node, s));
  });
}
function matchesSel(node, sel) {
  const steps = stepsOf(sel);
  const from = (n, k) => {
    if (!matchesCompound(n, steps[k].compound)) return false;
    if (k === 0) return true;
    if (steps[k].comb === '>') return !!up(n) && from(up(n), k - 1);
    for (let q = up(n); q; q = up(q)) if (from(q, k - 1)) return true;
    return false;
  };
  return from(node, steps.length - 1);
}

const FILL = '@media (forced-colors: none) & @supports (writing-mode: sideways-lr)';
const CHROMA = 'calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b)))';
const LIFT = `oklab(from currentColor max(l, .76) ${CHROMA} / alpha)`;
const RULES = rulesOf(CSS);
const FILLS = RULES.filter((r) => r.decl['-webkit-text-fill-color']);
/* The elements of `doc` some rule of the sheet reaches: [their classes, their text]. */
const reached = (doc) => doc.body.all().filter((n) => FILLS.some((r) => matchesSel(n, r.selector))).map((n) => [n.className, n.textContent]);

const COMMAND = 'cd notes && grep --line-number alpha-beta file-one.txt | sort\necho done > out-1.txt';

test("the sheet draws a card's command lines and boxes in a dark theme at the lightness and chroma the panel's new look holds them to", () => {
  assert.deepEqual(FILLS.map((r) => r.selector), [
    'body.vscode-dark[data-look="codex"] .permission .perm-what.mono > .cmd-line',
    'body.vscode-dark[data-look="panel"] .permission .perm-what.mono > .cmd-line',
    'body.vscode-dark[data-look="panel"] .permission .perm-box-text',
  ]);
  for (const r of FILLS) {
    assert.equal(r.at, FILL, 'only where forced colours are off and a colour can be worked out from another');
    assert.equal(flat(r.decl['-webkit-text-fill-color']), flat(LIFT), 'a lightness of at least .76 and a chroma of at most .15');
    assert.deepEqual(Object.keys(r.decl), ['-webkit-text-fill-color'], "it draws each piece from that piece's own colour and sets nothing else");
  }
  assert.equal(RULES.length, FILLS.length, 'the sheet has no other rule');
  assert.ok(STYLES.some(([folder, file]) => folder === 'media' && file === 'claude-card-fill.css'), 'the page loads the sheet');
});

test("in a dark theme every line of a command on the card is lifted, not the command's box with its \"$\"", () => {
  const { doc, box } = commandCard('Claude Code', 'dark', COMMAND);
  const got = reached(doc);
  assert.deepEqual(got.map((r) => r[0]), ['cmd-line cmd-chain', 'cmd-line'], 'each of its two lines, the chain of steps too');
  assert.deepEqual(got.map((r) => r[1]), COMMAND.split('\n'));
  assert.ok(!FILLS.some((r) => matchesSel(box, r.selector)), 'the box is not: its "$" before the first line keeps its colour');
  assert.ok(box.all().filter((n) => !/\bcmd-line\b/.test(n.className)).every((n) => !FILLS.some((r) => matchesSel(n, r.selector))),
    "a line's words and steps take the fill from their line, each from its own colour, rather than being set on their own");
  const one = commandCard('Claude Code', 'dark', 'ls -la');
  assert.deepEqual(reached(one.doc).map((r) => r[1]), ['ls -la'], 'a command of one line');
});

test('a command read out for a screen reader has no lines to lift, nor does a light or a high contrast theme lift them', () => {
  assert.deepEqual(reached(commandCard('Claude Code', 'dark', COMMAND, { reader: true }).doc), [], 'read out, the command is one run of text in the box');
  assert.deepEqual(reached(commandCard('Claude Code', 'light', COMMAND).doc), []);
  assert.deepEqual(reached(commandCard('Claude Code', 'high-contrast', COMMAND).doc), []);
});

test("in a dark theme the text of each request summary box is lightened, except a search's sites, and no name is drawn over it", () => {
  const fetch = boxesCard('Claude Code', 'dark', { tool: 'WebFetch', url: 'https://docs.example.org/guide/start?x=1' });
  assert.deepEqual(reached(fetch.doc), [['perm-box-text', 'https://docs.example.org/guide/start?x=1']], "WebFetch's address");
  assert.ok(!fetch.boxes.all().some((n) => n.className === 'perm-box-label'), 'no name is drawn over it');
  const named = fetch.boxes.all().filter((n) => n.className === 'perm-box-text');
  assert.deepEqual(named.map((n) => [n.getAttribute('role'), n.getAttribute('aria-label')]), [['group', 'Address']], 'the box is a group a screen reader reads out as Address');
  const search = boxesCard('Claude Code', 'dark', { tool: 'WebSearch', query: 'oklab lightness', allowedDomains: ['example.org'] });
  assert.deepEqual(reached(search.doc), [['perm-box-text', 'oklab lightness']], "WebSearch's query, not the line of sites under it");
  assert.ok(search.boxes.all().some((n) => n.className === 'perm-limits' && n.textContent === 'Only on example.org'));
  assert.deepEqual(reached(boxesCard('Claude Code', 'dark', { tool: 'SandboxNetworkAccess', host: 'registry.example.org' }).doc),
    [['perm-box-text', 'registry.example.org']], "SandboxNetworkAccess's host");
  assert.deepEqual(reached(boxesCard('Claude Code', 'light', { tool: 'WebFetch', url: 'https://example.org/' }).doc), [], 'not in a light theme');
  assert.deepEqual(reached(boxesCard('Claude Code', 'high-contrast', { tool: 'WebFetch', url: 'https://example.org/' }).doc), [], 'nor in a high contrast one');
});

test('OpenCode and Codex pages lighten their command lines the same way, and a Codex page keeps its own colours for the rest', () => {
  assert.equal(reached(commandCard('OpenCode', 'dark', COMMAND).doc).length, 2);
  assert.equal(reached(commandCard('Codex', 'dark', COMMAND).doc).length, 2);
  assert.deepEqual(reached(boxesCard('Codex', 'dark', { tool: 'WebFetch', url: 'https://example.org/' }).doc), []);
});
