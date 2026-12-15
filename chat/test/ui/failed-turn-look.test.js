// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code or OpenCode page tells of a turn that failed, as the Claude Code panel's new look does:
 * the agent's program quitting is a red box over the log with Details and Show logs, gone with the next message; any
 * other error is a row with a red dot, its time, its first words in red, Copy and the way on (Switch model, Try again);
 * neither turn has figures. A click on the log's empty room puts the focus back in the message box. A Codex page keeps
 * its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

function failedTurn(error, engine) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'Say hi.', at: 1 }, 1);
  return vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 2 }, 2);
}

test("an error's first words are the ones the panel colours, the rest follow", () => {
  assert.deepEqual(P.errorHead('API Error (us.anthropic.claude-x): 400 The provided model identifier is invalid.'),
    { head: 'API Error', rest: ' (us.anthropic.claude-x): 400 The provided model identifier is invalid.' });
  assert.deepEqual(P.errorHead('API Error: 529 Overloaded'), { head: 'API Error: 529', rest: ' Overloaded' });
  assert.deepEqual(P.errorHead('Model unavailable: Overloaded'), { head: 'Model unavailable', rest: ': Overloaded' }, "OpenCode's label");
  assert.deepEqual(P.errorHead('The turn failed.'), { head: 'The turn failed', rest: '.' });
  assert.deepEqual(P.errorHead('(no words first) here'), { head: '', rest: '(no words first) here' });
  assert.deepEqual(P.errorHead(null), { head: '', rest: '' });
});

test('the way on from an error is Switch model for a model the provider does not serve, Try again for one that may pass', () => {
  assert.deepEqual(P.errorWays({ cause: 'badRequest', text: 'API Error (m): 400 The provided model identifier is invalid.' }), ['model']);
  assert.deepEqual(P.errorWays({ cause: 'modelNotEnabled', text: 'Model not enabled: x' }), ['model']);
  assert.deepEqual(P.errorWays({ cause: 'unavailable', text: 'API Error: 500 Internal server error' }), ['again']);
  assert.deepEqual(P.errorWays({ cause: 'unavailable', text: 'x', errorKind: 'serverBusy' }), ['again']);
  assert.deepEqual(P.errorWays({ cause: 'auth', text: 'API Error: 401' }), [], 'signing in is not a way on from here');
  assert.deepEqual(P.errorWays({ cause: 'badRequest', text: 'API Error: 400 max_tokens too large' }), []);
  assert.deepEqual(P.errorWays(null), []);
});

test("a failed turn's notice names the error's kind on a Claude Code or OpenCode page, and not on a Codex page", () => {
  const notice = (s) => s.items.find((it) => it.kind === 'notice');
  assert.equal(notice(failedTurn({ kind: 'badRequest', message: 'API Error (m): 400 bad' }, 'claude')).cause, 'badRequest');
  assert.equal(notice(failedTurn({ kind: 'unavailable', message: 'Overloaded' }, 'opencode')).cause, 'unavailable');
  assert.equal('cause' in notice(failedTurn({ kind: 'badRequest', message: 'bad' }, 'codex')), false);
  assert.equal(notice(failedTurn({ kind: 'badRequest', message: 'API Error (m): 400 bad' }, 'claude')).text, 'API Error (m): 400 bad', 'its words come from the error alone');
});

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

test('another error is a row with a red dot, its time, the error and the ways on; a Codex page keeps its own', () => {
  assert.match(PAGE, /entry\.el\.className = `notice level-\$\{item\.level \|\| 'info'\}`;\n\s*if \(NEW_LOOK && item\.turnError === true && item\.system !== true\) fillTurnError\(entry, item\);\n\s*else fillNotice\(entry, item\);/);
  const fill = body('fillTurnError');
  assert.match(fill, /entry\.el\.classList\.add\('turn-error', 'tl', 'state-error'\);\n\s*stampIn\(entry\.fail\.time, item\);/, 'a red dot, the time and the delay');
  assert.match(fill, /const said = P\.errorHead\(item\.text\);\n\s*put\(entry\.fail\.lead, said\.head\);\n\s*put\(entry\.fail\.rest, said\.rest\);/);
  assert.match(fill, /const copy = actButton\('error-copy', 'copy', 'Copy error'\);/);
  assert.match(fill, /const model = way\('error-model', 'Switch model', \(\) => \{ if \(modelMenu\.hidden\) openModels\(\); \}\);/, 'Switch model opens the model list');
  assert.match(fill, /if \(asked && \(!head \|\| head\.status === 'idle'\)\) api\.postMessage\(\{ type: 'send', text: asked \}\);/, 'Try again sends the message again while idle');
  assert.match(fill, /entry\.fail\.model\.hidden = !ways\.includes\('model'\) \|\| modelSel\.hidden;\n\s*entry\.fail\.again\.hidden = !ways\.includes\('again'\) \|\|/);
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) \.notice\.level-error\.turn-error\.tl \{[\s\S]*?background: none;\n\s*border: none;/);
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) \.notice\.level-error\.turn-error\.tl > \.meta \{\n\s*display: block;/);
  assert.match(CSS, /\.turn-error \.error-head \{\n\s*color: var\(--vscode-errorForeground\);/);
});

test('a turn that failed or was stopped has no figures on a Claude Code or OpenCode page, and no line under a reply it cut short', () => {
  assert.match(PAGE, /const unfigured = \(item\) => NEW_LOOK && \(item\.reason === 'error' \|\| item\.reason === 'aborted'\);/);
  const place = body('placeFigures');
  assert.match(place, /const host = unfigured\(item\) \? null : figuresHost\(item\);/);
  assert.match(place, /\n\s*if \(unfigured\(item\)\) entry\.row\.classList\.add\('quiet'\);/);
});

test("a click on the log's empty room puts the focus in the message box, and not one on words, controls or rows that open", () => {
  const m = /log\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n  \}\);/.exec(PAGE.slice(PAGE.indexOf('const LOG_CONTROLS')));
  assert.ok(m, 'the handler');
  const h = m[1];
  assert.match(h, /if \(!NEW_LOOK \|\| e\.button !== 0 \|\| e\.detail > 1 \|\| e\.defaultPrevented \|\| form\.inert \|\| input\.disabled\) return;/, 'not on a Codex page, a double click, or a read-only page');
  assert.match(h, /if \(!t \|\| t\.nodeType !== 1 \|\| t\.closest\(LOG_CONTROLS\)\) return;/);
  assert.match(h, /if \(sel && !sel\.isCollapsed && String\(sel\)\.trim\(\)\) return;/, 'a selection stays');
  assert.match(h, /if \(cursor !== 'auto' && cursor !== 'default'\) return;/, 'a row that opens shows the pointer');
  assert.match(h, /if \(onWords\(e\.clientX, e\.clientY\)\) return;\n\s*input\.focus\(\{ preventScroll: true \}\);/);
  for (const sel of ['a', 'button', 'summary', 'img', 'pre', 'code', '[role="button"]']) assert.ok(PAGE.includes(`const LOG_CONTROLS = '`) && new RegExp(`const LOG_CONTROLS = '[^']*${sel.replace(/[[\]]/g, '\\$&')}`).test(PAGE), sel);
  /* The rows that open on a click show the pointer, so the cursor test keeps them. */
  for (const rule of [/\.tool-head \{[^}]*cursor: pointer;/, /details\.reasoning > summary \{[^}]*cursor: pointer;/, /body:not\(\[data-agent="Codex"\]\) \.compaction\.has-summary > \.compaction-line \{[^}]*cursor: pointer;/]) assert.match(CSS, rule);
});
