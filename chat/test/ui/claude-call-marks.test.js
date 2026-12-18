// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Claude Code and OpenCode pages, call rows follow the official Claude Code panel's current design
 * (media/claude-call-marks.css, media/claude-shell-failure.js). The page shows a failed command's exit code in a
 * failure pill and gives the command box an edge in the error text colour in high contrast themes. It draws the failed
 * command's output as one span per line, with the last line in the error text colour. Clickable text has an underline
 * at 75% of the text colour. In dark themes, file links in call rows keep the page's link colour on hover. None of the
 * rules reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-call-marks.css').replace(/\/\*[\s\S]*?\*\//g, '');
const SF = require('../../media/claude-shell-failure.js');

/* The declarations of the rule whose selector list is exactly `selector`. */
function decl(selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(CSS))) {
    if (m[1].trim().replace(/\s+/g, ' ') !== selector) continue;
    const out = {};
    for (const part of m[2].split(';')) {
      const i = part.indexOf(':');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    return out;
  }
  return null;
}

test('the sheet loads after the sheets whose rules it replaces and whose inks it takes, the script after the edit failure one', () => {
  const at = pageAt('claude-call-marks.css');
  assert.ok(at > 0);
  for (const before of ['chat.css', 'claude-look.css', 'claude-row-look.css', 'claude-error-ink.css', 'claude-edit-failure.css']) {
    assert.ok(pageAt(before) >= 0 && pageAt(before) < at, before);
  }
  assert.ok(pageAt('claude-shell-failure.js') > pageAt('claude-edit-failure.js'));
});

test('the rules apply to a Codex page as to the others, except that the exit code rule applies only in a shell call\'s row and the link colour is worked out in its rows', () => {
  const heads = [...CSS.matchAll(/([^{}]+)\{/g)].map((m) => m[1]);
  for (const head of heads) for (const one of head.split(/,(?![^()]*\))/)) {
    assert.match(one.trim(), /^body[^ ]*(:not\(\[data-agent="Codex"\]\)|\[data-agent\] |\[data-agent="Codex"\] \.tool\.cc-shell > |\[data-agent="Codex"\] \.tool-head$)/, one);
  }
});

