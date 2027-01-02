// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the messages sent while a turn runs that the agent holds for a turn to take up, as Claude Code's own page
 * has them: the agent gives each at once as a userMessage with `held` and its id, which the view keeps apart from the
 * log (head().held) in place of the page's own copy; the same id given again without `held` adds the message's item at
 * the end of the log, where its row was drawn; a userMessageWithdrawn takes the row away. The agent's `queue` events
 * say which ones the buttons can act on (ui.heldActions), and the panel takes Remove from queue, Edit and Send now to
 * takeBack() and sendNow(). The page draws each held message as your message's box with Queued. The events are made
 * up in the engines' shapes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const T = 1700000000000;

/* A Claude Code conversation whose turn t1 runs, after the message that began it. */
function running(engine = 'claude') {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: 'first', at: T, messageId: 'u0' }], s, T);
}
const users = (s) => s.items.filter((it) => it.kind === 'user' && !it.hidden);

test('a message sent while a turn runs is held at the end of the conversation from when it is sent, in place of the page\'s own copy', () => {
  let s = running();
  s = vm.reduce(s, { type: 'ui.queued', text: 'second' }, T + 1);
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['second'], 'the page\'s copy, until the agent gives it');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 2);
  assert.deepEqual(vm.head(s).queued, [], 'the copy gives way to the held message');
  assert.deepEqual(vm.head(s).held, [{ messageId: 'u1', text: 'second', typed: true, at: T + 1 }], 'with the time the page sent it');
  assert.equal(users(s).length, 1, 'no item of the log yet');
  s = vm.reduceAll([{ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: T + 3 }, { type: 'text', delta: 'Looking.' }], s, T + 4);
  assert.deepEqual(vm.head(s).held.map((x) => x.messageId), ['u1'], 'the turn goes on above it');
  assert.equal(s.items[s.items.length - 1].kind, 'text');
});

test('the same id without held takes the message up: its item comes at the end of the log in the running turn, at the time it was taken up', () => {
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 2);
  s = vm.reduce(s, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: T + 3 }, T + 3);
  const before = s.items.length;
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 9 }, T + 9);
  assert.deepEqual(vm.head(s).held, []);
  assert.equal(s.items.length, before + 1, 'one item, where the held row was drawn');
  const it = s.items[s.items.length - 1];
  assert.deepEqual([it.kind, it.text, it.messageId, it.turn, it.at], ['user', 'second', 'u1', 't1', T + 9]);
  s = vm.reduce(s, { type: 'text', delta: 'Done.' }, T + 10);
  assert.equal(s.items[s.items.length - 1].kind, 'text', 'what follows comes under it');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 11 }, T + 11);
  assert.equal(users(s).length, 2, 'given again, it takes its own place rather than adding a row');
  assert.equal(users(s)[1].at, T + 9);
});

test('a message held again after it was taken up, as a history read while the agent took it can give it, is left in the log and not held', () => {
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 2);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 5 }, T + 5);
  const before = s;
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 6);
  assert.deepEqual(vm.head(s).held, [], 'no queued row again');
  assert.strictEqual(s, before, 'nothing changes');
  assert.equal(users(s).length, 2);
});

test('a held message taken up when the turn is over is in the turn that takes it up', () => {
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 2);
  s = vm.reduceAll([{ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 5 }, { type: 'turnStart', turnId: 't2', at: T + 6 },
    { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 6 }], s, T + 6);
  assert.deepEqual(vm.head(s).held, []);
  assert.deepEqual(users(s).map((it) => [it.text, it.turn]), [['first', 't1'], ['second', 't2']]);
  assert.equal(s.turnBy, 'user');
});

