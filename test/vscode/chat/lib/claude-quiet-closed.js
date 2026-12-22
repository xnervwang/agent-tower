// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation in the conversation host (agentTower.chat.runInBackground) on the stand-in claude program
 * (helper/claude-stand-in.js, with its transcript), whose tab is closed while a turn runs and opened again from the
 * session list, for test/vscode/chat/run.js on the fake backend. A reply that comes with its tab closed marks its row
 * in Agent Tower's session list unread within seconds; opened from the list and read, the row is read. A turn that
 * answers [[quiet]] with the tab closed leaves the row read and puts up no "finished" notification. Opened from the
 * list again, a reply that comes with its tab behind another marks the row unread within seconds, and the tab's icon
 * has the bell (chat/src/host/logo.js), with nothing after its title. The settings go back as they were and the window reloads with the host off.
 */
const fs = require('fs');
const path = require('path');
const { isUnread, tabIconFile } = require('./tab-icons');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const ask = (word) => `Reply with exactly the single word ${word} and nothing else.`;
const QUIET = 'Reply with exactly [[quiet]] and nothing else.';
/* How soon a reply is to mark the row unread: a few of the list's own refreshes, well under its full reread. */
const UNREAD_MS = 15000;

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const list = require('./session-list').create({ page, call, until, sleep });
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, label: x.label }));`);
  const tabOf = async (id) => ((await tabs()) || []).find((x) => x.id === id) || null;
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const toFront = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    if (!t) return false;
    await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false });
    return true;`, id);
  const fresh = async (known) => until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  /* What the conversation host's state file says of `id` ({ state, lastReplyAt, quietAt, lastActiveAt, ... }), from the
     newest instance that has it. */
  const hostRow = async (id) => {
    let best = null;
    try {
      for (const n of fs.readdirSync(d.instances)) {
        let st = null;
        try { st = JSON.parse(fs.readFileSync(path.join(d.instances, n, 'state.json'), 'utf8')); } catch (_) { continue; }
        const c = st && st.conversations && st.conversations[`claude:${id}`];
        if (c && (!best || (c.lastActiveAt || 0) > (best.lastActiveAt || 0))) best = c;
      }
    } catch (_) { /* no instance yet */ }
    return best;
  };
  const key = (id) => JSON.stringify(['claude-code', id]);
  /* Whether the session list's row of `id`, outside Recently closed, has the bell of an unread reply; null with no row. */
  const unread = (id) => (!list.sl ? Promise.resolve(null) : list.sl.evaluate((k) => {
    const r = [...document.querySelectorAll('.sl-row')].find((x) => x.dataset.key === k && !x.closest('.sl-section[data-key="closed"]'));
    return r ? !!r.querySelector('.sl-unread') : null;
  }, key(id)).catch(() => null));
  const openFromList = (id) => (!list.sl ? Promise.resolve(false) : list.sl.evaluate((k) => {
    const r = [...document.querySelectorAll('.sl-row')].find((x) => x.dataset.key === k && !x.closest('.sl-section[data-key="closed"]'));
    if (!r) return false;
    (r.querySelector('.sl-title') || r).click();
    return true;
  }, key(id)).catch(() => false));
  /* The notifications in VS Code's notification centre, as their text. */
  const notices = async () => {
    await call('await vscode.commands.executeCommand("notifications.showList"); return true;').catch(() => {});
    await sleep(800);
    const out = await page.evaluate(() => [...document.querySelectorAll('.notifications-list-container .monaco-list-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim())).catch(() => []);
    await call('await vscode.commands.executeCommand("notifications.hideList"); return true;').catch(() => {});
    return out;
  };
  /* What the window, the host and the list's record say of `id`, for a failed check. */
  const record = (id) => {
    const dir = path.join(home, '.agent-work-plan', 'session-list');
    try {
      for (const f of fs.readdirSync(dir)) { const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).s || {}; if (s[key(id)]) return s[key(id)]; }
    } catch (_) { /* none yet */ }
    return null;
  };
  const state = async (id) => ({ at: Date.now(), unread: await unread(id), tab: await tabOf(id), host: await hostRow(id), seen: record(id),
    page: await ext('const s = api.test.snapshot(arg); return s && { unseen: s.unseen, activity: s.activity, lastReplyAt: s.lastReplyAt, quietAt: s.quietAt || 0 };', id).catch(() => null) });
  const pageOf = (id) => frameWith(page, '#input', 30000, id);
  const say = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const replied = (f, word) => until(() => f.evaluate((w) => document.body.dataset.status === 'idle' && (document.getElementById('log') || {}).textContent.includes(w), word), 30000, 250);
  /* The host's row once a turn sent at `t0` has ended: with a reply after it, or, `quiet`, as a quiet turn. */
  const ended = (id, t0, quiet = false) => until(async () => { const h = await hostRow(id);
    return h && h.state === 'stopped' && (quiet ? h.quietAt > t0 : h.lastReplyAt > t0 && !(h.quietAt > 0)) ? h : null; }, 30000, 250);

  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const standInLog = path.join(root, 'claude-quiet-stand-in.jsonl');
  let id = '';
  let dummy = '';
  try {
    // QC1. The stand-in's channel, the folder trusted for Claude Code, and the conversation host on.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
    await list.show();

    // QC2. Another conversation's tab, and a Claude Code conversation that answers with its tab in front.
    let known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    dummy = await fresh(known);
    known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await fresh(known);
    let f = id ? await pageOf(id) : null;
    if (!check(!!dummy && !!f, 'a Claude Code conversation opens in a tab beside another conversation', { dummy, id })) return;
    await say(f, ask('ALPHA'));
    check(!!await replied(f, 'ALPHA'), "the stand-in's one-word reply ends the turn with its tab in front", await state(id));

    // QC3. A reply that comes with its tab closed marks the row unread within seconds.
    const bravoSent = Date.now();
    await say(f, ask('BRAVO'));
    await sleep(200);
    await closeTab(id);
    const bravo = await ended(id, bravoSent);
    const bravoAt = Date.now();
    const markedClosed = bravo ? await until(() => unread(id), UNREAD_MS, 500) : null;
    check(!!markedClosed, 'a reply that comes with its tab closed marks its row in the session list unread within seconds',
      { ms: Date.now() - bravoAt, state: await state(id) });

    // QC4. Opened from the list and read, the row is read.
    await openFromList(id);
    f = await pageOf(id);
    const read = f ? await until(async () => (await unread(id)) === false, 15000, 500) : null;
    check(!!read, 'opened from the session list and in front, the row is read', await state(id));
    await sleep(3000);

    // QC5. [[quiet]] with the tab closed: the row stays read and no notification says the conversation finished.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const before = await notices();
    const quietSent = Date.now();
    await say(f, QUIET);
    await sleep(200);
    await closeTab(id);
    const quiet = await ended(id, quietSent, true);
    check(!!quiet, 'the quiet turn ends in the host with its tab closed', await state(id));
    const watched = [];
    for (let i = 0; i < 12; i++) { watched.push(await state(id)); await sleep(1000); }
    const after = await notices();
    const finished = after.filter((n) => !before.includes(n) && /finished/.test(n));
    check(!finished.length, 'a turn that answers [[quiet]] with its tab closed puts up no "finished" notification', { finished, watched });
    check(watched.every((s) => s.unread === false), 'and its row stays read in the session list all along', watched);

    // QC6. Opened from the list again; a reply that comes with its tab behind another marks the row unread within seconds.
    await openFromList(id);
    f = await pageOf(id);
    await sleep(8000);
    if (!check(!!f, 'opened from the session list again, its page is up', await state(id))) return;
    const charlieSent = Date.now();
    await say(f, ask('CHARLIE'));
    await sleep(300);
    await toFront(dummy);
    const charlie = await ended(id, charlieSent);
    const charlieAt = Date.now();
    const trail = [];
    const markedBehind = charlie ? await until(async () => { const s = await state(id); trail.push(s); return s.unread === true ? s : null; }, UNREAD_MS, 1000) : null;
    check(!!markedBehind, 'after a quiet turn with its tab closed, a reply that comes with its tab behind another marks its row unread within seconds, as without that turn',
      { ms: Date.now() - charlieAt, trail });
    const tab = await tabOf(id);
    const icon = tab ? await until(async () => { const f = await tabIconFile(page, tab.label); return isUnread(f) ? f : null; }, 10000, 300) || await tabIconFile(page, tab.label) : '';
    check(!!tab && isUnread(icon) && !tab.label.includes('\u{1F514}'), "its tab's icon has the bell, and nothing follows its title", { tab, icon });
    await list.away();
    await shot('qc1-reply-after-quiet', { features: ['quiet reply with tab closed'], part: '#workbench\\.parts\\.sidebar',
      expect: `Agent Tower's session list in the side bar. The row "${ask('ALPHA')}" (cut at the list's width) has the bell of an unread reply at its right end and the blue stripe of a conversation open here. No notification is on the screen, and none says that conversation finished.` });
  } finally {
    if (id) await closeTab(id);
    if (dummy) await closeTab(dummy);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await reloaded().catch(() => {});
  }
}

module.exports = { run };