test("a failed command's exit code is the panel's failure pill", () => {
  const d = decl('body:not([data-agent="Codex"]) .tool-head > .exit-code, body[data-agent="Codex"] .tool.cc-shell > .tool-head > .exit-code');
  assert.equal(d['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(d['font-weight'], '500');
  assert.equal(d['border-radius'], '1em');
  assert.equal(d['padding'], '0 .5em');
  assert.equal(d['line-height'], 'normal');
  assert.equal(d['background'], 'color-mix(in srgb, var(--ef-error-mark) 24%, transparent)');
  assert.equal(d['color'], 'var(--ef-error-label)');
  assert.equal(decl('body.vscode-light:not([data-agent="Codex"]) .tool-head > .exit-code, body.vscode-light[data-agent="Codex"] .tool.cc-shell > .tool-head > .exit-code')['background'],
    'color-mix(in srgb, var(--ef-error-mark) 15%, transparent)');
  const hc = decl('body.vscode-high-contrast:not([data-agent="Codex"]) .tool-head > .exit-code, body.vscode-high-contrast[data-agent="Codex"] .tool.cc-shell > .tool-head > .exit-code');
  assert.equal(hc['background'], 'none');
  assert.equal(hc['outline-color'], 'var(--cc-error-text)');
  assert.equal(hc['color'], 'var(--cc-error-text)');
});

test("a failed command's box has the error text's edge in a high contrast theme", () => {
  assert.equal(decl('body.vscode-high-contrast[data-agent] .tool.cc-shell.state-error:not(:has(> .tool-head > .tool-state.declined))')['--cc-well-border'],
    'var(--cc-error-text)');
  assert.match(read('claude-row-look.css'), /\.tool\.cc-shell > \.tool-body \{\s*border: 1px solid var\(--cc-well-border\);/);
});

test("a failed command's lines wrap under themselves and its last one is in the error ink", () => {
  const line = decl('body[data-agent] .tool-out .fail-line');
  assert.equal(line['white-space'], 'pre-wrap');
  assert.equal(line['text-indent'], 'var(--hang, 2ch) hanging');
  assert.equal(decl('body[data-agent] .tool-out .fail-line.fail-last')['color'], 'var(--cc-error-text)');
});

test('the last line with words is the failing one, each line hung as a kept output line is', () => {
  const out = SF.shapes('Traceback (most recent call last):\n  File "<string>", line 1, in <module>\nModuleNotFoundError: No module named \'x\'\n\n');
  assert.deepEqual(out.map((s) => s.failing), [false, false, true, false]);
  assert.deepEqual(out.map((s) => s.hang), [2, 4, 2, 2]);
  assert.deepEqual(SF.shapes('').map((s) => s.failing), [false]);
});

test("the painter draws a span a line, the text unchanged, and once for the same text", () => {
  const made = [];
  const doc = { createElement: () => { const s = { classList: { contains: (c) => s.className.split(' ').includes(c) }, style: { setProperty(k, v) { s[k] = v; } } }; made.push(s); return s; } };
  const pre = { ownerDocument: doc, firstElementChild: null, replaceChildren(...kids) { this.kids = kids; this.firstElementChild = kids[0]; } };
  const entry = { outPre: pre };
  SF.paint(entry, 'a\n  b\nerr');
  assert.deepEqual(pre.kids.map((k) => k.textContent), ['a\n', '  b\n', 'err']);
  assert.deepEqual(pre.kids.map((k) => k.className), ['fail-line', 'fail-line', 'fail-line fail-last']);
  assert.equal(pre.kids[1]['--hang'], '4ch');
  const n = made.length;
  SF.paint(entry, 'a\n  b\nerr');
  assert.equal(made.length, n);
});

test("chat.js draws only a failed command's unfolded output a line at a time, on every page", () => {
  const js = read('chat.js');
  assert.match(js, /if \(!OL && !FO && shell && it\.state === 'error' && !ended && !fold && !\(CL && CL\.blockOf\(it\)\) && window\.ClaudeShellFailure\) window\.ClaudeShellFailure\.paint\(entry, result\);/,
    'on every page, where ClaudeFailedOut (claude-failed-out.test.js) does not draw it');
});

test('clickable text is underlined at 75% of its colour, in a high contrast theme too', () => {
  assert.equal(decl('body[data-agent] .tool-head > .tool-state:is(.fetched-open, [data-opens])')['text-decoration-color'],
    'color-mix(in srgb, currentColor 75%, transparent)');
  assert.equal(decl('body.vscode-high-contrast[data-agent] .tool-head > .tool-state:is(.fetched-open, [data-opens])'), null,
    'no high contrast rule undoes that');
});

test("in a dark theme a row's file link keeps the page's link colour on hover", () => {
  /* On a Claude Code or OpenCode page claude-page-inks.css already lightens the theme's link colour, so doing it here
     too would lighten it twice. That sheet does not apply to a Codex page, so a Codex page is lightened here. */
  assert.equal(decl('body.vscode-dark:not([data-agent="Codex"])'), null);
  assert.equal(decl('body.vscode-dark:not([data-agent="Codex"]) .tool-head')['--cm-link'], 'var(--vscode-textLink-foreground)');
  assert.match(decl('body.vscode-dark[data-agent="Codex"] .tool-head')['--cm-link'], /^rgb\(from color-mix\(in srgb, var\(--vscode-textLink-foreground\), oklch\(from var\(--at-bg\) 1 0 0 /);
  assert.equal(decl('body.vscode-dark[data-agent] .tool-head .tool-summary.file-link, body.vscode-dark[data-agent] .tool-head .tool-summary.file-link:hover')['color'],
    'var(--cm-link)');
});

test("a shell command of one line marks the rows it wraps onto with an arrow under its first word", () => {
  const pre = decl('body[data-agent] .tool.cc-shell .tool-in:not(.cmd-lines) pre');
  assert.equal(pre['padding-left'], 'calc(4px + 2ch)');
  assert.equal(pre['text-indent'], '-2ch');
  assert.equal(pre['position'], 'relative');
  const mark = decl('body[data-agent] .tool.cc-shell .tool-in.one-line pre::after');
  /* The mark sits level with its row, 2.25ch before the text; top is 1lh as the pre has no top padding here. */
  assert.equal(mark['top'], '1lh');
  assert.equal(mark['bottom'], '0');
  assert.equal(mark['left'], 'calc(4px - .25ch)');
  assert.equal(mark['width'], '1.5ch');
  assert.equal(mark['mask'], 'var(--wrap-mark) 0 0 / 100% 1lh repeat-y');
  assert.equal(mark['background'], 'var(--cc-control-border, var(--at-hairline-strong))');
  assert.match(read('chat.css'), /:root \{\s*--wrap-mark: url\("data:image\/svg\+xml,/);
  assert.match(read('chat.js'), /entry\.inBox\.classList\.toggle\('one-line', ccShell && !String\(shownInput\(entry, item\.input\) \|\| ''\)\.trimEnd\(\)\.includes\('\\n'\)\)/);
});

test("a shell call's name is followed by 3px and a space in the page's font", () => {
  assert.equal(decl('body[data-agent] .tool.cc-shell > .tool-head .tool-summary:not(:empty)')['margin-left'], '-3px');
  const sp = decl('body[data-agent] .tool.cc-shell > .tool-head .tool-summary:not(:empty)::before');
  assert.equal(sp['content'], '" "');
  assert.equal(sp['white-space'], 'pre');
  assert.equal(sp['font-family'], 'var(--at-page-font)', "the page's font: the chat's on a Claude Code or OpenCode page");
  /* The row's gap the 3px is taken from. */
  assert.match(read('chat.css'), /\.tool-head \{\s*display: flex;\s*align-items: baseline;\s*gap: 6px;/);
});

test('under a narrow box the count and Open in editor keep their words on a line, Open in editor wrapping to the right', () => {
  assert.equal(decl('body[data-agent] .out-foot')['flex-wrap'], 'wrap');
  assert.equal(decl('body[data-agent] .out-foot > :is(.out-more, .out-open), body[data-agent] .tool-out .out-fold > :is(.out-more, .out-open)')['white-space'], 'nowrap');
  assert.equal(decl('body[data-agent] .tool-out .out-fold')['flex-wrap'], 'wrap');
  assert.equal(decl('body[data-agent] .tool-out .out-fold > .out-open')['margin-left'], 'auto');
  assert.match(read('chat.css'), /\.out-open \{\s*margin: 0 4px 0 auto;/);
});
