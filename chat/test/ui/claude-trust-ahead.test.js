// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page whose program waits for the user (the sidebar's empty view, ChatPanel waitToStart) asks about its
 * folder once the page is up, as Claude Code's panel asks as soon as its page has loaded rather than after the first
 * message: the box comes up over the empty page, and the program still waits for the user. As the panel does, the page
 * leaves the question to the first message when words were put into its box from elsewhere (compose) and VS Code would
 * draw the box inside the window. And the page's line about a folder that is not trusted is docked on top of the
 * message box, out of the log, in the panel's new look (media/chat.js paintTrust, media/claude-trust-line.css).
 *
 * Each wait here is for the thing itself: the box being asked, a message reaching the page, the program starting.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createTrustGate } = require('../../src/host/claude-folder-trust');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { STYLES } = require('../../src/ui/page-files');
const { at } = require('./page-order');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-trust-line.css'), 'utf8');
const DIALOG = { title: 'Trust this folder in Claude Code?', detail: '/w/app', trust: 'Trust folder', dontTrust: 'Don’t trust' };

/* A promise and the function that settles it. */
function signal() {
  let fire;
  const p = new Promise((r) => { fire = r; });
  return { p, fire };
}

/* A Claude Code conversation in /w/app; `started` resolves on each start of its program. */
function claudeConversation({ trusted = false } = {}) {
  const c = {
    id: '3f1c7a20-0000-4000-8000-00000000b901', engine: 'claude', cwd: '/w/app', trusted, started: 0, sent: [],
    onStart: signal(),
    onSend: signal(),
    on: () => () => {},
    send: (text) => { c.sent.push(text); c.onSend.fire(); return Promise.resolve(); },
    abort() {}, setModel: async () => {},
    startProgram: async () => { c.started++; c.onStart.fire(); },
    folderTrust: async () => ({ directory: '/w/app', root: '', key: '/w/app', trusted: c.trusted, home: false, file: '/h/.claude.json', dialog: DIALOG }),
    trustFolder: async () => { c.trusted = true; return { directory: '/w/app', key: '/w/app', trusted: true, written: true, dialog: DIALOG }; },
  };
  return c;
}

/* A page of `conversation` that waits to start; the box answers with each of `answers` and `box()` resolves once it has
   been asked `n` times. `posted(pred)` resolves with the first message to the page that `pred` accepts. `native`
   makes the window a desktop one whose dialogs are the system's. */
function setup(conversation, { answers = [], native = false, waits = true } = {}) {
  const vscode = createFakeVscode();
  if (native) {
    vscode.UIKind = { Desktop: 1, Web: 2 };
    vscode.env.uiKind = 1;
    vscode.workspace.getConfiguration = (section) => ({ get: (key) => (section === 'window' && key === 'dialogStyle' ? 'native' : undefined) });
  }
  const asked = [];
  const boxWaiters = [];
  vscode.window.showWarningMessage = (m) => {
    asked.push(m);
    for (const w of boxWaiters.splice(0)) if (asked.length >= w.n) w.fire(); else boxWaiters.push(w);
    return Promise.resolve(answers.shift());
  };
  const box = (n = 1) => (asked.length >= n ? Promise.resolve() : new Promise((r) => boxWaiters.push({ n, fire: r })));
  const panel = createFakePanel();
  const postWaiters = [];
  const postMessage = panel.webview.postMessage;
  panel.webview.postMessage = (m) => {
    const r = postMessage(m);
    for (const w of postWaiters.splice(0)) if (w.pred(m)) w.fire(m); else postWaiters.push(w);
    return r;
  };
  const posted = (pred) => {
    const had = panel.posted.find(pred);
    return had ? Promise.resolve(had) : new Promise((fire) => postWaiters.push({ pred, fire }));
  };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    trustGate: createTrustGate({ vscode }), waitToStart: () => waits });
  return { panel, chat, asked, box, posted };
}
const trustLine = (trusted) => (m) => m.type === 'folderTrust' && m.trusted === trusted;

test('a page that waits asks about a folder Claude Code does not trust once it is up, and its program still waits', async () => {
  const c = claudeConversation();
  const { panel, chat, asked, box, posted } = setup(c, { answers: ['Trust folder'] });
  panel.fromPage({ type: 'ready' });
  await box();
  assert.deepEqual(asked, [DIALOG.title], 'the box, before any message');
  await posted(trustLine(true));
  assert.equal(c.started, 0, 'Trust folder starts nothing: the program waits for the user');
  assert.equal(c.trusted, true, 'Trust folder is recorded through the conversation');
  panel.fromPage({ type: 'draftKept', text: 'fix the parser' });
  await c.onStart.p;
  assert.deepEqual([c.started, asked.length], [1, 1], 'typing in the folder trusted now starts the program, with no box');
  chat.dispose();
});

test("Don't trust at that box gives the page its line; a message then goes back to the box and asks nothing more", async () => {
  const c = claudeConversation();
  const { panel, chat, asked, box, posted } = setup(c, { answers: ['Don’t trust', 'Trust folder'] });
  panel.fromPage({ type: 'ready' });
  await box();
  await posted(trustLine(false));
  panel.fromPage({ type: 'send', text: 'hello' });
  const back = await posted((m) => m.type === 'draft');
  assert.equal(back.text, 'hello', 'the words go back to the box');
  assert.deepEqual([asked.length, c.sent, c.started], [1, [], 0], 'no second box, nothing sent, nothing started');
  panel.fromPage({ type: 'reviewTrust' });
  await box(2);
  await c.onStart.p;
  assert.equal(c.started, 1, 'Review trust asks again, and Trust folder then starts the program');
  chat.dispose();
});

