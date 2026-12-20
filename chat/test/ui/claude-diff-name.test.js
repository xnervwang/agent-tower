// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls a change's lines on a Claude Code or OpenCode page, as the Claude Code panel's new look
 * names its diff (media/claude-diff-name.js, wired in media/chat.js): a group named "New file report.js", "Text of
 * report.js" or "Diff of report.js: 3 lines added, 1 removed", with "Stopped: " or "Not applied: " before it for a
 * call that did not make it, on a call's row and on its request card, whose box is a group "Proposed change". A Codex
 * page names none of them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DN = require('../../media/claude-diff-name.js');
const WF = require('../../media/claude-whole-file.js');
const { fakeEl } = require('./codex-fake-page');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const named = (node) => [node.getAttribute('role'), node.getAttribute('aria-label')];

/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), given WF as the page has it. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawChange(...args) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  const body = `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`;
  return new Function('document', 'el', 'WF', body)(document, el, WF)(...args);
}

/* A new file's text as a Write's input gives it, every line added (view-model.js changeOf). */
const WRITE = Object.freeze({ kind: 'write', path: '/w/whole/report.js', added: 3, removed: 0, more: 0,
  rows: Object.freeze([{ k: '+', t: 'const a = 1;' }, { k: '+', t: 'const b = 2;' }, { k: '+', t: 'module.exports = a + b;' }]) });
/* An edit's lines, numbered as its result gives them (view-model.js changeOfPatch). */
const EDIT = Object.freeze({ kind: 'edit', path: 'C:\\w\\src\\total.js', added: 3, removed: 1, more: 0,
  rows: Object.freeze([{ k: ' ', t: 'a', o: 1, n: 1 }, { k: '-', t: 'b', o: 2 }, { k: '+', t: 'c', n: 2 }, { k: '+', t: 'd', n: 3 }, { k: '+', t: 'e', n: 4 }]) });

test('a change is named for its file: New file or Text of for a whole text, Diff of with its counts for any other', () => {
  assert.equal(DN.nameOf(WRITE, { whole: true, isNew: true }), 'New file report.js');
  assert.equal(DN.nameOf(WRITE, { whole: true }), 'Text of report.js', 'a whole text not known to be a new file');
  assert.equal(DN.nameOf(EDIT), 'Diff of total.js: 3 lines added, 1 removed', "a Windows path's last part too");
  assert.equal(DN.nameOf({ path: 'a/b.txt', added: 1, removed: 0 }), 'Diff of b.txt: 1 line added, 0 removed', 'one line, in the singular');
  assert.equal(DN.nameOf({ path: 'b.txt', added: 0, removed: 1 }), 'Diff of b.txt: 0 lines added, 1 removed');
  assert.equal(DN.nameOf({ path: 'big.csv', added: 1200, removed: 25000 }), 'Diff of big.csv: 1,200 lines added, 25,000 removed', 'thousands grouped');
  assert.equal(DN.nameOf({ path: '', added: 2, removed: 2 }), 'Diff of file: 2 lines added, 2 removed', 'a change with no path names a file');
  assert.equal(DN.nameOf({ path: 'dir/', added: 0, removed: 0 }), 'Diff of file: 0 lines added, 0 removed');
});

test('Stopped or Not applied goes before the name of a change its call did not make, Stopped first', () => {
  assert.equal(DN.nameOf(EDIT, { notApplied: true }), 'Not applied: Diff of total.js: 3 lines added, 1 removed');
  assert.equal(DN.nameOf(WRITE, { whole: true, stopped: true }), 'Stopped: Text of report.js');
  assert.equal(DN.nameOf(EDIT, { stopped: true, notApplied: true }), 'Stopped: Diff of total.js: 3 lines added, 1 removed');
});

test("a call's end: stopped with Esc or by its turn's end, not applied when it failed or was declined", () => {
  const cases = [
    [{ state: 'done' }, false, false],
    [{ state: 'running' }, false, false],
    [{ state: 'aborted' }, true, false],
    [{ state: 'error', outcome: 'interrupted' }, true, false],
    [{ state: 'error', result: '[Request interrupted by user for tool use]' }, true, false],
    [{ state: 'error', outcome: 'declined' }, false, true],
    [{ state: 'error', result: 'Exit code 1' }, false, true],
    [{ state: 'done', outcome: 'declined' }, false, true],
    [{ state: 'done', result: '[Request interrupted by user]' }, false, false],
    [null, false, false],
  ];
  for (const [item, stopped, notApplied] of cases) assert.deepEqual(DN.callEnd(item), { stopped, notApplied }, JSON.stringify(item));
});

