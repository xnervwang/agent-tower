// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Tab reaches on a call row of a change on a Claude Code or OpenCode page, as the Claude Code panel's new look has
 * it (media/claude-ended-fold.js headOf, media/claude-row-waits.js, media/claude-diff-fold.js opens, wired in
 * media/chat.js):
 * - while the row's count, or how its call ended, is the button that folds its change, that button is the row's one tab
 *   stop before the change's box: the head is no button of its own then, out of the tab order with no aria-expanded,
 *   and is a button again once its state no longer folds anything;
 * - with the row's permission request still waiting and its card folded to its title, the change's box takes the focus
 *   and says what Enter does, as the panel's does then; with the card open it takes none;
 * - the row's file name, once linked, is a link of its own that Tab reaches before the count, Enter opening it
 *   (media/claude-name-link.js, claude-name-link.css), a Read's and a plan file's left to the files that have them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const HR = require('../../media/claude-row-waits.js');
const F = require('../../media/claude-diff-fold.js');
const NL = require('../../media/claude-name-link.js');
const { fakeEl } = require('./codex-fake-page');
const { at } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
/* The page's document for the caret. */
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };

/* Element `e` whose tabIndex is its tabindex attribute, as the page's elements have it. */
function reflects(e) {
  Object.defineProperty(e, 'tabIndex', {
    configurable: true,
    get() { const v = this.getAttribute('tabindex'); return v === null ? -1 : Number(v); },
    set(v) { this.setAttribute('tabindex', String(v)); },
  });
  return e;
}
/* A call row as chat.js makes it: its head a button in the tab order, expanded, with its name, its state's words and
   its arrow. */
function row(words = '+1 −1') {
  const el = fakeEl('div');
  el.className = 'tool tl';
  const head = reflects(fakeEl('div'));
  head.className = 'tool-head';
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', 'true');
  const name = fakeEl('span');
  name.className = 'tool-name';
  const state = reflects(fakeEl('span'));
  state.className = 'tool-state';
  state.textContent = words;
  const chev = fakeEl('span');
  chev.className = 'chev';
  head.append(name, state, chev);
  el.append(head);
  return { el, head, state, chev };
}
/* The elements of row `r`'s head that Tab reaches, in their order: the head itself, then what is in it. */
const stops = (r) => [r.head, ...r.head.children].filter((e) => e.tabIndex >= 0).map((e) => (e === r.head ? 'head' : e.className.split(' ')[0]));
/* What the page does to row `r` each time it fills it, in its order: claude-row-waits.js paints it held or given back,
   claude-ended-fold.js paints its state as the button or not, then takes the head's button while it is one. */
function fill(r, { held = false, folds = true, open = true } = {}) {
  HR.paint(r, held, false);
  EF.paint(r.state, folds, open, DOC);
  return EF.headOf(r.head, r.state);
}

test("while the row's count folds its change, the count is the row's one tab stop and the head no button", () => {
  const r = row();
  assert.deepEqual(stops(r), ['head'], 'as chat.js makes it, before it is filled');
  assert.equal(fill(r), true, 'the head gives its button to the count');
  assert.deepEqual([r.head.getAttribute('role'), r.head.getAttribute('tabindex'), r.head.getAttribute('aria-expanded')], [null, null, null],
    'the head: no role, out of the tab order, nothing of open or shut');
  assert.deepEqual([r.state.getAttribute('role'), r.state.getAttribute('tabindex'), r.state.getAttribute('aria-label'), r.state.getAttribute('aria-expanded')],
    ['button', '0', '+1 −1, diff', 'true'], 'the count: a button in the tab order, named for the diff, expanded while the change shows');
  assert.deepEqual(stops(r), ['tool-state'], 'Tab reaches the count alone, not the head before it');
  assert.equal(r.chev.hidden, true, "the row's arrow is the caret in the count");

  r.head.setAttribute('aria-expanded', 'false');
  EF.expand(r.state, false);
  assert.equal(fill(r, { open: false }), true, 'filled again after a shut');
  assert.deepEqual(stops(r), ['tool-state'], 'still one tab stop, after claude-row-waits.js gave the head its button back on the way');
  assert.deepEqual([r.head.getAttribute('aria-expanded'), r.state.getAttribute('aria-expanded')], [null, 'false'], 'the count says it is shut');
});

