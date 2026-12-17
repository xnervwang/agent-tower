// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests lib/windows-text.js, which the Claude Code window steps claude-call-rows, claude-call-entries and
 * claude-diff-copy compare a Windows run's paths and copies through: the folder a program works in written with a
 * lower-case drive letter on Windows, as VS Code's Uri.fsPath writes it, and a copy's CRLF line ends taken as LF there
 * alone; elsewhere both as they are. And that those steps use it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { programFolder, asCopied, crlfOnly } = require('./lib/windows-text');

const lib = (name) => fs.readFileSync(path.join(__dirname, 'lib', `${name}.js`), 'utf8');

test('the folder a program works in: the drive letter in lower case on Windows, as Uri.fsPath writes it', () => {
  assert.equal(programFolder('C:\\a\\_temp\\agent-tower-chat-ui-AbC123\\ws', 'win32'), 'c:\\a\\_temp\\agent-tower-chat-ui-AbC123\\ws');
  assert.equal(programFolder('c:\\w\\ws', 'win32'), 'c:\\w\\ws');
  assert.equal(programFolder('\\\\server\\share\\ws', 'win32'), '\\\\server\\share\\ws', 'a share has no drive letter');
  assert.equal(programFolder('/tmp/C:/ws', 'linux'), '/tmp/C:/ws');
  assert.equal(programFolder('/Users/Dev/ws', 'darwin'), '/Users/Dev/ws', 'elsewhere as it is, case and all');
});

test('a copy\'s CRLF line ends are LF on Windows alone; elsewhere a CR stays', () => {
  assert.equal(asCopied('def scale(value):\r\n    factor = 4\r\n', 'win32'), 'def scale(value):\n    factor = 4\n');
  assert.equal(asCopied('a\r\nb', 'linux'), 'a\r\nb');
  assert.equal(asCopied('a\nb', 'darwin'), 'a\nb');
  assert.equal(asCopied(null, 'win32'), null, 'no copy');
});

test('a text whose line ends are CRLF alone', () => {
  assert.equal(crlfOnly('a\r\nb\r\n'), true);
  assert.equal(crlfOnly('one line'), true);
  assert.equal(crlfOnly('a\r\nb\nc'), false, 'a lone LF');
  assert.equal(crlfOnly('a\rb'), false, 'a lone CR');
  assert.equal(crlfOnly(null), false);
});

test('the steps compare a Windows run\'s paths and copies through it', () => {
  assert.match(lib('claude-call-rows'), /const at = \(rel\) => `\$\{programFolder\(folder\)\}\/\$\{rel\}`;/);
  assert.match(lib('claude-call-entries'), /const want = searches\(`\$\{programFolder\(folder\)\}\/\$\{ENTRIES\.folder\}`\);/);
  const copy = lib('claude-diff-copy');
  assert.match(copy, /if \(typeof got === 'string'\) raw\.push\(got\);\n\s*return asCopied\(got\);/);
  assert.match(copy, /check\(raw\.length > 0 && raw\.every\(\(v\) => \(windows \? crlfOnly\(v\) : !v\.includes\('\\r'\)\)\),/);
  /* The clipboard read back as cleared before each copy, so that an earlier copy's text is not taken for it. */
  assert.match(copy, /if \(!\(await until\(clear, 10000, 100\)\)\) return null;\n\s*await before\(\);/);
});
