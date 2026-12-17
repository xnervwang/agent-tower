// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Details in the box over the log of a Claude Code page once the program stopped unexpectedly
 * (chat/src/ui/view-model.js exitOf, chat/media/chat.js applyExit), as the Claude Code panel's new look has it: Details
 * opens to the program's error output as the panel shows one, then on its own line the panel's first sentence for the
 * exit ("Error: Claude Code process exited with code 2.", "... terminated by signal SIGKILL."), and it is open from the
 * start when that output, without its DEBUG and VERBOSE log lines, has a letter. An OpenCode page keeps its engine's
 * words, folded.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

const DEBUG = '2026-12-17T10:00:00.000Z [DEBUG] Reading settings\n';
const exited = (stderr, more = {}) => ({ kind: 'exited', message: stderr || 'Claude Code exited with code 2.', exitCode: 2, ...(stderr ? { stderr } : {}), ...more });

test('words of its own in the error output: Details open, the output and then the panel\'s first sentence', () => {
  assert.deepEqual(vm.exitOf(exited('Error: The program failed on purpose.\n'), 'claude'),
    { by: 'exit code 2', details: 'Error: The program failed on purpose.\nError: Claude Code process exited with code 2.', open: true });
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'Error: boom', signal: 'SIGKILL', stderr: 'Error: boom' }, 'claude'),
    { by: 'SIGKILL', details: 'Error: boom\nError: Claude Code process terminated by signal SIGKILL.', open: true }, 'a signal');
  assert.equal(vm.exitOf(exited('Fehler: Die Datei fehlt.', { exitCode: 3 }), 'claude').open, true, 'a letter of any script counts');
});

test('the output in Details is the panel\'s: log lines out, ERROR and WARN ones at its end, a stack line keeps its indent', () => {
  const d = (s) => vm.exitOf(exited(s), 'claude').details;
  assert.equal(d(`${DEBUG}Error: The program failed on purpose.\n    at fail (wrapper.js:1:1)\n`),
    'Error: The program failed on purpose.\n    at fail (wrapper.js:1:1)\nError: Claude Code process exited with code 2.');
  assert.equal(d(`${DEBUG}2026-12-17T10:00:01.000Z [WARN] channel error\nError: The program failed on purpose.`),
    'Error: The program failed on purpose.\n2026-12-17T10:00:01.000Z [WARN] channel error\nError: Claude Code process exited with code 2.');
  assert.equal(d('Error: one\r\n====\r\nError: two\r\n'), 'Error: one\nError: two\nError: Claude Code process exited with code 2.');
  assert.equal(d('   Error: alone   '), 'Error: alone\nError: Claude Code process exited with code 2.', 'a line alone is trimmed');
});

test('an output with no words of its own: Details folded, the whole output and then the sentence', () => {
  const x = (s, more) => vm.exitOf(exited(s, more), 'claude');
  assert.deepEqual(x('12345 67890\n'), { by: 'exit code 2', details: '12345 67890\nError: Claude Code process exited with code 2.' });
  assert.deepEqual(x(`${DEBUG}${DEBUG}`, { exitCode: 3 }),
    { by: 'exit code 3', details: `${DEBUG}${DEBUG}Error: Claude Code process exited with code 3.` }, 'DEBUG log lines only');
  assert.equal(x(`${DEBUG}2026-12-17T10:00:00.000Z [VERBOSE] more\n`).open, undefined, 'VERBOSE ones too');
  assert.equal(x(`${DEBUG}2026-12-17T10:00:00.000Z [INFO] Loaded the settings\n`).open, true, 'a log line of another level may say why');
  assert.equal(x('Error: boom', { exitCode: 1 }).failed, true, 'exit code 1 with words is the ordinary error instead');
});

test('no error output: Details folded, the panel\'s sentence alone', () => {
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'Claude Code exited on SIGKILL.' }, 'claude'),
    { by: 'SIGKILL', details: 'Error: Claude Code process terminated by signal SIGKILL.' });
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'Claude Code exited with code 137.' }, 'claude'),
    { by: 'exit code 137', details: 'Error: Claude Code process exited with code 137.' });
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'The program went away.' }, 'claude'), { by: '', details: 'The program went away.' },
    'what ended it not known: the engine\'s words');
});

test('an output that lost its start: its cut first line does not count, and Details opens at its end', () => {
  const cut = `${'y'.repeat(1990)} partial words\n`;
  const folded = vm.exitOf(exited(`${cut}${DEBUG}12345 67890\n`), 'claude');
  assert.equal(folded.open, undefined);
  assert.equal(folded.end, true);
  assert.ok(folded.details.endsWith('\n12345 67890\nError: Claude Code process exited with code 2.'));
  const open = vm.exitOf(exited(`${'y'.repeat(2100)} partial words\nError: the cause\n`), 'claude');
  assert.equal(open.open, true);
  assert.equal(open.end, true);
  assert.equal(vm.exitOf(exited(`${cut}${DEBUG}Error: the cause\n`), 'claude').end, undefined,
    'the cut line before its first log line is left out, so it no longer opens at its end');
});

test('an OpenCode page keeps its engine\'s words, folded', () => {
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'OpenCode exited (SIGKILL)' }, 'opencode'), { by: 'SIGKILL', details: 'OpenCode exited (SIGKILL)' });
  assert.deepEqual(vm.exitOf({ kind: 'exited', message: 'Error: boom', exitCode: 2, stderr: 'Error: boom' }, 'opencode'), { by: 'exit code 2', details: 'Error: boom' });
});

test('the page opens Details from the start by `open`, at its end by `end`, a line of it to a row', () => {
  const exit = body('applyExit');
  assert.match(exit, /const fresh = exitBox\.at !== x\.at;\n\s*if \(fresh\) \{\n\s*exitBox\.detail\.hidden = x\.open !== true;\n\s*exitBox\.fold\.setAttribute\('aria-expanded', x\.open === true \? 'true' : 'false'\);\n\s*\}/,
    'only for a new exit, so that a click on Details keeps');
  assert.match(exit, /\} else if \(exitBox\.output !== null \|\| exitBox\.details !== x\.details\) \{[\s\S]*?exitBox\.detail\.replaceChildren\(\.\.\.String\(x\.details \|\| ''\)\.split\('\\n'\)\.map\(\(line\) => el\('span', 'exit-line', line\)\)\);/);
  assert.match(exit, /exitBox\.end = x\.end === true;/);
  assert.match(exit, /if \(fresh && !failed && !exitBox\.detail\.hidden && exitBox\.end\) exitBox\.detail\.scrollTop = exitBox\.detail\.scrollHeight;\s*$/);
  assert.match(exit, /fold\.setAttribute\('aria-expanded', detail\.hidden \? 'false' : 'true'\);\n\s*if \(!detail\.hidden && exitBox && exitBox\.end\) detail\.scrollTop = detail\.scrollHeight;/);
});
