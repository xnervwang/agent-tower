// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a call that changes a file while its own permission request waits with its card folded to its title, on
 * a Claude Code or OpenCode page, as the Claude Code panel's new look draws it (media/claude-row-waits.js freed,
 * claude-row-waits.css, wired in media/chat.js): the row opens on its own, once, on its change, its head a button with
 * the change's count and the arrow at its right; unfolded, the card holds it again; shut by the user, it stays shut.
 * The rows come from the view model as the engine's events make them (src/ui/view-model.js). Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const HR = require('../../media/claude-row-waits.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-waits.css'), 'utf8');

const FILE = '/w/proj/levels.py';
const EDIT = { file_path: FILE, old_string: 'LEVEL = 3', new_string: 'LEVEL = 4', replace_all: false };
const WRITE = { file_path: '/w/proj/levels2.py', content: 'LEVEL_A = 1\nLEVEL_B = 2\n' };

/* The view model of an `engine` page through a call of `tool` with `input` that asks for permission, then `after`
   (engine events): the state after each. */
function steps(engine, tool, input, after = []) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-417' }, 1);
  const out = [];
  s = vm.reduce(s, { type: 'toolCall', id: 'c-417', name: tool, input }, 2);
  out.push(s);
  const request = tool === 'Bash' ? { kind: 'command', tool, command: input.command } : { kind: 'edit', tool, path: input.file_path || FILE };
  s = vm.reduce(s, { type: 'permission', requestId: 'p-417', toolId: 'c-417', request }, 3);
  out.push(s);
  for (const [i, ev] of after.entries()) { s = vm.reduce(s, ev, 4 + i); out.push(s); }
  return out;
}
const callOf = (s) => s.items.find((it) => it.kind === 'tool');
/* The page's entries by item id as chat.js keeps them, for the items of state `s`: each item's entry holds it once
   drawn; `undrawn` names items whose entries have no item yet. */
const nodesOf = (s, undrawn = []) => new Map(s.items.map((it) => [it.id, undrawn.includes(it.id) ? {} : { item: it }]));

test('cardOf reads the card of the request a call waits on, as the page knows it', () => {
  const [made, asked] = steps('claude', 'Edit', EDIT);
  const call = callOf(asked);
  assert.equal(HR.cardOf(callOf(made), nodesOf(made), []), null, 'a call waiting on no request has no card');
  assert.equal(HR.cardOf(call, nodesOf(asked, [call.permissionItem]), ['p-417']), null, 'nor while the page has not drawn it');
  assert.deepEqual(HR.cardOf(call, nodesOf(asked), []), { decided: false, folded: false }, 'drawn and open');
  assert.deepEqual(HR.cardOf(call, nodesOf(asked), ['p-417']), { decided: false, folded: true }, 'folded by its request id');
  assert.deepEqual(HR.cardOf(call, nodesOf(asked), ['p-other']), { decided: false, folded: false }, "another card's fold is not its");
  assert.equal(HR.cardOf(call, null, ['p-417']), null, 'no entries, no card');
  assert.equal(HR.cardOf(null, nodesOf(asked), []), null);
});

