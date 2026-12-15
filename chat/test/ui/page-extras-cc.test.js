// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the chat page adds as Claude Code Plus does in the Claude Code panel: a line for each turn's hidden
 * calls in Focus view, the , and . keys that step between your messages, a larger view of an image in a reply, and
 * the colour of your own messages. The logic that runs without the page (media/chat.js's ChatPage), the page's
 * wiring and styles, and what the panel sends the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel, ownColor } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const secs = (ms) => `${Math.round(ms / 1000)}s`;
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

/* The body of the CSS rule whose selector list is exactly `selector`. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `chat.css has a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

/* ---------- Focus view's line for a turn ---------- */

const TURN = [
  { id: 'i1', kind: 'user', turn: 't1', at: 1000 },
  { id: 'i2', kind: 'reasoning', turn: 't1' },
  { id: 'i3', kind: 'tool', turn: 't1', name: 'Bash', summary: 'npm test', state: 'error', at: 2000, doneAt: 4000 },
  { id: 'i4', kind: 'text', turn: 't1', text: 'Looking at the test.' },
  { id: 'i5', kind: 'tool', turn: 't1', name: 'Read', summary: 'src/a.js', state: 'done', at: 5000, doneAt: 5400 },
  { id: 'i6', kind: 'tool', turn: 't1', name: 'Grep', summary: 'retry', state: 'done', at: 6000, doneAt: 8000, subagent: { childId: 'c1' } },
  { id: 'i7', kind: 'text', turn: 't1', text: 'Done.' },
  { id: 'i8', kind: 'figures', turn: 't1' },
  { id: 'i9', kind: 'user', turn: 't2', at: 9000 },
  { id: 'i10', kind: 'reasoning', turn: 't2' },
  { id: 'i11', kind: 'text', turn: 't2', text: 'Only words.' },
  { id: 'i12', kind: 'text', turn: 't2', text: 'More words.' },
];

test("Focus view's line of a turn goes in front of its first hidden row and counts the turn's own calls and those that failed", () => {
  const lines = P.focusLines(TURN, P.focusHidden(TURN));
  assert.deepEqual([...lines.keys()], ['t1'], 'a turn with nothing but words hidden gets no line');
  const t1 = lines.get('t1');
  assert.equal(t1.before, 'i2', 'in front of the first row Focus view hides, under your message');
  assert.deepEqual([t1.calls, t1.running, t1.failed], [2, 0, 1], "a subagent's own call is not counted, as the panel counts it under the call that started it");
  assert.equal(t1.latest.id, 'i5', 'it names the call started last');
  assert.deepEqual(P.focusLineWords(t1, 99999, secs), { count: '2 tool calls · 1 failed', name: 'Read', summary: 'src/a.js', time: '0s', state: 'error' });
  assert.equal(P.focusLines([], new Set()).size, 0);
  assert.equal(P.focusLines(TURN, null).size, 0, 'with Focus view off there is none');
});

test("while a call runs the line names it with the time it has run so far; once it ends, how long it took", () => {
  const items = [
    { id: 'i1', kind: 'user', turn: 't1' },
    { id: 'i2', kind: 'tool', turn: 't1', name: 'Bash', summary: 'make', state: 'running', at: 10000, doneAt: null },
    { id: 'i3', kind: 'tool', turn: 't1', name: 'Read', summary: 'a.js', state: 'done', at: 11000, doneAt: 11500 },
  ];
  const line = P.focusLines(items, P.focusHidden(items)).get('t1');
  assert.equal(line.latest.id, 'i2', 'the running call, though another started after it and has ended');
  assert.deepEqual(P.focusLineWords(line, 22000, secs), { count: '2 tool calls', name: 'Bash', summary: 'make', time: 'running for 12s', state: 'running' });
  const one = { calls: 1, running: 1, failed: 0, latest: { ...items[1], permissionItem: 'i9' } };
  assert.equal(P.focusLineWords(one, 22000, secs).count, '1 tool call');
  assert.equal(P.focusLineWords(one, 22000, secs).time, 'waiting for permission', 'a call that waits on a request does not count up');
  const done = { calls: 1, running: 0, failed: 0, latest: { ...items[1], state: 'done', doneAt: 13000 } };
  assert.deepEqual(P.focusLineWords(done, 99000, secs), { count: '1 tool call', name: 'Bash', summary: 'make', time: '3s', state: 'done' });
  const stopped = { calls: 1, running: 0, failed: 0, latest: { ...items[1], state: 'aborted', doneAt: 15000 } };
  assert.equal(P.focusLineWords(stopped, 99000, secs).time, 'stopped after 5s');
  const unknown = { calls: 1, running: 0, failed: 0, latest: { id: 'x', kind: 'tool', state: 'done' } };
  assert.deepEqual(P.focusLineWords(unknown, 1, secs), { count: '1 tool call', name: 'tool', summary: '', time: '', state: 'done' }, 'a call without times says none');
});

