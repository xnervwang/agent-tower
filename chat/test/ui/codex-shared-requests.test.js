// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Codex conversation's page asks for an answer as the three agents' pages share it, the Claude Code
 * panel's new look: a permission request's card and its question in that panel's words, a question Codex asks on Claude
 * Code's card (drawn without throwing on the page's own elements), an MCP server's form as that panel draws one, a plan
 * Codex proposes as a row of the turn, Implement this plan? as that panel's request about a plan, and the message box
 * staying under a request. What only Codex has (its answers, Elevated Risk, an MCP tool's parameters, the line counting
 * down to Codex's own answer) stays.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = read('chat.js');
const CSS = read('chat.css');
const TL = read('codex-timeline.js');
const TL_CSS = read('codex-timeline.css');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const page = (entries, more = {}) => CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, ...more });

/* An element's children, once it has them all, as the page's own elements give them: a list one can index and walk,
   with no array methods (an HTMLCollection). */
function liveChildren(node) {
  const list = node.children;
  Object.defineProperty(node, 'children', { get: () => { const out = { length: list.length, [Symbol.iterator]: () => list[Symbol.iterator]() }; list.forEach((c, i) => { out[i] = c; }); return out; } });
  return node;
}

test("a question Codex asks is drawn without throwing on the page's own elements, as Claude Code's card", () => {
  const schema = { type: 'object', required: ['date_format'], properties: { date_format: { type: 'string', title: 'Date format', description: 'Which date format should the report use?',
    oneOf: [{ const: 'ISO 8601 (Recommended)', title: 'ISO 8601 (Recommended)' }, { const: 'US', title: 'US' }] } } };
  const item = vm.reduceAll([{ type: 'userMessage', text: 'Report.', at: 1 }, { type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', schema, message: 'Which date format should the report use?', at: 2 }],
    codex(), 3).items.find((it) => it.kind === 'question');
  const entry = { el: el('div', 'question cc-ask'), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
    submit: el('button', 'primary q-submit', 'Submit answer'), cancel: el('button', 'q-cancel', 'Cancel'), inputs: [], ccAsk: true, item };
  const box = el('fieldset', 'q-field');
  for (const o of item.fields[0].options) {
    const label = el('label', 'q-option');
    const i = el('input');
    i.type = 'radio';
    i.value = o.value;
    label.append(i, el('span', null, o.label));
    liveChildren(label);
    entry.inputs.push(i);
    box.append(label);
  }
  entry.form.append(box);
  liveChildren(box);
  entry.el.append(entry.heading, entry.form, entry.actions);
  const log = el('div', 'log');
  log.root = true;
  log.append(entry.el);
  assert.doesNotThrow(() => page([entry]).paintRequest(entry, item), "a list of the page's own has no find()");
  assert.equal(findIn(entry.el, /\bcx-q-rec\b/), undefined, 'its words as Codex gave them, Recommended among them');
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| \(AGENT === 'Codex' && !cxOwn\)\) ccAskCard\(entry\);/, "on Claude Code's card");
});

test("a Codex permission request asks in the Claude Code panel's words, on the card the other agents' pages ask on", () => {
  assert.equal(typeof CT.askWords, 'function');
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: 'Run the test suite', command: 'npm test' }), { label: 'Allow this command?', tool: '', desc: 'Run the test suite' });
  assert.deepEqual(CT.askWords({ heading: 'Edit files', title: 'Allow Codex to edit the following file?', path: '/w/NOTES.md' }), { label: 'Make this edit to', tool: 'NOTES.md?' });
  assert.match(PAGE, /if \(cxAsk\) Object\.assign\(lines, cxAsk\);/);
  assert.ok(CSS.includes('\nbody .permission:not(.settled),\nbody .question:not(.settled) {\n  padding: 12px;'), "the raised card of the other agents' pages");
  assert.doesNotMatch(CSS, /body:not\(\[data-agent="Codex"\]\) \.(?:permission|question|perm-)/, 'no rule of it kept from a Codex page');
  assert.doesNotMatch(TL_CSS, /cx-request-open #composer \{\n  display: none;/, 'the message box stays under it');
  assert.ok(!TL.includes("'cx-req-acts'") && !TL.includes("'cx-cmd-toggle'") && !TL.includes("'cx-req-files'"), "none of Codex's own page's buttons, command box or file list over it");
  assert.doesNotMatch(PAGE, /if \(entry && AGENT === 'Codex'\) return;/, 'the number keys answer it');
});

