// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat side's modal dialogs whose words can be long (src/long-dialog.js): the Claude Code folder trust question
 * with a long path, ending an earlier background process that holds conversations with long titles, Test Connection's
 * How to fix with Amazon Bedrock's long error, Stop Background Conversations and Restart Background Process naming
 * busy conversations with long titles (src/host/background.js confirmer), and a rewind's question asked in a window
 * where the page cannot ask it, which lists the files it puts back (src/host/rewind.js, index.js showModal). Each
 * keeps to what fits on the screen, Show Details opens the whole text read-only and asks again, and its buttons,
 * Cancel and Escape do what they did.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { MORE } = require('../../../src/long-dialog');
const { probe, lines, problems } = require('../../../test/lib/long-dialog-probe');

/* longAsked of test/lib/long-dialog-probe.js in node:test's words. */
function asked(p, whole, label) {
  const first = p.calls[0], again = p.calls[1];
  assert.deepEqual(first ? problems(first) : ['no dialog'], [], `${label}: the dialog keeps to what fits on the screen`);
  assert.ok(first.buttons.includes(MORE), `${label}: and has ${MORE}`);
  const doc = p.docs[p.docs.length - 1];
  assert.ok(doc && doc.scheme === 'agent-tower-content' && whole.every((x) => doc.text.includes(x)), `${label}: ${MORE} opens the whole text, read-only`);
  assert.deepEqual(again && [again.message, again.detail, again.buttons], [first.message, first.detail, first.buttons], `${label}: then the same dialog is asked again`);
}
const deep = (n) => `/work/${Array.from({ length: n }, (_, i) => `folder-${i}-of-a-project-with-long-names`).join('/')}`;

test('the Claude Code folder trust question of a folder with a long path keeps to the screen, and Trust folder on the dialog asked again trusts it', async () => {
  const { createTrustGate } = require('../../src/host/claude-folder-trust');
  const { vscode } = fake.create();
  const p = probe(vscode);
  const dir = deep(60), root = deep(55);
  let trusted = 0;
  const conv = (id) => ({ id, engine: 'claude', folderTrust: async () => ({ directory: dir, root, key: root, trusted: false, home: false, file: '/h/.claude.json' }),
    trustFolder: async () => { trusted++; } });
  p.script(MORE);
  assert.equal(await createTrustGate({ vscode }).gate(conv('a')), 'declined', 'Show Details then Cancel trusts nothing');
  assert.deepEqual([p.calls.length, trusted], [2, 0]);
  p.calls.length = 0;
  p.script(MORE, 'Trust folder');
  assert.equal(await createTrustGate({ vscode }).gate(conv('b')), 'trusted');
  asked(p, [dir, root], 'folder trust');
  assert.equal(trusted, 1);
  p.restore();
});

test('ending an earlier background process that has conversations with long titles keeps to the screen, and its button on the dialog asked again ends it', async () => {
  const heldHost = require('../../src/host/held-host');
  const { vscode } = fake.create();
  const p = probe(vscode);
  const ended = [];
  const titles = Array.from({ length: 5 }, (_, i) => `Conversation ${i} ${'with a very long title '.repeat(12)}`.trim());
  const r = { code: 'leaseHeld', held: { instanceId: '0a1b2c3d4e5f6071', pid: 4242, conversations: titles.map((_, i) => ({ engine: 'claude', id: `c${i}` })) } };
  const action = heldHost.actionFor({ vscode, endHeld: async (x) => { ended.push(x.pid); return { ended: true, pid: x.pid }; }, titleOf: (id) => titles[Number(id.slice(1))] }, 'c0', r);
  p.script(MORE);
  await action.run();
  assert.deepEqual([p.calls.length, ended], [2, []], 'Show Details then Cancel ends nothing');
  p.calls.length = 0;
  p.script(MORE, heldHost.END);
  await action.run();
  asked(p, titles, 'ending the earlier background process');
  assert.deepEqual(ended, [4242]);
  p.restore();
});

