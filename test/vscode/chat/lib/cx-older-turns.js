// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-older-turns: a long Codex conversation read a page at a time, as on Codex 0.177, for test/vscode/chat/run.js on the
 * stand-in app-server with test/fake-codex/conv.js, whose thread/turns/list pages a conversation's turns as Codex does
 * (test/fake-codex/turns-page.js). The conversation is TURNS turns kept in conv.js's record (FAKE_CONV_STATE), each the
 * message "Page turn N of the long conversation." and a reply of REPLY_LINES short lines, so that the latest page fills
 * the log and no page is read before the reader scrolls up.
 *
 * Opened, the page draws the latest PAGE turns (src/engines/codex/history-read.js LATEST_TURNS) and keeps the log's
 * line for older messages at its top, which a Codex page leaves empty (chat.js earlierEl, codex-timeline.js olderView).
 * Each time the log is scrolled to its top, as Codex's own page loads them, the PAGE turns before the earliest one shown
 * come in above it, in order, none twice and none left out, until the first turn; then the line is gone, and the top
 * scrolled to again reads nothing more. The stand-in's log of requests (FAKE_CODEX_LOG) shows each page read as one
 * thread/turns/list of the turns with their items (itemsView full, newest first, `limit` PAGE): the first with no cursor,
 * each one after it with the cursor of the earliest turn read before, whose place in the rollout conv.js gives by the
 * turn's index. What the step saw is in <out>/cx-older-turns.json.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CONV = path.join(ROOT, 'test', 'fake-codex', 'conv.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
const CHANNEL = 'Older turns stand-in';
/* A made-up Codex thread id, of the shape Codex gives. */
const THREAD = '01a2c0de-0000-7000-8000-0000000c0de5';
const TURNS = 23;
const PAGE = 5;
const REPLY_LINES = 10;
const T0 = 1797000000;
const message = (n) => `Page turn ${n} of the long conversation.`;
/* The place in the rollout conv.js gives turn `n` (1 for the first): its index's (turns-page.js byIndex). */
const placeOf = (n) => n * 10;

/* conv.js's record of THREAD, in folder `cwd`: TURNS turns, each its message and its reply. */
function record(cwd) {
  const turns = [];
  for (let n = 1; n <= TURNS; n++) {
    const id = `turn-${n}`;
    const lines = [];
    for (let k = 1; k <= REPLY_LINES; k++) lines.push(`Reply ${n}, line ${k}: the words of this turn's answer.`);
    turns.push({ id, startedAt: T0 + n * 60, model: 'gpt-test', items: [
      { type: 'userMessage', id: `u-${id}`, content: [{ type: 'text', text: message(n), text_elements: [] }], clientId: null },
      { type: 'agentMessage', id: `a-${id}`, text: lines.join('\n\n') },
    ] });
  }
  return { [THREAD]: { turns, queue: [], model: 'gpt-test', effort: 'medium', createdAt: T0, cwd, preview: message(1), name: 'A long conversation' } };
}

/* In the page: the turns whose messages the log shows, by number in the order shown; whether the log's line for older
   messages is there; and the log's scroll. */
function shown() {
  const log = document.getElementById('log');
  if (!log) return null;
  const turns = [];
  for (const m of log.innerText.matchAll(/Page turn (\d+) of the long conversation\./g)) turns.push(Number(m[1]));
  return { turns, earlier: !!log.querySelector(':scope > .earlier'), top: log.scrollTop, height: log.scrollHeight, view: log.clientHeight };
}
/* In the page: the log scrolled to its top, as a reader scrolls up to it. */
const toTop = () => { const log = document.getElementById('log'); log.scrollTop = 0; log.dispatchEvent(new Event('scroll')); return true; };

/* The thread/turns/list requests of THREAD in the stand-in's log `file`, in order: { limit, sort, items, at }, `at`
   the place the cursor names, null for none. */
function pagesAsked(file) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; }
  const out = [];
  for (const l of lines) {
    let m;
    try { m = JSON.parse(l); } catch (_) { continue; }
    if (!m || m.method !== 'thread/turns/list' || !m.params || m.params.threadId !== THREAD) continue;
    let at = null;
    try { at = m.params.cursor ? JSON.parse(m.params.cursor).rolloutOrdinal : null; } catch (_) { at = 'unreadable'; }
    out.push({ limit: m.params.limit, sort: m.params.sortDirection || 'asc', items: m.params.itemsView || '', at });
  }
  return out;
}
/* The reads of pages of turns with their items, newest first. */
const pageReads = (asked) => asked.filter((a) => a.items === 'full' && a.sort === 'desc');

