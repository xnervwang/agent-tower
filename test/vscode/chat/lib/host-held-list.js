// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations the conversation host still has open, their tabs closed, after agentTower.chat.runInBackground was
 * turned off and the window reloaded, opened from Agent Tower's session list, on the fake backend, for
 * test/vscode/chat/run.js. With the setting on, two conversations whose tabs are then closed, the host keeping them:
 * Listed idle, whose turn has ended, and Listed busy, whose turn runs on in the host. With the setting off, after a
 * reload, no tab shows either. Clicking Listed idle's row opens its tab here at once, the host having let go of it, and a
 * message typed there is answered. Clicking Listed busy's row opens its tab with its history under the banner that says
 * it runs in the Agent Tower background process, the host going on with its turn, and once that turn has run to its end
 * the tab opens it here by itself with the turn's reply. No notice says to close it there first, or that it is open in
 * another VS Code window. The setting stays off, as the run has it.
 *
 * Listed busy's turn waits on the fake backend's release file (chat/test/vscode/fake-backend.js
 * AGENT_TOWER_CHAT_FAKE_RELEASE): the step ends it once its tab has shown the turn running there, and its 40 seconds
 * remain the longest it waits. The variable goes into OpenCode's environment once the window runs its conversations in
 * the host, so that the change restarts the host's OpenCode with it, whether the host started now or an earlier step
 * left it running.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SCHEME = 'agenttowerchat-session:/';
