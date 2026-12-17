// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The edge of the line a Claude Code page docks on top of its message box while Claude Code does not trust the folder
 * (media/claude-trust-line.css) follows the box's permission mode as the box's own edge does (media/chat.css #composer),
 * as the Claude Code panel's docked lines take the edge of the box under them: at rest a third of the way to the theme's
 * accent in plan mode; with the focus in the box the text colour while edits are accepted, the accent in plan mode and
 * the panel's error red while permissions are bypassed. The line works these out from the page's raised surface and
 * error mark, which are the box's ground and red under other names; the checks here hold the two to the same formulas.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LINE = fs.readFileSync(path.join(MEDIA, 'claude-trust-line.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');
const INK = fs.readFileSync(path.join(MEDIA, 'claude-error-ink.css'), 'utf8');
const { topLevel } = require('./css-rules');
const SHELL_ROW = /^(:root\S* )?body\S*\[data-agent=\"Codex\"\]\S* (\.tool\.cc-shell|\.permission)$/;

/* Every rule of a sheet as [selector, declarations], comments left out. */
function rules(css) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  /* A Codex page sets the page's tokens on its shell call's row itself; claude-shell-frame.test.js checks those
     rules. */
  while ((m = re.exec(plain))) {
    const sel = topLevel(m[1].trim().replace(/\s+/g, ' ')).map((s) => s.trim()).filter((s) => !SHELL_ROW.test(s)).join(', ');
    if (sel) out.push([sel, m[2]]);
  }
  return out;
}
/* The declarations of a sheet's one rule whose selector is exactly `selector`. */
function only(css, selector) {
  const found = rules(css).filter(([s]) => s === selector);
  assert.equal(found.length, 1, `one rule for ${selector}, got ${found.length}`);
  return found[0][1];
}
/* The value `name` is given in a rule's declarations, or null. */
function value(decls, name) {
  const m = new RegExp(`(?:^|;|\\n)\\s*${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(decls);
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}
/* A formula with every `var(--name)` of `names` written out as its value, and numbers as CSS writes them shortest. */
function expand(formula, names) {
  let out = formula;
  for (let was = ''; was !== out;) {
    was = out;
    for (const [name, v] of Object.entries(names)) out = out.split(`var(${name})`).join(v);
  }
  return out.replace(/(^|[^\d.])0\.(\d)/g, '$1.$2');
}

const DOCK = (mode) => `body[data-agent="Claude Code"] #dock:has(> #composer #mode option[value="${mode}"]:checked) > .trust-line`;
const BOX = (mode) => `body:not([data-agent="Codex"]) #composer:has(#mode ${mode})`;
const ACCEPT = ':is(option[value="acceptEdits"], option[value="build:auto"]):checked';
const PLAN = 'option[value="plan"]:checked';
const BYPASS = ':is(option[value="bypassPermissions"], option[value="build:bypass"]):checked';

test("the line's edge takes its mode's colours: at rest the line's own at-rest colour, with the focus in the box its mode's", () => {
  const line = only(LINE, 'body:not([data-agent="Codex"]) #dock > .trust-line');
  assert.equal(value(line, 'border'), '1px solid var(--cc-trust-at-rest, var(--at-hairline-strong))', 'the strong hairline unless the mode gives another');
  const lit = only(LINE, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within) > .trust-line');
  assert.equal(value(lit, 'border-color'), 'var(--cc-trust-mode, var(--cc-edge))', "Claude's orange unless the mode gives another");
  /* The box's edges, which the line's follow. */
  assert.equal(value(only(PAGE, '#composer'), 'border'), '1px solid var(--box-at-rest, var(--at-hairline-strong))');
  assert.equal(value(only(PAGE, '#composer'), '--box-mode'), 'var(--cc-edge, var(--at-accent))');
});

test("the mode's rules give only the line's own colours, so that the focus and high contrast rules keep their order", () => {
  for (const mode of ['acceptEdits', 'plan', 'bypassPermissions']) {
    const decls = only(LINE, DOCK(mode));
    const names = [...decls.matchAll(/(?:^|;|\n)\s*([\w-]+)\s*:/g)].map((m) => m[1]);
    assert.ok(names.length > 0 && names.every((n) => /^--cc-trust-(mode|at-rest)$/.test(n)), `${mode}: only --cc-trust-mode and --cc-trust-at-rest, got ${names}`);
  }
  /* A high contrast theme gives the line the warning colour after these, at rest and with the focus in the box. */
  const hc = LINE.indexOf('body.vscode-high-contrast:not([data-agent="Codex"]) #dock > .trust-line,\nbody.vscode-high-contrast:not([data-agent="Codex"]) #dock:has(> #composer:focus-within) > .trust-line {');
  assert.ok(hc > LINE.indexOf(DOCK('bypassPermissions')), 'the high contrast rule comes after the modes');
  assert.match(LINE.slice(hc, LINE.indexOf('}', hc)), /border-color: var\(--cc-warning-mark\);/);
});

test('only a Claude Code page has them: an OpenCode page and a Codex page keep their lines as they were', () => {
  for (const [sel, decls] of rules(LINE)) {
    if (!/#mode/.test(sel) && !/(?:^|;|\n)\s*--cc-trust-(?:mode|at-rest)\s*:/.test(decls)) continue;
    assert.ok(sel.startsWith('body[data-agent="Claude Code"] '), `${sel} is for a Claude Code page only`);
  }
  assert.equal(rules(LINE).filter(([s]) => /#mode/.test(s)).length, 3, 'one rule for each of the three modes with colours of their own');
  assert.doesNotMatch(LINE, /build:(auto|bypass)/, "OpenCode's modes are not the line's");
});

test("each mode's colour is the box's: the same colour of the text, accent and error red, mixed the same way", () => {
  const accept = only(LINE, DOCK('acceptEdits'));
  assert.equal(value(accept, '--cc-trust-mode'), value(only(PAGE, BOX(ACCEPT)), '--box-mode'), 'edits accepted: the text colour');
  const plan = only(LINE, DOCK('plan'));
  const boxPlan = only(PAGE, BOX(PLAN));
  assert.equal(value(plan, '--cc-trust-mode'), value(boxPlan, '--box-mode'), "plan mode: the theme's accent");
  assert.equal(value(plan, '--cc-trust-at-rest'), value(boxPlan, '--box-at-rest').replace('var(--box-mode)', 'var(--cc-trust-mode)').replace('var(--box-raised)', 'var(--at-raised)'),
    'plan mode at rest: 30% of the accent into the raised surface');
  const bypass = only(LINE, DOCK('bypassPermissions'));
  assert.equal(value(bypass, '--cc-trust-mode'), value(only(PAGE, BOX(BYPASS)), '--box-mode').replace('var(--box-error)', 'var(--cc-error-mark)'),
    'permissions bypassed: the error red leaning to orange pulled back to red');
});

test("the page's raised surface is the box's ground, in a dark and a light theme", () => {
  const roots = rules(PAGE).filter(([s]) => s === ':root').map(([, d]) => d).join(';\n');
  assert.equal(value(roots, '--at-bg'), 'var(--page-bg)', "the page's ground is the one the box works its own out from");
  const names = { '--at-bg': 'var(--page-bg)' };
  assert.equal(expand(value(roots, '--at-raised'), names), expand(value(only(PAGE, '#composer'), '--box-raised'), names), 'dark');
  const light = rules(PAGE).filter(([s]) => s === 'body.vscode-light').map(([, d]) => d).join(';\n');
  assert.equal(expand(value(light, '--at-raised'), names), expand(value(only(PAGE, 'body.vscode-light #composer'), '--box-raised'), names), 'light');
});

test("the page's error mark is the box's red, in a dark and a light theme", () => {
  const all = (css, sel) => rules(css).filter(([s]) => s === sel).map(([, d]) => d).join(';\n');
  const base = value(all(INK, 'body:not([data-agent="Codex"])'), '--cc-error');
  const dark = value(all(INK, 'body.vscode-dark:not([data-agent="Codex"])'), '--cc-error');
  const markDark = value(all(LOOK, 'body.vscode-dark:not([data-agent="Codex"])'), '--cc-error-mark');
  const markLight = value(all(LOOK, 'body.vscode-light:not([data-agent="Codex"])'), '--cc-error-mark');
  assert.ok(base && dark && markDark && markLight, 'the page\'s error colour and mark');
  assert.equal(expand(markDark, { '--cc-error': dark }), expand(value(only(PAGE, 'body.vscode-dark #composer'), '--box-error'), {}), 'dark');
  assert.equal(expand(markLight, { '--cc-error': base }), expand(value(only(PAGE, 'body.vscode-light #composer'), '--box-error'), {}), 'light');
});
