// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the window step opencode-memory (lib/opencode-memory.js) reads the record of OpenCode's slash commands on
 * Windows as VS Code keeps it there:
 *   the workspace's state   VS Code names the window's folder in workspace.json with its drive letter in lower case
 *                           (file:///c%3A/...), where the step has the folder as the runner made it (C:\...): the step
 *                           finds the state database through storageOf (test/vscode/lib/cc-earlier.js), which takes the
 *                           one for the other
 *   the record's folder     a conversation runs in the folder VS Code gives (c:\...), and the step compares it with
 *                           its own as one folder, the drive letter in either case
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { storageOf } = require('../lib/cc-earlier');

const STEP = fs.readFileSync(path.join(__dirname, 'lib', 'opencode-memory.js'), 'utf8');

test("the step finds the workspace's state database through storageOf, not by the folder's path in workspace.json's text", () => {
  assert.match(STEP, /const \{ storageOf \} = require\('\.\.\/\.\.\/lib\/cc-earlier'\);/);
  assert.match(STEP, /const knownRecords = async \(\) => \{\n\s*const dir = storageOf\(user, folder\);/);
  assert.doesNotMatch(STEP, /decodeURIComponent\(w\)\.includes\(/);
});

test('storageOf matches the folder VS Code names with a lower-case drive letter on Windows to the one the runner made', () => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-memory-win-'));
  const stores = path.join(user, 'User', 'workspaceStorage');
  const put = (d, folder) => {
    fs.mkdirSync(path.join(stores, d), { recursive: true });
    fs.writeFileSync(path.join(stores, d, 'workspace.json'), JSON.stringify({ folder }));
  };
  /* As VS Code writes them on Windows: the drive letter in lower case, its colon escaped. */
  put('a1', 'file:///c%3A/w/a/run/ws-other');
  put('b2', 'file:///c%3A/w/a/run/ws');
  const folder = 'C:\\w\\a\\run\\ws';
  assert.equal(decodeURIComponent(fs.readFileSync(path.join(stores, 'b2', 'workspace.json'), 'utf8')).includes(folder.split('\\').join('/')), false,
    "the folder's path as the runner made it is not in the text VS Code writes");
  /* Paths as Windows takes them, for storageOf's own reading of `folder`; put back before anything else runs. */
  const was = { resolve: path.resolve, real: fs.realpathSync };
  let got;
  path.resolve = path.win32.resolve;
  fs.realpathSync = (p) => p;
  try { got = storageOf(user, folder); } finally {
    path.resolve = was.resolve;
    fs.realpathSync = was.real;
    fs.rmSync(user, { recursive: true, force: true });
  }
  assert.equal(got, path.join(stores, 'b2'));
});

test("the record's folder and the step's are compared as the same folder whatever the case of the drive letter", () => {
  assert.match(STEP, /!!rec && samePath\(rec\.folder, folder\) &&/);
  assert.doesNotMatch(STEP, /rec\.folder === folder/);
  const m = /\nconst samePath = \(x, y\) => \{\n[\s\S]*?\n\};\n/.exec(STEP);
  assert.ok(m, 'the step defines samePath');
  // eslint-disable-next-line no-new-func
  const of = (p) => new Function('path', `${m[0]}\nreturn samePath;`)(p);
  const win = of(path.win32);
  assert.equal(win('c:\\w\\a\\run\\ws', 'C:\\w\\a\\run\\ws'), true, 'VS Code\'s c:\\ is the runner\'s C:\\');
  assert.equal(win('c:/w/a/run/ws', 'C:\\w\\a\\run\\ws'), true, 'either separator');
  assert.equal(win('c:\\w\\a\\run\\ws2', 'C:\\w\\a\\run\\ws'), false, 'another folder is not the same');
  assert.equal(win('', 'C:\\w\\a\\run\\ws'), false, 'an empty folder is not the same');
  assert.equal(win(undefined, 'C:\\w\\a\\run\\ws'), false, 'a record without a folder is not the same');
  const posix = of(path.posix);
  assert.equal(posix('/w/a/run/ws', '/w/a/run/ws'), true);
  assert.equal(posix('/w/a/run/WS', '/w/a/run/ws'), false, 'elsewhere the case of the rest still counts');
});
