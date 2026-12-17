// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff in the head of a change's row while its permission request waits with its card folded to its title, on a
 * Claude Code or OpenCode page, as the Claude Code panel's new look has it then (media/claude-row-waits.js opensDiff,
 * wired in media/chat.js fill): there with the card folded, not with it open, as before; a Codex page's row as it was;
 * 6px before a write's count of its lines as before a change's counts (claude-row-waits.css). What it opens is the
 * request's change, the file not having been changed yet (src/host/tool-diff.js, the panel's openToolDiff). The rows
 * come from the view model as the engine's events make them. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const HR = require('../../media/claude-row-waits.js');
const { toolDiffSides } = require('../../src/host/tool-diff');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { fileChange } = require('../../../src/engines/claude/edit-preview.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const NOW = 'BASE = 1\nLEVEL = 3  # was 2\n';
/* An edit whose new text is in the file as it is now, inside the text it replaces: the file before the edit cannot be
   worked out from the file now by putting the old text back, which is what a call that has run is read by. */
const EDIT = { old_string: 'LEVEL = 3  # was 2', new_string: 'LEVEL = 3', replace_all: false };
const MADE = 'BASE = 1\nLEVEL = 3\n';

/* The view model of an `engine` page through a call of `tool` with `input` that asks for permission (with `diff` as the
   request's, where given), then `after` (engine events): the state after each. */
function steps(engine, tool, input, { diff, after = [] } = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-583' }, 1);
  const out = [];
  s = vm.reduce(s, { type: 'toolCall', id: 'c-583', name: tool, input }, 2);
  out.push(s);
  const request = { kind: 'edit', tool, path: input.file_path, ...(diff ? { diff } : {}) };
  s = vm.reduce(s, { type: 'permission', requestId: 'p-583', toolId: 'c-583', request }, 3);
  out.push(s);
  for (const [i, ev] of after.entries()) { s = vm.reduce(s, ev, 4 + i); out.push(s); }
  return out;
}
const callOf = (s) => s.items.find((it) => it.kind === 'tool');
const nodesOf = (s) => new Map(s.items.map((it) => [it.id, { item: it }]));
/* The card of the request in state `s` as the page knows it, folded or not. */
const cardIn = (s, folded) => HR.cardOf(callOf(s), nodesOf(s), folded ? ['p-583'] : []);

/* What fill sets the row's Open diff hidden to, run as the page's own line. */
const HIDDEN = /if \(entry\.diffAct\) entry\.diffAct\.hidden = ([^;\n]+);/.exec(PAGE);
const hiddenOf = HIDDEN ? new Function('P', 'HR', 'item', 'card', 'AGENT', `return ${HIDDEN[1]};`) : null;

test('opensDiff: a Claude Code page\'s row of an edit or a write, freed by its folded card, has Open diff', () => {
  for (const [tool, input] of [['Edit', { file_path: '/w/a.py', ...EDIT }], ['Write', { file_path: '/w/b.py', content: 'X = 1\nY = 2\n' }],
    ['MultiEdit', { file_path: '/w/a.py', edits: [EDIT] }]]) {
    const [made, asked, settled, done] = steps('claude', tool, input, {
      after: [{ type: 'permissionSettled', requestId: 'p-583', decision: 'allow' }, { type: 'toolResult', id: 'c-583', content: 'The file has been updated successfully.' }],
    });
    const call = callOf(asked);
    assert.ok(call.permissionItem && call.state === 'running' && call.change, `${tool}: the call waits with its change`);
    assert.equal(HR.opensDiff(call, cardIn(asked, false), 'Claude Code'), false, `${tool}: not with the card open, which holds the row`);
    assert.equal(HR.opensDiff(call, cardIn(asked, true), 'Claude Code'), true, `${tool}: with the card folded to its title`);
    assert.equal(HR.opensDiff(call, null, 'Claude Code'), false, `${tool}: not before the page has drawn the card`);
    assert.equal(HR.opensDiff(call, { decided: true, folded: true }, 'Claude Code'), false, `${tool}: not once the card is answered`);
    assert.equal(HR.opensDiff(callOf(made), cardIn(made, true), 'Claude Code'), false, `${tool}: not before the request comes`);
    assert.equal(HR.opensDiff(callOf(settled), cardIn(settled, true), 'Claude Code'), false, `${tool}: nor once answered, which P.opensDiff then has`);
    assert.equal(HR.opensDiff(callOf(done), cardIn(done, true), 'Claude Code'), false, `${tool}: nor once run`);
    assert.equal(HR.opensDiff(call, cardIn(asked, true), 'OpenCode'), true, `${tool}: an OpenCode page's row too`);
    assert.equal(HR.opensDiff(call, cardIn(asked, false), 'OpenCode'), false, `${tool}: there not with the card open either`);
    assert.equal(HR.opensDiff(call, cardIn(asked, true), 'Codex'), false, `${tool}: and a Codex page's`);
  }
  const [, bash] = steps('claude', 'Bash', { command: 'ls' });
  assert.equal(HR.opensDiff(callOf(bash), cardIn(bash, true), 'Claude Code'), false, 'a command has no change to open');
  assert.equal(HR.opensDiff(null, null, 'Claude Code'), false);
});

test('fill hides Open diff on a waiting row only while its card is open, on a Claude Code or OpenCode page', () => {
  assert.ok(hiddenOf, 'the line that sets it');
  const [, asked, settled, done] = steps('claude', 'Edit', { file_path: '/w/a.py', ...EDIT }, {
    after: [{ type: 'permissionSettled', requestId: 'p-583', decision: 'allow' }, { type: 'toolResult', id: 'c-583', content: 'The file has been updated successfully.' }],
  });
  const call = callOf(asked);
  assert.equal(hiddenOf(P, HR, call, cardIn(asked, false), 'Claude Code'), true, 'hidden with the card open');
  assert.equal(hiddenOf(P, HR, call, cardIn(asked, true), 'Claude Code'), false, 'shown with it folded');
  assert.equal(hiddenOf(P, HR, call, null, 'Claude Code'), true, 'hidden before the card is drawn');
  assert.equal(hiddenOf(P, HR, callOf(settled), cardIn(settled, false), 'Claude Code'), false, 'shown once answered, as before');
  assert.equal(hiddenOf(P, HR, callOf(done), cardIn(done, false), 'Claude Code'), false, 'and once run');
  assert.equal(hiddenOf(P, HR, call, cardIn(asked, true), 'OpenCode'), false, 'an OpenCode page\'s waiting row has it with the card folded');
  assert.equal(hiddenOf(P, HR, call, cardIn(asked, false), 'OpenCode'), true, 'and not with it open');
  assert.equal(hiddenOf(P, HR, call, cardIn(asked, true), 'Codex'), true, 'nor a Codex page\'s');
  assert.equal(hiddenOf(P, null, call, null, 'Claude Code'), true, 'without the module, as before');
});

test('fill reads the card once, before the line, in the same call\'s painting', () => {
  const card = PAGE.indexOf('const card = HR ? HR.cardOf(item, nodes, foldedAsks) : null;');
  const tool = PAGE.lastIndexOf("case 'tool': {", card);
  const line = PAGE.indexOf('if (entry.diffAct) entry.diffAct.hidden = ', card);
  const next = PAGE.indexOf("\n      case '", card);
  assert.ok(tool > 0 && card > tool && line > card && (next < 0 || line < next), JSON.stringify({ tool, card, line, next }));
  assert.equal(PAGE.indexOf("\n      case '", tool + 1) > card, true, 'the card is read in the same case as the line');
  assert.equal(PAGE.split('HR.cardOf(').length - 1, 1, 'the card is read in one place');
});

test('its place: 6px before a write\'s count of its lines, as before a change\'s counts, after the sheets that place it', () => {
  const rules = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(rules('claude-row-waits.css'), /body:not\(\[data-agent="Codex"\]\) \.tool\.waits-folded > \.tool-head:has\(> \.tool-state\.write-lines\) > \.tool-act\.tool-open-diff:not\(\[hidden\]\) \{\s*margin-right: 6px;\s*\}/);
  assert.match(rules('claude-open-diff.css'), /body:not\(\[data-agent="Codex"\]\) \.tool-head:has\(> \.tool-state > :is\(\.n-add, \.n-del\)\) > \.tool-act\.tool-open-diff:not\(\[hidden\]\) \{\s*margin-right: 6px;\s*\}/,
    'the counts\' rule it matches');
  assert.match(rules('claude-row-look.css'), /body:not\(\[data-agent="Codex"\]\) \.tool-head > \.tool-act:is\(\.tool-open-diff, \.tool-copy\):not\(\[hidden\]\) \{[^}]*margin: 0 2px 0 0;/,
    'the rule whose 2px it replaces, by a selector of more classes');
  for (const sheet of ['claude-row-look.css', 'claude-open-diff.css']) assert.ok(at('claude-row-waits.css') > at(sheet), `after ${sheet}`);
});

test('a waiting call opens its request\'s change: the file as it is against the file with the change made', () => {
  const diff = { path: '/w/levels.py', before: NOW, after: MADE };
  const [, asked, settled] = steps('claude', 'Edit', { file_path: '/w/levels.py', ...EDIT }, { diff, after: [{ type: 'permissionSettled', requestId: 'p-583', decision: 'allow' }] });
  const call = callOf(asked);
  assert.deepEqual(toolDiffSides(call, NOW, diff), { before: NOW, after: MADE, whole: true });
  /* Without the request's diff, the call's own strings: the file now is not read as having the change made. */
  assert.deepEqual(toolDiffSides(call, NOW), { before: EDIT.old_string, after: EDIT.new_string, whole: false });
  assert.deepEqual(toolDiffSides(call, null), { before: EDIT.old_string, after: EDIT.new_string, whole: false });
  /* A request whose diff is only the call's strings, as the engine gives one whose whole file it cannot work out. */
  assert.deepEqual(toolDiffSides(call, NOW, { path: '/w/levels.py', before: EDIT.old_string, after: EDIT.new_string }),
    { before: EDIT.old_string, after: EDIT.new_string, whole: false });
  /* Once answered, the call is read as one that has run, as before. */
  assert.equal(callOf(settled).permissionItem, null);
  assert.deepEqual(toolDiffSides(callOf(settled), MADE), { before: NOW, after: MADE, whole: true });
  /* A Write: against the file the request says it replaces; a new one against nothing. */
  const write = { file_path: '/w/levels.py', content: MADE };
  const [, wrote] = steps('claude', 'Write', write, { diff: { path: '/w/levels.py', before: NOW, after: MADE } });
  assert.deepEqual(toolDiffSides(callOf(wrote), NOW, { path: '/w/levels.py', before: NOW, after: MADE }), { before: NOW, after: MADE, whole: true });
  const [, made] = steps('claude', 'Write', { file_path: '/w/new.py', content: 'A = 1\n' });
  assert.deepEqual(toolDiffSides(callOf(made), null), { before: '', after: 'A = 1\n', whole: true });
});

test('the panel opens a waiting edit\'s request\'s change, worked out by the engine from the file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folded-open-diff-'));
  const file = path.join(dir, 'levels.py');
  fs.writeFileSync(file, NOW);
  const input = { file_path: file, ...EDIT };
  const diff = fileChange('Edit', input);
  assert.deepEqual(diff, { path: file, before: NOW, after: MADE }, 'the engine\'s diff for the request');
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    chat.state = steps('claude', 'Edit', input, { diff })[1];
    const id = callOf(chat.state).id;
    await chat.openToolDiff(id);
    const shown = vscode.rec.commands.filter((c) => c[0] === 'vscode.diff');
    assert.equal(shown.length, 1, 'vscode.diff ran once');
    assert.equal(shown[0][3], 'levels.py (Claude’s edit)', 'the whole file\'s diff');
    const doc = (uri) => vscode.rec.providers.get('agenttowerchat-diff').provideTextDocumentContent(uri);
    assert.deepEqual([doc(shown[0][1]), doc(shown[0][2])], [NOW, MADE]);
    assert.equal(fs.readFileSync(file, 'utf8'), NOW, 'the file is left as it is');
  } finally { chat.dispose(); }
});

