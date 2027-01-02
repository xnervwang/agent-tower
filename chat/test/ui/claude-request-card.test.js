// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request and question cards as the Claude Code panel's new look draws them (media/claude-request-card.js
 * and its wiring in media/chat.js): an edit or a write with its folder, what it does to the file and its lines counted,
 * one unchanged line kept beside each change; what a review in the diff tab rejected, which the host tells the page
 * each time a change is decided, and the card with only No once all of it is rejected; the diff tab's bars numbered
 * among the changes the right side has; the menu of the places a grant may be kept in; Enter in the empty message box
 * answering the request; and the question card headed by its questions' headers, its question in bold, Other a choice
 * of its own, every description shown and the count inside Next question. The Codex and OpenCode pages' cards keep
 * their own look.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const vm = require('../../src/ui/view-model');
const { ChatPanel, decideChange } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { fakeEl, fire } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = () => new Promise((r) => setTimeout(r, 30));

const BEFORE = [
  '[project]', 'name = "expense-tracker"', 'version = "0.3.0"', 'description = "Record personal expenses"', 'requires-python = ">=3.7"', '',
  '[project.scripts]', 'expenses = "expenses.cli:main"', '', '[tool.setuptools.package-data]', 'expenses = ["rules.json"]', '',
].join('\n');
const AFTER = BEFORE.replace('0.3.0', '0.4.0').replace('cli:main', 'cli:run');
const rowsOf = (rows) => rows.map((r) => (r.k === '~' ? `~${r.count}` : `${r.k}${r.n || r.o || ''}`));

test('the change in the card keeps one line with text beside each change, and folds a longer run between two', () => {
  const change = vm.changeOfTexts('/w/project/pyproject.toml', BEFORE, AFTER);
  assert.deepEqual(rowsOf(RC.cardRows(change.rows)), [' 2', '-3', '+3', ' 4', '~2', ' 7', '-8', '+8'],
    'nothing before the line over the first change nor after the line under the last; the blank line under it is not kept');
  assert.deepEqual(rowsOf(RC.cardRows([{ k: ' ', t: 'a', n: 1 }, { k: '+', t: 'b', n: 2 }, { k: ' ', t: 'c', n: 3 }, { k: ' ', t: 'd', n: 4 }, { k: '-', t: 'e', o: 5 }])),
    [' 1', '+2', ' 3', ' 4', '-5'], 'a run of two is shown whole: no fold hides a single line');
  assert.deepEqual(rowsOf(RC.cardRows([{ k: '+', t: 'a', n: 1 }, { k: ' ', t: '', n: 2 }, { k: '~', count: 5 }, { k: ' ', t: 'x', n: 8 }, { k: '+', t: 'b', n: 9 }])),
    ['+1', '~6', ' 8', '+9'], 'a blank line beside a change is counted with the run, and a fold already there adds its lines');
  const added = [{ k: '+', t: 'one' }, { k: '+', t: 'two' }];
  assert.deepEqual(RC.cardRows(added), added, 'a new file is all its lines');
});