test('an Edit or a Write whose card is folded and not answered is freed, not held; open, answered or run, it is not', () => {
  for (const [tool, input] of [['Edit', EDIT], ['Write', WRITE]]) {
    const [made, asked, settled, done] = steps('claude', tool, input, [
      { type: 'permissionSettled', requestId: 'p-417', decision: 'allowOnce' },
      { type: 'toolResult', id: 'c-417', content: 'The file has been updated.', isError: false },
    ]);
    const call = callOf(asked);
    assert.ok(call.change && call.permissionItem && call.state === 'running', `${tool}: the call has its change and waits on its request`);
    const open = HR.cardOf(call, nodesOf(asked), []);
    const folded = HR.cardOf(call, nodesOf(asked), ['p-417']);
    assert.equal(HR.freed(call, open), false, `${tool}: not with its card open`);
    assert.equal(HR.holds(call, open), true, `${tool}: held then`);
    assert.equal(HR.freed(call, folded), true, `${tool}: freed with its card folded to its title`);
    assert.equal(HR.holds(call, folded), false, `${tool}: and not held`);
    assert.equal(HR.freed(call, null), false, `${tool}: not while the card is not drawn, which shows open once it is`);
    assert.equal(HR.freed(call, { decided: true, folded: true }), false, `${tool}: not once the card is answered`);
    assert.equal(HR.freed(callOf(made), HR.cardOf(callOf(made), nodesOf(made), ['p-417'])), false, `${tool}: not before the request comes`);
    assert.equal(HR.freed(callOf(settled), HR.cardOf(callOf(settled), nodesOf(settled), ['p-417'])), false, `${tool}: not once answered, the call no longer waiting`);
    assert.equal(HR.freed(callOf(done), HR.cardOf(callOf(done), nodesOf(done), ['p-417'])), false, `${tool}: nor once run`);
  }
  const s = steps('opencode', 'edit', { filePath: FILE, oldString: 'A', newString: 'B' })[1];
  assert.equal(HR.freed(callOf(s), HR.cardOf(callOf(s), nodesOf(s), ['p-417'])), true, "OpenCode's edit, on the page it shares");
  const sh = steps('claude', 'Bash', { command: 'ls' })[1];
  assert.equal(HR.freed(callOf(sh), HR.cardOf(callOf(sh), nodesOf(sh), ['p-417'])), false, 'a command has no change: its row is as before');
  assert.equal(HR.freed({ kind: 'text', state: 'running', permissionItem: 'x', change: {} }, { decided: false, folded: true }), false, 'only a call');
});

/* A row as the page builds it (chat.js create 'tool'), as claude-row-waits.test.js has it. */
function row() {
  const kid = (cls) => ({ className: cls, hidden: false, classList: { contains: (c) => cls.split(' ').includes(c) } });
  const attrs = { role: 'button', tabindex: '0', 'aria-expanded': 'true', title: 'Hide the input and result' };
  const head = {
    attrs, children: [kid('tool-name'), kid('tool-state'), kid('chev')],
    getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; },
    get tabIndex() { return 'tabindex' in attrs ? Number(attrs.tabindex) : -1; }, set tabIndex(v) { attrs.tabindex = String(v); },
  };
  const names = new Set(['tool', 'tl', 'state-running', 'waiting', 'open']);
  const el = { classList: { toggle: (c, on) => { if (on) names.add(c); else names.delete(c); }, contains: (c) => names.has(c) } };
  return { el, head, names, chev: head.children[2] };
}

test('freed, the row is marked so, its head a button in the tab order, open to a screen reader, with its arrow; held, it is not marked', () => {
  const r = row();
  HR.paint(r, false, true);
  assert.ok(r.names.has(HR.FREED) && !r.names.has(HR.HELD), 'marked freed, not held');
  assert.equal(HR.FREED, 'waits-folded', 'the class the style sheet names');
  assert.equal(r.head.getAttribute('role'), 'button');
  assert.equal(r.head.tabIndex, 0, 'in the tab order, so the keyboard opens and shuts it');
  assert.equal(r.head.getAttribute('aria-expanded'), 'true', 'its aria-expanded as the page set it');
  assert.equal(r.chev.hidden, false, 'with its arrow');
  assert.equal(HR.opens(r), true, 'a click shuts it');
  HR.paint(r, true, true);
  assert.ok(!r.names.has(HR.FREED) && r.names.has(HR.HELD), 'held, its card unfolded: not marked freed');
  assert.equal(r.head.getAttribute('aria-expanded'), null);
  HR.paint(r, false, false);
  assert.ok(!r.names.has(HR.FREED) && !r.names.has(HR.HELD), 'answered: neither');
});

