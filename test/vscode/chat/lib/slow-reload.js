// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab after a slow reload, for test/vscode/chat/run.js, its conversation in the conversation host
 * (agentTower.chat.runInBackground, which this step turns on and off again). The extension host that comes back from
 * each reload is kept busy for a few seconds once Agent Tower has activated, as a loaded machine keeps it. What it is
 * asked meanwhile waits, VS Code's request to resolve the restored tab among it, so the chat's look at the tabs in front
 * (chat/src/host/orphan-tabs.js) comes first, finds the tab not resolved and closes it and opens it again, while the
 * first page of the tab is still opening the conversation. Off Windows the conversation host, which the run started, is
 * stopped too while the extension host is held, and goes on once the tab has been opened again or three seconds after
 * the hold, so that the first page is still opening the conversation then, as on a loaded machine. After each reload a
 * message typed into the tab is answered. AGENT_TOWER_CHAT_SLOW_RELOADS sets how many reloads there are, 2 by default.
 */
const fs = require('fs');
const path = require('path');

const BUSY_MS = 5000;
const EDITOR = '#workbench\\.parts\\.editor';
/* Run by the next extension host as it activates (helper/ .next.json), which Agent Tower's activation events activate
   too: waits for Agent Tower to have activated, looking each time the extension host has taken what came in, then holds
   the extension host for arg.ms. */
const BUSY = `const e = vscode.extensions.getExtension("xnervwang.agent-tower");
  const t0 = Date.now();
  while (!(e && e.isActive) && Date.now() - t0 < 60000) await new Promise((r) => setImmediate(r));
  if (arg.flag) require("fs").writeFileSync(arg.flag, String(Date.now()));
  const from = Date.now();
  while (Date.now() - from < arg.ms) { Math.sqrt(from); }
  return { active: !!(e && e.isActive), waitedMs: from - t0, heldMs: Date.now() - from };`;
const REOPENED = /has no extension host behind it: opening it again/;

/* The lines the chat's log gained since `mark` (marks()), from each window's log of the newest log folder. */
function logOf(user) {
  const base = path.join(user, 'logs');
  const last = fs.existsSync(base) ? fs.readdirSync(base).sort().pop() : '';
  if (!last) return [];
  const dir = path.join(base, last);
  return fs.readdirSync(dir).filter((n) => /^window\d+$/.test(n)).map((n) => path.join(dir, n, 'exthost', 'xnervwang.agent-tower', 'Agent Tower Chat.log'));
}
const marks = (user) => new Map(logOf(user).map((f) => [f, fs.existsSync(f) ? fs.statSync(f).size : 0]));
function since(user, mark) {
  const out = [];
  for (const f of logOf(user)) {
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f).slice(mark.get(f) || 0).toString('utf8');
    out.push(...text.split('\n').filter(Boolean));
  }
  return out;
}

/* t: { page, call, callNext, ext, check, shot, until, sleep, frameWith, reload, chatUris, front, user, home, control } */
async function run(t) {
  const { page, call, callNext, ext, check, shot, until, sleep, frameWith, reload, front, user, home, control } = t;
  const { hostProcesses } = require('./agent-host');
  const stall = process.platform !== 'win32';
  const signal = (pids, sig) => { for (const pid of pids) { try { process.kill(pid, sig); } catch (_) { /* gone */ } } };
  const { setting } = require('./window').helpers(call);
  const times = Math.max(1, Number(process.env.AGENT_TOWER_CHAT_SLOW_RELOADS) || 2);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 120000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  /* The fake backend answers "Reply with only the word <word>." with the word alone; a model does too. The user's own
     message holds the word, so only a reply counts, with the page idle. */
  const answered = (f, word, ms) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), ms);
  const look = (f) => f.evaluate(() => ({ status: document.body.dataset.status || '', box: (document.getElementById('input') || {}).value,
    users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length,
    note: ((document.getElementById('note') || {}).textContent || '').trim() })).catch((e) => ({ error: e.message }));
  const say = async (f, word, ms = 90000) => {
    await f.fill('#input', `Reply with only the word ${word}.`);
    await f.press('#input', 'Enter');
    return answered(f, word, ms);
  };

  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  let id = '';
  try {
    const known = ((await t.chatUris()) || []);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    id = await until(async () => { const x = await inFront(); return x && !known.includes(`agenttowerchat-session:/${x}`) ? x : null; }, 15000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    check(!!id && !!f, 'a new conversation opens in a chat tab', id);
    if (!id || !f) return;
    check(!!await say(f, 'slowzero'), 'its first message is answered');
    let reopened = 0;
    for (let i = 1; i <= times; i++) {
      await front(`agenttowerchat-session:/${id}`);
      const mark = marks(user);
      const flag = path.join(control, `slow-reload-${process.pid}-${i}.held`);
      const busy = callNext(BUSY, { ms: BUSY_MS, flag });
      const started = Date.now();
      const reloading = reloaded();
      let stopped = [];
      try {
        const at = stall ? await until(() => (fs.existsSync(flag) ? Number(fs.readFileSync(flag, 'utf8')) || Date.now() : null), 60000, 20) : null;
        if (at) {
          stopped = hostProcesses(path.join(home, '.agent-tower')).map((h) => h.pid);
          signal(stopped, 'SIGSTOP');
          await until(() => since(user, mark).some((l) => REOPENED.test(l) && l.includes(id)) || null, Math.max(0, at + BUSY_MS + 3000 - Date.now()), 100);
        }
      } finally { signal(stopped, 'SIGCONT'); }
      await reloading;
      const held = await busy(120000).catch((e) => ({ error: e.message }));
      held.hostStopped = stopped.length;
      f = await frameWith(page, '#input', 60000, id);
      const shown = f ? await until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w)) || null, 'slowzero').catch(() => null), 60000) : null;
      const word = `slowword${i}`;
      const ok = shown ? await say(f, word) : null;
      const lines = since(user, mark);
      const again = lines.filter((l) => REOPENED.test(l) && l.includes(id));
      if (again.length) reopened++;
      console.log(`  note  slow reload ${i}: ${Math.round((Date.now() - started) / 1000)} s, extension host held ${held && held.heldMs} ms after Agent Tower activated (${held && held.waitedMs} ms after it started), conversation host processes stopped meanwhile: ${stopped.length}, tab opened again: ${again.length ? 'yes' : 'no'}`);
      check(!!ok, `after slow reload ${i} a message typed into the chat tab is answered`,
        { held, shown: !!shown, page: f ? await look(f) : null, log: lines.filter((l) => /closed in this window|no extension host|opening it again|sending to|failed/i.test(l)).slice(-12) });
      if (!ok) break;
    }
    console.log(`  note  slow reloads: the tab was opened again after ${reopened} of ${times}`);
    await shot('slow-reload-01-answered', { features: ['slow reload'], part: EDITOR,
      expect: `A chat tab in front; the end of its page shows the message "Reply with only the word slowword${times}." and under it the reply "slowword${times}".` });
  } finally {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
}

module.exports = { run, BUSY_MS };