test('a write says what it does to the file, and its lines are counted unless it is a whole new file', () => {
  const change = vm.changeOfTexts('/w/project/pyproject.toml', BEFORE, AFTER);
  const fresh = vm.changeOfTexts('/w/project/new.txt', '', 'hello\n');
  assert.equal(RC.fileEffect('Write', change, true), 'Overwrites the file.');
  assert.equal(RC.fileEffect('Write', fresh, true), 'Creates the file.');
  assert.equal(RC.fileEffect('Write', vm.changeOfTexts('/w/a', 'x\n', ''), true), 'Empties the file.');
  assert.equal(RC.fileEffect('Write', vm.changeOf('Write', { file_path: '/w/a', content: 'x' }), false), 'Creates the file or overwrites it.', 'the file could not be read');
  assert.equal(RC.fileEffect('Write', { kind: 'write', rows: [], added: 0, removed: 0, more: 0 }, false), 'Creates the file or empties it.');
  assert.equal(RC.fileEffect('Edit', change, true), '', 'an edit says nothing of the file');

  const write = RC.fileCard({ tool: 'Write', path: '/w/project/pyproject.toml', hasDiff: true }, change, null, false, (p) => p.replace('/w/project/', ''));
  assert.equal(write.effect, 'Overwrites the file.');
  assert.deepEqual(write.counts, { added: 2, removed: 2 });
  assert.deepEqual(RC.countParts(write.counts), [{ k: 'add', t: '+2' }, { k: 'del', t: '−2' }], 'written as the panel writes them, with a minus sign');
  assert.equal(write.folder, '/w/project', 'a file right in the folder of the conversation is named by its folder in full');
  assert.deepEqual(rowsOf(write.change.rows), [' 2', '-3', '+3', ' 4', '~2', ' 7', '-8', '+8']);
  assert.equal(write.note, '');
  const created = RC.fileCard({ tool: 'Write', path: '/w/project/src/new.txt', hasDiff: true }, fresh, null, false, (p) => p.replace('/w/project/', ''));
  assert.deepEqual([created.effect, created.counts, created.folder], ['Creates the file.', null, 'src'], 'a whole new file has no counts; a folder within is named from there');
  const edit = RC.fileCard({ tool: 'Edit', path: '/w/project/pyproject.toml', hasDiff: true }, change, null, false, (p) => p);
  assert.deepEqual([edit.effect, edit.counts], ['', { added: 2, removed: 2 }]);
  assert.equal(RC.fileCard({ tool: 'Bash', command: 'ls' }, null, null, false), null, 'only a file\'s request');
});

test('a review that rejected changes in the diff tab: the card says so, shows what is left, and shows Claude\'s change on request', () => {
  const req = { tool: 'Write', path: '/w/project/pyproject.toml', hasDiff: true };
  const change = vm.changeOfTexts('/w/project/pyproject.toml', BEFORE, AFTER);
  const left = vm.changeOfTexts('', BEFORE, BEFORE.replace('0.3.0', '0.4.0'));
  const review = RC.reviewOf({ type: 'diffReview', requestId: 'req-aa1', total: 2, rejected: 1, change: left });
  const card = RC.fileCard(req, change, review, false, (p) => p);
  assert.equal(card.note, 'You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the rest.');
  assert.deepEqual(card.counts, { added: 1, removed: 1 }, 'the lines of what is left');
  assert.deepEqual(rowsOf(card.change.rows), [' 2', '-3', '+3', ' 4'], 'only the change accepted');
  assert.equal(card.version, 'Show Claude’s version');
  assert.equal(card.notApplied, false);
  const theirs = RC.fileCard(req, change, review, true, (p) => p);
  assert.deepEqual([theirs.version, theirs.counts, theirs.notApplied, theirs.change.rows.length], ['Hide Claude’s version', null, true, 8], "Claude's change, drawn as not what Yes makes");
  const all = RC.fileCard(req, change, RC.reviewOf({ type: 'diffReview', requestId: 'req-aa1', total: 2, rejected: 2, change: null }), false, (p) => p);
  assert.deepEqual([all.note, all.hidesChange, all.counts, all.version], ['You rejected this in the diff tab. Undo there to bring it back.', true, null, 'Show Claude’s version']);
  assert.equal(RC.fileCard(req, change, RC.reviewOf({ type: 'diffReview', requestId: 'req-aa1', total: 2, rejected: 0, change: null }), false, (p) => p).note, '',
    'a change accepted changes nothing on the card');
  assert.equal(RC.reviewOf({ type: 'update' }), null);
  assert.deepEqual(RC.reviewOf({ type: 'diffReview', requestId: 'req-aa1', total: 2, rejected: 9 }), { requestId: 'req-aa1', total: 2, rejected: 2, change: null });
});

