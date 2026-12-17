// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks lib/claude-mode-line-closed.js, which the window steps cards-mode and claude-mode-line-look use to leave the
 * auto mode lines closed on this computer as they found them. The extension's file of closed lines
 * (chat/src/host/claude-mode-line-kept.js) is emptied and put back, or removed again where there was none, and the
 * pages' storage of them is handled the same way. The module's code for the extension host runs here, on the record's
 * own module, with a chat folder of the test's own.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const LC = require('./lib/claude-mode-line-closed');
const PM = require('../../../chat/media/claude-permission-mode.js');
const K = require('../../../chat/src/host/claude-mode-line-kept.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
/* A stand-in for run.js's call(): runs `code` with `arg` and a `vscode` whose extension is this checkout. */
const vscode = { extensions: { getExtension: (id) => (id === 'xnervwang.agent-tower' ? { extensionPath: ROOT } : undefined) } };
const call = (code, arg) => new AsyncFunction('vscode', 'arg', 'require', code)(vscode, arg, require);

/* Gives the test a chat folder of its own and names it to the record's module through AGENT_TOWER_CHAT_HOME. */
function chatHome(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mode-line-closed-'));
  const was = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = dir;
  t.after(() => {
    if (was === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = was;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return K.fileOf(dir);
}

/* A stand-in frame of a chat page whose storage is a Map. */
function frame(values = {}) {
  const map = new Map(Object.entries(values));
  const localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  return { map, evaluate: async (fn, arg) => { globalThis.localStorage = localStorage; try { return fn(arg); } finally { delete globalThis.localStorage; } } };
}

test('emptied for a step, the file lists no closed line, and once put back it holds exactly what it held before', async (t) => {
  const file = chatHome(t);
  K.close('fromDefault', file, 1000);
  const text = fs.readFileSync(file, 'utf8');
  assert.deepStrictEqual(await LC.closedKinds(call), ['fromDefault', 'on']);
  const put = await LC.keepFile(call, { clear: true });
  assert.deepStrictEqual(await LC.closedKinds(call), []);
  assert.deepStrictEqual(K.closedKinds(file), []);
  await put();
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
});

test('where there was no file, emptying creates none, and putting back removes a line closed in the meantime', async (t) => {
  const file = chatHome(t);
  const put = await LC.keepFile(call, { clear: true });
  assert.strictEqual(fs.existsSync(file), false);
  K.close('fromDefault', file, 2000);
  assert.deepStrictEqual(await LC.closedKinds(call), ['fromDefault', 'on']);
  await put();
  assert.strictEqual(fs.existsSync(file), false);
  assert.deepStrictEqual(await LC.closedKinds(call), []);
});

test('without emptying, the file is left as it is, and a line closed after that is open again once put back', async (t) => {
  const file = chatHome(t);
  K.close('on', file, 3000);
  const text = fs.readFileSync(file, 'utf8');
  const put = await LC.keepFile(call);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
  K.close('fromDefault', file, 4000);
  assert.deepStrictEqual(K.closedKinds(file), ['fromDefault', 'on']);
  await put();
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
  assert.deepStrictEqual(K.closedKinds(file), ['on']);
});

test('with `clear`, the closed lines in the pages\' storage are cleared and later put back on any chat page, and other keys are left alone', async () => {
  const keys = Object.values(PM.KEYS);
  const a = frame({ [PM.KEYS.fromDefault]: 'true', other: 'kept' });
  const put = await LC.keepPage(a, { clear: true });
  assert.deepStrictEqual(keys.map((k) => a.map.get(k)), [undefined, undefined]);
  assert.strictEqual(a.map.get('other'), 'kept');
  const b = frame({ [PM.KEYS.fromDefault]: 'true', [PM.KEYS.on]: 'true', other: 'kept' });
  await put(b);
  assert.deepStrictEqual(keys.map((k) => b.map.get(k)), ['true', undefined]);
  assert.strictEqual(b.map.get('other'), 'kept');
});

test('without `clear`, the pages\' storage is left as it is, and a line closed after that is open again once put back', async () => {
  const f = frame();
  const put = await LC.keepPage(f);
  assert.strictEqual(f.map.size, 0);
  for (const k of Object.values(PM.KEYS)) f.map.set(k, 'true');
  await put(f);
  assert.strictEqual(f.map.size, 0);
});