test("a call's row is a group named for its change, and not one once it has no change", () => {
  const box = el('div', 'tool-diff');
  DN.nameRow(box, WRITE, { state: 'done' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'New file report.js'], 'a Claude Code Write that ended without an error made a new file');
  DN.nameRow(box, WRITE, { state: 'running' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'Text of report.js'], 'one not written yet');
  DN.nameRow(box, WRITE, { state: 'error', outcome: 'declined' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'Not applied: Text of report.js'], 'one declined');
  DN.nameRow(box, WRITE, { state: 'aborted' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'Stopped: Text of report.js'], 'one still running when its turn was stopped');
  DN.nameRow(box, WRITE, { state: 'done' }, { wf: WF, claude: false });
  assert.deepEqual(named(box), ['group', 'Text of report.js'], "an OpenCode write's result does not say whether the file was there");
  DN.nameRow(box, WRITE, { state: 'done' }, { wf: null, claude: true });
  assert.deepEqual(named(box), ['group', 'Diff of report.js: 3 lines added, 0 removed'], 'with no whole file drawn, a diff');
  DN.nameRow(box, EDIT, { state: 'done' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'Diff of total.js: 3 lines added, 1 removed']);
  DN.nameRow(box, EDIT, { state: 'error', result: 'String to replace not found in file.' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), ['group', 'Not applied: Diff of total.js: 3 lines added, 1 removed']);
  DN.nameRow(box, null, { state: 'done' }, { wf: WF, claude: true });
  assert.deepEqual(named(box), [null, null], 'a row with no change is no group');
  assert.equal(DN.isWhole(WF, WRITE), true);
  assert.equal(DN.isWhole(WF, EDIT), false);
  assert.equal(DN.isWhole(null, WRITE), false);
});

test("a request card's box is the group Proposed change, the lines drawn in it a group named for the file", () => {
  const card = el('div', 'tool-diff perm-diff');
  drawChange(card, WRITE, false, null, null);
  DN.nameCard(card, WRITE, { wf: WF, isNew: true });
  assert.deepEqual(named(card), ['group', 'Proposed change']);
  const list = card.children[0];
  assert.equal(list.className, 'diff-rows whole-file');
  assert.deepEqual(named(list), ['group', 'New file report.js'], 'a request whose texts say there is no file there');

  /* Drawn again, the new lines are named again. */
  drawChange(card, WRITE, false, null, null);
  assert.deepEqual(named(card.children[0]), [null, null], 'drawChange draws its lines unnamed');
  DN.nameCard(card, WRITE, { wf: WF, isNew: false });
  assert.deepEqual(named(card.children[0]), ['group', 'Text of report.js'], 'one whose request brought no texts');

  drawChange(card, EDIT, false, null, null);
  DN.nameCard(card, EDIT, { wf: WF, isNew: true, notApplied: true });
  assert.deepEqual(named(card.children[0]), ['group', 'Not applied: Diff of total.js: 3 lines added, 1 removed'],
    "Claude's change once a review in its diff tab left another");

  drawChange(card, null);
  DN.nameCard(card, null, { wf: WF });
  assert.deepEqual(named(card), [null, null], 'a card with no change shown is no group');
  assert.equal(card.children.length, 0);
});

test('the page names the row and the card on a Claude Code or OpenCode page, not on a Codex one, and loads the file before chat.js', () => {
  assert.match(PAGE, /const DN = LOOK === 'panel' && window\.ClaudeDiffName \? window\.ClaudeDiffName : null;/);
  assert.match(PAGE, /function nameRowChange\(entry, change, item\) \{\n\s*if \(DN\) DN\.nameRow\(entry\.diffBox, change, item, \{ wf: WF, claude: AGENT === 'Claude Code' \}\);/);
  assert.match(PAGE, /entry\.diffBox\.hidden = !change;\n.*\n\s+const nameChange = hook\('nameRowChange'\);\n\s*if \(nameChange\) nameChange\(entry, change, item\);/,
    'the row is named each time it is filled, after its change is drawn');
  assert.match(PAGE, /if \(DN\) DN\.nameCard\(entry\.cardDiff, shown, \{ wf: WF, isNew: AGENT === 'Claude Code' && req\.hasDiff === true, notApplied: !!file && file\.notApplied \}\);/);
  assert.ok(PAGE.indexOf('if (nameCard) nameCard(entry, shown, req, file);') > PAGE.indexOf('drawChange(entry.cardDiff, shown'), "the card's lines are named after they are drawn");
  assert.ok(at('claude-diff-name.js') >= 0 && at('claude-diff-name.js') < at('chat.js'));
});
