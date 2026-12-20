// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader says for the count of a call's row on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look names its count of a change's lines (media/claude-request-card.js countLabel; media/chat.js changeLabel and
 * countRole): the row's state is an image named "1 line added, 1 removed", both numbers said and their thousands
 * grouped, a new file's "3 lines added"; once the state shows words instead, it is read as those words again. A Codex
 * page keeps its own count, with no such name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const vm = require('../../src/ui/view-model');
const { el, fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const MINUS = '−';

/* The text of chat.js from the line that starts with `from` up to the one that starts with `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `chat.js has ${from.trim()}`);
  return PAGE.slice(a, b);
}
/* The line of chat.js that starts with `start`. */
function lineOf(start) {
  const line = PAGE.split('\n').find((l) => l.startsWith(start));
  assert.ok(line, `chat.js has ${start.trim()}`);
  return line;
}

/* MARKS as the page sets it on a page of `agent`, its window holding the request card's helpers. */
const marksOn = (agent) => new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${lineOf('  const MARKS = ')}\nreturn MARKS;`)(agent, { ClaudeRequestCard: RC });
const TOOL_STATE_WORDS = new Function(`${lineOf('  const TOOL_STATE_WORDS = ')}\nreturn TOOL_STATE_WORDS;`)();

const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
/* chat.js's drawChange, changeLabel and countRole, on a page of `agent`. */
function pageOf(agent) {
  const code = slice('  /* `paint`, where given, fills the text of row `i` of the change', '\n  /* A todowrite call\'s list');
  return new Function('document', 'el', 'inFolder', 'AGENT', 'MARKS', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${code}\nreturn { changeLabel, countRole };`)(document, el, (t) => t, agent, marksOn(agent), pageHook({ AGENT: agent }));
}
const PAGES = { 'Claude Code': pageOf('Claude Code'), OpenCode: pageOf('OpenCode'), Codex: pageOf('Codex') };

/* A row's state as the page makes one, which tells its first element apart from its text, and whose text set before
   goes when its children are replaced, as an element's does. */
function stateBox() {
  const s = el('span', 'tool-state');
  Object.defineProperty(s, 'firstElementChild', { get() { return this.children.find((c) => c.tagName !== '#TEXT') || null; } });
  const replace = s.replaceChildren;
  s.replaceChildren = function (...kids) { this._text = ''; return replace.apply(this, kids); };
  return s;
}
/* What changeLabel leaves on a row's state for `change` on page `p`: its text, role and name. */
function labelled(p, change, target = stateBox()) {
  p.changeLabel(target, change);
  return { text: target.textContent, role: target.getAttribute('role'), label: target.getAttribute('aria-label') };
}

test('a count is named as the panel\'s new look names it: both numbers said, a nought too, the thousands grouped', () => {
  assert.equal(RC.countLabel({ kind: 'edit', added: 1, removed: 1 }), '1 line added, 1 removed');
  assert.equal(RC.countLabel({ kind: 'edit', added: 2, removed: 0 }), '2 lines added, 0 removed');
  assert.equal(RC.countLabel({ kind: 'edit', added: 0, removed: 2 }), '0 lines added, 2 removed');
  assert.equal(RC.countLabel({ kind: 'edit', added: 0, removed: 1 }), '0 lines added, 1 removed');
  assert.equal(RC.countLabel({ kind: 'edit', added: 1204, removed: 31 }), '1,204 lines added, 31 removed');
  assert.equal(RC.countLabel({ kind: 'patch', added: 3, removed: 12000 }), '3 lines added, 12,000 removed');
});

