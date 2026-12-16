// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line over a Claude Code page's log while the subagent filter shows a subagent with nothing of its own in the log
 * (media/subagent-unread.js and its wiring in chat.js): when it shows, its words, and where it is drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SU = require('../../media/subagent-unread.js');
const C = require('../../media/composer.js');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

const owner = C.subagentOwner;
/* The parent's call that started subagent `id`, as the page holds it once the subagent has ended. */
const call = (id, child = {}) => ({ id: `call-${id}`, kind: 'tool', name: 'Agent', state: 'done',
  child: { childId: id, title: 'Reply with fixed word', status: 'done', entries: [], dropped: 0, ...child } });
const said = { id: 'u1', kind: 'user', text: 'run a subagent' };

test("the words are Claude Code Plus's own", () => {
  assert.equal(SU.NOTE_TEXT, 'No messages loaded for this agent. Sub-agents keep their own transcript files, which the panel does not replay when a session is restored.');
});

test('a subagent that ended with its call in the log and none of its steps has nothing of its own there', () => {
  assert.equal(SU.unread([said, call('sub-a')], 'sub-a', owner), true);
  assert.equal(SU.unread([said, call('sub-a', { status: 'failed' })], 'sub-a', owner), true);
  /* Its own card, where no call holds it, is the same. */
  assert.equal(SU.unread([{ id: 'card', kind: 'subagent', childId: 'sub-b', title: 'Echo', status: 'done', entries: [], dropped: 0 }], 'sub-b', owner), true);
});

test('a subagent with steps, a call or a request of its own, or one still running, says nothing', () => {
  assert.equal(SU.unread([call('sub-a', { entries: [{ kind: 'text', text: 'hi' }] })], 'sub-a', owner), false);
  assert.equal(SU.unread([call('sub-a', { dropped: 3 })], 'sub-a', owner), false);
  assert.equal(SU.unread([call('sub-a', { status: 'running' })], 'sub-a', owner), false);
  const own = { id: 't2', kind: 'tool', name: 'Bash', state: 'done', subagent: { childId: 'sub-a', title: 'Reply with fixed word' } };
  assert.equal(SU.unread([call('sub-a'), own], 'sub-a', owner), false);
  const ask = { id: 'p1', kind: 'permission', subagent: { childId: 'sub-a' } };
  assert.equal(SU.unread([call('sub-a'), ask], 'sub-a', owner), false);
});

test('All, Main and a subagent the log does not name say nothing', () => {
  const items = [said, call('sub-a')];
  assert.equal(SU.unread(items, 'all', owner), false);
  assert.equal(SU.unread(items, 'main', owner), false);
  assert.equal(SU.unread(items, 'sub-gone', owner), false);
  assert.equal(SU.unread(items, 'sub-a', null), false);
});

/* A page with a body, enough for create(). */
function fakeDoc() {
  const made = [];
  const doc = {
    body: { kids: [], append(n) { n.isConnected = true; this.kids.push(n); } },
    createElement(tag) {
      const n = { tag, className: '', textContent: '', hidden: false, isConnected: false, attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); } };
      made.push(n);
      return n;
    },
  };
  return { doc, made };
}

test('the line is put on the page once, shown while the filter names such a subagent and hidden after', () => {
  const { doc, made } = fakeDoc();
  const line = SU.create(doc, owner);
  line.paint([said, call('sub-a')], 'all');
  assert.equal(made.length, 0, 'nothing is made while the filter shows everything');
  line.paint([said, call('sub-a')], 'sub-a');
  assert.equal(line.shown(), true);
  assert.equal(doc.body.kids.length, 1);
  const n = doc.body.kids[0];
  assert.equal(n.className, 'sub-unread');
  assert.equal(n.attrs.role, 'status');
  assert.equal(n.textContent, SU.NOTE_TEXT);
  assert.equal(n.hidden, false);
  line.paint([said, call('sub-a')], 'all');
  assert.equal(line.shown(), false);
  assert.equal(n.hidden, true);
  line.paint([said, call('sub-a')], 'sub-a');
  assert.equal(doc.body.kids.length, 1, 'the same line comes back');
  assert.equal(n.hidden, false);
});

test("a step that reaches the subagent's call later takes the line away; another subagent's does not", () => {
  const { doc } = fakeDoc();
  const line = SU.create(doc, owner);
  line.paint([call('sub-a')], 'sub-a');
  line.saw(call('sub-b', { entries: [{ kind: 'text', text: 'x' }] }), 'sub-a');
  line.saw(said, 'sub-a');
  assert.equal(line.shown(), true);
  line.saw(call('sub-a', { entries: [{ kind: 'text', text: 'x' }] }), 'sub-a');
  assert.equal(line.shown(), false);
  assert.equal(doc.body.kids[0].hidden, true);
});

test('chat.js makes the line on a Claude Code page only, paints it with the filter and checks each row drawn', () => {
  assert.match(PAGE, /const SU = AGENT === 'Claude Code' && window\.SubagentUnread \? window\.SubagentUnread\.create\(document, C\.subagentOwner\) : null;/);
  const paint = PAGE.slice(PAGE.indexOf('  function paintSubFilter(entries) {'), PAGE.indexOf('  function renderSubMenu() {'));
  assert.match(paint, /subOut = one;\n\s*if \(SU\) SU\.paint\(one \? entries\.map\(\(e\) => e\.item\) : \[\], subView\);/);
  const mark = PAGE.slice(PAGE.indexOf('  function markSubOut(e) {'), PAGE.indexOf('  function paintSubFilter(entries) {'));
  assert.match(mark, /if \(SU && SU\.shown\(\)\) SU\.saw\(e\.item, subView\);/);
  /* Made before the first row can be drawn: the rows' drawing reaches markSubOut. */
  assert.ok(PAGE.indexOf('const SU = AGENT') < PAGE.indexOf('  function markSubOut(e) {'));
  assert.ok(PAGE.indexOf('const SU = AGENT') > PAGE.indexOf('let subView = C.savedSubagentView(kept);'));
});

test('the page loads the file before chat.js', () => {
  const at = (s) => PANEL.indexOf(s);
  assert.ok(at("<script src=\"${media('subagent-unread.js')}\"></script>") > 0);
  assert.ok(at("<script src=\"${media('subagent-unread.js')}\"></script>") < at("<script src=\"${media('chat.js')}\"></script>"));
});

test('the line is drawn as Claude Code Plus draws its own: near the top, centred, small, quiet and letting the pointer through', () => {
  const rule = /\n\.sub-unread \{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'the line has a rule');
  for (const decl of ['position: fixed;', 'top: 40px;', 'left: 50%;', 'transform: translateX(-50%);', 'max-width: 62%;',
    'font-size: 11px;', 'text-align: center;', 'pointer-events: none;', 'color: var(--vscode-descriptionForeground);']) {
    assert.ok(rule[1].includes(decl), decl);
  }
  assert.match(CSS, /\n\.sub-unread\[hidden\] \{\n\s*display: none;\n\}/);
});
