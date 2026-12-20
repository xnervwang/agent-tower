// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how the chat page draws what began a Claude Code turn on its own, on stand-in elements: the time in front of
 * a notice that has an origin, the head of a scheduled prompt's box (a clock, its time and what fired it), and the
 * title a message from another conversation names its sender by.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* An element with what the page's helpers use: children, classes, text, and before/after/remove among siblings. */
function makeDoc() {
  const doc = {};
  const make = (tag) => {
    const el = {
      tagName: tag, ownerDocument: doc, parent: null, kids: [], attrs: {}, ownText: '', className: '',
      get children() { return el.kids.filter((k) => k.tagName); },
      get classList() {
        const list = () => el.className.split(/\s+/).filter(Boolean);
        return {
          contains: (c) => list().includes(c),
          add: (c) => { if (!list().includes(c)) el.className = [...list(), c].join(' '); },
          remove: (c) => { el.className = list().filter((x) => x !== c).join(' '); },
          toggle: (c, on) => { if (on) el.classList.add(c); else el.classList.remove(c); return !!on; },
        };
      },
      set textContent(t) { for (const k of el.kids) k.parent = null; el.kids = []; el.ownText = String(t); },
      get textContent() { return el.ownText + el.kids.map((k) => k.textContent).join(''); },
      setAttribute: (k, v) => { el.attrs[k] = String(v); },
      append: (...cs) => { for (const c of cs) { c.parent = el; el.kids.push(c); } },
      appendChild: (c) => { el.append(c); return c; },
      remove: () => { if (el.parent) el.parent.kids = el.parent.kids.filter((k) => k !== el); el.parent = null; },
      before: (c) => { const p = el.parent; c.parent = p; p.kids.splice(p.kids.indexOf(el), 0, c); },
      after: (c) => { const p = el.parent; c.parent = p; p.kids.splice(p.kids.indexOf(el) + 1, 0, c); },
    };
    return el;
  };
  doc.createElement = make;
  return doc;
}
const parts = (el) => el.children.map((c) => `${c.className}=${c.textContent}`);