test("a new file's count is named for its lines alone, as the panel names a new file's", () => {
  assert.equal(RC.countLabel({ kind: 'write', added: 3, removed: 0 }), '3 lines added');
  assert.equal(RC.countLabel({ kind: 'write', added: 1, removed: 0 }), '1 line added');
  assert.equal(RC.countLabel({ kind: 'write', added: 2500, removed: 0 }), '2,500 lines added');
  assert.equal(RC.countLabel(null), '');
});

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page a row's count is an image named in words, its marks kept as they are drawn`, () => {
    const p = PAGES[agent];
    assert.deepEqual(labelled(p, { kind: 'edit', added: 1, removed: 1 }), { text: `+1 ${MINUS}1`, role: 'img', label: '1 line added, 1 removed' });
    assert.deepEqual(labelled(p, { kind: 'edit', added: 1204, removed: 31 }), { text: `+1,204 ${MINUS}31`, role: 'img', label: '1,204 lines added, 31 removed' });
    assert.deepEqual(labelled(p, { kind: 'edit', added: 0, removed: 3 }), { text: `${MINUS}3`, role: 'img', label: '0 lines added, 3 removed' });
    assert.deepEqual(labelled(p, { kind: 'write', added: 3, removed: 0 }), { text: '+3', role: 'img', label: '3 lines added' });
    assert.deepEqual(labelled(p, { kind: 'edit', added: 0, removed: 0 }), { text: '', role: null, label: null }, 'no image for a change of no lines');
  });
}

test('a row whose count changes is named again, and one that comes to show no lines is no longer an image', () => {
  const p = PAGES['Claude Code'];
  const s = stateBox();
  labelled(p, { kind: 'edit', added: 1, removed: 1 }, s);
  assert.deepEqual(labelled(p, { kind: 'edit', added: 2, removed: 1 }, s), { text: `+2 ${MINUS}1`, role: 'img', label: '2 lines added, 1 removed' });
  assert.deepEqual(labelled(p, { kind: 'edit', added: 0, removed: 0 }, s), { text: '', role: null, label: null });
});

test("a Codex page's count is left as Codex's, with no name of the panel's", () => {
  const p = PAGES.Codex;
  assert.deepEqual(labelled(p, { kind: 'edit', added: 1, removed: 1 }), { text: '+1 -1', role: null, label: null });
  assert.deepEqual(labelled(p, { kind: 'write', added: 3, removed: 0 }), { text: '3 lines', role: null, label: null });
});

