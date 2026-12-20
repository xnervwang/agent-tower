// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Antigravity engine's checks share: a stand-in `agy acp` in this process (test/fake-agy.js over two streams,
 * shaped like the child process the engine starts), and an engine (src/antigravity/index.js) that starts one each time
 * it would start agy. The stand-in plays what its environment says, which is the channel's environment over the
 * engine's base one, as for the real program. The stand-ins of one engine share their conversations, as agy keeps them
 * on disk.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { serve } = require('../../../test/fake-agy');
const { fakePid } = require('../../../test/lib/fake-pids');
const { createAntigravity } = require('../../src/antigravity');

const V = Object.freeze({ major: 1, minor: 5, patch: 32, text: '1.5.32' });
const CWD = '/work/project';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Waits for `cond()` to hold, checking every 10 ms for up to 5 s. */
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

/* A stand-in `agy acp` numbered `n`. `exitAfterInit` makes it exit once it has answered initialize; `silent` makes it
   read its input and answer nothing. */
function fakeChild(n, env, store, { exitAfterInit = false, silent = false } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  /* A real child keeps the event loop alive until it exits; so does this, so a stuck check times out instead. */
  const alive = setInterval(() => {}, 1 << 30);
  let fake = null;
  const exit = (code, signal) => {
    if (child.exitCode !== null || child.signalCode) return;
    clearInterval(alive);
    child.exitCode = code;
    child.signalCode = signal || null;
    if (fake) fake.close();
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, signal || null); });
  };
  child.kill = (signal) => { exit(null, signal || 'SIGTERM'); return true; };
  fake = serve({ input: child.stdin, output: silent ? new PassThrough() : child.stdout, env, store, onEnd: () => exit(0) });
  if (exitAfterInit) {
    child.stdout.on('data', (d) => { if (String(d).includes('"protocolVersion"')) setImmediate(() => exit(1)); });
  }
  const messages = () => fake.messages();
  return {
    child,
    exit,
    messages,
    methods: () => messages().filter((m) => m.method).map((m) => m.method),
    sent: (method) => messages().filter((m) => m.method === method),
    /* The answers the engine sent to the stand-in's own requests. */
    answers: () => messages().filter((m) => !m.method && m.id !== undefined).map((m) => m.result),
    initialized: () => messages().some((m) => m.method === 'initialize'),
  };
}

/*
 * An engine whose agy is the stand-in. `env` is the default channel's environment (FAKE_AGY_*), `channels` the whole
 * list in its place, `plans[i]` the options of the i-th stand-in (the last one's for those after it), and the rest goes
 * to createAntigravity.
 */
function setup(t, { env = {}, channels, plans = [], ...opts } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-agy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new Map();
  const agents = [];
  const lines = [];
  const list = channels || [{ name: 'Antigravity', program: '', args: [], env }];
  const startAcp = (launch) => {
    const a = fakeChild(agents.length + 1, launch.env, store, plans[agents.length] || plans[plans.length - 1] || {});
    a.launch = launch;
    agents.push(a);
    return { child: a.child, stderrTail: () => '' };
  };
  const ag = createAntigravity({
    root,
    home: root,
    channels: () => list,
    baseEnv: () => ({ PATH: '/usr/bin', HOME: root }),
    findAgy: () => ({ path: '/fake/bin/agy', version: V }),
    startAcp,
    idleStopMs: 0,
    restartFirstMs: 5,
    log: (l) => lines.push(l),
    ...opts,
  });
  t.after(() => ag.dispose());
  return { ag, agents, lines, root, store, channels: list };
}

/* Resolves with the next event of conversation `conv` that `pred` takes. */
function nextEvent(conv, pred) {
  return new Promise((resolve) => {
    const off = conv.on((ev) => { if (pred(ev)) { off(); resolve(ev); } });
  });
}

/* Every event of `conv` from now on. */
function record(conv) {
  const events = [];
  conv.on((ev) => events.push(ev));
  return events;
}

const types = (evs) => evs.map((e) => e.type);

module.exports = { V, CWD, until, sleep, fakeChild, setup, nextEvent, record, types };
