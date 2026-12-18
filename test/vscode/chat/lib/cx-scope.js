// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How far a Codex page's switches and what it remembers reach, for test/vscode/chat/run.js (step cx-scope), on the
 * stand-in app-server (test/fake-codex-app-server.js, with test/fake-codex/scope.js) as the only Codex channel, in two windows of one VS Code: window A,
 * the run's own, and window B, opened beside it on the same folder (lib/window.js openWindow). As the run's settings
 * have it (agentTower.chat.runInBackground off), each window runs its own engine and its own app-server; the global
 * state, the engine's storage folder and the stand-in's request log are the same for both.
 *
 *   model        a model picked on a page of window A goes with that conversation's next turn; a conversation started
 *                in window B afterwards starts on Codex's default, and Codex's configuration is not written
 *   IDE context  turned off on a page of window A, it reads off on a page of window B once window B is brought to the
 *                front
 *   approval     Approve for me picked in window A is the mode window B's next new conversation starts in
 *   draft        the words left in the box of a conversation whose tab window A closed are in its box when window B
 *                opens it
 *   place        a conversation the sidebar of window A shows again opens at the row it was read at, away from its end
 *
 * Window B is closed at the end, the channel setting and the IDE context switch are put back, and the tabs close.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../../../lib/jsonl');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* Threads numbered after the stand-in's process, so that the two windows' stand-ins give no two conversations one id. */
const OWN_IDS = path.join(ROOT, 'test', 'fake-codex', 'scope.js');
const CHANNEL = 'Codex scope';
const DRAFT = 'Words left for the other window';
const SIDE = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const CHAT = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate(); const api = ex && ex.chat;';

/* What a Codex page shows: its conversation, whether its scripts have run and it is idle, its messages, the IDE context
   button, the box's words and the log's place: the first row reaching below the log's top, how far below it starts and
   the start of its words, and whether the log is at its end. */
function readPage() {
  const log = document.getElementById('log');
  const ide = document.getElementById('ideCtx');
  const status = document.getElementById('status');
  const top = log ? log.getBoundingClientRect().top : 0;
  let reading = null;
  for (const n of log ? log.children : []) {
    if (!n.dataset || !n.dataset.id || !n.getClientRects().length) continue;
    const r = n.getBoundingClientRect();
    if (r.bottom - top > 0) { reading = { id: n.dataset.id, offset: Math.round(r.top - top), words: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60) }; break; }
  }
  const input = document.getElementById('input');
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '', ready: !!document.body.dataset.status, idle: !status || status.hidden,
    users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length,
    ide: !!ide && !ide.hidden && ide.getClientRects().length > 0, box: input ? input.value : '',
    reading, end: !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 40, tall: log ? log.scrollHeight / Math.max(1, log.clientHeight) : 0 };
}

