// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The panel's blue for what waits for an answer (--cc-status-pending) and the mark drawn in it (--cc-waiting-mark) are
 * declared once, in claude-look.css's tokens, on the body of every page but a Codex one; the sheets that draw a dot in
 * it only use it: claude-chat.css for a Claude Code page's row that waits (its call or its question),
 * claude-folded-dot.css for a folded card on a Claude Code or OpenCode page.
 *
 * The checks walk the cascade of the page's own style sheets, in the order the page loads them (src/ui/page-files.js),
 * for the body of each kind of page in each kind of theme, and read which declaration of each token wins there and
 * which pages each rule that uses the mark reaches.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const SHEETS = STYLES.filter(([folder]) => folder === 'media').map(([, file]) => ({ file, text: fs.readFileSync(path.join(MEDIA, file), 'utf8') }));
const TOKENS = ['--cc-status-pending', '--cc-waiting-mark'];

const DARK = 'oklch(from var(--cc-status-pending) .7 .16 h)';
const LIGHT = 'oklab(from var(--cc-status-pending) .55 a b)';

/* Every rule of `text`, also those inside an at-rule: [{ sel, decls: Map, at }], `at` the at-rule's head or ''. */
function allRules(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  const out = [];
  (function walk(from, to, at) {
    let i = from;
    while (i < to) {
      const open = src.indexOf('{', i);
      if (open < 0 || open >= to) return;
      const head = src.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < to && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      if (head.startsWith('@')) walk(open + 1, j - 1, head);
      else {
        const decls = new Map();
        for (const d of src.slice(open + 1, j - 1).split(';')) { const k = d.indexOf(':'); if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim().replace(/\s+/g, ' ')); }
        out.push({ sel: head.replace(/\s+/g, ' '), decls, at });
      }
      i = j;
    }
  })(0, src.length, '');
  return out;
}

/* The selectors of a selector list, split at its top-level commas. */
function selectors(list) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* The first compound of `sel` when it is the body's: { test(page), spec: [classes, types], more }, `more` whether the
   selector goes on past the body; null when the selector does not start at the body. Throws on a part it does not
   know, so that a new shape of rule is not passed over. `page` is { agent, look, classes: Set }. */