test('Test Connection\'s How to fix with a long error from Amazon Bedrock keeps to the screen', async () => {
  const { createProviderConfig } = require('../../src/host/provider-config');
  const { vscode, control } = fake.create();
  const cfg = createProviderConfig({ vscode, secrets: control.secrets, restart: async () => {}, log: () => {}, baseEnv: {} });
  const error = `The security token included in the request is invalid. ${'Request id 0000-0000; it was refused by the service. '.repeat(20)}`.trim();
  const d = cfg.describe({ status: { state: 'authFailed', error, help: 'H1\nH2' }, models: [1], found: { version: '1.19.6' } });
  control.state.answers.push(['Amazon Bedrock refused', 'How to fix']);
  const p = probe(vscode);
  p.script(MORE, 'OK');
  await cfg.show(d);
  asked(p, [error, 'H1'], 'How to fix');
  p.restore();
});

test('Stop Background Conversations and Restart Background Process naming busy conversations with long titles keep to the screen', async () => {
  const background = require('../../src/host/background');
  const { vscode } = fake.create();
  const p = probe(vscode);
  const list = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, title: `Conversation ${i} ${'with a very long title '.repeat(12)}`.trim(), state: 'working', resends: i % 2 === 0 }));
  const sent = [];
  const askHost = async (m) => { sent.push(m); return m === 'conversations' ? list : {}; };
  const said = [];
  p.script(MORE);
  assert.equal(await background.stopBackground({ confirm: background.confirmer(vscode, background.STOP, (t) => said.push(t)), tell: () => {}, askHost }), false);
  assert.deepEqual([p.calls.length, sent], [2, ['conversations']], 'Stop: Show Details then Cancel stops nothing');
  p.calls.length = 0;
  p.script(MORE, background.STOP);
  assert.equal(await background.stopBackground({ confirm: background.confirmer(vscode, background.STOP, (t) => said.push(t)), tell: () => {}, askHost }), true);
  asked(p, [list[0].title, list[9].title], 'Stop Background Conversations');
  assert.ok(sent.includes('stop'), 'Stop on the dialog asked again stops the host');
  assert.equal(said[0], 'Stop the 12 conversations running in the background?', 'the message shown is told to the window as before');
  p.calls.length = 0;
  sent.length = 0;
  p.script(MORE, background.RESTART);
  assert.equal(await background.restartBackground({ confirm: background.confirmer(vscode, background.RESTART), tell: () => {}, askHost }), true);
  asked(p, [list[1].title, list[2].title], 'Restart Background Process');
  assert.ok(sent.includes('yield'), 'Restart on the dialog asked again restarts it');
  p.restore();
});

test('a rewind asked in a window where the page cannot ask lists its files within the screen, through the same dialog', async () => {
  const rewinding = require('../../src/host/rewind');
  const L = require('../../../src/long-dialog');
  const files = Array.from({ length: 20 }, (_, i) => ({ file: `${deep(3)}/src/module-${i}-with-a-long-name.js`, status: 'modified', additions: 3, deletions: 1 }));
  const staged = { files, modes: ['both', 'conversation', 'code'], counted: true, error: `It could not copy every file back. ${'One was busy. '.repeat(40)}`.trim() };
  const failed = { ...staged, error: `It could not copy every file back. ${'One was busy. '.repeat(100)}`.trim() };
  for (const [ask, whole] of [[rewinding.choiceConfirmation({ modes: ['both', 'conversation', 'code'], staged, subject: 'Fix the parser '.repeat(20) }), [files[19].file, staged.error]],
    [rewinding.codeConfirmation(failed, { subject: 'x' }), [failed.error]]]) {
    const { vscode } = fake.create();
    const p = probe(vscode);
    p.script(MORE, 'Code only');
    await L.ask(vscode, { message: ask.message, detail: ask.detail, buttons: ['Code only'] });
    asked(p, whole, `the rewind question "${ask.message}"`);
    p.restore();
  }
  const host = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(host, /const showModal = \(kind, message, detail, \.\.\.buttons\) => \{[^}]*longDialog\.ask\(vscode, \{ kind: kind === 'info' \? 'info' : 'warning', message, detail, buttons \}\)/,
    'and index.js asks a rewind\'s question in the window through that dialog');
});
