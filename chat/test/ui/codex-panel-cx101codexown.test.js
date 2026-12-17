// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three things a Codex page draws as Codex's own page does, the other agents' pages left as they are:
 *  - a reply's table at least as wide as the reply, with no box round it, a line under its head and between its rows
 *    (chat/media/codex-messages.css, over chat.css's shared table);
 *  - /copy saying what it copied in a grey line in the conversation, not a note over the page (chat/index.js);
 *  - Codex's suggestion of settings standing in the message box's place while it waits, the box out of the page
 *    (chat/media/codex-timeline.js paintSettings, codex-timeline.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const MESSAGES = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
const SHARED = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const TL = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

/* The declarations of the rule with selector `sel` in `css`, or null. */
function rule(css, sel) {
  const at = css.indexOf(`\n${sel} {\n`);
  if (at < 0) return null;
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}

test("a reply's table on a Codex page is at least the reply's width, with no box, a line under its head and between rows", () => {
  const table = rule(MESSAGES, 'body[data-agent="Codex"] .md .md-table > .table-scroll > table');
  assert.ok(table, 'a rule of its own for a Codex page');
  assert.deepEqual([table.display, table.width, table['min-width'], table['max-width'], table.border, table['border-radius'], table.background],
    ['table', 'fit-content', '100%', 'none', 'none', '0', 'none']);
  const cell = rule(MESSAGES, 'body[data-agent="Codex"] .md .md-table > .table-scroll :is(th, td)');
  assert.deepEqual([cell.padding, cell.border], ['0.625em 1.5em 0.625em 0', 'none'], 'room after the words only, a row 2.5 quarters above and below');
  const head = rule(MESSAGES, 'body[data-agent="Codex"] .md .md-table > .table-scroll th');
  assert.deepEqual([head['padding-block'], head['border-bottom'], head['font-size']], ['0.5em', '1px solid var(--at-hairline-strong)', 'inherit']);
  assert.equal(rule(MESSAGES, 'body[data-agent="Codex"] .md .md-table > .table-scroll tr:not(:last-child) > td')['border-bottom'], '1px solid var(--at-box-border)');
  assert.equal(rule(MESSAGES, 'body[data-agent="Codex"] .md .md-table > .table-scroll tbody > tr:last-child > td')['padding-bottom'], '1.5em');
  /* The other pages keep the shared box: chat.css's rules are as they were. */
  const shared = rule(SHARED, 'body .md table');
  assert.deepEqual([shared['border-radius'], shared.background], ['8px', 'var(--at-well)']);
  assert.equal(rule(SHARED, '.md :is(th, td)').padding, '4px 7px');
  assert.equal(rule(SHARED, '.md table').width, 'max-content');
});

/* The host's /copy branch, run with `conv` and stand-ins for the panel and the clipboard. */
function runCopy(engine, items, arg) {
  const at = HOST.indexOf("if (name === 'copy') {");
  assert.ok(at > 0, 'the /copy branch');
  let depth = 0, end = HOST.indexOf('{', at);
  for (let i = end; i < HOST.length; i++) {
    if (HOST[i] === '{') depth++;
    else if (HOST[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  const said = { notes: [], lines: [], clip: [], dispatched: [] };
  const chat = { state: { items }, post: (m) => said.notes.push(m), noteLine: (t) => said.lines.push(t), dispatch: (m) => said.dispatched.push(m) };
  const vscode = { env: { clipboard: { writeText: (t) => { said.clip.push(t); return Promise.resolve(); } } } };
  const { copyPick, copiedLine } = require('../../src/host/transcript.js');
  // eslint-disable-next-line no-new-func
  const run = new Function('name', 'text', 'conv', 'chat', 'vscode', 'copyPick', 'copiedLine', `${HOST.slice(at, end)}\nreturn undefined;`);
  return Promise.resolve(run('copy', arg, { engine }, chat, vscode, copyPick, copiedLine)).then((r) => ({ r, ...said }));
}

test('/copy on a Codex page leaves a grey line in the conversation, a Claude Code page one in its log; an OpenCode page still shows a note', async () => {
  const items = [{ kind: 'text', id: 'a', turn: 1, text: 'first reply' }, { kind: 'text', id: 'b', turn: 2, text: 'two\nlines' }];
  const cx = await runCopy('codex', items, '');
  assert.deepEqual([cx.r, cx.clip, cx.lines, cx.notes], [true, ['two\nlines'], ['Copied to clipboard (9 characters, 2 lines)'], []]);
  const none = await runCopy('codex', [], '');
  assert.deepEqual([none.r, none.lines, none.notes], [false, ['No assistant message to copy'], []], 'what it could not copy, a line too');
  /* A Claude Code page leaves its own grey line in its log, as the panel does (b448). */
  const claude = await runCopy('claude', items, '');
  assert.deepEqual([claude.lines, claude.notes, claude.dispatched.map((d) => [d.kind, d.title])], [[], [], [['localCommand', 'Copied to clipboard (9 characters, 2 lines)']]]);
  const other = await runCopy('opencode', items, '');
  assert.deepEqual([other.lines, other.notes], [[], [{ type: 'note', text: 'Copied to clipboard (9 characters, 2 lines)' }]], 'opencode');
  /* The grey line is no reply: /copy 2 after it copies the same reply as before. */
  const after = await runCopy('codex', [...items, { kind: 'other', otherKind: 'localCommand', title: 'Copied to clipboard (9 characters, 2 lines)' }], '2');
  assert.deepEqual(after.clip, ['first reply']);
});

test("Codex's suggestion of settings stands in the message box's place while it waits, the box out of the page", () => {
  /* The question as the engine sends Codex's codex_settings request, through the view model. */
  const fields = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
  const state = vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'question', requestId: 'q1', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
    schema: { type: 'object', required: Object.keys(fields), properties: fields }, at: 2 }], vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1000);
  const item = state.items.find((it) => it.kind === 'question');
  const settings = CT.settingsRequest(item);
  assert.ok(settings, 'the request is the settings suggestion');
  /* The dock as chat.js lays it out: the card it docks over Work locally, the message box last. */
  const dock = el('div');
  dock.id = 'dock';
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; dock.children.splice(dock.children.indexOf(ref), 0, k); };
  const entry = { el: el('div', 'question docked'), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
    submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel'), item };
  Object.defineProperty(entry.el, 'parentElement', { get() { return this.parent; } });
  entry.el.append(entry.heading, entry.form, entry.actions);
  const where = el('div', 'cx-where');
  const box = el('form');
  box.id = 'composer';
  dock.append(entry.el, where, box);
  const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0, api: { postMessage() {} } });
  pg.paintRequest(entry, item);
  assert.ok(findIn(entry.el, /\bcx-settings-card\b/), 'its card');
  assert.deepEqual(dock.children, [where, entry.el, box], 'under Work locally, right over the message box');
  pg.paintRequest(entry, item);
  assert.deepEqual(dock.children, [where, entry.el, box], 'drawn again, it stays there');
  /* In the log (not docked) it is not moved. */
  const log = el('div');
  const other = { ...entry, el: el('div', 'question') };
  Object.defineProperty(other.el, 'parentElement', { get() { return this.parent; } });
  other.el.append(el('div', 'perm-title'), el('form', 'q-form'), el('div', 'perm-actions'));
  log.append(other.el);
  pg.paintRequest(other, item);
  assert.deepEqual(log.children, [other.el]);
  /* While a waiting one is in the dock the message box gives up its frame and fill, on a Codex page only; its row of
     buttons stays under the card (codex-panel-cx101settings-card.test.js). */
  assert.deepEqual(rule(TL, 'body.cx-tl #dock:has(> .question.cx-settings.cx-asking:not([hidden])) > #composer'),
    { '--box-raised': 'transparent', '--box-at-rest': 'transparent', '--box-mode': 'transparent' });
});
