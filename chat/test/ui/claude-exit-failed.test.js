// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the box over the log of a Claude Code page once the program quit with exit code 1 having written words of
 * its own to its error output (chat/src/ui/view-model.js exitOf, chat/media/chat.js exitWords and applyExit): as the
 * Claude Code panel's new look tells of it, an ordinary error in that box, "Error: Claude Code process exited with code
 * 1." and under it the output open, the log lines, stack lines and rules of ==== left out, with no "stopped
 * unexpectedly", no "Send a message to continue this session." and no Details. Any other end keeps those.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, selector);
  return CSS.slice(at, CSS.indexOf('}', at));
};

const exited = (stderr, more = {}) => ({ kind: 'exited', message: stderr, exitCode: 1, stderr, ...more });

test('exit code 1 with words of its own in the error output is an ordinary error, its output as the panel shows it', () => {
  const x = vm.exitOf(exited('Error: The settings file could not be read.'), 'claude');
  assert.equal(x.failed, true);
  assert.equal(x.output, 'Error: The settings file could not be read.');
  assert.equal(x.by, 'exit code 1');
  assert.equal(x.details, 'Error: The settings file could not be read.');
  assert.equal(vm.exitOf(exited('Fehler: Die Datei fehlt.'), 'claude').failed, true, 'a letter of any script counts');
});

test('any other end of the program stopped unexpectedly', () => {
  const said = 'Error: The settings file could not be read.';
  assert.equal(vm.exitOf(exited(said, { exitCode: 2 }), 'claude').failed, undefined, 'another exit code');
  assert.equal(vm.exitOf({ kind: 'exited', message: said, signal: 'SIGKILL', stderr: said }, 'claude').failed, undefined, 'a signal');
  assert.equal(vm.exitOf({ kind: 'exited', message: 'Claude Code exited with code 1.' }, 'claude').failed, undefined, 'no error output');
  assert.equal(vm.exitOf(exited('12345 67890\n----'), 'claude').failed, undefined, 'an output with no letter');
  assert.equal(vm.exitOf(exited('2026-12-17T10:00:00.000Z [ERROR] Reading settings failed\n    at load (settings.js:12:3)'), 'claude').failed, undefined,
    'an output of log lines and stack lines only');
  assert.equal(vm.exitOf({ kind: 'exited', message: said, exitCode: 1 }, 'claude').failed, undefined, 'the message alone is not taken for the output');
  assert.equal(vm.exitOf(exited(said), 'codex'), null, "a Codex page keeps its own notice");
});

test('an output that lost its start does not count its first line, which is cut', () => {
  const long = `${'x'.repeat(1990)} partial words\n${'7'.repeat(60)}`;
  assert.ok(long.length >= 2040);
  assert.equal(vm.exitOf(exited(long), 'claude').failed, undefined);
  assert.equal(vm.exitOf(exited(`${long}\nError: then words`), 'claude').failed, true);
});

test('the output shown leaves out the log lines, keeps those of ERROR and WARN at its end, puts a panic first', () => {
  const out = (s) => vm.exitOf(exited(s), 'claude').output;
  assert.equal(out('2026-12-17T10:00:00.000Z [DEBUG] Reading settings\n    at load (settings.js:12:3)\nError: The settings file could not be read.'),
    'Error: The settings file could not be read.');
  assert.equal(out('2026-12-17T10:00:00.000Z [ERROR] Reading settings failed\nError: The settings file could not be read.'),
    'Error: The settings file could not be read.\n2026-12-17T10:00:00.000Z [ERROR] Reading settings failed');
  assert.equal(out('Error: first\n====\nError: second'), 'Error: first\nError: second', 'a rule of ==== is left out');
  assert.equal(out('Error: before\npanic: out of memory\nError: after'), 'panic: out of memory\nError: before\nError: after');
  assert.equal(out('Error: one\r\nError: two'), 'Error: one\nError: two', 'CRLF line ends as LF');
  assert.equal(out('    Error: one\n      at two'), 'Error: one\n  at two', 'the indent its lines share is taken off');
});

test('the page\'s state of such a turn is the box, and in the log no error row, only the grey line that ends the turn', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'Say hi.', at: 1 }, 1);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error: exited('Error: boom'), at: 2 }, 2);
  assert.equal(s.exited.failed, true);
  assert.equal(s.exited.output, 'Error: boom');
  assert.deepEqual(s.items.filter((it) => it.kind === 'notice').map((it) => [it.level, it.cut === true, it.text]),
    [['info', true, 'The Claude Code process exited with code 1 before it replied.']], 'the box\'s words for it, as nothing was replied');
  assert.equal(vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 3 }, 3).exited, null, 'the next turn takes it away');
});

test('the box says it in the panel\'s words: the exit, the output open under it, no next line and no Details', () => {
  assert.deepEqual(P.exitWords('Claude Code', { failed: true, output: 'Error: boom', by: 'exit code 1' }),
    { title: 'Error: Claude Code process exited with code 1.', next: '', fold: '', output: 'Error: boom',
      help: { words: 'Troubleshooting', href: 'https://code.claude.com/docs/en/vs-code#troubleshooting' } });
  assert.equal('output' in P.exitWords('Claude Code', { by: 'exit code 1' }), false, 'a program that stopped unexpectedly has no output shown');
  const exit = body('applyExit');
  assert.match(exit, /const failed = typeof said\.output === 'string';\n\s*exitBox\.box\.classList\.toggle\('exit-failed', failed\);\n\s*exitBox\.next\.hidden = failed;/);
  assert.match(exit, /if \(exitBox\.output !== said\.output\) exitBox\.detail\.replaceChildren\(\.\.\.said\.output\.split\('\\n'\)\.map\(\(line\) => el\('span', 'exit-line', line\)\)\);\n\s*exitBox\.detail\.hidden = false;/,
    'the output open, a line to a row, drawn again only when it changed');
  assert.match(exit, /exitBox\.fold\.hidden = failed \|\| !x\.details;/, 'no Details');
  assert.match(rule('.exit-failed .exit-detail'), /margin-top: 6px;/, '6px under the words, as the panel has it');
  const line = rule('.exit-line');
  assert.match(line, /display: block;/);
  assert.match(line, /padding-left: 2ch;\n\s*text-indent: -2ch;/, 'a long line goes on under its own start');
  assert.match(CSS, /\n@media \(min-height: 400px\) \{\n  \.exit-detail \{\n    margin-right: -20px;\n  \}\n\}\n/,
    'on a page at least 400px high the open output reaches under the column of ×, as the panel\'s does');
  assert.match(rule('body.vscode-dark .exit-detail'), /--at-well: rgb\(0 0 0 \/ 0\.24\);/, "a dark theme's well is the panel's for an error's output");
});
