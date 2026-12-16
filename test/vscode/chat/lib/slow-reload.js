// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab after a slow reload, for test/vscode/chat/run.js, its conversation in the conversation host
 * (agentTower.chat.runInBackground, which this step turns on and off again). The extension host that comes back from
 * each reload is kept busy for a few seconds once Agent Tower has activated, as a loaded machine keeps it, so that the
 * chat's look at the tabs in front (chat/src/host/orphan-tabs.js) comes late, before VS Code has resolved the restored
 * tab. It looks again a moment later, by when VS Code has, and leaves the tab as it is rather than closing it and
 * opening it again; and a message typed into the tab after each reload is answered. AGENT_TOWER_CHAT_SLOW_RELOADS sets
 * how many reloads there are, 2 by default. Last, with the conversation behind the page let go of in the window, a
 * message typed there goes back to the box and the page says it was not sent.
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

/* t: { page, call, callNext, ext, check, shot, until, sleep, frameWith, reload, chatUris, front, user } */
async function run(t) {
  const { page, call, callNext, ext, check, shot, until, sleep, frameWith, reload, front, user } = t;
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
  /* The page has its box and its conversation's id before its scripts have run and the extension has answered its
     'ready', and a key pressed in the box before then does nothing; the page's status is set once both have happened. */
  const ready = (f) => until(() => f.evaluate(() => !!document.body.dataset.status || null).catch(() => null), 60000);
  const say = async (f, word, ms = 90000) => {
    if (!await ready(f)) return null;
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
      const busy = callNext(BUSY, { ms: BUSY_MS });
      const started = Date.now();
      await reloaded();
      const held = await busy(120000).catch((e) => ({ error: e.message }));
      f = await frameWith(page, '#input', 60000, id);
      const shown = f ? await until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w)) || null, 'slowzero').catch(() => null), 60000) : null;
      const word = `slowword${i}`;
      const ok = shown ? await say(f, word) : null;
      const lines = since(user, mark);
      const again = lines.filter((l) => REOPENED.test(l) && l.includes(id));
      if (again.length) reopened++;
      console.log(`  note  slow reload ${i}: ${Math.round((Date.now() - started) / 1000)} s, extension host held ${held && held.heldMs} ms after Agent Tower activated (${held && held.waitedMs} ms after it started), tab opened again: ${again.length ? 'yes' : 'no'}`);
      check(!again.length, `after slow reload ${i} the chat leaves the restored tab as it is: it does not close it and open it again`, { held, again });
      check(!!ok, `after slow reload ${i} a message typed into the chat tab is answered`,
        { held, shown: !!shown, page: f ? await look(f) : null, log: lines.filter((l) => /closed in this window|no extension host|opening it again|sending to|failed/i.test(l)).slice(-12) });
      if (!ok) break;
    }
    console.log(`  note  slow reloads: the tab was opened again after ${reopened} of ${times}`);
    await shot('slow-reload-01-answered', { features: ['slow reload'], part: EDITOR,
      expect: `A chat tab in front; the end of its page shows the message "Reply with only the word slowword${times}." and under it the reply "slowword${times}".` });
    /* The page left with a conversation this window let go of, as one that lost it: a message typed there goes back to
       the box, and the page says it was not sent. */
    if (f) {
      const dropped = await ext('return api.test.dropConversationOf(arg);', id);
      const LOST = 'Reply with only the word slowlost.';
      await f.fill('#input', LOST);
      await f.press('#input', 'Enter');
      const back = await until(() => f.evaluate((w) => {
        const n = document.getElementById('note');
        return document.getElementById('input').value === w && n && !n.hidden && /sent/.test(n.textContent) ? n.textContent.trim() : null;
      }, LOST).catch(() => null), 15000);
      check(dropped && !!back, 'a message typed into a page whose conversation this window let go of goes back to the box, and the page says it was not sent',
        { dropped, back, page: await look(f) });
      await shot('slow-reload-02-not-sent', { features: ['message not sent'], part: EDITOR,
        expect: `The same chat tab; the message box holds "${LOST}", the log does not show it as a message, and the line above the box says "Your message wasn’t sent. It’s back in the message box."` });
    }
  } finally {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
}

module.exports = { run, BUSY_MS };
