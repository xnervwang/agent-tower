// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of Rewind to before… of a long conversation's page, as Claude Code's panel's list reads the messages before
 * the ones it shows: the host (chat/src/ui/chat-panel.js olderPrompts) gives the page your messages before the view's
 * ('rewindOlder'), the pages Show older messages would bring in, from the turns it holds and then from the engine's
 * history({ before }), leaving the view as it is; and a message read that way is rewound to as one in the view is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const pages = require('../../src/host/turn-pages');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/* A short turn: its message, a reply and what it cost: three rows. */
function turn(n) {
  const at = 1000000 + n * 100;
  return [
    { type: 'turnStart', turnId: `t${n}`, at },
    { type: 'userMessage', messageId: `u${n}`, text: `message ${n}`, at },
    { type: 'text', delta: `reply ${n}`, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.5, at: at + 2 },
    { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: at + 3 },
  ];
}
const turns = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...turn(n)); return out; };

/* A panel over a conversation of `engine` given `events` as its tab opens, with history({ before }) from `older`; the
   rewinds the page asks for land in `rewound`. */
function setup(events, { engine = 'claude', older = null, rewind = true } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({});
  conversation.engine = engine;
  const asked = [];
  if (older) conversation.history = async (o) => { asked.push(o && o.before); return older(o && o.before); };
  const rewound = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    ...(rewind ? { rewind: async (target, how) => { rewound.push({ target, how }); return true; } } : {}) });
  chat.replay(historyFor(events).events);
  panel.fromPage({ type: 'ready' });
  return { panel, chat, conversation, asked, rewound };
}

/* The page asks for a page of your messages before the view's; resolves to the host's answer. */
let seqs = 0;
async function ask(s, from = null) {
  const seq = ++seqs;
  s.panel.fromPage({ type: 'rewindOlder', seq, from });
  for (let i = 0; i < 50; i++) {
    const got = s.panel.posted.find((m) => m.type === 'rewindOlder' && m.seq === seq);
    if (got) return got;
    await settle(5);
  }
  return null;
}
/* Every page, from the first: the answers in order. */
async function askAll(s) {
  const out = [];
  let from = null;
  for (let k = 0; k < 40; k++) {
    const a = await ask(s, from);
    out.push(a);
    if (!a || !a.ok || !a.from) break;
    from = a.from;
  }
  return out;
}
const texts = (answers) => answers.flatMap((a) => a.prompts.map((p) => p.text));
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const look = (items) => items.map((it) => `${it.id}|${it.kind}|${it.text || ''}`);

test('the list reads your messages before the view\'s from the turns held, the pages Show older messages would bring in, and the view stays as it is', async () => {
  const s = setup(turns(1, 400));
  assert.ok(s.chat.olderHeld && s.chat.state.earlier, 'the view begins after the conversation\'s start');
  assert.equal(users(s.chat.state.items)[0], 'message 235', 'its latest turns of 500 rows of messages and replies');
  const view = look(s.chat.state.items);
  const held = s.chat.olderHeld;
  const resets = s.panel.posted.filter((m) => m.type === 'reset').length;

  const first = await ask(s);
  assert.equal(first.ok, true);
  const shown = first.prompts.map((p) => p.text);
  assert.equal(shown[shown.length - 1], 'message 234', 'the first page ends where the view begins, oldest first');
  const want = pages.cut(turns(1, 234), pages.OLDER_ROWS).latest.filter((e) => e.type === 'userMessage').map((e) => e.text);
  assert.deepEqual(shown, want, 'the turns of a page of Show older messages');
  assert.ok(first.from, 'more are left');
  assert.ok(first.prompts.every((p) => !/^i\d+$/.test(p.id)), 'none under an id of the view\'s rows');
  assert.equal(new Set(first.prompts.map((p) => p.id)).size, first.prompts.length);
  assert.deepEqual(Object.keys(first.prompts[0]).sort(), ['at', 'hidden', 'id', 'origin', 'sender', 'sending', 'text', 'wakeup'], 'as the page\'s own list has its messages');

  const rest = await askAll(s);
  const all = texts(rest).filter((t, i, a) => a.indexOf(t) === i);
  assert.equal(texts(rest).length, all.length, 'no message comes twice');
  assert.deepEqual(rest.map((a) => a.prompts.map((p) => p.text)).reverse().flat(), Array.from({ length: 234 }, (_, i) => `message ${i + 1}`),
    'page after page back to the conversation\'s first message');
  assert.equal(rest[rest.length - 1].from, null, 'none left after the first');

  assert.deepEqual(look(s.chat.state.items), view, 'the view is as it was');
  assert.equal(s.chat.olderHeld, held, 'and so are the turns held');
  assert.equal(s.panel.posted.filter((m) => m.type === 'reset').length, resets, 'the page is not drawn again');
});

