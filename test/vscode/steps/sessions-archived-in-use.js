// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* An archived conversation of each agent that is in use: open in a tab here (Codex), in its agent's sidebar here
   (Claude Code) and in a terminal (OpenCode). Archived, each shows the time since its last message rather than the
   time left; written in, it stays in Archived, and only Unarchive takes it back to Ungrouped. The three are added for
   this step and taken out at its end, so that the steps after it see the list they had. */
module.exports = {
  order: 680,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const R = { codex: 'Back in use in a tab', claude: 'Back in use in the sidebar', opencode: 'Back in use in a terminal' };
    const at = Date.now();
    const quiet = (id, title, more = {}) => conv(id, title, 'idle', 'stopped', false, Object.assign({ running: false, lastActiveAt: at - 3 * DAY, lastUserAt: at - 3 * DAY }, more));
    const mine = await src('return src.conversations();');
    const others = { claude: await src('return src.othersOf(arg);', 'claude'), opencode: await src('return src.othersOf(arg);', 'opencode') };
    const setOther = (which, list) => src('return src.setOther(arg[0], arg[1]);', [which, list]);
    await conversations([...mine, quiet('re-cx', R.codex)]);
    await setOther('claude', [...others.claude, quiet('re-cc', R.claude)]);
    const term = [{ kind: 'terminal', label: 'terminal pts/4', detail: ['opencode in /work/expense-tracker'], running: false }];
    await setOther('opencode', [...others.opencode, quiet('re-oc', R.opencode, { elsewhere: term })]);
    await openConv('re-cx');
    await src('return src.showIn(arg[0], arg[1]);', ['claude', ['re-cc']]);
    const listed = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'ungrouped')) && slFind(r, R.codex).stripe === 'here'
      && slFind(r, R.claude).stripe === 'here' && slFind(r, R.opencode).stripe === 'elsewhere');
    check(!!listed, 'three conversations in Ungrouped: open in a tab here, in the sidebar here and in a terminal', listed && listed.filter((x) => Object.values(R).includes(x.title)));
    for (const t of Object.values(R)) await slAct(t, 'archive');
    const archived = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'archived')));
    check(!!archived, 'Archive moves the three to Archived');
    await slOpen('Archived sessions');
    const timeOf = (t) => sl.evaluate((x) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')].find((y) => y.querySelector('.sl-title').textContent === x);
      return r ? r.querySelector('.sl-time').textContent : '';
    }, t);
    const times = await until(async () => { const v = await Promise.all(Object.values(R).map(timeOf)); return v.every((x) => x === '3d') && v; }, 10000, 300);
    check(!!times, 'archived while in use, each row ends with the time since its last message, 3d, not with the time left before it is deleted',
      times || await Promise.all(Object.values(R).map(timeOf)));
    /* hover() first scrolls a row that is out of the list's view into it, and the page takes its hover box down on a
       scroll. That scroll can reach the page after the pointer has reached the row, which it then rests on: no box
       opens until the pointer moves again. So each row is brought into view before the pointer goes to it, and while
       no box says why the row is kept, the pointer leaves the rows and comes back, three times at most. */
    const hovers = [], shown = [];
    for (const [t, why] of [[R.codex, 'it is open in this window'], [R.claude, 'it is open in this window'], [R.opencode, 'it is open in terminal pts/4']]) {
      const row = slRowLoc(t, 'archived');
      let said = false;
      for (let i = 0; i < 3 && !said; i++) {
        if (i) await slAway();
        await row.scrollIntoViewIfNeeded();
        await sleep(300);
        await row.hover();
        said = await until(async () => { const h = await slHover(); return h.includes(`Not deleted while ${why}`) && h; }, 5000, 200);
      }
      hovers.push(said);
      shown.push(said || { box: await slHover() });
    }
    check(hovers.every(Boolean), 'and the hover box of each says it is not deleted while it is open, here or in the terminal, with the date it is due', shown);
    await page.mouse.move(5, 5);
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    await look('sessions-archived-in-use', { expect: 'The ARCHIVED SESSIONS section, open, with Back in use in a tab (blue Codex square), Back in use in the sidebar (orange Claude Code circle) and Back in use in a terminal (dark OpenCode square, dimmed, with an outlined stripe). The first two have the solid blue stripe of a conversation open in this window. All three end with "3d" in grey, and none of them says "left".' }, sidebarBox());
    /* The user writes in each: in the tab, in the sidebar, and in the terminal. */
    const wrote = Date.now();
    await patch('re-cx', { lastUserAt: wrote, lastActiveAt: wrote });
    await setOther('claude', [...others.claude, quiet('re-cc', R.claude, { lastUserAt: wrote, lastActiveAt: wrote })]);
    await setOther('opencode', [...others.opencode, quiet('re-oc', R.opencode, { lastUserAt: wrote, lastActiveAt: wrote, elsewhere: term })]);
    /* The list reads the conversations again a few times while the step waits, so that a move out of Archived would
       have shown by then. */
    await sleep(4000);
    const kept = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'archived') && !slFind(r, t, 'ungrouped')));
    check(!!kept, 'written in, in its tab, in its sidebar or in the terminal, each of the three stays in Archived',
      kept ? kept.filter((x) => Object.values(R).includes(x.title)) : await slRows().catch(() => null));
    for (const t of Object.values(R)) await slAct(t, 'unarchive');
    const back = await slWait((r) => Object.values(R).every((t) => slFind(r, t, 'ungrouped') && !slFind(r, t, 'archived')));
    check(!!back, 'and Unarchive takes each back to Ungrouped',
      back ? back.filter((x) => Object.values(R).includes(x.title)) : await slRows().catch(() => null));
    await conversations(mine);
    await setOther('claude', others.claude);
    await setOther('opencode', others.opencode);
    await src('return src.showIn(arg[0], arg[1]);', ['claude', []]);
    await src('return src.close(arg);', 're-cx');
    check(!!await slWait((r) => !Object.values(R).some((t) => slFind(r, t))), 'the three are gone from the list again');
  })(); },
};
