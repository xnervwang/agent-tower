// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message one of Agent Tower's scheduled tasks sends a conversation, on each look of the chat page: a user item with
 * `wakeup`, `scheduled` (the task's name) and `fired` (src/ui/view-model.js, from the line src/timer-line.js reads). A
 * Claude Code page keeps its box, headed as the Claude Code panel heads a scheduled prompt: a clock, the time, and the
 * task named (media/chat.js paintWakeup, paintFired); a Codex or an OpenCode page folds it to a line as it folds a
 * wake-up's prompt, the task named in the line (media/line-msg.js), and opened its box has no head of what fired it and
 * a badge that says a scheduled task sent it. Its hover says which task sent it and that the user did not. The first
 * line the model reads never shows, and words the user typed that look like it are the user's message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const LM = require('../../media/line-msg.js');
const P = require('../../media/chat.js');
const VM = require('../../src/ui/view-model.js');
const T = require('../../src/timer-line.js');
const { fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();
const NAME = 'Morning triage';
const TIP = `Sent by the scheduled task "${NAME}", not by you`;
const TIP_ZH = `这条消息由定时任务“${NAME}”发出，不是你发的`;
const RAW = /\[Scheduled task|sent by its schedule|not an answer to anything/;

/* The user item the page gets for the task's message, on a page of `engine`. */
function itemOf(engine, text = `${T.scheduledPrefix(NAME)}Look at the queue.`) {
  const s = VM.reduceAll([{ type: 'userMessage', text, at: 1000 }, { type: 'turnStart', turnId: 't1', at: 1000 }], VM.reduce(VM.initialState(), { type: 'ui.agent', engine }), 1000);
  return s.items.find((it) => it.kind === 'user');
}

/* The function of chat.js that starts with `head`, to the end of its body. */
function fn(head) {
  const at = PAGE.indexOf(head);
  assert.ok(at >= 0, `chat.js has ${head.trim()}`);
  return PAGE.slice(at, PAGE.indexOf('\n  }\n', at) + 4);
}
const el = (tag, cls, text) => {
  const e = fakeEl(tag);
  Object.defineProperty(e, 'firstChild', { get() { return this.children[0] || null; } });
  e.appendChild = (k) => { e.append(k); return k; };
  e.ownerDocument = { createElement: (t) => el(t) };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
/* A row of a user item as chat.js makes one, and paintWakeup run on it on a page of `agent` and `look`. */
function painted(item, { agent, look, zh = false, ui = zh ? 'zh-cn' : 'en' }) {
  const row = el('div', 'msg user'), meta = el('div', 'meta'), time = el('span', 'time', '10:42'), body = el('div', 'bubble', item.text);
  meta.append(time);
  row.append(meta, body);
  const entry = { el: row, meta, time, body, item };
  const ctx = { P, LM, AGENT: agent, LOOK: look, supBadge: { mode: 'auto', ui }, el, put: (n, t) => { if (n.textContent !== t) n.textContent = t; } };
  vmod.runInNewContext(`${fn('  function paintWakeup(entry, item) {')}${fn("  function paintFired(entry, words, tip = '') {")} paintWakeup(entry, item);`, { ...ctx, entry, item });
  const head = meta.querySelector('.wake-fired');
  return { entry, fired: row.classList.contains('fired'), head: head ? head.textContent : '', headTip: head ? head.title : '', clock: !!meta.querySelector('.wake-clock'),
    badge: entry.wake ? { text: entry.wake.textContent, title: entry.wake.title, in: entry.wake.parent === body ? 'body' : entry.wake.parent === meta ? 'meta' : '' } : null,
    text: row.textContent, headLang: head ? head.lang : '', badgeLang: entry.wake ? entry.wake.lang : '' };
}

test('a Claude Code page keeps its box, headed by a clock, the time and the task, as the panel heads a scheduled prompt', () => {
  const item = itemOf('claude');
  assert.deepEqual([item.wakeup, item.scheduled, item.fired, item.text], [true, NAME, `Scheduled task "${NAME}"`, 'Look at the queue.']);
  assert.equal(LM.lineOf(item, false, true), null, 'not folded to a line on a Claude Code page');
  const p = painted(item, { agent: 'Claude Code', look: 'panel' });
  assert.deepEqual([p.fired, p.clock, p.head, p.headTip, p.badge], [true, true, `Scheduled task "${NAME}"`, TIP, null],
    'its head names the task and its hover says the task sent it, not you; no badge');
  const zh = painted(item, { agent: 'Claude Code', look: 'panel', zh: true });
  assert.deepEqual([zh.head, zh.headTip], [`定时任务“${NAME}”`, TIP_ZH], 'in Chinese badges, in Chinese');
  const own = painted({ kind: 'user', wakeup: true, fired: 'Scheduled task started', text: 'Post the count.' }, { agent: 'Claude Code', look: 'panel' });
  assert.deepEqual([own.head, own.headTip], ['Scheduled task started', 'Scheduled task started · Sent by the wake-up this conversation set, not by you'],
    "Claude Code's own scheduled prompt is as it was");
  const empty = LM.lineOf({ ...item, text: '' }, false, true);
  assert.deepEqual([empty.label, empty.mark], [`Scheduled task "${NAME}"`, true], 'one with no words is the line that names the task and opens nothing');
});

test('a Codex or an OpenCode page folds it to a line naming the task, as it folds a wake-up\'s prompt; opened, a badge and no head', () => {
  for (const [engine, agent, look, at] of [['opencode', 'OpenCode', 'panel', 'meta'], ['codex', 'Codex', 'codex', 'body']]) {
    const item = itemOf(engine);
    const line = LM.lineOf(item);
    assert.deepEqual([line.kind, line.icon, line.label, line.preview, line.tip], ['wake', 'clock', `Scheduled task "${NAME}"`, 'Look at the queue.', TIP],
      `${agent}: the line names the task, then the prompt's first words; its hover says the task sent it`);
    assert.deepEqual([LM.lineOf(item, true).label, LM.lineOf(item, true).tip], [`定时任务“${NAME}”`, TIP_ZH], `${agent}: in Chinese`);
    const p = painted(item, { agent, look });
    assert.deepEqual([p.fired, p.head, p.badge], [false, '', { text: 'Scheduled task', title: TIP, in: at }],
      `${agent}: opened, no head of what fired it, and the badge of a scheduled task where the page puts a wake-up's`);
    const wake = painted({ kind: 'user', wakeup: true, text: 'Look at the build.' }, { agent, look });
    assert.deepEqual(wake.badge, { text: 'Scheduled wake-up', title: 'Sent by the wake-up this conversation set, not by you', in: at }, `${agent}: a wake-up's is as it was`);
  }
  const bare = LM.lineOf(itemOf('opencode', `${T.scheduledPrefix('')}Look.`));
  assert.equal(bare.label, 'Scheduled task', 'a task with no name on its line');
});

test('in a Traditional Chinese VS Code the head, the badge and the line are in Traditional words; Simplified stays Simplified', () => {
  const TIP_TW = `這則訊息由排程任務「${NAME}」送出，不是你傳的`;
  const WAKE_TIP_TW = '這則訊息由這個對話設定的排程喚醒送出，不是你傳的';
  for (const ui of ['zh-tw', 'zh-hk']) {
    const claude = painted(itemOf('claude'), { agent: 'Claude Code', look: 'panel', ui });
    assert.deepEqual([claude.head, claude.headTip, claude.headLang], [`排程任務「${NAME}」`, TIP_TW, 'zh-TW'], `${ui}: a Claude Code page heads the box with the task`);
    const own = painted({ kind: 'user', wakeup: true, fired: 'Scheduled task started', text: 'Post the count.' }, { agent: 'Claude Code', look: 'panel', ui });
    assert.deepEqual([own.head, own.headTip], ['排程喚醒', `Scheduled task started · ${WAKE_TIP_TW}`], `${ui}: and a wake-up's box with the wake-up`);
    for (const [engine, agent, look] of [['opencode', 'OpenCode', 'panel'], ['codex', 'Codex', 'codex']]) {
      const p = painted(itemOf(engine), { agent, look, ui });
      assert.deepEqual([p.badge.text, p.badge.title, p.badgeLang], ['排程任務', TIP_TW, 'zh-TW'], `${ui}, ${agent}: the badge of a scheduled task`);
      const wake = painted({ kind: 'user', wakeup: true, text: 'Look at the build.' }, { agent, look, ui });
      assert.deepEqual([wake.badge.text, wake.badge.title], ['排程喚醒', WAKE_TIP_TW], `${ui}, ${agent}: a wake-up's`);
    }
  }
  const line = LM.lineOf(itemOf('opencode'), 'zh-tw');
  assert.deepEqual([line.label, line.tip], [`排程任務「${NAME}」`, TIP_TW], "the folded line's words");
  assert.deepEqual([LM.lineOf(itemOf('opencode', `${T.scheduledPrefix('')}Look.`), 'zh-tw').label, LM.lineOf({ kind: 'user', wakeup: true, text: 'Hi' }, 'zh-tw').label],
    ['排程任務', '排程喚醒'], 'a task with no name, and a wake-up');
  const zh = painted(itemOf('codex'), { agent: 'Codex', look: 'codex', ui: 'zh-cn' });
  assert.deepEqual([zh.badge.text, zh.badge.title, zh.badgeLang], ['定时任务', TIP_ZH, 'zh-CN'], 'a Simplified Chinese VS Code keeps its Simplified words');
  const ja = painted(itemOf('codex'), { agent: 'Codex', look: 'codex', ui: 'ja' });
  assert.deepEqual([ja.badge.text, ja.badge.title, ja.badgeLang], ['Scheduled task', TIP, 'en'], 'and any other language English');
});

test('opened, the line still names the task; and the line the model reads shows nowhere on any page', () => {
  const doc = { createElement: (t) => el(t), createTextNode: (t) => { const n = el('#text'); n._text = String(t); return n; } };
  const item = itemOf('opencode');
  const row = el('div', 'msg user');
  row.append(el('div', 'bubble', item.text));
  const entry = { el: row };
  assert.equal(LM.paint(entry, item, { doc, time: '10:42' }), true);
  const label = () => entry.lineHead.label.textContent;
  assert.equal(label(), `Scheduled task "${NAME}"`);
  assert.equal(entry.lineHead.title, TIP);
  entry.lineHead.click();
  assert.deepEqual([row.classList.contains('line-open'), label(), entry.lineHead.preview.hidden], [true, `Scheduled task "${NAME}"`, true], 'opened, the task is still named');
  for (const [engine, agent, look] of [['claude', 'Claude Code', 'panel'], ['opencode', 'OpenCode', 'panel'], ['codex', 'Codex', 'codex']]) {
    const it = itemOf(engine);
    assert.doesNotMatch(it.text, RAW, `${agent}: the item's words are the prompt alone`);
    const line = LM.lineOf(it, false, agent === 'Claude Code');
    if (line) assert.doesNotMatch(`${line.label} ${line.preview} ${line.tip}`, RAW, `${agent}: nor its line`);
    assert.doesNotMatch(painted(it, { agent, look }).text, RAW, `${agent}: nor its row`);
  }
});

test('words the user typed that look like the line are the user\'s message, drawn as typed', () => {
  for (const [engine, agent, look] of [['claude', 'Claude Code', 'panel'], ['opencode', 'OpenCode', 'panel'], ['codex', 'Codex', 'codex']]) {
    /* Those timer-line.js does not take for the line: on one line with the words, after other words, or not the task's head. */
    for (const typed of [`[Scheduled task "${NAME}": typed by me] hello`, `Look: ${T.scheduledPrefix(NAME)}hello`, '[Scheduled tasks are great]\nhello']) {
      const item = itemOf(engine, typed);
      assert.deepEqual([item.wakeup, item.scheduled, item.fired, item.text], [undefined, undefined, undefined, typed], `${agent}: ${JSON.stringify(typed.slice(0, 20))} is the user's`);
      assert.equal(LM.lineOf(item, false, agent === 'Claude Code'), null, `${agent}: it keeps its box`);
      const p = painted(item, { agent, look });
      assert.deepEqual([p.fired, p.head, p.badge], [false, '', null], `${agent}: with no head and no badge`);
    }
  }
});
