// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Codex conversation's page draws messages and replies as Codex's own panel does (media/codex-messages.js,
 * src/host/codex-files.js): a reply's file links with the file's icon and "(line N)", opened in the conversation's own
 * editor group as a tab of their own, a folder link that opens nothing, inline code that is no link; reply images up to
 * 200px side by side and their larger view (Close image preview, no Previous on the first, no "2 of 3", no zoom keys);
 * images turned off as "[Image]"; a message that set a goal shown as its objective; the selection's token left out of
 * the message; a long paste sent as a file of its own; no Resume paused goal? and no line on a turn Codex starts for its
 * goal. The other agents' pages keep their own ways.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../../media/codex-messages.js');
const files = require('../../src/host/codex-files');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(ok) { for (let i = 0; i < 100 && !ok(); i++) await settle(20); }
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `tower-codex-msg-${name}-`));

/* Just enough of the DOM for create(): elements with classes, attributes, children, text and listeners. */
class FakeEl {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this._text = ''; this.className = ''; this.parent = null; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(' '); } };
  }
  set textContent(t) { this.children = []; this._text = String(t); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  after(node) { const i = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(i + 1, 0, node); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} }); }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel) {
    if (sel === 'a[href]') return this.all().slice(1).filter((e) => e.tagName === 'A' && e.getAttribute('href') !== null);
    throw new Error(`no selector ${sel}`);
  }
  querySelector(sel) {
    const cls = /^\.([\w-]+)$/.exec(sel);
    return cls ? this.all().slice(1).find((e) => e.classList.contains(cls[1])) || null : null;
  }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const link = (href, text) => { const a = el('a', '', text); a.setAttribute('href', href); return a; };
const P = { linkFile: (href) => require('../../media/chat.js').linkFile(href) };

test('a file link reads as Codex\'s panel writes it: the file\'s name or the words, then the location', () => {
  const at = (p, line = 0, col = 0) => ({ path: p, line, col });
  assert.equal(M.fileLinkText('budget.py', '/w/budget.py:3', at('/w/budget.py', 3)), 'budget.py (line 3)', 'words that name the file');
  assert.equal(M.fileLinkText('the limits', 'file:///w/budget.py#L5', at('/w/budget.py', 5)), 'the limits (line 5)', 'other words keep theirs');
  assert.equal(M.fileLinkText('budget.py:2', 'budget.py:2', at('budget.py', 2)), 'budget.py (line 2)', 'words that are the address');
  assert.equal(M.fileLinkText('x.py:12', '/w/x.py:12', at('/w/x.py', 12)), 'x.py (line 12)', 'the words\' own location is not written twice');
  assert.equal(M.fileLinkText('', '/w/app/notes.md', at('/w/app/notes.md')), 'notes.md', 'no words: the file\'s name');
  assert.equal(M.fileLinkText('artifacts', '/w/artifacts', at('/w/artifacts')), 'artifacts', 'no location, the words as they are');
  assert.equal(M.fileLinkText('the range', '/w/a.py:3-5', at('/w/a.py', 3)), 'the range (lines 3-5)');
  assert.equal(M.fileLinkText('there', '/w/a.py:3:7', at('/w/a.py', 3, 7)), 'there (line 3, column 7)');
  assert.equal(M.fileLinkText('the limits (line 5)', '/w/budget.py:5', at('/w/budget.py', 5)), 'the limits (line 5)', 'already said');
});

test('a file link\'s icon is its type\'s, a folder\'s for a path that ends in a slash, else a file\'s', () => {
  assert.deepEqual(['/w/budget.py', '/w/data.json', '/w/README.md', '/w/run.sh', '/w/chart.png', '/w/app.ts', '/w/Makefile', '/w/artifacts', '/w/artifacts/', 'notes.txt'].map(M.fileIcon),
    ['python', 'json', 'markdown', 'terminal-bash', 'file-media', 'file-code', 'file-code', 'file', 'folder', 'file']);
  assert.equal(M.fileLinkTitle({ path: '/w/budget.py', line: 3 }), '/w/budget.py (line 3)');
  assert.equal(M.looksLikeFile('budget.py'), true);
  assert.equal(M.looksLikeFile('the limits'), false);
  assert.equal(M.looksLikeFile('src/x'), false, 'a path needs an extension or a line');
  assert.equal(M.looksLikeFile('notes.md:4'), true);
});