test('a state that no longer folds the change gives the head its button and arrow back; a held head stays no button', () => {
  const r = row('Declined');
  fill(r);
  assert.deepEqual(stops(r), ['tool-state']);
  assert.equal(fill(r, { folds: false }), false, 'nothing taken once the state is no button');
  assert.deepEqual([r.head.getAttribute('role'), r.head.getAttribute('tabindex')], ['button', '0'], 'the head is the button again');
  assert.equal(r.chev.hidden, false, 'with its arrow');
  assert.deepEqual(stops(r), ['head']);

  const h = row('');
  assert.equal(fill(h, { held: true, folds: false }), false);
  assert.deepEqual([h.head.getAttribute('role'), h.head.getAttribute('tabindex'), h.head.getAttribute('aria-expanded')], [null, null, null],
    'a row its request holds: no button, as claude-row-waits.js leaves it');
  assert.deepEqual(stops(h), []);
});

test('headOf leaves alone what is not such a button in its head', () => {
  const r = row();
  assert.equal(EF.headOf(r.head, r.state), false, 'a state never painted as the button');
  assert.deepEqual([r.head.getAttribute('role'), r.head.getAttribute('tabindex')], ['button', '0']);
  const other = row();
  EF.paint(other.state, true, true, DOC);
  assert.equal(EF.headOf(r.head, other.state), false, "another row's button");
  assert.equal(r.head.getAttribute('role'), 'button');
  assert.equal(EF.headOf(null, other.state), false);
  assert.equal(EF.headOf(r.head, null), false);
});

test('the page takes the head\'s button after the fold paints the state, before a Read is painted, and keys on the count reach the head', () => {
  const paint = PAGE.indexOf('        if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds(');
  const took = PAGE.indexOf('        if (EFOLD) EFOLD.headOf(entry.head, entry.state);\n');
  const held = PAGE.indexOf('        if (HR) HR.paint(entry, HR.holds(item, card), freed);');
  const read = PAGE.indexOf('        if (RR) RR.paint(entry, item, AGENT);');
  assert.ok(held > 0 && paint > held && took > paint && read > took, 'after claude-row-waits.js and the fold, before claude-read-row.js');
  assert.match(PAGE, /const EFOLD = LOOK === 'panel' && window\.ClaudeEndedFold \? window\.ClaudeEndedFold : null;/, 'not on a Codex page');
  assert.match(PAGE, /const toolHead = e\.target\.closest && e\.target\.closest\('\.tool-head'\);\n\s*if \(!toolHead \|\| \(e\.key !== 'Enter' && e\.key !== ' '\)\) return;\n\s*e\.preventDefault\(\);\n\s*toolHead\.click\(\);/,
    'Enter or Space on the count, which is in the head, opens and shuts the row as a click on the head does');
});

/* A change's box and the row's own Open diff, as chat.js wires them: the box opens what that button does while it
   shows (DF.opens), the button shown on a change's row whose request's card is folded (HR.opensDiff). */
function boxOf() {
  const win = { document: { body: fakeEl('body') }, navigator: { userAgent: 'Linux' }, getComputedStyle: () => ({ getPropertyValue: () => '', fontSize: '13px' }) };
  const DF = F.folds(win);
  const box = fakeEl('div');
  box.className = 'tool-diff cc-row';
  const act = fakeEl('button');
  act.setAttribute('aria-label', 'Open diff');
  act.hidden = true;
  DF.opens(box, () => (!act.hidden ? { label: act.getAttribute('aria-label'), run: () => {} } : null));
  return { DF, box, act };
}
const EDIT = { kind: 'tool', name: 'Edit', state: 'running', permissionItem: 'p-1', change: { kind: 'edit', rows: [{ k: '-', t: 'a = 1' }, { k: '+', t: 'a = 2' }] } };

