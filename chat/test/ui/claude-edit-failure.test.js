// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A failed edit's or write's row on a Claude Code or OpenCode page (media/claude-edit-failure.js): which rows say
 * Failed, which sentence a refusal gets and when, the sentences of a read's refusals, the row's boxes, the view
 * model's fields from the engine's result, the line that claude-tool-notes.js draws for them, and where chat.js, the
 * page's files and the style sheet take them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../../media/claude-edit-failure.js');
const N = require('../../media/claude-tool-notes.js');
const vm = require('../../src/ui/view-model');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-edit-failure.css'), 'utf8');
const NOTES_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-tool-notes.css'), 'utf8');

const NOT_FOUND = 'String to replace not found in file.';
const ESCAPES = '\n(note: Edit also tried swapping \\uXXXX escapes and their characters; neither form matched, so the mismatch is likely elsewhere in old_string. Re-read the file and copy the exact surrounding text.)';
const repeated = (n, s) => `Found ${n} matches of the string to replace, but replace_all is false. To replace all occurrences, set replace_all to true. To replace only one occurrence, please provide more context to uniquely identify the instance.\nString: ${s}`;
const editInput = (old, made = 'b();') => JSON.stringify({ file_path: '/p/a.js', old_string: old, new_string: made, replace_all: false }, null, 2);
const edit = (over = {}) => ({ kind: 'tool', id: 'i1', name: 'Edit', state: 'error', input: editInput('a();'), result: `${NOT_FOUND}\nString: a();`, fileRefusal: { reason: 'text_not_found' }, ...over });

test('a failed edit, write or notebook edit says Failed, and nothing else does', () => {
  for (const name of ['Edit', 'Write', 'NotebookEdit', 'edit', 'write']) assert.equal(E.failedWord(edit({ name })), 'Failed', name);
  assert.equal(E.failedWord(edit({ name: 'edit' }), 'OpenCode'), 'Failed', 'an OpenCode page says it too');
  assert.equal(E.failedWord(edit(), 'Codex'), '', 'a Codex page keeps its row');
  for (const name of ['Bash', 'PowerShell', 'Agent']) assert.equal(E.failedWord(edit({ name })), '', `${name}'s row says how it ended in its own words`);
  for (const name of ['REPL', 'MultiEdit']) assert.equal(E.failedWord(edit({ name }), 'OpenCode'), '', `${name} is not drawn as a change of its own`);
  assert.equal(E.failedWord(edit({ state: 'done' })), '');
  assert.equal(E.failedWord(edit({ state: 'running' })), '');
  assert.equal(E.failedWord(edit({ state: 'aborted' })), '');
  assert.equal(E.failedWord(edit({ outcome: 'declined' })), '', 'the user declined it');
  assert.equal(E.failedWord(edit({ outcome: 'interrupted' })), '');
  assert.equal(E.failedWord(edit({ autoBlock: 'Writes outside the project' })), '', 'auto mode refused it');
  assert.equal(E.failedWord(edit({ result: '  ' })), '', 'an error that says nothing');
  assert.equal(E.failedWord(edit({ result: '[Request interrupted by user for tool use]' })), '');
  assert.equal(E.failedWord(edit({ result: "The user doesn't want to proceed with this tool use. The tool use was rejected." })), '');
  assert.equal(E.failedWord({ kind: 'text', name: 'Edit', state: 'error', result: 'x' }), '');
  assert.equal(E.failedWord(null), '');
});