test('an OpenCode edit or write waiting with its card folded has Open diff, which opens the request\'s whole file', () => {
  const FILE = path.join(os.tmpdir(), 'levels.py');
  const edited = { path: FILE, before: NOW, after: NOW.replace('LEVEL = 3  # was 2', 'LEVEL = 4') };
  const made = { path: FILE, before: '', after: 'LEVEL = 4\n' };
  for (const [tool, input, kind, whole] of [
    ['edit', { filePath: FILE, oldString: 'LEVEL = 3  # was 2', newString: 'LEVEL = 4' }, 'edit', edited],
    ['write', { filePath: FILE, content: made.after }, 'write', made],
  ]) {
    const [, asked] = steps('opencode', tool, input, { diff: whole });
    const call = callOf(asked);
    assert.equal(call.change && call.change.kind, kind, `${tool}: the call has its change`);
    assert.equal(HR.opensDiff(call, cardIn(asked, true), 'OpenCode'), true, `${tool}: Open diff with the card folded`);
    assert.equal(HR.opensDiff(call, cardIn(asked, false), 'OpenCode'), false, `${tool}: none with the card open`);
    assert.equal(hiddenOf(P, HR, call, cardIn(asked, true), 'OpenCode'), false, `${tool}: fill shows it`);
    assert.equal(HR.opensDiff(call, cardIn(asked, true), 'Codex'), false, `${tool}: a Codex page's row has none`);
    /* OpenCode's request gives the whole file before and after, which is what opens. */
    assert.deepEqual(toolDiffSides(call, NOW, whole), { before: whole.before, after: whole.after, whole: true }, `${tool}: the request's whole file`);
  }
  /* A request with no diff of its own opens what the call's own strings say. */
  const [, bare] = steps('opencode', 'edit', { filePath: FILE, oldString: 'A', newString: 'B' });
  assert.deepEqual(toolDiffSides(callOf(bare), NOW, null), { before: 'A', after: 'B', whole: false });
});
