// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two inks of a Codex conversation's page. The effort on the model button under the message box is in the quiet ink,
 * as the Claude Code panel draws its own and as a Claude Code page has it (media/codex-chrome.css); code in your
 * message is in the colour of the message's words, as Codex's own page draws it (media/codex-messages.css). A Claude
 * Code and an OpenCode page keep what they had.
 *
 * The colour of each is worked out as the browser works it out: every rule of every style sheet the page loads, in the
 * order it loads them (src/ui/page-files.js), after the style VS Code gives a web view, matched against the element and
 * the elements round it as the page builds them, the winner picked by importance, specificity and order, `inherit`
 * taken from the parent, and each custom property read where it is set, in a dark, a light and a high contrast theme,
 * in a tab and in the sidebar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const css = require('./css-rules');

const REPO = path.join(__dirname, '..', '..', '..');

/* The part of the style VS Code puts first in every web view's page that sets an inline code's colour
   (workbench/contrib/webview/browser/pre/index.html). */
const WEBVIEW_DEFAULT = 'code { color: var(--vscode-textPreformat-foreground); }\na code { color: var(--vscode-textPreformat-foreground); }\n';

/* ---- the page's rules ---- */

/* The rules of `text` in order, those in @media and @supports blocks too: { selector, decl } for each selector of each
   rule, a value's !important kept on it. */
function rulesOf(text) {
  const out = [];
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      if (/^@(media|supports|layer)\b/.test(head)) walk(body);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of body.split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of css.topLevel(head).map((x) => x.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
      }
      i = j;
    }
  };
  walk(text.replace(/\/\*[\s\S]*?\*\//g, ''));
  return out;
}

/* Every rule the page has, in the order the browser takes them: VS Code's first, then the page's own sheets. */
const SHEETS = [['webview default', WEBVIEW_DEFAULT],
  ...pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0])).map((e) => [e[1], fs.readFileSync(path.join(REPO, pageFiles.inExtension(e[0], e[1])), 'utf8')])];
const RULES = SHEETS.flatMap(([sheet, text]) => rulesOf(text).map((r) => ({ ...r, sheet })));

/* The two rules this change adds, which the checks that a Claude Code and an OpenCode page keep their inks leave out. */
const EFFORT_RULE = 'body[data-look="codex"] #tools .model-pill #model .model-effort';
const CODE_RULE = 'body[data-look="codex"] .msg.user .bubble code';

/* ---- matching a selector ---- */

/* An element: its tag, id, classes, attributes and the elements before it under the same parent. */
const node = (tag, { id = '', classes = [], attrs = {}, prev = [] } = {}) => ({ tag, id, classes, attrs, prev });

/* Selector `sel` cut at its combinators outside brackets: [{ comb, compound }], comb null for the first unless the
   selector starts with one (a relative selector of :has()). */
function partsOf(sel) {
  const out = [];
  let cur = '', depth = 0, comb = null;
  for (const ch of sel.trim()) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      if (cur) { out.push({ comb, compound: cur }); cur = ''; comb = ' '; }
      if (ch !== ' ') comb = ch;
      continue;
    }
    cur += ch;
  }
  if (cur) out.push({ comb, compound: cur });
  return out;
}

function attrMatches(inside, n) {
  const m = /^\s*([\w-]+)\s*(?:([~^$*|]?=)\s*("([^"]*)"|'([^']*)'|([^\s\]]+))\s*(i)?)?\s*$/.exec(inside);
  if (!m) throw new Error(`attribute selector not understood: [${inside}]`);
  const has = Object.prototype.hasOwnProperty.call(n.attrs, m[1]);
  if (!m[2]) return has;
  if (!has) return false;
  let v = String(n.attrs[m[1]]), want = m[4] !== undefined ? m[4] : m[5] !== undefined ? m[5] : m[6];
  if (m[7]) { v = v.toLowerCase(); want = want.toLowerCase(); }
  switch (m[2]) {
    case '=': return v === want;
    case '~=': return v.split(/\s+/).includes(want);
    case '^=': return v.startsWith(want);
    case '$=': return v.endsWith(want);
    case '*=': return v.includes(want);
    default: return v === want || v.startsWith(`${want}-`);
  }
}

/* The states of an element at rest, with the pointer and the focus elsewhere. */
const AT_REST_FALSE = new Set(['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'checked', 'disabled', 'target', 'visited', 'empty',
  'placeholder-shown', 'indeterminate', 'invalid', 'user-invalid', 'read-only', 'popover-open', 'open', 'modal', 'fullscreen', 'autofill', 'default']);
