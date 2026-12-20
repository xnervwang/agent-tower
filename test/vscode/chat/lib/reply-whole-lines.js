// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply drawn a whole line at a time (agentTower.chat.replyWholeLines), for test/vscode/chat/run.js, on a Claude Code
 * page (the stand-in claude program, lib/t3-replies-common.js, with the turn helper/stand-in-turns/claude-reply-lines.js),
 * a Codex page (the stand-in app-server, test/fake-codex-app-server.js, which loads this file to answer the turns
 * handle() takes) and an OpenCode page (the fake backend, lib/opencode-turns.js). Each plays the same reply (SCRIPT): a
 * line that ends after 400ms, a line that waits 1.8s before its end comes, and a line still being written when the turn
 * ends. The text the reply's row shows is read on every animation frame from the message until the turn has ended:
 *   on (the default)   no frame shows the first line before its end; the second line shows what it has about a second
 *                      after the drawing before it and before its end comes; the last line, 300ms short of its end when
 *                      the turn ends, shows whole once the turn ends, and never cut
 *   off                a frame shows the first line before its end, as each piece is drawn as it comes
 * The setting goes back as it was, and the tabs the step opened close.
 */
const fs = require('fs');
const path = require('path');
const t3 = require('./t3-replies-common');
const oc = require('./opencode-turns');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');
const { SCRIPT, TEXT } = require('../helper/stand-in-turns/claude-reply-lines');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const KEY = 'agentTower.chat.replyWholeLines';
const CHANNEL = 'Whole lines stand-in';
/* The words each message to the Codex stand-in starts with; handle() takes only those turns. */
const WORD = 'Lines whole';
/* The wait of a line still being written, less what a frame and a delta's way to the page can take. */
const WAITED_MS = 700;

/* ---- the stand-in's side ---- */

/* A Codex turn of a message that starts with WORD: the reply SCRIPT, then the turn's end; a message that also says
   "first" gets a one-word reply, for the conversation's first turn, after which the page is drawn again. */
