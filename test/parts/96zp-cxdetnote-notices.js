// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A detached command's end, or a `claude --bg` session's, reaches a Codex conversation while the suggestion of Approve
 * for me stands (conversation.js holdsAutomaticTurns): the notice is not the user's message and goes at its time, and an
 * end that waited a while behind it is told once, though another window reads the same folder meanwhile
 * (src/engines/codex/left-ends.js). Against the stand-in app-server.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { createEnds, CLAIM_STALE_MS } = require(path.join(dir, 'left-ends.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'wakeup.js');

  /* ── the notice goes while the suggestion stands ── */
  const home = tmp('codex-detnote-home');
  const logFile = path.join(tmp('codex-detnote-log'), 'fake.log');
  /* In Codex's default mode, the only mode where Codex's panel counts approvals. */
  const env = { CODEX_HOME: home, FAKE_CODEX_LOG: logFile, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_MODE: 'auto' };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }],
    env: { ...process.env, CODEX_HOME: home }, home, codexSettings: () => ({ detachedEndNotices: true }) });
  const next = (conv, pred, ms = 15000) => new Promise((resolve) => {
    let off = () => {};
    const timer = setTimeout(() => { off(); resolve(null); }, ms);
    off = conv.on((ev) => { if (pred(ev)) { clearTimeout(timer); off(); resolve(ev); } });
  });
  const A = '01a2eeee-0000-7000-8000-0000000005a5';
  try {
    const a = await engine.session(A, { cwd: '/w' });
    await a._picksRead();
    const nudged = next(a, (ev) => ev.type === 'other' && ev.kind === 'autoReviewNudge');
    for (let k = 1; k <= 3; k++) {
      const requestId = `n-${k}`;
      const shown = next(a, (ev) => ev.type === 'permission' && ev.requestId === requestId);
      const answer = a._onServerRequest('item/commandExecution/requestApproval', { threadId: a.id, itemId: `n-c${k}`, kind: 'command', command: `echo ${k}`, cwd: '/w' }, requestId, null);
      if (!(await shown)) break;
      a.respondPermission(requestId, 'allowOnce');
      await answer;
    }
    eq([!!(await nudged), a.holdsAutomaticTurns()], [true, true], 'three approvals by hand bring the suggestion of Approve for me');
    const told = next(a, (ev) => ev.type === 'userMessage' && /a command this conversation left running detached/.test(String(ev.text || '')));
    const end = await a.sendNotice('Agent Tower notice, not a message from the user: No longer running: a command this conversation left running detached.');
    eq([!!end && end.type, !!(await told)], ['turnEnd', true], 'a detached command\'s end is told while the suggestion stands, in a turn of its own');
    eq(a.holdsAutomaticTurns(), true, 'and the notice is no answer to the suggestion');
    a.dispose();
  } catch (e) {
    bad(`a notice while the suggestion of Approve for me stands threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* ── an end that waited past CLAIM_STALE_MS is told once, with another window reading the same folder ── */
  const folder = tmp('codex-detnote-ends');
  let skew = 0;
  const now = () => Date.now() + skew;
  const here = createEnds({ folder: () => folder, now });
  const there = createEnds({ folder: () => folder, now });
  const thread = '01a28230-f365-7bd0-9e6d-47ca63bff26a';
  eq(here.record('bg1', { thread, job: 'a6d15b44', kind: 'finished' }), true, 'a claude --bg session\'s end is written down');
  /* Its file was written when the end was seen; it waits behind the suggestion for longer than a stale claim. */
  const written = new Date(Date.now() - CLAIM_STALE_MS - 60e3);
  fs.utimesSync(path.join(folder, 'bg1.json'), written, written);
  const c = here.claim(thread);
  eq(c.ends.map((e) => e.key), ['bg1'], 'once the notice can go, this window claims it');
  there.waiting();
  eq((there.waiting().get(thread) || []).length, 0, 'another window does not take a claim just made for stale, however long the end waited');
  c.done();
  here.markSent(thread);
  skew = 61e3;
  eq([(here.waiting().get(thread) || []).length, (there.waiting().get(thread) || []).length], [0, 0], 'and once told, it is not told again');
};
