// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Run in background on a Claude Code call's card when the call does not move, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/t2-cards-bg.js), whose profile
 * (stand-in-profiles/t2-cards-bg.js) answers the first background_tasks request with an error and the next as for a
 * call no longer in the foreground. A command running in the foreground that the program could move has Run in
 * background on its card's head. The first click says under the head "Couldn’t move this to the background. Try
 * again." and keeps the button; the second says "Couldn’t move this to the background. It may have just finished or
 * already be running in the background." and the button goes. Once the command ends, the words go with it.
 */
const C = require('./t2-cards');

const FAILED = 'Couldn’t move this to the background. Try again.';
const NOT_FOUND = 'Couldn’t move this to the background. It may have just finished or already be running in the background.';

/* The Bash call's card: its state, whether Run in background shows, and the words under its head. */
function readCall() {
  const r = [...document.querySelectorAll('#log .tool:not(.other)')].find((x) => (x.querySelector('.tool-name') || {}).textContent === 'Bash');
  if (!r) return null;
  const b = r.querySelector('.tool-bg');
  const note = r.querySelector('.tool-bg-note');
  return { state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', button: !!b && !b.hidden && b.getClientRects().length > 0, busy: !!b && b.getAttribute('aria-disabled') === 'true',
    note: note ? note.textContent.trim() : '', noteShown: !!note && !note.hidden && note.getClientRects().length > 0 && !!note.textContent.trim() };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { check, shot, until, sleep, folder } = t;
  const { SLEEP } = C.turnOf('t2-cards-bg');
  const release = `.t2-cards-bg-${Date.now()}`;
  const conv = await C.open(t, { channel: 'Stand-in background', profile: 't2-cards-bg' });
  if (!conv) return;
  const { f } = conv;
  try {
    await C.send(f, `[turn:t2-cards-bg] ${release}`);
    const can = await until(async () => { const c = await f.evaluate(readCall); return c && c.state === 'running' && c.button ? c : null; }, 30000, 300);
    if (!check(!!can, 'a command running in the foreground that the program could move has Run in background on its card', await f.evaluate(readCall))) return;

    // TG1. The program could not carry it out: the card says so and keeps the button.
    await C.tap(f, '#log .tool .tool-bg:not([hidden])');
    const failed = await until(async () => { const c = await f.evaluate(readCall); return c && c.note === FAILED && !c.busy ? c : null; }, 15000, 300);
    check(!!failed && failed.noteShown && failed.button && failed.state === 'running', `the card says under its head "${FAILED}" and keeps Run in background`, failed || await f.evaluate(readCall));
    await shot('cards-bg-01-failed', { features: ['claude-card-background'],
      expect: `A Bash card "${SLEEP.description}" still running (its dot orange, not green; its command "${SLEEP.command}" shown under it; "Working…" below), "Run in background" at the right end of its head, and right under the head one grey line "${FAILED}". No error card.` });

    // TG2. The call no longer runs in the foreground: the card says so and the button goes.
    await C.tap(f, '#log .tool .tool-bg:not([hidden])');
    const gone = await until(async () => { const c = await f.evaluate(readCall); return c && c.note === NOT_FOUND ? c : null; }, 15000, 300);
    check(!!gone && gone.noteShown && !gone.button, `a second click says "${NOT_FOUND}" under the head, and the button goes`, gone || await f.evaluate(readCall));
    await shot('cards-bg-02-not-found', { features: ['claude-card-background'],
      expect: `The same Bash card with no "Run in background" on its head now, and under the head the grey line "${NOT_FOUND}", whole, not cut off.` });

    // TG3. The command ends, and the words go.
    C.putFiles(folder, { [release]: '' });
    const ended = await until(async () => { const c = await f.evaluate(readCall); return c && c.state === 'done' ? c : null; }, 20000, 300);
    check(!!ended && !ended.noteShown && !ended.button, 'once the command ends, the words go with the button', ended || await f.evaluate(readCall));
  } finally {
    C.putFiles(folder, { [release]: '' });
    await conv.close();
    await sleep(300);
  }
}

module.exports = { run };