test('an unsent message the agent never gave takes away the earliest of the page\'s own rows of what it sent', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'ui.sending', text: 'first' }, T);
  assert.deepEqual(vm.withdrawnOf(s, { messageId: 'x', reason: 'discarded' }), null, 'only an unsent one');
  assert.deepEqual(vm.withdrawnOf(s, { messageId: 'x', reason: 'unsent' }), { kind: 'sending', id: s.sending[0].id, text: 'first', typed: true, queued: false });
  s = vm.reduce(s, { type: 'userMessageWithdrawn', messageId: 'x', reason: 'unsent' }, T + 1);
  assert.deepEqual([s.sending, users(s).length], [[], 0]);
  s = running();
  s = vm.reduce(s, { type: 'ui.queued', text: 'later' }, T + 2);
  s = vm.reduce(s, { type: 'userMessageWithdrawn', messageId: 'y', reason: 'unsent' }, T + 3);
  assert.deepEqual(vm.head(s).queued, [], 'the page\'s copy of a queued one');
  s = vm.reduce(s, { type: 'userMessageWithdrawn', messageId: 'y', reason: 'unsent' }, T + 3);
  assert.equal(users(s).length, 1, 'and nothing more once none is left');
});

test('a withdrawn held message leaves no row, and one the agent did not take up when it stopped stays held', () => {
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'second', at: T + 2, held: true }, T + 2);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u2', text: 'third', at: T + 3, held: true }, T + 3);
  s = vm.reduce(s, { type: 'userMessageWithdrawn', messageId: 'u1', reason: 'takenBack' }, T + 4);
  assert.deepEqual(vm.head(s).held.map((x) => x.messageId), ['u2']);
  s = vm.reduce(s, { type: 'userMessageWithdrawn', messageId: 'nope', reason: 'discarded' }, T + 4);
  assert.deepEqual(vm.head(s).held.map((x) => x.messageId), ['u2'], 'an id it does not hold changes nothing');
  /* Esc: the program stops the turn and takes the held message up in a turn of its own. */
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: T + 5 }, T + 5);
  assert.deepEqual(vm.head(s).held.map((x) => x.messageId), ['u2'], 'stopping the turn leaves it held');
  /* The program exited before it took it up: the engine hands it to the next one, under the same id. */
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u2', text: 'third', at: T + 7, held: true }, T + 7);
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.at]), [['u2', T + 3]], 'given again it keeps its row and its time');
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: T + 8 }, { type: 'userMessage', messageId: 'u2', text: 'third', at: T + 8 }], s, T + 8);
  assert.deepEqual(vm.head(s).held, []);
  assert.deepEqual(users(s).map((it) => [it.text, it.turn]), [['first', 't1'], ['third', 't2']]);
});

test('what can be done to the held messages comes from the agent\'s queue events', () => {
  let s = running();
  s = vm.reduce(s, { type: 'ui.heldActions', messageIds: ['u1', 'u2', 7, ''], sendNow: true });
  assert.deepEqual(vm.head(s).heldActions, { ids: ['u1', 'u2'], sendNow: true });
  s = vm.reduce(s, { type: 'ui.heldActions', messageIds: [] });
  assert.equal(vm.head(s).heldActions, null);
});

test('a supervisor\'s or another conversation\'s held message is drawn by its words and offers no Edit; one of images alone keeps them', () => {
  const sup = 'Sent by the supervisor "Night desk" (agenttower-chat:7f00aa) for the user:\nLook at the failing test.';
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: sup, at: T + 1, held: true });
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u2', text: '', at: T + 2, held: true, attachments: [{ kind: 'image', name: 'a.png' }] });
  const [one, two] = vm.head(s).held;
  assert.deepEqual([one.text, one.typed, one.supervisor], ['Look at the failing test.', false, { sourceId: 'agenttower-chat', sessionId: '7f00aa', title: 'Night desk' }]);
  assert.deepEqual(two.attachments, [{ kind: 'image', name: 'a.png' }]);
  assert.equal('full' in two, false, 'the words as sent stay in the panel');
  assert.equal(s.held[0].full, sup);
});