/* The fake VS Code with what the diff's bars and the cursor commands use. */
function withEditors(vscode) {
  class Range { constructor(a, b, c, d) { Object.assign(this, { startLine: a, startCharacter: b, endLine: c, endCharacter: d }); } }
  const threads = [];
  const editor = { document: null, selection: { active: { line: 0 } }, setDecorations() {} };
  Object.assign(vscode, {
    Range, CommentMode: { Preview: 1 }, CommentThreadState: { Resolved: 1 }, CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    comments: { createCommentController: (id, label) => ({ id, label, createCommentThread(uri, range, comments) { const t = { uri, range, comments, dispose() { t.disposed = true; } }; threads.push(t); return t; }, dispose() {} }) },
  });
  Object.assign(vscode.window, { visibleTextEditors: [editor], activeTextEditor: editor, setStatusBarMessage: () => ({ dispose() {} }), createTextEditorDecorationType: () => ({ dispose() {} }) });
  return { editor, live: () => threads.filter((t) => !t.disposed) };
}

test('each change decided in the diff tab tells the page how many of Claude\'s changes were rejected, and what is left', async () => {
  const vscode = createFakeVscode();
  const ui = withEditors(vscode);
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'req-aa1', request: { kind: 'write', tool: 'Write', path: '/w/project/pyproject.toml', diff: { path: '/w/project/pyproject.toml', before: BEFORE, after: AFTER } } });
    await settle();
    const right = vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').pop()[2];
    ui.editor.document = { uri: right };
    const said = () => panel.posted.filter((m) => m.type === 'diffReview');
    ui.editor.selection = { active: { line: 7 } };
    assert.equal(decideChange(null, false), '', 'the second change rejected');
    assert.equal(said().length, 1);
    const one = said()[0];
    assert.deepEqual([one.requestId, one.total, one.rejected], ['req-aa1', 2, 1]);
    assert.deepEqual(one.change.rows.filter((r) => r.k === '+' || r.k === '-').map((r) => r.t), ['version = "0.3.0"', 'version = "0.4.0"'], 'only the change left');
    ui.editor.selection = { active: { line: 2 } };
    assert.equal(decideChange(null, true), '', 'the first one accepted');
    assert.deepEqual([said()[1].total, said()[1].rejected], [2, 1], 'an accepted change is not counted as rejected');
  } finally { chat.dispose(); }
});

test("the second answer's place opens a menu of the places offered, in the panel's order and words, the one chosen checked", () => {
  const places = ['localSettings', 'userSettings', 'projectSettings', 'session'];
  const tips = { session: 'Only for this session (not saved)' };
  assert.deepEqual(RC.menuPlaces(places, 'localSettings', tips).map((p) => [p.label, p.checked, p.tip]), [
    ['This session', false, 'Only for this session (not saved)'], ['This project (just you)', true, ''], ['This project (shared)', false, ''], ['All projects', false, ''],
  ]);
  assert.deepEqual(RC.menuPlaces(['userSettings', 'session'], 'session').map((p) => p.place), ['session', 'userSettings'], 'only the places offered');
  assert.deepEqual(RC.menuSpot({ left: 900, top: 300, bottom: 320 }, { width: 200, height: 100 }, { width: 1000, height: 800 }), { left: 792, top: 322 }, 'under the place, kept on the page');
  assert.deepEqual(RC.menuSpot({ left: 10, top: 700, bottom: 720 }, { width: 200, height: 100 }, { width: 1000, height: 800 }, 44), { left: 10, top: 666 },
    'without room under it, moved up until its checked row is level with the place');
  assert.deepEqual([RC.menuStep(-1, 'ArrowDown', 4), RC.menuStep(3, 'ArrowDown', 4), RC.menuStep(0, 'ArrowUp', 4), RC.menuStep(2, 'End', 4), RC.menuStep(1, 'x', 4)], [0, 0, 3, 3, -1]);

  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const body = el('body');
  body.root = true;
  const doc = { body, activeElement: null, defaultView: { innerWidth: 1000, innerHeight: 800 } };
  const anchor = el('span', 'perm-place turns');
  const picked = [];
  let closed = 0;
  const open = () => RC.openPlaceMenu({ doc, el, anchor, places, place: 'localSettings', tips, onPick: (p) => picked.push(p), onClose: () => { closed++; } });
  open();
  const cover = body.children[0];
  const menu = cover.children[0];
  assert.equal(menu.getAttribute('aria-label'), 'Where this is saved');
  assert.deepEqual(menu.children.map((b) => [b.getAttribute('role'), b.getAttribute('aria-checked'), b.children[1].textContent]), [
    ['menuitemradio', 'false', 'This session'], ['menuitemradio', 'true', 'This project (just you)'], ['menuitemradio', 'false', 'This project (shared)'], ['menuitemradio', 'false', 'All projects'],
  ]);
  assert.equal(anchor.getAttribute('data-open'), '', 'the place shows its menu is open');
  fire(menu, 'click', { target: menu.children[3] });
  assert.deepEqual([picked, closed, body.children.length, anchor.getAttribute('data-open')], [['userSettings'], 1, 0, null], 'a click on a place picks it and closes the menu');
  open();
  fire(body.children[0].children[0], 'keydown', { key: 'Escape' });
  assert.deepEqual([picked.length, closed, body.children.length], [1, 2, 0], 'Esc picks nothing');
  open();
  fire(body.children[0].children[0], 'click', { target: body.children[0].children[0].children[1] });
  assert.deepEqual([picked.length, closed], [1, 3], 'the place already chosen changes nothing');
  open();
  fire(body.children[0], 'click', { target: body.children[0] });
  assert.deepEqual([picked.length, closed, body.children.length], [1, 4, 0], 'a click beside the menu closes it');
});

