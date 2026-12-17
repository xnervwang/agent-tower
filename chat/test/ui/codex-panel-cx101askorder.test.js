// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page shows one request at a time, as Codex's own page does (codex-timeline.js settleForms):
 *  - of a turn, a question of Codex's own (request_user_input) comes before an approval, and an approval before an
 *    MCP server's form; of each the latest;
 *  - the others wait their turn out of the page: an approval hidden in its place in the log, a question's card hidden
 *    back in its place in the log rather than in the dock where chat.js puts it, so that no key answers one that is
 *    not shown;
 *  - once the one shown is answered the next comes; one answered while it waited its turn is left as chat.js leaves
 *    it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon } = require('./codex-fake-page');

const parentOf = (n) => Object.defineProperty(n, 'parentElement', { get() { return this.parent; } });
const start = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const ASK_SCHEMA = { type: 'object', properties: { fmt: { type: 'string', title: 'Format', oneOf: [{ const: 'iso', title: 'ISO' }, { const: 'us', title: 'US' }] } } };
const ask = (requestId, at) => ({ type: 'question', requestId, message: `${requestId}: Which format?`, schema: ASK_SCHEMA, source: 'requestUserInput', blocking: true, at });
const approval = (requestId, at) => ({ type: 'permission', requestId, request: { tool: 'Bash', command: `echo ${requestId}`, title: 'Run this command?' }, at });
const form = (requestId, server, at) => ({ type: 'question', requestId, server, message: 'Which page should I open?',
  schema: { type: 'object', required: ['page'], properties: { page: { type: 'string', title: 'Page' } } }, at });
const askDone = (requestId) => ({ type: 'questionSettled', requestId, action: 'accept', answer: { fmt: 'iso' }, at: 50 });
const approvalDone = (requestId) => ({ type: 'permissionSettled', requestId, decision: 'allowOnce', at: 50 });
const formDone = (requestId) => ({ type: 'questionSettled', requestId, action: 'decline', at: 50 });
/* The request items of `events`, in turn `t`. */
const itemsOf = (events) => vm.reduceAll([{ type: 'userMessage', text: 'Go.', at: 1 }, { type: 'turnStart', turnId: 't', at: 1 }, ...events], start(), 1000).items
  .filter((it) => it.kind === 'question' || it.kind === 'permission');

/* A Codex page with its requests where chat.js leaves them: an approval's card in the log; a question of Codex's
   own docked under Work locally, over the box, while it waits (chat.js dockAsk, with a hidden askSlot keeping its
   place in the log), and moved back to that place once answered; the card of an MCP server's form in the log.
   codex-timeline.js's paintItem runs after chat.js fills each one. */
