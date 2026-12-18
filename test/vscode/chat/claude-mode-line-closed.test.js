// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks lib/claude-mode-line-closed.js, which the window steps that close the auto mode line, or need it shown, use to
 * leave the closed lines on this computer as they found them: the extension's file of them (chat/src/host/
 * claude-mode-line-kept.js) is emptied and put back, or removed again where there was none, and the pages' storage of
 * them is treated the same way; and where the mode used last is not Auto, a first page switches to Auto and that mode
 * is picked again at the end. Its code for the extension host runs here, on the record's own module, with a chat
 * folder of its own; its code for the page on stand-ins of the page's storage and mode picker.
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

/* A stand-in for a chat page's frame. Its mode picker reads '' for the first `says` reads, then `mode`; while the mode
   is Auto the auto mode line is drawn, unless `noLine`. Each mode picked is pushed onto `picks`. */
function modeFrame({ mode = '', says = 0, noLine = false } = {}) {
  const f = { value: says ? '' : mode, reads: 0, picks: [] };
  const select = { get value() { f.reads++; if (f.reads > says) f.value = f.value || mode; return f.value; } };
  const document = {
    getElementById: (id) => (id === 'mode' ? select : null),
    querySelector: (s) => (s === '.cl-mode-line:has(~ #composer)' && f.value === 'auto' && !noLine ? {} : null),
  };
  f.evaluate = async (fn, arg) => { globalThis.document = document; try { return fn(arg); } finally { delete globalThis.document; } };
  f.selectOption = async (s, v) => { assert.strictEqual(s, '#mode'); f.picks.push(v); f.value = v; };
  return f;
}
/* run.js's until() without the waits: calls `fn` until it returns something truthy, at most 50 times. */
const until = async (fn) => { for (let i = 0; i < 50; i++) { const v = await fn(); if (v) return v; } return null; };

test('when the program reports a last-used mode other than Auto, Auto is picked, and that mode is picked again at the end', async () => {
  const f = modeFrame({ mode: 'default', says: 3 });
  assert.deepStrictEqual(await LC.autoFirst(f, until), { was: 'default', picked: true, ok: true });
  assert.deepStrictEqual(f.picks, ['auto']);
  await LC.modeBack(f, 'default', until);
  assert.deepStrictEqual(f.picks, ['auto', 'default']);
  assert.strictEqual(f.value, 'default');
});

test('in Auto already, nothing is picked, at the start or at the end', async () => {
  const f = modeFrame({ mode: 'auto' });
  assert.deepStrictEqual(await LC.autoFirst(f, until), { was: 'auto', picked: false, ok: true });
  await LC.modeBack(f, 'auto', until);
  assert.deepStrictEqual(f.picks, []);
});

test('a program that reports no mode is left alone, and an Auto pick that draws no line is reported as not ok', async () => {
  const silent = modeFrame();
  assert.deepStrictEqual(await LC.autoFirst(silent, until), { was: '', picked: false, ok: false });
  await LC.modeBack(silent, '', until);
  assert.deepStrictEqual(silent.picks, []);
  const lineless = modeFrame({ mode: 'acceptEdits', noLine: true });
  assert.deepStrictEqual(await LC.autoFirst(lineless, until), { was: 'acceptEdits', picked: true, ok: false });
});
