// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Codex conversation's page draws messages and replies as Codex's own panel does (media/codex-messages.js,
 * src/host/codex-files.js): a reply's file links with the file's icon and "(line N)", opened in the conversation's own
 * editor group as a tab of their own, a folder link that opens nothing, inline code that is no link; the larger view
 * of a reply's image (Close image preview, no Previous on the first, no "2 of 3", no zoom keys); a message that set a
 * goal shown as its objective; a file range an @ names as a card in the message box rather than a token; a long paste
 * sent as a file of its own, kept in the conversation's own folder and deleted with the conversation; no Resume paused
 * goal? and no line on a turn Codex starts for its goal. Your messages, what went with them, a reply's images and the
 * message box's pictures and selections are drawn as on the other agents' pages, the Claude Code panel's new look.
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
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this._text = ''; this.className = ''; this.parent = null; this.dataset = {}; this.nodeType = 1; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    const add = (c) => { if (!list().includes(c)) self.className = [...list(), c].join(' '); };
    const remove = (c) => { self.className = list().filter((x) => x !== c).join(' '); };
    return { contains: (c) => list().includes(c), add, remove, toggle: (c, on) => { if (on === undefined ? !list().includes(c) : on) add(c); else remove(c); } };
  }
  get parentElement() { return this.parent; }
  get firstChild() { return this.children[0] || null; }
  get childNodes() { return this.children; }
  removeAttribute(k) { delete this.attrs[k]; }
  prepend(node) { node.detach(); node.parent = this; this.children.unshift(node); }
  replaceWith(node) { const i = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(i, 1, node); this.parent = null; }
  set textContent(t) { this.children = []; this._text = String(t); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  detach() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); } }
  append(...kids) { for (const k of kids) { if (k.detach) k.detach(); k.parent = this; this.children.push(k); } }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  after(node) { const i = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(i + 1, 0, node); }
  before(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); const i = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(i, 0, node); }
  get nextElementSibling() { if (!this.parent) return null; return this.parent.children[this.parent.children.indexOf(this) + 1] || null; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} }); }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel) {
    if (sel === 'a[href]') return this.all().slice(1).filter((e) => e.tagName === 'A' && e.getAttribute('href') !== null);
    const tagCls = /^([a-z]+)?(?:\.([\w-]+))?$/.exec(sel);
    if (tagCls) return this.all().slice(1).filter((e) => (!tagCls[1] || e.tagName === tagCls[1].toUpperCase()) && (!tagCls[2] || e.classList.contains(tagCls[2])));
    throw new Error(`no selector ${sel}`);
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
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

test('a Codex reply\'s images are drawn as on the other agents\' pages, and turned off are their words and their path', () => {
  assert.ok(!CSS.includes('img.reply-image'), 'no size of its own for a reply\'s image');
  assert.equal(M.imageOffParts, undefined, 'no "[Image]" of Codex\'s');
  assert.match(PAGE, /const imageOff = \(src, alt\) => imageNote\(IMG_DATA\.test\(src\) \? '' : src, alt \|\| 'Image', 'image-off'\);/);
  assert.match(PAGE, /if \(!caps\.replyImages && C\.imageKind\(src, true\) !== 'link'\)/, 'a web image stays a link');
});

test('a Codex reply\'s image at a relative path is asked for as on the other pages, with no empty square of its own', () => {
  assert.equal(M.imageBlankFor, undefined);
  assert.equal(M.create({ el, icon }).imageBlank, undefined);
  assert.ok(!PAGE.includes('CM.imageBlank'), 'the page makes no square for it');
  assert.ok(!CSS.includes('cx-image-blank'));
});

test('what went with a Codex message is a chip each above its words in its box, as on the other pages', () => {
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user') };
  entry.box = el('div', 'user-box');
  entry.att = el('div', 'user-att');
  entry.box.append(entry.att, el('div', 'fold'));
  entry.el.append(entry.box, el('div', 'user-actions'));
  const card = (a) => el('span', `att-card att-${a.kind}`, a.name);
  const list = [{ kind: 'selection', name: 'budget.py:2-3', path: '/w/budget.py' }, { kind: 'image', name: 'Image', url: 'data:image/png;base64,AA' }, { kind: 'file', name: 'notes.md', path: '/w/notes.md' }];
  cm.userAttachments(entry, list, card);
  assert.deepEqual(entry.el.children.map((c) => c.className), ['user-box', 'user-actions'], 'in the message\'s box');
  assert.deepEqual(entry.box.children.map((c) => c.className), ['user-att', 'fold'], 'above its words');
  assert.deepEqual(entry.att.children.map((c) => [c.className, c.textContent]), [['att-card att-selection', 'budget.py:2-3'], ['att-card att-image', 'Image'], ['att-card att-file', 'notes.md']],
    'each the page\'s own card, in the order they came');
  cm.userAttachments(entry, list.slice(1, 2), card);
  assert.deepEqual(entry.att.children.map((c) => c.textContent), ['Image'], 'drawn again in place');
  assert.match(PAGE, /const atts = CM \? item\.attachments \|\| \[\] : /, 'a Codex message\'s, as they came');
  assert.match(PAGE, /if \(CM\) CM\.userAttachments\(entry, atts, attachmentEl\);\n\s*else entry\.att\.replaceChildren\(\.\.\.atts\.map\(attachmentEl\)\);/);
  assert.ok(!CSS.includes('.cx-att'), 'no layout of its own at the right');
  assert.match(CSS, /body\[data-agent="Codex"\] \.msg\.user \.att-card\.cx-pill \{[^}]*padding: 6px 8px;[^}]*font-size: 12px;[^}]*border-radius: 9999px;/, 'Parent chat keeps its pill');
});

