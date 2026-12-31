// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of a Codex page's request card and call rows that match the other pages, which follow the Claude Code panel's
 * new look:
 *
 *   - these reach every page: a request card's command box and the words under its question (claude-look.css), its
 *     command in lines, words and steps (command-lines.css, chat.js CommandLines.fill), the box's scrollbar and the row
 *     under it (claude-command-cap.css, chat.js ClaudeCommandCap.paint), and the boxes of odd characters in the command
 *     with the words on them (command-odd.css, which gives the card on a Codex page its tokens);
 *   - these reach a Codex page too: a failed command's output a line at a time (chat.js ClaudeShellFailure.paint,
 *     claude-call-marks.css), the words at the end of a row that open something, a file's link in a dark theme, the
 *     space after a shell call's name and the words under a long output (claude-call-marks.css). A Codex page's rows
 *     compute the link colour with the lift claude-look.css computes, as they have no --cc-lift of their own.
 *
 * A rule for every page selects `[data-agent]`, of the same weight as `[data-look="panel"]`, so the Claude Code
 * and OpenCode pages match each rule as strongly; a Codex page's own selectors are separate items of a selector list.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const NOT_CODEX = '[data-look="panel"]';

/* Every style rule of a sheet, including those inside @media and @container, as its selectors and declarations. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(body);
      else out.push({ sels: head.split(/,\s*(?![^()]*\))/).map((x) => x.replace(/\s+/g, ' ').trim()), body });
      i = j;
    }
  };
  walk(text);
  return out;
}
const decl = (body, prop) => {
  const m = new RegExp('(?:^|;)\\s*' + prop.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+)').exec(body);
  return m ? m[1].trim() : null;
};
const ruleOf = (css, sel) => rules(css).find((r) => r.sels.includes(sel));

test('every rule of command-lines.css and claude-command-cap.css reaches a Codex page\'s request card', () => {
  for (const sheet of ['command-lines.css', 'claude-command-cap.css']) {
    const css = read(sheet);
    const left = rules(css).flatMap((r) => r.sels).filter((s) => s.includes(NOT_CODEX));
    assert.deepEqual(left, [], `${sheet} leaves no rule out of a Codex page`);
    for (const r of rules(css)) for (const s of r.sels.filter((x) => x.startsWith('body'))) assert.match(s, /^body(\.[\w-]+)*\[data-agent\]( |$)/, `${sheet}: ${s}`);
  }
  /* The box's lines, its "$" and the hooked-arrow sign, which the row under the box uses too. */
  const lines = read('command-lines.css');
  assert.ok(ruleOf(lines, 'body[data-agent]') && decl(ruleOf(lines, 'body[data-agent]').body, '--cc-goes-on-sign'), 'the sign on every page');
  assert.equal(decl(ruleOf(lines, 'body[data-agent] .permission:not(.settled) .perm-what.mono::before').body, 'content'), "'$' / ''");
  assert.equal(decl(ruleOf(lines, 'body[data-agent] .permission:not(.settled) .perm-what.mono > .cmd-line').body, 'padding-left'), '2ch');
  const cap = read('claude-command-cap.css');
  assert.ok(ruleOf(cap, 'body[data-agent] .permission:not(.settled):not(.folded) > .cmd-row'), 'the row under the box');
  assert.ok(ruleOf(cap, 'body[data-agent] .permission:not(.settled) > .perm-what.mono::-webkit-scrollbar'), 'the box\'s scrollbar');
});

test('the command box and the words under the question in claude-look.css reach a Codex page, in a high contrast theme too', () => {
  const look = read('claude-look.css');
  const box = ruleOf(look, 'body[data-agent] .permission:not(.settled) .perm-what.mono');
  assert.ok(box, 'the box on every page');
  assert.deepEqual([decl(box.body, 'padding'), decl(box.body, 'border-radius'), decl(box.body, 'background'), decl(box.body, 'scrollbar-gutter')],
    ['5px 0 5px 8px', '8px', 'var(--cc-card-well)', 'stable']);
  assert.equal(decl(ruleOf(look, 'body[data-agent] .permission:not(.settled) .perm-desc').body, 'color'), 'var(--cc-quiet)');
  assert.equal(decl(ruleOf(look, 'body[data-agent] .permission:not(.settled) .perm-what.mono ~ .perm-desc').body, 'min-height'), '1.5em');
  const hc = ruleOf(look, 'body.vscode-high-contrast[data-look="codex"] .permission:not(.settled) .perm-what.mono');
  assert.ok(hc && hc.sels.includes('body.vscode-high-contrast[data-look="panel"] .permission:not(.settled) :is(.perm-what.mono, .perm-deny-row)'),
    'the box\'s contrast edge, a new item before the other pages\' item');
  assert.equal(decl(hc.body, 'border-color'), 'var(--vscode-contrastBorder)');
  /* A Codex page's card gets the tokens the box uses. */
  const tokens = rules(look).find((r) => r.sels.includes('body[data-look="codex"] .permission') && decl(r.body, '--cc-card-well'));
  assert.ok(tokens, 'the --cc-card-well token on a Codex page\'s card');
  /* A Codex page has no command box rule of its own that would override the shared one. */
  assert.ok(!/\.perm-what/.test(read('codex-timeline.css')));
});

