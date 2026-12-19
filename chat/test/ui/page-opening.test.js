// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page opens without its parts moving once the host's first messages come. Its HTML (src/ui/chat-panel.js html)
 * keeps the page hidden until the last of its style sheets (media/page-shown.css) has applied, so that it is never
 * seen laid out without them; it holds back the message box's row of buttons until the models come, and the log
 * until the worktree bar has been asked for (where the conversation's folder is not the workspace's) and the read-only
 * banner is in its place (data-opening, chat.css); and it gives the empty box the placeholder the page shows once it
 * runs. The `opening` block in media/chat.js shows the parts it held.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ChatPanel } = require('../../src/ui/chat-panel');
const pageFiles = require('../../src/ui/page-files');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function htmlOf(engine, extra = {}, { sidebar = false } = {}) {
  const panel = createFakePanel();
  if (sidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, ...extra });
  try { return panel.webview.html; } finally { chat.dispose(); }
}
const opening = (html) => { const m = /<body [^>]*data-opening="([^"]*)"/.exec(html); return m ? m[1].split(' ').filter(Boolean) : null; };

test('the page stays hidden until page-shown.css, the last style sheet listed, shows it', () => {
  const html = htmlOf('opencode');
  const gate = html.indexOf('<style>body { visibility: hidden; }</style>');
  const firstSheet = html.indexOf('<link rel="stylesheet"');
  assert.ok(gate > 0 && firstSheet > gate, 'the hiding rule comes before the style sheets, so that any of them can show the page');
  assert.deepEqual(pageFiles.STYLES[pageFiles.STYLES.length - 1], ['media', 'page-shown.css']);
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'page-shown.css'), 'utf8'), /body \{\s*visibility: visible;\s*\}/);
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.match(links[links.length - 1], /page-shown\.css$/, 'the page links it last');
});

test("the row of buttons is held on every page; the log too where a worktree bar or a read-only banner may come", () => {
  for (const engine of ['claude', 'codex', 'opencode']) assert.deepEqual(opening(htmlOf(engine)), ['tools'], engine);
  const worktreeOf = async () => null;
  assert.deepEqual(opening(htmlOf('opencode', { worktreeOf, worktreeMaybe: true })), ['tools', 'worktree'], 'a folder that is not the workspace\'s');
  assert.deepEqual(opening(htmlOf('opencode', { worktreeOf, worktreeMaybe: false })), ['tools'], 'the workspace\'s folder');
  assert.deepEqual(opening(htmlOf('opencode', { worktreeMaybe: true })), ['tools'], 'no worktree is asked for');
  assert.deepEqual(opening(htmlOf('opencode', { readOnly: { text: 'This conversation is open in another window.' } })), ['tools', 'held'], 'read-only');
  assert.match(CSS, /body\[data-opening~="tools"\] #tools \{\s*visibility: hidden;\s*\}/);
  assert.match(CSS, /body:is\(\[data-opening~="worktree"\], \[data-opening~="held"\]\) #middle \{\s*visibility: hidden;\s*\}/);
});

test("on a new conversation's empty page the hint waits until the latest conversations arrive, since they may replace it", () => {
  const recent = async () => [];
  assert.deepEqual(opening(htmlOf('opencode', { recent })), ['tools', 'recent'], 'a new conversation with the latest ones to show');
  const said = (role, text, at) => ({ kind: 'message', at, message: { role, content: [{ type: 'text', text }] } });
  assert.deepEqual(opening(htmlOf('opencode', { recent, history: [said('user', 'Hi', 1), said('assistant', 'Hello', 2)] })), ['tools'],
    'a conversation with messages has no empty page to show');
  assert.match(CSS, /body\[data-opening~="recent"\] #welcome :is\(\.welcome-words > p, #recent\) \{\s*visibility: hidden;\s*\}/, 'the wordmark shows meanwhile');
});

test('with Focus view on, the log is held until the page has it on, so that the rows it hides never show first', () => {
  assert.deepEqual(opening(htmlOf('opencode', { view: { focus: () => true } })), ['tools', 'view']);
  assert.deepEqual(opening(htmlOf('opencode', { view: { focus: () => false } })), ['tools']);
  assert.match(CSS, /body\[data-opening~="view"\] #log \{\s*visibility: hidden;\s*\}/);
  const i = PAGE.indexOf("} else if (m.type === 'view') {");
  assert.match(PAGE.slice(i, PAGE.indexOf('} else if (m.type', i + 10)), /renderStatus\(\);\s*opened\('view'\);/);
});

test('a row you open or close with a click keeps its head in place, as the log stops anchoring on the row after it for two frames', () => {
  assert.match(PAGE, /log\.addEventListener\('click', \(\) => \{\n\s*log\.style\.overflowAnchor = 'none';\n\s*requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => \{ log\.style\.overflowAnchor = ''; \}\)\);\n\s*\}, true\);/);
});

test("the message box has the idle placeholder from the start", () => {
  const words = (html) => (/<textarea id="input"[^>]* placeholder="([^"]*)"/.exec(html) || [])[1];
  assert.equal(words(htmlOf('claude')), 'Ask Claude');
  assert.equal(words(htmlOf('opencode')), 'Ask OpenCode');
  /* A Codex page uses the placeholders of Codex's composer: one for a new conversation, one for Codex's home page in
     the sidebar, and a follow-up one on a page that opens on messages. */
  assert.equal(words(htmlOf('codex')), 'Ask Codex anything. @ to use plugins or mention files');
  const sidePanel = () => Object.assign(createFakePanel(), { inSidebar: true });
  const sideHtml = (extra = {}) => {
    const panel = sidePanel();
    const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'codex' });
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, ...extra });
    try { return panel.webview.html; } finally { chat.dispose(); }
  };
  assert.equal(words(sideHtml()), 'Do anything');
  const said = (role, text, at) => ({ kind: 'message', at, message: { role, content: [{ type: 'text', text }] } });
  const history = [said('user', 'Hi', 1), said('assistant', 'Hello', 2)];
  assert.equal(words(htmlOf('codex', { history })), 'Ask for follow-up changes');
  assert.equal(words(sideHtml({ history })), 'Ask for follow-up changes');
});

