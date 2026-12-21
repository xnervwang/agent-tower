// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 750,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await src('return src.close(arg);', 'sl-quiet');
    await showSessions('agentTower.sessions');
    const closed = await slWait((r) => slFind(r, SLT.quiet, 'closed') && (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'closed');
    check(!!closed, 'a conversation whose tab closes is in Recently closed, and its row in its own section is placed as closed here lately', closed && closed.filter((r) => r.title === SLT.quiet));
    await slOpen('Recently closed');
    const time = await sl.evaluate(() => { const r = document.querySelector('.sl-section[data-key="closed"] .sl-row .sl-time'); return r && r.textContent; });
    check(/^closed (now|\d+m)$/.test(time || ''), 'and says when it was closed', time);
    const stripe = await sl.evaluate(() => { const s = document.querySelector('.sl-section[data-key="closed"] .sl-row .sl-stripe'); if (!s) return null; const g = getComputedStyle(s); return { cls: s.className, fill: g.backgroundColor, border: parseFloat(g.borderTopWidth) }; });
    const g = stripe && rgbaOf(stripe.fill);
    check(!!stripe && stripe.cls === 'sl-stripe s-none' && (!g || g[3] === 0) && stripe.border === 0, 'the Recently closed row has no stripe, neither filled nor outlined', stripe);
    await look('sessions-closed', { expect: 'A RECENTLY CLOSED section with a clock icon at the top of the list, expanded, listing Nothing going on with "closed now" at the right and no stripe at its start, neither a grey nor a blue bar, while the conversation open in this window further down, if that is in view, has a solid blue stripe.' }, sidebarBox());
    await slTheme(THEMES.light);
    await look('sessions-closed-light', { expect: 'The same RECENTLY CLOSED section in a light theme: Nothing going on with no stripe at its start.' }, sidebarBox());
    await slTheme(THEMES.dark);
    await setting('agentTower.sessions.recentlyClosed', 0);
    check(!!await until(() => sl.evaluate(() => { const s = document.querySelector('.sl-section[data-key="closed"]'); return !s || s.classList.contains('sl-hidden'); }), 8000, 300),
      'with agentTower.sessions.recentlyClosed 0 the section goes');
    await setting('agentTower.sessions.recentlyClosed', null);
    /* Another window, of another project, closes a conversation this list has, later: it is in Recently closed here too.
       That window is a line in the machine's history (src/closed-history.js). */
    const history = path.join(profile.shared, 'session-list', 'closed.json');
    const putHistory = (edit) => { const d = JSON.parse(fs.readFileSync(history, 'utf8')); d.closed = edit(d.closed); fs.writeFileSync(`${history}.tmp`, JSON.stringify(d)); fs.renameSync(`${history}.tmp`, history); };
    const otherKey = JSON.stringify(['codex', 'sl-month']);
    check(fs.existsSync(history) && JSON.parse(fs.readFileSync(history, 'utf8')).closed.some((c) => c.k === JSON.stringify(['codex', 'sl-quiet'])),
      'the closing is in the machine\'s history in the shared folder', fs.existsSync(history) ? fs.readFileSync(history, 'utf8').slice(0, 400) : 'no file');
    putHistory((list) => [{ k: otherKey, at: Date.now(), where: 'tab', p: 'another-project' }, ...list]);
    const both = await slWait((r) => slFind(r, SLT.month, 'closed') && slFind(r, SLT.quiet, 'closed'), 10000);
    check(!!both && both.filter((r) => r.section === 'closed').map((r) => r.title).slice(0, 2).join('|') === `${SLT.month}|${SLT.quiet}`
      && (both.find((r) => r.title === SLT.month && r.section !== 'closed') || {}).stripe === 'closed',
    'a conversation another window closed later is in Recently closed too, first, its own row placed as closed here lately', both && both.filter((r) => [SLT.month, SLT.quiet].includes(r.title)));
    await exec('agentTower.reopenClosedConversation');
    check(!!await frontIs(SLT.quiet), 'Reopen Closed Conversation opens again the one closed in this project\'s window, though the other window closed one later');
    putHistory((list) => list.filter((c) => c.k !== otherKey));
    check(!!await slWait((r) => !slFind(r, SLT.month, 'closed'), 10000), 'and the other window\'s closing leaves Recently closed when the history drops it');
  })(); },
};
