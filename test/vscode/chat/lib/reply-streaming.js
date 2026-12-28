// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply drawn as agentTower.chat.replyStreaming says, for test/vscode/chat/run.js, on a Claude Code page (the stand-in
 * claude program, lib/t3-replies-common.js, with the turn helper/stand-in-turns/claude-reply-lines.js), a Codex page
 * (the stand-in app-server, test/fake-codex-app-server.js, which loads this file to answer the turns handle() takes)
 * and an OpenCode page (the fake backend, lib/opencode-turns.js). Each plays the same reply (SCRIPT): a first paragraph
 * of one line that ends after 400ms, a blank line, then a paragraph whose first line waits 1.8s before its end comes
 * and whose last line is still being written when the turn ends. The text the reply's row shows is read on every
 * animation frame from the message until the turn has ended, from the first reply row after those the page had when
 * the message went, as the turns played before it have the same words:
 *   paragraphs (the default)   a frame shows the first paragraph before its end, as it comes; no frame shows any of
 *                              the second paragraph before the turn ends, though its first line waits 1.8s, and then
 *                              it shows whole
 *   lines                      no frame shows the first line before its end; the second paragraph's first line shows
 *                              what it has about a second after the drawing before it and before its end comes; the
 *                              last line, 300ms short of its end when the turn ends, shows whole once the turn ends
 *   asItArrives                a frame shows the first line before its end and the second paragraph's first line before
 *                              its end, as each piece is drawn as it comes
 * On the Claude Code page, by paragraphs, a reply of two paragraphs is then followed by a Write call whose input streams
 * for six seconds (helper/stand-in-turns/claude-reply-slow-call.js): a frame shows the reply whole before the call's row
 * comes, as the Claude Code panel draws a text block whole at its content_block_stop, and the call's row comes seconds
 * after that frame.
 * The setting goes back as it was, and the tabs the step opened close.
 */
const fs = require('fs');
const path = require('path');
const t3 = require('./t3-replies-common');
const oc = require('./opencode-turns');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');
const { SCRIPT, TEXT } = require('../helper/stand-in-turns/claude-reply-lines');
const SLOW = require('../helper/stand-in-turns/claude-reply-slow-call');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const KEY = 'agentTower.chat.replyStreaming';
const CHANNEL = 'Reply streaming stand-in';
/* The words each message to the Codex stand-in starts with; handle() takes only those turns. */
const WORD = 'Streaming reply';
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

/* From now on, on every animation frame, the text the first reply row after the ones the page has now shows, kept
   when it changes, until stopReading(): how many reply rows the page has now. */