test('a click on the place, or on the arrow, opens the menu; a grant of all edits for this session alone is plain words', () => {
  assert.match(PAGE, /s\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); openPlaces\(entry, at\); \}\);/);
  assert.match(PAGE, /more\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); openPlaces\(entry, more\); \}\);/);
  assert.match(PAGE, /onPick: \(to\) => turnPlace\(entry, 0, to\),/, 'the place picked is kept as a turn of it is');
  assert.match(PAGE, /entry\.place = to && entry\.places\.includes\(to\) \? to : P\.stepPlace\(entry\.place, step, entry\.places\);/);
  assert.match(PAGE, /if \(NEW_LOOK && grant && grant\.parts && !\(RC && RC\.plainGrant\(req\)\)\) putGrant\(entry, grant\);/);
  assert.equal(RC.plainGrant({ allowSession: { label: 'all edits and deletes this session', rules: [], directories: [], mode: 'acceptEdits', where: 'this session' } }), true);
  assert.equal(RC.plainGrant({ allowSession: { label: 'Bash(ls) for this project (just you)', rules: ['Bash(ls)'], directories: [], destination: 'localSettings' } }), false);
  assert.equal(RC.plainGrant({}), false);
  assert.match(CSS, /\.cc-place-menu \{\n\s*position: fixed;/);
});

test('Enter with the message box empty answers the request with its highlighted answer; with words in the box it sends them', () => {
  const box = { value: '' };
  const body = {};
  const key = (o = {}) => ({ key: 'Enter', ...o });
  assert.equal(RC.entersAnswer(key(), { active: box, box, body }), true);
  assert.equal(RC.entersAnswer(key(), { active: body, box, body }), true, 'or with nothing on the page focused');
  assert.equal(RC.entersAnswer(key(), { active: { value: 'x' }, box, body }), false, 'not from another text box');
  assert.equal(RC.entersAnswer(key(), { active: { value: '  hi ' }, box: { value: '  hi ' }, body }), false);
  const typed = { value: 'go on' };
  assert.equal(RC.entersAnswer(key(), { active: typed, box: typed, body }), false, 'words in the box are sent as before');
  for (const o of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { defaultPrevented: true }, { key: 'a' }]) {
    assert.equal(RC.entersAnswer(key(o), { active: box, box, body }), false, JSON.stringify(o));
  }
  assert.equal(RC.entersAnswer(key(), { active: box, box, body, listOpen: true }), false, 'not while a list of the box is open');
  const b = (decision, extra = {}) => ({ dataset: { decision }, hidden: false, disabled: false, ...extra });
  const yes = b('allowOnce');
  assert.equal(RC.highlighted([yes, b('allowSession'), b('deny')]), yes);
  assert.equal(RC.highlighted([b('allowOnce', { hidden: true }), b('deny')]).dataset.decision, 'deny');
  assert.equal(RC.highlighted([]), null);
  /* The page takes Enter before the message box does, on a Claude Code page only. */
  assert.match(PAGE, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
  assert.match(PAGE, /const active = document\.activeElement === log \? document\.body : document\.activeElement;\n\s*if \(!RC\.entersAnswer\(e, \{ active, box: input, body: document\.body, listOpen: !!menu \}\)\) return;\n\s*const entry = keyRequest\(\);\n\s*if \(!entry \|\| entry\.approvalCard \|\| entry\.el\.classList\.contains\('folded'\)\) return;/);
  assert.match(PAGE, /answer\(entry, decision\);\n\s*\}, true\);/, 'in the capture phase');
  assert.ok(pageAt('slash-match.js') > 0 && pageAt('claude-request-card.js') === pageAt('slash-match.js') + 1 && pageAt('claude-request-card.js') < pageAt('chat.js'), 'the page loads it before chat.js');
});

