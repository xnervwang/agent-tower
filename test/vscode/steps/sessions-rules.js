// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 820,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await setting('agentTower.sessions.hideBackground', false);
    const kid = await slWait((r) => { const u = r.filter((x) => x.section === 'ungrouped'); const i = u.findIndex((x) => x.title === SLT.kid); return i > 0 && u[i - 1].title === SLT.run && parseInt(u[i].indent, 10) > 8; });
    check(!!kid, 'with agentTower.sessions.hideBackground off, a sub-agent is shown, indented under the conversation that started it', kid && kid.filter((x) => x.section === 'ungrouped').map((x) => [x.title, x.indent]));
    await slAway();
    await look('sessions-background', { expect: 'A sub-agent listed straight under Fix the sessions page filter, indented further than the other rows.' }, sidebarBox());
    await setting('agentTower.sessions.hideBackground', null);
    await setting('agentTower.sessions.archiveAfterDays', 25);
    const archived = await slWait((r) => slFind(r, SLT.month, 'archived') && slFind(r, SLT.weeks, 'ungrouped'), 15000);
    check(!!archived && !!slFind(archived, SLT.ocOld, 'archived'), 'with agentTower.sessions.archiveAfterDays 25, a conversation inactive for a month is archived at once but one inactive for three weeks is not; '
      + 'one archived 60 days ago is not deleted at 90 days', archived && archived.filter((x) => [SLT.month, SLT.weeks, SLT.ocOld].includes(x.title)).map((x) => [x.title, x.section]));
    /* With deleteAfterDays at 65, Quiet for a month, archived just now, has 65 days left, and Archived long ago,
       archived 60 days ago, has 5, so that only the second is in the warning colour. */
    await setting('agentTower.sessions.deleteAfterDays', 65);
    const archivedTimes = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')].map((r) => {
      const t = r.querySelector('.sl-time'), n = t.querySelector('.sl-time-n');
      return { title: r.querySelector('.sl-title').textContent, time: t.textContent, n: n ? n.textContent : '', first: t.firstChild === n,
        soon: t.classList.contains('sl-time-soon'), color: getComputedStyle(t).color };
    }));
    const countdown = await until(async () => {
      const rows = await archivedTimes(), month = rows.find((x) => x.title === SLT.month), old = rows.find((x) => x.title === SLT.ocOld);
      return month && old && month.time === '65d left' && old.time === '5d left' ? { month, old } : null;
    }, 10000, 300);
    check(!!countdown && countdown.month.first && countdown.old.first && countdown.month.n === '65d' && countdown.old.n === '5d' && !countdown.month.soon && countdown.old.soon
      && countdown.old.color !== countdown.month.color,
    'in Archived each row ends with how long is left before the list deletes it, the number first in its fixed-width column, and at 7d or less in the warning colour', countdown || await archivedTimes());
    await slOpen('Archived sessions');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    await look('sessions-archived-countdown', { expect: 'The ARCHIVED SESSIONS section, open, with Quiet for a month ending with "65d left" and Archived long ago with the dark OpenCode logo ending with "5d left" in the theme\'s warning colour (yellow or orange), brighter than the grey "65d left".' }, sidebarBox());
    await slRowLoc(SLT.ocOld, 'archived').hover();
    const deleting = await until(async () => { const t = await slHover(); return /Deleted on .+ \(in 5 days\): 65 days after it was archived or last active, whichever is later/.test(t) && t; }, 5000, 200);
    check(!!deleting, 'the hover box of Archived long ago gives the deletion date and the rule at 65 days', deleting || await slHover());
    await look('sessions-archived-hover', { pointer: true, expect: 'A hover box next to the row Archived long ago in ARCHIVED SESSIONS, saying OpenCode · Archived sessions, its session ID and times, and a line beginning Deleted on with a date five days from now, "(in 5 days)", and that it is deleted 65 days after it was archived or last active, whichever is later.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await setting('agentTower.sessions.deleteArchived', false);
    await setting('agentTower.sessions.deleteAfterDays', 30);
    await sleep(3000);
    check(!(await calls('opencode')).some((c) => c[0] === 'delete'), 'with agentTower.sessions.deleteArchived off nothing is deleted, even at 30 days');
    const kept = await until(async () => { const old = (await archivedTimes()).find((x) => x.title === SLT.ocOld); return old && !/left/.test(old.time) && old; }, 8000, 300);
    await slRowLoc(SLT.ocOld, 'archived').hover();
    const notDeleted = await until(async () => { const t = await slHover(); return /Not deleted automatically: agentTower\.sessions\.deleteArchived is off/.test(t) && t; }, 5000, 200);
    check(!!kept && /^\d+(mo|d)$/.test(kept.time) && !kept.soon && !!notDeleted,
      'and an archived row then shows how long ago it was last active, with its hover saying it is not deleted automatically', { kept, hover: notDeleted || await slHover() });
    await page.mouse.move(5, 5);
    await setting('agentTower.sessions.deleteArchived', null);
    const deleted = await until(async () => (await calls('opencode')).some((c) => c[0] === 'delete' && sameList(c[1], ['oc-old'])), 15000, 300);
    check(!!deleted && !!await slWait((r) => !slFind(r, SLT.ocOld)), 'and with it on again, one archived for 60 days is deleted at agentTower.sessions.deleteAfterDays 30');
    for (const k of ['archiveAfterDays', 'deleteAfterDays']) await setting(`agentTower.sessions.${k}`, null);
  })(); },
};