function page() {
  const log = el('main');
  log.id = 'log';
  const dock = el('div');
  dock.id = 'dock';
  /* Both on the page (isConnected). */
  log.root = true;
  dock.root = true;
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; dock.children.splice(dock.children.indexOf(ref), 0, k); };
  const where = el('div', 'cx-where');
  const box = el('form');
  box.id = 'composer';
  dock.append(where, box);
  const entries = [];
  const keys = [];
  const posted = [];
  const saved = global.window;
  global.window = { addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); } };
  let pg;
  try {
    pg = CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, api: { postMessage: (m) => posted.push(m) }, dock: () => dock });
  } finally {
    if (saved === undefined) delete global.window; else global.window = saved;
  }
  /* chat.js dockAsk. */
  const dockAsk = (entry, on) => {
    if (on) {
      entry.el.classList.add('docked');
      if (entry.el.parent === dock) return;
      if (!entry.askSlot) { entry.askSlot = el('div', 'q-slot'); entry.askSlot.hidden = true; }
      if (entry.el.parent) { entry.el.before(entry.askSlot); entry.el.remove(); }
      dock.insertBefore(entry.el, where);
      return;
    }
    if (entry.el.parent !== dock) return;
    entry.el.classList.remove('docked', 'q-folded');
    if (entry.askSlot && entry.askSlot.parent) { entry.askSlot.before(entry.el); entry.askSlot.remove(); } else entry.el.remove();
  };
  const declined = [];
  const add = (item) => {
    const entry = { el: parentOf(el('div', item.kind === 'permission' ? 'permission' : 'question')), heading: el('div', 'perm-title'), item };
    if (item.kind === 'permission') {
      const yes = el('button', 'perm-btn', 'Yes');
      yes.dataset.decision = 'allowOnce';
      const no = el('button', 'perm-btn', 'No');
      no.dataset.decision = 'decline';
      no.addEventListener('click', () => declined.push(entry.item.requestId));
      entry.decide = [yes, no];
      entry.el.append(entry.heading, yes, no);
    } else {
      Object.assign(entry, { form: el('form', 'q-form'), actions: el('div', 'perm-actions'), submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel') });
      entry.el.append(entry.heading, entry.form, entry.actions);
      if (!item.server) entry.ccAsk = true;
    }
    log.append(el('div', 'row'), entry.el);
    entries.push(entry);
    return entry;
  };
  /* chat.js's fill of `entry` with `item`, then codex-timeline.js's paintItem. */
  const fill = (entry, item) => {
    entry.item = item;
    const decided = !!item.decision;
    if (item.kind === 'permission') {
      entry.el.className = `permission${decided ? ` settled tl decision-${item.decision}` : ''}`;
      entry.el.hidden = decided;
    } else {
      entry.el.className = `question${decided ? ` settled tl decision-${item.decision}` : ''}`;
      if (entry.ccAsk) { entry.el.classList.add('cc-ask'); dockAsk(entry, !decided); }
    }
    pg.paintItem(entry, item);
  };
  /* Fills each request with its state after `events`, making a card for one not yet on the page. */
  const show = (events) => {
    for (const it of itemsOf(events)) {
      const entry = entries.find((e) => e.item.requestId === it.requestId) || add(it);
      fill(entry, it);
    }
  };
  const byId = (id) => entries.find((e) => e.item.requestId === id);
  /* The requests the page shows: those in the dock, and those in the log that are neither hidden nor waiting
     their turn. */
  const shown = () => entries.filter((e) => !e.item.decision && !e.el.hidden && !e.el.classList.contains('cx-form-queued') && (e.el.parent === dock || e.el.parent === log))
    .map((e) => e.item.requestId);
  /* Sends Esc to the page's keydown listeners. */
  const escape = () => { const ev = { key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; for (const fn of keys) fn(ev); return ev; };
  return { log, dock, where, box, entries, show, fill, byId, shown, escape, posted, declined, keys };
}

test('a question of Codex\'s own and an approval waiting in one turn: the question alone, then the approval once it is answered', () => {
  for (const order of [['a1', 'p1'], ['p1', 'a1']]) {
    const p = page();
    const ev = order.map((id, i) => (id === 'a1' ? ask(id, 2 + i) : approval(id, 2 + i)));
    p.show(ev.slice(0, 1));
    assert.deepEqual(p.shown(), [order[0]], `${order[0]} alone: shown`);
    p.show(ev);
    assert.deepEqual(p.shown(), ['a1'], `${order.join(' then ')}: the question alone`);
    const q = p.byId('a1');
    const a = p.byId('p1');
    assert.equal(q.el.parent, p.dock, 'the question over the box');
    assert.deepEqual(p.dock.children, [q.el, p.where, p.box]);
    assert.ok(a.el.hidden && p.log.children.includes(a.el), 'the approval waits its turn in its place in the log, out of the page');
    p.show(ev);
    assert.deepEqual(p.shown(), ['a1'], 'drawn again, the same');
    p.show([...ev, askDone('a1')]);
    assert.deepEqual(p.shown(), ['p1'], 'the question answered: the approval');
    assert.ok(!a.el.hidden && p.log.children.includes(a.el));
    assert.deepEqual(p.dock.children, [p.where, p.box], 'no question over the box');
    p.show([...ev, askDone('a1'), approvalDone('p1')]);
    assert.deepEqual(p.shown(), [], 'both answered');
  }
});

test('two approvals waiting: the latest, then the other once the latest is answered', () => {
  const p = page();
  const ev = [approval('p1', 2), approval('p2', 3)];
  p.show(ev);
  assert.deepEqual(p.shown(), ['p2'], 'the latest');
  assert.ok(p.byId('p1').el.hidden);
  p.show([...ev, approvalDone('p2')]);
  assert.deepEqual(p.shown(), ['p1'], 'the latest answered: the other');
});

test('two questions of Codex\'s own waiting: the latest over the box, the other\'s card back in its place in the log until its turn', () => {
  const p = page();
  const ev = [ask('a1', 2), ask('a2', 3)];
  p.show(ev);
  const [q1, q2] = [p.byId('a1'), p.byId('a2')];
  assert.deepEqual(p.shown(), ['a2'], 'the latest');
  assert.deepEqual(p.dock.children, [q2.el, p.where, p.box], 'one question over the box');
  assert.ok(q1.el.hidden && q1.el.parent === p.log && !q1.el.classList.contains('docked'), 'the other out of the dock, hidden in the log');
  assert.equal(p.log.children[p.log.children.indexOf(q1.el) + 1], q1.askSlot, 'where it was asked');
  p.show(ev);
  assert.deepEqual(p.dock.children, [q2.el, p.where, p.box], 'drawn again, the same');
  p.show([...ev, askDone('a2')]);
  assert.deepEqual(p.shown(), ['a1'], 'the latest answered: the other');
  assert.deepEqual(p.dock.children, [q1.el, p.where, p.box], 'over Work locally, where chat.js docks it');
  assert.ok(!q1.el.hidden && q1.el.classList.contains('docked'));
  p.show([...ev, askDone('a2'), askDone('a1')]);
  assert.deepEqual(p.dock.children, [p.where, p.box], 'both answered: none over the box');
  assert.ok(!p.log.children.includes(q1.askSlot) && !p.log.children.includes(q2.askSlot), 'no place kept in the log');
});

test('a request answered while it waited its turn: left to chat.js', () => {
  /* An approval: chat.js hides it once answered. */
  const p = page();
  const ev = [approval('p1', 2), ask('a1', 3)];
  p.show(ev);
  assert.deepEqual(p.shown(), ['a1']);
  p.show([...ev, approvalDone('p1')]);
  assert.ok(p.byId('p1').el.hidden, 'answered, the approval leaves no card');
  assert.deepEqual(p.shown(), ['a1'], 'the question still over the box');
  p.show([...ev, approvalDone('p1'), askDone('a1')]);
  assert.deepEqual(p.shown(), []);
  /* A question: once answered, chat.js puts its card back in its place in the log. */
  const r = page();
  const ev2 = [ask('a1', 2), ask('a2', 3)];
  r.show(ev2);
  const q1 = r.byId('a1');
  r.show([...ev2, askDone('a1')]);
  assert.ok(!q1.el.hidden && q1.el.parent === r.log, 'answered, its card in the log');
  assert.ok(!r.log.children.includes(q1.askSlot), 'its kept place gone');
  assert.deepEqual(r.shown(), ['a2']);
});

test('an MCP server\'s form waits for both, then takes the box\'s place', () => {
  const p = page();
  const ev = [form('f1', 'docs', 2), approval('p1', 3), ask('a1', 4)];
  p.show(ev);
  assert.deepEqual(p.shown(), ['a1'], 'the question first');
  assert.ok(p.byId('f1').el.classList.contains('cx-form-queued'), 'the form waits its turn');
  p.show([...ev, askDone('a1')]);
  assert.deepEqual(p.shown(), ['p1'], 'then the approval');
  assert.ok(p.byId('f1').el.classList.contains('cx-form-queued'));
  p.show([...ev, askDone('a1'), approvalDone('p1')]);
  assert.deepEqual(p.shown(), ['f1'], 'then the form');
  assert.deepEqual(p.dock.children, [p.where, p.byId('f1').el, p.box], 'the form over the box');
});

test('an answered request stays shown until it is settled; a request that arrives meanwhile waits', () => {
  const p = page();
  p.show([approval('p1', 2)]);
  p.byId('p1').sent = true;
  p.show([approval('p1', 2), ask('a1', 3)]);
  assert.deepEqual(p.shown(), ['p1'], 'the approval answered, its answer not in yet: still shown');
  assert.ok(p.byId('a1').el.hidden && p.byId('a1').el.parent === p.log, 'the question waits');
  p.show([approval('p1', 2), ask('a1', 3), approvalDone('p1')]);
  assert.deepEqual(p.shown(), ['a1']);
});

test('Esc goes to the request shown, not to a form waiting its turn', () => {
  const p = page();
  p.show([approval('p1', 2), form('f1', 'docs', 3)]);
  assert.deepEqual(p.shown(), ['p1']);
  assert.ok(p.byId('f1').el.classList.contains('cx-form-queued'));
  assert.ok(p.keys.length > 0, 'the page listens for keys');
  const ev = p.escape();
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(p.declined, ['p1'], 'Esc declines the approval shown');
  assert.deepEqual(p.posted.filter((m) => m.type === 'question'), [], 'and does not cancel the form');
});