test('a message read before the view is rewound to as one in the view is; an id the host gave none is not', async () => {
  const s = setup(turns(1, 400));
  const answers = await askAll(s);
  const p150 = answers.flatMap((a) => a.prompts).find((p) => p.text === 'message 150');
  assert.ok(p150);
  s.panel.fromPage({ type: 'rewind', itemId: p150.id });
  await settle();
  assert.equal(s.rewound.length, 1);
  assert.deepEqual(s.rewound[0].target, { itemId: p150.id, messageId: 'u150', text: 'message 150', ordinal: 149 },
    'the engine\'s message, and its place among the conversation\'s messages');
  assert.equal(s.rewound[0].how, undefined, 'what goes back is asked as for any other');

  const inView = s.chat.state.items.find((i) => i.kind === 'user' && i.text === 'message 300');
  s.panel.fromPage({ type: 'rewind', itemId: inView.id });
  await settle();
  assert.equal(s.rewound[1].target.messageId, 'u300', 'one in the view as before');

  s.panel.fromPage({ type: 'rewind', itemId: 'o99-1' });
  await settle();
  assert.equal(s.rewound.length, 2, 'nothing for an id the host gave none');
});

test('once the turns held are read, the list reads on from the engine\'s history({ before }), as Show older messages does', async () => {
  /* The replay begins after the engine's earlierHistory event: turns 101 to 400, the 100 before them a page of 20 at
     a time from history({ before }), counted in turns here. */
  const older = (before) => {
    const end = Number.isInteger(before) ? before : 100;
    const from = Math.max(0, end - 20);
    return [...(from > 0 ? [{ type: 'earlierHistory', before: from }] : []), ...turns(from + 1, end)];
  };
  const s = setup([{ type: 'earlierHistory', before: 100 }, ...turns(101, 400)], { engine: 'opencode', older });
  assert.equal(users(s.chat.state.items)[0], 'message 235', 'its latest turns of 500 rows of messages and replies');
  const view = look(s.chat.state.items);
  const rest = await askAll(s);
  assert.deepEqual(rest.map((a) => a.prompts.map((p) => p.text)).reverse().flat(), Array.from({ length: 234 }, (_, i) => `message ${i + 1}`));
  assert.deepEqual(s.asked, [100, 80, 60, 40, 20], 'the engine asked for the pages before the turns held, one at a time');
  assert.equal(rest[rest.length - 1].from, null);
  assert.deepEqual(look(s.chat.state.items), view, 'the view is as it was');

  const p30 = rest.flatMap((a) => a.prompts).find((p) => p.text === 'message 30');
  s.panel.fromPage({ type: 'rewind', itemId: p30.id });
  await settle();
  assert.deepEqual(s.rewound[0].target, { itemId: p30.id, messageId: 'u30', text: 'message 30', ordinal: -1 },
    'a message the engine gave, its place among the conversation\'s messages unknown here');
  const p150 = rest.flatMap((a) => a.prompts).find((p) => p.text === 'message 150');
  s.panel.fromPage({ type: 'rewind', itemId: p150.id });
  await settle();
  assert.equal(s.rewound[1].target.ordinal, -1, 'nor of the turns held after the engine\'s earlierHistory event');
});

test('a page the engine cannot read is told to the page, and the next ask reads it again', async () => {
  let fail = true;
  const older = (before) => { if (fail) throw new Error('the transcript could not be read'); return turns(1, before); };
  const s = setup([{ type: 'earlierHistory', before: 10 }, ...turns(11, 20)], { engine: 'opencode', older });
  assert.equal(s.chat.olderHeld, null, 'a short replay is drawn whole');
  const a = await ask(s);
  assert.deepEqual([a.ok, a.error], [false, 'the transcript could not be read']);
  fail = false;
  const b = await ask(s);
  assert.equal(b.ok, true);
  assert.deepEqual(b.prompts.map((p) => p.text), Array.from({ length: 10 }, (_, i) => `message ${i + 1}`));
  assert.equal(b.from, null);
});

test('a view that begins at the conversation\'s start has none before it', async () => {
  const s = setup(turns(1, 20));
  assert.equal(s.chat.state.earlier, null);
  const a = await ask(s);
  assert.deepEqual([a.ok, a.prompts, a.from], [true, [], null]);
});