function bodyCompound(sel) {
  let depth = 0, end = sel.length;
  for (let i = 0; i < sel.length; i++) {
    if (sel[i] === '(' || sel[i] === '[') depth++;
    else if (sel[i] === ')' || sel[i] === ']') depth--;
    else if (/\s/.test(sel[i]) && depth === 0) { end = i; break; }
  }
  const m = /^body(?![\w-])(.*)$/.exec(sel.slice(0, end));
  if (!m) return null;
  let rest = m[1];
  const tests = [];
  let b = 0;
  while (rest) {
    let x;
    if ((x = /^\.([\w-]+)/.exec(rest))) { const k = x[1]; tests.push((p) => p.classes.has(k)); b++; }
    else if ((x = /^\[data-agent="([^"]+)"\]/.exec(rest))) { const a = x[1]; tests.push((p) => p.agent === a); b++; }
    else if ((x = /^\[data-look="([^"]+)"\]/.exec(rest))) { const v = x[1]; tests.push((p) => p.look === v); b++; }
    else if ((x = /^:not\(\[data-agent="([^"]+)"\]\)/.exec(rest))) { const a = x[1]; tests.push((p) => p.agent !== a); b++; }
    else if ((x = /^:is\(((?:\.[\w-]+(?:, )?)+)\)/.exec(rest))) { const ks = x[1].split(', ').map((s) => s.slice(1)); tests.push((p) => ks.some((k) => p.classes.has(k))); b++; }
    else throw new Error(`a part of ${sel} the check does not know: ${rest}`);
    rest = rest.slice(x[0].length);
  }
  return { test: (p) => tests.every((t) => t(p)), spec: [b, 1], more: end < sel.length };
}

/* Every declaration of the tokens on the body in the page's sheets, in cascade order: { file, sel, test, spec, order,
   prop, value }. A rule that declares one on anything but the body would be a second definition: it throws. */
const SHELL_ROW = /^(:root\S* )?body\S*\[data-look="(?:codex|panel)"\]\S* (\.tool\.cc-shell|\.permission)$/;
const DECLS = [];
for (const { file, text } of SHEETS) {
  for (const r of allRules(text)) {
    const props = TOKENS.filter((t) => r.decls.has(t));
    if (!props.length) continue;
    assert.equal(r.at, '', `${file}: ${r.sel} declares the tokens inside ${r.at}`);
    for (const sel of selectors(r.sel)) {
      /* A Codex page sets the page's tokens on its shell call's row itself; claude-shell-frame.test.js checks those
         rules. */
      if (SHELL_ROW.test(sel)) continue;
      const c = bodyCompound(sel);
      if (!c || c.more) throw new Error(`${file}: a declaration of the tokens not on the body: ${sel}`);
      for (const prop of props) DECLS.push({ file, sel, test: c.test, spec: c.spec, order: DECLS.length, prop, value: r.decls.get(prop) });
    }
  }
}

/* The declaration of `prop` that wins on the body of `page`, or null. */
function wins(page, prop) {
  const mine = DECLS.filter((d) => d.prop === prop && d.test(page))
    .sort((x, y) => x.spec[0] - y.spec[0] || x.spec[1] - y.spec[1] || x.order - y.order);
  return mine.length ? mine[mine.length - 1] : null;
}

/* The body's classes of each kind of theme, as VS Code gives a webview's: a light high contrast theme has both. */
const THEMES = {
  dark: ['vscode-dark'],
  light: ['vscode-light'],
  'high contrast': ['vscode-high-contrast'],
  'light high contrast': ['vscode-high-contrast', 'vscode-high-contrast-light'],
};
const AGENTS = ['Claude Code', 'OpenCode', 'Codex'];
const page = (agent, theme) => ({ agent, look: agent === 'Codex' ? 'codex' : 'panel', theme, classes: new Set(THEMES[theme]) });
const PAGES = AGENTS.flatMap((a) => Object.keys(THEMES).map((t) => page(a, t)));

test('the blue and the mark are declared once, in claude-look.css, and no other sheet of the chat folder declares either', () => {
  assert.deepEqual([...new Set(DECLS.map((d) => d.file))], ['claude-look.css']);
  assert.deepEqual(DECLS.map((d) => [d.sel, d.prop, d.value]), [
    ['body[data-look="panel"]', '--cc-status-pending', '#3b82f6'],
    ['body[data-look="panel"]', '--cc-waiting-mark', DARK],
    ['body.vscode-light[data-look="panel"]', '--cc-waiting-mark', LIGHT],
    ['body.vscode-high-contrast-light[data-look="panel"]', '--cc-waiting-mark', LIGHT],
  ]);
  /* Neither a sheet the page loads nor one another page loads (the plan's tab loads chat.css) has another. */
  const css = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css'));
  for (const f of css.filter((x) => x !== 'claude-look.css')) {
    const text = fs.readFileSync(path.join(MEDIA, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /--cc-(status-pending|waiting-mark)\s*:/, `${f} declares neither`);
  }
  /* The table at the head of claude-look.css's tokens names them. */
  const look = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');
  const table = look.slice(look.indexOf('/* ---------- tokens ---------- */'), look.indexOf('body[data-look="panel"] {'));
  assert.match(table, /--cc-status-pending, --cc-waiting-mark {3}the panel's blue for what waits for you/);
});

test('on a Claude Code and an OpenCode page the mark is the lighter blue in a dark theme and the darker one in a light one; a Codex page has neither', () => {
  for (const p of PAGES) {
    const blue = wins(p, '--cc-status-pending');
    const mark = wins(p, '--cc-waiting-mark');
    if (p.agent === 'Codex') {
      assert.equal(blue, null, `${p.agent}, ${p.theme}: no blue`);
      assert.equal(mark, null, `${p.agent}, ${p.theme}: no mark`);
      continue;
    }
    assert.equal(blue && blue.value, '#3b82f6', `${p.agent}, ${p.theme}: the panel's pending blue`);
    const want = /light/.test(p.theme) ? LIGHT : DARK;
    assert.equal(mark && mark.value, want, `${p.agent}, ${p.theme}`);
  }
});

/* Every rule of the page's sheets that draws in the mark: { file, sel, test, at }. */
const USES = [];
for (const { file, text } of SHEETS) {
  for (const r of allRules(text)) {
    if (![...r.decls.values()].some((v) => v.includes('var(--cc-waiting-mark)'))) continue;
    for (const sel of selectors(r.sel)) {
      const c = bodyCompound(sel);
      assert.ok(c, `${file}: ${sel} starts at the body, whose kind of page it names`);
      USES.push({ file, sel, test: c.test, at: r.at });
    }
  }
}
/* The kinds of page the rules of `file` that draw in the mark reach. */
const reach = (file) => AGENTS.filter((a) => USES.some((u) => u.file === file && Object.keys(THEMES).some((t) => u.test(page(a, t)))));

test('each rule that draws in the mark reaches only pages that have it', () => {
  assert.ok(USES.length > 0);
  for (const u of USES) {
    for (const p of PAGES.filter((x) => u.test(x))) {
      assert.ok(wins(p, '--cc-waiting-mark'), `${u.file}: ${u.sel} on a ${p.agent} page in a ${p.theme} theme has the mark`);
    }
  }
});

test("the rows' dot and the folded card's dot are a Claude Code and an OpenCode page's", () => {
  assert.deepEqual(reach('claude-chat.css'), ['Claude Code', 'OpenCode']);
  assert.deepEqual(USES.filter((u) => u.file === 'claude-chat.css').map((u) => u.sel).sort(), [
    'body[data-look="panel"] .tl.state-running.waiting::before',
    'body[data-look="panel"] .tool.asking::before',
  ]);
  assert.deepEqual(reach('claude-folded-dot.css'), ['Claude Code', 'OpenCode']);
  assert.deepEqual(USES.filter((u) => u.file === 'claude-folded-dot.css').map((u) => u.sel), [
    'body[data-look="panel"] .permission.folded:not(.settled) > .perm-title::before',
    'body[data-look="panel"] .question.cc-ask.cc-tabs.q-folded > .q-card-head::before',
  ]);
  /* claude-look.css, which has the tokens, comes before the folded card's sheet; claude-chat.css's rule takes the body's
     value whatever the order, as a custom property is read where it is used. */
  const at = (f) => SHEETS.findIndex((s) => s.file === f);
  assert.ok(at('claude-look.css') >= 0 && at('claude-chat.css') >= 0 && at('claude-folded-dot.css') > at('claude-look.css'));
});
