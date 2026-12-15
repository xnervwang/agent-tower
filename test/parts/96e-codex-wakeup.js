// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Wake-ups of Codex conversations (src/engines/codex/wakeup.js): the files the work plan plugin's set_wakeup writes; a
 * due one sent to a conversation open in this window once it is idle, and held while a turn runs; none sent while no
 * window shows the conversation, nor counted as work left for it; the pause after a stopped turn; expiry, removal, a
 * deleted conversation's, the token mode; and what the Agent map, the page and Show Status get, with why none is sent.
 * Against the stand-in app-server with test/fake-codex/wakeup.js, on a clock the checks move.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const file = path.join(dir, 'wakeup.js');
  if (!fs.existsSync(file)) { bad('the Codex engine has a part for wake-ups, src/engines/codex/wakeup.js'); return; }
  const wakeup = require(file);
  const features = require(path.join(dir, 'features.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'wakeup.js');

  eq(features.includes(wakeup), true, 'the wake-ups are one of the parts the Codex engine is made of');

  const home = tmp('codex-wakeup-home');
  const plans = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
  fs.mkdirSync(plans, { recursive: true });
  const logFile = path.join(tmp('codex-wakeup-log'), 'fake.log');
  let clock = Date.UTC(2026, 11, 13, 12, 0, 0);
  let on = true;
  const timing = { now: () => clock, tickMs: 0, settleMs: 0 };
  const env = { CODEX_HOME: home, FAKE_CODEX_LOG: logFile, FAKE_CODEX_EXTRA: extra };
  const ctxOf = (more = {}) => ({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }],
    env: { ...process.env, CODEX_HOME: home }, home, codexSettings: () => ({ wakeUps: on }), ...more });
  const engine = createEngine(ctxOf({ wakeupTiming: timing }));

  const A = '01a2eeee-0000-7000-8000-0000000000a1';
  const B = '01a2eeee-0000-7000-8000-0000000000b2';
  const C = '01a2eeee-0000-7000-8000-0000000000c3';
  const OLD = '01a2eeee-0000-7000-8000-0000000000d4';
  const BROKEN = '01a2eeee-0000-7000-8000-0000000000e5';
  const fileOf = (thread, suffix = '.wakeup') => path.join(plans, `${thread}${suffix}`);
  /* What set_wakeup writes: times in epoch seconds, expiring seven days after it was set. */
  const set = (thread, { every = 5, prompt = 'Check the build.', setAt = clock - 6 * 60e3, days = 7 } = {}) =>
    fs.writeFileSync(fileOf(thread), JSON.stringify({ thread, everyMinutes: every, prompt, setAt: setAt / 1000, expiresAt: setAt / 1000 + days * 86400 }));
  const woke = (thread) => { try { return JSON.parse(fs.readFileSync(fileOf(thread, '.woke'), 'utf8')); } catch (_) { return null; } };
  const started = () => readJsonLines(logFile)
    .filter((m) => m.method === 'turn/start').map((m) => m.params.input[0].text);
  /* The next event of `conv` that `pred` takes, or null when none came within `ms`. */
  const next = (conv, pred, ms = 15000) => new Promise((resolve) => {
    let off = () => {};
    const timer = setTimeout(() => { off(); resolve(null); }, ms);
    off = conv.on((ev) => { if (pred(ev)) { clearTimeout(timer); off(); resolve(ev); } });
  });
  const isWake = (ev) => ev.type === 'userMessage' && !!wakeup.wakeupMessage(ev.text);
  const changes = [];
  const sub = engine.onDidChangeWakeups((e) => changes.push(e.sessionId));
  const changeOf = (id, ms = 15000) => new Promise((resolve) => {
    let d = { dispose: () => {} };
    const timer = setTimeout(() => { d.dispose(); resolve(false); }, ms);
    d = engine.onDidChangeWakeups((e) => { if (e.sessionId === id) { clearTimeout(timer); d.dispose(); resolve(true); } });
  });

  try {
    /* ── reading what the plugin wrote ── */
    set(A, { prompt: 'Check the build.\nThen run the tests.' });
    set(OLD, { setAt: clock - 8 * 86400e3 });
    fs.writeFileSync(fileOf(BROKEN), JSON.stringify({ thread: BROKEN, everyMinutes: 0, prompt: 'x', setAt: 1, expiresAt: 2e9 }));
    fs.writeFileSync(path.join(plans, 'notes.wakeup'), '{}');
    eq(engine.wakeups().map((w) => [w.sessionId, w.everyMinutes, w.prompt, w.setAt, w.expiresAt, w.firedAt, w.nextAt, w.paused, w.open]),
      [[A, 5, 'Check the build.\nThen run the tests.', clock - 6 * 60e3, clock - 6 * 60e3 + 7 * 86400e3, 0, clock - 60e3, false, false]],
      'a wake-up the plugin wrote is listed with its prompt, interval, times and next time; an expired one, a malformed one and a file not named for a conversation are not');
    eq([await engine.checkWakeups(), fs.existsSync(fileOf(OLD)), fs.existsSync(fileOf(A)), started()], [0, false, true, []],
      'a due wake-up of a conversation not open in this window is not sent and stays; an expired one is deleted');

    /* ── sent once due, to an open idle conversation ── */
    const a = await engine.session(A, { cwd: '/w' });
    const sentMsg = next(a, isWake);
    const sentEnd = next(a, (ev) => ev.type === 'turnEnd');
    changes.length = 0;
    eq(await engine.checkWakeups(), 1, 'a due wake-up of a conversation open here and idle is sent at the next check');
    const msg = await sentMsg;
    const end = await sentEnd;
    eq([msg && wakeup.wakeupMessage(msg.text), end && end.reason, started().slice(-1)[0], woke(A)],
      [{ prompt: 'Check the build.\nThen run the tests.' }, 'endTurn', `${wakeup.PREFIX}Check the build.\nThen run the tests.`, { firedAt: clock }],
      'it goes as one message that opens a turn, its first line saying the timer sent it, and when it was sent is written beside it');
    const w = engine.wakeups(A)[0];
    eq([w.firedAt, w.nextAt, w.open, a.wakeup().sessionId, changes.includes(A)], [clock, clock + 5 * 60e3, true, A, true],
      'the next one is due an interval after it was sent; the conversation gives its own wake-up, and the change is announced');
    eq([await engine.checkWakeups(), started().length], [0, 1], 'it is not sent again before the interval has passed');

    /* ── none sent while no window shows the conversation ── */
    clock += 5 * 60e3;
    let unshown = 0;
    const countUnshown = a.on((ev) => { if (isWake(ev)) unshown++; });
    a.setShown(false);
    const hidden = [await engine.checkWakeups(), unshown, engine.wakeups(A)[0].open, (await a.pendingItems()).map((i) => i.kind)];
    countUnshown();
    const shownAgain = next(a, isWake);
    const shownEnd = next(a, (ev) => ev.type === 'turnEnd');
    a.setShown(true);
    const back = await shownAgain;
    await shownEnd;
    eq([hidden, !!back, engine.wakeups(A)[0].open], [[0, 0, false, []], true, true],
      'while no window shows the conversation a due wake-up is not sent and is no work left for it, and once one does it is sent at once');

    /* ── one that falls due during a turn waits for the turn to end ── */
    clock += 5 * 60e3;
    const holding = next(a, (ev) => ev.type === 'turnStart');
    a.send('hold');
    await holding;
    let early = 0;
    const counting = a.on((ev) => { if (isWake(ev)) early++; });
    eq([await engine.checkWakeups(), early], [0, 0], 'while a turn runs, a due wake-up is not sent');
    counting();
    const afterHold = next(a, isWake);
    const afterHoldEnd = next(a, (ev) => ev.type === 'turnEnd' && ev.turnId && !String(ev.turnId).startsWith('held-'));
    await a._server.request('test/finish', { threadId: A });
    eq([!!await afterHold, !!await afterHoldEnd], [true, true], 'and it is sent once that turn has ended, without waiting for the next check');

    /* ── the settling time after a turn ── */
    timing.settleMs = 60e3;
    clock += 5 * 60e3;
    await a.send('hello');
    eq(await engine.checkWakeups(), 0, 'a wake-up is not sent within the settling time after a turn ended');
    clock += 60e3;
    const settled = next(a, (ev) => ev.type === 'turnEnd');
    eq(await engine.checkWakeups(), 1, 'it is sent once the settling time has passed');
    await settled;

    /* ── a stopped turn pauses it until a turn starts ── */
    timing.settleMs = 0;
    clock += 5 * 60e3;
    const stopStart = next(a, (ev) => ev.type === 'turnStart');
    const stopEnd = next(a, (ev) => ev.type === 'turnEnd');
    a.send('hold');
    await stopStart;
    const firedBefore = woke(A).firedAt;
    let afterStop = 0;
    const countStop = a.on((ev) => { if (isWake(ev)) afterStop++; });
    a.abort();
    const stopped = await stopEnd;
    eq([stopped && stopped.reason, woke(A), engine.wakeups(A)[0].paused, engine.wakeups(A)[0].nextAt, await engine.checkWakeups(), afterStop],
      ['aborted', { firedAt: firedBefore, pausedAt: clock }, true, 0, 0, 0],
      'when the user stops a turn, the wake-up pauses: not sent though due, and the check waiting for that turn\'s end is dropped');
    countStop();
    timing.settleMs = 60e3;
    await a.send('hello');
    eq([woke(A), engine.wakeups(A)[0].paused], [{ firedAt: firedBefore }, false], 'the next turn that starts ends the pause');
    clock += 60e3;
    const resumed = next(a, (ev) => ev.type === 'turnEnd');
    eq(await engine.checkWakeups(), 1, 'and the wake-up is sent again when due');
    await resumed;

    /* ── the token mode ── */
    on = false;
    clock += 10 * 60e3;
    let whileOff = 0;
    const countOff = a.on((ev) => { if (isWake(ev)) whileOff++; });
    eq([await engine.checkWakeups(), whileOff, fs.existsSync(fileOf(A))], [0, 0, true],
      'while the settings turn wake-ups off (the token mode), none is sent and the file stays');
    countOff();
    on = true;

    /* ── removed from the Agent map ── */
    changes.length = 0;
    eq([await engine.removeWakeup(A), fs.existsSync(fileOf(A)), fs.existsSync(fileOf(A, '.woke')), engine.wakeups(A), a.wakeup(), changes.includes(A), await a.removeWakeup()],
      [true, false, false, [], null, true, false], 'Remove deletes the wake-up and the file beside it, says so, and a second Remove finds none');

    /* ── one set during a turn is noticed when the turn ends ── */
    timing.settleMs = 60e3;
    const noticed = changeOf(A);
    set(A, { setAt: clock, prompt: 'Look again.' });
    await a.send('hello');
    eq([await noticed, engine.wakeups(A).map((x) => x.prompt)], [true, ['Look again.']], 'a wake-up set during a turn is announced when the turn ends');

    /* ── a pause left from before it was set ── */
    fs.writeFileSync(fileOf(A, '.woke'), JSON.stringify({ firedAt: clock - 3600e3, pausedAt: clock - 1800e3 }));
    set(A, { setAt: clock - 10 * 60e3, prompt: 'Set again.' });
    eq([engine.wakeups(A)[0].paused, engine.wakeups(A)[0].nextAt], [false, clock - 5 * 60e3],
      'a pause written before the wake-up was set again does not hold the new one');

    /* ── expiry of an open conversation's ── */
    set(A, { setAt: clock - 7 * 86400e3 - 1000 });
    changes.length = 0;
    eq([await engine.checkWakeups(), fs.existsSync(fileOf(A)), changes.includes(A), engine.wakeups(A)], [0, false, true, []],
      'a wake-up seven days old is deleted at the next check and not sent');
    a.dispose();

    /* ── a deleted conversation's ── */
    set(B);
    const gone = changeOf(B);
    await engine.deleteSession(B);
    eq([await gone, fs.existsSync(fileOf(B))], [true, false], 'deleting a conversation deletes its wake-up');

    /* ── the message a wake-up sent, for the page's badge ── */
    eq([engine.wakeupMessage(`${wakeup.PREFIX}Go on.`), engine.wakeupMessage(`${wakeup.PREFIX.replace('\n', '\r\n')}Go on.`), engine.wakeupMessage('Go on.'),
      engine.wakeupMessage(wakeup.PREFIX.trim())], [{ prompt: 'Go on.' }, { prompt: 'Go on.' }, null, null],
    'a message whose first line is the wake-up line is a wake-up\'s, with the prompt after it; any other is not');
  } finally {
    sub.dispose();
    await engine.dispose();
  }

  /* ── the timer ── */
  {
    const t2 = { now: () => clock, tickMs: 50, settleMs: 0 };
    const timed = createEngine(ctxOf({ wakeupTiming: t2 }));
    try {
      set(C, { setAt: clock - 10 * 60e3, prompt: 'Timer.' });
      const c = await timed.session(C, { cwd: '/w' });
      const got = await next(c, isWake);
      eq(got && timed.wakeupMessage(got.text), { prompt: 'Timer.' }, 'the engine\'s own timer sends a due wake-up without being asked');
      await next(c, (ev) => ev.type === 'turnEnd');
      c.dispose();
    } finally { await timed.dispose(); }
  }

  /* ── Show Status ── */
  {
    const part = (wakeUps, open = new Map(), more = {}) => wakeup.create({
      ctx: { env: { CODEX_HOME: home }, home, channels: () => [{ name: 'Test', env: {} }], codexSettings: () => ({ wakeUps, ...more }), wakeupTiming: { now: () => clock, tickMs: 0 } },
      log: () => {}, open, ownServers: () => [], pick: () => ({ name: 'Test', env: {} }) });
    for (const n of fs.readdirSync(plans)) fs.unlinkSync(path.join(plans, n));
    const empty = part(true);
    eq(empty.status(), ['Wake-ups: none set'], 'Show Status says when no wake-up is set');
    empty.dispose();
    set(A, { setAt: clock - 60e3, every: 10 });
    set(B, { setAt: clock - 60e3 });
    fs.writeFileSync(fileOf(B, '.woke'), JSON.stringify({ firedAt: clock - 30e3, pausedAt: clock - 10e3 }));
    const utc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    const openA = () => new Map([[A, { id: A, _channel: 'Test', _server: { info: { codexHome: home } } }]]);
    const off = part(false, openA(), { wakeUpsOff: 'mode:Essential features' });
    eq(off.status(), [
      'Wake-ups: 2 set, NOT SENT (the token mode is Essential features)',
      `  ${A}: every 10 min, next ${utc(clock + 9 * 60e3)}, until ${utc(clock - 60e3 + 7 * 86400e3)}, a window shows its conversation`,
      `  ${B}: every 5 min, paused until a turn starts, until ${utc(clock - 60e3 + 7 * 86400e3)}, no window here shows its conversation, so it is not sent`,
    ], 'Show Status lists each wake-up with its interval, next time or pause, expiry and whether a window shows its conversation, and says when none is sent');
    off.dispose();
    const why = (more) => { const p = part(false, openA(), more); try { return p.status()[0]; } finally { p.dispose(); } };
    eq([why({ wakeUpsOff: 'switch' }), why({ wakeUpsOff: 'restricted' }), why({}), part(true, openA()).status()[0]],
      ['Wake-ups: 2 set, NOT SENT (agentTower.chat.codex.wakeUps is off)', 'Wake-ups: 2 set, NOT SENT (the workspace is in Restricted Mode)',
        'Wake-ups: 2 set, NOT SENT (the token mode or agentTower.chat.codex.wakeUps turns them off)', 'Wake-ups: 2 set'],
      'the line says why none is sent: the switch of Custom, Restricted Mode, or, when the window does not say, either setting');
  }
};