const ALWAYS_TRUE = new Set(['enabled', 'link', 'any-link', 'defined', 'read-write', 'valid', 'lang', 'dir', 'scope']);

/* Whether compound selector `c` matches chain[k]. */
function compoundMatches(c, chain, k) {
  const n = chain[k];
  let i = 0;
  const word = () => { let w = ''; while (i < c.length && /[\w-]/.test(c[i])) w += c[i++]; return w; };
  while (i < c.length) {
    const ch = c[i];
    if (ch === '*') { i++; continue; }
    if (/[a-zA-Z]/.test(ch)) { if (word().toLowerCase() !== n.tag) return false; continue; }
    if (ch === '#') { i++; if (word() !== n.id) return false; continue; }
    if (ch === '.') { i++; if (!n.classes.includes(word())) return false; continue; }
    if (ch === '[') { const j = c.indexOf(']', i); if (!attrMatches(c.slice(i + 1, j), n)) return false; i = j + 1; continue; }
    if (ch === ':' && c[i + 1] === ':') return false;
    if (ch === ':') {
      i++;
      const name = word().toLowerCase();
      let arg = null;
      if (c[i] === '(') {
        let depth = 1, j = i + 1;
        while (depth) { if (c[j] === '(') depth++; else if (c[j] === ')') depth--; j++; }
        arg = c.slice(i + 1, j - 1);
        i = j;
      }
      const list = arg === null ? [] : css.topLevel(arg).map((s) => s.trim());
      let ok;
      if (name === 'root') ok = n.tag === 'html';
      else if (name === 'not') ok = !list.some((s) => matchesAt(s, chain, k));
      else if (name === 'is' || name === 'where' || name === 'matches') ok = list.some((s) => matchesAt(s, chain, k));
      else if (name === 'has') ok = list.some((s) => hasMatch(s, chain, k));
      else if (name === 'first-child' || name === 'first-of-type') ok = !n.prev.length;
      else if (AT_REST_FALSE.has(name)) ok = false;
      else if (ALWAYS_TRUE.has(name)) ok = true;
      else throw new Error(`pseudo-class not understood: :${name} in ${c}`);
      if (!ok) return false;
      continue;
    }
    throw new Error(`selector not understood at "${c.slice(i)}"`);
  }
  return true;
}

/* Whether parts[0..p] match with parts[p] on chain[k]; `anchor`, for a relative selector, is where it starts from. */
function partsMatch(parts, p, chain, k, anchor) {
  if (!compoundMatches(parts[p].compound, chain, k)) return false;
  const comb = parts[p].comb;
  if (p === 0) {
    if (anchor === null) return comb === null;
    if (comb === '>') return k === anchor + 1;
    return k > anchor;
  }
  if (comb === ' ') { for (let j = k - 1; j >= 0; j--) if (partsMatch(parts, p - 1, chain, j, anchor)) return true; return false; }
  if (comb === '>') return k > 0 && partsMatch(parts, p - 1, chain, k - 1, anchor);
  /* A sibling before chain[k] in its place, with the siblings before it. */
  const prev = chain[k].prev;
  const from = comb === '+' ? Math.max(prev.length - 1, 0) : 0;
  for (let i = from; i < prev.length; i++) if (partsMatch(parts, p - 1, [...chain.slice(0, k), { ...prev[i], prev: prev.slice(0, i) }], k, anchor)) return true;
  return false;
}
function matchesAt(sel, chain, k) {
  const parts = partsOf(sel);
  return partsMatch(parts, parts.length - 1, chain, k, null);
}
function hasMatch(sel, chain, k) {
  const parts = partsOf(sel);
  if (parts[0].comb === null) parts[0] = { ...parts[0], comb: ' ' };
  for (let j = k + 1; j < chain.length; j++) if (partsMatch(parts, parts.length - 1, chain, j, k)) return true;
  return false;
}

/* ---- the cascade ---- */

const important = (v) => /!\s*important$/.test(v);
const bareValue = (v) => v.replace(/\s*!\s*important$/, '').trim();

/* The value that wins for `prop` on chain[k] among `rules`, with the rule it comes from, or null. */
function winner(prop, chain, k, rules) {
  let best = null;
  rules.forEach((r, order) => {
    if (!(prop in r.decl) || !matchesAt(r.selector, chain, k)) return;
    const cand = { value: bareValue(r.decl[prop]), imp: important(r.decl[prop]), spec: css.specificity(r.selector), order, rule: r };
    if (!best || (cand.imp !== best.imp ? cand.imp : (css.compare(cand.spec, best.spec) || cand.order - best.order) > 0)) best = cand;
  });
  return best;
}

