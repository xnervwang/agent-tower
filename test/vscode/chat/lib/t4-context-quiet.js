// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's quiet replies on Agent Tower's session list, for test/vscode/chat/run.js on the fake
 * backend: a turn that answers only a dash or [[quiet]] after its last tool call has nothing to read, so its row is not
 * marked unread and its last reply stays the one before, as Claude Code Plus counts it. The stand-in claude program
 * (helper/claude-stand-in.js) plays turns of stand-in-turns/t4-context-reply.js, each of which waits until the step has
 * put an untitled editor in front of the conversation's tab, so that nobody looks at the reply as it lands.
 *
 * First a reply with words: once its turn ends behind the editor, the conversation's row in the session list has the
 * envelope of a reply not read, and the engine's row its time as the last reply; with the tab in front again the
 * envelope goes. Then a reply that is only a dash, and one that runs ls and then answers only [[quiet]]: behind the
 * editor too, the row keeps no envelope, the tab's title none, and the engine's row the time of the reply with words,
 * while its time of last activity moves on. The page shows neither quiet reply.
 */
const fs = require('fs');
const path = require('path');
const { openClaude } = require('./t4-context');
const sessionList = require('./session-list');

const SIDEBAR = '#workbench\\.parts\\.sidebar';
const ENVELOPE = require('../../../../chat/src/shared/envelope').COLOUR;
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
  /* The conversation's row in the session list, outside Recently closed: whether it is there and has the envelope. */
  const listRow = () => sl.sl.evaluate((key) => {
    const r = document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${key}']`);
    return r ? { title: r.querySelector('.sl-title').textContent, unread: !!r.querySelector('.sl-unread'), time: (r.querySelector('.sl-time') || {}).textContent || '' } : null;
  }, JSON.stringify(['claude-code', id])).catch(() => null);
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
   * Sends `text` from the box, puts an untitled editor in front of the tab once the program has the message, lets the
   * turn go on past its gate `gate`, and resolves once the conversation says the turn ended: with a reply (`quiet`
   * false) or with quiet replies only. { at, snap, behind }, `behind` whether the tab was behind the editor then.
   */
  const behind = async (gate, text, quiet) => {
    const at = Date.now();
    const before = conv.received().length;
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    await until(() => (conv.received().length > before ? true : null), 15000);
    untitled = (await hide().catch(() => '')) || '';
    const hidden = await until(async () => { const x = await tabOf(); return x && !x.active ? x : null; }, 10000);
    fs.writeFileSync(path.join(gates, gate), '');
    const s = await until(async () => {
      const x = await snap();
      return x && x.activity === 'stopped' && (quiet ? x.quietAt >= at : x.lastReplyAt >= at) ? x : null;
    }, 30000);
    return { at, snap: s, behind: !!hidden && !(await tabOf() || {}).active };
  };
  try {
    if (!check(!!await sl.show(), "t4-context-quiet: Agent Tower's session list shows in the side bar")) return;

    // CQ1. A reply with words while the tab is behind: the row has the envelope, the engine's row the reply's time.
    const loud = await behind('q1', `[turn:t4-context-reply] q1 ${WORDS}`, false);
    const marked = await until(async () => { const r = await listRow(); return r && r.unread ? r : null; }, 30000);
    const r1 = await engineRow();
    check(loud.behind && !!loud.snap && !!marked && !!r1 && r1.lastReplyAt >= loud.at,
      "a reply with words that lands while the conversation's tab is behind another marks its session list row with the envelope, and the engine's row has it as the last reply",
      { loud, row: marked || await listRow(), engine: r1 });
    await shot('t4ctx-quiet-unread', { features: ['claude-quiet-reply-list'], part: SIDEBAR,
      expect: "Agent Tower's session list in the side bar. The row of the Claude Code conversation open in this window, whose title starts with \"[turn:t4-context-reply] q1\", has an envelope after its title, before its time: a reply in it has not been read. No error notice." });
    await front();
    const read = await until(async () => { const r = await listRow(); return r && !r.unread ? r : null; }, 30000);
    check(!!read, 'once the tab is in front again, the row has no envelope', read || await listRow());
    const lastWords = r1 ? r1.lastReplyAt : 0;

    // CQ2 and CQ3. Quiet replies while the tab is behind: no envelope, and the last reply stays the one with words.
    for (const [gate, text, what] of [['q2', '-', 'only a dash'], ['q3', '--ls [[quiet]]', 'only [[quiet]] after it runs ls']]) {
      const was = await engineRow();
      const quiet = await behind(gate, `[turn:t4-context-reply] ${gate} ${text}`, true);
      /* Longer than the list takes to read its rows again and to count a reply unread. */
      await sleep(8000);
      const row = await listRow(), engine = await engineRow(), tab = await tabOf(), s = await snap();
      check(quiet.behind && !!quiet.snap && !!row && !row.unread && !!tab && !tab.label.includes(ENVELOPE) && !!s && !s.unseen,
        `a turn that answers ${what} while the tab is behind another leaves its session list row and its tab without the envelope`, { quiet, row, tab, unseen: s && s.unseen });
      check(!!engine && engine.lastReplyAt === lastWords && !!was && engine.lastActiveAt > was.lastActiveAt,
        `after the turn that answers ${what}, the engine's row still has the reply with words as its last reply, and its last activity has moved on`,
        { lastWords, engine: engine && { lastReplyAt: engine.lastReplyAt, lastActiveAt: engine.lastActiveAt }, was: was && { lastReplyAt: was.lastReplyAt, lastActiveAt: was.lastActiveAt } });
      if (gate === 'q3') {
        await shot('t4ctx-quiet-read', { features: ['claude-quiet-reply-list'], part: SIDEBAR,
          expect: "Agent Tower's session list in the side bar. The row of the Claude Code conversation open in this window, whose title starts with \"[turn:t4-context-reply] q1\", has no envelope after its title: only its time follows it. No error notice." });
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
