// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A chat tab VS Code brings back with its window keeps the bell of a reply not looked at yet on its icon, the icon
   VS Code saved with it (chat/src/host/logo.js), with nothing after its title, until it is clicked: read in the tab
   strip without clicking it, 10 and 20 seconds after the reload, as the acceptance check read it. */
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
    check(labels.every((x) => !!x && x.label === before && !x.active && isUnread(x.icon)), `after the reload the tab restored behind notes.txt, not clicked, still says "${before}" with the bell on its icon, 10 and 20 seconds on`, { before, after: labels });
    check(!(await pages()).includes(id), 'and its page has not been made: the tab was not looked at', await pages());
    /* The stand-in app-server lists only the threads written to its file, not one it started, so after the reload
       the session list has no row for the conversation until its tab is opened; the row is not read here. */
    await look('cx-restored-envelope', { expect: `The window after a reload: notes.txt in front in the editor area, and among the tabs one titled ${before}, behind it, with nothing after its title and a small white bell edged in black on its icon's bottom right corner.` });
    await page.locator('.tabs-container .tab', { hasText: 'Envelope check' }).first().click();
    const clicked = await until(async () => { const x = await tabNow(); return x && x.active && /tab-[A-Za-z]+-/.test(x.icon) && !isUnread(x.icon) && !x.label.includes(COLOUR) && !x.label.includes(TEXT) ? x : null; }, 20000, 300);
    check(!!clicked, 'clicked, the tab comes to the front and its icon loses the bell', clicked || await tabNow());
  })(); },
};
