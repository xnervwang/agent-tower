// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks lib/claude-mode-line-closed.js, with which the window steps cards-mode and claude-mode-line-look keep the auto
 * mode lines closed on this computer as they found them: the extension's file of them (chat/src/host/
 * claude-mode-line-kept.js) emptied and put back, removed again where there was none, and the pages' storage of them
 * the same. Its code for the extension host runs here, on the record's own module, with a chat folder of its own.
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
/* run.js's call(), here: the code with `vscode` whose extension is this checkout, and `arg`. */
const vscode = { extensions: { getExtension: (id) => (id === 'xnervwang.agent-tower' ? { extensionPath: ROOT } : undefined) } };
const call = (code, arg) => new AsyncFunction('vscode', 'arg', 'require', code)(vscode, arg, require);

/* A chat folder of the test's own, as AGENT_TOWER_CHAT_HOME names it to the record's module. */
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

/* A frame of a chat page, its storage a map. */
function frame(values = {}) {
  const map = new Map(Object.entries(values));
  const localStorage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  return { map, evaluate: async (fn, arg) => { globalThis.localStorage = localStorage; try { return fn(arg); } finally { delete globalThis.localStorage; } } };
}

test('emptied for a step, the file holds no line closed, and put back it holds what it held, word for word', async (t) => {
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

test('where there was no file, emptying makes none, and a line closed meanwhile is gone again once put back', async (t) => {
  const file = chatHome(t);
  const put = await LC.keepFile(call, { clear: true });
  assert.strictEqual(fs.existsSync(file), false);
  K.close('fromDefault', file, 2000);
  assert.deepStrictEqual(await LC.closedKinds(call), ['fromDefault', 'on']);
  await put();
  assert.strictEqual(fs.existsSync(file), false);
  assert.deepStrictEqual(await LC.closedKinds(call), []);
});

test('kept without emptying, the file is left as it is, and a line closed after that is open again once put back', async (t) => {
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

test('the pages\' storage of the lines is cleared with `clear` and put back on any chat page, other keys untouched', async () => {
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

test('kept without `clear`, the pages\' storage is left as it is, and a close after that is undone once put back', async () => {
  const f = frame();
  const put = await LC.keepPage(f);
  assert.strictEqual(f.map.size, 0);
  for (const k of Object.values(PM.KEYS)) f.map.set(k, 'true');
  await put(f);
  assert.strictEqual(f.map.size, 0);
});