test('a notice that says what began a turn or ended in the background has its time in front; other notices are words alone', () => {
  const doc = makeDoc();
  const el = doc.createElement('div');
  const time = P.noticeInto(el, { kind: 'notice', text: 'Agent "Count to three" finished', origin: 'task-notification', at: 5 }, (at) => `t${at}`);
  assert.deepEqual(parts(el), ['time=t5', 'notice-text=Agent "Count to three" finished']);
  assert.equal(time, el.children[0], 'the time is handed back for the delay after it');
  assert.equal(P.noticeInto(el, { kind: 'notice', text: 'Codex started this turn on its own, to keep working on its goal.', at: 5 }, () => 'x'), null);
  assert.deepEqual([el.children.length, el.textContent], [0, 'Codex started this turn on its own, to keep working on its goal.'], 'no origin, no time');
  P.noticeInto(el, { kind: 'notice', text: 'Again', origin: 'peer', at: 7 }, (at) => `t${at}`);
  P.noticeInto(el, { kind: 'notice', text: 'Again', origin: 'peer', at: 7 }, (at) => `t${at}`);
  assert.deepEqual(parts(el), ['time=t7', 'notice-text=Again'], 'drawn again, it has one time');
  assert.match(PAGE, /function fillNotice\(entry, item\) \{\n\s*if \(item\.system !== true\) \{[\s\S]{0,120}const time = P\.noticeInto\(entry\.el, item, stamp\);\n\s*if \(time\) stampIn\(time, item\);/);
  assert.match(PAGE, /const time = P\.noticeInto\(entry\.sys\.line, item, stamp\);/, 'a line of the program\'s has its time in its summary');
  assert.match(CSS, /\.notice > \.time, \.notice > \.elapsed \{\n\s*margin-right: 8px;\n\s*font-style: normal;/);
  assert.ok(CSS.includes('body[data-off~="timestamps"] .notice > .time'), 'agentTower.chat.timestamps hides it with the other times');
});

test('a scheduled prompt\'s box has a clock before its time and what fired it after, which go again with its words', () => {
  const doc = makeDoc();
  const meta = doc.createElement('div');
  const time = doc.createElement('span');
  time.className = 'time';
  time.textContent = '04:04:00';
  const badge = doc.createElement('span');
  badge.className = 'wake-badge';
  meta.append(time, badge);
  assert.equal(P.firedHead(meta, time, 'Scheduled task started'), true);
  assert.deepEqual(parts(meta), ['codicon codicon-clock wake-clock=', 'time=04:04:00', 'wake-fired=Scheduled task started', 'wake-badge=']);
  assert.equal(meta.children[0].attrs['aria-hidden'], 'true');
  P.firedHead(meta, time, 'Loop woke up');
  assert.deepEqual(parts(meta), ['codicon codicon-clock wake-clock=', 'time=04:04:00', 'wake-fired=Loop woke up', 'wake-badge='], 'drawn again, one of each');
  P.firedHead(meta, time, 'Loop woke up', 'Loop woke up · Sent by the wake-up this conversation set, not by you');
  assert.equal(meta.children[2].title, 'Loop woke up · Sent by the wake-up this conversation set, not by you', 'what fired it in its hover, when given');
  assert.equal(P.firedHead(meta, time, ''), false);
  assert.deepEqual(parts(meta), ['time=04:04:00', 'wake-badge='], 'a wake-up with no such words, as Codex sends, keeps its row as it was');
  assert.match(PAGE, /const fired = item\.wakeup && typeof item\.fired === 'string' \? item\.fired : '';/);
  assert.match(PAGE, /if \(AGENT === 'Claude Code' && fired\) \{\n\s*paintFired\(entry, task \? \(zh \? LM\.taskLabel\(item\.scheduled, true\) : fired\) : zh \? '定时唤醒' : fired, task \? tip : `\$\{fired\} · \$\{tip\}`\);/,
    'a Claude Code page heads its own scheduled prompt as before, and a scheduled task\'s with the task');
  assert.match(PAGE, /paintFired\(entry, ''\);\n\s*if \(!item\.wakeup\) \{/, 'the other pages draw no such head: they fold the message to its line');
  assert.match(PAGE, /entry\.el\.classList\.toggle\('fired', P\.firedHead\(entry\.meta, entry\.time, words, tip\)\);/);
  assert.match(CSS, /\.msg\.user\.fired \.meta \{\n\s*float: none;\n\s*display: flex;/, 'its head is a line of its own above the prompt');
});

test('the view model\'s wake-up box carries the words the page puts in its head', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  for (const ev of [{ type: 'turnStart', turnId: 'r1', at: 1000, unsolicited: true, origin: 'scheduled' },
    { type: 'userMessage', text: 'Reply with WOKE.', at: 1000, synthetic: true, origin: 'scheduled', wakeup: 'schedule_wakeup' }]) s = vm.reduce(s, ev, 1000);
  const box = s.items.find((i) => i.kind === 'user');
  assert.deepEqual([box.wakeup, box.fired], [true, 'Scheduled task started']);
});

test('a sender known only by Claude Code\'s name for it goes by its conversation\'s title in the list', () => {
  const SID = '0A0B0C0D-1111-4222-8333-444455556666';
  const titles = new Map([[`claude-code:${SID.toLowerCase()}`, 'ListAgents session name lookup']]);
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: SID, title: 'fx-new-4d', nameOnly: true }, titles), 'ListAgents session name lookup');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: 'other', title: 'fx-new-4d', nameOnly: true }, titles), '@fx-new-4d', 'not listed: its own name, as "@<name>"');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: SID, title: 'Release desk' }, titles), 'ListAgents session name lookup', 'the list\'s title before the one its message gives');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: 'other', title: 'Release desk' }, titles), 'Release desk', 'not listed: the title its message gives');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: '', title: '' }, titles), '');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: '', title: 'helper-a4' }, titles), '@helper-a4', 'SendMessage with no session: "@<name>"');
  assert.equal(P.senderWords('en', P.senderName({ sourceId: 'claude-code', sessionId: '', title: 'helper-a4' }, titles), false).full, 'Message from @helper-a4');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: '', title: '@helper-a4' }, titles), '@helper-a4', 'not twice');
  assert.equal(P.senderName(null, titles), '');
  assert.match(PAGE, /const senderTitle = \(s\) => P\.senderName\(s, titleBy\) \|\| \(s && !s\.sessionId \? 'another Claude Code session' : ''\);/);
  assert.match(PAGE, /if \(k && !titleBy\.has\(k\) && titleOf\(c\.title\)\) titleBy\.set\(k, titleOf\(c\.title\)\);/, 'the titles come with the list, as the colours do');
});

test('a task\'s end with its parts is drawn as the Claude Code panel draws it: what it was, its name quoted, how it ended at the right', () => {
  const doc = makeDoc();
  const el = doc.createElement('div');
  P.noticeInto(el, { kind: 'notice', text: 'Agent "Count Python files" finished', origin: 'task-notification', at: 5,
    task: { kind: 'Agent', name: 'Count Python files', end: 'Finished', failed: false } }, (at) => `t${at}`);
  assert.deepEqual(parts(el), ['time=t5', 'task-line=Agent“Count Python files”Finished']);
  assert.deepEqual(parts(el.children[1]), ['task-kind=Agent', 'task-name=“Count Python files”', 'task-end=Finished']);
  P.noticeInto(el, { kind: 'notice', text: 'x', origin: 'task-notification', at: 5, task: { kind: 'Command', name: 'Build it', end: 'Exit code 2', failed: true } }, (at) => `t${at}`);
  assert.equal(el.children[1].children[2].className, 'task-end failed');
  assert.match(CSS, /\.notice\.level-info:has\(> \.task-line\) \{\n\s*display: flow-root;\n\s*font-style: normal;/);
  assert.match(CSS, /\.notice \.task-end \{\n\s*float: right;/);
});

test("a Claude Code page's scheduled prompt box has no badge: its head says what fired it", () => {
  assert.match(PAGE, /if \(AGENT === 'Claude Code' && fired\) \{[\s\S]{0,400}if \(entry\.wake\) \{ entry\.wake\.remove\(\); entry\.wake = null; \}\n\s*return;/);
  assert.doesNotMatch(CSS, /\.msg\.user\.fired \.meta \.wake-badge/, 'no rule for a badge in its head');
});