test('the page draws a Codex reply\'s file links with their icon and location, and leaves other links alone', () => {
  const cm = M.create({ el, icon, linkFile: P.linkFile });
  const md = el('div', 'md');
  const abs = link('/w/budget.py:3', 'budget.py');
  const lim = link('file:///w/budget.py#L5', 'the limits');
  const web = link('https://example.com/a', 'site');
  const img = link('https://example.com/c.png', 'web chart');
  img.className = 'image-link';
  const conv = link('#', 'Import bank statements');
  conv.className = 'conv-link';
  md.append(abs, lim, web, img, conv);
  cm.fileLinks(md);
  assert.deepEqual([abs.textContent, lim.textContent], ['budget.py (line 3)', 'the limits (line 5)']);
  assert.equal(abs.children[0].className, 'codicon codicon-python', 'the file\'s icon in front');
  assert.equal(abs.title, '/w/budget.py (line 3)');
  assert.ok(abs.classList.contains('cx-file'));
  assert.deepEqual([web.textContent, img.textContent, conv.textContent], ['site', 'web chart', 'Import bank statements'], 'not files');
  cm.fileLinks(md);
  assert.equal(abs.textContent, 'budget.py (line 3)', 'drawn once');
  assert.match(PAGE, /linkFiles\(target\);\n\s*if \(CM\) CM\.fileLinks\(target\);/, 'after the page links what it links');
  assert.match(PAGE, /for \(const code of \[\.\.\.target\.querySelectorAll\('code'\)\]\) \{\n\s*if \(CM \|\| code\.closest\('pre, a'\)\) continue;/, 'inline code is no link');
  assert.match(CSS, /body\[data-agent="Codex"\] \.md a\.cx-file \.codicon \{/);
});

test('a Codex link opens its file in the conversation\'s own group as a tab of its own; a folder opens nothing', async () => {
  const root = tmp('open');
  fs.writeFileSync(path.join(root, 'budget.py'), 'a\nb\nc\n');
  fs.mkdirSync(path.join(root, 'artifacts'));
  const vscode = createFakeVscode();
  vscode.Range = class { constructor(a, b, c, d) { Object.assign(this, { startLine: a, startCharacter: b, endLine: c, endCharacter: d }); } };
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  const errors = [];
  vscode.window.showErrorMessage = async (m) => { errors.push(m); };
  const panel = createFakePanel();
  panel.viewColumn = 1;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  conversation.cwd = root;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'openFile', path: 'budget.py', line: 3, col: 0 });
    await until(() => vscode.rec.commands.some((c) => c[0] === 'vscode.open'));
    const open = vscode.rec.commands.find((c) => c[0] === 'vscode.open');
    assert.equal(open[1].fsPath, path.join(root, 'budget.py'));
    assert.equal(open[2].preview, false, 'a tab of its own');
    assert.equal(open[2].viewColumn, 1, 'the conversation\'s group');
    assert.equal(open[2].selection.startLine, 2);
    const posted = panel.posted.length;
    panel.fromPage({ type: 'openFile', path: path.join(root, 'artifacts'), line: 0, col: 0 });
    await settle(150);
    assert.equal(vscode.rec.commands.filter((c) => c[0] === 'vscode.open').length, 1, 'a folder opens nothing');
    assert.equal(panel.posted.slice(posted).some((m) => m.type === 'paths'), false, 'nor is it unlinked');
    assert.equal(errors.some((m) => /not there any more/.test(m)), false, 'and nothing says it is gone');
  } finally { chat.dispose(); }
  assert.deepEqual(files.openOptions({ ViewColumn: { Active: -1 } }, {}), { preview: false, viewColumn: -1 }, 'from the side bar, the group in front');
});