test('the page places the line in Focus view, counts it up with the status line and opens the turn on a click', () => {
  assert.match(PAGE, /const out = view\.focus \? P\.focusHidden\(entries\.map\(\(e\) => e\.item\)\) : null;\n\s*placeFocusLines\(out\);/);
  assert.match(PAGE, /out\.has\(e\.item\.id\) && !focusOpen\.has\(e\.item\.turn\)/, "an opened turn's rows show");
  assert.match(PAGE, /if \(anchor\.el\.previousElementSibling !== r\.el\) anchor\.el\.before\(r\.el\);/);
  assert.match(PAGE, /if \(!out\) focusOpen\.clear\(\);/, 'the turns opened are forgotten when Focus view goes off');
  assert.match(PAGE, /function renderStatus\(\) \{\n\s*if \(view\.focus\) tickFocusLines\(\);/, 'no timer of its own: the status line\'s second');
  assert.match(PAGE, /if \(view\.focus && prev && prev\.state !== item\.state\) scheduleSide\(\);/, 'a call that ends changes its line');
  assert.match(PAGE, /focusLineOf\.clear\(\);\n\s*scheduleSide\(\);/, 'a reset drops the lines with the rows');
  assert.match(PAGE, /r\.el\.setAttribute\('role', 'button'\);\n\s*r\.el\.tabIndex = 0;/);
  assert.match(PAGE, /if \(e\.key === 'Enter' \|\| e\.key === ' '\) \{ e\.preventDefault\(\); toggle\(\); \}/);
  assert.match(PAGE, /r\.el\.setAttribute\('aria-expanded', open \? 'true' : 'false'\);/);
});

test("the line is a row on the reply's line, a flex row of the count, the call and its time, in theme colours", () => {
  const line = rule('.focus-line');
  assert.match(line, /display: flex;/);
  assert.match(line, /gap: 4px;/);
  assert.match(line, /cursor: pointer;/);
  assert.match(rule('body:not(.focus-view) .focus-line'), /display: none;/);
  assert.match(rule('.focus-sep, .focus-time'), /color: var\(--muted\);/);
  assert.match(rule('.focus-line .chev::before'), /content: '\\eab4';/, 'chevron down while folded');
  assert.match(rule('.focus-line.open .chev::before'), /content: '\\eab7';/, 'and up once open');
  assert.match(rule('.focus-line:focus-visible'), /outline: 1px solid var\(--vscode-focusBorder\);[\s\S]*border-radius: 6px;/);
  const ours = CSS.slice(CSS.indexOf('/* A turn\'s line in Focus view'), CSS.indexOf('.focus-line.open .chev::before'));
  assert.doesNotMatch(ours, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'no colour of its own');
  assert.match(PAGE, /const cls = `focus-line tl state-\$\{w\.state\}\$\{open \? ' open' : ''\}`;/, 'its dot takes the colour of a call that ran, failed or runs');
});

/* ---------- , and . step between your messages ---------- */

test(', and . go to your message before and after, unless a modifier is held or the focus is in a text field', () => {
  const key = (k, more = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });
  const body = { tagName: 'BODY', isContentEditable: false, closest: () => null };
  assert.equal(P.stepKey(key(','), body), -1);
  assert.equal(P.stepKey(key('.'), body), 1);
  assert.equal(P.stepKey(key('.'), null), 1, 'with nothing focused');
  const button = { tagName: 'BUTTON', isContentEditable: false, closest: () => null };
  assert.equal(P.stepKey(key(','), button), -1, 'a button is no text field');
  for (const mod of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) assert.equal(P.stepKey(key(',', { [mod]: true }), body), 0, mod);
  assert.equal(P.stepKey(key(',', { isComposing: true }), body), 0, 'while an input method composes');
  assert.equal(P.stepKey(key(',', { defaultPrevented: true }), body), 0);
  for (const k of ['a', '<', '>', 'Enter', '1']) assert.equal(P.stepKey(key(k), body), 0, k);
  for (const tagName of ['TEXTAREA', 'INPUT', 'SELECT']) assert.equal(P.stepKey(key('.'), { tagName, isContentEditable: false }), 0, tagName);
  assert.equal(P.stepKey(key('.'), { tagName: 'DIV', isContentEditable: true }), 0, 'an editable element');
  assert.equal(P.stepKey(key('.'), { tagName: 'SPAN', isContentEditable: false, closest: (s) => (/contenteditable/.test(s) ? {} : null) }), 0, 'inside one');
  assert.equal(P.stepKey(null, body), 0);
});