test('an edit\'s or a write\'s own refusal gets its sentence only while the result is the program\'s words for it', () => {
  assert.equal(E.sentenceOf(edit()), 'The text to replace isn’t in the file.');
  assert.equal(E.sentenceOf(edit({ result: `${NOT_FOUND}\nString: a();${ESCAPES}` })), 'The text to replace isn’t in the file.', 'with the note on escapes');
  assert.equal(E.sentenceOf(edit({ result: 'String not found in file. Failed to apply edit.' })), 'The text to replace isn’t in the file.');
  assert.equal(E.sentenceOf(edit({ input: editInput('a();\n'), result: `${NOT_FOUND}\nString: a();` })), 'The text to replace isn’t in the file.', 'the program\'s words without the line end the text ends in');
  assert.equal(E.sentenceOf(edit({ result: `${NOT_FOUND}\nString: a();\n` })), '', 'a result with a line end after the program\'s words');
  assert.equal(E.sentenceOf(edit({ result: `${NOT_FOUND}\nString: a();\nA hook added this.` })), '', 'a result with words of another\'s after the program\'s');
  assert.equal(E.sentenceOf(edit({ result: `${NOT_FOUND}\nString: c();` })), '', 'a result that quotes another text than the call\'s');
  assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'text_repeated', matches: 1234 }, result: repeated(1234, 'a();') })), 'The text to replace is in the file 1,234 times.');
  assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'text_repeated', matches: 2 }, result: repeated(3, 'a();') })), '', 'another count than the program\'s');
  assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'text_repeated' }, result: repeated(2, 'a();') })), '', 'no count');
  assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'no_change' }, result: 'No changes to make: old_string and new_string are exactly the same.' })), 'The old and new text are the same.');
  for (const words of ['File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.',
    'File content has changed since it was last read. This commonly happens when a linter or formatter run via Bash rewrites the file. Call Read on this file to refresh, then retry the edit.']) {
    assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'changed_since_read' }, result: words })), 'The file changed since it was read.');
  }
  const notRead = 'File has not been read yet. Read it first before writing to it.';
  assert.equal(E.sentenceOf(edit({ name: 'Write', input: '{"file_path":"/p/a.js","content":"x"}', fileRefusal: { reason: 'not_read' }, result: notRead })), 'The file wasn’t read first.');
  assert.equal(E.sentenceOf(edit({ name: 'NotebookEdit', input: '{}', fileRefusal: { reason: 'not_read' }, result: notRead })), 'The file wasn’t read first.');
  /* A write's text to replace is the empty one, as the panel has it. */
  assert.equal(E.sentenceOf(edit({ name: 'Write', input: '{"content":"x"}', result: `${NOT_FOUND}\nString: ` })), 'The text to replace isn’t in the file.');
  assert.equal(E.sentenceOf(edit({ fileRefusal: { reason: 'text_not_found' }, state: 'done' })), '', 'a call that did not fail');
  assert.equal(E.sentenceOf(edit({ outcome: 'declined' })), '');
  assert.equal(E.sentenceOf(edit({ fileRefusal: null })), '', 'no refusal named');
});

test('a result or an input the page has cut short is read as far as it goes', () => {
  const long = 'x'.repeat(E.SHOWN + 500);
  const full = `${NOT_FOUND}\nString: ${long}`;
  const cut = vm.reduce(vm.reduce(vm.reduce(vm.reduce(undefined, { type: 'ui.agent', engine: 'claude' }, 1), { type: 'turnStart', turnId: 't' }, 1),
    { type: 'toolCall', id: 'tu', name: 'Edit', input: { file_path: '/p/a.js', old_string: long, new_string: 'y' } }, 2),
  { type: 'toolResult', id: 'tu', content: full, isError: true, fileRefusal: { reason: 'text_not_found' } }, 3).items.find((it) => it.kind === 'tool');
  assert.notEqual(cut.result, full, 'the page has the result cut');
  assert.throws(() => JSON.parse(cut.input), 'and the input');
  assert.equal(E.sentenceOf(cut), 'The text to replace isn’t in the file.');
  assert.equal(E.says(cut.result, `${NOT_FOUND}\nString: ${long}`), true);
  assert.equal(E.says(cut.result, `${NOT_FOUND}\nString: ${long}y`), false, 'a text of another length');
  assert.equal(E.says(`${NOT_FOUND}\nString: a();`, [`${NOT_FOUND}\nString: `, null]), true, 'any text the page does not have');
  assert.equal(E.says('Other words', [`${NOT_FOUND}\nString: `, null]), false);
});