/* `value` with each var() in it put in for what it is on chain[k]: a custom property's value where it is set, the
   properties in it in their turn there; one set nowhere stays as it is, as do those named in `leaves`. */
function expand(value, chain, k, rules, leaves = []) {
  let out = '', i = 0;
  while (i < value.length) {
    const at = value.indexOf('var(', i);
    if (at < 0) { out += value.slice(i); break; }
    out += value.slice(i, at);
    let depth = 1, j = at + 4;
    while (depth) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; j++; }
    const inner = value.slice(at + 4, j - 1);
    const comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
    let set = null;
    if (!leaves.includes(name)) for (let m = k; m >= 0 && !set; m--) { const w = winner(name, chain, m, rules); if (w) set = { w, m }; }
    if (set) out += expand(set.w.value, chain, set.m, rules, leaves);
    else out += `var(${name}${fallback === null ? '' : `, ${expand(fallback, chain, k, rules, leaves)}`})`;
    i = j;
  }
  return out;
}

/* The colour chain[k] is drawn in: the winning colour, the parent's while it inherits. */
function colourOf(chain, k, rules = RULES, leaves = []) {
  for (let m = k; m >= 0; m--) {
    const w = winner('color', chain, m, rules);
    if (w && !/^(inherit|unset)$/i.test(w.value)) return { value: bare(expand(w.value, chain, m, rules, leaves)), from: `${w.rule.sheet}: ${w.rule.selector}`, at: chain[m].tag };
  }
  return { value: 'canvastext', from: 'none', at: '' };
}

/* A formula without its spaces and with its decimals written without the leading zero, so that two ways of writing
   the same one compare equal. */
const bare = (f) => f.replace(/\s+/g, '').replace(/(^|[^0-9.])0\./g, '$1.');

/* ---- the page ---- */

const THEMES = [['dark', 'vscode-dark'], ['light', 'vscode-light'], ['high contrast', 'vscode-high-contrast']];
const PLACES = ['tab', 'sidebar'];
const AGENTS = ['Codex', 'Claude Code', 'OpenCode'];