test('the page steps with the keys as the rail arrows do, after Esc and not under the agent map', () => {
  assert.match(PAGE, /if \(bgEl\.open\) return;\n\s*if \(\(e\.key === 'ArrowLeft' \|\| e\.key === 'ArrowRight'\)[^\n]*\n(?:\s{6}.*\n)+\s{4}\}\n\s*const step = P\.stepKey\(e, document\.activeElement, partsOff\(\)\);\n\s*if \(step\) \{ e\.preventDefault\(\); stepTo\(step\); return; \}/);
  assert.match(PAGE, /\$\('railPrev'\)\.addEventListener\('click', \(\) => stepTo\(-1\)\);/);
  assert.match(PAGE, /entry\.el\.classList\.add\('flash'\);\n\s*setTimeout\(\(\) => entry\.el\.classList\.remove\('flash'\), 1200\);/, 'the message it lands on is marked for a moment');
});

/* ---------- a larger view of an image in a reply ---------- */

test('an image drawn smaller than it is opens larger on a click; one drawn at its size does not', () => {
  assert.equal(P.imageShrunk({ naturalWidth: 1600, naturalHeight: 1000, clientWidth: 640, clientHeight: 400 }), true);
  assert.equal(P.imageShrunk({ naturalWidth: 600, naturalHeight: 900, clientWidth: 600, clientHeight: 480 }), true, 'cut to the height limit');
  assert.equal(P.imageShrunk({ naturalWidth: 120, naturalHeight: 60, clientWidth: 120, clientHeight: 60 }), false);
  assert.equal(P.imageShrunk({ naturalWidth: 121, naturalHeight: 60, clientWidth: 120, clientHeight: 60 }), false, 'a pixel of rounding is no shrinking');
  assert.equal(P.imageShrunk({ naturalWidth: 0, naturalHeight: 0, clientWidth: 0, clientHeight: 0 }), false, 'not loaded yet');
  assert.equal(P.imageShrunk(null), false);
});