test('an agent core\'s own id only pairs the held row with its message, and a Codex message keeps its rows as before', () => {
  let s = running('opencode');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'held:1', ownId: true, text: 'second', at: T + 2, held: true }, T + 2);
  s = vm.reduce(s, { type: 'userMessage', messageId: 'held:1', ownId: true, text: 'second', at: T + 3 }, T + 3);
  assert.deepEqual(vm.head(s).held, []);
  const it = users(s).pop();
  assert.equal(it.text, 'second');
  assert.equal(it.messageId, undefined, 'rewinding looks it up as a live message');
  let c = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  c = vm.reduceAll([{ type: 'userMessage', text: 'a', at: T, messageId: 'm1' }, { type: 'userMessage', text: 'a', at: T + 1, messageId: 'm1' }], c, T + 1);
  assert.equal(users(c).length, 2);
});

function setup(conversation) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

function holding(engine = 'claude', over = {}) {
  const c = createFakeConversation({ turns: [] });
  c.engine = engine;
  const held = ['u1', 'u2'];
  const calls = [];
  Object.assign(c, {
    calls,
    queued: async () => [],
    queueActions: () => ({ takeBack: true, sendNow: true }),
    takeBack: async (id) => { calls.push(['takeBack', id]); const i = held.indexOf(id); if (i < 0) return false; held.splice(i, 1); c.emit({ type: 'userMessageWithdrawn', messageId: id, reason: 'takenBack' }); return true; },
    sendNow: async (id) => { calls.push(['sendNow', id]); return id === 'u2'; },
  }, over);
  return c;
}
const lastHead = (panel) => panel.posted.filter((m) => m.head).pop().head;

test('the panel offers the buttons by the queue events and takes them to the agent; Edit gives back the words as sent', async () => {
  const conversation = holding();
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    const long = `second ${'x'.repeat(5000)}`;
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'u1', text: long, at: 2, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'u2', text: 'third', at: 3, held: true });
    conversation.emit({ type: 'queue', messageIds: ['u1', 'u2'] });
    await settle(40);
    assert.deepEqual(lastHead(panel).heldActions, { ids: ['u1', 'u2'], sendNow: true });
    assert.deepEqual(lastHead(panel).held.map((x) => x.messageId), ['u1', 'u2']);
    panel.fromPage({ type: 'heldAction', action: 'edit', id: 'u1' });
    await settle(40);
    assert.deepEqual(conversation.calls, [['takeBack', 'u1']]);
    const { type, refs, draft, putBack } = posted(panel, 'compose').pop();
    assert.deepEqual({ type, refs, draft, putBack }, { type: 'compose', refs: [], draft: long, putBack: true },
      'Edit puts all its words into the message box, before what it holds, as Claude Code\'s panel puts them back');
    assert.equal(posted(panel, 'heldSettled').pop().id, 'u1');
    assert.deepEqual(lastHead(panel).held.map((x) => x.messageId), ['u2'], 'the row goes with the agent\'s withdrawal');
    panel.fromPage({ type: 'heldAction', action: 'remove', id: 'u9' });
    await settle(40);
    assert.equal(posted(panel, 'note').pop().text, 'Claude Code has already started on that message.', 'too late to take it back');
    panel.fromPage({ type: 'heldAction', action: 'send', id: 'u2' });
    await settle(40);
    assert.deepEqual(conversation.calls.filter((c) => c[0] === 'sendNow'), [['sendNow', 'u2']], 'Claude Code sends them all at once: Send now asks it to, on the only one');
    panel.fromPage({ type: 'heldAction', action: 'sendAll', id: 'u2' });
    await settle(40);
    assert.deepEqual(conversation.calls.filter((c) => c[0] === 'sendNow'), [['sendNow', 'u2'], ['sendNow', 'u2']], 'and Send all now');
    const notes = posted(panel, 'note').length;
    panel.fromPage({ type: 'heldAction', action: 'nap', id: 'u2' });
    await settle(40);
    assert.equal(posted(panel, 'note').length, notes, 'another action does nothing');
    conversation.emit({ type: 'userMessage', messageId: 'u2', text: 'third', at: 9 });
    await settle(40);
    const h = lastHead(panel);
    assert.deepEqual(h.held, []);
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && it.messageId === 'u2').length, 1, 'taken up, it is one item of the log');
  } finally { chat.dispose(); }
});

