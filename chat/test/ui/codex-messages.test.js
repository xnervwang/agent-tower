// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Codex conversation's page draws messages and replies as Codex's own panel does (media/codex-messages.js,
 * src/host/codex-files.js): a reply's file links with the file's icon and "(line N)", opened in the conversation's own
 * editor group as a tab of their own, a folder link that opens nothing, inline code that is no link; reply images up to
 * 200px side by side and their larger view (Close image preview, no Previous on the first, no "2 of 3", no zoom keys);
 * images turned off as "[Image]"; an image at a relative path as an empty 96px square; a message that set a goal shown
 * as its objective; what went with a message above it, its pictures and then a pill per file and selection; a
 * selection the editor adds as a card in the message box rather than a token; a long paste sent as a file of its own,
 * kept in the conversation's own folder and deleted with the conversation; no Resume paused goal? and no line on a turn
 * Codex starts for its goal. The other agents' pages keep their own ways.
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
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this._text = ''; this.className = ''; this.parent = null; this.dataset = {}; }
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
  before(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); const i = this.parent.children.indexOf(this); node.parent = this.parent; this.parent.children.splice(i, 0, node); }
  get nextElementSibling() { if (!this.parent) return null; return this.parent.children[this.parent.children.indexOf(this) + 1] || null; }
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

