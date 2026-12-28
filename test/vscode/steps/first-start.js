// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 20,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const r = await src('return src.result;');
    check(!!r && r.accepted, 'the stand-in source is registered with Agent Tower', r);

    check(swLimit() === 32, 'VS Code\'s service-worker.js starts with the request limit at 32', { appRoot, limit: swLimit() });
    const lim = await toastWith(ASK_LIMIT, 30000);
    /* The token mode was asked for in the alone window, on the same profile. With that step left out, it may or may not
       have been asked there before the window closed, so this window may ask. */
    if (done.has('alone')) check(!(await toasts()).some((x) => x.text.includes(ASK_TOKEN)), 'this window, on the same profile as the one in the alone step, does not ask for a token mode in a notice either', await toasts());
    const want = linux ? ['Raise it this time', 'Leave it'] : ['Raise it, now and after updates', 'Raise it this time', 'Leave it'];
    check(!!lim && sameList(lim.buttons, want), `with agentTower.webviewRequestLimit at ask, a notice asks whether to raise VS Code's request limit, with ${want.join(', ')}`, lim || await toasts());
    if (lim && linux) check(/too many open files can crash a window/.test(lim.text), 'on Linux it says why VS Code has the limit there', lim.text);
    check(!!lim && /^\[[^\]]+\] /.test(lim.text) && !/^\[[^\]]+\] Agent Tower:/.test(lim.text),
      'its text starts with the time and then the question, with no Agent Tower: before it, as VS Code names the source below', lim && lim.text);
    await look('request-limit-notice', { toasts: true, expect: `A notification asking whether to raise the limit on requests in flight for webview tabs to 1000000 in VS Code's own files, with the buttons ${want.join(', ')}. ${linux ? 'It also says VS Code added the limit for Linux, where too many open files can crash a window. ' : ''}The text starts with the time and this machine's zone in brackets, such as [14:05 UTC], then Webview tabs across all VS Code windows, with no Agent Tower: in front. Source: Agent Tower is written at the bottom left. No text cut off.` },
      toastLoc(ASK_LIMIT));
    await press(ASK_LIMIT, 'Raise it this time');
    check(!!await until(() => swLimit() === 1000000, 20000, 250), 'Raise it this time raises the limit to 1000000 in VS Code\'s service-worker.js', swLimit());
    const said = await toastWith('request limit is now 1000000', 15000);
    check(!!said && /Quit and reopen VS Code/.test(said.text), 'and says to quit and reopen VS Code for it to apply', said || await toasts());
    check(await userValue('agentTower.webviewRequestLimit') === null, 'and leaves the setting at ask, so the next VS Code build is asked about again');
  })(); },
};
