// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's send button and message box as Codex's own panel has them (media/codex-cmds.js): no hover on either,
 * the button named Send, Queue or Steer while a turn runs, Resume after a turn that was interrupted or failed in a way
 * Codex retries, and, in Persistent mode, Sleeping with how long it slept and the effort the turn started with. While a
 * turn runs, the row under the box shows the stop button with the box empty and the send button in its place once words
 * or files are in the box (media/chat.js paintSend). A click on the send button leaves the keyboard in the message box
 * (keepBoxFocus).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const page = require('../../media/codex-cmds');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const fakeDoc = {
  createElementNS: (ns, tag) => ({ ns, tag, style: {}, attrs: {}, kids: [], setAttribute(k, v) { this.attrs[k] = v; }, append(n) { this.kids.push(n); } }),
};
/* The page's #send: the arrow mark inside, and the `empty` class paintSend sets while nothing is typed. */
function fakeButton() {
  const attrs = new Map();
  const classes = new Set(['empty']);
  const arrow = { tag: 'i', style: {} };
  return {
    ownerDocument: fakeDoc, title: 'Send (Enter)', style: {}, children: [arrow], arrow,
    classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k),
    append(n) { this.children.push(n); },
  };
}
const interrupted = { item: { kind: 'figures', turn: 't1', reason: 'aborted' } };
const ended = { item: { kind: 'figures', turn: 't1', reason: 'endTurn' } };

/* The part with a page around it whose state the test sets: s.busy, s.effort, s.entries, s.goal. */
function setup(over = {}) {
  const posted = [];
  const listeners = {};
  const s = { busy: false, effort: 'high', entries: [], goal: null, now: 0, ...over };
  const form = { addEventListener: (k, fn) => { listeners[k] = fn; }, contains: () => false };
  const input = { title: 'Enter to send, Shift+Enter for a new line; / for commands; @ for workspace files', placeholder: 'Ask Codex', value: '' };
  const btn = fakeButton();
  let cc;
  const repaint = () => cc.placeholder(input, btn, false);
  cc = page.create({ api: { postMessage: (m) => posted.push(m) }, form, input, busy: () => s.busy, effort: () => s.effort,
    entries: () => s.entries, now: () => s.now, repaint, goal: () => s.goal });
  repaint();
  return { cc, s, btn, input, posted, listeners, repaint };
}

test('the message box and the send button of a Codex page have no hover, as on Codex\'s panel', () => {
  const { btn, input } = setup();
  assert.equal(input.title, '', 'the box');
  assert.equal(btn.title, '', 'the button');
  assert.equal(btn.getAttribute('aria-label'), 'Send');
  /* chat.js writes the hover of the three agents' box first, and the Codex part takes it off after. */
  assert.ok(PAGE.indexOf("input.title = [sendKey, ...more].join('; ');") < PAGE.indexOf('if (CC) CC.placeholder(input, sendBtn, mac);'));
});

test('the send button is Send, and Queue or Steer by the follow-up behavior while a turn runs', () => {
  assert.equal(page.sendWord({}), 'Send');
  assert.equal(page.sendWord({ busy: true }), 'Queue', 'queue is the setting\'s default');
  assert.equal(page.sendWord({ busy: true, followUp: 'steer' }), 'Steer');
  assert.equal(page.sendWord({ busy: true, followUp: 'queue', resume: true }), 'Queue');
  const { cc, s, btn, repaint } = setup();
  s.busy = true;
  btn.classList.toggle('empty', false);
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Queue');
  cc.onMessage({ type: 'codexEnter', behavior: 'enter', followUp: 'steer' });
  assert.equal(btn.getAttribute('aria-label'), 'Steer', 'the host sends the follow-up behavior with the Enter behavior');
  cc.onMessage({ type: 'codexEnter', behavior: 'enter' });
  assert.equal(btn.getAttribute('aria-label'), 'Queue');
  s.busy = false;
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send');
});