test('a folder Claude Code trusts is not asked about when the page is up', async () => {
  const c = claudeConversation({ trusted: true });
  const { panel, chat, asked, posted } = setup(c);
  panel.fromPage({ type: 'ready' });
  await posted(trustLine(true));
  assert.deepEqual([asked.length, c.started], [0, 0], 'no box, and the program waits for the user');
  chat.dispose();
});

test('words put into the box from elsewhere leave the question to the first message where the box would take the keys', async () => {
  const c = claudeConversation();
  const { panel, chat, asked, box } = setup(c, { answers: ['Trust folder'] });
  chat.compose({ refs: [{ token: '@/w/app/README.md', path: '/w/app/README.md', name: 'README.md', rel: 'README.md' }] });
  panel.fromPage({ type: 'ready' });
  assert.equal(chat.askingAhead, null, 'not asked as the page comes up');
  panel.fromPage({ type: 'send', text: 'hello' });
  await box();
  await c.onSend.p;
  assert.deepEqual([asked, c.sent], [[DIALOG.title], ['hello']], 'the first message asks, then goes');
  chat.dispose();
});

test('with the system\'s dialogs in a desktop window, words put into the box do not hold the question back', async () => {
  const c = claudeConversation();
  const { panel, chat, asked, box, posted } = setup(c, { answers: ['Trust folder'], native: true });
  chat.compose({ refs: [{ token: '@/w/app/README.md', path: '/w/app/README.md', name: 'README.md', rel: 'README.md' }] });
  panel.fromPage({ type: 'ready' });
  assert.ok(chat.askingAhead, 'asked as the page comes up');
  await box();
  await posted(trustLine(true));
  assert.deepEqual([asked, c.started], [[DIALOG.title], 0]);
  chat.dispose();
});

test('a page that is up again after an answer, or that does not wait, is not asked about by this', async () => {
  const c = claudeConversation();
  const { panel, chat, asked, box, posted } = setup(c, { answers: ['Don’t trust'] });
  panel.fromPage({ type: 'ready' });
  await box();
  await chat.askingAhead;
  panel.fromPage({ type: 'ready' });
  assert.equal(chat.askingAhead, null, 'answered on this page already: the page only gets its line again');
  assert.equal(asked.length, 1);
  chat.dispose();

  const d = claudeConversation({ trusted: true });
  const tab = setup(d, { waits: false });
  tab.panel.fromPage({ type: 'ready' });
  assert.equal(tab.chat.askingAhead, null, 'a tab asks as its program starts, as before');
  await d.onStart.p;
  tab.chat.dispose();
});

test('the line is docked on top of the message box, not in the log, and its sheet comes after the new look\'s', () => {
  const paint = /function paintTrust\(trusted\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /dock\.insertBefore\(trustLine, form\)/);
  assert.doesNotMatch(paint, /\$\('queued'\)\.before\(trustLine\)/, 'the queue is in the log now: the line would be a row of it');
  assert.match(PAGE, /const showTrust = \(on\) => \{\s*trustLine\.hidden = !on;\s*if \(welcomeEl\) welcomeEl\.toggleAttribute\('data-stop-notice', on\);/,
    'the empty page is marked while the line shows, and no longer once it is hidden');
  assert.match(paint, /hide\.addEventListener\('click', \(\) => \{ showTrust\(false\); \}\)/);
  assert.ok(STYLES.some((e) => e[1] === 'claude-trust-line.css'));
  assert.ok(at('claude-trust-line.css') > at('claude-look.css') && at('claude-look.css') > at('chat.css'));
});

test("the line's sheet: the box's edge without a bottom one, the amber tray, 12/13 of the chat's text on lines 1.65 high", () => {
  const rule = (sel) => {
    const i = SHEET.indexOf(`${sel} {`);
    assert.ok(i >= 0, `a rule for ${sel}`);
    return SHEET.slice(i, SHEET.indexOf('}', i));
  };
  const line = rule('body:not([data-agent="Codex"]) #dock > .trust-line');
  for (const d of ['border: 1px solid var(--cc-trust-at-rest, var(--at-hairline-strong));', 'border-bottom: none;', 'border-radius: 12px 12px 0 0;',
    'background: var(--cc-amber-tray);', 'font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);', 'line-height: 1.65;',
    'padding: 8px 6px 8px 11px;', 'gap: 7px;', 'min-height: calc(1lh + 17px);']) assert.ok(line.includes(d), d);
  assert.match(rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within) > .trust-line'), /border-color: var\(--cc-trust-mode, var\(--cc-edge\)\);/);
  const under = rule('body:not([data-agent="Codex"]) #dock:has(> .trust-line:not([hidden])) > #composer');
  assert.match(under, /border-top-left-radius: 0;[\s\S]*border-top-right-radius: 0;/);
  assert.match(under, /border-top-color: var\(--at-hairline-strong\);/);
  assert.match(SHEET, /--cc-amber-tray: oklch\(from rgb\(from var\(--at-bg\) r g b \/ 1\) calc\(l \+ \.07\) \.028 80\);/);
  assert.match(SHEET, /--cc-amber-tray: oklch\(from var\(--at-raised\) calc\(l - \.03\) \.03 80\);/);
  assert.match(rule('body:not([data-agent="Codex"]) #dock > .trust-line .trust-review'), /float: inline-end;[\s\S]*border: 1px solid var\(--at-hairline-strong\);[\s\S]*border-radius: 4px;/);
  assert.match(rule('body:not([data-agent="Codex"]) #welcome[data-stop-notice] .welcome-words > :is(p, #recent)'), /visibility: hidden;/);
  assert.doesNotMatch(SHEET, /body\[data-agent="Codex"\]/, 'a Codex page keeps its own');
});