test('the panel\'s lines for words for the model, input that did not fit, and the reasons of a path or of what a file holds', () => {
  const failed = (over) => edit({ fileRefusal: null, result: 'It failed.', ...over });
  assert.equal(E.sentenceOf(failed({ forClaude: true })), 'Details for Claude');
  assert.equal(E.sentenceOf(failed({ invalidInput: true })), 'The call had invalid parameters.');
  assert.equal(E.sentenceOf(failed({ forClaude: true, invalidInput: true })), 'The call had invalid parameters.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found' } })), 'The file doesn’t exist.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'folder_not_found' } })), 'The folder doesn’t exist.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'path_not_found', suggestion: 'src/app.js' } })), 'The path doesn’t exist. Did you mean src/app.js?');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found', suggestion: 'a'.repeat(201) } })), '', 'a suggestion too long to show');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found', suggestion: 'src/a​b.js' } })), '', 'one with a character that does not show');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found', suggestion: 'one two three four five.js' } })), '', 'one with four spaces in a part');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found', suggestion: 'one two/three four/five six.js' } })), 'The file doesn’t exist. Did you mean one two/three four/five six.js?');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'too_large', bytes: 3 * 1024 * 1024 } })), 'The file is too large to read at once (3MB).');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'part_too_large' } })), 'This part of the file is too large to read at once.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'is_folder' } })), 'This is a folder, not a file.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'not_text' } })), 'This type of file can’t be read as text.');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'file_not_found' }, inputChanged: true })), '', 'a call run with input other than its own');
  assert.equal(E.sentenceOf(failed({ invalidInput: true, inputChanged: true })), '');
  assert.equal(E.sentenceOf(failed({ fileRefusal: { reason: 'something_new' } })), '', 'a reason not known');

  /* Any other call turned down for those reasons, a Read's among them. */
  const read = (over) => ({ kind: 'tool', name: 'Read', state: 'error', result: 'EISDIR', fileRefusal: { reason: 'is_folder' }, ...over });
  assert.equal(E.refusalSentence(read()), 'This is a folder, not a file.');
  assert.equal(E.refusalSentence(read({ fileRefusal: { reason: 'text_not_found' } })), '', 'an edit\'s own reason');
  assert.equal(E.refusalSentence(read({ state: 'done' })), '');
  assert.equal(E.refusalSentence(read({ outcome: 'declined' })), '');
  assert.equal(E.refusalSentence(read({ inputChanged: true })), '');
  assert.equal(E.refusalSentence(read({ name: 'Edit' })), '', 'a file row says its own');
});

test('a size in bytes in the panel\'s words', () => {
  assert.deepEqual([0, 1023, 1024, 1536, 1048575, 1048576, 5.25 * 1024 ** 3].map(E.sizeWords), ['0 bytes', '1023 bytes', '1KB', '1.5KB', '1MB', '1MB', '5.3GB']);
});

test('the line claude-tool-notes.js draws is the file row\'s sentence, and a read\'s refusal gets one too', () => {
  assert.equal(N.sentenceOf(edit()), 'The text to replace isn’t in the file.');
  assert.equal(N.sentenceOf(edit({ name: 'Write', input: '{}', fileRefusal: { reason: 'not_read' }, result: 'File has not been read yet. Read it first before writing to it.' })), 'The file wasn’t read first.');
  assert.equal(N.sentenceOf(edit({ name: 'REPL', forClaude: true })), '', 'a REPL call keeps its own row');
  assert.equal(N.sentenceOf({ kind: 'tool', name: 'Read', state: 'error', result: 'EISDIR', fileRefusal: { reason: 'is_folder' } }), 'This is a folder, not a file.');
  assert.equal(N.sentenceOf({ kind: 'tool', name: 'Read', state: 'error', result: 'x', forClaude: true, fileRefusal: { reason: 'is_folder' } }), 'Details for Claude', 'words for the model come first');
  assert.equal(N.sentenceOf({ kind: 'tool', name: 'AskUserQuestion', state: 'error', result: 'x', fileRefusal: { reason: 'is_folder' } }), '', 'a question keeps its own row');
});

/* ---------- the row's boxes ---------- */

class Node {
  constructor(cls) { this.className = cls; this.children = []; this.parentNode = null; this.hidden = false; const self = this;
    this.classList = { toggle(c, on) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); self.className = [...s].join(' '); },
      contains(c) { return self.className.split(/\s+/).includes(c); }, remove(c) { this.toggle(c, false); } }; }
  get firstChild() { return this.children[0] || null; }
  get nextSibling() { const p = this.parentNode; return p ? p.children[p.children.indexOf(this) + 1] || null : null; }
  append(...n) { for (const x of n) { if (x.parentNode) x.parentNode.children.splice(x.parentNode.children.indexOf(x), 1); x.parentNode = this; this.children.push(x); } }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode.children.splice(n.parentNode.children.indexOf(n), 1); n.parentNode = this; const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, n); return n; }
}
function row() {
  const entry = { el: new Node('tool tl open'), head: new Node('tool-head'), bodyBox: new Node('tool-body'), todoBox: new Node('todo-list'), diffBox: new Node('tool-diff'),
    reviewBox: new Node('review-findings'), inBox: new Node('tool-row tool-in'), outBox: new Node('tool-row tool-out'), endLine: new Node('tool-end') };
  entry.todoBox.hidden = true;
  entry.bodyBox.append(entry.todoBox, entry.diffBox, entry.reviewBox, entry.inBox, entry.outBox, entry.endLine);
  entry.el.append(entry.head, entry.bodyBox);
  return entry;
}
const CHANGE = { kind: 'edit', rows: [{ k: '-', t: 'a();' }, { k: '+', t: 'b();' }] };