test('the view opens over the page from a click on a reply\'s image, and Esc or a click anywhere on it closes it and gives the focus back', () => {
  assert.match(PAGE, /const shown = target\.closest\('\.md img'\);\n\s*if \(shown && !shown\.hidden && opensLarger\(shown\)\) \{\n\s*e\.preventDefault\(\);\n\s*openImage\(shown\);/,
    'before the link a linked image would follow; one drawn smaller than it is, and on a Codex page any image');
  assert.match(PAGE, /imageView\.shown\.src = img\.currentSrc \|\| img\.src;/, 'the same data: URL the reply shows');
  assert.match(PAGE, /box\.setAttribute\('role', 'dialog'\);\n\s*box\.setAttribute\('aria-modal', 'true'\);/);
  assert.doesNotMatch(PAGE, /image-view-close/, 'no close button of its own, as Claude Code Plus has none');
  assert.match(PAGE, /box\.title = 'Click or press Esc to close';/);
  assert.match(PAGE, /imageView\.box\.focus\(\{ preventScroll: true \}\);/);
  assert.match(PAGE, /box\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); closeImage\(\); \}\);/);
  assert.match(PAGE, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); closeImage\(\); \}/, 'its Esc does not reach the handler that stops the turn');
  assert.match(PAGE, /else if \(\/\^\[,\.123\]\$\/\.test\(e\.key\)\) e\.preventDefault\(\);\n\s*\}, true\);/, 'the page\'s keys wait while it is open');
  assert.match(PAGE, /imageBack = document\.activeElement;/);
  assert.match(PAGE, /back\.focus\(\{ preventScroll: true \}\);/);
  assert.match(PAGE, /if \(img && e\.button === 0 && opensLarger\(img\)\) e\.preventDefault\(\);/, 'pressing the image does not move the focus');
  assert.match(PAGE, /if \(e\.defaultPrevented \|\| e\.isComposing\) return;/, 'the page handler skips a key the view took');
});

test('the view is as large as the panel allows, on the editor background dimmed, with theme colours only, and the page policy stays as it was', () => {
  const view = rule('#imageView');
  assert.match(view, /position: fixed;\n\s*inset: 0;/);
  assert.match(view, /background: color-mix\(in srgb, var\(--vscode-editor-background, var\(--page-bg\)\) 85%, transparent\);/);
  assert.match(view, /padding: 24px;/);
  const img = rule('.image-view-img');
  assert.match(img, /max-width: 100%;\n\s*max-height: 100%;\n\s*object-fit: contain;/);
  assert.match(img, /border: 1px solid var\(--vscode-contrastBorder, var\(--vscode-widget-border, var\(--rule\)\)\);/);
  assert.match(img, /border-radius: 8px;/);
  assert.doesNotMatch(CSS, /\.image-view-close/);
  assert.match(rule('#imageView'), /cursor: zoom-out;/);
  assert.match(rule('.md img.zoomable'), /cursor: zoom-in;/);
  const ours = CSS.slice(CSS.indexOf('/* An image drawn smaller than it is opens larger'), CSS.indexOf('.image-missing {'));
  assert.doesNotMatch(ours, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'no colour of its own');
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  const html = ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine: 'claude', cwd: '' } }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
  assert.match(html, /content="default-src 'none'; img-src x: data:; style-src x: 'unsafe-inline'; font-src x:; script-src x: 'nonce-[^']+';"/);
});

/* ---------- the colour of your own messages ---------- */

test('agentTower.chat.userMessageColor is a string, empty by default, as Claude Code Plus\'s userMessageColor', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.userMessageColor'];
  assert.equal(p.type, 'string');
  assert.equal(p.default, '', 'empty keeps the look the page has');
  assert.match(p.markdownDescription, /^Text colour of \*\*your own messages\*\* in the chat page/);
  assert.match(p.markdownDescription, /`var\(--vscode-charts-green\)`/);
  assert.doesNotMatch(p.markdownDescription, /^%/, 'written out, as the other chat settings are');
});