test('Edit puts a Claude Code queued message\'s words back as Claude Code\'s panel does: they go first, what the box held on the next line', () => {
  const C = require('../../media/composer.js');
  assert.equal(C.putBack('', 'Rename the parser.'), 'Rename the parser.');
  assert.equal(C.putBack('  \n', 'Rename the parser.'), 'Rename the parser.', 'a box of spaces is empty');
  assert.equal(C.putBack(' Rename the parser. ', 'Rename the parser.'), 'Rename the parser.', 'a box that holds the same words gets them once');
  assert.equal(C.putBack('A draft.', 'Rename the parser.'), 'Rename the parser.\nA draft.');
  assert.equal(C.putBack('A draft.\n', 'Rename the parser.'), 'Rename the parser.\nA draft.\n', 'what the box held stays as it was');
  assert.equal(C.appendDraft('A draft.', 'Rename the parser.'), 'A draft.\n\nRename the parser.', 'an OpenCode page\'s Edit still adds them after it');
});

test('on an OpenCode page Edit adds the words after what the box holds', async () => {
  const conversation = holding('opencode');
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'u1', ownId: true, text: 'first', at: 2, held: true });
    conversation.emit({ type: 'queue', messageIds: ['u1'] });
    await settle(40);
    panel.fromPage({ type: 'heldAction', action: 'edit', id: 'u1' });
    await settle(40);
    const { draft, putBack } = posted(panel, 'compose').pop();
    assert.deepEqual({ draft, putBack }, { draft: 'first', putBack: undefined });
  } finally { chat.dispose(); }
});

test('where the agent sends one held message alone (OpenCode\'s sendOne), Send now takes that one to it and Send all now all of them; the page is told it can', async () => {
  const conversation = holding('opencode', {
    queueActions: () => ({ takeBack: true, sendNow: true, sendOne: true }),
    sendOne: async (id) => { conversation.calls.push(['sendOne', id]); return true; },
  });
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    for (const [id, at] of [['h1', 2], ['h2', 3], ['h3', 4]]) conversation.emit({ type: 'userMessage', messageId: id, ownId: true, text: `words ${id}`, at, held: true });
    conversation.emit({ type: 'queue', messageIds: ['h1', 'h2', 'h3'] });
    await settle(40);
    assert.deepEqual(lastHead(panel).heldActions, { ids: ['h1', 'h2', 'h3'], sendNow: true, sendOne: true });
    panel.fromPage({ type: 'heldAction', action: 'send', id: 'h2' });
    await settle(40);
    panel.fromPage({ type: 'heldAction', action: 'sendAll', id: 'h3' });
    await settle(40);
    assert.deepEqual(conversation.calls, [['sendOne', 'h2'], ['sendNow', 'h3']]);
    assert.deepEqual(posted(panel, 'heldSettled').map((m) => m.id), ['h2', 'h3']);
    assert.equal(posted(panel, 'note').length, 1, 'the stand-in\'s sendNow goes only for u2: Send all now on h3 is said not to have gone');
    assert.equal(posted(panel, 'note').pop().text, 'OpenCode could not send them now.');
  } finally { chat.dispose(); }
});

test('the words of your held messages the agent drops go back to the page together; a supervisor\'s do not', async () => {
  const conversation = holding('opencode');
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    const sup = 'Sent by the supervisor "Night desk" (agenttower-chat:7f00aa) for the user:\nLook at the failing test.';
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'h1', ownId: true, text: 'mine', at: 2, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'h2', ownId: true, text: sup, at: 3, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'h3', ownId: true, text: 'and mine', at: 4, held: true });
    await settle(40);
    conversation.emit({ type: 'userMessageWithdrawn', messageId: 'h1', reason: 'discarded' });
    conversation.emit({ type: 'userMessageWithdrawn', messageId: 'h2', reason: 'discarded' });
    await settle(5);
    conversation.emit({ type: 'userMessageWithdrawn', messageId: 'h3', reason: 'discarded' });
    await settle(100);
    assert.deepEqual(posted(panel, 'unsent').map(({ texts, queued }) => ({ texts, queued })), [{ texts: ['mine', 'and mine'], queued: true }], 'in one message');
    assert.equal(posted(panel, 'compose').length, 0, 'not into a box that holds a draft');
    assert.deepEqual(lastHead(panel).held, []);
    panel.fromPage({ type: 'heldAction', action: 'remove', id: 'h9' });
    await settle(40);
    assert.equal(posted(panel, 'note').pop().text, 'OpenCode has already started on that message.', 'in the agent\'s name');
  } finally { chat.dispose(); }
});