test("a write's request is headed as the panel heads it, and the card is drawn from RC.fileCard on a Claude Code page", () => {
  assert.match(PAGE, /label: tool === 'Write' \? 'Allow write to' : 'Make this edit to', tool: `\$\{name\}\?`/);
  assert.match(PAGE, /const file = RC && NEW_LOOK && !decided \? fileCardOf\(entry, req, change\) \|\| RC\.readCard\(req, winCwds\.length > 0\) : null;/);
  assert.match(PAGE, /entry\.cardDiff\.hidden = !shown \|\| \(!!file && file\.hidesChange\);/);
  assert.match(PAGE, /if \(decided\) \{ diffReviews\.delete\(item\.requestId\);/, "a review's words go once the request is answered");
  assert.match(CSS, /\.cc-file-line\.has-words \.cc-file-effect \{\n\s*margin-left: 0;\n\}/, "a write's words stay beside its folder while they fit, and start at the left under it");
});

/* chat.js's question form and its headers, as the page has them. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const FORM = slice('  function questionForm(entry, item) {', "\n  /* An answered question's row");
const askedWordsOf = (agent) => (f) => (agent === 'Codex' ? { question: f.description || f.title || '', header: f.description ? f.title || '' : '' } : { question: f.title || '', header: f.description || '' });
function el(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.querySelectorAll = (sel) => { const out = []; const walk = (x) => { for (const c of x.children) { if (sel === 'input' && c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(e); return out; };
  e.focus = () => {};
  return e;
}
/* The question card of `item` on a page of `agent`, built as ccAskCard and the first fill build it. */
function askCard(agent, item, ccTabs) {
  const make = new Function('el', 'AGENT', 'askedWords', 'put', `${FORM}\nreturn { questionForm };`);
  const put = (node, text) => { node.textContent = text; };
  const pg = make(el, agent, askedWordsOf(agent), put);
  const entry = { item: null, ccAsk: true, ccTabs, el: el('div', 'question cc-ask'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'), submit: el('button', 'q-submit'), hint: el('div', 'prompt-hint') };
  entry.askHead = el('div', 'q-card-head');
  entry.askTitle = el('span', 'q-card-title');
  entry.askHead.append(entry.askTitle, el('button', 'q-card-fold'), el('button', 'q-card-close'));
  entry.el.append(entry.askHead, entry.form, entry.actions);
  pg.questionForm(entry, item);
  return entry;
}
const field = (key, title, description, options) => ({ key, type: 'choice', title, description, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}:other` });
const ASK = { requestId: 'req-bb2', fields: [field('q1', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), field('q2', 'Red or blue?', 'Color', ['Red', 'Blue'])] };

test('the question card is headed by its headers beside the fold and cancel buttons, with no title row over them', () => {
  const two = askCard('Claude Code', ASK, true);
  const head = two.askHead.children.map((c) => String(c.className).split(' ')[0]);
  assert.deepEqual(head, ['q-tabs', 'q-card-title', 'q-card-fold', 'q-card-close'], 'the headers in the first row');
  assert.deepEqual(two.askHead.children[0].children.map((t) => t.textContent), ['Drink', 'Color']);
  assert.ok(!two.form.children.some((c) => /q-tabs/.test(c.className)), 'not over the question');
  const one = askCard('Claude Code', { requestId: 'req-bb3', fields: [ASK.fields[0]] }, true);
  assert.deepEqual(one.askHead.children[0].children.map((t) => [t.className, t.textContent]), [['q-tab q-tab-one', 'Drink']], "one question's header alone");
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs \.q-card-title \{\n\s*display: none;/);
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs:not\(\.settled\) \.q-field legend \{\n\s*padding: 0;\n\s*margin-bottom: 8px;\n\s*border-bottom: none;\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \+ 1px\);\n\s*line-height: 1\.4;\n\s*font-weight: 600;/, 'the question in bold, not underlined');
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs\.docked\.q-one \.q-field legend \{\n\s*display: block;/, 'one question is read under its header too');
  assert.match(PAGE, /const tabbed = hook\('askTabs'\);\n\s*entry\.ccTabs = !!tabbed && tabbed\(NEW_LOOK\);/, 'a Claude Code page in the new look only');
  assert.equal(pageHook({ AGENT: 'OpenCode' })('askTabs'), null);
});

test('Other is a choice named Other whose box opens once it is picked, and it is answered once the box has words', () => {
  const card = askCard('Claude Code', { requestId: 'req-bb3', fields: [ASK.fields[0]] }, true);
  const row = card.form.children[0].children.find((c) => /q-other-row/.test(c.className));
  assert.deepEqual(row.children.map((c) => [c.tagName, String(c.className)]), [['SPAN', 'q-num'], ['INPUT', ''], ['SPAN', 'q-other-name'], ['INPUT', 'q-other']]);
  assert.equal(row.children[2].textContent, 'Other');
  const [, pick, , box] = row.children;
  assert.equal(box.placeholder, 'Type your answer…');
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs:not\(\.settled\) \.q-other-row:not\(:has\(input:checked\)\) \.q-other \{\n\s*display: none;/, 'the box shows once Other is picked');
  const idle = () => card.submit.classList.contains('idle');
  assert.equal(idle(), true, 'nothing answered yet');
  pick.checked = true;
  fire(card.form, 'change', { target: pick });
  assert.equal(idle(), true, 'Other picked with nothing in its box is not an answer');
  box.value = 'Green tea';
  fire(box, 'input', { target: box });
  fire(card.form, 'input', { target: box });
  assert.equal(idle(), false);
  assert.equal(pick.checked, true);
  box.value = '';
  fire(box, 'input', { target: box });
  assert.equal(pick.checked, true, 'emptying the box keeps Other picked, so the box stays open');
});

test("the Codex page's question card keeps its look: its headers over the question, Other a box of its own", () => {
  const codex = askCard('Codex', { requestId: 'req-cc4', fields: [field('q1', 'Drink', 'Tea or coffee?', ['Tea', 'Coffee']), field('q2', 'Color', 'Red or blue?', ['Red', 'Blue'])] }, false);
  assert.equal(codex.askHead.children[0].className, 'q-card-title', 'no headers in the title row');
  assert.ok(/q-tabs/.test(codex.form.children[0].className), 'the headers head the form');
  const row = codex.form.children[1].children.find((c) => /q-other-row/.test(c.className));
  assert.deepEqual(row.children.map((c) => String(c.className)), ['q-num', '', 'q-other']);
  const [, pick, box] = row.children;
  assert.equal(box.placeholder, 'Other');
  box.value = 'x';
  fire(box, 'input', { target: box });
  assert.equal(pick.checked, true, 'typing picks it');
  box.value = '';
  fire(box, 'input', { target: box });
  assert.equal(pick.checked, false, 'and emptying the box takes the pick back');
  assert.match(PAGE, /if \(askedMany > 1\) entry\.name\.textContent = `\$\{askedMany\} questions`;/);
  assert.match(PAGE, /const manyOf = hook\('askedCount'\);\n\s*const askedMany = asking && NEW_LOOK && manyOf \? manyOf\(asked\) : 0;/,
    'several questions waiting are "N questions" on a Claude Code page only');
  assert.match(PAGE, /function askedCount\(asked\) \{\n\s*return asked && asked\.item \? \(asked\.item\.fields \|\| \[\]\)\.length : 0;/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('askedCount'), null);
});

/* ---------- the diff tab's bars are numbered as Claude Code's own diff numbers them ---------- */

const R = require('../../src/ui/diff-review');
const { createChangeBars } = require('../../src/ui/change-bars');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

/* The bars drawn for one review in a fake VS Code with the comments API, and their titles in order. */
function barsOf(review) {
  const threads = [];
  class Range { constructor(a) { this.startLine = a; } }
  const vscode = {
    Range, ThemeColor: class {}, CommentMode: { Preview: 1 }, CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    comments: { createCommentController: () => ({ createCommentThread(uri, range, comments) { const t = { uri, range, comments, dispose() { t.gone = true; } }; threads.push(t); return t; }, dispose() {} }) },
    window: {},
  };
  const uri = { toString: () => 'agenttowerchat-diff:/req-dd5/after/notes.txt', scheme: 'agenttowerchat-diff' };
  const bars = createChangeBars(vscode, { reviews: () => [{ uri, review }], scheme: 'agenttowerchat-diff' });
  return { refresh: () => bars.refresh(), titles: () => threads.filter((t) => !t.gone).sort((a, b) => a.range.startLine - b.range.startLine).map((t) => t.label) };
}

test('a bar is numbered among the changes the right side has, an accepted one too; one left alone is "this change"', () => {
  const before = 'a\nb\nc\nd\ne\nf\n';
  const after = 'a\nB\nc\nd\ne\nF\n';
  const accepted = R.createReview(before, after);
  const a = barsOf(accepted);
  a.refresh();
  assert.deepEqual(a.titles(), ['Accept or reject change 1 of 2', 'Accept or reject change 2 of 2']);
  accepted.accept(accepted.left()[0].key);
  a.refresh();
  assert.deepEqual(a.titles(), ['Accept or reject change 2 of 2'], 'the one left after accepting the first is still the second of two');
  const rejected = R.createReview(before, after);
  const r = barsOf(rejected);
  r.refresh();
  rejected.rejectChange(rejected.left()[0].key);
  r.refresh();
  assert.deepEqual(r.titles(), ['Accept or reject this change'], 'a rejected change is no longer one of the right side\'s');
  const single = R.createReview('x\n', 'y\n');
  const s = barsOf(single);
  s.refresh();
  assert.deepEqual(s.titles(), ['Accept or reject this change']);
});

/* ---------- a change all rejected leaves only No ---------- */

/* The lines of the permission fill that hide the two Yes answers, run for a page of `agent`. */
const RC_LINE = (PAGE.match(/\n {2}const RC = (AGENT === 'Claude Code' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null);\n/) || [])[1];
const NO_YES = slice('        entry.rejectsAll = ', '        /* allowSession says what it grants');
function cardOf(agent, review) {
  const rc = new Function('AGENT', 'window', `return ${RC_LINE};`)(agent, { ClaudeRequestCard: RC });
  const b = (decision, key, cls = '') => ({ dataset: { decision, key }, hidden: false, disabled: false, className: cls, classList: { on: new Set(cls ? [cls] : []), toggle(c, v) { if (v) this.on.add(c); else this.on.delete(c); } } });
  const entry = { choiceKey: '', decide: [b('allowOnce', '1', 'primary'), b('allowSession', '2'), b('deny', '3')] };
  const req = { kind: 'write', tool: 'Write', path: '/w/project/pyproject.toml', hasDiff: true };
  new Function('entry', 'decided', 'RC', 'NEW_LOOK', 'req', 'diffReviews', 'item', NO_YES)(entry, false, rc, true, req, new Map([['req-ee6', review]]), { requestId: 'req-ee6' });
  return { entry, shown: entry.decide.filter((x) => !x.hidden).map((x) => x.dataset.decision), noFilled: entry.decide[2].classList.on.has('primary') };
}

test('once all of a Claude Code change is rejected, the card offers no Yes: No is highlighted and keys 1 to 3 press it', () => {
  assert.ok(RC_LINE && NO_YES.includes('RC.rejectsAll'), 'the page has the lines');
  const all = RC.reviewOf({ type: 'diffReview', requestId: 'req-ee6', total: 2, rejected: 2, change: null });
  const some = RC.reviewOf({ type: 'diffReview', requestId: 'req-ee6', total: 2, rejected: 1, change: null });
  assert.equal(RC.rejectsAll({ tool: 'Write', path: '/w/a' }, all), true);
  assert.equal(RC.rejectsAll({ tool: 'Write', path: '/w/a' }, some), false);
  assert.equal(RC.rejectsAll({ tool: 'Bash', command: 'ls' }, all), false);
  assert.equal(RC.rejectsAll({ tool: 'Edit', path: '/w/a' }, null), false);
  const claude = cardOf('Claude Code', all);
  assert.deepEqual([claude.shown, claude.noFilled], [['deny'], true], 'only No, filled as the highlighted answer');
  assert.equal(RC.highlighted(claude.entry.decide).dataset.decision, 'deny', 'and Enter in the empty box presses it');
  for (const key of ['1', '2', '3']) assert.equal(RC.keyedButton(key, claude.entry.decide, true).dataset.decision, 'deny', key);
  assert.equal(RC.keyedButton('4', claude.entry.decide, true), null, '4 still goes to the box for what to do instead');
  assert.equal(RC.keyedButton('1', claude.entry.decide, false), null, 'without the rule a hidden answer has no key');
  const partly = cardOf('Claude Code', some);
  assert.deepEqual([partly.shown, partly.noFilled], [['allowOnce', 'allowSession', 'deny'], false], 'some rejected: Yes stays');
  assert.match(PAGE, /const declines = entry && entry\.rejectsAll && RC \? RC\.keyedButton\(e\.key, entry\.decide, true\) : null;\n\s*if \(declines\) \{ e\.preventDefault\(\); answer\(entry, declines\.dataset\.decision\); return; \}/);
});

test("a Codex or an OpenCode request's card keeps its three answers whatever the host says of a review", () => {
  const all = RC.reviewOf({ type: 'diffReview', requestId: 'req-ee6', total: 2, rejected: 2, change: null });
  for (const agent of ['Codex', 'OpenCode']) {
    const card = cardOf(agent, all);
    assert.deepEqual([card.shown, card.noFilled, !!card.entry.rejectsAll], [['allowOnce', 'allowSession', 'deny'], false, false], agent);
  }
});

/* ---------- the question card's descriptions and its count ---------- */

test("an answer's description shows even when it says what its name does, and how many are answered is inside Next question", () => {
  const same = { requestId: 'req-ff7', fields: [field('q1', 'Tea or coffee?', 'Drink', ['Tea', 'Coffee']), field('q2', 'Red or blue?', 'Color', ['Red', 'Blue'])] };
  for (const f of same.fields) for (const o of f.options) o.description = o.label;
  const claude = askCard('Claude Code', same, true);
  const hints = (card) => card.form.children[0].children.filter((c) => /q-option/.test(c.className) && !/q-other-row/.test(c.className))
    .map((row) => (row.children.find((c) => c.className === 'q-hint') || {}).textContent || '');
  assert.deepEqual(hints(claude), ['Tea', 'Coffee']);
  assert.ok(claude.qCount.parentNode === claude.submit, 'the count is inside the main button');
  const opt = claude.form.children[0].children.find((c) => /q-option/.test(c.className)).children.find((c) => c.tagName === 'INPUT');
  opt.checked = true;
  fire(claude.form, 'change', { target: opt });
  assert.equal(claude.qCount.textContent, '1 of 2 answered');
  assert.ok(claude.qCount.parentNode === claude.submit && claude.submit.textContent === 'Next question1 of 2 answered', 'after its words');
  assert.match(CSS, /\.question\.cc-ask\.cc-tabs \.perm-actions button\.q-submit \.q-count \{\n\s*margin: 0 0 0 auto;/, 'at its right end');
  const codex = askCard('Codex', { requestId: 'req-ff8', fields: same.fields.map((f) => ({ ...f, title: f.description, description: f.title })) }, false);
  assert.deepEqual(hints({ form: { children: [codex.form.children[1]] } }), ['', ''], "the Codex page's card leaves out a description that repeats the name");
  assert.ok(codex.qCount.parentNode === codex.actions, "and keeps the count beside its button");
});