function handle(method, params, fake) {
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  if (!text.startsWith(WORD)) return false;
  const threadId = params.threadId;
  const turnId = `turn-lines-${fake.uuid()}`;
  const itemId = `msg-lines-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const script = /first/.test(text) ? [{ text: 'Ready.' }] : SCRIPT;
  (async () => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: { type: 'agentMessage', id: itemId, text: '' }, startedAtMs: Date.now() });
    let said = '';
    for (const s of script) {
      if (s.text) { said += s.text; n('item/agentMessage/delta', { itemId, delta: s.text }); } else await wait(s.wait);
    }
    n('item/completed', { item: { type: 'agentMessage', id: itemId, text: said }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  })().catch(() => {});
  return true;
}

/* ---- read in the page ---- */

/* From now on, on every animation frame, the text the last reply's row shows, kept when it changes, until
   stopReading(). */
function startReading() {
  const st = { on: true, t0: performance.now(), seen: [] };
  window.__wholeLines = st;
  const tick = () => {
    if (!st.on) return;
    const rows = [...document.querySelectorAll('#log > .msg.reply')];
    const r = rows[rows.length - 1];
    const md = r && r.querySelector('.md');
    const shown = !!r && !r.hidden && r.getClientRects().length > 0;
    const text = shown && md ? md.textContent.replace(/\s+/g, ' ').trim() : '';
    const last = st.seen[st.seen.length - 1];
    if (!last || last.text !== text) st.seen.push({ t: Math.round(performance.now() - st.t0), text, status: document.body.dataset.status || '' });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopReading() {
  const st = window.__wholeLines;
  if (!st) return [];
  st.on = false;
  return st.seen;
}

const flat = (s) => s.replace(/\s+/g, ' ').trim();
const WHOLE = flat(TEXT);

/* What the texts a page showed, in order, say: `seen` from stopReading(). */
function judge(seen) {
  const shows = (t, a, b) => t.includes(a) && (!b || !t.includes(b));
  const firstLine = seen.find((s) => shows(s.text, 'The plan has two', 'steps.'));
  const lineOne = seen.find((s) => s.text.includes('steps.'));
  const early = seen.find((s) => shows(s.text, 'First, read', 'the parser'));
  const cut = seen.find((s) => shows(s.text, 'Then fix', 'the totals'));
  return { firstLine: !!firstLine, early: early ? early.t - (lineOne ? lineOne.t : 0) : null, cut: !!cut,
    whole: seen.some((s) => s.text === WHOLE), texts: seen.length };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', KEY).catch(() => undefined);
  const had = await chatTabs(call);
  /* Plays the reply on the page `p` gives with the setting `on`, reading what its row shows: judge() of that. */
  const once = async (p, c, on) => {
    await setting('agentTower.chat.replyWholeLines', on ? undefined : false);
    await sleep(300);
    await c.f.evaluate(startReading);
    await p.turn(c);
    const ended = await p.ended(c);
    await sleep(500);
    const seen = await c.f.evaluate(stopReading).catch(() => []);
    fs.writeFileSync(path.join(t.root, `reply-whole-lines-${p.name}-${on ? 'on' : 'off'}.json`), JSON.stringify(seen, null, 1));
    return { ended: !!ended, ...judge(seen), seen };
  };
  const codex = {
    name: 'codex', agent: 'Codex', take: (o) => shot('reply-whole-lines-02-codex', o),
    open: async () => {
      await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: __filename } }]);
      await sleep(500);
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
      const frame = () => frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      const c = { f: await frame() };
      if (!c.f) return null;
      c.again = async () => { c.f = (await frame()) || c.f; return c.f; };
      c.send = async (words) => { await c.f.fill('#input', words); await c.f.press('#input', 'Enter'); };
      /* The first message starts the conversation's thread, and the page is drawn again. */
      await c.send(`${WORD}, first`);
      await sleep(1500);
      await c.again();
      const idle = await until(async () => (await c.f.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes('Ready.')).catch(() => false)) || null, 30000);
      if (!idle) return null;
      c.close = async () => {};
      return c;
    },
    turn: (c) => c.send(`${WORD}, the plan`),
    ended: (c) => until(async () => (await c.f.evaluate((w) => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.replace(/\s+/g, ' ').includes(w), WHOLE).catch(() => false)) || null, 30000, 100),
  };
  const pages = [
    { name: 'claude', agent: 'Claude Code', take: (o) => shot('reply-whole-lines-01-claude', o),
      open: () => t3.open(t, 'reply-lines'),
      turn: (c) => c.send('[turn:claude-reply-lines] lines'),
      ended: (c) => c.ended('Then fix the totals.', 30000) },
    codex,
    { name: 'opencode', agent: 'OpenCode', take: (o) => shot('reply-whole-lines-03-opencode', o),
      open: () => oc.open(t),
      turn: (c) => c.play(SCRIPT.map((s) => (s.text ? { type: 'text', delta: s.text, replyId: 'msg_wl' } : { wait: s.wait })), null, 'Write the plan line by line.'),
      ended: (c) => c.ended('Then fix the totals.') },
  ];
  try {
    for (const p of pages) {
      const c = await p.open();
      if (!check(!!c, `a ${p.agent} conversation opens for a reply drawn a whole line at a time`)) continue;
      try {
        const on = await once(p, c, true);
        check(on.ended && on.whole, `${p.agent}: the reply streams in and its turn ends with all of it shown`, { ended: on.ended, last: on.seen.slice(-2) });
        check(!on.firstLine, `${p.agent}: with ${KEY} on, no frame shows the first line before its end`, on.seen);
        check(on.early !== null && on.early >= WAITED_MS, `${p.agent}: the line that waits for its end shows what it has about a second after the line before it, before its end comes`, { after: on.early, seen: on.seen });
        check(!on.cut, `${p.agent}: the line being written as the turn ends shows whole once it ends, never cut`, on.seen);
        await p.take({ features: ['reply-whole-lines'], part: t3.EDITOR,
          expect: `A ${p.agent} conversation whose reply has ended: under your message the reply "The plan has two steps.", "First, read the parser." and "Then fix the totals." on its lines, with its time line under it. Nothing overlaps and no line is cut.` });
        const off = await once(p, c, false);
        check(off.ended && off.whole, `${p.agent}: with ${KEY} off the reply streams in and ends with all of it shown`, { ended: off.ended, last: off.seen.slice(-2) });
        check(off.firstLine, `${p.agent}: with ${KEY} off a frame shows the first line before its end, each piece drawn as it comes`, off.seen);
      } finally {
        await c.close().catch(() => {});
      }
    }
  } finally {
    await setting(KEY, was).catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await closeNew(call, had).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), handle, judge, SCRIPT };