/* What Agent Tower passes on to a conversation in the words it uses (src/supervisors/relay.js handoffText, its notices'
   first line); the titles and keys are made up. */
const HANDOFF = 'Handoff from "Build helper" (opencode:ses_fake0000000001), passed on by Agent Tower. It is not a message from the user: '
  + 'that conversation thinks what follows belongs elsewhere and hands it to you. What it wrote:\nShip the docs.';
const NOTICE = 'Agent Tower notice, not a message from the user:\n"Plan review" has a question for the user in its plan.';

test('a held hand-off or notice is not words the user typed: it offers no Edit, Edit takes nothing back, and dropped it does not go back to the page', async () => {
  let s = running('opencode');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'h1', text: HANDOFF, at: T + 1, held: true });
  s = vm.reduce(s, { type: 'userMessage', messageId: 'h2', text: NOTICE, at: T + 2, held: true });
  s = vm.reduce(s, { type: 'userMessage', messageId: 'h3', text: 'mine', at: T + 3, held: true });
  assert.deepEqual(vm.head(s).held.map((x) => [x.messageId, x.typed, !!x.sender, !!x.notice]), [['h1', false, true, false], ['h2', false, false, true], ['h3', true, false, false]],
    'drawn as the hand-off and the notice they are, and neither typed');
  assert.deepEqual(['h1', 'h2', 'h3'].map((id) => vm.withdrawnOf(s, { messageId: id, reason: 'discarded' }).typed), [false, false, true]);
  const conversation = holding('opencode', { takeBack: async (id) => { conversation.calls.push(['takeBack', id]); return true; } });
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'h1', ownId: true, text: HANDOFF, at: 2, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'h2', ownId: true, text: NOTICE, at: 3, held: true });
    conversation.emit({ type: 'queue', messageIds: ['h1', 'h2'] });
    await settle(40);
    panel.fromPage({ type: 'heldAction', action: 'edit', id: 'h1' });
    await settle(40);
    assert.deepEqual(conversation.calls, [], 'Edit on the hand-off asks the agent for nothing');
    assert.equal(posted(panel, 'compose').length, 0, 'and puts none of its words in the message box');
    assert.equal(posted(panel, 'heldSettled').pop().id, 'h1', 'the page hears the button is answered');
    conversation.emit({ type: 'userMessage', messageId: 'h3', ownId: true, text: 'mine', at: 4, held: true });
    await settle(40);
    for (const id of ['h1', 'h2', 'h3']) conversation.emit({ type: 'userMessageWithdrawn', messageId: id, reason: 'discarded' });
    await settle(100);
    assert.deepEqual(posted(panel, 'unsent').map(({ texts }) => texts), [['mine']], 'only the user\'s own words go back to the page');
  } finally { chat.dispose(); }
});

test('a message whose program did not start goes back to the page as not sent, its row with it', async () => {
  /* Its send() waits for the program, which never starts. */
  const conversation = holding('claude', { send: () => new Promise(() => {}) });
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    panel.fromPage({ type: 'send', text: 'hello there' });
    await settle(40);
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && !it.hidden).length, 1, 'shown as it is sent');
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessageWithdrawn', messageId: 'u-never', reason: 'unsent' });
    conversation.emit({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'notStarted', message: 'Claude Code could not start.' } });
    await settle(100);
    assert.deepEqual(posted(panel, 'unsent').map(({ texts, queued }) => ({ texts, queued })), [{ texts: ['hello there'], queued: false }]);
    assert.equal(chat.state.items.filter((it) => it.kind === 'user' && !it.hidden).length, 0, 'its row goes');
  } finally { chat.dispose(); }
});

