// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The steps that drive the stand-in app-server's turns a line at a time (lib/cx-composer-steady.js handle()) write a
 * turn's lines only once the stand-in has started the turn (lib/steady-begun.js):
 *   the stand-in   a turn counts the lines already in its control file as an earlier turn's, and once it has, its id is
 *                  in the file of the same name with ".started" after it; a line written before then does not drive it,
 *                  one written after does
 *   the steps      turn-end-pill and narrow-row-frames wait for that id after the page shows the turn running, which a
 *                  Codex page does before Codex starts the turn, and only then write the turn's lines
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CS = require('./lib/cx-composer-steady');
const SB = require('./lib/steady-begun');

const LIB = path.join(__dirname, 'lib');
const read = (name) => fs.readFileSync(path.join(LIB, name), 'utf8');
/* A stand-in app-server's side as handle() uses it, keeping what it sends. */
function fakeServer() {
  const sent = [];
  let n = 0;
  return { sent, reply: () => {}, send: (m) => sent.push(m), uuid: () => `u${++n}`, ask: async () => ({}) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000, every = 5) => { const end = Date.now() + ms; while (Date.now() < end) { const x = await fn(); if (x) return x; await wait(every); } return null; };

test('a line written before the stand-in has started a turn is an earlier turn\'s; one written after its id is there drives it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'steady-begun-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const was = process.env.FAKE_CODEX_STEADY;
  process.env.FAKE_CODEX_STEADY = ctl;
  const fake = fakeServer();
  const ended = (turnId) => fake.sent.some((m) => m.method === 'turn/completed' && m.params.turnId === turnId);
  try {
    assert.equal(SB.begun(ctl), 0, 'no turn has started on a new control file');
    /* The line the step would write as soon as the page shows the turn running, before Codex starts the turn. */
    fs.appendFileSync(ctl, 'end\n');
    const before = SB.begun(ctl);
    assert.equal(CS.handle('turn/start', { threadId: 'th', input: [{ type: 'text', text: `Hold steady, a turn` }] }, fake), true);
    assert.equal(await SB.startedAfter(until, ctl, before, 1000), true, 'the turn\'s id is in the started file once the stand-in has started it');
    const started = await until(() => fake.sent.find((m) => m.method === 'turn/started'));
    assert.ok(started, 'the stand-in says the turn started');
    await wait(200);
    assert.equal(ended(started.params.turnId), false, 'the "end" written before the turn started is counted as an earlier turn\'s and does not end it');
    fs.appendFileSync(ctl, 'end\n');
    assert.ok(await until(() => ended(started.params.turnId)), 'an "end" written once its id is in the started file ends it');
    assert.equal(await SB.startedAfter(until, ctl, SB.begun(ctl), 100), false, 'no other turn has started');
  } finally {
    if (was === undefined) delete process.env.FAKE_CODEX_STEADY; else process.env.FAKE_CODEX_STEADY = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('turn-end-pill sends each Codex message and writes its turn\'s lines only once the stand-in has started the turn', () => {
  const src = read('turn-end-pill.js');
  assert.match(src, /const SB = require\('\.\/steady-begun'\);/);
  const send = src.slice(src.indexOf('const send = async (words) => {'), src.indexOf('const idle = async'));
  assert.match(send, /const before = SB\.begun\(ctl\);\n\s*await f\.fill\('#input', words\);/, 'the count is read before the message goes');
  assert.match(send, /return !!x && await SB\.startedAfter\(until, ctl, before\);/, 'a message counts as sent once the stand-in has started its turn');
  const codex = src.slice(src.indexOf('async function codex('), src.indexOf('async function claude('));
  assert.equal([...codex.matchAll(/\.press\('#input', 'Enter'\)/g)].length, 1, 'every Codex message of the step goes through send()');
});

test('narrow-row-frames ends its first Codex turn only once the stand-in has started it', () => {
  const src = read('narrow-row-frames.js');
  assert.match(src, /const SB = require\('\.\/steady-begun'\);/);
  assert.match(src, /const before = SB\.begun\(ctl\);\n\s*await f\.fill\('#input', `\$\{WORD\}, first`\);/);
  assert.match(src, /await SB\.startedAfter\(until, ctl, before\);\n\s*fs\.appendFileSync\(ctl, 'end\\n'\);/);
  assert.equal([...src.matchAll(/fs\.appendFileSync\(ctl,/g)].length, 1, 'that is the one line the step writes for the stand-in');
});

test('cx-page-steady writes a Codex turn\'s lines only once the stand-in has started the turn, for its first turn, the turns that fill its log and the turns it reads', () => {
  const src = read('claude-page-steady.js');
  assert.match(src, /const SB = require\('\.\/steady-begun'\);/);
  const codex = src.slice(src.indexOf('async function runCodex('), src.indexOf('async function runOpenCode('));
  const sends = codex.split('sendThroughForm, ').slice(1);
  assert.equal(sends.length, 3, 'the first turn, a turn that fills the log, a turn the step reads');
  const parts = codex.split('sendThroughForm, ');
  for (let i = 1; i < parts.length; i++) {
    const before = parts[i - 1].slice(parts[i - 1].lastIndexOf('\n', parts[i - 1].length - 400));
    assert.match(before, /const (\w+) = SB\.begun\(ctl\);/, `send ${i}: the count is read before the message goes`);
    const name = before.match(/const (\w+) = SB\.begun\(ctl\);/)[1];
    const after = parts[i].slice(0, parts[i].indexOf('say('));
    assert.ok(after.includes(`SB.startedAfter(until, ctl, ${name})`), `send ${i}: no line is written before the stand-in has started the turn`);
  }
});
