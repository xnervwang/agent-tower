// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 590,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    await look('sessions-light', { expect: 'The same list in a light theme: dark text on a light background, section bands a little darker than the rows, each logo the same picture as in the dark theme (one with a dark frame and a light inside reads differently on a light background), the five dots in the same colours as there, and the stripes visible.' }, sidebarBox());
    const bar = await barShown();
    check(!!bar, 'the activity bar still draws both entries in the light theme', bar);
    await look('sessions-activity-bar-light', { expect: `The same two entries of the activity bar in a light theme: dark icons on the light bar, ${BAR_LOOK}` },
      bar ? barBox(bar) : null);
    await theme(THEMES.dark);
    await sideBarWidth(230);
    await showSessions('agentTower.sessions');
    await sleep(800);
    const over = await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r.offsetParent && r.scrollWidth > r.clientWidth + 1)
      .map((r) => [r.querySelector('.sl-title').textContent, r.scrollWidth, r.clientWidth]));
    check(!over.length, 'in a narrow side bar every row still fits, its title cut short', over);
    const narrowMail = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const i = r && r.querySelector('.sl-unread svg'), time = r && r.querySelector('.sl-time');
      if (!i) return null;
      const b = i.getBoundingClientRect(), rb = r.getBoundingClientRect(), tb = time.getBoundingClientRect();
      return { width: Math.round(b.width), inRow: b.left >= rb.left && tb.right <= rb.right + 0.5, beforeTime: b.right <= tb.left + 0.5 };
    }, SLT.unread);
    check(!!narrowMail && narrowMail.width === 14 && narrowMail.inRow && narrowMail.beforeTime, 'and the bell stays whole, 14 px wide, right before the time', narrowMail);
    /* Quiet for three weeks has a worktree badge and a count of processes, more than fits beside its title here. */
    const narrowMarks = await slMarkStates();
    const narrowWeeks = narrowMarks.find((s) => s.title === SLT.weeks);
    check(!!narrowWeeks && !!narrowWeeks.procs && narrowWeeks.procs.text === '· 2 processes' && narrowWeeks.procs.whole
      && narrowWeeks.badges.length === 1 && ['whole', 'out'].includes(narrowWeeks.badges[0][1]),
    'in a narrow side bar a row with a worktree badge keeps its red · 2 processes whole, and shows the badge whole or leaves it out, not cut to a letter or two', narrowWeeks);
    check(!slMarkFaults(narrowMarks).length,
      'and no row cuts a badge or its count of processes; a badge is left out only where it would not fit beside the shortest title, and the title takes back its room', slMarkFaults(narrowMarks));
    const tight = await sl.evaluate(() => { const b = document.querySelector('.sl-new'), p = b.querySelector('.sl-new-half.sl-primary span'), o = b.querySelector('.sl-new-half:not(.sl-primary) .sl-place');
      return { tight: b.classList.contains('sl-tight'), whole: !!p && p.scrollWidth <= p.clientWidth + 1, icon: !!o && getComputedStyle(o).display !== 'none',
        bar: [b.scrollWidth, b.clientWidth] }; });
    check(tight.tight && tight.whole && tight.icon, 'and the New bar keeps New in tab whole, showing the other half as a side bar icon', tight);
    check(tight.bar[0] <= tight.bar[1] + 1, 'and nothing in the New bar runs past its right end', tight);
    const rowFit = await sl.evaluate(() => { const r = document.querySelector('.sl-new-row').getBoundingClientRect(), t = document.querySelector('.sl-new-temp').getBoundingClientRect();
      return { row: Math.round(r.right), toggle: Math.round(t.right), width: Math.round(t.width) }; });
    check(rowFit.toggle <= rowFit.row + 1 && rowFit.width >= 26, 'and the temporary toggle beside it keeps its whole width inside the side bar', rowFit);
    await look('sessions-narrow', { expect: 'The list in a narrow side bar, about 230 pixels: long titles end in an ellipsis, the time stays at the right with the bell of Review archive sweep right before it, whole from left to right, nothing overlaps, and the New bar stays on one line: New in tab with its whole label, beside it a small side bar icon in place of New in sidebar. To the right of the bar, a small gap away, the whole hourglass toggle in a square frame of its own. The agent\'s button at the left may show its logo without its small arrow. Review archive sweep may be the last row in view, cut across by the bottom edge of the list.' }, sidebarBox());
    /* A fork's title as Claude Code writes it, far too long for the narrow list. */
    const forkTitle = `${SLT.quiet}, with a title far too long for a narrow side bar (fork)`;
    await patch('sl-quiet', { title: forkTitle });
    const fork = await until(() => sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      if (!r) return null;
      const title = r.querySelector('.sl-title'), main = title.querySelector('.sl-title-main'), end = title.querySelector('.sl-title-end');
      if (!main || !end) return { split: false };
      const box = title.getBoundingClientRect(), e = end.getBoundingClientRect();
      return { split: true, cut: main.scrollWidth > main.clientWidth + 1, end: end.textContent, whole: e.left >= box.left && e.right <= box.right + 1,
        fits: r.scrollWidth <= r.clientWidth + 1 };
    }, forkTitle), 15000, 300);
    check(!!fork && fork.split && fork.cut && fork.end === ' (fork)' && fork.whole && fork.fits,
      'cut short in the narrow list, a fork\'s title still shows the (fork) its agent added, after the ellipsis', fork);
    /* Only the list scrolls: scrollIntoView would also scroll the page around it, which stays scrolled for the steps after. */
    await sl.evaluate((t) => { const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const root = document.getElementById('root');
      if (r) root.scrollTop += r.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientHeight / 2; }, forkTitle);
    await sleep(300);
    await look('sessions-fork-narrow', { expect: `The list in the same narrow side bar. The row that read ${SLT.quiet} now has a much longer title: it shows its start, an ellipsis and the whole of (fork), then the time at the right. Further down, ${SLT.weeks} shows the start of its title and an ellipsis, then the red · 2 processes whole, before the time; its grey feature-x badge is either whole or not there at all, with no letter or rounded end of it left between the title and the count. Nothing overlaps.` },
      sidebarBox());
    await patch('sl-quiet', { title: SLT.quiet });
    check(!!await slWait((r) => r.some((x) => x.title === SLT.quiet)), 'and its title is put back');
    await sl.evaluate(() => { document.getElementById('root').scrollTop = 0; });
    await sideBarWidth(420);
  })(); },
};