test('the held messages stay when the view is built again from the history', async () => {
  const conversation = holding();
  const { chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'u1', text: 'second', at: 2, held: true });
    conversation.emit({ type: 'queue', messageIds: ['u1'] });
    await settle(40);
    chat.replaceHistory([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'first', at: 1, messageId: 'u0' }]);
    assert.deepEqual(chat.state.held.map((x) => x.messageId), ['u1']);
    assert.deepEqual(chat.state.heldActions, { ids: ['u1'], sendNow: true });
    conversation.emit({ type: 'userMessage', messageId: 'u1', text: 'second', at: 5 });
    await settle(40);
    assert.deepEqual(chat.state.held, []);
    assert.deepEqual(chat.state.items.filter((it) => it.kind === 'user').map((it) => it.text), ['first', 'second']);
  } finally { chat.dispose(); }
});

test('a held row the page drew that the history it is drawn again from withdraws as not sent goes, its words back to the page once', async () => {
  const conversation = holding('opencode');
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    const sup = 'Sent by the supervisor "Night desk" (agenttower-chat:7f00aa) for the user:\nLook at the failing test.';
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'h1', ownId: true, text: 'mine', at: 2, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'h2', ownId: true, text: sup, at: 3, held: true });
    conversation.emit({ type: 'userMessage', messageId: 'h3', ownId: true, text: 'still queued', at: 4, held: true });
    await settle(40);
    /* A host that took the conversation over withdrew the first two before this page reached it again. */
    const history = [{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'first', at: 1, messageId: 'u0' },
      { type: 'userMessageWithdrawn', messageId: 'h1', reason: 'unsent' }, { type: 'userMessageWithdrawn', messageId: 'h2', reason: 'unsent' }];
    chat.replaceHistory(history);
    await settle(100);
    assert.deepEqual(chat.state.held.map((x) => x.messageId), ['h3'], 'the withdrawn rows go, the other stays');
    assert.deepEqual(posted(panel, 'unsent').map(({ texts, queued }) => ({ texts, queued })), [{ texts: ['mine'], queued: true }], 'your words go back, a supervisor\'s do not');
    chat.replaceHistory(history);
    await settle(100);
    assert.equal(posted(panel, 'unsent').length, 1, 'drawn again from the same history, nothing goes back twice');
  } finally { chat.dispose(); }
});

test('a conversation that takes nothing back offers no buttons and takes none to it', async () => {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const { panel, chat } = setup(conversation);
  try {
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'queue', messageIds: ['u1'] });
    panel.fromPage({ type: 'heldAction', action: 'remove', id: 'u1' });
    await settle(40);
    assert.deepEqual(chat.state.heldActions, { ids: ['u1'], sendNow: false });
    assert.equal(posted(panel, 'heldSettled').length, 0);
  } finally { chat.dispose(); }
});

