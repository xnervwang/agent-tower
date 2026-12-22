// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1000,
  window: 'cc-earlier',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await showSessions('agentTower.sessions');
    const { ids, titles } = seeded;
    /* A row of Recently closed repeats one of another section, so only those of the other sections are looked at here. */
    const rows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].filter((r) => r._row).map((r) => ({ s: r._row.s, id: r._row.id, title: r._row.title,
      color: r._row.color || '', pinned: !!r._row.pinned, archived: !!r._row.archived, unread: !!r._row.unread,
      group: r.closest('.sl-section').querySelector('.sl-head-label').textContent }))).catch(() => []);
    const sections = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section')].map((x) => ({ label: (x.querySelector('.sl-head-label') || {}).textContent || '',
      open: x.classList.contains('sl-open') }))).catch(() => []);
    const foldedOf = (secs) => secs.find((x) => x.label === seeded.folded) || null;
    const want = (r, secs) => {
      const by = (k) => r.find((x) => x.s === 'claude-code' && x.id === ids[k]) || {};
      return by('coloured').color === 'charts.red' && by('pinned').pinned && by('archived').archived && by('grouped').group === seeded.group && by('renamed').title === titles.renamed
        && by('unread').unread && !!foldedOf(secs) && !foldedOf(secs).open;
    };
    const read = async () => ({ r: await rows(), secs: await sections() });
    const seen = await until(async () => { const x = await read(); return want(x.r, x.secs) ? x : null; }, 30000, 500) || await read();
    const got = seen.r;
    const of = (k) => got.find((x) => x.s === 'claude-code' && x.id === ids[k]) || null;
    check(!!of('coloured') && of('coloured').color === 'charts.red', 'a conversation Claude Code Plus coloured red has the red title colour in the session list', of('coloured'));
    check(!!of('pinned') && of('pinned').pinned, 'one it pinned is pinned', of('pinned'));
    if (!seeded.by) note('cc-earlier-lists: neither node:sqlite nor a Python with sqlite3 could write VS Code\'s state database here; Claude Code\'s archive and groups are not checked');
    else {
      check(!!of('archived') && of('archived').archived, 'one archived in Claude Code\'s panel is archived', of('archived'));
      check(!!of('grouped') && of('grouped').group === seeded.group, `one in the panel's group ${seeded.group} is in a group of that name`, of('grouped'));
      check(!!foldedOf(seen.secs) && !foldedOf(seen.secs).open, `the group ${seeded.folded}, folded in Claude Code's panel, starts folded`, seen.secs);
      check(!!of('unread') && of('unread').unread, 'a conversation the Claude Code panel showed as unread is unread', of('unread'));
      check(!!of('coloured') && !of('coloured').unread, 'and one whose id is in the unread list only as a cloud conversation\'s key is not', of('coloured'));
    }
    check(!!of('renamed') && of('renamed').title === titles.renamed, 'one renamed in Claude Code Plus\'s list has its new title', of('renamed'));
    check(!!of('renamed') && !of('renamed').color, 'and a colour name that is no title colour is not taken', of('renamed'));
    const changed = ccEarlier.unchanged(seeded.files);
    check(!changed.length, 'Claude Code Plus\'s files are left as they were', changed);
    /* The project's groups scrolled to the top of the list: above them the note that OpenCode was not found (an
       earlier window of this profile opened an OpenCode conversation) and the New bar take much of this small window.
       The note comes once the search for OpenCode has ended, which may be after the scroll, and then pushes the groups
       down by its height: the group's header is scrolled up again until it has stayed where it is for a second. */
    const framed = [[seeded.group, seeded.folded, 'Ungrouped', 'Archived sessions'], [titles.grouped, titles.coloured, titles.pinned, titles.unread, titles.renamed]];
    const headTop = () => sl.evaluate((l) => {
      const r = document.getElementById('root');
      const h = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].find((x) => (x.querySelector('.sl-head-label') || {}).textContent.trim() === l);
      return r && h ? { top: Math.round(h.getBoundingClientRect().top - r.getBoundingClientRect().top), scrollTop: r.scrollTop, scrollHeight: r.scrollHeight, clientHeight: r.clientHeight } : null;
    }, seeded.group).catch(() => null);
    const toTop = () => sl.evaluate((l) => {
      const h = [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].find((x) => (x.querySelector('.sl-head-label') || {}).textContent.trim() === l);
      if (h) h.scrollIntoView({ block: 'start' });
    }, seeded.group);
    await toTop();
    let held = await headTop();
    for (let still = 0, i = 0; still < 4 && i < 60; i++) {
      await sleep(250);
      const now = await headTop();
      if (now && held && now.top === held.top && now.scrollHeight === held.scrollHeight) still++;
      else { still = 0; await toTop(); }
      held = await headTop();
    }
    await slRest();
    const away = await slOutOfView(...framed);
    check(!away.length, 'the project\'s groups, its four ungrouped rows and the Archived band are in view for the picture', !away.length ? away : { away, list: await headTop() });
    await look('cc-earlier-lists', { expect: `The Conversations side bar of Agent Tower with Claude Code conversations of the project. A group named ${seeded.group} holds ${titles.grouped}; a group named ${seeded.folded} is folded, its conversation not shown; under Ungrouped, ${titles.coloured} has its title in red, ${titles.pinned} has the pin mark, ${titles.unread} has the bell of an unread reply and ${titles.renamed} shows that title, not its first prompt (titles cut short in a narrow side bar); ${titles.archived} is not among those rows, and Archived counts 1.` }, sidebarBox());
    /* The closings the earlier lists kept in this workspace, newest first, in Recently closed. */
    if (!seeded.closed.by) note('cc-earlier-lists: nothing here could write VS Code\'s workspace state database; the carry of Recently closed is not checked');
    else {
      const closedIds = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="closed"] .sl-row')].filter((r) => r._row).map((r) => r._row.id)).catch(() => []);
      const carried = await until(async () => { const ids = await closedIds(); return ids.length === seeded.closed.ids.length ? ids : null; }, 20000, 500) || await closedIds();
      const used = ccEarlier.storageOf(profile.user, CCW);
      check(JSON.stringify(carried) === JSON.stringify(seeded.closed.ids),
        'the conversations Agent Plus\'s list and Claude Code Plus\'s listed as recently closed in this workspace are in Recently closed, the latest first',
        { carried, want: seeded.closed.ids, storage: used, seeded: seeded.closed.dirs, seededHere: seeded.closed.dirs.includes(used) });
      await slOpen('Recently closed');
      const times = await sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="closed"] .sl-row .sl-time')].map((t) => t.textContent)).catch(() => []);
      check(times.length === 2 && times.every((t) => /^closed \d+m$/.test(t)), 'each says how long ago it was closed then', times);
    }
  })(); },
};
