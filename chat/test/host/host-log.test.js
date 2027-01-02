// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the conversation host's log as Show Logs takes it into the chat pages' log (src/host/host-log.js): the last
 * lines the first time, then only what came since, a file begun again from its start, and nothing without a file.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHostLog, FIRST_LINES, shownLine } = require('../../src/host/host-log');

test('the last lines the first time, then what came since, and a file begun again from its start', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-log-'));
  const file = path.join(dir, 'host.log');
  try {
    const log = createHostLog({ file: () => file });
    assert.deepEqual(log.newLines(), [], 'no file yet');
    fs.writeFileSync(file, Array.from({ length: FIRST_LINES + 5 }, (_, i) => `line ${i}`).join('\n') + '\n');
    const first = log.newLines();
    assert.deepEqual([first.length, first[0], first[first.length - 1]], [FIRST_LINES, 'line 5', `line ${FIRST_LINES + 4}`]);
    assert.deepEqual(log.newLines(), [], 'nothing new');
    fs.appendFileSync(file, 'claude (pid 7) stderr: Error: no such model\nnext\n');
    assert.deepEqual(log.newLines(), ['claude (pid 7) stderr: Error: no such model', 'next']);
    fs.writeFileSync(file, 'begun again\n');
    assert.deepEqual(log.newLines(), ['begun again'], 'moved aside and begun again: read from its start');
    assert.equal(log.file(), file);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a line of the host\'s log keeps one time in the chat pages\' log: its own, in this machine\'s time, after the host\'s process', () => {
  const at = '2026-12-20T02:31:05.042Z';
  const d = new Date(at);
  const pad = (n, k = 2) => String(n).padStart(k, '0');
  const local = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  assert.equal(shownLine(`${at} [4242] listing Codex models failed`), `  host 4242 at ${local}: listing Codex models failed`);
  assert.equal(shownLine('  at Object.<anonymous> (x.js:1:1)'), '    at Object.<anonymous> (x.js:1:1)', 'a line the host wrote without its time, as the rest of a long entry, as it is');
  const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(INDEX, /for \(const l of lines\) channel\.appendLine\(hostLog\.shownLine\(l\)\);/);
});

test('Show Logs takes the host\'s log into the chat pages\' log before it shows it, where the window uses the host', () => {
  const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.showLogs`, \(\) => \{ showHostLog\(\); channel\.show\(true\); return true; \}\)/);
  assert.match(INDEX, /if \(!backend \|\| !backend\.usesHost\) return;/);
  assert.match(INDEX, /channel\.appendLine\(`The conversation host's log \(\$\{hostLog\.file\(\)\}\), since it was last shown here, each line with the time the host wrote it:`\);/);
});
