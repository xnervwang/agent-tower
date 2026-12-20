// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The look and the abilities a page is built with, on its body: data-look, the look of the panel the page is drawn as
 * ('panel' for a Claude Code or OpenCode page, the Claude Code panel's; 'codex' for a Codex page, Codex's own), which
 * media/chat.css and media/chat.js read in place of the agent's name, and data-caps, the words of the abilities the
 * host tells the page in its caps message. Every page built from the style sheets in media/ writes data-look, since
 * those style sheets draw nothing of either look on a body without it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { PlanPreview } = require('../../src/host/plan-preview');
const sidebar = require('../../src/host/chat-sidebar');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const CHAT = path.join(__dirname, '..', '..');
const REPO = path.join(CHAT, '..');
const MODEL = { id: 'm1', name: 'Model One', vendor: 'Test', contextWindow: 100000 };

function pageOf(engine, extra = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), extra);
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(CHAT), conversation, listModels: async () => [MODEL], model: MODEL });
  return { panel, chat };
}
const bodyOf = (html) => (/<body\b[^>]*>/.exec(html) || [''])[0];
const attrOf = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? m[1] : null; };

test('a conversation\'s page writes the look of its engine\'s page on its body, beside the agent\'s name', () => {
  for (const [engine, agent, look] of [['claude', 'Claude Code', 'panel'], ['opencode', 'OpenCode', 'panel'], ['codex', 'Codex', 'codex']]) {
    const { panel, chat } = pageOf(engine);
    const body = bodyOf(panel.webview.html);
    assert.equal(attrOf(body, 'data-agent'), agent, `${engine}: its agent`);
    assert.equal(attrOf(body, 'data-look'), look, `${engine}: its look`);
    chat.dispose();
  }
});

test('the page\'s body carries the words of the abilities its first caps message turns on, and no others', async () => {
  const { panel, chat } = pageOf('claude', { sideQuestion: async () => 'answer' });
  const words = attrOf(bodyOf(panel.webview.html), 'data-caps');
  assert.notEqual(words, null, 'the body has data-caps');
  panel.fromPage({ type: 'ready' });
  await new Promise((r) => setTimeout(r, 20));
  const caps = panel.posted.find((m) => m.type === 'caps');
  assert.ok(caps, 'the page is sent its caps');
  const on = Object.keys(caps).filter((k) => k !== 'type' && caps[k] === true).sort();
  assert.deepEqual(words.split(' ').filter(Boolean).sort(), on, 'the same words as the caps message turns on');
  assert.ok(on.includes('sideQuestion'), 'a conversation that answers side questions says so');
  chat.dispose();
  const plain = pageOf('opencode');
  assert.ok(!attrOf(bodyOf(plain.panel.webview.html), 'data-caps').split(' ').includes('sideQuestion'), 'one that does not, not');
  plain.chat.dispose();
});

test('a plan\'s tab is drawn by the chat page\'s style sheet as the panel look on every agent\'s page; the new look of its own is another attribute', () => {
  const vscode = createFakeVscode();
  const webview = createFakePanel().webview;
  for (const look of ['new', '']) {
    const tab = new PlanPreview({ vscode, extensionUri: Uri.file(CHAT), look });
    const body = bodyOf(tab.html(webview));
    assert.equal(attrOf(body, 'data-look'), 'panel', `the ${look || 'old'} tab: chat.css draws it as it draws a Claude Code page`);
    assert.equal(attrOf(body, 'data-plan-look'), look ? 'new' : null, `the ${look || 'old'} tab: the plan preview's own look`);
  }
});

test('the sidebar\'s home page starts in the panel look and takes Codex\'s while it is Codex\'s home page', () => {
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.equal(attrOf(bodyOf(html), 'data-look'), 'panel');
  assert.match(html, /document\.body\.dataset\.look = m\.on \? 'codex' : 'panel';/, 'homeCodex sets the look with the agent');
});

/* The page builders of the extension's code that load a style sheet of media/: directly, from the files a chat page
   loads (src/ui/page-files.js), or a part of one read into the page. */
const LOADS_MEDIA_CSS = [
  /media\(['"][\w-]+\.css['"]\)/,
  /require\(['"](?:\.\.?\/)+(?:ui\/)?page-files['"]\)/,
  /path\.join\(MEDIA, ['"][\w-]+\.css['"]\)|partOf\(['"][\w-]+\.css['"]|\['[\w-]+\.css'(?:, '[\w-]+\.css')*\]\.map/,
];
function sources(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') sources(p, out); } else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('every page built with the style sheets of media/ writes data-look on its body', () => {
  const builders = [...sources(path.join(CHAT, 'src')), ...sources(path.join(REPO, 'src'))]
    .map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }))
    .filter(({ text }) => /<body\b/.test(text) && LOADS_MEDIA_CSS.some((re) => re.test(text)));
  const names = builders.map(({ file }) => path.relative(REPO, file).split(path.sep).join('/'));
  for (const want of ['chat/src/ui/chat-panel.js', 'chat/src/host/chat-sidebar.js', 'chat/src/host/plan-preview.js', 'chat/src/host/codex-settings-panel.js']) {
    assert.ok(names.includes(want), `${want} is found as a page that loads them`);
  }
  for (const { file, text } of builders) {
    for (const m of text.matchAll(/<body\b[^>]*>/g)) assert.match(m[0], /\sdata-look=/, `${path.relative(REPO, file)}: ${m[0].slice(0, 80)}`);
  }
});
