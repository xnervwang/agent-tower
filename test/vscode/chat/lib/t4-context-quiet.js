// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's quiet replies on Agent Tower's session list, for test/vscode/chat/run.js on the fake
 * backend: a turn that answers only a dash or [[quiet]] after its last tool call has nothing to read, so its row is not
 * marked unread and its last reply stays the one before. The stand-in claude program
 * (helper/claude-stand-in.js) plays turns of stand-in-turns/t4-context-reply.js, each of which waits until the step has
 * put an untitled editor in front of the conversation's tab, so that nobody looks at the reply as it lands.
 *
 * First a reply with words: once its turn ends behind the editor, the conversation's row in the session list has the
 * unread-reply bell, and the engine's row its time as the last reply; with the tab in front again the bell
 * goes. Then a reply that is only a dash, and one that runs ls and then answers only [[quiet]]: behind the editor too,
 * the row gets no bell, the tab's title gets none, and the engine's row keeps the time of the reply with words,
 * while its time of last activity moves on. The page shows neither quiet reply.
 *
 * Each turn is let past its gate only once the list shows the row with a running turn's dot, and each check of the row
 * is made once the list has drawn the turn's end, the dot gone, and the row's bell agrees with the conversation's
 * unread-reply record, so the row read is the one the list drew for the turn's end, not one it has yet to redraw. A
 * failed check gives each change of the row, that record, the tab and the window's focus since the turn ended.
 */
const fs = require('fs');
const path = require('path');
const { openClaude } = require('./t4-context');
const sessionList = require('./session-list');
const { isUnread, tabIconFile } = require('./tab-icons');

