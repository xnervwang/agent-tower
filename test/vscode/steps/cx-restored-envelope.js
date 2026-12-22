// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A chat tab VS Code brings back with its window, behind another: with a reply not looked at yet, its title has
   nothing after it, 10 and 20 seconds after the reload and not clicked, its page not made, as the acceptance check read
   it. Agent Tower puts it under its title in the background (chat/src/host/restored-names.js), a tab not shown since,
   which VS Code draws with the outlined letter of a conversation not started until its page is made: the bell its icon
   had before the reload (chat/src/host/logo.js) is not on it meanwhile, and the step notes what icon it has. Clicked,
   it comes to the front, read, with its own icon and no bell. */
module.exports = {
  order: 1090,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await cxClear();
    const id = await cxStart('Envelope check');
    if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
    await showSessions('agentTower.sessions');
    const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
    if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
    if (!check(await cxBehind(id), 'set up: notes.txt opens in front of its tab, in its group', await cxTabs())) return;
    await sleep(1000);
    await cxSend(id, 'Say what you found');
    const { isUnread, tabIconFile } = require('./chat/lib/tab-icons');
    const tabNow = async () => { const x = await cxTab(id); return x ? { ...x, icon: await tabIconFile(page, x.label) } : null; };
    const told = await until(async () => { const x = await tabNow(); return x && isUnread(x.icon) ? x : null; }, 20000, 300);
    if (!check(!!told && !told.active && told.label === 'Envelope check', 'its reply in the tab behind notes.txt puts the bell on the tab\'s icon, and nothing after its title', told || await tabNow())) return;
    check(!!await cxRowWait(id, (r) => r.unread && r.envelope, 15000), 'and its row in the session list has the bell', await cxRow(id));
    const before = told.label;
    await cxReload();
    const pages = () => chatTest('return t.chatPages();').catch(() => []);
    const labels = [];
    for (const ms of [10000, 10000]) {
      await sleep(ms);
      labels.push(await tabNow());
    }
    check(labels.every((x) => !!x && x.label === before && !x.active && !x.label.includes(COLOUR) && !x.label.includes(TEXT)), `after the reload the tab restored behind notes.txt, not clicked, still says "${before}" with nothing after it, 10 and 20 seconds on`, { before, after: labels });
    note(`cx-restored-envelope: the icon file of the restored tab before its page is made: ${JSON.stringify(labels.map((x) => x && x.icon))}`);
    check(!(await pages()).includes(id), 'and its page has not been made: the tab was not looked at', await pages());
    /* The stand-in app-server lists only the threads written to its file, not one it started, so after the reload
       the session list has no row for the conversation until its tab is opened; the row is not read here. */
    await look('cx-restored-envelope', { expect: `The window after a reload: notes.txt in front in the editor area, and among the tabs one titled ${before}, behind it, with nothing after its title; its icon is Codex's X in a green frame, the icon of a tab whose page is not made yet.` });
    await page.locator('.tabs-container .tab', { hasText: 'Envelope check' }).first().click();
    const clicked = await until(async () => { const x = await tabNow(); return x && x.active && /tab-[A-Za-z]+-/.test(x.icon) && !isUnread(x.icon) && !x.label.includes(COLOUR) && !x.label.includes(TEXT) ? x : null; }, 20000, 300);
    check(!!clicked, 'clicked, the tab comes to the front and its icon loses the bell', clicked || await tabNow());
  })(); },
};