test('Resume follows an interrupted turn, or one failed for a reason Codex retries, with the box empty and no goal', () => {
  assert.equal(page.resumableEnd({ kind: 'figures', reason: 'aborted' }), true);
  assert.equal(page.resumableEnd({ kind: 'figures', reason: 'error', resumable: true }), true);
  assert.equal(page.resumableEnd({ kind: 'figures', reason: 'error' }), false, 'a failure Codex does not retry');
  assert.equal(page.resumableEnd({ kind: 'figures', reason: 'endTurn' }), false);
  assert.equal(page.resumableEnd(null), false);
  assert.equal(page.lastTurnEnd([interrupted, { item: { kind: 'notice', text: 'Stopped.' } }]), interrupted.item);
  assert.equal(page.lastTurnEnd([interrupted, ended]), ended.item, 'the latest turn');
  assert.equal(page.lastTurnEnd([{ item: { kind: 'user' } }]), null);
  assert.deepEqual([true, { status: 'active' }, { status: 'paused' }, { status: 'complete' }, null].map(page.goalSet), [true, true, true, false, false]);

  const { cc, s, btn, repaint } = setup({ entries: [interrupted] });
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'not before the host says the conversation can resume');
  cc.onMessage({ type: 'codexResumeOffer', on: true });
  assert.equal(btn.getAttribute('aria-label'), 'Resume');
  const mark = btn.children[1];
  assert.equal(mark.tag, 'svg');
  assert.equal(mark.kids[0].attrs.d, page.RESUME_PATH, 'the play mark of Codex\'s panel');
  assert.deepEqual([btn.arrow.style.display, mark.style.display, btn.style.opacity], ['none', '', '1'], 'in place of the arrow, and lit');
  btn.classList.toggle('empty', false);
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'with something typed');
  assert.deepEqual([btn.arrow.style.display, mark.style.display, btn.style.opacity], ['', 'none', '']);
  btn.classList.toggle('empty', true);
  s.goal = { status: 'paused' };
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'with a goal');
  s.goal = true;
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'in goal mode');
  s.goal = null;
  s.entries = [{ item: { kind: 'figures', reason: 'error' } }];
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send');
  s.entries = [{ item: { kind: 'figures', reason: 'error', resumable: true } }];
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Resume');
  s.entries = [interrupted, ended];
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'after a turn that ended as it should');
  cc.onMessage({ type: 'codexResumeOffer', on: false });
  s.entries = [interrupted];
  repaint();
  assert.equal(btn.getAttribute('aria-label'), 'Send', 'the host took the offer back');
});

test('a click on Resume asks the host to resume once, and the button is busy until the turn starts', () => {
  const { cc, s, btn, posted, listeners, repaint } = setup({ entries: [interrupted] });
  cc.onMessage({ type: 'codexResumeOffer', on: true });
  listeners.submit();
  listeners.submit();
  assert.deepEqual(posted.filter((m) => m.type === 'codexResume'), [{ type: 'codexResume' }], 'once');
  assert.equal(btn.getAttribute('aria-busy'), 'true');
  assert.equal(btn.getAttribute('aria-label'), 'Resume');
  s.busy = true;
  repaint();
  assert.equal(btn.getAttribute('aria-busy'), null, 'the resumed turn runs');
  s.busy = false;
  s.entries = [interrupted, { item: { kind: 'figures', reason: 'aborted' } }];
  repaint();
  listeners.submit();
  cc.onMessage({ type: 'codexResumeEnd' });
  assert.equal(btn.getAttribute('aria-busy'), null, 'the host said the resume is over');
  listeners.submit();
  assert.equal(posted.filter((m) => m.type === 'codexResume').length, 3);
  cc.onMessage({ type: 'codexResumeEnd' });
  btn.classList.toggle('empty', false);
  listeners.submit();
  assert.equal(posted.filter((m) => m.type === 'codexResume').length, 3, 'a message to send goes as chat.js sends it');
});