test("a call's row reads its state as words again once they take the count's place", () => {
  /* The page's choice of what a call's row shows in its state, from a declined call's words to its count. */
  const code = slice('        if (declined) entry.state.textContent = declinedWord;', "        /* The editor's problems and a card of findings are open from the start");
  const run = new Function('entry', 'item', 'change', 'declined', 'shut', 'waiting', 'silent', 'review', 'own', 'result', 'todos', 'label', 'problems', 'lines',
    'failedWord', 'freed', 'unasked', 'AGENT', 'TOOL_STATE_WORDS', 'changeLabel', 'countRole', 'blocked', 'bgStopped', 'declinedWord', 'shellWord', 'held', 'ranFailed', 'quietWord', 'bgFailed', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n` + code);
  const p = PAGES['Claude Code'];
  const entry = { el: el('div', 'tool'), state: stateBox(), open: false };
  const show = (item, more = {}) => {
    const v = { change: null, declined: null, shut: false, waiting: false, silent: false, review: null, own: null, result: null, todos: null, label: '', problems: null, lines: '', failedWord: '', freed: false, unasked: false, ...more };
    run(entry, item, v.change, v.declined, v.shut, v.waiting, v.silent, v.review, v.own, v.result, v.todos, v.label, v.problems, v.lines, v.failedWord, v.freed, v.unasked, 'Claude Code', TOOL_STATE_WORDS, p.changeLabel, p.countRole, null, false,
      v.declined ? v.declined.label : '', '', null, '', '', false, pageHook({ AGENT: 'Claude Code' }));
    return { text: entry.state.textContent, role: entry.state.getAttribute('role'), label: entry.state.getAttribute('aria-label') };
  };
  const change = { kind: 'edit', added: 1, removed: 1 };
  assert.deepEqual(show({ name: 'Edit', state: 'running' }, { change }), { text: '', role: null, label: null }, 'a call that runs has no word and no count');
  assert.deepEqual(show({ name: 'Edit', state: 'running' }, { change, unasked: true }), { text: `+1 ${MINUS}1`, role: 'img', label: '1 line added, 1 removed' },
    'one Claude Code runs with no request counts its change before its result');
  /* One whose request waits with its card folded to its title counts its lines (claude-row-waits.js freed). */
  assert.deepEqual(show({ name: 'Edit', state: 'running' }, { change, waiting: true, freed: true }), { text: `+1 ${MINUS}1`, role: 'img', label: '1 line added, 1 removed' },
    'a waiting call whose card is folded shows its count, read out by its name');
  assert.deepEqual(show({ name: 'Edit', state: 'running' }, { change, waiting: true }), { text: '', role: null, label: null }, 'with its card open it has none again');
  show({ name: 'Edit', state: 'done' }, { change });
  assert.deepEqual(show({ name: 'Write', state: 'running' }, { change: { kind: 'write', added: 3, removed: 0 }, lines: '3 lines' }), { text: '3 lines', role: null, label: null },
    "a write's lines counted in words while it runs are read as themselves");
  assert.deepEqual(show({ name: 'Edit', state: 'done' }, { change }), { text: `+1 ${MINUS}1`, role: 'img', label: '1 line added, 1 removed' });
  assert.deepEqual(show({ name: 'Edit', state: 'aborted' }, { change }), { text: 'Stopped', role: null, label: null }, 'Stopped is read as itself');
  show({ name: 'Edit', state: 'done' }, { change });
  /* A failed edit says Failed (claude-edit-failure.js failedWord). */
  assert.deepEqual(show({ name: 'Edit', state: 'error' }, { change, failedWord: 'Failed' }), { text: 'Failed', role: null, label: null }, 'Failed is read as itself');
  show({ name: 'Edit', state: 'done' }, { change });
  assert.deepEqual(show({ name: 'Edit', state: 'done' }, { change, declined: { label: 'Declined' } }), { text: 'Declined', role: null, label: null }, 'Declined is read as itself');
  /* Words that open what the call gave are a link, with no name of a count. */
  show({ name: 'Edit', state: 'done' }, { change });
  const problems = show({ name: 'mcp__ide__getDiagnostics', state: 'done' }, { problems: { none: true, rows: [] }, result: 'No problems', label: 'No problems reported' });
  assert.deepEqual(problems, { text: 'No problems reported', role: 'link', label: null });
});

test("an OpenCode row that is not a call's reads its state as words again once its count is gone", () => {
  const code = slice('    if (change) changeLabel(entry.state, change);', '\n    if (entry.change !== change)');
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const run = new Function('entry', 'item', 'change', 'TOOL_STATE_WORDS', 'changeLabel', 'countRole', 'put', code);
  const p = PAGES.OpenCode;
  const entry = { state: stateBox() };
  const show = (item, change) => {
    run(entry, item, change, TOOL_STATE_WORDS, p.changeLabel, p.countRole, put);
    return { text: entry.state.textContent, role: entry.state.getAttribute('role'), label: entry.state.getAttribute('aria-label') };
  };
  assert.deepEqual(show({ state: 'done' }, { kind: 'patch', added: 4, removed: 2 }), { text: `+4 ${MINUS}2`, role: 'img', label: '4 lines added, 2 removed' });
  assert.deepEqual(show({ state: 'aborted' }, null), { text: 'Stopped', role: null, label: null });
});

test("OpenCode's own calls are named from the change the chat's view makes of them", () => {
  const at = Date.UTC(2026, 0, 5, 9, 0, 0);
  const changeOfCall = (name, input) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
    s = vm.reduceAll([
      { type: 'turnStart', turnId: 't1', at },
      { type: 'toolCall', id: 'call-1', name, input, at: at + 1000 },
      { type: 'toolResult', id: 'call-1', content: 'done', at: at + 2000 },
    ], s, at + 3000);
    const item = vm.toView(s).items.find((i) => i.kind === 'tool');
    assert.ok(item && item.change, `the view gives OpenCode's ${name} call a change`);
    return item.change;
  };
  const p = PAGES.OpenCode;
  assert.equal(labelled(p, changeOfCall('edit', { filePath: '/work/app/limits.js', oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' })).label, '1 line added, 1 removed');
  assert.equal(labelled(p, changeOfCall('write', { filePath: '/work/app/total.js', content: 'const a = 1;\nconst b = 2;\nmodule.exports = a + b;\n' })).label, '3 lines added');
});
