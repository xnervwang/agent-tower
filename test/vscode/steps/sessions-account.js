// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 790,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    /* The Codex part below names the conversation in front, so the step opens that one first, whatever ran before. */
    await openConv('sl-ask');
    check(!!await frontIs(SLT.ask), 'the step starts with Asked which branch to release in front');
    await src('return src.configure(arg);', { account: { rows: [{ label: 'Signed in with', value: 'API key' }, { label: 'Tokens today', value: '1.9M' }],
      bars: [{ label: '5-hour limit', percent: 32, resetsAt: Date.now() + 2 * HOUR + 600e3 }, { label: 'Weekly limit', percent: 86, resetsAt: Date.now() + 3 * DAY }],
      links: [{ label: 'View details', command: 'agentTowerTest.installPlugin' }], conversation: { title: SLT.ask, rows: [{ label: 'Tokens', value: '412k' }] } } });
    await showSessions('agentTower.sessions');
    const folded = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && !a.classList.contains('sl-hidden') && !a.classList.contains('sl-open'); }), 10000, 300);
    check(!!folded, 'Account & usage starts collapsed');
    await slAway();
    const edges = await slLabelEdges();
    check(inLine(edges) && edges.some((e) => e.icon && e.key === 'account') && edges.some((e) => e.icon && e.key === 'ungrouped'),
      'the label ACCOUNT & USAGE, after its icon, starts at the same place as UNGROUPED after its own', edges);
    await look('sessions-account-folded', { expect: 'An ACCOUNT & USAGE band at the top of the list, collapsed: its chevron points right, and the next section follows right under the band. ACCOUNT & USAGE, after its person icon, starts in line with the labels of the sections below it, including UNGROUPED after its list icon.' }, sidebarBox());
    /* Each fixed section's header, Account & usage, Recently closed, Ungrouped and Archived sessions: an icon before its
       name, of the size and line width of the others, centred on the name's line and as far from it, plainly visible in
       each of the four themes; the archived section reads ARCHIVED SESSIONS. */
    const fixedHeads = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not(.sl-hidden) > .sl-head')].filter((h) => h.offsetParent)
      .filter((h) => ['account', 'closed', 'ungrouped', 'archived'].includes(h.parentElement.dataset.key)).map((h) => {
        const ic = [...h.querySelectorAll('svg.sl-icon')].find((x) => !x.classList.contains('sl-chevron'));
        const b = ic ? ic.getBoundingClientRect() : null, lb = h.querySelector('.sl-head-label').getBoundingClientRect();
        const cs = ic ? getComputedStyle(ic) : null;
        let bg = '';
        for (let e = h; e && !bg; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) bg = c; }
        return { key: h.parentElement.dataset.key, text: h.querySelector('.sl-head-label').innerText, icon: !!ic, paths: ic ? ic.querySelectorAll('path').length : 0,
          w: b ? Math.round(b.width) : 0, h: b ? Math.round(b.height) : 0, stroke: cs ? cs.strokeWidth : '', colour: cs ? cs.color : '',
          mid: b ? Math.round(Math.abs((b.top + b.bottom) / 2 - (lb.top + lb.bottom) / 2) * 10) / 10 : 99, gap: b ? Math.round(lb.left - b.right) : -1,
          bg: bg || getComputedStyle(document.body).backgroundColor };
      }));
    /* The pictures of the four themes, each by its name (test/parts/77-ui-features.js reads look('<name>' calls). */
    const headsLook = { dark: (o, box) => look('sessions-heads-dark', o, box), light: (o, box) => look('sessions-heads-light', o, box),
      'high contrast': (o, box) => look('sessions-heads-high-contrast', o, box), 'high contrast light': (o, box) => look('sessions-heads-high-contrast-light', o, box) };
    /* All four bands in one picture: Recently closed and Ungrouped hold more rows than the view between them, so they are
       folded for the pictures and opened again after them. */
    const unfold = [];
    for (const label of ['Recently closed', 'Ungrouped']) {
      const h = slHead(label);
      if (await h.count().catch(() => 0) && await h.evaluate((e) => e.parentElement.classList.contains('sl-open'))) { await h.click(); unfold.push(label); }
    }
    await sl.evaluate(() => { const r = document.getElementById('root'); if (r) r.scrollTop = 0; });
    await slRest();
    for (const [which, theme] of [['dark', THEMES.dark], ['light', THEMES.light], ['high contrast', THEMES.hcDark], ['high contrast light', THEMES.hcLight]]) {
      if (theme !== THEMES.dark) await slTheme(theme);
      const hs = await fixedHeads();
      const away = await slOutOfView(['Account & usage', 'Ungrouped', 'Archived sessions']);
      check(!away.length, `${which}: the bands ACCOUNT & USAGE, UNGROUPED and ARCHIVED SESSIONS are in view for the picture`, away);
      const same = (k) => new Set(hs.map((x) => x[k])).size === 1;
      const seen = hs.map((x) => { const c = rgbaOf(x.colour), g = rgbaOf(x.bg); return c && g ? contrast(c, g) : 0; });
      check(hs.length >= 3 && ['account', 'ungrouped', 'archived'].every((k) => hs.some((x) => x.key === k)) && hs.every((x) => x.icon && x.paths > 0 && x.w === 16 && x.h === 16 && x.mid <= 1.5)
        && same('stroke') && same('gap') && seen.every((v) => v >= 3),
      `${which}: each fixed section's header has an icon before its name, 16 by 16 in the same line width as the others, centred on the name's line and as far from it, at least 3:1 against its band`,
      { hs, seen });
      check(hs.some((x) => x.key === 'archived' && x.text === 'ARCHIVED SESSIONS'), `${which}: the archived section reads ARCHIVED SESSIONS`, hs.map((x) => [x.key, x.text]));
      await headsLook[which]({ expect: `The Conversations side bar in the ${which} theme, its section bands in view: ACCOUNT & USAGE after a person icon, RECENTLY CLOSED after a clock if it is there, UNGROUPED after a small list icon (three short lines with a dot before each) and ARCHIVED SESSIONS after an archive box. Each icon is drawn in the same thin line and size as the others, sits at the same distance before its name and is plainly visible on its band; the names begin in one column. Not: a band with a blank where its icon should be, an icon much bigger, bolder or fainter than the rest, ARCHIVED alone.` }, sidebarBox());
    }
    await slTheme(THEMES.dark);
    for (const label of unfold) await slOpen(label);
    await slOpen('Account & usage');
    const shown = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return a && !a.classList.contains('sl-hidden') && a.classList.contains('sl-open') && /Signed in with/.test(a.innerText) && a.innerText; }), 10000, 300);
    check(!!shown && /Signed in with\s+API key/.test(shown) && /5-hour limit\s+32%\s+resets 2h 1\dm/.test(shown) && /This conversation\s+Asked which branch to release/i.test(shown),
      'Account & usage shows the agent\'s rows, its limits and when they reset, and the conversation in front', shown);
    await slAway();
    await look('sessions-account-open', { expect: 'An ACCOUNT & USAGE section at the top of the list, expanded: a Codex block with its logo and a View details link at the right, Signed in with API key, Tokens today 1.9M, and two bars laid out alike: 5-hour limit 32% with a short blue fill and Weekly limit 86% with a long orange fill, each with the percentage on the label\'s line and when it resets under the bar. After the bars, with no line above it, a small heading THIS CONVERSATION in capitals; under it, in ordinary letters, Asked which branch to release (the conversation in front), then its Tokens 412k; the account\'s figures above it must not look like the conversation\'s.' }, sidebarBox());
    await src('return src.configureOther(arg[0], arg[1]);', ['claude-code', { account: { rows: [{ label: 'Plan', value: 'Max' }], conversation: { title: SLT.cc, rows: [{ label: 'Context', value: '38%' }] } } }]);
    await src('return src.configureOther(arg[0], arg[1]);', ['opencode', { account: { rows: [{ label: 'Provider', value: 'Bedrock' }] } }]);
    const blocks = await until(() => sl.evaluate(() => {
      const b = [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct')];
      if (b.length < 3) return null;
      const st = (e) => getComputedStyle(e);
      return { names: b.map((x) => x.querySelector('.sl-acct-name').textContent), lines: b.map((x) => `${st(x).borderTopStyle} ${st(x).borderTopWidth}`),
        subs: [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct-sub')].map((x) => st(x).borderTopStyle) };
    }), 10000, 300);
    check(!!blocks && sameList(blocks.names, ['Claude Code', 'Codex', 'OpenCode']) && blocks.lines[0].startsWith('none') && blocks.lines.slice(1).every((l) => l === 'solid 1px')
      && blocks.subs.length === 2 && blocks.subs.every((x) => x === 'none'),
    'each agent has a block of its own, with a line between two blocks, none above the first, and none above a block\'s THIS CONVERSATION heading', blocks);
    /* Scrolls to the end of the section: the three blocks are taller than the view. */
    const toEnd = () => sl.evaluate(() => { const b = [...document.querySelectorAll('.sl-section[data-key="account"] .sl-acct')].pop(); if (b) b.scrollIntoView({ block: 'end' }); });
    const LINES_LOOK = 'the end of the Claude Code block (Plan Max and its THIS CONVERSATION heading, with no line above that heading, with A Claude Code conversation and Context 38%), then a thin line across, a Codex block with its logo, its bars and its own THIS CONVERSATION heading, also with no line above it, with Asked which branch to release and Tokens 412k, then another thin line, and an OpenCode block with its logo and Provider Bedrock. The top of the section may be scrolled out of view.';
    await toEnd();
    await look('sessions-account-lines', { expect: `The ACCOUNT & USAGE section in a dark theme, scrolled to its end: ${LINES_LOOK}` }, sidebarBox());
    await slTheme(THEMES.light);
    await toEnd();
    await look('sessions-account-lines-light', { expect: `The same in a light theme, dark text on a light background with grey lines: ${LINES_LOOK}` }, sidebarBox());
    await slTheme(THEMES.dark);
    await sl.evaluate(() => { const r = document.querySelector('.sl-root'); if (r) r.scrollTop = 0; });
    await src('return src.configureOther(arg[0], arg[1]);', ['claude-code', { account: null }]);
    await src('return src.configureOther(arg[0], arg[1]);', ['opencode', { account: null }]);
    await sl.locator('.sl-acct .sl-link').filter({ hasText: 'View details' }).click();
    check(!!await until(async () => (await src('return src.state.ran;')).includes('installPlugin'), 5000, 200), 'a link runs the command the agent gave');
    await slHead('Account & usage').click();
    await slAway();
    await look('sessions-account-closed', { expect: 'The ACCOUNT & USAGE header collapsed to one band with its chevron pointing right, and the sections below it moved up.' }, sidebarBox());
    await slHead('Account & usage').click();
    /* An agent not signed in gives a part with one line and no bars, which the list draws like any other part. */
    await src('return src.configure(arg);', { account: { rows: [{ label: 'Account', value: 'Not signed in' }] } });
    const plain = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]');
      return !!a && !a.classList.contains('sl-hidden') && /Account\s+Not signed in/.test(a.innerText) && !a.querySelector('.sl-bar') && a.innerText; }), 10000, 300);
    check(!!plain, 'an agent not signed in gives a part with one line and no bars, and it is drawn under the agent\'s name with nothing else', plain);
    await slAway();
    await look('sessions-account-not-signed-in', { expect: 'An ACCOUNT & USAGE section at the top of the list, expanded, with one Codex block: its logo and the name Codex, and under it a single line, Account at the left and Not signed in at the right. No bars, no links and no conversation lines.' }, sidebarBox());
    await src('return src.configure(arg);', { account: null });
    const left = await until(() => sl.evaluate(() => { const a = document.querySelector('.sl-section[data-key="account"]'); return !!a && a.classList.contains('sl-hidden'); }), 10000, 300);
    check(!!left, 'with no agent giving a part, the section is left out');
  })(); },
};