test('a Codex reply\'s image at a relative path is an empty 96px square with an image\'s icon that a click does nothing to', () => {
  assert.deepEqual(['artifacts/small-chart.png', 'chart.png', 'data:image/bmp;base64,AA', '/w/a.png', 'file:///w/a.png', 'C:\\w\\a.png', 'https://example.com/a.png',
    '//example.com/a.png', 'data:image/png;base64,AA', ''].map(M.imageBlankFor), [true, true, true, false, false, false, false, false, false, false]);
  const cm = M.create({ el, icon });
  const b = cm.imageBlank('relative chart', '');
  assert.deepEqual([b.tagName, b.className, b.type, b.disabled, b.getAttribute('aria-label'), b.title, b.children[0].className],
    ['BUTTON', 'cx-image-blank', 'button', true, 'relative chart', undefined, 'codicon codicon-file-media']);
  assert.equal(cm.imageBlank('', 'Chart').getAttribute('aria-label'), 'Image unavailable', 'with no alt text, Codex\'s words');
  assert.equal(cm.imageBlank('', 'Chart').title, 'Chart', 'the image\'s own title to hover');
  assert.match(PAGE, /if \(kind === 'link' && CM && CM\.imageBlankFor\(src\)\) \{ img\.replaceWith\(CM\.imageBlank\(img\.alt, img\.getAttribute\('title'\)\)\); continue; \}\n\s*if \(kind === 'link'\) \{/,
    'before a link is made of it; a web image stays a link');
  const rule = CSS.slice(CSS.indexOf('body[data-agent="Codex"] .md button.cx-image-blank {'), CSS.indexOf('}', CSS.indexOf('body[data-agent="Codex"] .md button.cx-image-blank {')));
  assert.match(rule, /min-width: 96px;\n\s*min-height: 96px;/);
  assert.match(rule, /margin: 12px 0;[\s\S]*border-radius: 8px;[\s\S]*background: var\(--vscode-list-hoverBackground,[\s\S]*cursor: default;\n\s*opacity: 1;/);
});

test('what went with a Codex message stands above it: its pictures, then a pill per file and selection with its lines', () => {
  const cm = M.create({ el, icon });
  const entry = { el: el('div', 'msg user') };
  entry.box = el('div', 'user-box');
  entry.att = el('div', 'user-att');
  entry.box.append(el('div', 'fold'), entry.att);
  entry.el.append(entry.box, el('div', 'user-actions'));
  const card = (a) => el('span', `att-card att-${a.kind}`, a.name);
  const list = [{ kind: 'selection', name: 'budget.py:2-3', path: '/w/budget.py' }, { kind: 'image', name: 'Image', url: 'data:image/png;base64,AA' }, { kind: 'file', name: 'notes.md', path: '/w/notes.md' }];
  cm.userAttachments(entry, list, card);
  assert.deepEqual(entry.el.children.map((c) => c.className), ['user-att cx-att', 'user-box', 'user-actions'], 'above the message\'s box');
  assert.deepEqual(entry.att.children.map((c) => c.className), ['cx-att-pics', 'cx-att-pills'], 'its pictures first');
  assert.deepEqual(entry.att.children[0].children.map((c) => c.textContent), ['Image']);
  const [sel, file] = entry.att.children[1].children;
  assert.equal(sel.className, 'att-card att-selection cx-pill opens');
  assert.deepEqual([sel.children[0].className, sel.textContent, sel.dataset.path, sel.dataset.line, sel.title],
    ['codicon codicon-python', 'budget.py2-3', '/w/budget.py', '2', '/w/budget.py'], 'the file\'s icon, its name, then its lines; a click opens it at its first');
  assert.deepEqual(sel.children[1].children.map((c) => [c.className, c.textContent]), [['cx-pill-name', 'budget.py'], ['cx-pill-lines', '2-3']]);
  assert.deepEqual([file.className, file.textContent, file.dataset.line], ['att-card att-file cx-pill opens', 'notes.md', undefined]);
  cm.userAttachments(entry, list.slice(1, 2), card);
  assert.deepEqual([entry.el.children.length, entry.att.children.map((c) => c.className)], [3, ['cx-att-pics']], 'drawn again in place');
  assert.match(PAGE, /if \(CM\) CM\.userAttachments\(entry, item\.attachments \|\| \[\], attachmentEl\);\n\s*else entry\.att\.replaceChildren\(\.\.\.\(item\.attachments \|\| \[\]\)\.map\(attachmentEl\)\);/);
  assert.match(CSS, /body\[data-agent="Codex"\] \.msg\.user > \.user-att\.cx-att \{\n\s*display: flex;\n\s*flex-direction: column;\n\s*align-items: flex-start;\n\s*gap: 8px;\n\s*margin: 0 0 8px;/);
  assert.match(CSS, /body\[data-agent="Codex"\] \.msg\.user \.att-card\.cx-pill \{[^}]*padding: 6px 8px;[^}]*font-size: 12px;[^}]*border-radius: 9999px;/);
});

test('a selection the editor adds to a Codex message box is a card, not a token, and goes as the message\'s range', () => {
  let drawn = 0;
  const cm = M.create({ el, icon, render: () => { drawn++; } });
  assert.deepEqual(M.resourceParts({ path: '/w/budget.py', name: 'budget.py', startLine: 2, endLine: 3 }), { name: 'budget.py', lines: '2-3', type: 'PY', path: '/w/budget.py', line: 2 });
  assert.equal(M.resourceParts({ path: '/w/a.js', startLine: 4, endLine: 4 }).lines, '4', 'one line');
  const sel = { token: '@budget.py#L2-3', path: '/w/budget.py', rel: 'budget.py', name: 'budget.py', startLine: 2, endLine: 3 };
  const whole = { token: '@notes.md', path: '/w/notes.md', rel: 'notes.md', name: 'notes.md' };
  assert.deepEqual(cm.takeRanges([sel, whole]), [whole], 'a whole file stays a token in the words');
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
  assert.match(PAGE, /if \(CM\) \{ chips\.push\(CM\.resourceCard\(sel, `sel:\$\{sel\.id\}`\)\); continue; \}/);
  assert.match(PAGE, /\.\.\.\(CM \? CM\.rangeFiles\(\) : \[\]\)\];/);
  assert.match(PAGE, /\|\| \(!!CM && CM\.hasCards\(\)\);/);
  assert.match(CSS, /body\[data-agent="Codex"\] #attachments \.att-chip\.att-image \{[^}]*width: 122px;\n\s*height: 122px;/, 'a picture in the box is a 122px square');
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
  assert.equal(card.className, 'att-card att-paste');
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
  assert.match(PAGE, /const files = \[\.\.\.named\.filter\(\(f\) => !f\.startLine\)\.map\(\(f\) => \(\{ path: f\.path, name: f\.name \}\)\), \.\.\.\(CM \? CM\.pasteFiles\(\) : \[\]\)\];/);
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
  const stray = path.join(codexHome, 'attachments', '6f9619ff-8b86-4011-b42d-00c04fc964ff', 'Pasted text.txt');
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
  const odd = path.join(files.conversationFolder(codexHome, '/w/app', THREAD), 'attachments', '6f9619ff-8b86-4011-b42d-00c04fc964ff');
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

test('on Codex\'s page a path in a reply\'s words and a name taken for an address stay text, as Codex\'s page leaves them', () => {
  const fn = PAGE.slice(PAGE.indexOf('  function linkFiles(target) {'), PAGE.indexOf('  /* The file of a read, edit or write row;'));
  assert.ok(fn.length > 0);
  assert.match(fn, /if \(CM\) \{ if \(!\/\^www\\\.\/i\.test\(text\)\) a\.replaceWith\(document\.createTextNode\(text\)\); continue; \}/,
    'http://README.md, made of README.md, goes back to its words; www. addresses stay links');
  assert.ok(fn.indexOf('if (CM) return;') > 0 && fn.indexOf('if (CM) return;') < fn.indexOf('document.createTreeWalker('), 'no path in the words is linked');
});

test('on Codex\'s page Edit, Fork and Rewind sit under your message, clear of its time over it', () => {
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(CSS, /\.user-actions \{\n\s+position: absolute;\n\s+top: -10px;\n\s+right: 8px;/, 'over the message on the other pages');
  assert.match(CSS, /body\[data-agent="Codex"\] \.msg\.user > \.user-actions \{\n\s+top: calc\(100% - 2px\);\n\}/);
  assert.match(CSS, /\.msg\.user \{\n\s+position: relative;\n\s+margin: 18px 0 14px;/, 'in the room under the message');
});

test('on Codex\'s page a wide log\'s whole supervisor badge takes neither the focus nor a click; its link opens the supervisor', () => {
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(CSS, /@container \(max-width: 480px\) \{\n\s+\.sup-full, button\.sup-open \{/, 'narrow is 480px, as chat.css draws the badge short');
  assert.match(PAGE, /const SUP_NARROW = 480;/);
  const fn = PAGE.slice(PAGE.indexOf('  function supBadgeReach(badge) {'), PAGE.indexOf('\n  }\n', PAGE.indexOf('  function supBadgeReach(badge) {')));
  assert.match(fn, /if \(AGENT !== 'Codex'\) return;/, 'the other pages keep their badge');
  assert.match(fn, /badge\.tabIndex = wide \? -1 : 0;/);
  assert.match(PAGE, /const from = sup && !\(sup\.classList\.contains\('sup-badge'\) && sup\.dataset\.wide === '1'\) && sup\.closest\('\.sup-from'\);/, 'a click on it opens nothing');
  assert.match(PAGE, /supBadgeReach\(s\.badge\);/);
  assert.match(PAGE, /if \(AGENT === 'Codex'\) window\.addEventListener\('resize', \(\) => \{ for \(const e of nodes\.values\(\)\) if \(e\.sup\) supBadgeReach\(e\.sup\.badge\); \}\);/, 'and again as the page is resized');
});

test('on Codex\'s page an image in the message box opens in the page\'s viewer, and its × still removes it', () => {
  const at = PAGE.indexOf("  attachEl.addEventListener('click', (e) => {");
  const fn = PAGE.slice(at, PAGE.indexOf('\n  });\n', at));
  assert.match(fn, /const pic = !x && AGENT === 'Codex' && e\.target\.closest\('\.att-image'\) \? e\.target\.closest\('\.att-image'\)\.querySelector\('img'\) : null;/);
  assert.match(fn, /if \(pic && pic\.getAttribute\('src'\)\) \{ e\.preventDefault\(\); openImage\(pic\); return; \}\n\s+if \(!x\) return;/);
  assert.match(PAGE, /const chip = el\('span', 'att-chip att-image'\);/, 'the chip it looks in');
});
