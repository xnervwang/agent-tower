// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab VS Code brings back behind another, for test/vscode/chat/run.js on the fake backend. After a reload such a
 * tab has no page and its conversation is not open, yet Agent Tower's session list shows the conversation in this
 * window: clicking its row brings that tab to the front, where its page is built with the conversation so far
 * (chat/src/host/agenttower-source.js reveal), and Agent Tower's Go to a Conversation does the same at once, without
 * first asking the other windows. Then a window of its own, on a home of its own, is quit with VS Code's Quit command
 * and opened again: the row of the tab behind brings it to the front there too, whether VS Code kept the tab or the
 * chat opened it again from its record (chat/src/host/tab-record.js).
 */
const sessionList = require('./session-list');

/* The fake backend answers "Reply with only the word <word>." with the word alone. */
const ASK = (word) => `Reply with only the word ${word}.`;

/* The chat tabs of a window: conversation, whether in front of its group, whether its group is the active one. */
const chatTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
  .map((t) => ({ id: t.input.uri.path.split("/")[1], active: t.isActive, group: g.isActive, column: g.viewColumn })));`);

/* t: { page, call, ext, check, shot, until, sleep, reload, own() } where own() opens a window of its own on a home of
   its own, and resolves { page, call, ext, quit(), open() }: quit() quits it with VS Code's Quit command, open() opens
   it again on the same folders. */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload } = t;
  const made = [];
  /* A new conversation in front, which has had one turn. */
  const start = async (c, x, word) => {
    const known = ((await chatTabs(c)) || []).map((y) => y.id);
    await c('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const id = await until(async () => { const y = ((await chatTabs(c)) || []).find((z) => z.active && z.group && !known.includes(z.id)); return y ? y.id : null; }, 30000);
    if (!id) return '';
    await x('await api.test.send(arg.id, arg.text); return true;', { id, text: ASK(word) });
    const done = await until(() => x('const s = api.test.snapshot(arg); return !!(s && s.activity === "stopped" && s.lastReplyAt);', id), 60000);
    return done ? id : '';
  };
  /* The row of conversation `id` in a window's session list, clicked, and whether its tab then comes to the front with a
     page that shows `word`'s reply. */
  const clickRow = async (c, x, p, id, word) => {
    const h = sessionList.create({ page: p, call: c, until, sleep });
    if (!await h.show()) return { listed: false };
    const listed = await h.wait((rows) => !!h.find(rows, id, 'ungrouped'), 30000);
    if (!listed) return { listed: false };
    await h.row(id).click();
    const front = await until(async () => { const y = ((await chatTabs(c)) || []).find((z) => z.id === id); return y && y.active && y.group ? y : null; }, 10000, 200);
    const paged = await until(() => x('return api.test.chatPages().includes(arg);', id), 10000);
    const drawn = paged ? await until(async () => {
      for (const f of p.frames()) {
        try { if (await f.evaluate((w) => document.body.dataset.conversation === w.id && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w.word)), { id, word })) return true; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 15000) : null;
    await h.away();
    return { listed: true, front: !!front, paged: !!paged, drawn: !!drawn };
  };

  // R1. After a reload, the row of a tab behind another brings it to the front with its page.
  const behind = await start(call, ext, 'alpha');
  const ahead = behind ? await start(call, ext, 'bravo') : '';
  check(!!behind && !!ahead, 'two conversations open, each in a tab of its own, the second in front of the first', { behind, ahead });
  if (!behind || !ahead) return;
  made.push(behind, ahead);
  try {
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    const back = await until(async () => { const all = (await chatTabs(call)) || []; return all.some((y) => y.id === behind) && all.some((y) => y.id === ahead && y.active) ? all : null; }, 30000);
    const pages = (await ext('return api.test.chatPages();')) || [];
    check(!!back && !back.find((y) => y.id === behind).active && !pages.includes(behind),
      'after a reload the first tab is back behind the second, with no page and its conversation not open', { back, pages });
    const row = await clickRow(call, ext, page, behind, 'alpha');
    check(row.listed && row.front && row.paged && row.drawn,
      "clicking the session list's row of the tab behind brings that tab to the front, and its page shows the conversation so far", row);
    await shot('restored-reveal-01-row', { features: ['restored tab from the session list'], part: '#workbench\\.parts\\.editor',
      expect: `The chat tab in front is named after "${ASK('alpha')}" or a title made from it, and shows that message with the reply "alpha" under it. Beside it is a tab named after "${ASK('bravo')}" or a title made from it; a tab an earlier step left may be there too.` });

    // R2. Go to a Conversation brings such a tab forward at once.
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    const sourceId = (await ext('return api.test.source ? api.test.source.id : "";')) || 'opencode';
    const unshown = await until(async () => {
      const all = (await chatTabs(call)) || [];
      const y = all.find((z) => z.id === ahead);
      return y && !y.active && !((await ext('return api.test.chatPages();')) || []).includes(ahead) ? y : null;
    }, 30000);
    const at = Date.now();
    await call('await vscode.commands.executeCommand("agentTower.openConversation", arg); return true;', { sourceId, sessionId: ahead, title: '' });
    const went = await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.id === ahead); return y && y.active ? Date.now() - at : null; }, 10000, 100);
    /* Asking the other windows first would take window-open.js's WAIT_MS, five seconds, before this window opened it. */
    check(!!unshown && !!went && went < 4000, 'Agent Tower: Go to a Conversation brings a tab restored behind another to the front at once, without first asking the other windows', { unshown: !!unshown, went });
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await sleep(800);
  }

  // R3. A window quit with VS Code's Quit command and opened again.
  if (typeof t.own !== 'function') return;
  let w = null;
  try {
    w = await t.own();
    const first = await start(w.call, w.ext, 'charlie');
    const second = first ? await start(w.call, w.ext, 'delta') : '';
    check(!!first && !!second, 'in a window of its own, two conversations open in tabs, the second in front', { first, second });
    if (!first || !second) return;
    /* The chat writes its record of the tabs half a second after they change. */
    await sleep(1500);
    const before = typeof w.seen === 'function' ? w.seen() : null;
    const quit = await w.quit();
    check(quit, 'VS Code quits with its Quit command');
    if (!quit) return;
    /* The window that quit is not closed again (its close() would end a process tree that is gone). */
    const reopen = w.open;
    w = null;
    w = await reopen();
    const again = await until(async () => {
      const all = (await chatTabs(w.call).catch(() => null)) || [];
      return all.some((y) => y.id === first) && all.some((y) => y.id === second && y.active) ? all : null;
    }, 60000, 500);
    const how = again ? ((await w.ext('return api.test.chatPages();').catch(() => null)) || []).includes(first) ? 'with a page' : 'with no page' : 'missing';
    console.log(`  note  after the quit the first tab is back ${how}`);
    const allTabs = again ? null : await w.call('return vscode.window.tabGroups.all.map((g) => ({ column: g.viewColumn, tabs: g.tabs.map((t) => ({ label: t.label, active: t.isActive, uri: t.input && t.input.uri ? t.input.uri.toString() : "" })) }));').catch((e) => String(e));
    check(!!again, 'opened again, the window has both chat tabs back, the second in front',
      { first, second, before, after: typeof w.seen === 'function' ? w.seen() : null, tabs: allTabs });
    const row = again ? await clickRow(w.call, w.ext, w.page, first, 'charlie') : { listed: false };
    check(row.listed && row.front && row.paged && row.drawn,
      "there, clicking the session list's row of the tab behind brings that tab to the front, and its page shows the conversation so far", row);
  } finally {
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run };