test('a failed row has its words above its change, and an edit that changes nothing no lines', () => {
  const entry = row();
  E.paint(entry, edit({ change: CHANGE }));
  assert.ok(entry.el.classList.contains('ef-failed'));
  assert.equal(entry.outBox.nextSibling, entry.diffBox, 'the words come right before the lines');
  assert.equal(entry.diffBox.hidden, false);
  /* Drawn again, nothing moves; nor once claude-tool-notes.js has put the words first in the box. */
  const order = entry.bodyBox.children.slice();
  E.paint(entry, edit({ change: CHANGE }));
  assert.deepEqual(entry.bodyBox.children, order);
  entry.bodyBox.insertBefore(entry.outBox, entry.bodyBox.firstChild);
  const first = entry.bodyBox.children.slice();
  E.paint(entry, edit({ change: CHANGE }));
  assert.deepEqual(entry.bodyBox.children, first);

  const same = row();
  E.paint(same, edit({ change: { kind: 'edit', rows: [{ k: ' ', t: 'let k = 1;' }] }, fileRefusal: { reason: 'no_change' } }));
  assert.equal(same.diffBox.hidden, true, 'no lines for a change that adds and removes none');

  for (const [item, agent] of [[edit({ state: 'done', change: CHANGE }), 'Claude Code'], [edit({ change: CHANGE }), 'Codex']]) {
    const other = row();
    E.paint(other, item, agent);
    assert.ok(!other.el.classList.contains('ef-failed'));
    assert.equal(other.inBox.nextSibling, other.outBox, 'the boxes stay in their order');
  }
});

test('claude-tool-notes.js folds the words of a failed row above its change, and leaves them there', () => {
  const entry = row();
  const doc = { createElement: (t) => { const n = new Node(''); n.tagName = t.toUpperCase(); n.attrs = {}; n.setAttribute = (k, v) => { n.attrs[k] = String(v); }; n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.addEventListener = () => {}; return n; } };
  const item = edit({ change: CHANGE });
  E.paint(entry, item);
  N.paint(entry, item, { doc });
  assert.equal(entry.cnWords.textContent, 'The text to replace isn’t in the file.');
  assert.equal(entry.outBox.hidden, true, 'the words are folded');
  const kids = entry.bodyBox.children;
  assert.ok(kids.indexOf(entry.outBox) < kids.indexOf(entry.diffBox));
  /* A failed row whose line no longer applies keeps its words above its change. */
  const plain = edit({ change: CHANGE, result: 'Another error.', fileRefusal: null });
  entry.outBox.hidden = false;
  E.paint(entry, plain);
  N.paint(entry, plain, { doc });
  assert.equal(entry.cnLine.hidden, true);
  assert.ok(entry.bodyBox.children.indexOf(entry.outBox) < entry.bodyBox.children.indexOf(entry.diffBox));
});

test('the view model gives a call\'s row the engine\'s fileRefusal and inputChanged', () => {
  let s = vm.reduce(undefined, { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 1);
  for (const id of ['tu-1', 'tu-2', 'tu-3', 'tu-4']) s = vm.reduce(s, { type: 'toolCall', id, name: 'Edit', input: { file_path: '/p/a.js', old_string: 'a', new_string: 'b' } }, 2);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-1', content: 'x', isError: true, fileRefusal: { reason: 'text_repeated', matches: 3, bytes: 'many', extra: 1 } }, 3);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-2', content: 'x', isError: true, fileRefusal: { reason: 'file_not_found', suggestion: 's'.repeat(1200) }, inputChanged: true }, 4);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-3', content: 'x', isError: true, fileRefusal: { matches: 2 } }, 5);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-4', content: 'x', isError: true }, 6);
  const by = (id) => s.items.find((it) => it.toolId === id);
  assert.deepEqual(by('tu-1').fileRefusal, { reason: 'text_repeated', matches: 3 });
  assert.equal(by('tu-1').inputChanged, undefined);
  assert.equal(by('tu-2').fileRefusal.reason, 'file_not_found');
  assert.ok(by('tu-2').fileRefusal.suggestion.length < 1200, 'a long suggestion is cut');
  assert.equal(by('tu-2').inputChanged, true);
  assert.equal(by('tu-3').fileRefusal, undefined, 'no reason');
  assert.equal(by('tu-4').fileRefusal, undefined);
});