/* t: { page, call, ext, win, check, shot, until, sleep, out } */
async function run(t) {
  const { page, call, ext, win, check, shot, until, sleep, out } = t;
  const { setting } = require('./window').helpers(call);
  const dir = path.join(out, 'cx-scope');
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const log = path.join(dir, 'requests.jsonl');
  const asked = (method) => { try { return readJsonLines(log).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const seen = { a: new Set(), b: new Set() };
  let b = null;
  const tabs = [];
  /* Window B as it is, beside the step's other results, when a check that looks at it fails. */
  const keepB = async (name) => { if (b) await b.page.screenshot({ path: path.join(dir, `b-${name}.png`) }).catch(() => {}); };
  /* The Codex chat page in `pg` that no step here has had yet, or the one of conversation `id`, once its scripts ran. */
  const pageIn = (pg, known, id = '') => until(async () => {
    for (const f of pg.frames()) {
      let r = null;
      try { r = await f.evaluate(() => (document.body && document.body.dataset.agent === 'Codex' && document.getElementById('input') && document.body.dataset.status ? document.body.dataset.conversation || '' : null)); } catch (_) { r = null; }
      if (r === null) continue;
      if (id ? r === id : !known.has(r)) return f;
    }
    return null;
  }, 30000);
  const look = (f) => f.evaluate(readPage).catch(() => null);
  /* A message sent on page `f` of window page `pg`, once its turn is over: what the page then shows, with `f` the
     page it went on, which the first message of a conversation that waited for it may have replaced. */
  const say = async (pg, f, words, side) => {
    const before = (await look(f)) || { users: 0, conversation: '' };
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    return until(async () => {
      for (const g of pg.frames()) {
        const r = await look(g);
        if (!r || r.agent !== 'Codex' || !r.ready || !r.conversation) continue;
        const mine = g === f || r.conversation === before.conversation || !seen[side].has(r.conversation);
        if (mine && r.users > before.users && r.idle && r.replies >= r.users) return { ...r, f: g };
      }
      return null;
    }, 30000);
  };
  /* A new Codex conversation in a tab of the window `w` ({ page, call }) and its first message: { f, id }. */
  const startIn = async (w, side, words) => {
    await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const f = await pageIn(w.page, seen[side]);
    if (!f) return null;
    const done = await say(w.page, f, words, side);
    if (!done) return null;
    seen[side].add(done.conversation);
    tabs.push({ w, id: done.conversation });
    return { f: done.f, id: done.conversation };
  };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { CODEX_HOME: home, FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: OWN_IDS } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    b = await win.openWindow({ name: 'cx-scope-b' });
    const upB = await until(() => b.call(`${CHAT} return !!(api && api.test);`).catch(() => false), 90000);
    if (!check(!!upB, 'cx-scope: a second window on the same folder opens with Agent Tower in it')) return;

    // 1. The model picked in one conversation.
    const x = await startIn({ page, call }, 'a', 'First in window A');
    const y = x && await startIn(b, 'b', 'First in window B');
    if (!check(!!x && !!y, 'cx-scope: a Codex conversation runs a turn in each window', { x: x && x.id, y: y && y.id })) { await keepB('start'); return; }
    await x.f.evaluate(() => { const api = window.ChatVsCodeApi(); for (const id of ['codex/gpt-other', 'gpt-other']) api.postMessage({ type: 'setModel', id }); });
    await sleep(800);
    await say(page, x.f, 'After the pick in window A', 'a');
    const ranX = asked('turn/start').filter((p) => p.threadId === x.id).pop() || {};
    check(textOf(ranX) === 'After the pick in window A' && ranX.model === 'gpt-other', "cx-scope: the model picked in window A's conversation is the one its next turn runs with", ranX);
    await say(b.page, y.f, 'Again in window B', 'b');
    const ranY = asked('turn/start').filter((p) => p.threadId === y.id).pop() || {};
    check(textOf(ranY) === 'Again in window B' && ranY.model !== 'gpt-other', "cx-scope: the other window's open conversation keeps its own model", ranY);
    const writes = [...asked('config/batchWrite'), ...asked('config/value/write')];
    check(!writes.some((w) => JSON.stringify(w).includes('"model')), "cx-scope: picking a model writes no model to Codex's configuration", writes);

    // 2. The IDE context switch.
    const ideA = await until(async () => { const r = await look(x.f); return r && r.ide ? r : null; }, 10000);
    const ideB = await until(async () => { const r = await look(y.f); return r && r.ide ? r : null; }, 10000);
    if (check(!!ideA && !!ideB, 'cx-scope: IDE context is on on both pages', { a: await look(x.f), b: await look(y.f) })) {
      await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setIdeContext', on: false }));
      const offA = await until(async () => { const r = await look(x.f); return r && !r.ide ? r : null; }, 10000);
      check(!!offA, 'cx-scope: turned off in window A, its page shows IDE context off', await look(x.f));
      await b.page.bringToFront();
      await b.call('return vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");').catch(() => {});
      const offB = await until(async () => { const r = await look(y.f); return r && !r.ide ? r : null; }, 15000);
      if (!check(!!offB, 'cx-scope: once window B comes to the front, its page shows IDE context off too', await look(y.f))) await keepB('ide');
      await page.bringToFront();
      await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setIdeContext', on: true }));
      await until(async () => { const r = await look(x.f); return r && r.ide ? r : null; }, 10000);
    }

    // 3. The approval mode picked last.
    await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'mode', value: 'auto-review' }));
    await sleep(1000);
    const z = await startIn(b, 'b', 'Second in window B');
    const startZ = z ? asked('thread/start').pop() || {} : {};
    check(!!z && startZ.approvalsReviewer === 'auto_review', "cx-scope: Approve for me picked in window A is the mode window B's next new conversation starts in", startZ);
    await x.f.evaluate(() => window.ChatVsCodeApi().postMessage({ type: 'setOption', id: 'mode', value: 'ask' }));
    await sleep(500);

    // 4. A draft left in a conversation window A closes.
    await x.f.fill('#input', DRAFT);
    await sleep(800);
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg))); return true;', x.id).catch(() => {});
    await sleep(1500);
    await b.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', x.id).catch(() => {});
    const xB = await pageIn(b.page, new Set(), x.id);
    const draftB = xB && await until(async () => { const r = await look(xB); return r && r.box === DRAFT ? r : null; }, 15000);
    if (!check(!!draftB, 'cx-scope: the words left in the box of a conversation window A closed are in its box when window B opens it', xB ? await look(xB) : null)) await keepB('draft');
    if (xB) await xB.fill('#input', '').catch(() => {});

    // 5. The place a conversation the sidebar shows again was read at.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
    const sp = await pageIn(page, seen.a);
    let long = null;
    if (sp) {
      let f = sp;
      for (let n = 1; n <= 10; n++) {
        const r = await say(page, f, `Sidebar message ${n}`, 'a');
        if (!r) break;
        f = r.f;
        seen.a.add(r.conversation);
        if (r.tall > 2.5) { long = r; break; }
      }
    }
    if (check(!!long, 'cx-scope: a Codex conversation in the sidebar has a log three screens long', sp ? await look(sp) : null)) {
      const lf = long.f;
      await lf.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round((l.scrollHeight - l.clientHeight) * 0.3); });
      await sleep(1200);
      const left = await look(lf);
      await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
      const other = await pageIn(page, seen.a);
      const otherDone = other && await say(page, other, 'Another in the sidebar', 'a');
      if (otherDone) seen.a.add(otherDone.conversation);
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      const homeF = await until(async () => { for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.getElementById('homeInput'))) return f; } catch (_) { /* not ready */ } } return null; }, 15000);
      const row = homeF ? await until(async () => { const r = homeF.locator('.home-row', { hasText: 'Sidebar message 1' }).first(); return (await r.count()) ? r : null; }, 15000) : null;
      if (check(!!row, "cx-scope: the sidebar's home page lists the first conversation", homeF ? await homeF.evaluate(() => document.body.innerText.slice(0, 2000)).catch(() => null) : null)) {
        await row.click();
        const back = await pageIn(page, new Set(), long.conversation);
        const at = back && await until(async () => { const r = await look(back); return r && r.reading && r.replies >= long.replies ? r : null; }, 15000);
        await sleep(800);
        const now = back ? await look(back) : null;
        check(!!at && !!now && !!left && !!left.reading && !now.end && now.reading && now.reading.words === left.reading.words && Math.abs(now.reading.offset - left.reading.offset) <= 40,
          'cx-scope: the conversation the sidebar shows again opens at the row it was read at, not at its end', { left: left && left.reading, now: now && now.reading, end: now && now.end });
        const where = await ext('return api.test.sidebar();').catch(() => null);
        await page.mouse.move(2, 450);
        await shot('cx-scope-01-place', { features: ['cx-scope'], part: SIDE[(where || {}).viewId] || null,
          expect: 'The Agent Tower Chat view in the side bar shows a Codex conversation whose messages read "Sidebar message 1", "Sidebar message 2" and so on, scrolled to somewhere in its middle rather than its end, with the Jump to bottom button showing over the log.' });
      }
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    for (const { w, id } of tabs) {
      await w.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg))); return true;', id).catch(() => {});
    }
    if (b) await b.close().catch(() => {});
    await page.bringToFront().catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, readPage };
