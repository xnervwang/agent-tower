// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex wake-up (src/engines/codex/wakeup.js) and the suggestion of Approve for me (conversation.js
 * holdsAutomaticTurns): the suggestion comes on the third approval given by hand, often in the very turn that sets the
 * wake-up, and stays until the user answers it or sends a message. The wake-up still goes at its time, the first one as
 * every later one, from the check alone and from the engine's own timer, with nothing new in the conversation; its
 * message is no answer to the suggestion, which still stands, and a notice goes all the same. Against the stand-in app-server with
 * test/fake-codex/wakeup.js, on a clock the checks move.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const wakeup = require(path.join(dir, 'wakeup.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'wakeup.js');

  const home = tmp('codex-wakeup-nudge-home');
  const plans = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(plans, { recursive: true });
  const logFile = path.join(tmp('codex-wakeup-nudge-log'), 'fake.log');
  let clock = Date.UTC(2026, 11, 13, 12, 0, 0);
  /* In Codex's default mode, the one mode in which Codex's panel counts approvals. */
  const env = { CODEX_HOME: home, FAKE_CODEX_LOG: logFile, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_MODE: 'auto' };
  const engineWith = (timing) => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }],
    env: { ...process.env, CODEX_HOME: home }, home, codexSettings: () => ({ wakeUps: true }), wakeupTiming: timing });

  const fileOf = (thread, suffix = '.wakeup') => path.join(plans, `${thread}${suffix}`);
  /* What set_wakeup writes: times in epoch seconds, expiring seven days after it was set. */
  const set = (thread, { every = 1, prompt = 'Go on with the work.', setAt = clock } = {}) =>
    fs.writeFileSync(fileOf(thread), JSON.stringify({ thread, everyMinutes: every, prompt, setAt: setAt / 1000, expiresAt: setAt / 1000 + 7 * 86400 }));
  const woke = (thread) => { try { return JSON.parse(fs.readFileSync(fileOf(thread, '.woke'), 'utf8')); } catch (_) { return null; } };
  /* The next event of `conv` that `pred` takes, or null when none came within `ms`. */
  const next = (conv, pred, ms = 15000) => new Promise((resolve) => {
    let off = () => {};
    const timer = setTimeout(() => { off(); resolve(null); }, ms);
    off = conv.on((ev) => { if (pred(ev)) { clearTimeout(timer); off(); resolve(ev); } });
  });
  const isWake = (ev) => ev.type === 'userMessage' && !!wakeup.wakeupMessage(ev.text);
  const isEnd = (ev) => ev.type === 'turnEnd';
  /* Three commands approved by hand in Codex's default mode, once its settings are read, the third of which brings the
     suggestion. */
  const approveThree = async (conv, tag) => {
    await conv._picksRead();
    for (let k = 1; k <= 3; k++) {
      const requestId = `${tag}-${k}`;
      const shown = next(conv, (ev) => ev.type === 'permission' && ev.requestId === requestId);
      const answer = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: conv.id, itemId: `${tag}-c${k}`, kind: 'command', command: `echo ${k}`, cwd: '/w' }, requestId, null);
      if (!(await shown)) return false;
      conv.respondPermission(requestId, 'allowOnce');
      await answer;
    }
    return true;
  };

  /* ── sent at its time by the check, the first one as the later ones ── */
  const A = '01a2eeee-0000-7000-8000-0000000001a1';
  const engine = engineWith({ now: () => clock, tickMs: 0, settleMs: 0 });
  try {
    const a = await engine.session(A, { cwd: '/w' });
    const nudged = next(a, (ev) => ev.type === 'other' && ev.kind === 'autoReviewNudge');
    const approved = await approveThree(a, 'a');
    eq([approved, !!(await nudged), a.holdsAutomaticTurns()], [true, true, true],
      'three approvals by hand bring the suggestion of Approve for me, which holds the turns nobody asked for');
    set(A);
    eq(await engine.checkWakeups(), 0, 'a wake-up just set is not sent before its interval has passed');
    clock += 60e3;
    const firstMsg = next(a, isWake);
    const firstEnd = next(a, isEnd);
    const firstSent = await engine.checkWakeups();
    const first = firstSent ? [!!(await firstMsg), !!(await firstEnd)] : [false, false];
    eq([firstSent, ...first, (woke(A) || {}).firedAt], [1, true, true, clock],
      'once due, the first wake-up goes at the next check while the suggestion stands, with nothing new in the conversation');
    const notice = await a.sendNotice('Agent Tower notice, not a message from the user: a command ended');
    eq([a.holdsAutomaticTurns(), !!notice && notice.type === 'turnEnd'], [true, true],
      'its message is no answer to the suggestion, which still stands, and a notice goes all the same');
    clock += 60e3;
    const secondEnd = next(a, isEnd);
    const secondSent = await engine.checkWakeups();
    if (secondSent) await secondEnd;
    eq([secondSent, (woke(A) || {}).firedAt], [1, clock], 'and the next one goes at its time too');
    a.dispose();
  } catch (e) {
    bad(`a wake-up while the suggestion of Approve for me stands threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* ── sent by the engine's own timer ── */
  const B = '01a2eeee-0000-7000-8000-0000000001b2';
  const timed = engineWith({ now: () => clock, tickMs: 20, settleMs: 0 });
  try {
    const b = await timed.session(B, { cwd: '/w' });
    eq(await approveThree(b, 'b') && b.holdsAutomaticTurns(), true, 'with the suggestion standing in another conversation');
    const got = next(b, isWake, 5000);
    set(B, { setAt: clock - 60e3, prompt: 'Timer.' });
    const msg = await got;
    eq(msg && timed.wakeupMessage(msg.text), { prompt: 'Timer.' }, 'the engine\'s own timer sends the due wake-up without being asked and without anything else happening');
    if (msg) await next(b, isEnd);
    b.dispose();
  } catch (e) {
    bad(`the timer's wake-up while the suggestion of Approve for me stands threw: ${(e && e.stack) || e}`);
  } finally {
    await timed.dispose();
  }
};