test('with its request waiting and its card folded to its title, the change\'s box takes the focus and says what Enter does', () => {
  const { DF, box, act } = boxOf();
  const paint = (ask) => { act.hidden = !HR.opensDiff(EDIT, ask, 'panel'); DF.recheck(box); };
  paint({ decided: false, folded: false });
  assert.equal(HR.holds(EDIT, { decided: false, folded: false }), true, 'the card open holds the row');
  assert.deepEqual([box.getAttribute('tabindex'), box.getAttribute('aria-description')], [null, null], 'with the card open the box takes no focus');
  paint({ decided: false, folded: true });
  assert.deepEqual([box.getAttribute('tabindex'), box.getAttribute('aria-description')], ['0', 'Press Enter to open the diff.'],
    'folded to its title: in the tab order, saying Enter opens the diff, as the panel\'s box then');
  paint({ decided: false, folded: false });
  assert.deepEqual([box.getAttribute('tabindex'), box.getAttribute('aria-description')], [null, null], 'unfolded again, out of it');
  assert.equal(HR.opensDiff(EDIT, { decided: false, folded: true }, 'codex'), false, 'not on a Codex page');
  assert.match(PAGE, /if \(entry\.diffAct\) entry\.diffAct\.hidden = !P\.opensDiff\(item, AGENT\) && !\(HR && HR\.opensDiff\(item, card, LOOK\)\);\n\s*if \(entry\.diffAct && WO\) WO\.paint\(entry\.diffAct, item, \{ look: LOOK, wf: WF \}\);\n\s*if \(DF\) DF\.recheck\(entry\.diffBox\);/,
    'the page shows Open diff so on such a row and checks the box again after');
});

/* A call row's linked file name as chat.js paintToolFile leaves it, in a row of class `cls`. */
function named(cls = 'tool tl', linked = true) {
  const el = fakeEl('div');
  el.className = cls;
  const summary = fakeEl('span');
  summary.className = linked ? 'tool-summary file-link' : 'tool-summary';
  summary.hasAttribute = (k) => summary.getAttribute(k) !== null;
  return { el, summary };
}
const linkOf = (n) => [n.getAttribute('role'), n.getAttribute('tabindex'), n.getAttribute(NL.NAME)];

test("a call's linked file name is a link of its own in the tab order on a Claude Code or OpenCode page, not on Codex's", () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const r = named();
    NL.paint(r, agent === 'Codex' ? 'codex' : 'panel');
    assert.deepEqual(linkOf(r.summary), ['link', '0', ''], `on ${agent}'s page`);
    r.summary.className = 'tool-summary';
    NL.paint(r, agent === 'Codex' ? 'codex' : 'panel');
    assert.deepEqual(linkOf(r.summary), [null, null, null], 'and no longer once its link is gone');
  }
  const cx = named();
  NL.paint(cx, 'codex');
  assert.deepEqual(linkOf(cx.summary), [null, null, null], "not on Codex's page");
  const bare = named('tool tl', false);
  NL.paint(bare, 'panel');
  assert.deepEqual(linkOf(bare.summary), [null, null, null], 'nor a name that is not linked');
  bare.summary.setAttribute('role', 'img');
  NL.paint(bare, 'panel');
  assert.equal(bare.summary.getAttribute('role'), 'img', 'a name it never marked is left alone');
});

