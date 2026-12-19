// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Run in background on a Claude Code call's card when the call does not move, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/t2-cards-bg.js), whose profile
 * (stand-in-profiles/t2-cards-bg.js) answers the first background_tasks request with an error and the next as for a
 * call no longer in the foreground. A command running in the foreground that the program could move has Run in
 * background as words at the right end of its card's head, and a subagent beside it has the button framed at the right
 * of a line of its own under its card's head, as the Claude Code panel's new look draws each. After the first click on
 * the command's button, the card says under its command "Couldn’t move this to the background. Try again." and keeps
 * the button; the second says "Couldn’t move this to the background. It may have just finished or already be running in
 * the background." and the button goes. Once the command ends, the words go with it.
 */
const C = require('./t2-cards');

const FAILED = 'Couldn’t move this to the background. Try again.';
const NOT_FOUND = 'Couldn’t move this to the background. It may have just finished or already be running in the background.';

/* The card of call `name` (Bash by default): its state, whether Run in background shows, and the words it gives for
   why; where the button is (on the head, or on a line drawn right after the head), how far its right edge is from the
   right edge of what holds it, whether it is framed; whether the words are drawn under the card's command, and with a
   sign before them. */
function readCall(name = 'Bash') {
  const r = [...document.querySelectorAll('#log .tool:not(.other)')].find((x) => (x.querySelector('.tool-name') || {}).textContent === name);
  if (!r) return null;
  const head = r.querySelector('.tool-head');
  const b = r.querySelector('.tool-bg');
  const note = r.querySelector('.tool-bg-note');
  const body = r.querySelector('.tool-body');
  const box = b && b.parentElement;
  const s = b ? getComputedStyle(b) : null;
  /* The last element drawn before the line that holds the button, skipping elements that are not drawn. */
  let before = box && box.previousElementSibling;
  while (before && before !== head && !before.getClientRects().length) before = before.previousElementSibling;
  return { state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', button: !!b && !b.hidden && b.getClientRects().length > 0, busy: !!b && b.getAttribute('aria-disabled') === 'true',
    note: note ? note.textContent.trim() : '', noteShown: !!note && !note.hidden && note.getClientRects().length > 0 && !!note.textContent.trim(),
    onHead: !!b && !!head && head.contains(b), ownLine: !!box && box !== head && box.classList.contains('tool-bg-line') && before === head,
    rightGap: b && box ? Math.round(box.getBoundingClientRect().right - b.getBoundingClientRect().right) : null, framed: !!s && parseFloat(s.borderTopWidth) >= 1,
    afterCommand: !!note && !!body && body.getClientRects().length > 0 && note.getBoundingClientRect().top >= body.getBoundingClientRect().bottom - 1,
    sign: !!note && getComputedStyle(note, '::before').content !== 'none' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { check, shot, until, sleep, folder } = t;
  const { SLEEP, HELPER } = C.turnOf('t2-cards-bg');
  const release = `.t2-cards-bg-${Date.now()}`;
  const conv = await C.open(t, { channel: 'Stand-in background', profile: 't2-cards-bg' });
  if (!conv) return;
  const { f } = conv;
  try {
    await C.send(f, `[turn:t2-cards-bg] ${release}`);
    const can = await until(async () => { const c = await f.evaluate(readCall); return c && c.state === 'running' && c.button ? c : null; }, 30000, 300);
    if (!check(!!can, 'a command running in the foreground that the program could move has Run in background on its card', await f.evaluate(readCall))) return;

    // TG0. Where each card has it, as the Claude Code panel's new look draws it: the command's on its head, at its right
    // end, unframed; the subagent's framed, at the right of its own line just under its head.
    const agent = await until(async () => { const c = await f.evaluate(readCall, 'Agent'); return c && c.state === 'running' && c.button ? c : null; }, 15000, 300);
    check(can.onHead && !can.framed && can.rightGap !== null && can.rightGap <= 12, 'the command\'s Run in background is unframed words at the right end of its card\'s head', can);
    check(!!agent && agent.ownLine && !agent.onHead && agent.framed && agent.rightGap !== null && agent.rightGap <= 2,
      'the subagent\'s Run in background is a framed button at the right of its own line just under its card\'s head', agent || await f.evaluate(readCall, 'Agent'));
    await shot('cards-bg-00-lines', { features: ['claude-card-background'],
      expect: `The Bash card "${SLEEP.description}" running, "Run in background" in blue words at the right end of its head; under it the Agent card "${HELPER.description}" running, and right under that card's head, at the right, a framed "Run in background" button on a line of its own.` });

    // TG1. The program could not carry it out: the card says so and keeps the button.
    await C.tap(f, '#log .tool .tool-head .tool-bg:not([hidden])');
    const failed = await until(async () => { const c = await f.evaluate(readCall); return c && c.note === FAILED && !c.busy ? c : null; }, 15000, 300);
    check(!!failed && failed.noteShown && failed.button && failed.afterCommand && failed.sign && failed.state === 'running', `the card says under its command "${FAILED}", with the error sign before it, and keeps Run in background`, failed || await f.evaluate(readCall));
    await shot('cards-bg-01-failed', { features: ['claude-card-background'],
      expect: `A Bash card "${SLEEP.description}" still running (its dot orange, not green; its command "${SLEEP.command}" shown under it; "Working…" below), "Run in background" at the right end of its head, and under the command one line "${FAILED}" with a red error sign before it. No error card.` });

    // TG2. The call no longer runs in the foreground: the card says so and the button goes.
    await C.tap(f, '#log .tool .tool-head .tool-bg:not([hidden])');
    const gone = await until(async () => { const c = await f.evaluate(readCall); return c && c.note === NOT_FOUND ? c : null; }, 15000, 300);
    check(!!gone && gone.noteShown && gone.afterCommand && !gone.sign && !gone.button, `a second click says "${NOT_FOUND}" under the command, with no sign, and the button goes`, gone || await f.evaluate(readCall));
    await shot('cards-bg-02-not-found', { features: ['claude-card-background'],
      expect: `The same Bash card, now with no "Run in background" on its head; under its command, the line "${NOT_FOUND}" in full, with no sign before it.` });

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