test('the page drawing the send button again names it again', () => {
  const watched = [];
  const was = global.MutationObserver;
  global.MutationObserver = class { constructor(fn) { this.fn = fn; } observe(node, opts) { watched.push({ fn: this.fn, node, opts }); } };
  try {
    const { cc, s, btn } = setup({ entries: [interrupted] });
    cc.onMessage({ type: 'codexResumeOffer', on: true });
    assert.equal(watched.length, 1);
    assert.equal(watched[0].node, btn);
    assert.deepEqual(watched[0].opts.attributeFilter, ['class', 'hidden', 'data-cx-reading'], 'and for whether a first message is held back');
    btn.classList.toggle('empty', false);
    watched[0].fn();
    assert.equal(btn.getAttribute('aria-label'), 'Send');
    s.busy = true;
    watched[0].fn();
    assert.equal(btn.getAttribute('aria-label'), 'Queue');
  } finally {
    global.MutationObserver = was;
  }
});

test('chat.js gives the Codex part the goal mode and the conversation\'s goal', () => {
  assert.match(PAGE, /repaint: \(\) => placeholder\(\), goal: \(\) => goalMode \|\| \(agentMap && agentMap\.goal\) \|\| null \}\) : null;/);
});

test('Sleeping says the time slept when the sleep has no length, and spans as Codex writes them', () => {
  assert.equal(page.sleepWords({ at: 1000, durationMs: 0 }, 5000), 'Sleeping 4s');
  assert.equal(page.sleepWords({ at: 1000, durationMs: 0 }, 5999), 'Sleeping 4s', 'whole seconds, rounded down');
  assert.equal(page.sleepWords({ at: 0, durationMs: 0 }, 5000), 'Sleeping', 'its start not known');
  assert.equal(page.sleepWords({ at: 0, durationMs: 30000 }, 5000), 'Sleeping');
  assert.equal(page.sleepWords({ at: 1000, durationMs: 300000 }, 1700), 'Sleeping 5m', 'the time left, rounded up');
  assert.equal(page.sleepWords({ at: 1000, durationMs: 300000 }, 2000 + 5000), 'Sleeping 4m 54s');
  assert.equal(page.sleepWords({ at: 1000, durationMs: 300000 }, 400000), 'Sleeping 0s');
  assert.deepEqual([0, 999, 59999, 60000, 65000, 3600000, 3661000, 3720000, 90000000].map(page.spanWords),
    ['0s', '0s', '59s', '1m', '1m 5s', '1h', '1h 1m 1s', '1h 2m', '1d 1h']);
});

test('a Persistent turn sleeps by the effort it started with, whatever effort is picked meanwhile', () => {
  const sleep = { item: { kind: 'tool', name: 'sleep', state: 'running', at: 1000, input: '{"durationMs":60000}' } };
  const { cc, s, input, repaint } = setup({ effort: 'persistent', now: 6000 });
  assert.equal(cc.status(), '');
  s.busy = true;
  s.entries = [sleep];
  repaint();
  assert.equal(cc.status(), 'Sleeping 55s');
  s.effort = 'high';
  assert.equal(cc.status(), 'Sleeping 55s', 'the effort picked during the turn is for the next one');
  input.placeholder = 'Codex is working…';
  repaint();
  assert.equal(input.placeholder, page.WAKE_PLACEHOLDER);
  s.busy = false;
  assert.equal(cc.status(), '');
  s.busy = true;
  assert.equal(cc.status(), '', 'the next turn started with high');
  s.busy = false;
  cc.status();
  s.effort = '';
  s.busy = true;
  cc.status();
  s.effort = 'persistent';
  assert.equal(cc.status(), 'Sleeping 55s', 'a turn whose effort was not known goes by the conversation\'s');
});

/* The text of the page's function `name`, from its line to the line that closes it at the same indent. */
function pageFn(name) {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at > 0, `the page has ${name}()`);
  return PAGE.slice(at + 1, PAGE.indexOf('\n  }\n', at) + 4);
}

