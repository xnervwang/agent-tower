// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine as the router loads it (src/engines/antigravity/index.js), its agy the stand-in
 * test/fake-agy.js started as a program of its own through a channel: `node test/fake-agy.js`. Its id, label and
 * sign-in arguments; the program it finds when a channel names none; which ids it owns; and a conversation listed,
 * opened and run on that program. Ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createEngine } = require('../../../src/engines/antigravity');
const { idOf } = require('../../../test/fake-agy');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const CWD = '/work/project';

function setup(t, { channels, env } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-engine-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => channels || [{ name: 'Fake', program: process.execPath, args: [FAKE], env: { FAKE_AGY_SESSIONS: '1' } }],
    onDidChangeChannels: () => ({ dispose() {} }),
    dataDir: path.join(dir, 'data'),
    storageDir: path.join(dir, 'storage'),
    env: { PATH: '', ...(env || {}) },
    home,
  });
  t.after(() => engine.dispose());
  return { engine, dir, home, lines };
}

test("the engine is Antigravity's: its id, label, sign-in arguments and what the conversation host reads of it", (t) => {
  const { engine } = setup(t);
  assert.equal(engine.id, 'antigravity');
  assert.equal(engine.label, 'Antigravity');
  assert.deepEqual(engine.loginArgs, ['acp', '--login']);
  assert.equal(engine.reportsPending, true);
  assert.equal(engine.sharedProgram, true);
  assert.equal(engine.suspendDropsHeld, true);
  assert.equal(engine.canRename(), false);
});

test('program() gives the agy found when a channel names none, and nothing when there is none', async (t) => {
  if (process.platform === 'win32') { t.skip('the stand-in on PATH is a shell script'); return; }
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-bin-'));
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  const agy = path.join(bin, 'agy');
  fs.writeFileSync(agy, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`, { mode: 0o755 });
  const found = setup(t, { env: { PATH: bin } });
  assert.equal(await found.engine.program(), agy);
  const none = setup(t, { env: { PATH: '' } });
  assert.equal(await none.engine.program(), '');
});

test('a conversation listed, opened and run on the program its channel names; owns() knows the ids it listed', async (t) => {
  const { engine, home } = setup(t);
  const claudeLike = 'ab06cdc4-2af4-44c8-aed7-2633a6b897a3';
  assert.equal(await engine.owns(idOf(1)), false);
  const rows = await engine.listSessions({ cwd: CWD });
  assert.deepEqual(rows.map((r) => [r.id, r.title, r.channel]), [[idOf(1), 'Saved conversation 1', 'Fake']]);
  assert.equal(await engine.owns(idOf(1)), true);
  assert.equal(await engine.owns(claudeLike), false);
  fs.mkdirSync(path.join(home, '.gemini', 'antigravity-cli', 'conversations'), { recursive: true });
  fs.writeFileSync(path.join(home, '.gemini', 'antigravity-cli', 'conversations', `${claudeLike}.pb`), '');
  assert.equal(await engine.owns(claudeLike), true);
  const conv = await engine.session(idOf(1), { cwd: CWD });
  assert.equal(conv.title, 'Saved conversation 1');
  const end = await conv.send('hello');
  assert.equal(end.reason, 'endTurn');
  assert.equal(conv.programVersion(), '1.5.32');
  const made = await engine.createSession(CWD, { folders: [CWD, '/work/other'] });
  assert.equal(await engine.owns(made.id), true);
  const texts = [];
  made.on((ev) => { if (ev.type === 'text') texts.push(ev.delta); });
  assert.equal((await made.send('tools now')).reason, 'endTurn');
  assert.deepEqual(texts, ['a.js sets a to 1.']);
  assert.equal((await engine.listModels()).map((m) => m.id).includes('antigravity/gemini-pro'), true);
});

test("Account & usage: the engine gives the quota of its channel's agy, and on a change of the channels that of the agy they name", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-engine-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const channels = [{ name: 'Fake', program: process.execPath, args: [FAKE], env: {} }];
  let changed = null;
  const engine = createEngine({ log: () => {}, channels: () => channels, onDidChangeChannels: (fn) => { changed = fn; return { dispose() {} }; },
    dataDir: path.join(dir, 'data'), storageDir: path.join(dir, 'storage'), env: { PATH: '' }, home: dir });
  t.after(() => engine.dispose());
  let told = 0;
  engine.onDidChangeAccountInfo(() => { told += 1; });
  const wait = async (cond) => { for (let i = 0; i < 500 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); return cond(); };
  assert.equal(engine.accountInfo(''), null);
  assert.equal(await wait(() => told === 1), true, 'told once the stand-in agy 1.5.32 has been read');
  assert.deepEqual(engine.accountInfo('').bars.map((b) => [b.label, b.percent]), [['Weekly Limit Remaining', 100]]);
  channels[0] = { ...channels[0], args: [FAKE, '--fake-version=1.5.21'] };
  changed();
  engine.accountInfo('');
  assert.equal(await wait(() => told === 3 && engine.accountInfo('') === null), true, 'the channel now runs agy 1.5.21, which has no usage: no part');
});