test('a colour is taken only as a plain CSS colour or a theme colour, the same on both sides, so nothing else reaches the styles', () => {
  const good = ['#90EE90', '#abc', 'lightgreen', 'rgb(144,238,144)', 'rgb(144, 238, 144)', 'rgba(1, 2, 3, 0.5)', 'hsl(120deg 50% 50% / 0.5)',
    'var(--vscode-charts-green)', 'var(--vscode-terminal-ansiBrightGreen)'];
  const bad = ['', '   ', 'red; background: url(x)', 'url(x)', 'var(--own)', 'var(--vscode-a) red', 'var(--vscode-a, url(x))', 'expression(alert(1))',
    'rgb(1,2,3);x', '#12345g', 'red}body{color:red', '"red"', 'a', null, undefined, 42];
  for (const v of good) {
    assert.equal(ownColor(v), v, `the setting: ${v}`);
    assert.equal(P.ownColor(v), v, `the page: ${v}`);
  }
  for (const v of bad) {
    assert.equal(ownColor(v), '', `the setting: ${v}`);
    assert.equal(P.ownColor(v), '', `the page: ${v}`);
  }
  assert.equal(ownColor('  red  '), 'red', 'spaces around it are dropped');
});

test('the panel sends the colour with the view, checked, and the extension sends it again and warns once when it changes', async () => {
  const posted = async (userColor) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
      listModels: async () => [], respond: () => {}, view: { focus: () => false, pin: () => true, ...(userColor ? { userColor } : {}) } });
    try {
      panel.fromPage({ type: 'ready' });
      const views = panel.posted.filter((m) => m.type === 'view' || m.type === 'userColor').map(({ now, ...m }) => m);
      chat.postView();
      return [views, panel.posted.filter((m) => m.type === 'userColor').length];
    } finally { panel.dispose(); }
  };
  assert.deepEqual(await posted(() => '#90EE90'), [[{ type: 'view', focus: false, pin: true, toggle: false }, { type: 'userColor', color: '#90EE90' }], 2]);
  assert.deepEqual((await posted(() => 'red; background: url(x)'))[0][1], { type: 'userColor', color: '' }, 'not a colour: none');
  assert.deepEqual((await posted(() => { throw new Error('no settings'); }))[0][1], { type: 'userColor', color: '' });
  assert.deepEqual((await posted(null))[0][1], { type: 'userColor', color: '' }, 'without userColor: none');
  assert.match(INDEX, /userColor: \(\) => vscode\.workspace\.getConfiguration\(brand\.prefix\)\.get\('userMessageColor', ''\),/);
  assert.match(INDEX, /const color = e\.affectsConfiguration\(`\$\{brand\.prefix\}\.userMessageColor`\);\n\s*if \(color \|\| e\.affectsConfiguration\(`\$\{brand\.prefix\}\.focusView`\)[^\n]*for \(const c of chats\) c\.postView\(\);/,
    'every page gets it again as it changes');
  assert.match(INDEX, /if \(typed && !require\('\.\/src\/ui\/chat-panel'\)\.ownColor\(typed\)\) \{\n\s*noticeTime\.warning\(vscode, `Agent Tower: "\$\{typed\}" is not a CSS colour \(use for example #90EE90, lightgreen, rgb\(144,238,144\) or var\(--vscode-charts-green\)\); the colour of your own messages is left as the page draws it\.`\);/,
    'named by the extension, and saying what happens to the colour, as Codex Plus says it');
});

test("the page colours your messages' words and their pinned copy with it, and keeps the theme's colour without it", () => {
  assert.match(PAGE, /\} else if \(m\.type === 'userColor'\) \{[\s\S]{0,160}const color = P\.ownColor\(m\.color\);\n\s*if \(color\) document\.body\.style\.setProperty\('--own-text', color\);\n\s*else document\.body\.style\.removeProperty\('--own-text'\);/);
  assert.match(rule('.msg.user:not(.peer) .bubble, #pinned:not(.peer) .pinned-text'),
    /color: var\(--own-text, var\(--vscode-foreground\)\);/, "a message a supervisor passed on for you is yours too; another conversation's keeps its own");
  assert.match(rule('.msg.user .user-box'), /color: var\(--vscode-foreground\);/, 'which is the colour the words have without the setting');
});
