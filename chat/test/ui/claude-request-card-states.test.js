// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's stop button, stopped calls, plan bar, compaction line and background pill as the Claude Code
   panel's new look draws them: the stop button stays clay in a high contrast theme, a turn whose last call you stopped
   has no Interrupted row under it, the plan bar sits on the menu background with 8px corners, a compaction draws no
   line while it runs and waves on either side of its words once done, and the pill has no fill with a three-dot mark. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const BAR = fs.readFileSync(path.join(ROOT, 'media', 'plan-bar.js'), 'utf8');

const rule = (selector) => {
  const at = CSS.indexOf(`${selector} {\n`);
  assert.ok(at >= 0, `rule ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at) + 1);
};

test('in a high contrast theme the stop button of a Claude Code page is clay with an ivory mark', () => {
  const r = rule('body.vscode-high-contrast[data-agent="Claude Code"] #stop');
  assert.equal(resolve((/--cc-clay: ([^;]+);/.exec(r) || [])[1]), colour('claude-code', 'deep'));
  assert.match(r, /background: var\(--cc-clay\);/);
  assert.match(r, /border-color: var\(--cc-clay\);/);
  assert.match(r, /color: #faf9f5;/);
});

test('a turn whose last row is a call you stopped has no Interrupted row, on a Claude Code page only, unless Focus view folds that row', () => {
  assert.match(PAGE, /if \(item\.reason !== 'aborted' \|\| stoppedCallEnds\(item\.turn\)\) \{/);
  assert.match(PAGE, /function stoppedCallEnds\(turn\) \{\n\s*const ends = hook\('stoppedLastCall'\);\n\s*return !!ends && ends\(turn\) && !focusFolds\(turn\);/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('stoppedLastCall'), null, 'a Claude Code page alone');
  const at = PAGE.indexOf('function stoppedLastCall(turn) {');
  assert.ok(at >= 0);
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(body, /last\.item\.kind === 'permission' && last\.item\.toolItem\) last = nodes\.get\(last\.item\.toolItem\);/, 'a request stands for its call');
  assert.match(body, /last\.item\.kind !== 'tool'/, 'any call: Edit, Write, Bash');
  assert.match(body, /o\.label === 'Stopped' \|\| o\.label === 'Interrupted'/);
  assert.doesNotMatch(body, /Declined/, 'a declined call keeps the Interrupted row');
});

test('the plan bar of a Claude Code, OpenCode or Antigravity page is on the menu background with 8px corners; Codex keeps its look', () => {
  assert.match(BAR, /'body\[data-agent="Claude Code"\] \[' \+ MARK \+ '\],body\[data-agent="OpenCode"\] \[' \+ MARK \+ '\],body\[data-agent="Antigravity"\] \[' \+ MARK \+ '\]\{background:var\(--vscode-menu-background, var\(--vscode-input-background, #252526\)\);border-radius:8px\}'/);
  assert.match(BAR, /background:var\(--vscode-input-background, #252526\);'\n\s*\+ 'border:1px solid [^']*border-radius:6px;'/, 'the base rule, which Codex keeps');
});

test('while it compacts the new look draws no line; the working line says Compacting…', () => {
  assert.match(PAGE, /entry\.el\.hidden = NEW_LOOK && item\.status === 'running';/);
  assert.match(PAGE, /const lead = compacting \? 'Compacting…' :/);
});

test('a compaction line has wavy lines that give way under 26px, quiet 12/13 words, 34px in all', () => {
  assert.match(rule('body[data-look="panel"] .compaction'), /margin: 0;\n\s*padding: 8px 0;/);
  const line = rule('body[data-look="panel"] .compaction-line');
  assert.match(line, /margin: -4px 0;\n\s*padding: 4px 0;/);
  assert.match(line, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);\n\s*line-height: 18px;\n\s*color: var\(--at-ink-quiet\);/);
  assert.match(rule('body[data-look="panel"] .compaction-label'), /text-align: center;\n\s*text-wrap: balance;/);
  const wave = CSS.slice(CSS.indexOf('body[data-look="panel"] .compaction-line::before,\nbody[data-look="panel"] .compaction-line::after {'));
  assert.match(wave.slice(0, 900), /height: 7px;\n\s*border-top: none;\n\s*background-color: var\(--at-hairline-strong\);/);
  assert.match(wave.slice(0, 900), /clip-path: inset\(0 max\(12px, \(26px - 100%\) \* 99\) 0 0\);/);
  const after = CSS.slice(CSS.lastIndexOf('\nbody[data-look="panel"] .compaction-line::after {\n'));
  assert.match(after.slice(0, after.indexOf('}')), /clip-path: inset\(0 0 0 max\(8px, \(26px - 100%\) \* 99\)\);/);
  assert.match(rule('body[data-look="panel"] .compaction-summary .md'), /margin-left: 20px;\n\s*padding: 6px 0 6px 10px;\n\s*border-left: 1px solid var\(--rule\);/);
});

test('the background pill of a Claude Code or OpenCode page is framed as a button, 6px corners, 20px high, and on a Claude Code page has a green three-dot mark', () => {
  const pill = rule('body[data-look="panel"] #background.pill:not(.solo)');
  assert.match(pill, /box-sizing: border-box;\n\s*height: 20px;\n\s*line-height: 18px;\n\s*border: 1px solid transparent;\n\s*border-radius: 6px;\n\s*background: var\(--at-fill-control\);/);
  assert.match(rule('body.vscode-high-contrast[data-look="panel"] #background.pill:not(.solo)'), /border-color: var\(--vscode-contrastBorder\);/, 'its edge drawn in a high contrast theme, which fills nothing');
  assert.match(rule('body[data-agent="Claude Code"] #background.pill'), /color: var\(--vscode-foreground\);/);
  const dot = rule('body[data-agent="Claude Code"] #background[data-dot="working"] > summary::before');
  assert.match(dot, /width: 10px;\n\s*height: 10px;/);
  assert.match(dot, /background: #22c55e;/);
  assert.match(dot, /\n\s*mask: url\("data:image\/svg\+xml,[^"]*circle[^"]*circle[^"]*circle/);
});