test("a Read's name and a plan file's are left to their own files, which keep their link when this lets go", () => {
  const read = named();
  NL.paint(read, 'panel');
  /* claude-read-row.js then paints the row a Read's, its name a link of its own. */
  read.el.className = 'tool tl read-row';
  read.summary.setAttribute('data-read-link', '');
  NL.paint(read, 'panel');
  assert.deepEqual(linkOf(read.summary), ['link', '0', null], "the Read's link kept, this file's mark gone");
  const plan = named();
  plan.summary.setAttribute('data-plan-link', '');
  plan.summary.setAttribute('role', 'link');
  plan.summary.setAttribute('tabindex', '0');
  NL.paint(plan, 'panel');
  assert.deepEqual(linkOf(plan.summary), ['link', '0', null], "the plan's link, never marked by this file");
  NL.paint(null, 'panel');
  NL.paint({}, 'panel');
});

test('Enter on such a name opens it as a click does; no key on it goes to the head', () => {
  const r = named();
  NL.paint(r, 'panel');
  let clicks = 0;
  r.summary.addEventListener('click', () => { clicks++; });
  const key = (k, target = r.summary) => ({ key: k, target, prevented: false, preventDefault() { this.prevented = true; } });
  const enter = key('Enter');
  assert.equal(NL.linkKey(enter), true);
  assert.deepEqual([enter.prevented, clicks], [true, 1], 'Enter clicks it');
  const space = key(' ');
  assert.equal(NL.linkKey(space), true, "Space is its own too, not the row's");
  assert.deepEqual([space.prevented, clicks], [false, 1], 'and is left to the page');
  const other = named();
  assert.equal(NL.linkKey(key('Enter', other.summary)), false, 'any other element is not');
  assert.equal(NL.linkKey(null), false);
});

test('the page links the name after the plan link and after claude-read-row.js, takes its keys before the head, and loads it in its order', () => {
  assert.match(PAGE, /const NL = LOOK === 'panel' && window\.ClaudeNameLink \? window\.ClaudeNameLink : null;/, 'not on a Codex page');
  assert.match(PAGE, /if \(PL\) PL\.paint\(entry, AGENT\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(typeof NL !== 'undefined' && NL\) NL\.paint\(entry, LOOK\);\n\s*\}/, 'each time the file is linked or unlinked, after the plan link');
  const read = PAGE.indexOf('        if (RR) RR.paint(entry, item, AGENT);');
  const name = PAGE.indexOf('        if (NL) NL.paint(entry, LOOK);', read);
  assert.ok(read > 0 && name > read && name < PAGE.indexOf("case 'subagent':", read), "in the call's part of fill, after a Read's row is painted");
  const keyAt = PAGE.indexOf('    if (NL && NL.linkKey(e)) return;');
  assert.ok(keyAt > PAGE.indexOf('    if (PL && PL.linkKey(e)) return;') && keyAt < PAGE.indexOf("const toolHead = e.target.closest && e.target.closest('.tool-head');"), 'before the head takes the key');
  assert.ok(at('claude-name-link.js') >= 0 && at('claude-name-link.js') < at('chat.js'), 'loaded before chat.js');
  assert.ok(at('claude-name-link.css') > at('chat.css') && at('claude-name-link.css') < at('claude-view-under.css'), 'after chat.css, before the last sheet');
});

test("its focus ring is a Read's name's: the page's ring on its own edge, a link's corners, underlined", () => {
  const sheet = rulesOf(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-name-link.css'), 'utf8'));
  const ring = of(sheet, 'body:not([data-agent="Codex"]) .tool-head .tool-summary.file-link[data-name-link]:focus-visible');
  const readRing = of(rulesOf(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-read-row.css'), 'utf8')),
    'body:not([data-agent="Codex"]) .tool.read-row > .tool-head .tool-summary.file-link[data-read-link]:focus-visible');
  assert.deepEqual(ring, { outline: 'var(--at-focus-outline)', 'outline-offset': '-1px', 'border-radius': '4px', 'text-decoration': 'underline' });
  assert.deepEqual(ring, readRing, "the same as a Read's name's");
  for (const r of sheet) assert.doesNotMatch(r.selector, /[+~]/, 'no sibling selector in the log');
});
