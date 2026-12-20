// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Report a problem on a Claude Code page closes as soon as it is sent, as Claude Code's panel's box does, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * helper/stand-in-profiles/claude-close-now.js, whose answers to submit_feedback wait until a file is there
 * (CLAUDE_STAND_IN_HOLD):
 *   refused   /feedback opens the box; Send feedback closes it at once, while the program's answer still waits: no
 *             dialog, no Sending… and no notification; once the program refuses the report, an error notification says
 *             why in the panel's words, with the report's words, and no box opens; /feedback opens the box again with
 *             the words of that report
 *   sent      Send feedback closes it at once again; the thanks with the report's id comes in a notification, and
 *             /feedback then opens an empty box, which Esc closes
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FEEDBACK_ID } = require('../helper/stand-in-profiles/claude-close-now');

const WORDS = 'close-now refuse: the diff view stays empty';
const REFUSED = `Couldn't send feedback: Not taken: ${WORDS}`;
const THANKS = `Thank you for your report! Feedback ID: ${FEEDBACK_ID}`;

/* In the page: the open Report a problem box, its words and buttons, and any button that says it is sending. */
function readBox() {
  const cover = document.querySelector('.cl-cover');
  const area = cover && cover.querySelector('.cl-feedback-text');
  return { open: !!area, cover: !!cover, words: area ? area.value : '', buttons: cover ? [...cover.querySelectorAll('.cl-action')].map((b) => b.textContent.trim()) : [],
    sending: [...document.querySelectorAll('button')].some((b) => /^(Sending|Saving)\u2026$/.test(b.textContent.trim())) };
}
/* In the workbench: the notifications on screen, by their words, each after the time the host puts before it. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  /* The program's answers to submit_feedback wait until this file is there: the box is seen gone before any answer. */
  const letGo = path.join(t.root, 'claude-close-now-submit');
  const c = await common.open(t, 'close-now', { CLAUDE_STAND_IN_PROFILE: 'claude-close-now', CLAUDE_STAND_IN_HOLD: `submit_feedback=${letGo}` });
  if (!c) return;
  const box = () => c.f.evaluate(readBox).catch(() => null);
  const clearNotices = async () => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await until(async () => ((await notices(page)).length === 0 ? true : null), 5000, 200);
  };
  /* /feedback, with `words` after it or none, and Enter: the box once it is open. */
  const openBox = async (words = '') => {
    await c.f.fill('#input', words ? `/feedback ${words}` : '/feedback');
    await c.f.press('#input', 'Enter');
    return until(async () => {
      const b = await box();
      if (b && b.open) return b;
      if ((await c.f.evaluate(() => document.getElementById('input').value.trim()).catch(() => '')).startsWith('/feedback')) await c.f.press('#input', 'Enter');
      return null;
    }, 10000, 300);
  };
  const send = () => c.f.locator('.cl-cover .cl-feedback-actions > button.primary').click({ timeout: 5000 });
  const gone = () => until(async () => { const b = await box(); return b && !b.cover ? b : null; }, 3000, 50);
  try {
    /* A first turn starts the program, so that it has said what it does with a report. */
    const first = 'Reply with the single word ready.';
    await c.send(first);
    const read = await until(() => c.received().some((r) => r.received === first) || null, 20000, 150);
    const idle = read && await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, 20000, 150);
    check(!!idle, 'a first turn starts the program and ends', await c.state().catch(() => null));
    await clearNotices();

    /* ── refused ── */
    let b = await openBox(WORDS);
    if (!check(!!b && b.words === WORDS && b.buttons.join() === 'Cancel,Send feedback', '/feedback with words opens Report a problem with them, its buttons Cancel and Send feedback', b)) return;
    await shot('claude-close-now-01-box', { features: ['claude-close-now'], part: common.EDITOR,
      expect: `A Claude Code chat tab with the dialog "Feedback" open over the page: a box holding "${WORDS}", a line about the report being sent with Learn more, and at the bottom right the buttons Cancel and Send feedback. No notification.` });
    await send();
    b = await gone();
    const early = await notices(page);
    check(!!b && !b.sending && !fs.existsSync(letGo) && !early.some((n) => /feedback|report/i.test(n)),
      'Send feedback closes the box at once, before the program has answered: no dialog, no Sending… and no notification yet', { box: b || await box(), notices: early });
    await shot('claude-close-now-02-closed', { features: ['claude-close-now'],
      expect: 'The VS Code window with the Claude Code chat tab and no dialog over it: the conversation with its one short reply "ready" and the empty message box. No Feedback dialog, no "Sending…", no notification in the bottom right.' });
    fs.writeFileSync(letGo, '');
    const told = await until(async () => ((await notices(page)).some((n) => n.endsWith(REFUSED)) ? true : null), 15000, 100);
    b = await box();
    check(!!told && !!b && !b.cover, 'the program refusing the report, an error notification says why in the panel\'s words, with the words sent, and no box opens', { notices: await notices(page), box: b });
    await shot('claude-close-now-03-refused', { features: ['claude-close-now'], settle: 100,
      expect: `The VS Code window with the Claude Code chat tab, no dialog over it, and in the bottom right an error notification (a red mark) that reads "${REFUSED}".` });
    await clearNotices();
    b = await openBox();
    check(!!b && b.words === WORDS, '/feedback opens the box again with the words of the report that did not go, as the panel keeps them', b);

    /* ── sent ── */
    await c.f.fill('.cl-cover .cl-feedback-text', 'close-now: the second report goes');
    await send();
    b = await gone();
    check(!!b && !b.sending, 'Send feedback closes the box at once again', b || await box());
    const thanked = await until(async () => ((await notices(page)).some((n) => n.endsWith(THANKS)) ? true : null), 15000, 100);
    check(!!thanked, 'a report taken is thanked in a notification with its id, as the panel says it', await notices(page));
    await clearNotices();
    b = await openBox();
    check(!!b && b.words === '', 'once a report went, /feedback opens an empty box', b);
    await page.keyboard.press('Escape');
    check(!!await gone(), 'Esc closes it', await box());
    common.drewCleanly(check, await c.state(), 'the conversation whose reports were sent');
  } finally {
    if (!fs.existsSync(letGo)) fs.writeFileSync(letGo, '');
    await clearNotices().catch(() => {});
    await c.close();
  }
}

module.exports = { run, readBox, WORDS, REFUSED, THANKS };