test('the page reads the card once, counts a freed row, opens it once, and paints it after its head is written', () => {
  const caseAt = PAGE.indexOf("case 'tool': {");
  const waitingAt = PAGE.indexOf("const waiting = item.state === 'running' && !!item.permissionItem;", caseAt);
  const cardAt = PAGE.indexOf('const card = HR ? HR.cardOf(item, nodes, foldedAsks) : null;', caseAt);
  const freedAt = PAGE.indexOf('const freed = !!HR && (HR.freed(item, card) || HR.answered(item, entry, card));', caseAt);
  assert.ok(caseAt > 0 && waitingAt > caseAt && cardAt > waitingAt && freedAt > cardAt, "in a call's part of fill, once, from the card's entry and the folded requests");
  const changeAt = PAGE.indexOf('const change = RX ? RX.rowContext(item.change || null) : item.change || null;', freedAt);
  const failedAt = PAGE.indexOf('else if (failedWord) entry.state.textContent = failedWord;', changeAt);
  const countAt = PAGE.indexOf('else if ((freed || unasked) && change) changeLabel(entry.state, change);', changeAt);
  const blankAt = PAGE.indexOf("else if (item.state === 'error' || waiting) entry.state.textContent = '';", changeAt);
  assert.ok(changeAt > 0 && failedAt > changeAt && countAt > failedAt && blankAt > countAt,
    "a freed row's count comes before the rule that leaves a waiting row's words empty, after a write's lines and a failure's word");
  const linesAt = PAGE.indexOf('else if (lines) entry.state.textContent = lines;', changeAt);
  assert.ok(linesAt > 0 && linesAt < countAt, "a write's count of lines stays its words, as the panel's row of a Write's text has them");
  const resultOpen = PAGE.indexOf("if (change && !entry.shownOnce && item.state !== 'running') { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }", blankAt);
  const freedOpen = PAGE.indexOf('if (freed && change && !entry.shownOnce) { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }', blankAt);
  assert.ok(resultOpen > 0 && freedOpen > resultOpen, 'it opens once, as a change opens once it has run, and a plan file stays shut as the panel keeps it');
  const titleAt = PAGE.indexOf("else entry.head.title = asking ? 'Answer it in the box above the message box' : entry.open ? 'Hide the input and result' : 'Show the input and result';", freedOpen);
  const ariaAt = PAGE.indexOf("else entry.head.setAttribute('aria-expanded', entry.open ? 'true' : 'false');", freedOpen);
  const paintAt = PAGE.indexOf('if (HR) HR.paint(entry, HR.holds(item, card), freed);', freedOpen);
  assert.ok(titleAt > freedOpen && ariaAt > titleAt && paintAt > ariaAt, 'before its title and aria-expanded are written for the row as opened, which HR then keeps or drops');
  assert.equal(PAGE.split('HR.cardOf(').length - 1, 1, 'the card is read in one place');
});

test("its style: a freed row's arrow is given back after its words, always shown and turned once open, after the sheets that hide or place it", () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waiting\.waits-folded:has\(> \.tool-body > \.tool-diff:not\(\[hidden\]\)\) > \.tool-head > \.chev::before \{\s*display: inline;\s*\}/,
    "claude-open-diff.css hides a waiting change's arrow; a freed row's is shown, its selector one class more than that one's");
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-folded > \.tool-head:has\(> \.tool-state\.write-lines\) > \.chev \{\s*width: auto;\s*margin: 0 -2px 0 -3px;\s*direction: ltr;\s*\}/,
    "after a write's count of lines the arrow is in the row's flow, as after a change's counts");
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-folded > \.tool-head:has\(> \.tool-state\.write-lines\) > \.chev::before \{\s*content: '\\eab6';\s*padding: 0;\s*background: none;\s*box-shadow: none;\s*opacity: 1;\s*color: var\(--cc-quiet, var\(--muted\)\);\s*\}/,
    'always shown, pointing right while the row is shut, in the quiet ink of the count before it');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-folded\.open > \.tool-head:has\(> \.tool-state\.write-lines\) > \.chev::before \{\s*content: '\\eab4';\s*\}/,
    'and down once it is open');
  const OPEN_DIFF = fs.readFileSync(path.join(ROOT, 'media', 'claude-open-diff.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(OPEN_DIFF, /body:not\(\[data-agent="Codex"\]\) \.tool\.waiting:has\(> \.tool-body > \.tool-diff:not\(\[hidden\]\)\) > \.tool-head > :is\(\.chev, \.tool-state\)::before \{\s*display: none;\s*\}/,
    'the rule a freed row overrides is as this sheet expects');
  for (const sheet of ['chat.css', 'claude-row-look.css', 'claude-open-diff.css', 'claude-write-lines.css']) {
    assert.ok(at('claude-row-waits.css') > at(sheet), `after ${sheet}`);
  }
});
