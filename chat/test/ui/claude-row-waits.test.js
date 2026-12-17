// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a call that changes a file while its own permission request waits with its card open, on a Claude Code or
 * OpenCode page, as the Claude Code panel's new look holds it (media/claude-row-waits.js, claude-row-waits.css, wired
 * in media/chat.js): its head opens nothing, is no button, takes no focus, says nothing of being open or shut and shows
 * no arrow, and the change under it is not drawn; folding the card to its title, or answering it, gives the row back.
 * A command's row, a row with no request, and Codex's page are as they were. The rows come from the view model as the
 * engine's events make them (src/ui/view-model.js). Ids are made up.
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

const FILE = '/w/proj/rates.py';
const EDIT = { file_path: FILE, old_string: 'RATE = 0.05', new_string: 'RATE = 0.07', replace_all: false };

/* The view model of an `engine` page through a call of `tool` with `input` that asks for permission: `steps` is the
   state after each of the call, the request, and then what `after` adds (engine events). */
function steps(engine, tool, input, after = []) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-63' }, 1);
  const out = [];
  s = vm.reduce(s, { type: 'toolCall', id: 'c-63', name: tool, input }, 2);
  out.push(s);
  const request = tool === 'Bash' ? { kind: 'command', tool, command: input.command } : { kind: 'edit', tool, path: FILE };
  s = vm.reduce(s, { type: 'permission', requestId: 'p-63', toolId: 'c-63', request }, 3);
  out.push(s);
  for (const [i, ev] of after.entries()) { s = vm.reduce(s, ev, 4 + i); out.push(s); }
  return out;
}
const callOf = (s) => s.items.find((it) => it.kind === 'tool');
const askOf = (s) => s.items.find((it) => it.kind === 'permission') || null;
/* What chat.js tells HR.holds of the call's request: none while its card is not drawn, else whether it is answered and
   whether its id is among the folded ones. */
const facts = (s, folded = []) => {
  const call = callOf(s);
  const ask = call.permissionItem ? s.items.find((it) => it.id === call.permissionItem) : null;
  return ask ? { decided: !!ask.decision, folded: folded.includes(ask.requestId) } : null;
};

/* A row's head as the page builds it (chat.js create 'tool'): a button in the tab order with its arrow, its tab index
   the attribute's, as a browser keeps them. */
function row() {
  const kid = (cls) => ({ className: cls, hidden: false, classList: { contains: (c) => cls.split(' ').includes(c) } });
  const attrs = { role: 'button', tabindex: '0', 'aria-expanded': 'false', title: 'Show the input and result' };
  const head = {
    attrs, children: [kid('tool-name'), kid('tool-summary'), kid('tool-state'), kid('chev'), kid('tool-act tool-open-diff')],
    getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; },
    hasAttribute: (k) => k in attrs,
    get tabIndex() { return 'tabindex' in attrs ? Number(attrs.tabindex) : -1; }, set tabIndex(v) { attrs.tabindex = String(v); },
  };
  const names = new Set(['tool', 'tl', 'state-running']);
  const el = { classList: { toggle: (c, on) => { if (on) names.add(c); else names.delete(c); }, contains: (c) => names.has(c) } };
  return { el, head, names, chev: head.children[3] };
}

test('an Edit waiting on its own request with its card open is held; folded, answered or run, it is not', () => {
  const [made, asked, settled, done] = steps('claude', 'Edit', EDIT, [
    { type: 'permissionSettled', requestId: 'p-63', decision: 'allowOnce' },
    { type: 'toolResult', id: 'c-63', content: 'The file has been updated.', isError: false },
  ]);
  assert.equal(HR.holds(callOf(made), facts(made)), false, 'before its request comes the row opens as any');
  const call = callOf(asked);
  assert.ok(call.change && call.permissionItem === askOf(asked).id && call.state === 'running', 'the call has its change and names the request it waits on');
  assert.equal(HR.holds(call, null), true, 'held while the page has not drawn the card yet: it shows open');
  assert.equal(HR.holds(call, facts(asked)), true, 'held while the card is open');
  /* Folding is the page's own (chat.js foldedAsks), kept by request id. */
  assert.equal(HR.holds(call, facts(asked, ['p-63'])), false, 'the card folded to its title gives the row back');
  assert.equal(HR.holds(call, facts(asked, ['p-other'])), true, 'another card folded does not');
  assert.equal(callOf(settled).permissionItem, null, 'answered, the call no longer waits on it');
  assert.equal(HR.holds(callOf(settled), facts(settled)), false, 'and its row opens again, its call still running');
  assert.equal(HR.holds(callOf(done), facts(done)), false, 'nor once it has run');
  assert.equal(HR.holds(call, { decided: true, folded: false }), false, 'a request answered on the card no longer holds it');
});

test('a Write, a MultiEdit and an OpenCode edit or patch are held too; a command, a call with no request and a non-call are not', () => {
  const held = (engine, tool, input) => { const s = steps(engine, tool, input)[1]; return HR.holds(callOf(s), facts(s)); };
  assert.equal(held('claude', 'Write', { file_path: FILE, content: 'RATE = 0.07\n' }), true, 'a Write');
  assert.equal(held('claude', 'MultiEdit', { file_path: FILE, edits: [{ old_string: 'A', new_string: 'B' }] }), true, 'a MultiEdit');
  assert.equal(held('opencode', 'edit', { filePath: FILE, oldString: 'A', newString: 'B' }), true, "OpenCode's edit, on the page it shares");
  assert.equal(held('opencode', 'patch', { patchText: '*** Begin Patch\n*** Update File: rates.py\n@@\n-A\n+B\n*** End Patch' }), true, "OpenCode's patch");
  assert.equal(held('claude', 'Bash', { command: 'ls' }), false, 'a command has no change: its row says "Command" and opens as before');
  const auto = steps('claude', 'Edit', EDIT)[0];
  assert.equal(HR.holds(callOf(auto), facts(auto)), false, 'an Edit that runs with no request, as in auto mode');
  assert.equal(HR.holds({ kind: 'text', state: 'running', permissionItem: 'x', change: {} }, null), false, 'only a call');
  assert.equal(HR.holds(null, null), false);
});