test('while a Codex turn runs, words or files in the box put the send button in the stop button\'s place, as on Codex\'s own page', () => {
  const make = new Function('AGENT', 'running', 'input', 'attached', 'stopBtn', 'sendBtn', 'caps', 'composerSet', 'paintStopHintNow',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageFn('paintSend')}\nreturn paintSend;`);
  const classes = new Set(['empty']);
  const name = { label: '' };
  const stopBtn = { hidden: true };
  const sendBtn = { hidden: false, disabled: false, classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } },
    setAttribute: (k, v) => { if (k === 'aria-label') name.label = v; } };
  const input = { value: '' };
  const s = { busy: false, files: false };
  const composerSet = { followUp: 'queue' };
  const paint = make('Codex', () => s.busy, input, () => s.files, stopBtn, sendBtn, { queue: true }, composerSet, () => {});
  /* The row in each case: [stop shown, send shown, the send button's name]. */
  const row = () => { paint(); return [!stopBtn.hidden, !sendBtn.hidden, sendBtn.hidden ? '' : name.label]; };
  assert.deepEqual(row(), [false, true, 'Send'], 'no turn running, the box empty');
  input.value = 'Fix the totals';
  assert.deepEqual(row(), [false, true, 'Send'], 'no turn running, words typed');
  input.value = '';
  s.busy = true;
  assert.deepEqual(row(), [true, false, ''], 'a turn running, the box empty: the stop button alone');
  input.value = 'and then tell me what it printed';
  assert.deepEqual(row(), [false, true, 'Queue'], 'a turn running, words typed: Queue in the stop button\'s place');
  composerSet.followUp = 'steer';
  assert.deepEqual(row(), [false, true, 'Steer'], 'messages joining the turn: Steer alone');
  composerSet.followUp = 'queue';
  input.value = '   ';
  assert.deepEqual(row(), [true, false, ''], 'only spaces in the box: the stop button again');
  input.value = '';
  s.files = true;
  assert.deepEqual(row(), [false, true, 'Queue'], 'only a file in the box: Queue in the stop button\'s place');
  s.files = false;
  s.busy = false;
  assert.deepEqual(row(), [false, true, 'Send'], 'the turn over');
  /* The other pages keep theirs: Claude Code's the send button alone, OpenCode's both. */
  for (const [agent, both] of [['Claude Code', false], ['OpenCode', true]]) {
    const stop = { hidden: true };
    const send = { ...sendBtn, hidden: false };
    make(agent, () => true, { value: 'words' }, () => false, stop, send, { queue: false }, {}, () => {})();
    assert.deepEqual([!stop.hidden, !send.hidden], [both, true], agent);
  }
});

test('on a Codex page a click on Send, Queue or Steer leaves the keyboard in the message box, as on Codex\'s own page', () => {
  const make = new Function('AGENT', 'sendBtn', 'input', 'canFocus', 'selectedInLog', 'document', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageFn('keepBoxFocus')}\nreturn keepBoxFocus;`);
  const sendBtn = { id: 'send' };
  const log = { id: 'log' };
  /* How often the box got the focus when `submitter` sent the message while the keyboard was on `on` (by default the
     button, where a click leaves it). */
  const run = (agent, submitter, o = {}) => {
    const input = { focused: 0, focus() { this.focused++; } };
    make(agent, sendBtn, input, (x) => x === input && o.shown !== false, () => o.selected === true, { activeElement: 'on' in o ? o.on : sendBtn })({ submitter });
    return input.focused;
  };
  assert.equal(run('Codex', sendBtn), 1, 'sent with the button: the keyboard goes to the box, since the button hides');
  assert.equal(run('Codex', null), 0, 'sent with no button (Enter in the box sends without the form)');
  assert.equal(run('Codex', { id: 'other' }), 0, 'sent by another button');
  assert.equal(run('Codex', sendBtn, { on: log }), 0, 'the button clicked by a script while the keyboard is on the log: the focus stays on the log');
  assert.equal(run('Codex', sendBtn, { selected: true }), 0, 'words selected in the log stay selected');
  assert.equal(run('Codex', sendBtn, { shown: false }), 0, 'the box not shown');
  for (const agent of ['Claude Code', 'OpenCode']) assert.equal(run(agent, sendBtn), 0, `${agent}: as it was`);
  /* Before the message goes, so that a dialog it brings takes the focus from the box. */
  const at = PAGE.indexOf("\n  form.addEventListener('submit', (e) => {");
  assert.ok(at > 0, 'the page sends from its form');
  assert.match(PAGE.slice(at, PAGE.indexOf('\n  });', at)), /e\.preventDefault\(\);\n\s+keepBoxFocus\(e\);\n\s+submit\(\);$/);
});
