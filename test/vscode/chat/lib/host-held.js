// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The restored tabs of conversations the conversation host still has open after agentTower.chat.runInBackground was
 * turned off and the window reloaded, on the fake backend, for test/vscode/chat/run.js. With the setting on, two
 * conversations: Held idle, whose turn has ended, and Held busy, whose turn runs on in the host while the setting goes
 * off and the window reloads. Held busy's tab shows its history under a banner that says it runs in the Agent Tower
 * background process and opens here once done, its message box out of use, and the host goes on with its turn. Held
 * idle's tab opens at once, the host having let go of it, and a message typed there is answered. Once Held busy's turn
 * has run to its end in the host, its tab opens by itself with the turn's reply, the host has let go of it, and a
 * message typed there is answered. No page and no notice says it is open in another VS Code window. The setting stays
 * off, as the run has it.
 *
 * Two more run a command in the background across the reload, one for 40 seconds (Held notice) and one for 150 (Held
 * long), each ending between turns and the agent beginning a turn of its own for that end a moment later, as Claude
 * Code does; the fake backend's program in the host then holds the session for a few seconds once the host has let go
 * of it, as a Claude Code program does until it exits. Their restored tabs say they run work in the background there.
 * Held notice's tab opens by itself with the reply of the turn the agent began for the end: the host did not let go
 * of it before that turn began. Held long's does too, with its work having run on for more than 90 seconds after the
 * reload, without Retry being pressed.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SCHEME = 'agenttowerchat-session:/';