test('held, the head is no button, takes no focus, says nothing of opening and has no arrow; given back, it is a button again', () => {
  const r = row();
  HR.paint(r, true);
  assert.ok(r.names.has(HR.HELD), 'the row is marked held');
  assert.equal(r.head.getAttribute('role'), null, 'no button role');
  assert.equal(r.head.hasAttribute('tabindex'), false, 'out of the tab order');
  assert.equal(r.head.tabIndex, -1);
  assert.equal(r.head.getAttribute('aria-expanded'), null, 'neither open nor shut to a screen reader');
  assert.equal(r.head.getAttribute('title'), null, 'no hover title saying what a click shows');
  assert.equal(r.chev.hidden, true, 'no arrow');
  assert.equal(r.head.children[4].hidden, false, "the row's own buttons are left as they are");
  assert.equal(HR.opens(r), false, 'a click on its head opens nothing');
  /* The page writes aria-expanded and the title on each fill before it paints. */
  r.head.setAttribute('aria-expanded', 'false');
  r.head.setAttribute('title', 'Show the input and result');
  HR.paint(r, false);
  assert.ok(!r.names.has(HR.HELD));
  assert.equal(r.head.getAttribute('role'), 'button', 'a button again');
  assert.equal(r.head.tabIndex, 0, 'in the tab order again');
  assert.equal(r.head.getAttribute('aria-expanded'), 'false');
  assert.equal(r.chev.hidden, false, 'with its arrow');
  assert.equal(HR.opens(r), true, 'a click opens it');
  HR.paint(r, false);
  assert.equal(r.head.tabIndex, 0, 'painting it again leaves it so');
  assert.doesNotThrow(() => HR.paint({ el: r.el }, true), 'a row without a head is left alone');
});

test('the page holds a change row while its card is open, draws it again as the card changes, and a click on a held head opens nothing', () => {
  assert.match(PAGE, /const HR = AGENT !== 'Codex' && window\.ClaudeRowWaits \? window\.ClaudeRowWaits : null;/, "on a Claude Code or OpenCode page, not on Codex's");
  const fillAt = PAGE.indexOf('if (HR) HR.paint(entry, HR.holds(item, card), freed);');
  assert.ok(fillAt > 0, "a call's row is painted with the facts of the card it waits on");
  const headAria = PAGE.lastIndexOf("else entry.head.setAttribute('aria-expanded', entry.open ? 'true' : 'false');", fillAt);
  const headTitle = PAGE.lastIndexOf("else if (entry.reqFold && !entry.reqFold.hidden) entry.head.title", fillAt);
  assert.ok(headAria > 0 && headTitle > headAria && fillAt > headTitle, 'after the row has written its aria-expanded and its title, which a held row drops');
  assert.ok(fillAt < PAGE.indexOf("case 'subagent':", fillAt), "in the call's part of fill");
  assert.match(PAGE, /if \(HR && item\.toolItem && entry\.holdsCall !== \(!decided && !folded\)\) \{\n\s*entry\.holdsCall = !decided && !folded;\n\s*const call = nodes\.get\(item\.toolItem\);\n\s*if \(call && call\.item\) fill\(call, call\.item\);/,
    "the card draws its call's row again once it is drawn, folded, unfolded or answered");
  const foldAt = PAGE.indexOf("const folded = !decided && foldedAsks.includes(item.requestId);");
  assert.ok(foldAt > 0 && PAGE.indexOf('entry.holdsCall !== (!decided && !folded)') > foldAt, 'after the card knows whether it is folded');
  assert.match(PAGE, /if \(entry && entry\.head === toolHead && !entry\.el\.classList\.contains\('asking'\) && \(!HR \|\| HR\.opens\(entry\)\)\) \{ entry\.touched = true; setOpen\(entry, !entry\.open\); fill\(entry, entry\.item\); \}/,
    'a click on a held head, or Enter or Space on it, which the page turns into a click, opens nothing');
});

test("its style: the pointer over a held head is the page's own, not the hand, and the row's change is not drawn, on a Claude Code or OpenCode page", () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-card > \.tool-head \{\s*cursor: auto;\s*\}/, 'as over the text around it, as the panel\'s head of such a row has it');
  assert.match(rules, /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-card > \.tool-body \{\s*display: none;\s*\}/, 'even on a row opened before its request came');
  assert.equal(HR.HELD, 'waits-card', 'the class the style sheet names');
  assert.ok(at('claude-row-waits.css') > at('chat.css'), "after chat.css, whose pointer for a call's head it replaces");
  assert.ok(at('claude-row-waits.js') >= 0 && at('claude-row-waits.js') < at('chat.js'), 'the page loads the script before chat.js');
});

test('a command\'s row shows its command while its request waits folded to its title, as the panel\'s Bash row does, though it has no change', () => {
  const RW = require('../../media/claude-row-waits.js');
  assert.equal(RW.waitsFolded({ decided: false, folded: true }), true);
  assert.equal(RW.waitsFolded({ decided: false, folded: false }), false);
  assert.equal(RW.waitsFolded({ decided: true, folded: true }), false);
  assert.equal(RW.waitsFolded(null), false);
  const page = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(page, /const heldShut = waiting && !\(HR && HR\.waitsFolded\(card\)\);/);
});
