// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of the log's messages the pinned prompt takes (media/chat.js pinBegins, pinTakes, pinRect), on every agent's
 * page: the messages that keep their box, and none folded to one line (media/line-msg.js) from another conversation or
 * a subagent, which the Claude Code panel draws as a line that begins no turn and is never pinned. A scheduled
 * wake-up's prompt, its box kept on a Claude Code page and folded to a line on the others, begins a turn as the panel's
 * prompt the program fired does, pushing the pin of the message before it away, and is not pinned itself; a jump puts
 * it where it puts your message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const LM = require('../../media/line-msg.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const chatText = require('./page-text');
const PAGE = chatText.script();
const CSS = chatText.style();

/* The log's top, 68px down the window, under the page's header. */
const LOG = 68;
const NONE = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
/* Lays `node` out at `at` ([top, bottom] from the log's top), or not at all: a node with display: none has no client
   rects, and its bounding box is all zeros, at the top of the window. */
function place(node, at) {
  node.getClientRects = () => (at ? [{}] : []);
  node.getBoundingClientRect = () => (at ? { left: 20, right: 600, top: LOG + at[0], bottom: LOG + at[1], width: 580, height: at[1] - at[0] } : NONE);
}

/* A conversation as on the made-up group chat's Claude Code page (test/vscode/chat/lib/group-chat.js): your message,
   a subagent's message, Release desk's message sent with SendMessage and a `claude --bg` session's result, each row
   at its place in the log scrolled to its top, with its box where it shows. */
const ITEMS = [
  { item: { id: 'u1', kind: 'user', text: 'Count the files with a subagent while you read the logs.' }, row: [10, 50], box: [10, 50] },
  { item: { id: 'u2', kind: 'user', origin: 'subagent-message', sender: { kind: 'subagent', title: 'Count files' }, text: 'Halfway: 9 files so far.' }, row: [140, 158], box: [162, 192] },
  { item: { id: 'u3', kind: 'user', origin: 'peer', sender: { sourceId: 'claude-code', sessionId: 's1', title: 'Release desk' }, text: 'Ship it once the soak is green.' }, row: [300, 318], box: [322, 352] },
  { item: { id: 'u4', kind: 'user', sender: { kind: 'job', title: 'Nightly soak', job: 'a1' }, text: 'All 40 runs passed; the slowest took 12 minutes.' }, row: [470, 530], box: [490, 530] },
];

/* The rows the page draws for `specs` on a page that marks a Claude Code page's scheduled prompts (`mark`), each with
   its line painted in front of its box where its message folds to one (LineMsg.paint). */
function draw(specs, mark = true) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  return specs.map((s) => {
    const el = fakeEl('div');
    el.className = 'msg user';
    const box = fakeEl('div');
    box.className = 'user-box';
    el.append(box);
    const entry = { el, box, item: s.item, spec: s };
    LM.paint(entry, s.item, { doc, time: '10:29:23', mark });
    return entry;
  });
}
/* Lays the rows out with the log scrolled down by `scroll`: a row folded to a line shows its box only while the line
   is open (chat.css). */
function layout(entries, scroll = 0) {
  const at = (r) => r && [r[0] - scroll, r[1] - scroll];
  for (const e of entries) {
    place(e.el, at(e.spec.row));
    const folded = e.el.classList.contains('line-msg') && !e.el.classList.contains('line-open');
    place(e.box, folded ? null : at(e.spec.box));
  }
  return entries;
}
/* The boxes as updatePin() hands them to pinPlace() and pinIndex(). */
const listOf = (entries) => ({ length: entries.length, at: (k) => P.pinRect(entries[k], LOG), end: () => 1000 });
/* A Claude Code or OpenCode page's pin (10px below the log's top, 14px clear of the next turn, 36px tall); a Codex
   page's (40px with the room it keeps). */
const cc = (entries) => P.pinPlace(listOf(entries), 36, 10, 14);
const codex = (entries) => P.pinIndex(listOf(entries), 40);

