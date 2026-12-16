// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time line over a call that waited on a permission request, as Claude Code Plus writes it over the Claude Code
 * panel's tool calls: the time the call was made and the time its result came back, joined by an arrow, so the wait is
 * inside them; then how long after the turn's message the call was made, which is not how long it ran nor how long it
 * waited. The reply after it says how long after the message it came. The same on every agent's page: the line is
 * written by one piece of the page (chat.js stampIn) from the call's `at` and `doneAt` (view-model toolCall,
 * toolResult), which a request in between does not move.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const vm = require('../../src/ui/view-model');
const KIT = require('../../media/kit.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* A stand-in for the nodes of a row's time line: its text, the node after it, and its classes. */
function node(cls = '') {
  const n = { textContent: '', cls, next: null, prev: null };
  n.classList = { contains: (c) => n.cls.split(' ').includes(c) };
  Object.defineProperty(n, 'nextElementSibling', { get: () => n.next });
  n.after = (x) => { x.next = n.next; x.prev = n; n.next = x; };
  n.remove = () => { if (n.prev) n.prev.next = n.next; };
  return n;
}

/* The page's writing of a row's time and of its delay after the turn's message, run on its own with the page's kit. */
function pageTime() {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  const times = cut("  const p2 = (n) => String(n).padStart(2, '0');", '  const DAYS = [');
  const rows = cut("  /* The time each turn's message was sent", "  /* The figures over a call's row");
  const ctx = { KIT, el: (tag, cls) => node(cls) };
  vmod.runInNewContext(`${times}\n${rows}\nthis.stampIn = stampIn; this.turnSent = turnSent; this.stamp = stamp; this.clock = clock;`, ctx);
  return ctx;
}

/* What the page writes for these items, row by row, in the three ways it fills a row's time: a message of yours keeps
   the time its turn was sent, a call writes its start and end, a reply its time. */
function lines(items) {
  assert.match(PAGE, /entry\.time\.textContent = stamp\(item\.at\);\n\s*if \(item\.turn != null && item\.at\) turnSent\.set\(item\.turn, item\.at\);/,
    'a message of yours keeps the time its turn was sent');
  assert.match(PAGE, /stampIn\(entry\.time, item, item\.doneAt \? `\$\{stamp\(item\.at\)\}→\$\{clock\(item\.doneAt\)\}` : ''\);/,
    "a call's row writes its start and end");
  assert.match(PAGE, /case 'text':\n(?:.*\n){0,3}\s*stampIn\(entry\.time, item\);/, "a reply's row writes its time");
  const P = pageTime();
  const out = [];
  for (const it of items) {
    const time = node('time');
    if (it.kind === 'user') { time.textContent = P.stamp(it.at); if (it.turn != null && it.at) P.turnSent.set(it.turn, it.at); }
    else if (it.kind === 'tool') P.stampIn(time, it, it.doneAt ? `${P.stamp(it.at)}→${P.clock(it.doneAt)}` : '');
    else if (it.kind === 'text') P.stampIn(time, it);
    else continue;
    out.push([it.kind, time.textContent, time.next ? time.next.textContent : '']);
  }
  return out;
}

/* Today at 08:41:47.300, so that the times are written without a day. */
const T0 = (() => { const d = new Date(); d.setHours(8, 41, 47, 300); return d.getTime(); })();
const SHELL = { claude: 'Bash', codex: 'shell', opencode: 'bash' };
const PAGES = { claude: 'a Claude Code', codex: 'a Codex', opencode: 'an OpenCode' };

/* A turn that runs a command after a request the user answers a minute later. */
const turn = (engine) => [
  { type: 'ui.agent', engine },
  { type: 'turnStart', turnId: 't1', at: T0 },
  { type: 'userMessage', text: 'Run the command echo stall, then reply with only the word ran.', at: T0 },
  { type: 'toolCall', id: 'c1', name: SHELL[engine], input: { command: 'echo stall' }, at: T0 + 200 },
  { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'command', tool: SHELL[engine], summary: 'echo stall', command: 'echo stall' }, at: T0 + 400 },
  { type: 'permissionSettled', requestId: 'r1', decision: 'allow', at: T0 + 61400 },
  { type: 'toolResult', id: 'c1', content: 'stall', at: T0 + 61600 },
  { type: 'text', delta: 'ran', at: T0 + 62000 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 62100 },
];

for (const engine of ['claude', 'codex', 'opencode']) {
  test(`on ${PAGES[engine]} page, a call that waited a minute on a request spans the wait, and its delay is the one after your message`, () => {
    const items = vm.reduceAll(turn(engine), vm.initialState(), T0 + 63000).items;
    const call = items.find((it) => it.kind === 'tool');
    assert.ok(call && call.at === T0 + 200 && call.doneAt === T0 + 61600, 'the call keeps the time it was made and the time its result came back');
    assert.deepEqual(lines(items), [
      ['user', '08:41:47', ''],
      ['tool', '08:41:47→08:42:48', '0s'],
      ['text', '08:42:49', '1m02s'],
    ], 'the call is written 08:41:47→08:42:48 and 0s after your message, as Claude Code Plus writes it; the reply 1m02s after it');
  });
}
