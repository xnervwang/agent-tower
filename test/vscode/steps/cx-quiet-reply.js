// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1050,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const id = await cxStart('Start the quiet check');
    if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
    await showSessions('agentTower.sessions');
    /* Its first reply is read once its tab has been in front for a moment (the session list's SEEN_AFTER_MS). */
    const read = await cxRowWait(id, (r) => !r.unread && !r.envelope, 15000);
    if (!check(!!read, 'set up: the conversation in front has its first reply read', await cxRow(id))) return;
    await cxNotes();
    await sleep(1000);
    const was = await cxSnap(id);
    for (const [text, words] of [['reply-dash', 'only "-"'], ['reply-quiet-mark', 'only [[quiet]]']]) {
      await cxSend(id, text);
      await until(() => cxTurnTexts(id).includes(text), 10000, 250);
      const s = await cxIdle(id);
      check(!!s && s.lastReplyAt === was.lastReplyAt, `a turn of the conversation in a tab behind another that replies ${words} does not move its last reply`, { before: was && was.lastReplyAt, now: s && s.lastReplyAt });
      await sleep(2500);
      const row = await cxRow(id);
      check(!!row && !row.unread && !row.envelope, 'and its row in the session list has no bell after it', row);
    }
    await cxRest();
    /* notes.txt is the active editor: Agent Tower locks the group of a chat tab (agentTower.chat.lockEditorGroups), so
       the file opens in a group of its own beside it, and the session list takes the conversation for one not in front. */
    const active = await call('const e = vscode.window.activeTextEditor; return e ? e.document.uri.fsPath : null;').catch((e) => String(e));
    check(typeof active === 'string' && path.basename(active) === 'notes.txt', 'notes.txt is the active editor when the picture is taken', active);
    /* The two quiet turns draw nothing between their messages: what parts them is the first message's own row of
       buttons, which keeps its height while the pointer is away (codex-messages.css), and the log's gap between rows. */
    const between = await cxPage('editor', id).then((p) => p && p.evaluate(() => {
      const users = [...document.querySelectorAll('#log .msg.user')].filter((u) => /reply-dash|reply-quiet-mark/.test(u.textContent));
      if (users.length !== 2) return { users: users.length };
      const [a, b] = users;
      const drawn = [];
      for (let e = a.nextElementSibling; e && e !== b; e = e.nextElementSibling) if (e.getClientRects().length) drawn.push(String(e.className));
      const acts = a.querySelector(':scope > .user-actions');
      return { drawn, buttons: acts ? Math.round(acts.getBoundingClientRect().height) : 0 };
    })).catch((e) => ({ error: String(e) }));
    check(!!between && Array.isArray(between.drawn) && !between.drawn.length && between.buttons > 0,
      'nothing of the two quiet turns takes room in the log between their messages, the first of which keeps the room of its row of buttons', between);
    await look('cx-quiet-no-envelope', { expect: 'The Conversations side bar of Agent Tower and, in the editor area, notes.txt as the active editor. Agent Tower keeps the tab Start the quiet check in an editor group of chat tabs that it locks, so notes.txt is open in a second group beside that one, and the conversation can stay in full view in its own group: what matters is that notes.txt, not the conversation, is the editor in use. The row Start the quiet check has ' + CX_LETTER + ' and the solid blue stripe of a conversation open in this window, and no bell before its time, though its last two turns replied with only - and [[quiet]]. Where the list has the row Reply from the sidebar, from the step before, that row has the solid blue stripe too: that step only hid the chat sidebar, which still holds the conversation in this window, as a tab behind another tab does. In the log, nothing of the two quiet turns (no reply, figures or other row) is drawn between reply-dash and reply-quiet-mark: the empty band between them, about twice as tall as the row of buttons under reply-quiet-mark, is reply-dash\'s own row of buttons, which shows only while the pointer is over that message, and the gap above a message. Where the side bar has the note that OpenCode was not found, OpenCode\'s logo, a light upright rectangle with a dark block in its lower half, is beside the note\'s first line, not on a line of its own above it.' });
    /* Two conversations not open here, whose last turns ended now: one replied with only "-", the other in words. The
       message below changes the open conversation, and with it Codex's list, which is then read again. */
    const now = Date.now();
    writeThreads([COLOURED_THREAD, { thread: cxThread(DASHED, 'Answered with a dash', now), turn: cxTurn(DASHED, '-', now) },
      { thread: cxThread(WORDED, 'Answered in words', now), turn: cxTurn(WORDED, 'The notes are fine.', now) }]);
    await cxSend(id, 'Say what you found');
    const told = await cxRowWait(id, (r) => r.envelope, 20000);
    check(!!told, 'a turn that replies in words gives the conversation behind the other tab the bell, as before', told || await cxRow(id));
    const worded = await cxRowWait(WORDED, (r) => r.envelope, 75000);
    check(!!worded, 'a conversation not open here whose last turn ended with words has the bell', worded || await cxRows());
    const dashed = await cxRow(DASHED);
    check(!!dashed && !dashed.unread && !dashed.envelope, 'one whose last turn replied with only "-" has none', dashed);
    /* Wide enough for the three titles, which tell the two Answered rows apart; narrow again after the picture. */
    const QUIET = ['Start the quiet check', 'Answered in words', 'Answered with a dash'];
    const sideWas = await sidebarBox().boundingBox().catch(() => null);
    await sideBarWidth(300);
    await cxRest();
    const shown = { away: await slOutOfView([], QUIET), hover: await slHoverUp(),
      cut: await sl.evaluate((ts) => [...document.querySelectorAll('.sl-row .sl-title')].filter((t) => ts.includes(t.textContent) && t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent), QUIET).catch((e) => [String(e)]) };
    check(!shown.away.length && !shown.hover && !shown.cut.length, 'the three rows the picture is for are in view with their titles whole, and no hover box is over the list', shown);
    await look('cx-quiet-envelope', { expect: 'The Conversations side bar. Start the quiet check now has the small bell of an unread reply just before its time, and so has Answered in words; Answered with a dash, also with ' + CX_LETTER + ', has none. No hover box covers the rows.' }, sidebarBox());
    if (sideWas) await sideBarWidth(Math.round(sideWas.width));
  })(); },
};
