// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sign In to an Agent for Antigravity (chat/src/host/sign-in.js), for test/vscode/chat/run.js on the stand-in agy
 * (lib/agy.js), whose `login --status` answers as its environment plays (test/fake-agy.js):
 *
 *   signed in    on a channel whose agy is signed in, Sign In to an Agent for Antigravity on that channel opens no
 *                terminal: a notification says which account Antigravity is signed in as, with Sign In Again,
 *                which opens the terminal "Antigravity: Sign In (<channel>)" running the channel's program with
 *                `acp --login`, as before
 *   signed out   with FAKE_AGY_SIGNED_IN=0 the same command opens that terminal at once and says nothing
 * The channel, the terminals and the notifications are put back.
 */
const agy = require('./agy');

const CHANNEL = 'Stand-in agy';
/* The terminal Sign In to an Agent opens for that channel. */
const TERMINAL = `Antigravity: Sign In (${CHANNEL})`;
/* What the notification says: the account the stand-in's agy login --status reports, and no channel, the step's being the only one. */
const ALREADY = 'Antigravity is signed in as tester@example.com.';
const AGAIN = 'Sign In Again';
const TOAST = '.notifications-toasts .notification-toast';

/* t: { page, call, check, shot, until, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const login = [agy.FAKE_AGY, 'acp', '--login'];
  const terminals = () => call(`return vscode.window.terminals.filter((x) => (x.creationOptions || {}).name === arg).map((x) => { const o = x.creationOptions || {};
    return { shellPath: o.shellPath || "", shellArgs: Array.isArray(o.shellArgs) ? o.shellArgs : [] }; });`, TERMINAL).catch(() => []);
  /* The sign-in terminals are found by the name Sign In gave them (creationOptions.name): on Windows a terminal's name
     follows the title its program sets, so its current name may not be TERMINAL while it runs.
     closeTerminals disposes of them and resolves, with how many there were, when VS Code has said each one closed
     (onDidCloseTerminal); -1 when the window did not answer within call's own limit. */
  const closeTerminals = () => call(`const ts = vscode.window.terminals.filter((x) => (x.creationOptions || {}).name === arg);
    if (!ts.length) return 0;
    const left = new Set(ts);
    await new Promise((resolve) => {
      const sub = vscode.window.onDidCloseTerminal((x) => { left.delete(x); if (!left.size) { sub.dispose(); resolve(); } });
      for (const x of ts) x.dispose();
    });
    return ts.length;`, TERMINAL).catch(() => -1);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const toasts = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), TOAST).catch(() => []);
  const signIn = () => call('return vscode.commands.executeCommand("agentTower.chat.signIn", "antigravity", arg);', CHANNEL).catch((e) => `threw: ${(e && e.message) || e}`);
  const runs = (x) => !!x && x.shellPath === process.execPath && JSON.stringify(x.shellArgs) === JSON.stringify(login);
  try {
    await closeTerminals();
    await clear();

    // AS1. Signed in on the channel: no terminal, a notification saying so with Sign In Again.
    await k.channel({});
    const answered = await signIn();
    const told = await until(async () => (await toasts()).find((x) => x.includes(ALREADY)) || null, 20000);
    /* The command resolves after Sign In has decided: false, with no terminal created, when it only told. */
    const opened = await terminals();
    check(answered === false && !!told && opened.length === 0, `signed in on "${CHANNEL}": Sign In to an Agent for Antigravity opens no terminal and says "${ALREADY}"`,
      { answered, told, toasts: await toasts(), terminals: opened });
    if (told) {
      check(told.includes(AGAIN), `and the notification has ${AGAIN}`, told);
      await shot('antigravity-signin-01-signed-in', { features: ['antigravity-signin'], part: '.notifications-toasts',
        expect: `A notification at the bottom right says "${ALREADY}", with the time before it in square brackets such as [14:05] or [14:05 UTC], and a "${AGAIN}" button. No terminal panel opened for it.` });

      // AS2. Sign In Again opens the terminal as before.
      await page.locator(TOAST, { hasText: ALREADY }).locator('.monaco-button', { hasText: AGAIN }).first().click().catch(() => {});
      const again = await until(async () => { const x = await terminals(); return x.length === 1 ? x[0] : null; }, 15000);
      check(runs(again), `${AGAIN} opens VS Code's terminal "${TERMINAL}" running the channel's program with acp --login`, { again, all: await terminals() });
    }
    const closed = await closeTerminals();
    await clear();
    check(closed === 1 && (await terminals()).length === 0, 'and its terminal closes', { closed, left: await terminals() });

    // AS3. Not signed in on the channel: the terminal opens at once, and nothing is said.
    await k.channel({ FAKE_AGY_SIGNED_IN: '0' });
    const asked = await signIn();
    const direct = await until(async () => { const x = await terminals(); return x.length === 1 ? x[0] : null; }, 20000);
    check(runs(direct) && !(await toasts()).some((x) => / is (?:already )?signed in\b/.test(x)),
      `not signed in on "${CHANNEL}": Sign In to an Agent for Antigravity opens "${TERMINAL}" running acp --login, and says nothing`, { asked, direct, toasts: await toasts() });
  } finally {
    await closeTerminals();
    await clear();
    await k.putBack(was);
  }
}

module.exports = { run };