const SIDEBAR = '#workbench\\.parts\\.sidebar';
const ENVELOPE = require('../../../../src/envelope').COLOUR;
const WORDS = 'The release notes are ready.';

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const gates = path.join(t.root, 't4-context-gates');
  fs.mkdirSync(gates, { recursive: true });
  const conv = await openClaude(t, { T4_CONTEXT_GATES: gates }, 't4-context-quiet');
  if (!conv) return;
  const { id, f } = conv;
  const sl = sessionList.create({ page, call, until, sleep });
  const snap = () => ext('return api.test.snapshot(arg);', id).catch(() => null);
  /* The engine's row of the conversation (backend.listSessions()). */
  const engineRow = async () => ((await ext('return api.test.sessions();').catch(() => null)) || []).find((r) => r.id === id) || null;
  const tabOf = () => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    return t ? { label: t.label, active: t.isActive } : null;`, id);
  /* The conversation's row in the session list, outside Recently closed: whether it is there, has the bell, and
     its dot ('green' while a turn runs, 'none' once none does). The list's page is looked for again once VS Code has
     made it anew. */
  const listRow = async () => {
    if (!sl.sl || sl.sl.isDetached()) sl.sl = await sl.frame();
    if (!sl.sl) return null;
    return sl.sl.evaluate((key) => {
      const r = document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${key}']`);
      return r ? { title: r.querySelector('.sl-title').textContent, unread: !!r.querySelector('.sl-unread'), dot: r.dataset.dot || 'none',
        time: (r.querySelector('.sl-time') || {}).textContent || '' } : null;
    }, JSON.stringify(['claude-code', id])).catch(() => null);
  };
  const focused = () => call('return vscode.window.state.focused;').catch(() => null);
  /*
   * Reads, until `done(state)` holds or `ms` passes, the row, the conversation's unread-reply record
   * (its snapshot's `unseen`), whether its tab is the active one and whether the window has the focus. The state that
   * held, or null, and `trail`: each change of these after `since`, in milliseconds since then, for a failed check.
   */
  const watch = async (since, done, ms) => {
    const trail = [];
    let last = '';
    const got = await until(async () => {
      const [row, s, tab, win] = await Promise.all([listRow(), snap(), tabOf(), focused()]);
      const state = { row, unseen: s ? !!s.unseen : null, front: tab ? tab.active : null, focused: win };
      const sig = JSON.stringify([row && row.unread, row && row.dot, state.unseen, state.front, win]);
      if (sig !== last && trail.length < 40) { trail.push([Date.now() - since, ...JSON.parse(sig)]); last = sig; }
      return done(state) ? state : null;
    }, ms);
    return { got, trail };
  };
  /* An empty untitled editor in the group of the conversation's tab, in front of it; then closed again. */
  let untitled = '';
  const hide = () => call(`const group = vscode.window.tabGroups.all.find((g) => g.tabs.some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg));
    const doc = await vscode.workspace.openTextDocument({ content: "" });
    await vscode.window.showTextDocument(doc, { viewColumn: group ? group.viewColumn : vscode.ViewColumn.Active, preview: false });
    return doc.uri.toString();`, id);
  const front = async () => {
    if (!untitled) return;
    const uri = untitled;
    untitled = '';
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === arg);
      await vscode.window.tabGroups.close(tabs, true); return tabs.length;`, uri).catch(() => 0);
    await until(async () => { const x = await tabOf(); return x && x.active ? x : null; }, 10000);
  };
  /*
   * Sends `text` from the box, puts an untitled editor in front of the tab once the program has the message, and once
   * the session list draws the conversation's row with the dot of a turn running, lets the turn go on past its gate
   * `gate`. Resolves once the conversation says the turn ended, with a reply (`quiet` false) or with quiet replies
   * only, and the list draws the row without that dot again: what the row shows then is what the list made of the
   * turn's end. { at, ended, snap, running, stopped, behind }: `ended` when the conversation said so, `running` and
   * `stopped` the row as the list drew it, `behind` whether the tab was behind the editor at the end.
   */
  const behind = async (gate, text, quiet) => {
    const at = Date.now();
    await conv.type(text);
    untitled = (await hide().catch(() => '')) || '';
    const hidden = await until(async () => { const x = await tabOf(); return x && !x.active ? x : null; }, 10000);
    const running = await until(async () => { const r = await listRow(); return r && r.dot === 'green' ? r : null; }, 30000);
    fs.writeFileSync(path.join(gates, gate), '');
    const s = await until(async () => {
      const x = await snap();
      return x && x.activity === 'stopped' && (quiet ? x.quietAt >= at : x.lastReplyAt >= at) ? x : null;
    }, 30000);
    const ended = Date.now();
    const stopped = s ? await until(async () => { const r = await listRow(); return r && r.dot === 'none' ? r : null; }, 30000) : null;
    return { at, ended, snap: s, running, stopped, behind: !!hidden && !(await tabOf() || {}).active };
  };
  try {
    if (!check(!!await sl.show(), "t4-context-quiet: Agent Tower's session list shows in the side bar")) return;

    // CQ1. A reply with words while the tab is behind: the row has the bell, the engine's row the reply's time.
    const loud = await behind('q1', `[turn:t4-context-reply] q1 ${WORDS}`, false);
    /* The row's bell follows the conversation's own record of the reply nobody has read: the two agree once the list
       has drawn the turn's end, and both say unread while the tab stays behind. */
    const follow = await watch(loud.ended, (x) => !!x.row && x.unseen !== null && x.row.unread === x.unseen, 15000);
    const marked = follow.got && follow.got.unseen && follow.got.row.unread ? follow.got.row : null;
    const r1 = await engineRow();
    check(loud.behind && !!loud.snap && !!loud.running && !!loud.stopped && !!marked && !!r1 && r1.lastReplyAt >= loud.at,
      "a reply with words that lands while the conversation's tab is behind another marks its session list row with the bell, and the engine's row has it as the last reply",
      { loud, follow: follow.got, row: marked || await listRow(), engine: r1, trail: ['ms', 'unread', 'dot', 'unseen', 'tabActive', 'focused', ...follow.trail] });
    await shot('t4ctx-quiet-unread', { features: ['claude-quiet-reply-list'], part: SIDEBAR,
      expect: "Agent Tower's session list in the side bar. The row of the Claude Code conversation open in this window, whose title starts with \"[turn:t4-context-reply] q1\", has a bell after its title, before its time: a reply in it has not been read. No error notice." });
    await front();
    const read = await until(async () => { const r = await listRow(); return r && !r.unread ? r : null; }, 30000);
    check(!!read, 'once the tab is in front again, the row has no bell', read || await listRow());
    const lastWords = r1 ? r1.lastReplyAt : 0;

    // CQ2 and CQ3. Quiet replies while the tab is behind: no bell, and the last reply stays the one with words.
    for (const [gate, text, what] of [['q2', '-', 'only a dash'], ['q3', '--ls [[quiet]]', 'only [[quiet]] after it runs ls']]) {
      const was = await engineRow();
      const quiet = await behind(gate, `[turn:t4-context-reply] ${gate} ${text}`, true);
      /* The row as the list drew the turn's end, once it agrees with the conversation's own record; and the engine's row
         once it has the turn. */
      const follow = await watch(quiet.ended, (x) => !!x.row && x.unseen !== null && x.row.unread === x.unseen, 15000);
      const engine = await until(async () => { const e = await engineRow(); return e && was && e.lastActiveAt > was.lastActiveAt ? e : null; }, 15000) || await engineRow();
      const row = follow.got ? follow.got.row : await listRow(), tab = await tabOf(), unseen = follow.got ? follow.got.unseen : null;
      const icon = tab ? await tabIconFile(page, tab.label) : '';
      check(quiet.behind && !!quiet.snap && !!quiet.running && !!quiet.stopped && !quiet.stopped.unread && !!row && !row.unread && !!tab && !tab.label.includes(ENVELOPE)
        && /tab-[A-Za-z]+-/.test(icon) && !isUnread(icon) && unseen === false,
        `a turn that answers ${what} while the tab is behind another leaves its session list row and its tab's icon without the bell`,
        { quiet, row, tab, icon, unseen, trail: ['ms', 'unread', 'dot', 'unseen', 'tabActive', 'focused', ...follow.trail] });
      check(!!engine && engine.lastReplyAt === lastWords && !!was && engine.lastActiveAt > was.lastActiveAt,
        `after the turn that answers ${what}, the engine's row still has the reply with words as its last reply, and its last activity has moved on`,
        { lastWords, engine: engine && { lastReplyAt: engine.lastReplyAt, lastActiveAt: engine.lastActiveAt }, was: was && { lastReplyAt: was.lastReplyAt, lastActiveAt: was.lastActiveAt } });
      if (gate === 'q3') {
        await shot('t4ctx-quiet-read', { features: ['claude-quiet-reply-list'], part: SIDEBAR,
          expect: "Agent Tower's session list in the side bar. The row of the Claude Code conversation open in this window, whose title starts with \"[turn:t4-context-reply] q1\", has no bell after its title: only its time follows it. No error notice." });
      }
      await front();
    }
    /* The replies the page draws, by their words. */
    const replies = await f.evaluate(() => [...document.querySelectorAll('#log .msg.reply')].filter((r) => r.getClientRects().length > 0)
      .map((r) => (r.querySelector('.md') || r).textContent.replace(/\s+/g, ' ').trim()));
    check(replies.includes(WORDS) && replies.includes('Listing the folder first.') && !replies.some((x) => x === '-' || x === '[[quiet]]'),
      'the page shows the reply with words and the words before the ls call, and neither quiet reply', replies);
  } finally {
    await front().catch(() => {});
    await conv.close();
  }
}

module.exports = { run };
