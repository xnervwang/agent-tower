// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 10,
  window: 'alone',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* A notice would come a few seconds after the start, and VS Code takes an information notification off the screen 10
       seconds after it shows, buttons or not. So both are watched for from the start, the one about being alone for 15
       seconds and the token mode's for 30. */
    const quiet = noToast(ALONE, 15000).catch((e) => e);
    /* Agent Tower's chat pages put the work plan plugin in their agents, so a first install still has a token mode to
       pick. It is asked for on the chat pages, once one sends its first message (the chat window test's token-ask), and
       never in a notification: not as the window opens on the extension just installed, nor after a reload. The main
       window below has the same profile, and does not ask either. */
    const noAsk = await noToast(ASK_TOKEN, 30000).catch((e) => e);
    check(noAsk === true, 'on a first install, with its chat pages alone, no notice asks for a token mode as the window opens', await toasts());
    const owed = await tokenAskNow();
    check(!!owed && owed.start === 'new' && owed.ask === null, 'the mode is still to be picked, left for the chat pages to ask about at their first message', owed);
    await look('token-mode-no-notice', { toasts: true, expect: 'The whole window of a first install with only Agent Tower installed, some 30 seconds after it opened. No notification at the bottom right says that some features add text to the agent\'s context and use tokens, and none asks to choose a mode; the status bar\'s right end may show the token mode entry with a dashboard icon and All.' });
    check((await quiet) === true, 'installed with nothing else that uses it, Agent Tower says nothing about being alone, as its chat pages use it', await toasts());
    const bar = await until(() => page.evaluate(() => {
      const labels = [...document.querySelectorAll('.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || '').filter((t) => /^Agent Tower/.test(t));
      return labels.length >= 2 && labels;
    }), 15000, 300);
    check(!!bar && bar.some((t) => /^Agent Tower - Conversations/.test(t)) && bar.some((t) => /^Agent Tower(?! - )/.test(t)), 'and its two entries are in the activity bar', bar);
    await look('alone-window', { expect: 'The whole window with only Agent Tower installed. The activity bar on the left has the icon of Agent Tower - Conversations (a box over two boxes), the list icon of Agent Tower and the book icon (two books standing and a third leaning on them) of Agent Tower - Agent Files, as large as the other two. No notification says that Agent Tower does nothing on its own.' });
    /* Reloaded, the window asks nothing either. */
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    check(!!await w.hostUp(before), 'the window reloads');
    check((await noToast(ASK_TOKEN, 20000).catch((e) => e)) === true, 'and after the reload no notice asks for a token mode', await toasts());
    const still = await tokenAskNow();
    check(!!still && still.start === 'new' && still.ask === null, 'the mode still owed', still);
  })(); },
};
