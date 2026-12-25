// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the one way into Bypass permissions on a Claude Code page: its row in the mode menu, which asks VS Code's
 * warning first (src/ui/chat-panel.js confirmOption, src/host/claude-bypass-ask.js). Enter switches, with the
 * confirmation the conversation needs (src/engines/claude/conversation.js setOption); Cancel, or closing the warning,
 * leaves the mode as it was. Shift+Tab passes over the mode (media/chat.js stepMode). The menu draws the row's icon
 * and name in the theme's error colour, the mode in use too, and the mode button under the box keeps its colours.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { BYPASS_ASK } = require('../../src/host/claude-bypass-ask');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = chatText.script();

/* A conversation of `engine` in mode `mode`, recording its setOption() calls. */
function conversation(engine, mode) {
  const c = {
    id: '9d0a5b1e-0000-4000-8000-00000000b4b5', engine, cwd: '/w', calls: [], mode,
    on: () => () => {}, send: async () => {}, abort() {}, setModel: async () => {},
    options: () => [{ id: 'mode', name: 'Permission mode', value: c.mode, values: ['default', 'acceptEdits', 'plan', 'bypassPermissions'].map((value) => ({ value, name: value })) }],
    setOption: async (id, value, o) => { c.calls.push(o === undefined ? [id, value] : [id, value, o]); if (id === 'mode') c.mode = value; },
  };
  return c;
}
/* A ready chat panel of conversation `c` in a window whose warning is answered with `warning`. */
async function panelOf(c, warning) {
  const vscode = createFakeVscode({ warning });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond: () => {} });
  panel.fromPage({ type: 'ready' });
  await settle();
  return { vscode, panel, chat };
}
const modeSent = (panel) => panel.posted.filter((m) => m.type === 'options').pop().options.find((o) => o.id === 'mode').value;

test('picking Bypass permissions asks VS Code\'s warning, with Enter as its one button besides the Cancel VS Code adds', async () => {
  const c = conversation('claude', 'default');
  const { vscode, panel, chat } = await panelOf(c, undefined);
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'bypassPermissions', pick: 1 });
  await settle();
  assert.deepEqual(vscode.rec.warnings, [[BYPASS_ASK.title, { modal: true, detail: BYPASS_ASK.detail }, 'Enter']]);
  assert.equal(BYPASS_ASK.title, 'Enter Bypass permissions?');
  assert.match(BYPASS_ASK.detail, /run every command without asking, including editing or deleting files, running scripts, and accessing the internet\./);
  assert.match(BYPASS_ASK.detail, /carry out requests from other conversations without asking\./);
  assert.match(BYPASS_ASK.detail, /switch back at any time from the same menu\./);
  assert.match(BYPASS_ASK.detail, /Enter switches to Bypass permissions; Cancel keeps the current mode\.$/);
  chat.dispose();
});

test('Cancel, or the warning closed, leaves the mode as it was, and the page is told so', async () => {
  const c = conversation('claude', 'acceptEdits');
  const { panel, chat } = await panelOf(c, undefined);
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'bypassPermissions', pick: 1 });
  await settle();
  assert.deepEqual(c.calls, [], 'the conversation is not asked to switch');
  assert.equal(modeSent(panel), 'acceptEdits', 'the page gets the mode back');
  chat.dispose();
});

test('Enter switches, the pick going with the confirmation the conversation needs', async () => {
  const c = conversation('claude', 'default');
  const { panel, chat } = await panelOf(c, 'Enter');
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'bypassPermissions', pick: 1 });
  await settle();
  assert.deepEqual(c.calls, [['mode', 'bypassPermissions', { confirmed: true }]]);
  assert.equal(modeSent(panel), 'bypassPermissions');
  chat.dispose();
});

test('other modes, and another agent\'s pick, ask nothing', async () => {
  const c = conversation('claude', 'default');
  const { vscode, panel, chat } = await panelOf(c, undefined);
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'plan', pick: 1 });
  await settle();
  assert.deepEqual([vscode.rec.warnings, c.calls], [[], [['mode', 'plan']]]);
  chat.dispose();
  const o = conversation('opencode', 'default');
  const other = await panelOf(o, undefined);
  other.panel.fromPage({ type: 'setOption', id: 'mode', value: 'bypassPermissions' });
  await settle();
  assert.deepEqual([other.vscode.rec.warnings, o.calls], [[], [['mode', 'bypassPermissions']]]);
  other.chat.dispose();
});