/* chat.js's `opening` block, run on a body with `parts` held, with a clock the test moves. */
function openingBlock(parts, window) {
  const start = PAGE.indexOf('\n  const OPENING_MS = ');
  const end = PAGE.indexOf('OPENING_MS);\n', start) + 'OPENING_MS);\n'.length;
  assert.ok(start > 0 && end > start, 'the block is where it was');
  const timers = [];
  const body = { dataset: { opening: parts } };
  const sandbox = { document: { body }, Set, setTimeout: (f, ms) => timers.push({ f, ms }), ...(window ? { window } : {}) };
  vm.runInNewContext(`${PAGE.slice(start, end)}\nthis.opened = opened; this.rowsDrawn = rowsDrawn; this.OPENING_MS = OPENING_MS;`, sandbox);
  return { ...sandbox, body, timers };
}

test('the row of buttons shows after the first frame in which no fitting of the row was asked for', () => {
  const frames = [];
  const fit = { fits: 3 };
  const win = { ComposerFit: fit, requestAnimationFrame: (f) => frames.push(f) };
  const frame = () => { const now = frames.splice(0); for (const f of now) f(); };
  const p = openingBlock('tools held', win);
  p.opened('tools');
  assert.equal(p.body.dataset.opening, 'tools held', 'not in the task that gave the models');
  p.opened('tools');
  assert.equal(frames.length, 1, 'asked again meanwhile, it waits for the same frame');
  frame();
  assert.equal(p.body.dataset.opening, 'held', 'a frame in which no fitting was asked for shows the row');
  const q = openingBlock('tools', win);
  q.opened('tools');
  fit.fits += 1;
  frame();
  assert.equal(q.body.dataset.opening, 'tools', 'a fitting asked for after the models came holds it back one more frame');
  frame();
  assert.equal('opening' in q.body.dataset, false);
  const r = openingBlock('tools', win);
  r.opened('tools');
  for (let i = 0; i < 10 && 'opening' in r.body.dataset; i++) { fit.fits += 1; frame(); }
  assert.equal('opening' in r.body.dataset, false, 'a row fitted on every frame still shows within a few frames');
  const held = openingBlock('tools held', win);
  held.opened('held');
  assert.equal(held.body.dataset.opening, 'tools', 'the other parts show at once');
});

test('each held part shows once its message is drawn, and all of them after a while', () => {
  const p = openingBlock('tools worktree held');
  p.opened('worktree');
  assert.equal(p.body.dataset.opening, 'tools held');
  p.opened('worktree');
  assert.equal(p.body.dataset.opening, 'tools held', 'a part shown already changes nothing');
  p.opened('tools');
  p.opened('held');
  assert.equal('opening' in p.body.dataset, false, 'with nothing held the mark is gone');
  const q = openingBlock('tools held');
  assert.equal(q.timers.length, 1);
  assert.ok(q.timers[0].ms <= 3000, 'a part whose message never comes shows within a few seconds');
  q.timers[0].f();
  assert.equal('opening' in q.body.dataset, false);
  assert.equal(openingBlock('').timers.length, 0, 'nothing held, no timer');
  const w = openingBlock('tools worktree');
  assert.equal(w.timers.length, 2, 'the worktree bar has a timer of its own');
  const [bar, rest] = w.timers[0].ms > w.timers[1].ms ? w.timers : [w.timers[1], w.timers[0]];
  rest.f();
  assert.equal(w.body.dataset.opening, 'worktree', 'the log waits longer for the worktree bar than the other parts wait for theirs');
  assert.ok(bar.ms <= 10000, 'and shows within a few seconds even so');
  bar.f();
  assert.equal('opening' in w.body.dataset, false);
});