const EDITOR = '#workbench\\.parts\\.editor';
const BUSY_TEXT = 'Wait 40 seconds, then reply with only the word listlate.';
/* The banner's words for a turn running there (src/host/host-let-go.js). */
const RUNS_THERE = require(path.join(ROOT, 'chat', 'src', 'host', 'host-let-go.js')).WORDS.working;
const REFUSED = /first, so that two programs do not write the same conversation|another VS Code window/;

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, front, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, root } = t;
  const { setting } = require('./window').helpers(call);
  const list = require('./session-list').create({ page, call, until, sleep });
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const tabsOf = (id) => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg).length;', id);
  const closeTabs = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id).map((c) => ({ state: c.state, attached: c.attached }));
  const say = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const answered = (f, word, ms = 30000) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), ms);
  const look = (f) => f.evaluate(() => {
    const b = document.querySelector('#heldBar .held-text');
    return { banner: b && b.offsetParent ? b.textContent : '', inert: document.getElementById('composer').inert === true, log: document.getElementById('log').textContent,
      status: document.body.dataset.status || '', text: document.body.innerText };
  }).catch((e) => ({ error: e.message }));
  /* How many events the fake backend's record of `id` holds (chat/test/vscode/fake-backend.js), for a failure. */
  const recorded = (id) => {
    let r = null;
    try { r = (JSON.parse(fs.readFileSync(path.join(chatHome || '', 'fake-backend.json'), 'utf8')).sessions || {})[id] || null; } catch (e) { return `unread: ${e.message}`; }
    return r && Array.isArray(r.events) ? r.events.length : null;
  };
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent)).catch(() => []);
  /* The page of `id` once `test` holds for what it shows ({ f, s }), found again each time: the tab gets a page of its
     own in place of the one that showed its history once the host lets go of it. */
  const settled = (id, test, ms) => until(async () => {
    const g = await frameWith(page, '#input', 3000, id).catch(() => null);
    const s = g ? await look(g) : null;
    return s && !s.error && test(s) ? { f: g, s } : null;
  }, ms);
  const lookAt = async (id) => { const g = await frameWith(page, '#input', 3000, id).catch(() => null); return g ? look(g) : null; };
  const fresh = async (title) => {
    const known = (await chatUris()) || [];
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const x = await inFront(); return x && !known.some((u) => u.startsWith(`${SCHEME}${x}`)) ? x : null; }, 15000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (f) { await say(f, 'Reply with only the word listfirst.'); await answered(f, 'listfirst'); await ext('return api.test.rename(arg.id, arg.title);', { id, title }).catch(() => {}); }
    return { id, f };
  };
  /* Clicks the session list's row of `id` outside Recently closed, as the user does. */
  const clickRow = async (id) => {
    if (!list.sl) await list.show();
    const r = await list.wait((rs) => !!rs.find((x) => x.id === id && x.section !== 'closed' && x.shown), 20000);
    if (!r) return false;
    await list.row(id).click();
    return true;
  };
  const releaseFile = path.join(root, 'listed-release');
  const ids = [];
  try {
    // HL1. The setting on, after a reload: the conversations run in the host.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
    await setting('agentTower.chat.opencode.environment', { AGENT_TOWER_CHAT_FAKE_RELEASE: releaseFile });

    // HL2. Listed idle, its turn over, and Listed busy, a turn running in the host; their tabs closed, the host keeping both.
    const idle = await fresh('Listed idle');
    const busy = await fresh('Listed busy');
    ids.push(idle.id, busy.id);
    if (!check(!!idle.f && !!busy.f && idle.id !== busy.id, 'two conversations open in the host, Listed idle and Listed busy', { idle: idle.id, busy: busy.id })) return;
    await say(busy.f, BUSY_TEXT);
    const running = await until(async () => { const h = await held(busy.id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
    check(!!running, "Listed busy's turn runs in the host", await held(busy.id));
    await closeTabs(idle.id);
    await closeTabs(busy.id);
    const kept = await until(async () => { const a = await held(idle.id), b = await held(busy.id); return a.length === 1 && b.length === 1 && a[0].attached === 0 && b[0].attached === 0 ? { a, b } : null; }, 15000);
    check(!!kept && kept.b[0].state === 'working', 'with their tabs closed the host keeps both, no window attached, Listed busy still running its turn',
      { idle: await held(idle.id), busy: await held(busy.id) });

    // HL3. The setting off, and the window reloads while that turn runs: no tab shows either.
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'with the setting off, after a reload the chat pages run their engines in the window');
    check(await tabsOf(idle.id) === 0 && await tabsOf(busy.id) === 0, 'no tab shows Listed idle or Listed busy after the reload');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

    // HL4. Listed idle opened from the session list: its tab opens it here at once, the host having let go of it.
    await list.show();
    const clickedIdle = await clickRow(idle.id);
    const opened = clickedIdle ? await settled(idle.id, (s) => !s.banner && !s.inert && s.status === 'idle' && s.log.includes('listfirst'), 30000) : null;
    const open = opened && opened.s;
    const idleHeld = await held(idle.id);
    check(clickedIdle && !!open && idleHeld.length === 0, "clicking Listed idle's row in the session list opens it in a tab here at once: no banner, its message box in use, and the host has let go of it",
      { clicked: clickedIdle, page: open || await lookAt(idle.id), host: idleHeld, recorded: recorded(idle.id), rows: list.sl ? await list.rows().catch(() => null) : null });
    const idleSaid = open ? await (async () => { await say(opened.f, 'Reply with only the word listagain.'); return answered(opened.f, 'listagain'); })() : null;
    check(!!idleSaid, 'a message typed there is answered');

    // HL5. Listed busy opened from the session list: its history under the banner while the host runs its turn.
    const clickedBusy = await clickRow(busy.id);
    const waiting = clickedBusy ? await settled(busy.id, (s) => s.banner && s.log.includes(BUSY_TEXT), 30000) : null;
    const hostNow = await held(busy.id);
    check(clickedBusy && !!waiting && waiting.s.banner.startsWith(RUNS_THERE) && !waiting.s.inert && hostNow.length === 1 && hostNow[0].state === 'working',
      "clicking Listed busy's row opens its tab with its history under a banner saying it runs in the Agent Tower background process, its message box in use while the turn runs there, and the host goes on with its turn",
      { clicked: clickedBusy, page: (waiting && waiting.s) || await lookAt(busy.id), host: hostNow });
    const said = (await toasts()).filter((x) => REFUSED.test(x));
    check(!said.length, 'no notice says to close it there first, or that it is open in another VS Code window', said);
    await page.mouse.move(2, 450);
    await shot('hl1-list-held-running', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'session list'],
      expect: `The chat tab "Listed busy" in front, opened from the session list. Above its log a banner with a lock icon: "${RUNS_THERE}" and a Try again button at its right. Under it the conversation so far: "Reply with only the word listfirst.", the reply "listfirst", then "${BUSY_TEXT}" and under it a "Working…" row. The message box below says "Queue another message…" and is in use (not dimmed). No notice says "Close it there first" or "another VS Code window".` });
    /* The tab has shown the turn running in the host; what follows needs it over. */
    try { fs.writeFileSync(releaseFile, '1'); } catch (_) { /* the turn waits all its seconds */ }

    // HL6. Once its turn has run to its end in the host, Listed busy's tab opens it here by itself.
    const done = await settled(busy.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /listlate/.test(s.log.replace(BUSY_TEXT, '')), 90000);
    const after = done && done.s;
    const busyHeld = await held(busy.id);
    check(!!after && busyHeld.length === 0, "once its turn has run to its end there, Listed busy's tab opens it here by itself with the turn's reply, and the host has let go of it",
      { page: after || await lookAt(busy.id), host: busyHeld, recorded: recorded(busy.id) });
    const busySaid = after ? await (async () => { await say(done.f, 'Reply with only the word listnext.'); return answered(done.f, 'listnext'); })() : null;
    check(!!busySaid, 'and a message typed there is answered');
    await page.mouse.move(2, 450);
    await shot('hl2-list-held-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'session list'],
      expect: `The chat tab "Listed busy" in front, with no banner above its log. Its log: "Reply with only the word listfirst." and "listfirst", "${BUSY_TEXT}" and the reply "listlate", then "Reply with only the word listnext." and the reply "listnext". The message box is in use (not dimmed). No notice says "Close it there first" or "another VS Code window".` });
  } finally {
    for (const id of ids.filter(Boolean)) await closeTabs(id);
    if (await ext('return api.test.usesHost();').catch(() => false)) { await setting('agentTower.chat.runInBackground', false); await reloaded(); }
    /* With the window running its conversations here, so that the change restarts only this window's OpenCode. */
    await setting('agentTower.chat.opencode.environment', undefined).catch(() => {});
  }
}

module.exports = { run };
