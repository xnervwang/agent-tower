// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the question whether Claude Code trusts a conversation's folder (src/host/claude-folder-trust.js) and the
 * chat panel's side of it: the box asked once for each folder with the engine's words, Trust folder recording the
 * answer through the conversation, Don't trust kept for the window, the program started only once the folder is
 * trusted, a message sent meanwhile going back to the box, Review trust asking again, and what a page that is up
 * holds in its box for want of trust (holdsForTrust, through known()).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createTrustGate } = require('../../src/host/claude-folder-trust');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const DIALOG = { title: 'Trust this folder in Claude Code?', detail: '/w/app\n\nClaude Code reads the folder’s .claude/settings.json and .mcp.json before each session.',
  trust: 'Trust folder', dontTrust: 'Don’t trust' };

/* A Claude Code conversation in `cwd` whose folder starts untrusted, recording its trustFolder() calls. */
function claudeConversation({ cwd = '/w/app', key = cwd, trusted = false } = {}) {
  const c = {
    id: '9d0a5b1e-0000-4000-8000-00000000a1b2', engine: 'claude', cwd, trusted, marked: 0, started: 0, sent: [],
    on: () => () => {},
    send: (text) => { c.sent.push(text); return Promise.resolve(); },
    abort() {}, setModel: async () => {},
    startProgram: async () => { c.started++; },
    folderTrust: async () => ({ directory: cwd, root: '', key, trusted: c.trusted, home: false, file: '/h/.claude.json', dialog: DIALOG }),
    trustFolder: async () => { c.marked++; c.trusted = true; return { directory: cwd, key, trusted: true, written: true, dialog: DIALOG }; },
  };
  return c;
}

/* A vscode whose warning box answers with each of `answers` in turn, holding each answer until `release()` when `held`. */
function boxes(answers, { held = false } = {}) {
  const vscode = createFakeVscode();
  const asked = [];
  let open = [];
  vscode.window.showWarningMessage = (m, opts, ...buttons) => {
    asked.push({ title: m, modal: !!(opts && opts.modal), detail: opts && opts.detail, buttons });
    const answer = answers.shift();
    if (!held) return Promise.resolve(answer);
    return new Promise((r) => open.push(() => r(answer)));
  };
  return { vscode, asked, release: () => { for (const f of open.splice(0)) f(); } };
}

test('a trusted folder is not asked about, and a conversation that cannot tell starts as before', async () => {
  const { vscode, asked } = boxes([]);
  const gate = createTrustGate({ vscode });
  assert.equal(await gate.gate(claudeConversation({ trusted: true })), 'trusted');
  assert.equal(await gate.gate({ id: 'x', engine: 'opencode' }), 'trusted', 'no folderTrust(): nothing to ask');
  const lines = [];
  const broken = createTrustGate({ vscode, log: (l) => lines.push(l) });
  assert.equal(await broken.gate({ folderTrust: async () => { throw new Error('unreadable'); } }), 'trusted');
  assert.deepEqual([asked.length, lines.length], [0, 1], 'a trust that cannot be read is logged, and the conversation is not held up');
});

test('the box asks with the engine\'s words, once for each folder, and Trust folder records it through the conversation', async () => {
  const { vscode, asked, release } = boxes(['Trust folder'], { held: true });
  const gate = createTrustGate({ vscode });
  const a = claudeConversation();
  const b = claudeConversation();
  const seen = [];
  gate.onTrusted(() => seen.push('trusted'));
  const both = Promise.all([gate.gate(a), gate.gate(b)]);
  await settle();
  assert.deepEqual(asked, [{ title: DIALOG.title, modal: true, detail: DIALOG.detail, buttons: ['Don’t trust', 'Trust folder'] }],
    'one modal box for two conversations of the same folder, its buttons in Claude Code\'s order');
  release();
  assert.deepEqual(await both, ['trusted', 'trusted']);
  assert.deepEqual([a.marked, b.marked, seen], [1, 0, ['trusted']], 'recorded once, and those waiting for a trusted folder are told');
});

