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
 * how many reloads there are, 2 by default. Last, once the window has let go of the page's conversation, a
 * message typed there is kept by the window until the conversation host says it has it (src/agent-host/remote.js
 * send()), which then has the conversation answer it: the box lets it go, the page shows no notice that it was not
 * sent, and once the conversation's tab opens again its page has the message once, with the reply after it.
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
/* The window's log lines for sending a message through the conversation host (src/agent-host/remote.js send()): the
   message kept while it reaches the conversation there, and removed from the window's outbox once the host has it. */
const REACHING = /sending ([0-9a-f]+) to [^:]*: reaching its conversation in the host/;
const HAS_IT = (op) => new RegExp(`sending ${op} to [^:]*: the host has it`);

/* In the page: its status, how many of its messages contain `w`, and how many replies come after the last of them. */
function readOnce(w) {
  const text = (r) => r.innerText.replace(/\s+/g, ' ').trim();
  const rows = [...document.querySelectorAll('#log .msg')].filter((r) => !r.classList.contains('queued-msg'));
  const mine = rows.filter((r) => r.classList.contains('user') && text(r).includes(w));
  const at = mine.length ? rows.indexOf(mine[mine.length - 1]) : -1;
  return { status: document.body.dataset.status || '', users: mine.length, replies: at < 0 ? 0 : rows.slice(at + 1).filter((r) => r.classList.contains('reply')).length };
}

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
    /* A page still showing a conversation this window let go of: a message typed there is kept by the window until the
       conversation host has it, and the host's conversation answers it once. */
    if (f) {
      const dropped = await ext('return api.test.dropConversationOf(arg);', id);
      const WORD = 'slowlost';
      const LOST = `Reply with only the word ${WORD}.`;
      const mark = marks(user);
      await f.fill('#input', LOST);
      await f.press('#input', 'Enter');
      const sends = () => since(user, mark).filter((l) => /sending [0-9a-f]+ to /.test(l));
      const kept = await until(() => {
        const lines = sends();
        const m = lines.map((l) => REACHING.exec(l)).find(Boolean);
        const has = m ? lines.filter((l) => HAS_IT(m[1]).test(l)).length : 0;
        return m && has ? { op: m[1], reaching: lines.filter((l) => REACHING.test(l)).length, has } : null;
      }, 60000);
      /* The box lets the message go once the page has the panel's word that it was taken (sendTaken), which comes some
         time after the host has it: read the box once it is empty, or after 10 s as it is then. */
      const left = (await until(async () => { const l = await look(f); return l && l.box === '' ? l : null; }, 10000, 200)) || await look(f);
      check(dropped && !!kept && kept.has === 1 && left.box === '' && !/sent/.test(left.note || ''),
        'a message typed into a page whose conversation this window let go of is kept by the window until the conversation host has it: the box lets it go and the page shows no notice that it was not sent',
        { dropped, kept, page: left, log: sends().slice(-8) });
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
      await sleep(1500);
      await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
      const g = await frameWith(page, '#input', 30000, id);
      const read = () => (g ? g.evaluate(readOnce, WORD).catch(() => null) : Promise.resolve(null));
      const answered = await until(async () => { const r = await read(); return r && r.status === 'idle' && r.users >= 1 && r.replies >= 1 ? r : null; }, 60000, 300);
      /* A second send would come in after the first is answered. */
      if (answered) await sleep(2000);
      const once = answered ? await read() : null;
      check(!!once && once.users === 1 && once.replies >= 1,
        'once the conversation\'s tab opens again its page has that message once, with the reply after it',
        { answered, once, page: g ? await look(g) : null, log: sends().slice(-8) });
      if (g) {
        await shot('slow-reload-02-kept', { features: ['slow reload'], part: EDITOR,
          expect: `The same conversation's chat tab, opened again; the end of its page shows the message "${LOST}" once and under it the reply "${WORD}". No line above the message box saying a message was not sent.` });
      }
    }
  } finally {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
  }
}

module.exports = { run, BUSY_MS };