test('a file range an @ names in a Codex message box is a card of Codex\'s own, not a token, and goes as the message\'s range', () => {
  let drawn = 0;
  const cm = M.create({ el, icon, render: () => { drawn++; } });
  assert.deepEqual(M.resourceParts({ path: '/w/budget.py', name: 'budget.py', startLine: 2, endLine: 3 }), { name: 'budget.py', lines: '2-3', type: 'PY', path: '/w/budget.py', line: 2 });
  assert.equal(M.resourceParts({ path: '/w/a.js', startLine: 4, endLine: 4 }).lines, '4', 'one line');
  const sel = { token: '@budget.py#L2-3', path: '/w/budget.py', rel: 'budget.py', name: 'budget.py', startLine: 2, endLine: 3 };
  const whole = { token: '@notes.md', path: '/w/notes.md', rel: 'notes.md', name: 'notes.md' };
  assert.deepEqual(cm.takeRanges([sel, whole]), [], 'a whole file is a card too (codex-context-files.test.js)');
  cm.sent();
  cm.takeRanges([sel]);
  assert.equal(cm.hasCards(), true);
  assert.ok(drawn >= 1);
  cm.takeRanges([sel]);
  assert.deepEqual(cm.rangeFiles(), [{ path: '/w/budget.py', name: 'budget.py', startLine: 2, endLine: 3 }], 'once');
  const card = cm.rangeChips()[0];
  assert.equal(card.className, 'att-card cx-res');
  assert.deepEqual(card.children.map((c) => c.className), ['cx-res-icon', 'cx-res-words', 'cx-res-remove']);
  assert.deepEqual([card.children[0].children[0].className, card.children[1].children.map((c) => c.textContent)], ['codicon codicon-python', ['budget.py', 'PY \u00b7 2-3']]);
  assert.equal(card.children[2].getAttribute('aria-label'), 'Remove budget.py');
  card.children[2].click();
  assert.deepEqual([cm.rangeFiles(), cm.hasCards()], [[], false], '\u00d7 takes it out');
  cm.takeRanges([sel]);
  cm.sent();
  assert.deepEqual(cm.rangeFiles(), [], 'gone with the message');
  const mine = cm.resourceCard({ path: '/w/a.py', name: 'a.py', startLine: 1, endLine: 9 }, 'sel:7');
  assert.equal(mine.children[2].dataset.remove, 'sel:7', 'a selection of the page\'s own is taken out by the page');
  assert.match(PAGE, /const inline = CM && !m\.draft \? CM\.takeRanges\(refs\) : refs;\n[\s\S]{0,200}if \(inline\.length && !m\.draft\) \{[\s\S]{0,160}C\.insertRefs\(text, at, inline\);/);
  assert.match(PAGE, /attachEl\.replaceChildren\(\.\.\.\(CM \? CM\.rangeChips\(\) : \[\]\), \.\.\.chips, \.\.\.\(CM \? CM\.pasteChips\(\) : \[\]\)\);/);
  assert.ok(!PAGE.includes('CM.resourceCard('), 'a selection the editor adds is the page\'s own chip, as on the other pages');
  assert.match(PAGE, /\.\.\.\(CM \? CM\.rangeFiles\(\) : \[\]\)\];/);
  assert.match(PAGE, /\|\| \(!!CM && CM\.hasCards\(\)\);/);
  assert.ok(!CSS.includes('#attachments .att-chip.att-image'), 'and so is a picture in the box');
  assert.match(CSS, /body\[data-agent="Codex"\] #attachments \.att-card\.cx-res \{[^}]*padding: 6px 24px 6px 6px;[^}]*border-radius: 10px;/);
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
  assert.match(PAGE, /e\.preventDefault\(\); if \(CM && CM\.viewerZoomKey\(\)\) zoomImage\(/);
  assert.match(CSS, /body\[data-agent="Codex"\] #imageView \{\n\s*background: rgba\(0, 0, 0, 0\.88\);/, 'an almost black cover');
  assert.match(CSS, /body\[data-agent="Codex"\] #imageView button\.iv-ctl \{[^}]*border-radius: 50%;/, 'round buttons');
});

test('with its edge turned off, a Codex message takes the shared fill alone, as on the other pages, with no look of its own', () => {
  assert.ok(!CSS.includes('[data-off~="userMessageEdge"]'), 'codex-messages.css has no rule for it');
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
  assert.equal(M.pastePreview('\n\n# totals\nrow 2'), '# totals row 2', 'the paste in one line, as Codex\'s panel titles its card');
  assert.equal(M.pastePreview('a\n\n\t b'), 'a b', 'every run of white space as one space');
  assert.equal(M.pastePreview('   \n'), 'Pasted text');
  assert.equal(M.pastePreview('y'.repeat(200)), `${'y'.repeat(79)}…`, 'cut to 80 characters, the last of them an ellipsis');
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
  assert.equal(card.className, 'att-card att-paste opens');
  assert.match(card.textContent, /^row 1: totals row 2: 12\.00 row 2: 12\.00 [^…]*…Show in text field/);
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
  assert.match(PAGE, /const files = \[\.\.\.named\.filter\(\(f\) => !f\.startLine && AGENT !== 'Claude Code'\)\.map\(\(f\) => \(\{ path: f\.path, name: f\.name \}\)\), \.\.\.\(CM \? CM\.pasteFiles\(\) : \[\]\)\];/);
  assert.match(PAGE, /\} else if \(m\.type === 'pastedFile'\) \{\n\s*if \(CM\) CM\.pasteAnswered\(m\);/);
});

const THREAD = '01a20000-0000-7000-8000-00000000aa01';
test('the extension writes a long paste in the conversation\'s own folder and removes only what it made', async () => {
  const home = tmp('home');
  const codexHome = path.join(home, 'codex');
  const env = { CODEX_HOME: codexHome };
  const own = path.join(codexHome, 'scratch', '-w-app-caf--', THREAD);
  assert.equal(files.conversationFolder(codexHome, '/w/app.caf\u00e9\u{1F600}', THREAD), own, 'named as the work plan plugin names it, a dash a character');
  assert.equal(files.conversationFolder(codexHome, '', THREAD), path.join(codexHome, 'scratch', '-', THREAD));
  assert.equal(files.conversationFolder(codexHome, '/w', 'ses_1'), '', 'not a Codex conversation\'s id');
  const chat = { conversation: { id: THREAD, cwd: '/w/app.caf\u00e9\u{1F600}' } };
  const dir = files.pastesFolderOf(chat, { env, home });
  assert.equal(dir, path.join(own, 'attachments'));
  assert.equal(files.pastesFolderOf({ conversation: { id: '', cwd: '/w' } }, { env, home }), '', 'no id yet, no folder');
  const f = await files.writePaste('hello\nworld', dir);
  assert.equal(f.name, 'Pasted text.txt');
  assert.equal(path.dirname(path.dirname(f.path)), dir);
  assert.equal(fs.readFileSync(f.path, 'utf8'), 'hello\nworld');
  const other = path.join(home, 'keep.txt');
  fs.writeFileSync(other, 'x');
  assert.equal(await files.dropPaste(other, { env, home }), false, 'not one it made');
  assert.equal(fs.existsSync(other), true);
  const stray = path.join(codexHome, 'attachments', 'fa4efa4e-0000-4000-8000-000000000018', 'Pasted text.txt');
  fs.mkdirSync(path.dirname(stray), { recursive: true });
  fs.writeFileSync(stray, 'x');
  assert.equal(await files.dropPaste(stray, { env, home }), false, 'nor one outside a conversation\'s folder');
  assert.equal(await files.dropPaste(f.path, { env, home }), true);
  assert.equal(fs.existsSync(own), false, 'the conversation\'s folder goes once nothing is left in it');
  await assert.rejects(files.writePaste('', dir));
  await assert.rejects(files.writePaste('words', ''), /no folder of its own/);
  assert.equal(files.codexHomeOf({}, '/h'), path.join('/h', '.codex'));
});

test('deleting a conversation removes the pastes in each of its own folders and leaves the rest', async () => {
  const codexHome = path.join(tmp('del'), 'codex');
  const a = await files.writePaste('one', path.join(files.conversationFolder(codexHome, '/w/app', THREAD), 'attachments'));
  const b = await files.writePaste('two', path.join(files.conversationFolder(codexHome, '/w/moved', THREAD), 'attachments'));
  const theirs = path.join(files.conversationFolder(codexHome, '/w/app', THREAD), 'chart.png');
  fs.writeFileSync(theirs, 'png');
  const odd = path.join(files.conversationFolder(codexHome, '/w/app', THREAD), 'attachments', 'fa4efa4e-0000-4000-8000-000000000018');
  fs.mkdirSync(odd, { recursive: true });
  fs.writeFileSync(path.join(odd, 'notes.md'), 'x');
  const other = await files.writePaste('three', path.join(files.conversationFolder(codexHome, '/w/app', '01a20000-0000-7000-8000-00000000aa02'), 'attachments'));
  const gone = await files.dropConversation(THREAD, codexHome);
  assert.deepEqual(gone.sort(), [path.dirname(a.path), path.dirname(b.path)].sort());
  assert.deepEqual([fs.existsSync(a.path), fs.existsSync(b.path), fs.existsSync(theirs), fs.existsSync(odd), fs.existsSync(other.path)], [false, false, true, true, true],
    'what the model kept there, a folder holding anything but a paste, and another conversation\'s paste stay');
  assert.equal(fs.existsSync(files.conversationFolder(codexHome, '/w/moved', THREAD)), false, 'a folder left empty goes');
  assert.deepEqual(await files.dropConversation('ses_x', codexHome), []);
  assert.deepEqual(await files.dropConversation(THREAD, path.join(codexHome, 'none')), []);
});

test('a Codex chat panel writes a long paste where its conversation keeps its own files, and keeps none without an id', async () => {
  const home = tmp('panel');
  const codexHome = path.join(home, 'codex');
  const was = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const make = (id) => {
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = 'codex';
    conversation.id = id;
    conversation.cwd = '/w/app';
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
    panel.fromPage({ type: 'ready' });
    return { panel, chat };
  };
  const one = make(THREAD);
  const none = make('');
  try {
    one.panel.fromPage({ type: 'pasteFile', id: 'paste1', text: 'x'.repeat(6000) });
    none.panel.fromPage({ type: 'pasteFile', id: 'paste1', text: 'y'.repeat(6000) });
    await until(() => one.panel.posted.some((m) => m.type === 'pastedFile') && none.panel.posted.some((m) => m.type === 'pastedFile'));
    const got = one.panel.posted.find((m) => m.type === 'pastedFile');
    assert.equal(path.dirname(path.dirname(got.path)), path.join(codexHome, 'scratch', '-w-app', THREAD, 'attachments'));
    assert.equal(fs.readFileSync(got.path, 'utf8').length, 6000);
    const refused = none.panel.posted.find((m) => m.type === 'pastedFile');
    assert.match(refused.error, /no folder of its own/, 'the page keeps the words in its box');
    assert.equal(fs.existsSync(path.join(codexHome, 'attachments')), false, 'nothing under Codex\'s own attachments folder');
  } finally {
    one.chat.dispose(); none.chat.dispose();
    if (was === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = was;
  }
});

test('deleting a Codex conversation, an ordinary or a temporary one, deletes its pastes with it', async () => {
  const { createEngineSource, AGENTS } = require('../../src/host/engine-source');
  const home = tmp('source');
  const codexHome = path.join(home, '.codex');
  const ID = THREAD, TEMP = '01a20000-0000-7000-8000-00000000aa03', KID = '01a20000-0000-7000-8000-00000000aa04';
  const pastes = {};
  for (const id of [ID, TEMP, KID]) pastes[id] = await files.writePaste('words', path.join(files.conversationFolder(codexHome, '/w/app', id), 'attachments'));
  const deleted = [];
  const engine = { deleteTemporary: async (id) => { deleted.push(['temporary', id]); return { sessionId: id, outcome: 'done', reason: '', children: [KID] }; } };
  const made = createEngineSource(AGENTS.find((a) => a.engine === 'codex'), {
    vscode: { workspace: { isTrusted: true }, window: { tabGroups: { activeTabGroup: null, onDidChangeTabs: () => ({ dispose() {} }) } } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex', deleteSession: async (id) => { deleted.push(['delete', id]); },
      engine: () => engine },
    manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
    temporary: () => ({ supported: () => true, registered: (id) => id === TEMP }),
    folders: () => [], log: () => {}, env: {}, home,
  });
  try {
    const r1 = await made.source.runSessionAction('delete', [ID], {});
    const r2 = await made.source.runSessionAction('delete', [TEMP], { temporary: true });
    assert.deepEqual([r1.results[0].outcome, r2.results[0].outcome], ['done', 'done']);
    assert.deepEqual(deleted, [['delete', ID], ['temporary', TEMP]]);
    assert.deepEqual([ID, TEMP, KID].map((id) => fs.existsSync(pastes[id].path)), [false, false, false], 'its pastes and its sub-agents\' are gone');
  } finally { made.dispose(); }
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

/* The body of the rule in codex-messages.css whose selector list is exactly `sel`. */
const cssRule = (sel) => {
  for (let i = CSS.indexOf(`${sel} {`); i >= 0; i = CSS.indexOf(`${sel} {`, i + 1)) {
    const before = CSS.slice(0, i).trimEnd();
    if (!before || before.endsWith('}') || before.endsWith('*/') || before.endsWith('{')) return CSS.slice(i, CSS.indexOf('}', i));
  }
  assert.fail(`no rule ${sel}`);
};

test('a Codex message is the box the other pages draw, with no bubble of its own', () => {
  for (const sel of ['body[data-agent="Codex"] .msg.user:not(.queued-msg) .user-box', 'body[data-agent="Codex"] .msg.user > .user-att.cx-att']) {
    assert.ok(!CSS.includes(`${sel} {`), `no rule ${sel}`);
  }
});

test('a Codex message\'s time stays at the start of its words in its box, as on the other pages', () => {
  assert.ok(!CSS.includes('body[data-agent="Codex"] .msg.user:not(.queued-msg) > .meta'), 'no line of its own above the message');
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user'), item: { kind: 'user', text: 'x' } };
  entry.box = el('div', 'user-box');
  entry.meta = el('div', 'meta');
  entry.meta.append(el('span', 'time', '10:00:00'));
  const clip = el('div', 'fold-clip');
  clip.append(entry.meta, el('div', 'bubble', 'x'));
  entry.box.append(clip);
  entry.el.append(entry.box, el('div', 'user-actions'));
  cm.userEntry(entry);
  assert.deepEqual(entry.el.children.map((c) => c.className), ['cx-role-heading', 'user-box', 'user-actions'], 'the heading a screen reader reads, then the box');
  assert.equal(clip.children[0], entry.meta, 'the time before the words');
  assert.equal(entry.box.querySelector('.cx-head'), null, 'your own message has no line at its top');
  assert.match(PAGE, /paintSentGoal\(entry, item\);\n\s*if \(CM\) CM\.userEntry\(entry\);\n\s*if \(!resetting\) paintFold\(entry\);/);
});

test('a supervisor\'s line and another conversation\'s name stay where the other agents\' pages put them, not at the top of a Codex message\'s box', () => {
  const cm = M.create({ el, icon });
  const make = () => {
    const entry = { el: el('div', 'msg user supervisor'), item: { kind: 'user', text: 'x', supervisor: { title: 'S' } } };
    entry.box = el('div', 'user-box');
    entry.meta = el('div', 'meta');
    entry.meta.append(el('span', 'time', '10:00:00'));
    const clip = el('div', 'fold-clip');
    clip.append(entry.meta, el('div', 'bubble', 'x'));
    entry.box.append(clip);
    entry.el.append(entry.box);
    return entry;
  };
  const sup = make();
  sup.sup = { box: el('div', 'relay-by') };
  sup.el.append(sup.sup.box);
  cm.userEntry(sup);
  assert.deepEqual(sup.box.children.map((c) => c.className), ['fold-clip'], 'no line of its own at the top of its box');
  assert.equal(sup.el.children[sup.el.children.length - 1], sup.sup.box, "the supervisor's line stays under the box");
  const peer = make();
  peer.peer = { box: el('span', 'peer-from') };
  peer.meta.append(peer.peer.box);
  cm.userEntry(peer);
  assert.equal(peer.meta.children[1], peer.peer.box, "the sender's name stays on the line over its words");
  assert.ok(!CSS.includes('.cx-head'), 'and has no look of its own');
});

test('a long Codex message folds as on the other pages, with no fold of its own', () => {
  for (const sel of ['body[data-agent="Codex"] .msg.user:not(.peer) .fold-clip.folded', 'body[data-agent="Codex"] .msg.user .fold-more']) {
    assert.ok(!CSS.includes(sel), `no rule ${sel}`);
  }
  assert.equal(/\.fold-(more|less)::after/.test(CSS), false, 'no arrow drawn after the button');
});

test('a Codex reply\'s image has no width of its own, alone in its paragraph or among words', () => {
  assert.ok(!CSS.includes('cx-wide'));
  assert.equal(M.aloneInParagraph, undefined);
});

test('the larger view of a Codex image has 36px zoom buttons and a percentage at least 64px wide', () => {
  assert.match(cssRule('body[data-agent="Codex"] #imageView .iv-zoom button.iv-ctl'), /width: 36px;\n\s*height: 36px;/);
  assert.match(cssRule('body[data-agent="Codex"] #imageView .iv-pct'), /min-width: 64px;/);
});

test('the list of a Codex conversation\'s messages has 11px words, 5px corners and rows 10px in', () => {
  assert.match(cssRule('body[data-agent="Codex"] #outline'), /padding: 5px 0;\n\s*font-size: 11px;[\s\S]*border-radius: 5px;/);
  assert.match(cssRule('body[data-agent="Codex"] #outline .outline-filter'), /padding: 3px 6px;\n\s*font-size: 11px;\n\s*border-radius: 3px;/);
  assert.match(cssRule('body[data-agent="Codex"] #outline .outline-row,\nbody[data-agent="Codex"] #outline .outline-none'), /padding: 4px 10px;/);
});

test('a Codex reply that is only a dash is drawn as Markdown, and hidden with its turn\'s figures as on the other pages', () => {
  assert.ok(!/body\[data-agent="Codex"\][^{]*\.msg\.reply\.quiet/.test(CSS), 'no rule of a Codex page\'s own shows a quiet reply');
  assert.match(PAGE, /if \(e\.item && e\.item\.quiet === true && !CM\) \{ e\.body\.textContent = e\.text;/, 'only a page other than Codex\'s draws it as its words');
});

test('with userMessageEdge off, a Codex supervisor\'s and another conversation\'s message keep their bar and fill, as on the other pages', () => {
  assert.ok(!/body\[data-agent="Codex"\]\[data-off~="userMessageEdge"\]/.test(CSS), 'no rule of a Codex page\'s own for the setting');
});

test('a Codex supervisor\'s message and another conversation\'s take the colours every agent\'s page gives them', () => {
  assert.ok(!CSS.includes('body[data-agent="Codex"] .msg.user.supervisor'), 'no purples of its own');
  assert.ok(!CSS.includes('.sup-badge'), 'no badge of its own');
});
test('a Codex file link is judged and written as Codex\'s panel does', () => {
  assert.equal(M.looksLikeFile('a.code-workspace'), true, 'its longer extensions');
  for (const call of ['Foo::bar()', 'a?.b()', 'f(...)', 'vec<T>()']) assert.equal(M.looksLikeFile(`${call}`), false, call);
  assert.equal(M.locationText(M.locationOf('/w/a.py:3:4-5:9')), 'lines 3-5, columns 4-9');
  assert.equal(M.locationText(M.locationOf('/w/a.py#L3C4-L3C9')), 'line 3, columns 4-9');
  assert.equal(M.locationText({ endLine: 7 }), 'line 7', 'only its last line');
  assert.equal(M.fileLinkText('', '/w/README.md#setup', { path: '/w/README.md' }), 'README.md#setup', 'with its fragment');
  assert.deepEqual(['setup', 'docs/setup', 'src/a.ts', '/w/a', 'file:///w/a', 'notes.md:4', 'https://x/a.py'].map(M.isFileHref), [false, false, true, true, true, true, false]);
  const cm = M.create({ el, icon, linkFile: P.linkFile });
  const md = el('div', 'md');
  const plain = link('setup', 'setup');
  const file = link('src/a.ts', 'src/a.ts');
  md.append(plain, file);
  cm.fileLinks(md);
  assert.deepEqual([plain.classList.contains('cx-file'), plain.textContent], [false, 'setup'], '[setup](setup) stays a link');
  assert.equal(file.classList.contains('cx-file'), true);
});

test('a Codex paste of more than 25000 characters cannot be put back, and a click on its card opens the pasted file', () => {
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, input: { value: '', dispatchEvent() {}, focus() {} }, render: () => {} });
  const big = 'z'.repeat(30000);
  cm.onPaste({ clipboardData: { getData: () => big }, preventDefault() {} });
  cm.pasteAnswered({ id: posted[0].id, path: '/c/a/Pasted text.txt', name: 'Pasted text.txt' });
  const card = cm.pasteChips()[0];
  assert.equal(card.all().some((e) => e.className === 'cx-paste-show'), false, 'no Show in text field');
  assert.equal(card.all().find((e) => e.className === 'cx-paste-sub').textContent, 'Pasted text');
  card.click();
  assert.deepEqual(posted[posted.length - 1], { type: 'openFile', path: '/c/a/Pasted text.txt', line: 0, col: 0 });
  assert.equal(M.PASTE_RESTORE_MAX, 25000);
});

test('the review comments a Codex reply leaves are a card in their place, not their directives', () => {
  const text = 'Two issues:\n::code-comment{title="[P1] Null check" body="It can be null." file="/w/src/a.ts" start=10 end=12}\n'
    + '::code-comment{title="Leak" body="Nothing closes it." file="/w/src/b.ts" start=3 priority=2}\nThat is all.';
  const got = M.takeCodeComments(text, (n) => `TOKEN${n}`);
  assert.equal(got.text, 'Two issues:\n\nTOKEN0\n\nThat is all.');
  assert.deepEqual(got.groups[0].map((c) => [c.priority, c.title, c.file, c.start, c.end]), [['P1', 'Null check', '/w/src/a.ts', 10, 12], ['P2', 'Leak', '/w/src/b.ts', 3, 3]]);
  assert.equal(M.takeCodeComments('::code-comment{title="x"}', () => 'T').text.trim(), '', 'one that is no comment is left out too');
  assert.equal(M.takeCodeComments('```\n::code-comment{title="a" body="b" file="c"}\n```', () => 'T').groups.length, 0, 'words in a code block');
  const posted = [];
  const cm = M.create({ el, icon, linkFile: P.linkFile, api: { postMessage: (m) => posted.push(m) }, inFolder: (p) => p.replace('/w/', '') });
  const more3 = ['c', 'd', 'e'].map((n) => `::code-comment{title="${n}" body="b" file="/w/${n}.ts"}`).join('\n');
  assert.equal(M.takeCodeComments(`${text}\n${more3}`, (n) => `T${n}`).groups.length, 2, 'two runs with words between them are two cards');
  const said = cm.takeComments(text.replace('\nThat is all.', `\n\n${more3}\nThat is all.`));
  assert.ok(!said.includes('::code-comment'));
  const md = el('div', 'md');
  for (const part of said.split(/\n\n+/)) md.append(el('p', '', part));
  cm.fileLinks(md);
  const card = md.children.find((c) => c.className === 'cx-comments');
  assert.ok(card, 'a card');
  assert.equal(card.all().find((e) => e.className === 'cx-comments-title').textContent, '5 comments', 'the runs on lines next to each other are one card');
  const rows = card.all().filter((e) => e.className === 'cx-comment');
  assert.equal(rows.length, 3, 'three of them');
  assert.equal(rows[0].getAttribute('aria-label'), 'View Null check in src/a.ts:10-12');
  assert.equal(rows[1].getAttribute('aria-label'), 'View Leak in src/b.ts:3');
  const more = card.all().find((e) => e.className === 'cx-comments-more');
  assert.equal(more.textContent, 'Show 2 more comments');
  more.click();
  assert.equal(card.all().filter((e) => e.className === 'cx-comment').length, 5);
  assert.equal(card.all().find((e) => e.className === 'cx-comments-more').textContent, 'Collapse comments');
  card.all().find((e) => e.className === 'cx-comment').click();
  assert.deepEqual(posted.pop(), { type: 'openFile', path: '/w/src/a.ts', line: 10, col: 0 });
  assert.ok(!md.textContent.includes('cxcodecomments'), 'no token left');
  assert.match(PAGE, /P\.markdownHtml\(md, C\.driveSlashes\(CM \? CM\.takeComments\(text\) : text\), plainOpen\)/);
});

test('a Codex message that carries out a changed plan says Yes, implement this plan and offers no Edit message; "Please implement the plan." is drawn as written', () => {
  assert.deepEqual(M.userItem({ kind: 'user', text: 'PLEASE IMPLEMENT THIS PLAN:\n1. Add the test.' }), { kind: 'user', text: 'Yes, implement this plan', implementPlan: true });
  assert.deepEqual(M.userItem({ kind: 'user', text: 'Please implement the plan.' }), { kind: 'user', text: 'Please implement the plan.' });
  assert.deepEqual(M.userItem({ kind: 'user', text: 'Please implement the plan now' }), { kind: 'user', text: 'Please implement the plan now' });
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user'), box: el('div', 'user-box'), item: { kind: 'user', implementPlan: true } };
  entry.el.append(entry.box);
  cm.userEntry(entry);
  assert.ok(entry.el.classList.contains('cx-implement'));
  assert.match(cssRule('body[data-agent="Codex"] .msg.user.cx-implement .edit-msg'), /display: none !important;/);
});

test('a Codex sub-agent\'s first message that carries on its parent\'s turns shows Parent chat, which opens the parent', () => {
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) } });
  const make = () => { const entry = { el: el('div', 'msg user') }; entry.box = el('div', 'user-box'); entry.att = el('div', 'user-att'); entry.box.append(entry.att); entry.el.append(entry.box); return entry; };
  const first = make();
  cm.userAttachments(first, [{ kind: 'file', name: 'a.py', path: '/w/a.py' }, { kind: 'parent-context', name: 'Parent chat' }], (a) => el('span', 'x', a.name));
  const pills = first.att.children;
  assert.deepEqual(pills.map((p) => p.textContent), ['Parent chat', 'a.py'], 'first among them');
  assert.equal(pills[1].className, 'x', 'the rest are the page\'s cards');
  pills[0].click();
  assert.deepEqual(posted, [{ type: 'openParent' }]);
  const second = make();
  cm.userAttachments(second, [], (a) => el('span', 'x', a.name));
  assert.equal(second.att.children.length, 0);
});

test('a picture in a Codex message box is the page\'s chip, named as the Claude Code panel names it', () => {
  assert.equal(M.create({ el, icon }).imageChip, undefined);
  assert.match(PAGE, /chip\.append\(thumb, el\('span', 'att-name', imageLabel\(img\)\), x\);\n\s*chip\.title = img\.name;\n\s*chips\.push\(chip\);/);
  assert.match(PAGE, /if \(img\.name !== 'image\.png'\) return img\.name;/, 'a pasted one is Image');
});

test('a paste sent with a Codex message is drawn as the page\'s file chip, named by its first words', () => {
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user') };
  entry.box = el('div', 'user-box');
  entry.att = el('div', 'user-att');
  entry.box.append(entry.att);
  entry.el.append(entry.box);
  const chip = (a) => { const c = el('span', `att-card att-${a.kind}`, a.name); c.dataset.path = a.path; return c; };
  cm.userAttachments(entry, [{ kind: 'paste', name: 'row 1: totals row 2', path: '/c/a/Pasted text.txt' }], chip);
  const card = entry.att.children[0];
  assert.equal(card.className, 'att-card att-file cx-sent-paste');
  assert.equal(card.dataset.path, '/c/a/Pasted text.txt', 'a click opens the pasted file');
  assert.equal(card.textContent, 'row 1: totals row 2', 'its first words, with no "Pasted text" under them');
});

test('a Codex link to another conversation is underlined only on hover, with the page\'s own hover label', () => {
  assert.match(cssRule('body[data-agent="Codex"] .md a.conv-link'), /color: var\(--vscode-textLink-foreground\);\n\s*text-decoration: none;/);
  assert.match(cssRule('body[data-agent="Codex"] .md a.conv-link:hover'), /text-decoration: underline;/);
  const cm = M.create({ el, icon, linkFile: P.linkFile });
  const md = el('div', 'md');
  const conv = link('#', 'Import bank statements');
  conv.className = 'conv-link';
  conv.setAttribute('title', 'Import bank statements · Codex · 2 hours ago');
  md.append(conv);
  cm.fileLinks(md);
  assert.deepEqual([conv.getAttribute('title'), conv.dataset.tip], [null, 'Import bank statements · Codex · 2 hours ago']);
});

test('each message has the heading only a screen reader reads before it, as Codex\'s panel: You said: and ChatGPT said:, which takes the focus', () => {
  assert.deepEqual(M.ROLE_WORDS, { user: 'You said:', assistant: 'ChatGPT said:' });
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user'), item: { kind: 'user', text: 'x' } };
  entry.box = el('div', 'user-box');
  entry.meta = el('div', 'meta');
  entry.el.append(entry.meta, entry.box);
  cm.userEntry(entry);
  cm.userEntry(entry);
  const mine = entry.el.children[1];
  assert.deepEqual([entry.el.children.length, mine.tagName, mine.textContent, mine.getAttribute('data-conversation-role'), mine.getAttribute('tabindex')],
    [3, 'H4', 'You said:', 'user', null], 'once, before the message, after its time');
  const reply = el('div', 'msg reply tl');
  const meta = el('div', 'meta');
  const body = el('div', 'md');
  reply.append(meta, body);
  cm.fileLinks(body);
  cm.fileLinks(body);
  const said = reply.children[1];
  assert.deepEqual([reply.children.length, said.tagName, said.textContent, said.getAttribute('data-conversation-role'), said.getAttribute('tabindex'), said.className],
    [3, 'H4', 'ChatGPT said:', 'assistant', '-1', 'cx-role-heading'], 'a reply\'s, before its words, focusable by the page alone');
  const plan = el('div', 'plan-card');
  const planBody = el('div', 'md');
  plan.append(planBody);
  cm.fileLinks(planBody);
  assert.equal(plan.children.length, 1, 'Markdown that is not a reply has none');
  const withHeading = { querySelector: (sel) => (sel === '[data-conversation-role="assistant"]' ? said : null) };
  const without = { querySelector: () => null };
  assert.equal(M.latestReplyHeading([withHeading, without]), said, 'the latest reply that has one');
  assert.equal(M.latestReplyHeading([]), null);
  assert.match(CSS, /\.cx-role-heading \{[^}]*position: absolute;[^}]*clip-path: inset\(50%\);[^}]*user-select: none;/, 'out of sight and out of a selection');
});

test('on Codex\'s page a path in a reply\'s words and a name taken for an address stay text, as Codex\'s page leaves them', () => {
  const fn = PAGE.slice(PAGE.indexOf('  function linkFiles(target) {'), PAGE.indexOf('  /* The file of a read, edit or write row;'));
  assert.ok(fn.length > 0);
  assert.match(fn, /if \(CM\) \{ if \(!\/\^www\\\.\/i\.test\(text\)\) a\.replaceWith\(document\.createTextNode\(text\)\); continue; \}/,
    'http://README.md, made of README.md, goes back to its words; www. addresses stay links');
  assert.ok(fn.indexOf('if (CM) return;') > 0 && fn.indexOf('if (CM) return;') < fn.indexOf('document.createTreeWalker('), 'no path in the words is linked');
});

test('on Codex\'s page Copy, Edit, Fork and Rewind are a row under your message, none over its words, each on one line', () => {
  const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
  const body = (sel) => { const i = SHEET.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return SHEET.slice(i + sel.length + 2, SHEET.indexOf('}', i)).replace(/\s+/g, ' ').trim(); };
  const ROW = 'body[data-agent="Codex"] .msg.user > .user-actions';
  assert.strictEqual(body(ROW), 'position: static; justify-content: flex-end; align-items: center; min-height: 24px; margin-top: 4px;',
    'in the flow under the box, at its right end, the row\'s height kept while the pointer is away');
  assert.match(SHEET, /body\[data-agent="Codex"\] \.msg\.user\.peer > \.user-actions,\nbody\.outline-open\[data-agent="Codex"\] \.msg\.user > \.user-actions \{\n {2}justify-content: flex-start;/,
    'at the left under another conversation\'s message and while the list of your messages is open');
  assert.strictEqual(body(`${ROW} > :is(button, .cx-user-time)`), 'flex: none; white-space: nowrap;', 'no button is squeezed or wraps');
  assert.strictEqual(body(`${ROW} > button:has(> span)`), 'flex: 0 1 auto; min-width: 0;', 'Fork from here and Rewind to here give way');
  assert.strictEqual(body(`${ROW} > button > span`), 'min-width: 0; overflow: hidden; text-overflow: ellipsis;', 'their words cut short with an ellipsis');
  assert.match(SHEET, /@container \(max-width: 28em\) \{\n {2}body\[data-agent="Codex"\] \.msg\.user > \.user-actions > button > span \{\n {4}display: none;/,
    'their icons alone in a narrow log');
  /* Their names stay in their tooltips and for a screen reader. */
  assert.match(PAGE, /entry\.rewindBtn\.title = `Rewind to here\\n\$\{rewindTitle\(\)\}`;\n\s*entry\.rewindBtn\.setAttribute\('aria-label', 'Rewind to here'\);/);
  assert.match(PAGE, /entry\.forkBtn\.title = 'Fork from here\\nCopy the conversation before this message into a new one, in a new tab';\n\s*entry\.forkBtn\.setAttribute\('aria-label', 'Fork from here'\);/);
  assert.match(PAGE, /entry\.rewindBtn\.hidden = !\(caps\.rewind && idle\); entry\.rewindBtn\.title = `Rewind to here\\n\$\{rewindTitle\(\)\}`;/, 'kept as the caps change');
  /* The page puts no rule of its own over them in chat.css: the other pages keep theirs (claude-own-message.css). */
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.ok(!CSS.includes('body[data-agent="Codex"] .msg.user > .user-actions'));
});

test('a nested list that ends an item of a reply\'s list has no bottom margin, so the gap to the next item matches the gap between items', () => {
  assert.match(cssRule('body[data-agent="Codex"] .md li > :is(ul, ol):last-child'), /margin-bottom: 0;/);
  /* chat.css's 8px bottom margin on every list still applies to a nested list that does not end its item, and to the
     outer list. */
  const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(CHAT, /\n\.md ul, \.md ol \{\n  margin: 0 0 8px;/);
});
