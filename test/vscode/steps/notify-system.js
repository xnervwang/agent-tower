// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/*
 * agentTower.systemNotifications in a real window: the Conversations list's page stands in for the browser's
 * Notification, recording what it is asked to put up, and the window is made to report no focus through the focus a
 * window test sets (src/views.js windowFocused; the main window starts with AGENT_TOWER_TEST_FOCUS=1). The page's own
 * Notification.permission, before the stand-in replaces it, goes into notification-permission.json in the run's
 * folder.
 */
module.exports = {
  order: 535,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    const NSYS = 'Waits while you are away', NSYS2 = 'Waits until you come back', NDENIED = 'Waits with no permission', NOFF = 'Waits with the setting off';
    const away = (on) => call('globalThis.__agentTowerTestFocused = arg; return true;', !on);
    await openNotes();
    await clearToasts();
    await showSessions('agentTower.sessions');
    const real = await sl.evaluate(() => (typeof window.Notification === 'function' ? window.Notification.permission : 'unsupported'));
    note(`Notification.permission on the Conversations list's page here (${process.platform}): ${real}`);
    fs.writeFileSync(path.join(out, 'notification-permission.json'), JSON.stringify({ platform: process.platform, page: 'agentTower.sessions', permission: real }, null, 2) + '\n');
    /* The stand-in: what it was asked to put up, and what was taken down. */
    const stand = (permission) => sl.evaluate((p) => {
      window.__sys = window.__sys || { shown: [], closed: [] };
      class Stand {
        constructor(title, o) { this.title = title; this.body = o && o.body; this.tag = o && o.tag; window.__sys.shown.push(this); }
        close() { window.__sys.closed.push(this.tag); }
      }
      Stand.permission = p;
      window.Notification = Stand;
      return true;
    }, permission);
    const shownNow = () => sl.evaluate(() => window.__sys.shown.map((n) => ({ title: n.title, body: n.body, tag: n.tag })));
    const closedNow = () => sl.evaluate(() => window.__sys.closed.slice());
    const shownFor = (title, ms = 15000) => until(async () => (await shownNow()).find((n) => n.title === title) || null, ms, 300);
    await stand('granted');
    await setting('agentTower.systemNotifications', true);
    await away(true);
    await settle();

    await addConv(conv('n-sys', NSYS, 'working', 'working'));
    await patch('n-sys', { state: 'prompt', activity: 'waiting' });
    const one = await shownFor(NSYS);
    check(!!one && one.body === 'Codex needs your answer.', 'with the window not focused, the page puts up a notification of the operating system with the conversation\'s title and Claude Code\'s words for the agent',
      { one, shown: await shownNow() });
    check(await noToast(NSYS, 3000), 'and the window shows no notification of its own while it has no focus');
    check((await shownNow()).filter((n) => n.title === NSYS).length === 1, 'only one is put up for it', await shownNow());
    await sl.evaluate((t) => { const n = window.__sys.shown.find((x) => x.title === t); if (n && typeof n.onclick === 'function') n.onclick(); }, NSYS);
    check(!!await frontIs(NSYS), 'a click on it brings the conversation\'s tab to the front', await frontTab());

    await openNotes();
    await addConv(conv('n-sys2', NSYS2, 'working', 'working'));
    await patch('n-sys2', { state: 'prompt', activity: 'waiting' });
    const two = await shownFor(NSYS2);
    check(!!two, 'the next wait while away gets one too', await shownNow());
    await away(false);
    const down = await until(async () => (await closedNow()).includes(two && two.tag) || null, 10000, 300);
    check(!!down, 'once the window has the focus again, the notification of the operating system is taken down', await closedNow());
    check(!!await toastWith(`"${NSYS2}" is waiting for you.`, 10000), 'and the window shows what it kept, as without the setting', await toasts());
    await look('notify-system', { toasts: true, expect: `Back in the window after a notification of the operating system: a notification at the bottom right reading "${NSYS2}" is waiting for you, with Open and Dismiss, as the window shows one without the setting.` },
      toastLoc(`"${NSYS2}" is waiting for you.`));
    await clearToasts();

    await stand('denied');
    await setting('agentTower.systemNotifications', false);
    await setting('agentTower.systemNotifications', true);
    await away(true);
    await settle();
    const before = (await shownNow()).length;
    await addConv(conv('n-denied', NDENIED, 'working', 'working'));
    await patch('n-denied', { state: 'prompt', activity: 'waiting' });
    await sleep(6000);
    check((await shownNow()).length === before, 'with the page\'s permission anything but granted, none is put up', await shownNow());

    await stand('granted');
    await setting('agentTower.systemNotifications', false);
    await settle();
    await addConv(conv('n-off', NOFF, 'working', 'working'));
    await patch('n-off', { state: 'prompt', activity: 'waiting' });
    await sleep(6000);
    check(!(await shownNow()).some((n) => n.title === NOFF), 'with agentTower.systemNotifications off, none is put up', await shownNow());

    await away(false);
    await call('delete globalThis.__agentTowerTestFocused; return true;');
    await setting('agentTower.systemNotifications', undefined);
    await clearToasts();
    await openNotes();
  })(); },
};