test('a box that takes no room measures as at the top of the window: the CSS that folds a message to a line hides its box', () => {
  assert.match(CSS, /#log \.msg\.user\.line-msg:not\(\.line-open\) > :not\(\.line-head\) \{\s*display: none !important;/);
  const [, sub, peer] = layout(draw(ITEMS));
  assert.ok(sub.lineHead && peer.lineHead, "the subagent's and Release desk's messages are folded to lines");
  assert.ok(peer.box.getBoundingClientRect().top - LOG < 10, 'its box would read as scrolled out above the pin, at any scroll');
});

test("with the log at its top nothing is pinned: the lines of another conversation's and a subagent's messages are not pinned over your message", () => {
  const entries = layout(draw(ITEMS));
  assert.deepEqual(entries.map((e) => P.pinTakes(e)), [true, false, false, true], 'your message and the session\'s result, which keep their box, and neither line');
  assert.equal(P.pinRect(entries[1], LOG), null);
  assert.equal(P.pinRect(entries[2], LOG), null);
  assert.deepEqual(P.pinRect(entries[0], LOG), { top: 10, bottom: 50, head: 10 });
  assert.equal(cc(entries), null, 'Claude Code and OpenCode pages: your message is in sight where the pin would stand');
  assert.equal(codex(entries), -1, 'a Codex page');
});

test('scrolled past your message, the pin shows it over the lines that follow, as the Claude Code panel keeps its message pinned over them', () => {
  const entries = layout(draw(ITEMS), 200);
  assert.deepEqual(cc(entries), { index: 0, up: 0 }, 'your message, not pushed up by a line');
  assert.equal(codex(entries), 0);
  entries[2].lineOpen = true;
  entries[2].el.classList.add('line-open');
  layout(entries, 200);
  assert.ok(entries[2].box.getClientRects().length > 0, "Release desk's message is open under its line");
  assert.deepEqual(cc(entries), { index: 0, up: 0 }, 'an opened line is not pinned either');
  assert.equal(codex(entries), 0);
  layout(entries, 340);
  assert.deepEqual(cc(entries), { index: 0, up: 0 }, 'nor once its box is scrolled out above the log');
  assert.equal(codex(entries), 0);
});

test("a message that keeps its box begins its turn: it pushes the pin of yours up, and is pinned in its turn, in its sender's colours", () => {
  const entries = layout(draw(ITEMS), 420);
  assert.deepEqual(cc(entries), { index: 0, up: 20 }, "the session's result, its sender's name over its box, pushes your message's pin up from the top of its row");
  layout(entries, 500);
  assert.deepEqual(cc(entries), { index: 3, up: 0 });
  assert.match(PAGE, /pinEl\.classList\.toggle\('peer', !!e\.item\.sender\);[\s\S]{0,300}?const s = P\.pinSender\(pinWho, e\.item, \{ speaker: pinSpeaker, [^\n]*\}\);\n\s*if \(s\) markSender\(pinEl, s\);/);
});

test("on every page, the pin takes the messages that keep their box and the wake-ups' prompts, and pins no wake-up's", () => {
  const more = [
    { item: { id: 'w', kind: 'user', wakeup: true, fired: 'Loop woke up', text: 'Look at the deploy again.' }, row: [0, 40], box: [0, 40] },
    { item: { id: 'r', kind: 'user', supervisor: { title: 'Fleet lead' }, text: 'Hold the merge.' }, row: [0, 40], box: [0, 40] },
    { item: { id: 'g', kind: 'user', sender: { sourceId: 'codex', sessionId: 'c1', title: 'Docs pass' }, text: 'The docs build passes.' }, row: [0, 40], box: [0, 40] },
    { item: { id: 'h', kind: 'user', sender: { sourceId: 'opencode', sessionId: 'o1', title: 'Night desk', handoff: true }, text: 'Sign off before 6 pm.' }, row: [0, 40], box: [0, 40] },
    { item: { id: 'rp', kind: 'user', origin: 'subagent-report', sender: { kind: 'subagent', title: 'Count files' }, text: '17 files.' }, row: [0, 18], box: [22, 52] },
  ];
  for (const mark of [true, false]) {
    const entries = layout(draw([...ITEMS, ...more], mark));
    for (const e of entries) {
      const on = `${e.item.id} on ${mark ? 'a Claude Code page' : 'an OpenCode or Codex page'}`;
      const wake = e.item.wakeup === true;
      assert.equal(P.pinTakes(e), LM.lineOf(e.item, false, mark) === null || wake, on);
      const r = P.pinRect(e, LOG);
      assert.equal(!!r && r.pins === false, wake, `${on}: only a wake-up's prompt begins a turn that it is not pinned over`);
    }
  }
});

test('a box that takes no room, as while a message is edited in its place, is measured by its row', () => {
  const [mine] = layout(draw(ITEMS.slice(0, 1)));
  place(mine.el, [100, 160]);
  place(mine.box, null);
  assert.deepEqual(P.pinRect(mine, LOG), { top: 100, bottom: 160, head: 100 });
  assert.equal(cc([mine]), null, 'in sight, it is not pinned');
  assert.equal(codex([mine]), -1);
  place(mine.el, null);
  assert.equal(P.pinRect(mine, LOG), null, 'a row not shown');
  assert.equal(P.pinTakes(null), false);
});

test('the page measures the pin and the jumps that keep clear of it through these', () => {
  const pin = /function updatePin\(\) \{([\s\S]*?)\n  \}\n  log\.addEventListener\('scroll', schedulePin/.exec(PAGE)[1];
  assert.match(pin, /const shownAt = \(k\) => P\.pinTakes\(users\[k\]\);/, 'the turn of a message ends at the next one the pin takes');
  assert.match(pin, /at: \(k\) => P\.pinRect\(users\[k\], top\),/);
  assert.match(PAGE, /const own = LOOK === 'panel' && P\.pinBegins\(entry\);/, 'a jump to a line that begins no turn lands clear of the pin, as a jump to any row the pin passes over');
  const land = /function landClear\(entry, at\) \{([\s\S]*?)\n  \}/.exec(PAGE)[1];
  assert.match(land, /const over = \(\) => \{ const r = P\.pinRect\(entry, log\.getBoundingClientRect\(\)\.top\); return r \? at - r\.top : 0; \};/);
});

/* A conversation with a scheduled wake-up between two messages of yours, each with its reply under it (`reply`): the
   wake-up's prompt keeps its box on a Claude Code page (`mark`), under the head that says what fired it, and elsewhere
   folds to a line, whose box shows under it only while it is open. Places are from the log's top scrolled to its
   top. */
const WOKE = (mark) => [
  { item: { id: 'm1', kind: 'user', text: 'Deploy the build to the staging hosts.' }, row: [10, 50], box: [10, 50], reply: [60, 280] },
  { item: { id: 'w1', kind: 'user', wakeup: true, fired: 'Loop woke up', text: 'Look at the deploy again.' },
    row: mark ? [300, 360] : [300, 318], box: [322, 360], reply: [370, 650] },
  { item: { id: 'm2', kind: 'user', text: 'Roll it back if the errors climb.' }, row: [700, 740], box: [700, 740], reply: [750, 1200] },
];
/* The bottom of the last row of message k's turn, from the log's top scrolled down by `scroll`, as updatePin() finds
   it: the last of the rows after the message up to the next one the pin takes, the lines it passes over among them. */
const turnEnd = (entries, scroll) => (k) => {
  let j = k + 1;
  while (j < entries.length && !P.pinTakes(entries[j])) j++;
  let end;
  for (let i = k; i < j; i++) {
    if (i > k) end = entries[i].spec.row[1];
    if (entries[i].spec.reply) end = entries[i].spec.reply[1];
  }
  return end === undefined ? undefined : end - scroll;
};
const woken = (entries, scroll) => ({ length: entries.length, at: (k) => P.pinRect(entries[k], LOG), end: turnEnd(entries, scroll) });
/* What a Claude Code or OpenCode page pins, and a Codex page, with the log scrolled down by `scroll`. */
const ccAt = (entries, scroll) => P.pinPlace(woken(layout(entries, scroll), scroll), 36, 10, 14);
const codexAt = (entries, scroll) => P.pinIndex(woken(layout(entries, scroll), scroll), 40);

test("a Claude Code page: a wake-up's prompt, kept in its box, begins its turn and pushes your message's pin away, and is not pinned, as the Claude Code panel pins no prompt the program fired", () => {
  const entries = draw(WOKE(true), true);
  assert.ok(!entries[1].lineHead, "the wake-up's prompt keeps its box, headed by what fired it");
  assert.deepEqual(ccAt(entries, 200), { index: 0, up: 0 }, 'scrolled past your message, it is pinned over its turn');
  assert.deepEqual(ccAt(entries, 260), { index: 0, up: 30 }, "the wake-up's head comes up under the pin and pushes it up");
  for (let s = 320; s <= 690; s += 10) {
    assert.equal(ccAt(entries, s), null, `scrolled ${s}px, through the wake-up's turn: neither your message nor the wake-up is pinned`);
  }
  assert.equal(P.pinRect(layout(entries, 500)[1], LOG).pins, false);
  assert.deepEqual(ccAt(entries, 720), { index: 2, up: 0 }, 'your next message is pinned over its turn');
});

test("a Claude Code page: a prompt the program fired without its words, a line that opens nothing, begins its turn too and is not pinned", () => {
  const specs = WOKE(true);
  specs[1] = { ...specs[1], item: { id: 'w1', kind: 'user', wakeup: true, fired: 'Scheduled task started', text: '' }, row: [300, 318] };
  const entries = draw(specs, true);
  assert.ok(entries[1].lineHead && entries[1].lineMark, 'it is a line that says what fired it');
  assert.deepEqual(ccAt(entries, 200), { index: 0, up: 0 });
  assert.deepEqual(ccAt(entries, 260), { index: 0, up: 30 }, 'the line pushes the pin of your message up');
  for (let s = 320; s <= 690; s += 10) assert.equal(ccAt(entries, s), null, `scrolled ${s}px`);
  assert.deepEqual(ccAt(entries, 720), { index: 2, up: 0 });
});

test("an OpenCode page: a wake-up's line begins its turn and pushes your message's pin up and away, and is not pinned, open or not; your next message is", () => {
  const entries = draw(WOKE(false), false);
  const wake = entries[1];
  assert.ok(wake.lineHead && wake.el.dataset.line === 'wake', "the wake-up's prompt is folded to a line");
  assert.deepEqual(ccAt(entries, 200), { index: 0, up: 0 }, 'scrolled past your message, it is pinned over its turn');
  assert.deepEqual(ccAt(entries, 260), { index: 0, up: 30 }, "the wake-up's line comes up under the pin and pushes it up, as a message's head does");
  for (let s = 320; s <= 690; s += 10) {
    assert.equal(ccAt(entries, s), null, `scrolled ${s}px, through the wake-up's turn: neither your message nor the wake-up is pinned`);
  }
  assert.deepEqual(ccAt(entries, 720), { index: 2, up: 0 }, 'your next message is pinned over its turn');
  wake.lineOpen = true;
  wake.el.classList.add('line-open');
  wake.spec = { ...wake.spec, row: [300, 360] };
  for (const s of [320, 500]) assert.equal(ccAt(entries, s), null, `opened, its box under the line, it is not pinned either (${s}px)`);
  assert.deepEqual(ccAt(entries, 200), { index: 0, up: 0 });
});

test("a Codex page: your message's turn ends where a wake-up's line begins, nothing is pinned over the wake-up's turn, and your next message is pinned", () => {
  const entries = draw(WOKE(false), false);
  assert.equal(codexAt(entries, 200), 0, 'scrolled past your message, its reply still in sight under the pin');
  assert.equal(codexAt(entries, 260), -1, "the last line of your message's turn, the one before the wake-up's line, is within the pin's room of the top");
  for (let s = 320; s <= 730; s += 10) {
    assert.equal(codexAt(entries, s), -1, `scrolled ${s}px, through the wake-up's turn: neither your message nor the wake-up is pinned`);
  }
  assert.equal(codexAt(entries, 760), 2, 'your next message is pinned over its turn');
});

test("a jump puts a wake-up's prompt where it puts your message, as the Claude Code panel's Previous Prompt steps to a prompt the program fired as to one you typed; a line from another conversation or a subagent lands clear of the pin", () => {
  for (const mark of [true, false]) {
    const entries = draw([...ITEMS, ...WOKE(mark)], mark);
    assert.deepEqual(entries.map((e) => P.pinBegins(e)), [true, false, false, true, true, true, true], mark ? 'a Claude Code page' : 'an OpenCode or Codex page');
  }
  assert.equal(P.pinBegins(null), false);
  assert.equal(P.pinBegins({ el: fakeEl('div'), item: { id: 'r1', kind: 'reply', text: 'Done.' } }), false, 'a reply');
  assert.match(PAGE, /const at = LOOK === 'codex' \? 8 : P\.pinBegins\(entry\) \? parseFloat\(getComputedStyle\(pinEl\)\.top\) \|\| 8 : clearOfPin\(entry\.el\);/);
});
