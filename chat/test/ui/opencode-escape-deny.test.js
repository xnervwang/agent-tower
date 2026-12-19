// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc on an OpenCode request card that waits denies the request, and OpenCode is told reject, wherever the focus on
 * the card is (on an answer, on the card itself where the keyboard can put it, or in its box for other words):
 *   - the page: the card's Esc (escapeFromDeny) answers deny without the box's words, and the message the page posts
 *     is a plain deny, with no words and nothing that says Esc, on an OpenCode page;
 *   - the panel and the engine: that message, handed to the chat panel of an OpenCode conversation the way the
 *     window wires it (index.js respond, host/model-choice.js), gives OpenCode 1.19.6 and 2.4.1 the reject they
 *     offer; so does a deny that mentions Esc, as a Claude Code page sends, and one with the box's words.
 * The page's own code is run on stand-in elements; OpenCode is played from recordings (test/opencode/fake-agent.js).
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

global.Event = global.Event || class { constructor(type) { this.type = type; } };

/* The text of function `name` in chat.js, through its closing brace. */
function fnText(name) {
  const at = PAGE.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `chat.js has ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at);
  return PAGE.slice(at, end + 4);
}

/* The page's escapeFromDeny and answer, run for an OpenCode page (RC, the Claude Code page's module, unset; the new
   look; the card's Esc module CESC set), with the deny box holding `words`: what the page posts. */
function escapeOnOpenCodeCard(words) {
  const posted = [];
  const input = { value: '', focused: false, dispatchEvent() {}, focus() { this.focused = true; }, setSelectionRange() {} };
  const button = (decision) => ({ dataset: { decision, ...(decision === 'deny' ? { esc: 'Esc' } : {}) }, disabled: false });
  const entry = { decide: [button('allowOnce'), button('allowSession'), button('deny')], sent: false, approvalCard: false,
    denyBox: { value: words, hidden: false, disabled: false, blur() {} }, item: { kind: 'permission', requestId: 'r1', decision: null, request: {} } };
  /* CH, a Codex page's own module, unset as on an OpenCode page. */
  const names = ['CESC', 'NEW_LOOK', 'C', 'head', 'composerSet', 'input', 'RC', 'CLOUD', 'CE', 'P', 'planNotes', 'document', 'api', 'noteAsks', 'answerApproval', 'CH', 'fill'];
  const values = [RC, true, C, { status: 'waiting' }, { escapeStops: true }, input, null, null, null, { planFeedback: (w) => String(w || '').trim() },
    new Map(), { activeElement: null }, { postMessage: (m) => posted.push(m) }, () => {}, () => { throw new Error('not an approval card'); }, null, () => {}];
  const run = new Function(...names, `${fnText('answer')}\n${fnText('escapeFromDeny')}\nreturn escapeFromDeny;`)(...values);
  const took = run(entry);
  return { took, posted, input: input.value };
}

test('Esc on an OpenCode card posts a plain deny, with no words and no mention of Esc', () => {
  const empty = escapeOnOpenCodeCard('');
  assert.deepEqual([empty.took, empty.posted], [true, [{ type: 'permission', requestId: 'r1', decision: 'deny' }]], 'the card takes the key and denies the request');
  const worded = escapeOnOpenCodeCard('use the other file');
  assert.deepEqual(worded.posted, [{ type: 'permission', requestId: 'r1', decision: 'deny' }], 'with words in the box, still a plain deny');
  assert.equal(worded.input, 'use the other file', 'the words go to the message box, not with the answer');
  /* The card's Esc is taken wherever the focus is on the card but in a text field, the card itself among them, where
     the keyboard can put it (chat.js: the card has tabIndex -1); a click on its title leaves the focus where it was
     (keepFocusOnPress, chat/test/ui/card-press-focus.test.js). */
  assert.equal(RC.cardEscape({ onCard: true }), 'decline');
  assert.match(PAGE, /case 'permission': \{\n\s*entry\.el = el\('div', 'permission'\);\n\s*\/\*[^\n]*\*\/\n\s*entry\.el\.tabIndex = -1;\n\s*keepFocusOnPress\(entry\);/);
  assert.match(PAGE, /const onCard = CESC && NEW_LOOK && \(act === 'abort' \|\| act === 'deny'\) \? openPermission\(document\.activeElement\) : null;/);
});

/* ---------- the panel and the engine ---------- */

const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('../opencode/fake-agent');
const { withModelChoice } = require('../../src/host/model-choice');
const VERSIONS = [[{ major: 1, minor: 19, patch: 6, text: '1.19.6' }, 'v1-run.jsonl'], [{ major: 2, minor: 4, patch: 1, text: '2.4.1' }, 'v2-run.jsonl']];
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/* A recorded OpenCode turn that asks to run a command, in an OpenCode conversation's chat panel wired as the window
   wires it; the page answers the request with `fromPage` (the page's message less its type and request id). What
   OpenCode was sent back. */
async function answerFromPage(t, version, script, fromPage) {
  const P = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-ocesc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script, []);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp: starter.start, idleStopMs: 0 });
  t.after(() => oc.dispose());
  const s = await oc.createSession('/work/project', version.major >= 2 ? { model: 'amazon-bedrock/us.xai.grok-4.7' } : {});
  const conv = withModelChoice(s, { needsChoice: false, choose: async () => null, tell: () => {} });
  const panel = createFakePanel();
  /* index.js: a deny goes to the conversation with whatever the page sent along with it. */
  const chat = new P.ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [],
    respond: (requestId, decision, opts) => (decision === 'deny' ? conv.respond(requestId, decision, opts) : conv.respond(requestId, decision)) });
  t.after(() => chat.dispose());
  panel.fromPage({ type: 'ready' });
  let asked = '';
  conv.on((ev) => { if (ev.type === 'permission' && !asked) { asked = ev.requestId; setImmediate(() => panel.fromPage({ type: 'permission', requestId: ev.requestId, ...fromPage })); } });
  await conv.send('Run the shell command `ls -la` in the working directory and tell me how many entries it printed.');
  await settle(20);
  const agent = starter.agents[0];
  const sent = agent.received.filter((m) => !m.method && m.result && m.result.outcome).map((m) => m.result.outcome);
  return { asked: !!asked, sent };
}

test('through the panel, the deny that Esc gives on an OpenCode card reaches OpenCode as reject', async (t) => {
  const reject = { outcome: 'selected', optionId: 'reject' };
  for (const [version, script] of VERSIONS) {
    const plain = await answerFromPage(t, version, script, { decision: 'deny' });
    assert.ok(plain.asked, `${version.text}: the turn asks`);
    assert.deepEqual(plain.sent, [reject], `${version.text}: the page's Esc deny gives OpenCode reject`);
    const said = await answerFromPage(t, version, script, { decision: 'deny', byEscape: true });
    assert.deepEqual(said.sent, [reject], `${version.text}: a deny that mentions Esc, as a Claude Code page sends, also gives reject`);
    const worded = await answerFromPage(t, version, script, { decision: 'deny', message: 'Use the other folder.' });
    assert.deepEqual(worded.sent, [reject], `${version.text}: a deny with the box's words also gives reject`);
  }
});

test('the engine answers a deny with reject whatever comes with it', async (t) => {
  for (const [version, script] of VERSIONS) {
    for (const more of [[], [{ byEscape: true }], ['words'], [{ message: 'words', byEscape: true }]]) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-ocesc-'));
      t.after(() => fs.rmSync(root, { recursive: true, force: true }));
      const starter = fakeStarter(script, []);
      const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp: starter.start, idleStopMs: 0 });
      t.after(() => oc.dispose());
      const s = await oc.createSession('/work/project', version.major >= 2 ? { model: 'amazon-bedrock/us.xai.grok-4.7' } : {});
      const settled = [];
      s.on((ev) => {
        if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'deny', ...more));
        if (ev.type === 'permissionSettled') settled.push(ev.decision);
      });
      await s.send('Run the shell command `ls -la` in the working directory and tell me how many entries it printed.');
      const sent = starter.agents[0].received.filter((m) => !m.method && m.result && m.result.outcome).map((m) => m.result.outcome);
      assert.deepEqual([sent, settled], [[{ outcome: 'selected', optionId: 'reject' }], ['deny']], `${version.text}, ${JSON.stringify(more)}: reject, and the request settled as denied`);
    }
  }
});
