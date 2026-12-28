// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode of an Antigravity conversation on its chat page: agy's mode config option (Default, Accept edits, Auto and
 * Plan), which the conversation gives as its `mode` option, is shown in the message box's mode picker with each mode's
 * line as its tooltip and the mode in use picked, as the page shows a Claude Code conversation's, and each mode has an
 * icon of its own on the mode pill. The page's code is taken from chat.js as it is (page-text.js) and run on the
 * options the chat panel sends; the OpenCode page's own permission modes (applyMode) are not taken for it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const PAGE = require('./page-text').script();

const slice = (from, to) => {
  const at = PAGE.indexOf(from);
  const end = PAGE.indexOf(to, at);
  assert.ok(at >= 0 && end > at, `chat.js has ${from}`);
  return PAGE.slice(at, end);
};
/* agy's modes as the conversation's `mode` option gives them, with its thinking level. */
const AGY_MODES = [
  { value: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' },
  { value: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
  { value: 'auto', name: 'Auto', description: 'Approve edits and safe commands; ask before irreversible actions.' },
  { value: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' },
];
const OPTIONS = [{ id: 'mode', name: 'Mode', value: 'accept-edits', values: AGY_MODES },
  { id: 'effort', name: 'Thinking Level', value: 'high', values: ['low', 'medium', 'high', 'xhigh'].map((value) => ({ value, name: value })) }];

function picker() {
  return { hidden: true, kids: [], dataset: {}, title: '', value: '', parentElement: null, replaceChildren(...kids) { this.kids = kids; } };
}
/* The page's applyOptions() on an `agent` page, with the OpenCode permission modes on (perm.shown) or off. */
function applied(agent, permShown) {
  const ctx = { AGENT: agent, perm: { shown: permShown, auto: false, bypass: false }, lastOptions: [], optionSels: { mode: picker(), effort: picker(), channel: picker() },
    option: (value, name) => ({ value, name, title: '' }), SP: null, X: null, MPK: null, CX: null,
    C: { permissionModes: () => ({ entries: [{ value: 'build', name: 'Ask' }], value: 'build' }), AUTO: 'build:auto', claudeModes: (v) => v },
    paintModelBtn() {}, modelWaits() {}, paintRing() {}, modelMenu: { hidden: true }, renderModelMenu() {}, paintModePill() {}, modeMenu: { hidden: true },
    renderModeMenu() {}, paintTurnControls() {}, ST: null };
  vm.createContext(ctx);
  vm.runInContext(`${slice('  function applyMode() {', "  /* ---------- the mode pill's menu ---------- */").replace('let modePolicy = null;', 'var modePolicy = null;')}\nthis.applyOptions = applyOptions;`, ctx);
  ctx.applyOptions(OPTIONS);
  return ctx.optionSels.mode;
}

test("an Antigravity page shows agy's modes in the mode picker, each with its line, the one in use picked", () => {
  for (const permShown of [false, true]) {
    const mode = applied('Antigravity', permShown);
    assert.equal(mode.hidden, false, `perm.shown ${permShown}`);
    assert.deepEqual(mode.kids.map((o) => [o.value, o.name, o.title]), AGY_MODES.map((m) => [m.value, m.name, m.description]));
    assert.equal(mode.value, 'accept-edits');
    assert.equal(mode.title, 'Mode: Accept edits');
  }
});

test("an OpenCode page keeps its own permission modes in that picker", () => {
  assert.deepEqual(applied('OpenCode', true).kids.map((o) => o.value), ['build']);
});

test("each of agy's modes has an icon of its own on the mode pill", () => {
  const icons = vm.runInNewContext(`(() => { ${slice('  const MODE_ICONS = ', '\n  function modeIcon(')}; return MODE_ICONS; })()`);
  assert.deepEqual(AGY_MODES.map((m) => [m.value, icons[m.value] || 'robot']), [['default', 'hand'], ['accept-edits', 'code'], ['auto', 'auto'], ['plan', 'plan']],
    'the same icons as the Claude Code modes they match: ask, accept edits, auto and plan');
});
