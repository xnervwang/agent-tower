// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 420,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    /* A stop with an unread reply is announced only for a conversation some window shows (src/attention.js hushed), and a
       window does not announce one it shows itself (tell): shown in no window, it gets no notification; shown in another
       window, this one announces it. That other window is a stand-in's attention file reporting it shown there. */
    await patch('n-fin', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NFIN, 9000), 'a conversation no window shows that stops with a reply not read is not announced');
    await patch('n-fin', { state: 'working', activity: 'working', unseen: false });
    const elsewhere = path.join(profile.shared, 'attention', `${Date.now().toString(36)}-0e0e0e0e.json`);
    const shownThere = (stopped) => {
      fs.mkdirSync(path.dirname(elsewhere), { recursive: true });
      fs.writeFileSync(elsewhere, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], needs: [], quiet: [],
        items: [{ sourceId: 'codex', sessionId: 'n-fin', title: NFIN, state: stopped ? 'unread' : 'working', activity: stopped ? 'stopped' : 'working',
          unseen: stopped, here: true, lastActiveAt: Date.now() }] }));
    };
    try {
      shownThere(false);
      await settle();
      const before = await bell();
      const at = Date.now();
      await patch('n-fin', { state: 'unread', activity: 'stopped', unseen: true });
      shownThere(true);
      if (canFocus) {
        check(await noToast(NFIN, 3500), 'a conversation shown in another window that stops with a reply not read is not announced at once');
        const t = await toastWith(`"${NFIN}" finished.`, 12000);
        check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), `but once it has stayed stopped for five seconds, the notification says it finished (after ${Math.round((Date.now() - at) / 1000)} s), with Open and Dismiss`, t || await toasts());
        await look('notify-finished', { toasts: true, expect: 'A notification: "Finished a turn" finished., with Open and Dismiss. The status bar entry counts no more than before.' }, toastLoc(`"${NFIN}" finished.`));
      } else check(await noToast(NFIN, 9000), 'with no window focused, a conversation that stops is not announced');
      await settle();
      check((await bell()) === before, 'and the status bar does not count it, since its notification covers it', { before, now: await bell() });
    } finally {
      fs.rmSync(elsewhere, { force: true });
    }
  })(); },
};