test("Don't trust, or closing the box, is kept for the window until it is reviewed", async () => {
  const { vscode, asked } = boxes(['Don’t trust', undefined, 'Trust folder']);
  const gate = createTrustGate({ vscode });
  const a = claudeConversation();
  assert.equal(await gate.gate(a), 'declined');
  assert.equal(await gate.gate(claudeConversation()), 'declined', 'not asked again in this window');
  assert.equal(asked.length, 1);
  assert.equal(await gate.review(a), 'declined', 'reviewed and the box closed');
  assert.equal(await gate.review(a), 'trusted');
  assert.deepEqual([asked.length, a.marked], [3, 1]);
  assert.equal(await gate.gate(claudeConversation({ cwd: '/w/other' })), 'declined', 'another folder is asked about on its own');
});

test('the home folder is asked about once in each window, whatever the engine kept from another window, and its answer counts as trusted', async () => {
  /* The engine's answers for the home folder: no record, and once a page trusted it, trusted and accepted for the
     rest of the engine's run (src/engines/claude/trust.js). */
  const home = () => {
    const c = claudeConversation({ cwd: '/h', key: '/h' });
    c.accepted = false;
    c.folderTrust = async () => ({ directory: '/h', root: '', key: '/h', trusted: c.accepted, accepted: c.accepted, home: true, file: '/h/.claude.json', dialog: DIALOG });
    c.trustFolder = async () => { c.marked++; c.accepted = true; return { directory: '/h', root: '', key: '/h', home: true, written: false, reason: 'home', trusted: true, accepted: true, dialog: DIALOG }; };
    return c;
  };
  const one = boxes(['Trust folder']);
  const first = createTrustGate({ vscode: one.vscode });
  const a = home();
  assert.deepEqual([await first.gate(a), await first.gate(a), one.asked.length, a.marked], ['trusted', 'trusted', 1, 1],
    'trusted, though nothing is written, and not asked again in this window');
  const two = boxes(['Don’t trust']);
  const second = createTrustGate({ vscode: two.vscode });
  const b = home();
  b.accepted = true;
  assert.deepEqual([await second.gate(b), two.asked.length], ['declined', 1], 'a new window asks again, even while the engine still accepts the folder');
});

test("a home folder Claude Code records is trusted without a box, as its own report says; this window's Trust folder is told again to an engine that forgot it", async () => {
  const { vscode, asked } = boxes(['Trust folder']);
  const gate = createTrustGate({ vscode });
  const c = claudeConversation({ cwd: '/h', key: '/h' });
  c.folderTrust = async () => ({ directory: '/h', root: '', key: '/h', trusted: true, accepted: false, home: true, file: '/h/.claude.json', dialog: DIALOG });
  assert.deepEqual([await gate.gate(c), gate.basisOf(c), asked.length, c.marked], ['trusted', 'record', 0, 0]);
  const d = claudeConversation();
  assert.deepEqual([await gate.gate(d), gate.basisOf(d), d.marked], ['trusted', 'window', 1]);
  const e = claudeConversation();
  assert.deepEqual([await gate.known(e), e.marked, asked.length], ['trusted', 1, 1], 'an engine that holds no record: told again, not asked again');
});

test('the box names the repository the folder is part of from the trust the engine gives, when it gives no words', async () => {
  const { vscode, asked } = boxes(['Don’t trust']);
  const gate = createTrustGate({ vscode });
  const c = claudeConversation({ cwd: '/w/app/src', key: '/w/app' });
  c.folderTrust = async () => ({ directory: '/w/app/src', root: '/w/app', key: '/w/app', trusted: false, home: false });
  await gate.gate(c);
  assert.deepEqual([asked[0].title, asked[0].detail], ['Trust this folder in Claude Code?',
    '/w/app/src\n\nThis folder is part of the repository at /w/app. Trusting it trusts the whole repository.']);
});

function setup(conversation, gate) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, trustGate: gate });
  return { panel, chat };
}
const trustLines = (panel) => panel.posted.filter((m) => m.type === 'folderTrust').map((m) => m.trusted);