test('a Codex page that opens on messages holds the whole page back, Codex\'s mark in its middle, until the messages and the row of buttons are drawn', () => {
  const html = htmlOf('codex', { opensOnMessages: true });
  assert.deepEqual(opening(html), ['tools', 'rows']);
  assert.match(html, /<body [^>]*>\s*<div id="atSplash"[\s\S]*?<\/div><\/div><div id="cxOpening" aria-hidden="true"><svg/, 'the mark comes first after the opening block (src/ui/opening-splash.js)');
  for (const engine of ['claude', 'opencode']) assert.deepEqual(opening(htmlOf(engine, { opensOnMessages: true })), ['tools'], `${engine} holds back only the row of buttons`);
  assert.deepEqual(opening(htmlOf('codex')), ['tools'], 'a new Codex conversation holds back only the row of buttons');
  assert.doesNotMatch(htmlOf('codex'), /id="cxOpening"/);
  const css = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
  assert.match(css, /body\[data-agent="Codex"\]\[data-opening~="rows"\] > :not\(#cxOpening, #atSplash\) \{\s*opacity: 0;\s*\}/, 'hidden with opacity, so the page can still take the focus; the opening block stays in sight');
  assert.match(css, /#cxOpening \{\s*display: none;\s*\}/, 'the mark is drawn only while the page is held');

  const p = openingBlock('tools rows');
  p.opened('rows');
  assert.equal(p.body.dataset.opening, 'tools rows', 'not before the rows are drawn');
  p.rowsDrawn();
  assert.equal(p.body.dataset.opening, 'tools rows', 'and not while the row of buttons is still held');
  p.opened('tools');
  assert.equal('opening' in p.body.dataset, false, 'and the page is released once the row of buttons is drawn too');
  const q = openingBlock('tools rows');
  q.opened('tools');
  assert.equal(q.body.dataset.opening, 'rows', 'with the row of buttons drawn before the rows, the page still waits for the rows');
  q.rowsDrawn();
  assert.equal('opening' in q.body.dataset, false, 'shows the page once they are drawn');
  const r = openingBlock('tools rows');
  r.timers[0].f();
  assert.equal('opening' in r.body.dataset, false, 'if the rows never come, the page is held only a few seconds');
});

test('a Claude Code or OpenCode page in the sidebar that opens on messages holds the whole page back until they are drawn', () => {
  for (const engine of ['claude', 'opencode']) {
    const held = htmlOf(engine, { opensOnMessages: true }, { sidebar: true });
    assert.deepEqual(opening(held), ['tools', 'title'], `${engine} in the sidebar`);
    assert.doesNotMatch(held, /id="cxOpening"/, `${engine}: no Codex mark`);
    assert.match(held, /<header id="pageHead" class="cc-head" data-side-bar>/, `${engine}: the sidebar's header, drawn only once there is a title`);
    assert.deepEqual(opening(htmlOf(engine, { opensOnMessages: true })), ['tools'], `${engine} in a tab, whose header is drawn untitled too, holds back only the row of buttons`);
    assert.deepEqual(opening(htmlOf(engine, {}, { sidebar: true })).includes('title'), false, `${engine}: a new conversation in the sidebar is not held`);
  }
  assert.match(CSS, /body\[data-opening~="title"\] > :not\(#atSplash\) \{\s*opacity: 0;\s*\}/, 'hidden with opacity, so the page can still take the focus, all but the block that says which conversation is opening');
  const side = fs.readFileSync(path.join(ROOT, 'media', 'claude-side-head.css'), 'utf8');
  assert.match(side, /#pageHead\.cc-head\[data-side-bar\]:not\(:has\(> \.title-group > \.title-text\[data-named\]/, 'the header it waits for is the one drawn only with a title');
  const p = openingBlock('tools title');
  p.rowsDrawn();
  assert.equal(p.body.dataset.opening, 'tools', 'the page shows once its rows are drawn, the row of buttons still held on its own');
  const q = openingBlock('tools title');
  q.timers[0].f();
  assert.equal('opening' in q.body.dataset, false, 'if the rows never come, the page is held only a few seconds');
  const codex = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
  assert.doesNotMatch(codex, /data-opening~="title"/, 'a Codex page is held with its own part');
});

test('the page shows the row of buttons with the models, the log with the worktree bar and the read-only banner', () => {
  const at = (type) => {
    const i = PAGE.indexOf(`} else if (m.type === '${type}') {`);
    assert.ok(i > 0, type);
    return PAGE.slice(i, PAGE.indexOf('} else if (m.type', i + 10));
  };
  assert.match(at('models'), /applyModels\(m\);\s*opened\('tools'\);/);
  assert.match(at('readOnly'), /applyReadOnly\(m\);\s*opened\('held'\);/);
  assert.match(at('worktree'), /opened\('worktree'\);\s*$/);
  assert.match(at('recent'), /paintRecent\(Array\.isArray\(m\.items\) \? m\.items : \[\]\);\s*opened\('recent'\);/);
});

test('the window tells the page when the conversation is outside the workspace folder', () => {
  const host = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(host, /worktreeMaybe: outsideFolder\(barFolder\)/);
  assert.match(host, /function outsideFolder\(cwd\) \{/);
});
