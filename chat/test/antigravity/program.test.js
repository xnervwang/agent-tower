// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which agy the Antigravity engine runs (src/antigravity/program.js): the program its channel names, else the first
 * of agy on PATH, on Windows %LOCALAPPDATA%\agy\bin\agy.exe, ~/.local/bin/agy and ~/.gemini/bin/agy; what it says when
 * there is none, as the Codex engine says it of codex; and the version `--version` printed, read once for each path,
 * modification time, size and channel arguments.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findAgy, createVersionReader, parseVersion } = require('../../src/antigravity/program');
const { EngineError } = require('../../../src/engines/contract');

const V = { major: 1, minor: 5, patch: 32, text: '1.5.32' };

function place(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-find-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const make = (p, mode = 0o755) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '#!/bin/sh\n', { mode }); fs.chmodSync(p, mode); return p; };
  return { dir, make };
}

test("a channel's program comes first, then agy on PATH, ~/.local/bin/agy and ~/.gemini/bin/agy", (t) => {
  const { dir, make } = place(t);
  const home = path.join(dir, 'home');
  const bin = path.join(dir, 'bin');
  const onPath = make(path.join(bin, 'agy'));
  const local = make(path.join(home, '.local', 'bin', 'agy'));
  const gemini = make(path.join(home, '.gemini', 'bin', 'agy'));
  const configured = make(path.join(dir, 'tools', 'my-agy'));
  const asked = [];
  const find = (o = {}) => findAgy({ env: { PATH: bin }, platform: 'linux', home, readVersion: (p, args) => { asked.push([p, args]); return V; }, ...o });

  assert.deepEqual(find({ configured, args: ['--profile', 'work'] }), { path: configured, version: V });
  assert.deepEqual(asked.pop(), [configured, ['--profile', 'work']], "the version is read with the channel's arguments");
  assert.equal(find().path, onPath);
  fs.rmSync(onPath);
  assert.equal(find().path, local);
  fs.rmSync(local);
  assert.equal(find().path, gemini);
  fs.rmSync(gemini);
  assert.throws(() => find(), (e) => e instanceof EngineError && e.code === 'notFound'
    && /^Antigravity is not installed: no agy program on PATH, in ~\/\.local\/bin or in ~\/\.gemini\/bin\. /.test(e.message)
    && e.message.includes('agentTower.chat.antigravity.channels'));
});

test("on Windows, agy.exe in %LOCALAPPDATA%\\agy\\bin, where Google's installer puts it, comes after PATH and before ~/.local/bin", (t) => {
  const { dir, make } = place(t);
  const home = path.join(dir, 'home');
  const bin = path.join(dir, 'bin');
  const localAppData = path.join(dir, 'appdata-local');
  const onPath = make(path.join(bin, 'agy.exe'));
  const installed = make(path.join(localAppData, 'agy', 'bin', 'agy.exe'));
  const local = make(path.join(home, '.local', 'bin', 'agy.exe'));
  const find = (env) => findAgy({ env, platform: 'win32', home, readVersion: () => V });

  assert.equal(find({ PATH: bin, LOCALAPPDATA: localAppData }).path, onPath);
  fs.rmSync(onPath);
  assert.equal(find({ PATH: bin, LOCALAPPDATA: localAppData }).path, installed);
  fs.rmSync(installed);
  assert.equal(find({ PATH: bin, LOCALAPPDATA: localAppData }).path, local);
  fs.rmSync(local);
  const underHome = make(path.join(home, 'AppData', 'Local', 'agy', 'bin', 'agy.exe'));
  assert.equal(find({ PATH: bin }).path, underHome, 'without LOCALAPPDATA, the folder under the home folder');
  fs.rmSync(underHome);
  assert.throws(() => find({ PATH: bin, LOCALAPPDATA: localAppData }), (e) => e instanceof EngineError && e.code === 'notFound'
    && e.message.startsWith('Antigravity is not installed: no agy program on PATH, in %LOCALAPPDATA%\\agy\\bin, in ~/.local/bin or in ~/.gemini/bin. '));
});

test('a program on PATH that is not executable is passed over', (t) => {
  const { dir, make } = place(t);
  const first = path.join(dir, 'a');
  const second = path.join(dir, 'b');
  make(path.join(first, 'agy'), 0o644);
  const good = make(path.join(second, 'agy'));
  const found = findAgy({ env: { PATH: [first, second].join(path.delimiter) }, platform: 'linux', home: path.join(dir, 'home'), readVersion: () => V });
  assert.equal(found.path, good);
});

test("a channel's program that cannot run is an error naming the channel, not a reason to run another", (t) => {
  const { dir, make } = place(t);
  make(path.join(dir, 'bin', 'agy'));
  const home = path.join(dir, 'home');
  const missing = path.join(dir, 'nowhere', 'agy');
  assert.throws(() => findAgy({ configured: missing, channel: 'Work', env: { PATH: path.join(dir, 'bin') }, platform: 'linux', home, readVersion: () => V }),
    (e) => e instanceof EngineError && e.code === 'notFound'
      && e.message === `Antigravity could not be started: ${missing} does not exist. Set "program" in the Work channel of the agentTower.chat.antigravity.channels setting to the path of the agy program, or remove it to use the one Agent Tower finds.`);
  const plain = make(path.join(dir, 'plain', 'agy'), 0o644);
  assert.throws(() => findAgy({ configured: plain, channel: 'Work', env: { PATH: '' }, platform: 'linux', home, readVersion: () => V }),
    (e) => e.code === 'notFound' && e.message.startsWith(`Antigravity could not be started: ${plain} is not executable.`));
  const mine = make(path.join(home, 'tools', 'agy'));
  assert.equal(findAgy({ configured: '~/tools/agy', env: { PATH: '' }, platform: 'linux', home, readVersion: () => V }).path, mine, '~ is the home folder');
});

test("the version is read with --version after the channel's arguments, once for each path, modification time, size and arguments", (t) => {
  const { dir, make } = place(t);
  const bin = make(path.join(dir, 'agy'));
  const calls = [];
  const read = createVersionReader({ run: (p, args) => { calls.push([p, args]); return { stdout: 'agy 1.5.32\n', stderr: '' }; } });
  assert.deepEqual(read(bin, ['--profile', 'work']), V);
  assert.deepEqual(calls, [[bin, ['--profile', 'work', '--version']]]);
  read(bin, ['--profile', 'work']);
  assert.equal(calls.length, 1, 'read once while the program is the same');
  read(bin, []);
  assert.equal(calls.length, 2, 'other arguments are read anew');
  fs.appendFileSync(bin, 'echo 1.5.33\n');
  read(bin, []);
  assert.equal(calls.length, 3, 'a program changed in place is read anew');
  const none = createVersionReader({ run: () => ({ stdout: '', stderr: 'usage: agy' }) });
  assert.equal(none(bin, []), null);
  assert.equal(parseVersion('Antigravity CLI 1.5.32 (6473668667244544)').text, '1.5.32');
});
