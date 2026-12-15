// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code or OpenCode page tells of a turn whose program quit while it ran, as the Claude Code
 * panel's new look does: a red box over the log with Details and Show logs, gone with the next message, and no figures
 * for the turn, which a failed turn has none of. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

test('the box over the log once the program quit says so in the panel\'s words, naming the signal', () => {
  assert.deepEqual(P.exitWords('Claude Code', { by: 'SIGKILL' }),
    { title: 'Claude Code stopped unexpectedly.', next: 'Send a message to continue this session.', fold: 'Details · SIGKILL' });
  assert.equal(P.exitWords('OpenCode', { by: 'exit code 1' }).title, 'OpenCode stopped unexpectedly.', "OpenCode's page names OpenCode");
  assert.equal(P.exitWords('OpenCode', { by: 'exit code 1' }).fold, 'Details · exit code 1');
  assert.equal(P.exitWords('Claude Code', { by: '' }).fold, 'Details');
  const exit = body('applyExit');
  assert.match(exit, /const x = NEW_LOOK && exited && typeof exited === 'object' \? exited : null;/, 'a Claude Code or OpenCode page only');
  assert.match(exit, /if \(!x \|\| x\.at === exitClosed\) \{ if \(exitBox\) exitBox\.box\.hidden = true; return; \}/, 'gone with the next message, or once closed');
  assert.match(exit, /box\.append\(icon\('error'\), words, close\);\n\s*document\.body\.insertBefore\(box, \$\('middle'\)\);/, 'over the log');
  assert.match(exit, /words\.append\(title, next, fold, detail, acts\);/);
  assert.match(exit, /const logs = el\('button', 'exit-logs', 'Show logs'\);[\s\S]*?logs\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'showLogs' \}\)\);/);
  assert.match(exit, /fold\.addEventListener\('click', \(\) => \{\n\s*detail\.hidden = !detail\.hidden;/, 'Details opens to what the engine said');
  assert.match(exit, /close\.title = 'Dismiss error';[\s\S]*?exitClosed = exitBox\.at;\n\s*box\.hidden = true;/, '× closes it for that exit');
  assert.match(body('applyHead'), /\n\s*applyExit\(h\.exited\);\n/);
  assert.match(CSS, /\.exit-box \{[\s\S]*?background: color-mix\(in srgb, var\(--vscode-errorForeground\) 12%, var\(--page-bg\)\);\n\s*border: 1px solid color-mix\(in srgb, var\(--vscode-errorForeground\) 75%, var\(--page-bg\)\);\n\s*border-radius: 8px;/);
  assert.match(CSS, /\.exit-logs \{[\s\S]*?text-decoration: underline;/);
});

test('a turn that failed has no figures on a Claude Code or OpenCode page, and no line under a reply it cut short', () => {
  assert.match(PAGE, /const unfigured = \(item\) => NEW_LOOK && item\.reason === 'error';/);
  const place = body('placeFigures');
  assert.match(place, /const host = unfigured\(item\) \? null : figuresHost\(item\);/);
  assert.match(place, /\n\s*if \(unfigured\(item\)\) entry\.row\.classList\.add\('quiet'\);/);
});