/* The page's root and body for `agent`'s page in theme class `theme` at `place`, as VS Code and the page mark them. */
function top(agent, theme, place) {
  const html = node('html', { attrs: { 'data-place': place } });
  const classes = [theme, ...(agent === 'Codex' ? ['cx-chrome', 'cx-tl'] : [])];
  const attrs = { 'data-agent': agent, 'data-look': agent === 'Codex' ? 'codex' : 'panel', 'data-cwd': '/w', 'data-conversation': 'c1', 'data-status': 'idle', 'data-vscode-theme-kind': theme,
    ...(agent === 'Codex' ? { 'data-cx-place': place } : {}) };
  return [html, node('body', { classes, attrs })];
}
/* The model button's effort under the message box (chat-panel.js, chat.js, codex-chrome.js paintModel). */
function effortChain(agent, theme, place) {
  return [...top(agent, theme, place),
    node('footer', { id: 'bottom', prev: [node('div', { id: 'middle' })] }),
    node('div', { id: 'dock', prev: [node('div', { id: 'status', attrs: { hidden: '' } })] }),
    node('form', { id: 'composer', prev: [node('div', { id: 'menu', attrs: { role: 'listbox', hidden: '' } }), node('div', { id: 'modelMenu', attrs: { role: 'dialog', hidden: '' } })] }),
    node('div', { id: 'tools', prev: [node('div', { id: 'attachments' }), node('textarea', { id: 'input' })] }),
    node('span', { classes: ['pill', 'model-pill'], prev: [node('button', { id: 'attach', classes: ['tool-btn'] })] }),
    node('button', { id: 'model', attrs: { type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' } }),
    node('span', { classes: ['model-effort'], prev: [node('span', { classes: ['model-name'] })] })];
}
/* Code in your latest message's words (chat.js userWords, in the message's bubble), and the bubble itself one up. */
function codeChain(agent, theme, place) {
  return [...top(agent, theme, place),
    node('div', { id: 'middle' }),
    node('main', { id: 'log', attrs: { 'aria-live': 'polite' } }),
    node('div', { classes: ['msg', 'user'] }),
    node('div', { classes: ['user-box'], prev: [] }),
    node('div', { classes: ['fold'], prev: [node('div', { classes: ['user-att'] })] }),
    node('div', { classes: ['fold-clip'] }),
    node('div', { classes: ['bubble'], prev: [node('div', { classes: ['meta'] })] }),
    node('code')];
}
const last = (chain) => chain.length - 1;

/* The rules without this change's two. */
const BEFORE = RULES.filter((r) => r.selector !== EFFORT_RULE && r.selector !== CODE_RULE);

/* ---- the checks ---- */

test('a Codex page\'s effort on its model button is in the Claude Code panel\'s quiet ink, as a Claude Code page\'s, in a dark, a light and a high contrast theme', () => {
  for (const [name, theme] of THEMES) {
    for (const place of PLACES) {
      const cx = effortChain('Codex', theme, place), cl = effortChain('Claude Code', theme, place);
      /* The quiet ink is worked out from the theme's text colour and the page's ground (chat.css); which ground that is
         is chat.css's, so the two are compared with the ground left as it is named. */
      const mine = colourOf(cx, last(cx), RULES, ['--page-bg']), theirs = colourOf(cl, last(cl), RULES, ['--page-bg']);
      assert.equal(mine.value, theirs.value, `${name}, ${place}: the effort's colour on a Codex page (from ${mine.from}) is the one on a Claude Code page (from ${theirs.from})`);
    }
  }
});

test('in the sidebar, where the two pages lie on the same ground, the effort is the very colour a Claude Code page gives it', () => {
  for (const [name, theme] of THEMES) {
    const cx = effortChain('Codex', theme, 'sidebar'), cl = effortChain('Claude Code', theme, 'sidebar');
    const mine = colourOf(cx, last(cx)), theirs = colourOf(cl, last(cl));
    assert.equal(mine.value, theirs.value, `${name}: from ${mine.from} on a Codex page, ${theirs.from} on a Claude Code page`);
  }
});

test('the effort takes the page\'s quiet ink by name, a rule of a Codex page\'s own sheet that wins over chat.css\'s grey', () => {
  const r = RULES.filter((x) => x.selector === EFFORT_RULE);
  assert.deepEqual(r.map((x) => [x.sheet, x.decl.color]), [['codex-chrome.css', 'var(--at-ink-quiet)']]);
  for (const [, theme] of THEMES) {
    const cx = effortChain('Codex', theme, 'tab');
    const w = winner('color', cx, last(cx), RULES);
    assert.equal(w.rule.selector, EFFORT_RULE, `${theme}: the rule that wins on the effort`);
    assert.equal(winner('color', cx, last(cx), BEFORE).rule.selector, '#model .model-effort', `${theme}: without it chat.css's grey would`);
  }
});

test('code in your message on a Codex page is in the colour of the message\'s words, as Codex\'s own page draws it, in each theme', () => {
  for (const [name, theme] of THEMES) {
    for (const place of PLACES) {
      const cx = codeChain('Codex', theme, place);
      const code = colourOf(cx, last(cx)), words = colourOf(cx, last(cx) - 1);
      assert.equal(code.value, words.value, `${name}, ${place}: the code's colour (from ${code.from}) is the words' (from ${words.from})`);
      assert.notEqual(code.value, bare('var(--vscode-textPreformat-foreground)'), `${name}, ${place}: not VS Code's colour for code`);
    }
  }
  const r = RULES.filter((x) => x.selector === CODE_RULE);
  assert.deepEqual(r.map((x) => [x.sheet, x.decl.color]), [['codex-messages.css', 'inherit']]);
});

test('a Claude Code and an OpenCode page keep their effort and their code in your message as they were', () => {
  for (const agent of AGENTS.filter((a) => a !== 'Codex')) {
    for (const [name, theme] of THEMES) {
      for (const place of PLACES) {
        const e = effortChain(agent, theme, place), c = codeChain(agent, theme, place);
        assert.deepEqual(colourOf(e, last(e)), colourOf(e, last(e), BEFORE), `${agent}, ${name}, ${place}: the effort`);
        assert.deepEqual(colourOf(c, last(c)), colourOf(c, last(c), BEFORE), `${agent}, ${name}, ${place}: the code in your message`);
      }
    }
    const e = effortChain(agent, 'vscode-dark', 'tab');
    assert.equal(winner('color', e, last(e), RULES).rule.selector, 'body[data-look="panel"] #tools .model-pill #model .model-effort', `${agent}: claude-model-pill.css still colours the effort`);
  }
});

test('the two rules name a Codex page outside any :not(), so no other page has them', () => {
  for (const s of [EFFORT_RULE, CODE_RULE]) {
    assert.match(s, /^body\[data-look="codex"\] /);
    assert.ok(!/[+~]/.test(s), 'no sibling combinator');
  }
});