test("an MCP server's form on a Codex page is the Claude Code panel's form: its question, its words, its fields, Send and Decline, no row once answered", () => {
  assert.match(TL, /`MCP server \\u201c\$\{form\.name\}\\u201d asks for your input`/);
  assert.match(TL, /put\(entry\.submit, 'Send'\);/);
  assert.match(TL, /entry\.cxFormDecline = el\('button', 'cx-form-decline', 'Decline'\);/);
  assert.match(TL, /if \(item\.decision\) entry\.el\.hidden = true;/);
  assert.match(PAGE, /entry\.formLook = cxOwn && item\.server !== 'codex_settings';/);
  assert.match(PAGE, /const none = el\('option', '', 'Choose\\u2026'\);/);
  assert.equal(CT.heldCalls([{ id: 'q', kind: 'question', server: 'ledger', turn: 't' }, { id: 'm', kind: 'tool', state: 'running', turn: 't', mcp: { server: 'ledger' } }]).size, 0,
    'the call that asked for it shows while it waits');
});

test("a plan Codex proposes is a row of the turn that opens it, and Implement this plan? is asked as the Claude Code panel asks about a plan", () => {
  assert.match(PAGE, /if \(style === 'plan' && AGENT === 'Codex'\) \{ createPlanRow\(entry\); return; \}/);
  assert.match(PAGE, /entry\.el = el\('div', 'tool tl bare-row plan-row'\);/);
  const box = el('div', 'implement-ask');
  box.append(el('div', 'implement-q'), el('button', 'implement-yes'), el('button', 'implement-no'));
  const saved = global.document;
  global.document = fakeDocument({ implementAsk: box, planToggle: el('button'), input: el('textarea'), composer: el('form') });
  try {
    page([]);
    assert.deepEqual([findIn(box, /\bcx-impl-yes\b/).dataset.key, findIn(findIn(box, /\bcx-impl-no\b/), /\bperm-key\b/).textContent], ['1', '2'], 'its answers numbered as a request\'s are');
    assert.equal(findIn(box, /\bcx-impl-skip\b/), undefined);
  } finally { global.document = saved; }
});

test("what only Codex has stays on its requests: Elevated Risk, an MCP tool's parameters, and the line counting down to Codex's own answer", () => {
  const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), detail: el('pre', 'perm-detail'), actions: el('div', 'perm-actions'), decide: [] };
  const label = el('span', 'perm-label', 'Allow Ledger to run delete_rows tool?');
  entry.heading.append(label);
  entry.el.append(entry.heading, entry.detail, entry.actions);
  const log = el('div', 'log');
  log.root = true;
  log.append(entry.el);
  entry.item = { id: 'p', kind: 'permission', requestId: 'r', request: { heading: 'Ledger', tool: 'mcp__ledger__delete_rows', title: 'Allow Ledger to run delete_rows tool?', riskLevel: 'high', params: [{ name: 'table', label: 'Table', value: 'rows' }] } };
  page([entry]).paintRequest(entry, entry.item);
  assert.equal(findIn(label, /\bcx-risk-mark\b/).textContent, 'Elevated Risk');
  assert.ok(findIn(entry.el.parent, /\bcx-params\b/), 'its parameters');
  assert.doesNotMatch(TL_CSS, /\.cx-asking \.q-self/, 'the countdown line is drawn');
  fire(entry.el, 'click');
});