/* Whether `turns` are `from` to TURNS, once each, in order. */
const runOf = (turns, from) => turns.length === TURNS - from + 1 && turns.every((n, i) => n === from + i);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder, out } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-older-turns-'));
  const log = path.join(dir, 'requests.jsonl');
  const state = path.join(dir, 'conv-state.json');
  fs.writeFileSync(state, JSON.stringify(record(folder)));
  const seen = { pages: [] };
  const had = await chatTabs(call);
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: CONV, FAKE_CONV_STATE: state, FAKE_CODEX_LOG: log } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', THREAD).catch(() => {});
    const chat = await until(async () => {
      const f = await frameWith(page, '#input', 5000, THREAD);
      return f && (await f.evaluate((w) => document.getElementById('log').innerText.includes(w), message(TURNS)).catch(() => false)) ? f : null;
    }, 60000, 300);
    if (!check(!!chat, 'cx-older-turns: the long Codex conversation opens in a tab with its last turn')) return;
    /* The log as it rests: the same for over a second. */
    const steady = async () => {
      let last = null, since = Date.now();
      const by = Date.now() + 30000;
      while (Date.now() < by) {
        const s = await chat.evaluate(shown).catch(() => null);
        const key = s && `${s.turns.join(',')}|${s.earlier}|${s.height}`;
        if (key && key === last) { if (Date.now() - since >= 1200) return s; } else { last = key; since = Date.now(); }
        await sleep(150);
      }
      return chat.evaluate(shown).catch(() => null);
    };
    let s = await steady();
    seen.opened = s;
    seen.asked = pagesAsked(log);
    let reads = pageReads(seen.asked);
    check(!!s && runOf(s.turns, TURNS - PAGE + 1) && s.earlier && s.height > s.view,
      `cx-older-turns: opened, the page draws only the latest ${PAGE} turns, which fill the log, with the line for older messages at its top`, s);
    check(reads.length === 1 && reads[0].limit === PAGE && reads[0].at === null,
      `cx-older-turns: and read them as one page of ${PAGE} turns with their items, newest first, with no cursor`, seen.asked);

    /* Up to the first turn a page at a time: each the PAGE turns before the earliest one shown. */
    let from = TURNS - PAGE + 1;
    for (let k = 1; from > 1 && k <= Math.ceil(TURNS / PAGE); k++) {
      const want = Math.max(1, from - PAGE);
      await chat.evaluate(toTop);
      const got = await until(async () => {
        const x = await chat.evaluate(shown).catch(() => null);
        return x && x.turns.length && x.turns[0] < from ? x : null;
      }, 30000, 200);
      s = got ? await steady() : await chat.evaluate(shown).catch(() => null);
      const asked = pagesAsked(log);
      reads = pageReads(asked);
      seen.pages.push({ k, want, shown: s, reads: reads.slice() });
      check(!!s && runOf(s.turns, want), `cx-older-turns: scrolled to the top, the ${from - want} turns before turn ${from} come in above it, turns ${want} to ${TURNS} shown once each in order`, s && s.turns);
      check(reads.length === k + 1 && reads[k].limit === PAGE && reads[k].at === placeOf(from),
        `cx-older-turns: and were read as one page of ${PAGE} turns before the cursor of turn ${from}`, reads);
      if (!s || !runOf(s.turns, want)) break;
      from = want;
    }
    s = await steady();
    check(from === 1 && !!s && !s.earlier, 'cx-older-turns: with the first turn shown, the log\'s line for older messages is gone', s);
    await chat.evaluate(toTop);
    s = await steady();
    seen.end = { shown: s, asked: pagesAsked(log) };
    check(!!s && runOf(s.turns, 1) && pageReads(seen.end.asked).length === Math.ceil((TURNS - PAGE) / PAGE) + 1,
      'cx-older-turns: and the top scrolled to again reads no other page', seen.end);
    await shot('cx-older-turns-01', { features: ['cx-older-turns'], part: EDITOR,
      expect: `A Codex conversation tab scrolled to the top of its log after all its older turns came in: at the top the message "${message(1)}" with its reply of ${REPLY_LINES} short lines "Reply 1, line N: the words of this turn's answer." under it, then the message "${message(2)}"; nothing above the first message, nothing cut off or drawn twice.` });
  } finally {
    fs.writeFileSync(path.join(out, 'cx-older-turns.json'), JSON.stringify(seen, null, 1));
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), record, pagesAsked, THREAD, TURNS, PAGE };