test('a Codex reply\'s images are at most 200px, side by side, and turned off are "[Image]" with their path', () => {
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const img = rule('body[data-agent="Codex"] .md:not(.tool-image) img.reply-image');
  assert.match(img, /display: inline-block;/);
  assert.match(img, /max-width: min\(100%, 200px\);\n\s*max-height: 200px;/);
  assert.match(img, /cursor: zoom-in;/);
  assert.deepEqual(M.imageOffParts('/w/artifacts/chart.png'), { text: '[Image]', title: '/w/artifacts/chart.png' });
  assert.deepEqual(M.imageOffParts('data:image/png;base64,AAAA'), { text: '[Image]', title: '' });
  const cm = M.create({ el, icon });
  const off = cm.imageOff('/w/a.png');
  assert.deepEqual([off.tagName, off.className, off.textContent, off.title], ['SPAN', 'cx-image-off', '[Image]', '/w/a.png']);
  assert.match(PAGE, /const imageOff = \(src, alt\) => \(CM \? CM\.imageOff\(src\) : imageNote\(/);
  assert.match(PAGE, /if \(!caps\.replyImages && \(CM \? !\/\^\(\?:https\?:\)\?\\\/\\\/\/i\.test\(src\) : C\.imageKind\(src, true\) !== 'link'\)\)/,
    'a relative one too; a web image stays a link');
});

test('the larger view of a Codex image has Close image preview, no Previous on the first, no count and no zoom keys', () => {
  assert.deepEqual(M.viewerArrows(0, 3), { prev: false, next: true, count: '' });
  assert.deepEqual(M.viewerArrows(1, 3), { prev: true, next: true, count: '' });
  assert.deepEqual(M.viewerArrows(2, 3), { prev: true, next: false, count: '' });
  assert.deepEqual(M.viewerArrows(0, 1), { prev: false, next: false, count: '' });
  assert.equal(M.viewerZoomKey(), false);
  const cm = M.create({ el, icon });
  const tools = el('div', 'iv-tools');
  const download = el('button', 'iv-ctl iv-download');
  download.append(icon('desktop-download'));
  tools.append(download);
  const prev = el('button', 'iv-ctl iv-prev');
  prev.append(icon('chevron-left'));
  const next = el('button', 'iv-ctl iv-next');
  next.append(icon('chevron-right'));
  const count = el('span', 'iv-count', '2 of 3');
  const view = { download, prev, next, count };
  let closed = 0;
  cm.dressViewer(view, () => { closed++; });
  assert.equal(tools.children[1].getAttribute('aria-label'), 'Close image preview');
  tools.children[1].click();
  assert.equal(closed, 1);
  assert.deepEqual([download.children[0].className, prev.children[0].className, next.children[0].className],
    ['codicon codicon-download', 'codicon codicon-arrow-left', 'codicon codicon-arrow-right']);
  cm.paintViewer(view, 0, 3);
  assert.deepEqual([prev.hidden, next.hidden, count.textContent], [true, false, '']);
  assert.match(PAGE, /if \(CM\) CM\.dressViewer\(imageView, closeImage\);/);
  assert.match(PAGE, /if \(CM\) CM\.paintViewer\(imageView, i, list\.length\);\n\s*paintZoom\(\);/);
  assert.match(PAGE, /e\.preventDefault\(\); if \(!CM \|\| CM\.viewerZoomKey\(\)\) zoomImage\(/);
  assert.match(CSS, /body\[data-agent="Codex"\] #imageView \{\n\s*background: rgba\(0, 0, 0, 0\.88\);/, 'an almost black cover');
  assert.match(CSS, /body\[data-agent="Codex"\] #imageView button\.iv-ctl \{[^}]*border-radius: 50%;/, 'round buttons');
});

test('with its edge turned off, a Codex message has no edge and a faint fill', () => {
  assert.match(CSS, /body\[data-agent="Codex"\]\[data-off~="userMessageEdge"\] \.msg\.user \.user-box \{\n\s*border: 0;[^}]*background: color-mix\(in oklab, var\(--vscode-foreground\) 5%, transparent\);/);
});

test('a message that set a goal shows its objective, marked as a goal; any other stays as it is', () => {
  assert.equal(M.goalObjective('/goal Keep the import tests green'), 'Keep the import tests green');
  assert.equal(M.goalObjective('  /GOAL   two\nlines '), 'two\nlines');
  assert.equal(M.goalObjective('/goal'), '');
  assert.equal(M.goalObjective('/goals x'), '');
  assert.equal(M.goalObjective('set /goal x'), '');
  assert.deepEqual(M.userItem({ kind: 'user', text: '/goal Ship it', at: 1 }), { kind: 'user', text: 'Ship it', at: 1, goal: true });
  const plain = { kind: 'user', text: 'Ship it' };
  assert.equal(M.userItem(plain), plain);
  const sup = { kind: 'user', text: '/goal x', supervisor: { title: 'S' } };
  assert.equal(M.userItem(sup), sup, 'a supervisor\'s message is its own');
  assert.match(PAGE, /case 'user':\n\s*if \(CM\) item = entry\.item = CM\.userItem\(item\);/);
});

test('a Codex message goes without the token of a selection that goes with it as a card', () => {
  assert.equal(M.withoutTokens('@budget.py#L2-3  Check these lines and this chart.', ['@budget.py#L2-3']), 'Check these lines and this chart.');
  assert.equal(M.withoutTokens('See @a.py#L1-2, and @b.js#L3', ['@a.py#L1-2', '@b.js#L3']), 'See, and');
  assert.equal(M.withoutTokens('mail@a.py#L1-2 x', ['@a.py#L1-2']), 'mail@a.py#L1-2 x', 'only a token standing on its own');
  assert.equal(M.withoutTokens('@a.py#L1  fix\n    keep  this', ['@a.py#L1']), 'fix\n    keep  this', 'the rest as written');
  assert.equal(M.withoutTokens('two  spaces', []), 'two  spaces');
  assert.match(PAGE, /if \(CM\) msg\.text = CM\.withoutTokens\(text, named\.filter\(\(f\) => f\.startLine\)\.map\(\(f\) => f\.token\)\);/);
});

test('a long Codex paste goes as a file of its own, with a card and Show in text field', async () => {
  assert.equal(M.pasteAttaches('x'.repeat(M.PASTE_ATTACH_CHARS - 1)), false);
  assert.equal(M.pasteAttaches('x'.repeat(M.PASTE_ATTACH_CHARS)), true);
  assert.equal(M.pastePreview('\n\n# totals\nrow 2'), 'totals');
  assert.equal(M.pastePreview('   \n'), 'Pasted text');
  assert.equal(M.pastePreview('y'.repeat(200)).length, 80);
  const posted = [];
  let drawn = 0;
  const input = { value: 'before ', selectionStart: 7, selectionEnd: 7, dispatchEvent() {}, focus() {} };
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, input, render: () => { drawn++; } });
  const text = `row 1: totals\n${'row 2: 12.00\n'.repeat(600)}`;
  let prevented = false;
  assert.equal(cm.onPaste({ clipboardData: { getData: () => 'short' }, preventDefault() { prevented = true; } }), false, 'a short paste is the box\'s');
  assert.equal(prevented, false);
  assert.equal(cm.onPaste({ clipboardData: { getData: () => text }, preventDefault() { prevented = true; } }), true);
  assert.equal(prevented, true);
  assert.deepEqual(posted.map((m) => [m.type, m.text.length]), [['pasteFile', text.length]]);
  assert.equal(cm.hasPastes(), true);
  assert.deepEqual(cm.pasteFiles(), [], 'not before it is written');
  cm.pasteAnswered({ id: posted[0].id, path: '/c/attachments/x/Pasted text.txt', name: 'Pasted text.txt' });
  assert.deepEqual(cm.pasteFiles(), [{ path: '/c/attachments/x/Pasted text.txt', name: 'Pasted text.txt' }]);
  const card = cm.pasteChips()[0];
  assert.equal(card.className, 'att-card att-paste');
  assert.match(card.textContent, /^row 1: totalsShow in text field/);
  const show = card.all().find((e) => e.className === 'cx-paste-show');
  show.click();
  assert.equal(cm.hasPastes(), false, 'Show in text field takes it back');
  assert.equal(input.value, `before ${text}`, 'its words in the box');
  assert.deepEqual(posted[1], { type: 'pasteDrop', path: '/c/attachments/x/Pasted text.txt' }, 'its file removed');
  assert.ok(drawn >= 3);
  cm.onPaste({ clipboardData: { getData: () => text }, preventDefault() {} });
  cm.pasteAnswered({ id: posted[2].id, path: '/c/attachments/y/Pasted text.txt', name: 'Pasted text.txt' });
  cm.sent();
  assert.equal(cm.hasPastes(), false, 'gone with the message');
  assert.match(PAGE, /if \(CM && CM\.onPaste\(e\)\) return;/);
  assert.match(PAGE, /const files = \[\.\.\.named\.filter\(\(f\) => !f\.startLine\)\.map\(\(f\) => \(\{ path: f\.path, name: f\.name \}\)\), \.\.\.\(CM \? CM\.pasteFiles\(\) : \[\]\)\];/);
  assert.match(PAGE, /\} else if \(m\.type === 'pastedFile'\) \{\n\s*if \(CM\) CM\.pasteAnswered\(m\);/);
});

test('the extension writes a long paste under $CODEX_HOME/attachments and removes only such a folder', async () => {
  const home = tmp('home');
  const env = { CODEX_HOME: path.join(home, 'codex') };
  const f = await files.writePaste('hello\nworld', { env, home });
  assert.equal(f.name, 'Pasted text.txt');
  assert.equal(path.dirname(path.dirname(f.path)), path.join(home, 'codex', 'attachments'));
  assert.equal(fs.readFileSync(f.path, 'utf8'), 'hello\nworld');
  const other = path.join(home, 'keep.txt');
  fs.writeFileSync(other, 'x');
  assert.equal(await files.dropPaste(other, { env, home }), false, 'not one it made');
  assert.equal(fs.existsSync(other), true);
  assert.equal(await files.dropPaste(f.path, { env, home }), true);
  assert.equal(fs.existsSync(path.dirname(f.path)), false);
  await assert.rejects(files.writePaste('', { env, home }));
  assert.equal(files.attachmentsRoot({}, '/h'), path.join('/h', '.codex', 'attachments'));
});

test('a Codex conversation does not ask Resume paused goal?, opening with one paused or when the model pauses it', async () => {
  const vscode = createFakeVscode();
  const asked = [];
  vscode.window.showInformationMessage = async (title) => { asked.push(title); return undefined; };
  vscode.window.showWarningMessage = async (title) => { asked.push(title); return undefined; };
  const panel = createFakePanel();
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.goal = () => ({ status: 'paused', objective: 'Make every test pass', actions: ['resume', 'clear'] });
  conv.setGoal = async () => {};
  conv.resumeGoal = async () => { asked.push('resumed'); };
  conv.clearGoal = async () => {};
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle(60);
    conv.emit({ type: 'goal', goal: { status: 'active', objective: 'Make every test pass', actions: ['pause', 'clear'] } });
    conv.emit({ type: 'goal', goal: { status: 'paused', objective: 'Make every test pass', actions: ['resume', 'clear'] } });
    await settle(60);
    assert.deepEqual(asked, []);
  } finally { chat.dispose(); }
});

test('a turn Codex starts by itself for its goal has no line of its own; the other agents keep theirs', () => {
  const own = (engine) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1, unsolicited: true });
    s = vm.reduce(s, { type: 'text', delta: 'Worked on the goal.', at: 2 });
    return s.items.filter((it) => it.kind === 'notice').map((it) => it.text);
  };
  assert.deepEqual(own('codex'), []);
  assert.deepEqual(own('claude'), ['Claude Code started this turn on its own, for a background task or a scheduled prompt.']);
  assert.deepEqual(own('opencode'), ['OpenCode started this turn on its own, for a background subagent or command.']);
});