test('the page draws each held message as your message\'s box with Queued, and its buttons as Claude Code\'s own', () => {
  for (const words of ["'Remove from queue'", "'Edit'", "'Send all now'", "'Send now'", "'Answer first, then send.'", "`${one === 'this' ? 'Send now, only this message' : 'Send now'}. ${who} may stop what it’s doing.`",
    "`Send all now, in the order queued. ${who} may stop what it’s doing.`", "const who = AGENT === 'Claude Code' ? 'Claude' : AGENT;",
    "remove: 'Removing…', edit: 'Moving…', send: 'Sending…', sendAll: 'Sending…'", 'const row = queuedBox(it);',
    "if (busy) { row.dataset.busy = busy; state.textContent = HELD_BUSY[busy]; } else row.dataset.canChange = '';",
    "api.postMessage({ type: 'heldAction', action, id: it.messageId })", "if (it.typed) acts.append(act('edit', 'edit', 'Edit', 'Edit'));",
    "text = m.putBack ? C.putBack(text, m.draft) : C.appendDraft(text, m.draft);",
    "const PUT_BACK = Object.freeze({ moved: 'Message moved to the message box.', behindCard: 'Moved to the message box. Answer first, then edit it.' });",
    'if (window.ClaudeCardStates && bottom.hasAttribute(window.ClaudeCardStates.COVERED)) showNote(PUT_BACK.behindCard);', 'else sayToReader(PUT_BACK.moved);',
    "const one = can && (alone || changeable.length === 1) ? (changeable.length > 1 ? 'this' : 'only') : false;", 'const all = can && changeable.length > 1 && it === changeable[changeable.length - 1];',
    "const alone = sends && h.heldActions.sendOne === true;", "m.type === 'heldSettled'",
    'const rows = [...heldRows({ ...h, held }), ...queued.map((q) => ({ key: queuedRowKey(\'queued\', q, q.at ? stamp(q.at) : \'\'), said: true, draw: () => queuedBox(q) }))];',
    "said.forEach((row, i) => { if (saidBelow(row.dataset.busy || '', i < said.length - 1 ? said[i + 1].dataset.busy || '' : null)) row.dataset.saidBelow = ''; else delete row.dataset.saidBelow; });",
    "for (const id of action === 'sendAll' ? heldSendable.filter((x) => !heldBusy.has(x)) : [it.messageId]) heldBusy.set(id, action);",
    'heldSendable = changeable.map((it) => it.messageId);',
    "if (all) for (const [other, busy] of [...heldBusy]) if (busy === 'sendAll') was = heldBusy.delete(other) || was;",
    "showNote(many ? `Your ${what} weren’t sent. They’re back in the message box.` : `Your ${what} wasn’t sent. It’s back in the message box.`);",
    "showNote(many ? `These ${what} weren’t sent. Press Up in the empty message box to bring them back.` : `This ${what} wasn’t sent. Press Up in the empty message box to bring it back.`);",
    ".map((u) => String(u.item.text || '')).concat(unsentTexts).filter((t) => t.trim()).slice(-200);"]) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.ok(!/claudeQueue/.test(PAGE), 'no queue of its own for Claude Code\'s program');
  assert.match(CSS, /\.queued-msg:hover \.queued-actions, \.queued-actions:focus-within \{\n\s*opacity: 1;/);
  assert.match(CSS, /\.queued-msg\[data-said-below\] \.queued-state, \.queued-msg\[data-can-change\]:hover \.queued-state/);
  assert.match(CSS, /#queued \.msg\.user\.queued-msg \.user-box \{[^}]*border-top: 1px dashed var\(--muted\);[^}]*border-bottom: 1px dashed var\(--muted\);/);
  assert.match(CSS, /\.queued-act\[data-action="remove"\]:hover[^{]*\{\n\s*color: var\(--vscode-errorForeground\);/);
  assert.match(CSS, /\.queued-act \{[^}]*width: 24px;[^}]*height: 24px;/);
});

test('Queued, and Sending… after Send all now, are said once, under the last of the rows that say it; Removing… and Moving… on their own row', () => {
  const m = /\n {2}const saidBelow = (\(busy, below\) => [^\n]+);\n/.exec(PAGE);
  assert.ok(m, 'chat.js has saidBelow');
  const saidBelow = require('vm').runInNewContext(m[1]);
  /* The words of rows whose buttons say `busy`, top to bottom, as showQueue leaves them: each row's word, or '' where
     it leaves it to the row under it. */
  const words = (busy) => busy.map((b, i) => (saidBelow(b, i < busy.length - 1 ? busy[i + 1] : null) ? '' : b || 'Queued'));
  assert.deepEqual(words(['', '', '']), ['', '', 'Queued']);
  assert.deepEqual(words(['sendAll', 'sendAll', 'sendAll']), ['', '', 'sendAll'], 'Send all now pressed: Sending… once, under the last');
  assert.deepEqual(words(['', 'send', '']), ['Queued', 'send', 'Queued'], 'Send now pressed on one: Sending… on that one');
  assert.deepEqual(words(['', 'remove', '']), ['Queued', 'remove', 'Queued']);
  assert.deepEqual(words(['remove', '', '']), ['remove', '', 'Queued'], 'a row being removed says so, with rows that wait under it');
  assert.deepEqual(words(['edit', 'edit']), ['edit', 'edit']);
  assert.deepEqual(words(['send']), ['send']);
});

test('on a page in the Claude Code panel\'s look the queue is the log\'s last row, each message in it your message\'s box with Queued', () => {
  assert.ok(!PAGE.includes('QUEUE_IN_LOG'), 'by the look of the page, not by its agent');
  for (const words of ['if (log.lastElementChild !== queuedEl || queuedEl.previousElementSibling !== statusEl) log.append(statusEl, queuedEl);',
    "if (LOOK === 'codex') {\n      if (queuedEl.parentNode !== dock) dock.insertBefore(queuedEl, noteEl);\n      if (log.lastElementChild !== statusEl) log.append(statusEl);\n      return;\n    }",
    'if (agentQueueNow) { keepQueuedLast(); return; }',
    "if (item.kind !== 'figures') (resetting ? staged : log).appendChild(entry.el);\n        if (!resetting) { keepQueuedLast(); packSoon(); }",
    '        log.replaceChildren();\n        if (loadBar && !loadBar.hidden) log.prepend(loadBar);\n        keepQueuedLast();', 'draw: () => queuedBox(q)',
    "const row = el('div', `msg user queued-msg${q.supervisor ? ' supervisor' : q.sender ? ' peer' : ''}`);", "const by = el('div', 'relay-by queued-from', w.full);", "row.append(el('span', 'queued-state', 'Queued'));",
    "queuedFold(row, box, clip, q.messageId || q.id);\n      box.append(el('span', 'queued-state', 'Queued'));",
    "clip.append(meta, el('div', 'bubble', cards.length && !String(q.text || '').trim() ? '' : C.queuedText(q)));", "time.textContent = q.at ? stamp(q.at) : '';"]) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.match(CSS, /#log > #queued \.msg\.user\.queued-msg \{\n\s*margin: 16px 0 8px;/, 'spaced as your messages are');
  assert.match(CSS, /#welcome\.log-has-rows \{\n\s*display: none;/, 'the empty page loses its mark and hint once the log has a row');
  for (const words of ['for (let n = log.firstElementChild; n && !rows; n = n.nextElementSibling) rows = n !== statusEl && !(n === queuedEl && blank(n));',
    "const blank = (e) => ![...e.childNodes].some((c) => c.nodeType === 1 || (c.nodeType === 3 && c.data.length > 0));",
    'rowsWatch.observe(log, { childList: true });', 'if (queuedEl) rowsWatch.observe(queuedEl, { childList: true });']) {
    assert.ok(PAGE.includes(words), `the working line and the empty queue leave the empty page its mark and hint: ${words}`);
  }
  assert.match(CSS, /#log > #queued \.msg\.user\.peer\.queued-msg \.user-box \{\n\s*position: relative;\n\s*width: auto;\n\s*padding-right: 64px;\n\s*border: 1px dashed var\(--muted\);/,
    "another conversation's in its own look with the queue's dashed edge");
});

test('on every agent\'s page the working line is in the log, after its rows', () => {
  assert.ok(PAGE.includes("statusEl.setAttribute('aria-live', 'off');\n  keepQueuedLast();"), 'moved there once the page starts, and quiet to a screen reader as it ticks');
  assert.ok(PAGE.includes('    sized.observe(statusEl);'), 'a log at its end stays there as the line shows, hides or wraps');
  assert.ok(PAGE.includes('if (stick && endTop >= 0 && log.scrollTop > endTop) { scheduleEnd(); return; }'),
    'nor does the browser moving it down as the line hides and a request comes in make it leave its end');
  assert.match(CSS, /\nbody #log > #status \{\n\s*min-height: 24px;\n\s*margin: 4px 0 0;\n\}/, "at the column's left edge, a row's height, on every agent's page");
});
