// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new conversation's first turn, for test/vscode/chat/run.js on the fake backend. When the turn ends and the
 * conversation has its title, the tab in front shows that title on the page it already had (chat/index.js
 * retitleTab): the page's performance.timeOrigin is the one it had before the turn, and words typed in its box while
 * the turn ran are still there. The tab's resource keeps the name it was opened under, which names the tab after a
 * reload while it is behind another and not shown, until the window names it by the conversation's title a moment after
 * its start (chat/src/host/restored-names.js, whose own step is restored-reveal); once shown, it keeps that tab and
 * builds its page once: it is not opened again under the conversation's title (chat/index.js retitleTab), which built
 * the page twice and showed two tabs of it for a moment.
 */
const WORDS = 'Words typed while the first turn runs.';
const ASK = 'Reply with only the word delta.';
/* A title as its tab and its resource show it, shortened as Claude Code's panel shortens one (chat/src/host/agenttower-source.js
   tabTitle). */
const onTab = (t) => (t.length > 25 ? `${t.slice(0, 24)}\u2026` : t);

/* What the page shows of itself: when its document began, the text in its box, and whether it is the page marked. */
function look() {
  return { origin: performance.timeOrigin, box: (document.getElementById('input') || {}).value, marked: window.__firstTurnMark === true };
}

/* t: { page, call, ext, check, shot, until, sleep, reload } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload } = t;
  /* The chat page of conversation `id`, whichever frame it is in. */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  /* Each chat tab: its conversation, the name its resource carries, its label, and whether it is its group's front tab. */
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], name: x.input.uri.path.split("/").slice(2).join("/"), label: x.label, active: x.isActive, column: x.group.viewColumn }));`);
  const tabOf = async (id) => ((await tabs()) || []).find((x) => x.id === id) || null;
  const close = (ids) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => false);
  const open = async () => {
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    return until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  };

  // F1. The first turn ends and the tab takes the conversation's title on the page it had.
  const id = await open();
  check(!!id, 'a new conversation opens in a tab of its own');
  if (!id) return;
  const f = await until(() => pageOf(id), 30000);
  check(!!f, 'its chat page loaded');
  if (!f) { await close([id]); return; }
  const opened = await tabOf(id);
  await f.evaluate(() => { window.__firstTurnMark = true; });
  await f.fill('#input', WORDS);
  const before = await f.evaluate(look);
  /* On for this step only, as in run.js's reload step: it would replace the page that the other steps hold. */
  await ext('return api.test.retitleTabs(true);');
  let other = '';
  try {
    await ext('await api.test.send(arg.id, arg.text); return true;', { id, text: ASK });
    const title = await until(() => ext('const s = api.test.snapshot(arg); return s && s.activity === "stopped" && s.lastReplyAt && s.named ? s.title : null;', id), 60000);
    check(!!title, 'the turn ends and the conversation has a title', await ext('return api.test.snapshot(arg);', id));
    const labelled = title ? await until(async () => { const x = await tabOf(id); return x && x.label.includes(onTab(title)) ? x : null; }, 10000) : null;
    /* The tab would be opened again 300 ms after the conversation changed; a new page has loaded well within this. */
    await sleep(3000);
    const g = await until(() => pageOf(id), 10000);
    const after = g ? await g.evaluate(look) : null;
    const builds = await ext('return api.test.pageBuilds().filter((b) => b.id === arg);', id).catch(() => null);
    console.log(`  note  first turn: performance.timeOrigin ${before.origin} before, ${after ? after.origin : 'no page'} after`);
    check(!!labelled && !!after && after.marked && after.origin === before.origin && after.box === WORDS,
      "once the first turn ends, the tab shows the conversation's title on the page it had: the same performance.timeOrigin, and the words typed in its box are still there",
      { title, labelled, before, after, builds, opened, now: await tabOf(id) });
    await shot('first-turn-01-titled', { features: ['first turn keeps the page'], part: '#workbench\\.parts\\.editor',
      expect: `A chat tab named "${onTab(ASK)}" in front; its page shows that message and the fake reply under it, and the message box at the bottom holds "${WORDS}".` });
    await g.fill('#input', '').catch(() => {});

    // F2. Behind another tab across a reload, then shown: the tab VS Code brought back keeps its page.
    other = await open();
    check(!!other, 'another new conversation opens in front of it');
    const behind = await tabOf(id);
    if (!other || !behind || behind.active || behind.column !== (await tabOf(other) || {}).column) {
      check(false, 'the first tab is behind the second in the same group', { behind, other: other && await tabOf(other) });
      return;
    }
    await ext('return api.test.retitleTabs(false);');
    await reload();
    await until(() => ext('return !!(api && api.test);'), 60000);
    /* Read before the tab is shown: VS Code does not build the page of a tab behind another until it is shown. */
    const restored = await until(async () => { const x = await tabOf(id); return x && !x.active ? x : null; }, 30000);
    console.log(`  note  after the reload, before it is shown, the tab behind is named ${JSON.stringify(restored && restored.label)} (its resource: ${JSON.stringify(restored && restored.name)})`);
    check(!!restored && (restored.name === behind.name || restored.name === onTab(title)),
      "after a reload the tab is back behind the other one, under the resource it was opened with or, once the window has named it, the conversation's title",
      { before: behind, after: restored });
    await ext('return api.test.retitleTabs(true);');
    await call('const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg); await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return true;', id);
    const shown = await until(async () => { const x = await tabOf(id); return x && x.active ? x : null; }, 30000);
    const back = shown ? await until(async () => { const h = await pageOf(id); return h && await h.evaluate((w) => document.getElementById('log').textContent.includes(w), ASK).catch(() => false) ? h : null; }, 30000) : null;
    const originShown = back ? await back.evaluate(() => performance.timeOrigin).catch(() => 0) : 0;
    /* The tab would be opened again 300 ms after it was shown, and its new page loaded well within this. */
    await sleep(3000);
    const mine = ((await tabs()) || []).filter((x) => x.id === id);
    const still = await pageOf(id);
    const originLater = still ? await still.evaluate(() => performance.timeOrigin).catch(() => 0) : 0;
    check(!!back && mine.length === 1 && mine[0].active && [behind.name, onTab(title)].includes(mine[0].name) && mine[0].label.includes(onTab(title)) && !!originShown && originLater === originShown,
      "once its tab is shown, its page has the conversation so far, in one tab named by the conversation's title; that tab does not open a second time under the title, and its page is built only once",
      { shown, mine, page: !!back, originShown, originLater });
  } finally {
    await ext('return api.test.retitleTabs(false);').catch(() => {});
    await close([id, other].filter(Boolean));
  }
}

module.exports = { run, WORDS };