const EDITOR = '#workbench\\.parts\\.editor';
const BUSY_TEXT = 'Wait 45 seconds, then reply with only the word heldlate.';
const RUNS_THERE = 'Running in the Agent Tower background process';
const RUNS_WORK = 'Running work in the background in the Agent Tower background process';
const NOTICE_TEXT = 'Use the shell tool to start the command "sleep 40" in the background for 40 seconds, and once it has ended reply on your own with only the word heldnoticed.';
const LONG_TEXT = 'Use the shell tool to start the command "sleep 150" in the background for 150 seconds, and once it has ended reply on your own with only the word heldlong.';
const OTHER_WINDOW = /another VS Code window/;

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, front } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, reload, home, chatHome, chatUris, front } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id).map((c) => ({ state: c.state, attached: c.attached }));
  const say = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const answered = (f, word, ms = 30000) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), ms);
  const look = (f) => f.evaluate(() => {
    const b = document.querySelector('#heldBar .held-text');
    return { banner: b && b.offsetParent ? b.textContent : '', inert: document.getElementById('composer').inert === true, log: document.getElementById('log').textContent,
      status: document.body.dataset.status || '', text: document.body.innerText };
  }).catch((e) => ({ error: e.message }));
  /* How many events the fake backend's record of `id` holds (chat/test/vscode/fake-backend.js): for a failure, whether
     the conversation's turns are in the record its engine here reads. */
  const recorded = (id) => {
    let r = null;
    try { r = (JSON.parse(fs.readFileSync(path.join(chatHome || '', 'fake-backend.json'), 'utf8')).sessions || {})[id] || null; } catch (e) { return `unread: ${e.message}`; }
    return r && Array.isArray(r.events) ? r.events.length : null;
  };
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent)).catch(() => []);
  const pageOf = async (id) => { await front(`${SCHEME}${id}`); return frameWith(page, '#input', 30000, id); };
  /* The page of `id` once `test` holds for what it shows ({ f, s }), found again each time: a tab whose conversation
     opens here once the host has let go of it gets a page of its own in place of the one that showed its history. */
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
    if (f) { await say(f, 'Reply with only the word heldfirst.'); await answered(f, 'heldfirst'); await ext('return api.test.rename(arg.id, arg.title);', { id, title }).catch(() => {}); }
    return { id, f };
  };
  const ids = [];
  try {
    // HH1. The setting on, after a reload: the conversations run in the host.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');

    // HH2. Held idle, its turn over, Held busy, a turn running in the host, and Held notice and Held long, each with a
    // command running in the background.
    const idle = await fresh('Held idle');
    const busy = await fresh('Held busy');
    const notice = await fresh('Held notice');
    const long = await fresh('Held long');
    ids.push(idle.id, busy.id, notice.id, long.id);
    if (!check(!!idle.f && !!busy.f && !!notice.f && !!long.f && new Set([idle.id, busy.id, notice.id, long.id]).size === 4,
      'four conversations open in the host, Held idle, Held busy, Held notice and Held long', { idle: idle.id, busy: busy.id, notice: notice.id, long: long.id })) return;
    const inBackground = async (c, text) => {
      await say(c.f, text);
      await answered(c.f, 'started');
      return until(async () => { const h = await held(c.id); return h.length === 1 && h[0].state === 'background' ? h : null; }, 15000);
    };
    const longStarted = Date.now();
    const bgRunning = [await inBackground(long, LONG_TEXT), await inBackground(notice, NOTICE_TEXT)];
    check(bgRunning.every(Boolean), 'Held long and Held notice each run a command in the background in the host', { long: await held(long.id), notice: await held(notice.id) });
    await say(busy.f, BUSY_TEXT);
    const running = await until(async () => { const h = await held(busy.id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
    check(!!running, "Held busy's turn runs in the host", await held(busy.id));

    // HH3. The setting off, and the window reloads while that turn runs.
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    const reloadedAt = Date.now();
    check(await ext('return api.test.usesHost();') === false, 'with the setting off, after a reload the chat pages run their engines in the window');

    // HH4. Held busy's tab: its history under the banner, its message box out of use, and the host going on with it.
    let f = await pageOf(busy.id);
    const waiting = f ? await until(async () => { const s = await look(f); return s.banner && s.log.includes(BUSY_TEXT) ? s : null; }, 30000) : null;
    const hostNow = await held(busy.id);
    check(!!waiting && waiting.banner.startsWith(RUNS_THERE) && waiting.inert && hostNow.length === 1 && hostNow[0].state === 'working',
      "Held busy's restored tab shows its history under a banner saying it runs in the Agent Tower background process, its message box out of use, and the host goes on with its turn",
      { page: waiting || (f && await look(f)), host: hostNow });
    check(!!waiting && !OTHER_WINDOW.test(waiting.text) && !/could not be opened/.test(waiting.text), 'the tab does not say it is open in another VS Code window, nor that it could not be opened', waiting && waiting.text.slice(0, 600));
    await page.mouse.move(2, 450);
    await shot('hh1-held-running', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held busy" in front. Above its log a banner with a lock icon: "${RUNS_THERE}, from when agentTower.chat.runInBackground was on. This tab opens it here once it is done there." and a Retry button at its right. Under it the conversation so far: "Reply with only the word heldfirst.", the reply "heldfirst", then "${BUSY_TEXT}" and under it a "Working…" row. The message box below says "Queue another message…" and takes no input. Nothing says "another VS Code window" or "could not be opened".` });

    // HH4b. Held notice's and Held long's tabs, opened right after the reload: their history under a banner that says
    // they run work in the background there, the host going on with that work.
    for (const c of [notice, long]) {
      const g = await pageOf(c.id);
      const s = g ? await until(async () => { const x = await look(g); return x.banner && x.log.includes(c === notice ? NOTICE_TEXT : LONG_TEXT) ? x : null; }, 30000) : null;
      const h = await held(c.id);
      check(!!s && s.banner.startsWith(RUNS_WORK) && s.inert && h.length === 1 && h[0].state === 'background',
        `${c === notice ? 'Held notice' : 'Held long'}'s restored tab shows its history under a banner saying it runs work in the background in the Agent Tower background process, and the host goes on with it`,
        { page: s || (g && await look(g)), host: h });
    }

    // HH5. Held idle's tab opens at once, the host having let go of it, and a message there is answered.
    await front(`${SCHEME}${idle.id}`);
    const opened = await settled(idle.id, (s) => !s.banner && !s.inert && s.status === 'idle' && s.log.includes('heldfirst'), 30000);
    const open = opened && opened.s;
    f = opened && opened.f;
    const idleHeld = await held(idle.id);
    check(!!open && idleHeld.length === 0, "Held idle's restored tab opens it here at once: no banner, its message box in use, and the host has let go of it", { page: open || await lookAt(idle.id), host: idleHeld, recorded: recorded(idle.id) });
    const idleSaid = open ? await (async () => { await say(f, 'Reply with only the word heldagain.'); return answered(f, 'heldagain'); })() : null;
    check(!!idleSaid, 'a message typed there is answered');

    // HH6. Held busy's tab opens by itself once its turn has run to its end in the host.
    await front(`${SCHEME}${busy.id}`);
    const done = await settled(busy.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldlate/.test(s.log.replace(BUSY_TEXT, '')), 90000);
    const after = done && done.s;
    f = done && done.f;
    const busyHeld = await held(busy.id);
    check(!!after && busyHeld.length === 0, "once its turn has run to its end there, Held busy's tab opens it here by itself with the turn's reply, and the host has let go of it",
      { page: after || await lookAt(busy.id), host: busyHeld, recorded: recorded(busy.id) });
    const busySaid = after ? await (async () => { await say(f, 'Reply with only the word heldnext.'); return answered(f, 'heldnext'); })() : null;
    check(!!busySaid, 'and a message typed there is answered');
    const told = (await toasts()).filter((x) => OTHER_WINDOW.test(x));
    check(!told.length, 'no notice says it is open in another VS Code window', told);
    await page.mouse.move(2, 450);
    await shot('hh2-held-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held busy" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", "${BUSY_TEXT}" and the reply "heldlate", then "Reply with only the word heldnext." and the reply "heldnext". The message box is in use (not dimmed). No notice says "another VS Code window".` });

    // HH7. Held notice's tab opens by itself with the reply of the turn the agent began once its command had ended.
    await front(`${SCHEME}${notice.id}`);
    const noticed = await settled(notice.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldnoticed/.test(s.log.replace(NOTICE_TEXT, '')), 90000);
    const noticeHeld = await held(notice.id);
    check(!!noticed && noticeHeld.length === 0,
      "once its command has ended there, Held notice's tab opens it here by itself with the reply of the turn the agent began for that end, and the host has let go of it",
      { page: (noticed && noticed.s) || await lookAt(notice.id), host: noticeHeld, recorded: recorded(notice.id) });
    await page.mouse.move(2, 450);
    await shot('hh3-held-noticed', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held notice" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${NOTICE_TEXT}", a row for the command "sleep 40" and the reply "started", then the line "OpenCode started this turn on its own, for a background subagent or command." in italics and under it the reply "heldnoticed". The message box is in use (not dimmed).` });

    // HH8. Held long's tab opens by itself once its command, which ran on for more than 90 seconds after the reload,
    // has ended there; Retry is not pressed.
    await front(`${SCHEME}${long.id}`);
    const longDone = await settled(long.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldlong/.test(s.log.replace(LONG_TEXT, '')),
      Math.max(60000, 150000 - (Date.now() - longStarted) + 90000));
    const ranOn = Date.now() - reloadedAt;
    const longHeld = await held(long.id);
    check(!!longDone && longHeld.length === 0 && ranOn > 90000,
      "Held long's tab, whose command ran on there for more than 90 seconds after the reload, opens it here by itself once that is done, with the reply of the turn the agent began for its end, and the host has let go of it",
      { page: (longDone && longDone.s) || await lookAt(long.id), host: longHeld, sinceReloadMs: ranOn, recorded: recorded(long.id) });
    if (longDone) {
      await say(longDone.f, 'Reply with only the word heldlonger.');
      check(!!(await answered(longDone.f, 'heldlonger')), 'and a message typed there is answered');
    }
    await page.mouse.move(2, 450);
    await shot('hh4-held-long-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held long" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${LONG_TEXT}", a row for the command "sleep 150" and the reply "started", the line "OpenCode started this turn on its own, for a background subagent or command." in italics and under it the reply "heldlong", then "Reply with only the word heldlonger." and the reply "heldlonger". The message box is in use (not dimmed).` });
    const toldLater = (await toasts()).filter((x) => OTHER_WINDOW.test(x));
    check(!toldLater.length, 'nor does one after Held notice and Held long opened', toldLater);
  } finally {
    for (const id of ids.filter(Boolean)) {
      await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => {});
    }
    if (await ext('return api.test.usesHost();').catch(() => false)) { await setting('agentTower.chat.runInBackground', false); await reloaded(); }
  }
}

module.exports = { run };