function startReading() {
  const n0 = document.querySelectorAll('#log > .msg.reply').length;
  const st = { on: true, t0: performance.now(), seen: [], n0 };
  window.__replyStreaming = st;
  const tick = () => {
    if (!st.on) return;
    const r = document.querySelectorAll('#log > .msg.reply')[st.n0];
    const md = r && r.querySelector('.md');
    const shown = !!r && !r.hidden && r.getClientRects().length > 0;
    const text = shown && md ? md.textContent.replace(/\s+/g, ' ').trim() : '';
    const last = st.seen[st.seen.length - 1];
    if (!last || last.text !== text) st.seen.push({ t: Math.round(performance.now() - st.t0), text, status: document.body.dataset.status || '' });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return n0;
}
/* The page idle, its first reply row after the `n0` it had showing all of SCRIPT's words (`whole`, white space left out). */
function endedAfter({ n0, whole }) {
  const r = document.querySelectorAll('#log > .msg.reply')[n0];
  const md = r && r.querySelector('.md');
  return document.body.dataset.status === 'idle' && !!md && md.textContent.replace(/\s+/g, '').includes(whole);
}
function stopReading() {
  const st = window.__replyStreaming;
  if (!st) return [];
  st.on = false;
  return st.seen;
}

/* From now on, on every animation frame, the text of the first reply row that comes after now and how many call rows
   came after now, kept when either changes, until stopWatching(). */
function startWatching() {
  const rowsNow = () => [...document.querySelectorAll('#log > .msg.reply')];
  const callsNow = () => document.querySelectorAll('#log > .tool').length;
  const st = { on: true, t0: performance.now(), seen: [], n0: rowsNow().length, c0: callsNow() };
  window.__replySlowCall = st;
  const tick = () => {
    if (!st.on) return;
    const r = rowsNow()[st.n0];
    const md = r && r.querySelector('.md');
    const shown = !!r && !r.hidden && r.getClientRects().length > 0;
    const text = shown && md ? md.textContent.replace(/\s+/g, ' ').trim() : '';
    const calls = callsNow() - st.c0;
    const last = st.seen[st.seen.length - 1];
    if (!last || last.text !== text || last.calls !== calls) st.seen.push({ t: Math.round(performance.now() - st.t0), text, calls });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopWatching() {
  const st = window.__replySlowCall;
  if (!st) return [];
  st.on = false;
  return st.seen;
}

/* The words of `s` without its white space, which the paragraphs' markup may or may not keep between them. */
const flat = (s) => s.replace(/\s+/g, '');
const WHOLE = flat(TEXT);

/* What the texts a page showed, in order, say: `seen` from stopReading(). */
function judge(seen) {
  const shows = (t, a, b) => flat(t).includes(flat(a)) && (!b || !flat(t).includes(flat(b)));
  const firstLine = seen.find((s) => shows(s.text, 'The plan has two', 'steps.'));
  const lineOne = seen.find((s) => shows(s.text, 'steps.'));
  const early = seen.find((s) => shows(s.text, 'First, read', 'the parser'));
  const second = seen.find((s) => shows(s.text, 'First, read', 'the totals.'));
  const cut = seen.find((s) => shows(s.text, 'Then fix', 'the totals'));
  return { firstLine: !!firstLine, early: early ? early.t - (lineOne ? lineOne.t : 0) : null, second: !!second, cut: !!cut,
    whole: seen.some((s) => flat(s.text) === WHOLE), texts: seen.length };
}

/* What the frames of the reply followed by a slow call say: `seen` from stopWatching(). */
function judgeSlowCall(seen) {
  const whole = seen.find((s) => flat(s.text) === flat(SLOW.TEXT));
  const call = seen.find((s) => s.calls > 0);
  return { wholeBeforeCall: !!whole && whole.calls === 0, gap: whole && call ? call.t - whole.t : null };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', KEY).catch(() => undefined);
  const had = await chatTabs(call);
  /* Plays the reply on the page `p` gives with the setting `how` (undefined for the default), reading what its row
     shows: judge() of that. */
  const once = async (p, c, how) => {
    await setting('agentTower.chat.replyStreaming', how);
    await sleep(300);
    const n0 = await c.f.evaluate(startReading);
    await p.turn(c);
    const ended = await until(async () => (await c.f.evaluate(endedAfter, { n0, whole: WHOLE }).catch(() => false)) || null, 30000, 100);
    await sleep(500);
    const seen = await c.f.evaluate(stopReading).catch(() => []);
    fs.writeFileSync(path.join(t.root, `reply-streaming-${p.name}-${how || 'default'}.json`), JSON.stringify(seen, null, 1));
    return { ended: !!ended, ...judge(seen), seen };
  };
  const codex = {
    name: 'codex', agent: 'Codex', take: (o) => shot('reply-streaming-02-codex', o),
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
  };
  const pages = [
    { name: 'claude', agent: 'Claude Code', take: (o) => shot('reply-streaming-01-claude', o),
      open: () => t3.open(t, 'reply-lines'),
      turn: (c) => c.send('[turn:claude-reply-lines] lines') },
    codex,
    { name: 'opencode', agent: 'OpenCode', take: (o) => shot('reply-streaming-03-opencode', o),
      open: () => oc.open(t),
      turn: (c) => c.play(SCRIPT.map((s) => (s.text ? { type: 'text', delta: s.text, replyId: 'msg_rs' } : { wait: s.wait })), null, 'Write the plan line by line.') },
  ];
  try {
    for (const p of pages) {
      const c = await p.open();
      if (!check(!!c, `a ${p.agent} conversation opens for a reply drawn as it streams`)) continue;
      try {
        const by = await once(p, c, undefined);
        check(by.ended && by.whole, `${p.agent}: the reply streams in and its turn ends with all of it shown`, { ended: by.ended, last: by.seen.slice(-2) });
        check(by.firstLine, `${p.agent}: by paragraphs, the default, a frame shows the first paragraph before its end, as it comes`, by.seen);
        check(!by.second, `${p.agent}: by paragraphs no frame shows the second paragraph before the turn ends, though its first line waits 1.8s`, by.seen);
        check(!by.cut, `${p.agent}: by paragraphs the last line shows whole once the turn ends, never cut`, by.seen);
        await p.take({ features: ['reply-streaming'], part: t3.EDITOR,
          expect: `A ${p.agent} conversation whose reply has ended: under your message the reply's paragraph "The plan has two steps.", then a paragraph of "First, read the parser." and "Then fix the totals." on its lines, with its time line under it. Nothing overlaps and no line is cut.` });
        const lines = await once(p, c, 'lines');
        check(lines.ended && lines.whole, `${p.agent}: by lines the reply streams in and ends with all of it shown`, { ended: lines.ended, last: lines.seen.slice(-2) });
        check(!lines.firstLine, `${p.agent}: by lines no frame shows the first line before its end`, lines.seen);
        check(lines.early !== null && lines.early >= WAITED_MS, `${p.agent}: by lines the line that waits for its end shows what it has about a second after the line before it, before its end comes`, { after: lines.early, seen: lines.seen });
        check(!lines.cut, `${p.agent}: by lines the line being written as the turn ends shows whole once it ends, never cut`, lines.seen);
        const each = await once(p, c, 'asItArrives');
        check(each.ended && each.whole, `${p.agent}: as it arrives the reply streams in and ends with all of it shown`, { ended: each.ended, last: each.seen.slice(-2) });
        check(each.firstLine && each.early !== null, `${p.agent}: as it arrives a frame shows the first line, and the second paragraph's first line, before their ends`, each.seen);
        if (p.name === 'claude') {
          await setting(KEY, undefined);
          await sleep(300);
          await c.f.evaluate(startWatching);
          await c.send('[turn:claude-reply-slow-call] notes');
          const ended = await c.ended('Done.', 30000);
          await sleep(500);
          const seen = await c.f.evaluate(stopWatching).catch(() => []);
          fs.writeFileSync(path.join(t.root, 'reply-streaming-claude-slow-call.json'), JSON.stringify(seen, null, 1));
          const slow = judgeSlowCall(seen);
          check(!!ended, `${p.agent}: a reply followed by a call whose input streams for ${(SLOW.PIECES * SLOW.CALL_MS) / 1000}s streams in and its turn ends`, seen.slice(-3));
          check(slow.wholeBeforeCall, `${p.agent}: by paragraphs the reply shows whole once its text block ends, before the call's row comes`, seen);
          check(slow.gap !== null && slow.gap >= (SLOW.PIECES * SLOW.CALL_MS) / 2, `${p.agent}: and the call's row comes seconds after, once its input has streamed`, { gap: slow.gap, seen });
        }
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

module.exports = { run: ownTabsClosed(run), handle, judge, judgeSlowCall, SCRIPT, startReading, stopReading, endedAfter };