test('the odd characters of a Codex page\'s command are boxed, and the words on them shown to a screen reader, as on the other pages', () => {
  const odd = read('command-odd.css');
  for (const s of ['body[data-agent] .permission:not(.settled) .perm-what.mono .cmd-odd',
    'body[data-agent] .permission:not(.settled):not(.folded) > .cmd-caution:has(+ .perm-what.mono:not([hidden]))',
    'body.vscode-using-screen-reader[data-agent] .permission:not(.settled):not(.folded) > .cmd-caution:has(+ .perm-what.mono:not([hidden]))']) {
    assert.ok(ruleOf(odd, s), s);
  }
  const first = ruleOf(odd, 'body[data-look="codex"] .permission');
  assert.ok(first && first.sels.includes('body[data-look="panel"]') && decl(first.body, '--cc-odd-character-border'));
  for (const theme of ['vscode-light', 'vscode-high-contrast', 'vscode-high-contrast-light']) {
    const r = ruleOf(odd, `body.${theme}[data-look="codex"] .permission`);
    assert.ok(r && r.sels.includes(`body.${theme}[data-look="panel"]`), theme);
  }
});

test('chat.js fills a command\'s lines, caps its box and draws a failed command\'s output a line at a time on every page', () => {
  const js = chatText.script();
  assert.match(js, /else if \(lines\.mono && window\.CommandLines\) window\.CommandLines\.fill\(entry\.what, AGENT !== 'Claude Code' && window\.CommandOdd \? window\.CommandOdd\.visible\(inFolder\(lines\.what\)\) : inFolder\(lines\.what\)\);/);
  assert.match(js, /\n\s*if \(window\.ClaudeCommandCap\) window\.ClaudeCommandCap\.paint\(entry\.el, entry\.what, document\);/);
  /* ClaudeFailedOut (FO) draws it on the other pages, and is null on a Codex page. */
  assert.match(js, /if \(!OL && !FO && shell && it\.state === 'error' && !ended && !fold && !\(CL && CL\.blockOf\(it\)\) && window\.ClaudeShellFailure\) window\.ClaudeShellFailure\.paint\(entry, result\);/);
  assert.doesNotMatch(js, /LOOK === 'panel' && window\.(CommandLines|ClaudeCommandCap|ClaudeShellFailure)\b/);
});

test('the rest of claude-call-marks.css reaches a Codex page, with the exit code\'s pill only in its shell call\'s row', () => {
  const css = read('claude-call-marks.css');
  for (const s of ['body[data-agent] .tool-out .fail-line', 'body[data-agent] .tool-out .fail-line.fail-last',
    'body[data-agent] .tool-head > .tool-state:is(.fetched-open, [data-opens])',
    'body.vscode-dark[data-agent] .tool-head .tool-summary.file-link',
    'body[data-agent] .tool.cc-shell > .tool-head .tool-summary:not(:empty)',
    'body[data-agent] .tool.cc-shell > .tool-head .tool-summary:not(:empty)::before',
    'body[data-agent] .out-foot', 'body[data-agent] .tool-out .out-fold', 'body[data-agent] .tool-out .out-fold > .out-open']) {
    assert.ok(ruleOf(css, s), s);
  }
  const left = rules(css).flatMap((r) => r.sels).filter((s) => s.includes(NOT_CODEX));
  /* Besides the exit code items, the --cm-link token sits on the other pages' row heads, where claude-page-inks.css
     has already lifted the link colour, and the other pages write a shell call's name and its summary as one run of
     text. */
  assert.deepEqual(left, ['body[data-look="panel"] .tool-head > .exit-code', 'body.vscode-light[data-look="panel"] .tool-head > .exit-code',
    'body.vscode-high-contrast[data-look="panel"] .tool-head > .exit-code', 'body.vscode-dark[data-look="panel"] .tool-head',
    'body[data-look="panel"] .tool.cc-shell > .tool-head > .tool-lead',
    'body[data-look="panel"] .tool.cc-shell > .tool-head > .tool-lead > :is(.tool-name, .tool-summary)',
    'body[data-look="panel"] .tool.cc-shell > .tool-head > .tool-lead > .tool-name',
    'body[data-look="panel"] .tool.cc-shell > .tool-head > .tool-lead > .tool-summary:not(:empty)',
    'body[data-look="panel"] .tool.cc-shell > .tool-head > .tool-lead > .tool-summary:not(:empty)::before'],
  'the other pages\' exit code items, their link token and their shell rows\' single run of text');
});

test('a Codex page\'s rows use the same link colour as the other pages, with the lift computed in place', () => {
  const css = read('claude-call-marks.css');
  /* The other pages' rows use the link colour that claude-page-inks.css lifts for their page (--cc-link). */
  assert.equal(decl(ruleOf(css, 'body.vscode-dark[data-look="panel"] .tool-head').body, '--cm-link'), 'var(--vscode-textLink-foreground)');
  const page = rules(read('claude-page-inks.css')).map((r) => decl(r.body, '--cc-link')).find(Boolean);
  assert.ok(page);
  const codex = ruleOf(css, 'body.vscode-dark[data-look="codex"] .tool-head');
  assert.ok(codex, 'the token on a Codex page\'s row heads');
  const lift = rules(read('claude-look.css')).map((r) => decl(r.body, '--cc-lift')).find(Boolean);
  assert.ok(lift);
  assert.equal(decl(codex.body, '--cm-link'), page.replace('var(--cc-lift)', lift));
});

test('in a dark theme a Codex page\'s command lines get the other pages\' lightness, and its other boxes do not', () => {
  const fill = rules(read('claude-card-fill.css')).find((r) => r.sels.includes('body.vscode-dark[data-look="codex"] .permission .perm-what.mono > .cmd-line'));
  assert.ok(fill, 'a new item for a Codex page\'s command lines');
  assert.ok(fill.sels.includes('body.vscode-dark[data-look="panel"] .permission .perm-what.mono > .cmd-line'), 'in the other pages\' rule');
  assert.ok(!fill.sels.some((x) => x.startsWith('body.vscode-dark[data-look="codex"]') && x.includes('perm-box-text')));
});