test('the program starts once the folder is trusted; meanwhile a message goes back to the box and the page says why', async () => {
  const { vscode } = boxes(['Don’t trust', 'Trust folder']);
  const gate = createTrustGate({ vscode });
  const c = claudeConversation();
  const { panel, chat } = setup(c, gate);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual([c.started, trustLines(panel)], [0, [false]], "Don't trust: no program, and the page's line");
  panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual([c.sent, panel.posted.filter((m) => m.type === 'draft').map((m) => m.text), trustLines(panel)], [[], ['hello'], [false, false]],
    'the message is not sent: it goes back to the box, and the line shows again');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(trustLines(panel), [false, false, false], 'a page loaded again gets the line again');
  panel.fromPage({ type: 'reviewTrust' });
  await settle();
  assert.deepEqual([c.marked, c.started, trustLines(panel).pop()], [1, 1, true], 'Review trust: trusted, recorded, the program starts and the line goes');
  panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(c.sent, ['hello']);
  chat.dispose();
});

test('a conversation in a trusted folder starts at once and its page gets no line; one trusted in another tab starts too', async () => {
  const { vscode, asked } = boxes(['Don’t trust', 'Trust folder']);
  const gate = createTrustGate({ vscode });
  const ok = claudeConversation({ trusted: true });
  const first = setup(ok, gate);
  first.panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual([ok.started, asked.length], [1, 0]);

  const a = claudeConversation({ cwd: '/w/b' });
  const b = claudeConversation({ cwd: '/w/b' });
  const tabA = setup(a, gate);
  const tabB = setup(b, gate);
  tabA.panel.fromPage({ type: 'ready' });
  await settle();
  tabB.panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual([a.started, b.started, asked.length], [0, 0, 1], 'declined in one tab, the other is not asked');
  tabA.panel.fromPage({ type: 'reviewTrust' });
  await settle();
  assert.deepEqual([a.started, b.started, trustLines(tabB.panel).pop()], [1, 1, true], 'trusted through one tab: the other starts and its line goes');
  for (const t of [first, tabA, tabB]) t.chat.dispose();
});

test('known() tells what gate() would resolve to without asking: trusted, this window\'s Don\'t trust, or a box still to come', async () => {
  const { vscode, asked } = boxes(['Don’t trust']);
  const gate = createTrustGate({ vscode });
  const c = claudeConversation();
  assert.deepEqual([await gate.known(claudeConversation({ trusted: true })), await gate.known({ id: 'x', engine: 'opencode' }), await gate.known(c)],
    ['trusted', 'trusted', 'ask']);
  assert.equal(asked.length, 0, 'no box');
  await gate.gate(c);
  assert.equal(await gate.known(claudeConversation()), 'declined');
});

test('a page that is up holds what comes from elsewhere while its folder is not trusted; a page neither shown nor loaded holds nothing', async () => {
  const { vscode } = boxes(['Don’t trust', 'Trust folder']);
  const gate = createTrustGate({ vscode });
  const c = claudeConversation();
  const { panel, chat } = setup(c, gate);
  assert.equal(await chat.holdsForTrust(), true, 'shown and not loaded yet, as a tab a supervisor has just opened: its box is still to come');
  panel.visible = false;
  assert.equal(await chat.holdsForTrust(), false, 'hidden and never loaded: the engine starts the program with the user\'s settings alone');
  panel.visible = true;
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.visible = false;
  assert.equal(await chat.holdsForTrust(), true, "Don't trust in a loaded page");
  panel.fromPage({ type: 'reviewTrust' });
  await settle();
  assert.deepEqual([await chat.holdsForTrust(), c.started], [false, 1], 'trusted: nothing is held');
  chat.dispose();
  const ok = setup(claudeConversation({ trusted: true }), gate);
  assert.equal(await ok.chat.holdsForTrust(), false, 'a folder Claude Code trusts');
  ok.chat.dispose();
  const other = setup({ ...claudeConversation(), engine: 'opencode' }, null);
  assert.equal(await other.chat.holdsForTrust(), false, 'a page without the gate');
  other.chat.dispose();
});

test("the page draws Claude Code's line with Review trust and Hide", () => {
  assert.match(PAGE, /This folder isn\\u2019t trusted, so Claude Code doesn\\u2019t start a session here\./);
  assert.match(PAGE, /'Review trust'/);
  assert.match(PAGE, /Checking\\u2026/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'reviewTrust' \}\)/);
  assert.match(PAGE, /m\.type === 'folderTrust'\) \{\s*paintTrust\(m\.trusted === true\)/);
});
