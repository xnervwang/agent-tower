// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks which window the chat window test's helper answers for (helper/extension.js forThisWindow): the one whose
   folder or workspace file lib/window.js named in the control folder's window.json. A window an extension opened from
   it, on another folder, loads the same copy of the helper with the same control folder, and must leave its requests
   alone, or the run's calls are answered by whichever window takes them first. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { forThisWindow } = require('./helper/extension');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'helper-window-'));
const a = path.join(tmp, 'ws');
const b = path.join(tmp, 'route-b');
fs.mkdirSync(a);
fs.mkdirSync(b);
const file = path.join(tmp, 'two.code-workspace');
fs.writeFileSync(file, JSON.stringify({ folders: [{ path: a }] }));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the window on the folder window.json names answers; a window an extension opened on another folder does not', () => {
  assert.strictEqual(forThisWindow({ folder: a }, [a], ''), true);
  assert.strictEqual(forThisWindow({ folder: a }, [b], ''), false);
  assert.strictEqual(forThisWindow({ folder: a }, [], ''), false, 'a window with no folder');
});

test('a window opened through a workspace file answers for that file, not for the folder in it', () => {
  assert.strictEqual(forThisWindow({ workspace: file }, [a], file), true);
  assert.strictEqual(forThisWindow({ workspace: file }, [a], ''), false, 'the folder opened by itself');
  assert.strictEqual(forThisWindow({ folder: a }, [a], file), true, 'the folder, also through a workspace file');
});

test('paths are compared as the file system resolves them: a link to the folder, a trailing separator', () => {
  const link = path.join(tmp, 'link');
  let linked = true;
  try { fs.symlinkSync(a, link, 'dir'); } catch (_) { linked = false; }
  if (linked) assert.strictEqual(forThisWindow({ folder: link }, [a], ''), true);
  assert.strictEqual(forThisWindow({ folder: a + path.sep }, [a], ''), true);
});

test('on Windows paths are compared in either case, elsewhere they are not', () => {
  const upper = path.join(tmp, 'WS-CASE'), lower = path.join(tmp, 'ws-case');
  assert.strictEqual(forThisWindow({ folder: upper }, [lower], '', 'win32'), true);
  assert.strictEqual(forThisWindow({ folder: upper }, [lower], '', 'linux'), false);
});

test('with no window.json every window answers, as before lib/window.js named them', () => {
  assert.strictEqual(forThisWindow(null, [b], ''), true);
  assert.strictEqual(forThisWindow({}, [b], ''), true);
});