test('a supervisor\'s page offers Bypass permissions as any page does, and its pick asks the same warning', async () => {
  const c = conversation('claude', 'default');
  const vscode = createFakeVscode({ warning: 'Enter' });
  const panel = createFakePanel();
  const supervisor = { badge: () => ({ mode: 'auto', ui: '' }), of: () => ['claude-code:9d0a5b1e-0000-4000-8000-00000000b4b6'], onDidChange: () => ({ dispose() {} }), open: async () => ({}) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond: () => {}, supervisor });
  panel.fromPage({ type: 'ready' });
  await settle();
  const mode = panel.posted.filter((m) => m.type === 'options').pop().options.find((o) => o.id === 'mode');
  const row = mode.values.find((v) => v.value === 'bypassPermissions');
  assert.ok(row && !row.disabledBy, 'listed, not greyed');
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'bypassPermissions', pick: 1 });
  await settle();
  assert.deepEqual([vscode.rec.warnings.length, c.calls], [1, [['mode', 'bypassPermissions', { confirmed: true }]]]);
  chat.dispose();
  /* Nothing in the page's mode menu reads whether the conversation is a supervisor. */
  const menu = PAGE.slice(PAGE.indexOf('  function renderModeMenu() {'), PAGE.indexOf('  let modeByKeys = false;'));
  assert.ok(menu.length > 100 && !/supervis|steward/i.test(menu), 'the menu is drawn the same for every conversation');
});

test('Shift+Tab passes over Bypass permissions, from any mode, and asks nothing', () => {
  const C = require('../../media/composer.js');
  assert.match(PAGE, /const ring = sel \? \[\.\.\.sel\.options\]\.filter\(\(o\) => !o\.disabled && o\.value !== 'bypassPermissions'\)\.map\(\(o\) => o\.value\) : \[\];\n\s*const next = sel && !sel\.hidden && !sel\.disabled \? C\.nextMode\(ring, sel\.value\) : null;/);
  const all = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'];
  const ring = all.filter((m) => m !== 'bypassPermissions');
  const seen = all.map((m) => C.nextMode(ring, m));
  assert.deepEqual(seen, ['acceptEdits', 'plan', 'auto', 'default', 'default'], 'from each mode, Bypass permissions among them, the next is never it');
});

test('the menu draws Bypass permissions\' icon and name in the theme\'s error colour, in use or not, over the rules for the other rows', () => {
  for (const [sheet, look] of [['chat-composer.css', ''], ['claude-menu-inks.css', 'body[data-look="panel"] ']]) {
    const rules = css.rulesOf(read(sheet));
    for (const part of ['.menu-name', '> :first-child']) {
      const sel = `${look}.mode-menu .mode-row[data-mode="bypassPermissions"] ${part}`;
      assert.equal(css.of(rules, sel).color, 'var(--vscode-errorForeground)', `${sheet}: ${part}`);
    }
  }
  const inks = css.rulesOf(read('claude-menu-inks.css'));
  const at = (sel) => inks.findIndex((r) => r.selector === sel);
  const red = 'body[data-look="panel"] .mode-menu .mode-row[data-mode="bypassPermissions"] .menu-name';
  for (const other of ['body[data-look="panel"] .mode-menu .mode-row.current .menu-name', 'body[data-look="panel"] .mode-menu .mode-row .menu-name']) {
    const order = css.compare(css.specificity(red), css.specificity(other));
    assert.ok(order > 0 || (order === 0 && at(red) > at(other)), `outranks ${other}`);
  }
  const redIcon = 'body[data-look="panel"] .mode-menu .mode-row[data-mode="bypassPermissions"] > :first-child';
  const usedIcon = 'body[data-look="panel"] .mode-menu .mode-row.current > :first-child';
  assert.ok(at(redIcon) > inks.findIndex((r) => r.selector === 'body[data-look="panel"] .mode-menu .mode-row.current > :is(:first-child, .codicon-check)'), 'after the rule for the mode in use');
  assert.ok(css.compare(css.specificity(redIcon), css.specificity(usedIcon)) >= 0);
});

test('the mode button under the box has no rule for Claude Code\'s Bypass permissions', () => {
  for (const sheet of fs.readdirSync(path.join(ROOT, 'media')).filter((f) => f.endsWith('.css'))) {
    const rules = css.rulesOf(read(sheet)).filter((r) => /\.mode-pick\b/.test(r.selector) && r.selector.includes('bypassPermissions'));
    assert.deepEqual(rules.map((r) => r.selector), [], sheet);
  }
});