test('chat.js says Failed and places the words before the line folds them; the page loads the part in its place', () => {
  assert.match(PAGE, /const EF = AGENT !== 'Codex' && window\.ClaudeEditFailure \? window\.ClaudeEditFailure : null;/);
  const failedAt = PAGE.indexOf("const failedWord = EF && !declined ? EF.failedWord(item, AGENT) : '';");
  const wordAt = PAGE.indexOf('else if (failedWord) entry.state.textContent = failedWord;');
  const emptyAt = PAGE.indexOf("else if (item.state === 'error' || waiting) entry.state.textContent = '';");
  assert.ok(failedAt > 0 && wordAt > failedAt && emptyAt > wordAt, 'Failed comes before the empty state of a failed row');
  assert.match(PAGE, /entry\.state\.classList\.toggle\('ef-word', !!failedWord\);/);
  const paintAt = PAGE.indexOf('if (EF) EF.paint(entry, item, AGENT);');
  const notesAt = PAGE.indexOf('window.ClaudeToolNotes.paint(entry, item, { refill: () => fill(entry, entry.item) })');
  assert.ok(paintAt > 0 && notesAt > paintAt, 'the boxes are placed before the line is drawn');
  const toolCase = PAGE.lastIndexOf("case 'tool': {", paintAt);
  assert.ok(toolCase > 0 && PAGE.indexOf("case 'subagent':", toolCase) > notesAt, 'in the tool row\'s drawing');
  assert.ok(at('claude-edit-failure.js') >= 0 && at('claude-edit-failure.js') < at('claude-tool-notes.js') && at('claude-tool-notes.js') < at('chat.js'), 'the part loads before claude-tool-notes.js');
  assert.ok(at('claude-edit-failure.css') > at('claude-tool-notes.css') && at('claude-edit-failure.css') > at('claude-error-ink.css') && at('claude-edit-failure.css') > at('chat.css'), 'its sheet after the sheets it adds to');
});

test('the style sheets draw the pill, the arrow, the box and the line as the panel does', () => {
  const rule = (sheet, sel) => { const i = sheet.indexOf(`${sel} {`); assert.ok(i >= 0, `${sel} has a rule`); return sheet.slice(i, sheet.indexOf('}', i)); };
  const pill = rule(CSS, 'body:not([data-agent="Codex"]) .tool-head > .tool-state.ef-word');
  for (const d of ['font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);', 'background: color-mix(in srgb, var(--ef-error-mark) 24%, transparent);', 'color: var(--ef-error-label);',
    'border-radius: 1em;', 'padding-inline: .5em;', 'font-weight: 500;', 'outline-offset: -1px;']) assert.ok(pill.includes(d), d);
  assert.ok(rule(CSS, 'body.vscode-light:not([data-agent="Codex"]) .tool-head > .tool-state.ef-word').includes('15%, transparent'));
  const hc = rule(CSS, 'body.vscode-high-contrast:not([data-agent="Codex"]) .tool-head > .tool-state.ef-word');
  for (const d of ['background: none;', 'outline-color: var(--cc-error-text);', 'color: var(--cc-error-text);']) assert.ok(hc.includes(d), d);
  assert.match(CSS, /--ef-error-mark: oklch\(from var\(--cc-error\) clamp\(\.65, l, \.68\) max\(c, \.19\) h \/ 1\);/);
  assert.match(CSS, /--ef-error-label: oklch\(from var\(--cc-error-text\) \.85 min\(c, \.11\) h\);/);
  /* The caret after Failed is the new look's, drawn by the button that folds the change (claude-failed-fold.test.js):
     no rule draws the icon font's arrow there. */
  assert.ok(!/\.tool-state\.ef-word\) > \.chev/.test(CSS), "no rule draws the row's arrow after Failed");
  assert.ok(rule(CSS, 'body:not([data-agent="Codex"]) .tool-head > .tool-state.ef-word::before').includes('display: none;'), 'nor one before it');
  assert.ok(rule(CSS, 'body:not([data-agent="Codex"]) .tool.ef-failed:not(.ef-with-input) .tool-out > .tool-row-label').includes('clip-path: inset(50%);'));
  assert.ok(rule(CSS, 'body:not([data-agent="Codex"]) .tool.ef-failed:not(.ef-with-input) .tool-out > .out-wrap > pre').includes('padding: 2px 4px 2px 6px;'));
  const line = rule(NOTES_CSS, '.tool > .cn-why');
  assert.ok(line.includes('margin-top: 2px;') && line.includes('font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);'));
  assert.ok(rule(NOTES_CSS, '.tool .cn-why-btn').includes('color: var(--cc-primary, var(--vscode-foreground));'));
  assert.ok(rule(NOTES_CSS, '.tool .cn-why-btn:hover .cn-why-words').includes('text-decoration-color: currentColor;'));
});
