// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1030,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await showSessions('agentTower.sessions');
    const startsBefore = cxStarts();
    const rowsBefore = (await cxRows()).filter((r) => r.s === 'codex').map((r) => r.id);
    await exec('agentTower.chat.openCodexSidebar');
    const f = await cxPage('side');
    const readFresh = () => f.evaluate(() => ({ agent: document.body.dataset.agent || '', messages: document.querySelectorAll('#log .msg.user').length,
      text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) })).catch(() => null);
    /* Codex's new chat page, known by its words or, in a project with conversations, by its recent sessions; those
       come once the session list has read the project's conversations (a home with thousands of them takes some
       seconds). */
    const newPage = (x) => !!x && x.agent === 'Codex' && !x.messages && (x.text.includes(NEW_PAGE) || x.text.includes('Recent sessions'));
    const fresh = f && (await until(async () => { const x = await readFresh(); return newPage(x) ? x : null; }, 20000, 300) || await readFresh());
    check(newPage(fresh),
      'with New Conversation starting OpenCode, Open Codex Sidebar shows a new Codex conversation\'s page in the chat sidebar, with no message', fresh);
    if (!f) return;
    const standby = await f.evaluate(() => document.body.dataset.conversation || '');
    await sleep(2000);
    check(cxStarts() === startsBefore, 'and starts no Codex thread for it', { before: startsBefore, now: cxStarts() });
    const rowsNow = (await cxRows()).filter((r) => r.s === 'codex').map((r) => r.id);
    check(!rowsNow.includes(standby) && rowsNow.length === rowsBefore.length, 'and the session list has no row for it', { standby, before: rowsBefore, now: rowsNow });
    await look('cx-sidebar-new-page', { expect: `The whole window. At the right, the chat sidebar shows a new Codex conversation: no messages, the Codex mark and name in the middle, under them Recent sessions listing Coloured in the earlier list (or, in a project with no Codex conversation, the words ${NEW_PAGE}), and at the bottom the message box, its placeholder Do anything. At the left, the Conversations side bar of Agent Tower lists Coloured in the earlier list only: no (untitled) row and no row for the new conversation.` });
    await cxType(f, 'Reply from the sidebar');
    check(!!await until(() => cxStarts() === startsBefore + 1, 20000, 300), 'its first message starts one Codex thread', { before: startsBefore, now: cxStarts() });
    const side = await until(async () => { const s = await chatTest('return t.sidebar();'); return s && s.current && s.current !== standby && s; }, 20000, 300);
    check(!!side, 'and the conversation started for it takes the chat sidebar', side);
    const id = side && side.current;
    const shown = await until(async () => { const p = await cxPage('side', '', 5000); const x = p ? await logWords(p) : ''; return x.includes('Reply from the sidebar') && x.includes(REPLIED) && x; }, 20000, 500);
    check(!!shown, 'where the page shows the message and the reply', shown || await logWords(await cxPage('side', '', 3000)));
    const listed = id && await cxRowWait(id, () => true, 20000);
    /* The chat pages report the conversation the sidebar shows as the one in front, which the session list counts
       as read once it has been in front for a moment. */
    const readThere = id && await cxRowWait(id, (r) => !r.unread && !r.envelope, 6000);
    check(!!readThere, 'and its reply, shown in the chat sidebar the message was sent from, is read: no bell on its row', readThere || await cxRow(id));
    check(!!listed && !(await cxRows()).some((r) => r.id === standby), 'and the session list now has its row, and none for the page it took over', { listed, standby });
    /* The message box of a narrow sidebar leaves its log little room: a message is pinned over it only where it leaves
       room for its turn, as the Claude Code panel pins one (chat.js pinHasRoom), not over most of the plan. */
    const pinRoom = () => cxPage('side', '', 5000).then((p) => p && p.evaluate(() => {
      const log = document.getElementById('log'), pin = document.getElementById('pinned'), bar = document.getElementById('bottom');
      const l = log.getBoundingClientRect();
      return { room: Math.min(l.bottom, bar.getBoundingClientRect().top) - l.top, font: parseFloat(getComputedStyle(log).fontSize) || 13,
        pin: pin && !pin.hidden ? pin.getBoundingClientRect().height : null };
    })).catch(() => null);
    const leaves = (x) => !!x && (x.pin === null || x.room - x.pin - 20 >= 4.5 * x.font + 50);
    const roomy = await until(async () => { const x = await pinRoom(); return leaves(x) ? x : null; }, 3000, 300) || await pinRoom();
    check(leaves(roomy), 'a message is pinned over the sidebar\'s log only where it leaves room for its turn', roomy);
    /* The stand-in's turn ends with its plan, after its reply: its figures then have a row of their own at the end of
       the log, under the plan (chat.js placeFigures), in the view of the log the page keeps at its end. */
    const figuresRow = () => cxPage('side', '', 5000).then((p) => p && p.evaluate(() => {
      const log = document.getElementById('log'), dock = document.getElementById('dock');
      const off = document.body.dataset.off || '';
      const row = [...log.querySelectorAll('.figures-row')].filter((r) => r.getClientRects().length && r.getBoundingClientRect().height > 0).pop();
      if (!row) return { shown: false, off };
      const r = row.getBoundingClientRect(), l = log.getBoundingClientRect();
      const bottom = Math.min(l.bottom, dock ? dock.getBoundingClientRect().top : l.bottom);
      return { shown: true, words: (row.innerText || '').replace(/\s+/g, ' ').trim(), row: [Math.round(r.top), Math.round(r.bottom)], view: [Math.round(l.top), Math.round(bottom)],
        inView: r.top >= l.top - 0.5 && r.bottom <= bottom + 0.5, off };
    })).catch((e) => ({ error: String(e) }));
    const figures = await until(async () => { const x = await figuresRow(); return x && x.shown && x.inView && x.words ? x : null; }, 5000, 300) || await figuresRow();
    check(!!figures && figures.shown && figures.inView && !!figures.words,
      'the turn, which ends with its plan, has its figures in a row of their own under the plan, in view at the end of the sidebar\'s log', figures);
    await look('cx-sidebar-first-message', { expect: 'The whole window. The chat sidebar at the right shows the Codex conversation scrolled to its end: the end of Codex\'s turn, a short plan and the turn\'s figures (0s · ctx 0% · codex/gpt-test medium), which in a sidebar this narrow wrap between their parts onto two or three lines, each line whole words with no number cut from its unit and no · at its start or end, under the plan and clear of the message box (a wrap like that is not a fault: Codex\'s own panel has no such row, and the words are whole), with the message box below (its placeholder Ask for follow-up changes, which may end in an ellipsis in a sidebar this narrow); the message Reply from the sidebar above them, cut by the top of the log or scrolled up out of it. The log is too short to keep the message pinned over the plan, so no copy of it covers the plan; where the log is tall enough for one, a copy pinned at the top has its time on its first line and its words whole, no word cut after a letter or two. Codex\'s header over the log has the title and two buttons after it, Chat actions (…) and Settings (a gear), and no clock or pencil button; the view\'s title bar has the history (a clock) and + buttons. The Conversations side bar at the left has a row Reply from the sidebar with ' + CX_LETTER + ', and Coloured in the earlier list in red; there is no (untitled) row.' });
    /* Codex's header on the sidebar's page has Chat actions and Settings, as in a tab: Recent chats and New chat are
       the view's title bar's Session History and New Session, as for the other agents, and Ctrl+N (Cmd+N) there starts
       a new Codex conversation, as Codex's own key does in its view. */
    const headOf = (p) => p.evaluate(() => {
      const acts = document.querySelector('.cx-head-acts');
      return { acts: acts ? [...acts.children].map((b) => b.getAttribute('aria-label')) : null, strays: document.querySelectorAll('.cx-recent, .cx-new').length };
    }).catch(() => null);
    const sidePage = await cxPage('side', '', 5000);
    const head = sidePage && await headOf(sidePage);
    check(!!head && JSON.stringify(head.acts) === JSON.stringify(['Chat actions', 'Settings']) && head.strays === 0,
      'the sidebar\'s Codex page has Chat actions and Settings in its header, and no Recent chats or New chat button', head);
    const viewId = (side && side.viewId) || '';
    const bar = viewId === 'agentTower.chat.sidebar' ? '#workbench\\.parts\\.sidebar' : '#workbench\\.parts\\.auxiliarybar';
    const titleButton = (label) => page.locator(`${bar} .title-actions .action-label[aria-label="${label}"]`).count().catch(() => -1);
    const titled = { history: await titleButton('Session History'), newSession: await titleButton('New Session') };
    check(titled.history === 1 && titled.newSession === 1, 'and the view\'s title bar has Session History and New Session', { viewId, ...titled });
    if (sidePage && id) {
      await sidePage.click('#input');
      const ahead = await until(async () => { const s = await chatTest('return t.sidebar();'); return s && s.ahead ? s : null; }, 5000, 100);
      check(!!ahead, 'a click in its message box makes the sidebar the chat page the keys go to', ahead);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+n' : 'Control+n');
      const next = await until(async () => { const s = await chatTest('return t.sidebar();'); return s && s.current && s.current !== id ? s : null; }, 15000, 200);
      const readOf = (p) => p.evaluate(() => ({ agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '',
        messages: document.querySelectorAll('#log .msg.user').length, text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) })).catch(() => null);
      const nextPage = next && await until(async () => {
        const p = await cxPage('side', '', 3000);
        const x = p ? await readOf(p) : null;
        return newPage(x) && x.conversation !== id ? x : null;
      }, 15000, 300);
      check(!!next && !!nextPage, 'Ctrl+N (Cmd+N on macOS) there opens a new Codex conversation\'s page in the sidebar, with no message', { next, nextPage });
    }
    await exec('workbench.action.closeAuxiliaryBar').catch(() => {});
  })(); },
};
