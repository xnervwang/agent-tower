// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a click on a call row's head does on a Claude Code or OpenCode page while the row's state is the button that
 * folds its change (a count, Declined or Failed, a write's lines, Command while a command's request waits), as the
 * Claude Code panel's new look has it (media/claude-ended-fold.js ignores and headOf, media/claude-ended-fold.css,
 * wired in media/chat.js): the button alone opens and shuts the row; a click of the pointer anywhere else on the head
 * (the tool's name, the file's folder, the room between them) does nothing, and the pointer over the head is the
 * page's own, not the hand, which the button keeps. A click no pointer made (Enter or Space on the button, passed on to the head, or a find
 * that opens the row) still opens and shuts it. A head whose state is no such button is left as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const { fakeEl } = require('./codex-fake-page');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const FOLD_SHEET = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-ended-fold.css'), 'utf8'));
const CHAT_SHEET = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const PG = 'body:not([data-agent="Codex"])';
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };

/* A call row's head as chat.js makes it: the tool's name, the file's name and its folder, its state with `words`, and
   its arrow. */
function head(words) {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  h.setAttribute('tabindex', '0');
  const part = (cls, text) => { const e = fakeEl('span'); e.className = cls; e.textContent = text; return e; };
  const name = part('tool-name', 'Edit');
  const file = part('tool-summary', 'rates.py');
  const dir = part('tool-dir', 'plans');
  const state = part('tool-state', words);
  const chev = part('chev', '');
  h.append(name, file, dir, state, chev);
  return { head: h, name, file, dir, state };
}
/* A click on `target`, `detail` its count of clicks: 1 for a click of the pointer, 0 for one no pointer made. */
const click = (target, detail = 1) => ({ target, detail });

test('while the state folds the change, a click of the pointer on the head anywhere but the button does nothing', () => {
  for (const words of ['+1 −1', 'Declined', 'Failed', '2 lines']) {
    const r = head(words);
    EF.paint(r.state, true, true, DOC);
    for (const [where, el] of [['the head itself', r.head], ['the tool\'s name', r.name], ['the file\'s name', r.file], ['the folder', r.dir]]) {
      assert.equal(EF.ignores(r.state, click(el)), true, `${words}: ${where}`);
    }
    assert.equal(EF.ignores(r.state, click(r.head, 2)), true, `${words}: the second click of a double click there`);
  }
});

test('Command while a command\'s request waits is such a button too', () => {
  const r = head('Command');
  EF.paint(r.state, EF.commands({ words: 'Command', shut: true }), false, DOC);
  assert.equal(EF.ignores(r.state, click(r.name)), true, 'the tool\'s name');
  assert.equal(EF.ignores(r.state, click(r.state)), false, 'Command itself');
});

test('a click on the button, its words or its caret opens and shuts the row', () => {
  const r = head('+1 −1');
  EF.paint(r.state, true, true, DOC);
  const caret = r.state.children.find((c) => c.getAttribute('class') === EF.CARET);
  assert.ok(caret, 'the caret is in the button');
  assert.equal(EF.ignores(r.state, click(r.state)), false, 'the button, or the room round it that takes the pointer');
  assert.equal(EF.ignores(r.state, click(caret)), false, 'its caret');
});

test('a click no pointer made opens and shuts the row: the button\'s Enter or Space, or a find that opens it', () => {
  const r = head('Declined');
  EF.paint(r.state, true, true, DOC);
  assert.equal(EF.ignores(r.state, click(r.head, 0)), false, 'the head clicked by the page');
  assert.equal(EF.ignores(r.state, { target: r.head }), false, 'a click with no count of clicks');
  /* The page passes Enter and Space on the button on to the head as such a click. */
  assert.match(PAGE, /const toolHead = e\.target\.closest && e\.target\.closest\('\.tool-head'\);\n\s*if \(!toolHead \|\| \(e\.key !== 'Enter' && e\.key !== ' '\)\) return;\n\s*e\.preventDefault\(\);\n\s*toolHead\.click\(\);/);
});

test('a state that is no such button leaves every click on the head to the head', () => {
  const r = head('Bash');
  assert.equal(EF.ignores(r.state, click(r.name)), false, 'never painted as the button');
  const d = head('Declined');
  EF.paint(d.state, true, true, DOC);
  EF.paint(d.state, false, false, DOC);
  assert.equal(EF.ignores(d.state, click(d.name)), false, 'no longer the button');
  assert.equal(EF.ignores(null, click(d.name)), false);
  assert.equal(EF.ignores(d.state, null), false);
});

test('headOf marks the head of a row whose state is the button, and takes the mark back once it no longer is', () => {
  const r = head('+1 −1');
  EF.paint(r.state, true, true, DOC);
  assert.equal(EF.headOf(r.head, r.state), true);
  assert.equal(r.head.classList.contains(EF.HEAD), true, 'marked');
  EF.paint(r.state, false, true, DOC);
  assert.equal(EF.headOf(r.head, r.state), false);
  assert.equal(r.head.classList.contains(EF.HEAD), false, 'the mark taken back');
  const other = head('Declined');
  EF.paint(other.state, true, true, DOC);
  assert.equal(EF.headOf(r.head, other.state), false, 'another row\'s button marks nothing');
  assert.equal(r.head.classList.contains(EF.HEAD), false);
});

test('the page asks before the head opens or shuts the row, in the log\'s click handler, and no longer notes each press', () => {
  const guard = '      if (EFOLD && entry && EFOLD.ignores(entry.state, e)) return;\n';
  const at = PAGE.indexOf(guard);
  assert.ok(at > 0, 'the page asks');
  assert.equal(PAGE.indexOf(guard, at + 1), -1, 'once');
  const head0 = PAGE.lastIndexOf("const toolHead = target.closest('.tool-head');", at);
  assert.ok(head0 > PAGE.lastIndexOf("log.addEventListener('click'", at), "in the log's click handler, for a row's head");
  assert.ok(PAGE.lastIndexOf('const entry = nodes.get(toolHead.closest', at) > head0, 'once it has the row');
  const toggles = PAGE.indexOf('{ entry.touched = true; setOpen(entry, !entry.open); fill(entry, entry.item); }', at);
  assert.ok(toggles > at && toggles - at < 400, 'before the head opens or shuts the row');
  assert.equal(PAGE.includes('pressedOn'), false, 'a press let go off the button is a click on the head like any other');
  assert.match(PAGE, /const EFOLD = AGENT !== 'Codex' && window\.ClaudeEndedFold \? window\.ClaudeEndedFold : null;/, 'not on a Codex page');
});

test('the pointer over such a head is the page\'s own, over the hand every head has; the button keeps the hand', () => {
  const sel = `${PG} .tool-head.${EF.HEAD}`;
  assert.deepEqual(of(FOLD_SHEET, sel), { cursor: 'auto' });
  assert.equal(of(CHAT_SHEET, '.tool-head').cursor, 'pointer', 'every head has the hand');
  for (const other of ['.tool-head', '.tool.asking > .tool-head']) assert.ok(compare(specificity(sel), specificity(other)) > 0, `${sel} wins over ${other}`);
  const button = `${sel} > .tool-state.ended-fold`;
  assert.deepEqual(of(FOLD_SHEET, button), { cursor: 'pointer' }, 'the button, and the box round it that takes the pointer, which is its own');
  assert.ok(compare(specificity(button), specificity(sel)) > 0);
  assert.equal(of(CHAT_SHEET, '.tool-summary.file-link').cursor, 'pointer', 'a file\'s name that is a link keeps its own hand');
});
