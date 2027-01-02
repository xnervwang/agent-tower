// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation an earlier Agent Tower background process still has open (the conversation host's leaseHeld): the
 * tab says which process has it, opens it on its own once that process lets it go, and its button ends that process
 * only once the user confirms a dialog that names the process and its conversations (src/host/held-host.js,
 * chat-editor.js, session-manager.js failureOf()).
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
const { state } = control;
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const heldHost = require('../../src/host/held-host');

const A = '3f2b6c1e-0000-4000-8000-0000000000b1';
const B = '3f2b6c1e-0000-4000-8000-0000000000b2';
const tick = () => new Promise((r) => setImmediate(r));
const heldError = () => Object.assign(new Error(`The conversation ${A} is open in the host of instance 0a1b2c3d4e5f6071 (process 4242), which still runs and does not answer on the entry.`),
  { code: 'leaseHeld', detail: { instanceId: '0a1b2c3d4e5f6071', pid: 4242, conversations: [{ engine: 'claude', id: A }, { engine: 'claude', id: B }] } });

function setup({ ends = { ended: true, pid: 4242 } } = {}) {
  let held = true;
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Saved title', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      if (held) throw heldError();
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    },
  });
  const released = new Set();
  const shown = [];
  const asked = [];
  const reopened = [];
  let provider = null;
  provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async () => false,
    onReleased: (id, fn) => { const e = { id, fn }; released.add(e); return { dispose: () => released.delete(e) }; },
    failAction: (id, f, r) => (f.code === 'leaseHeld' ? heldHost.actionFor({ vscode, endHeld: async (p) => { asked.push(p); if (ends && ends.ended) held = false; return ends; },
      titleOf: (x) => (x === A ? 'Fix the parser' : x === B ? 'Write the notes' : ''), reopen: (x) => { reopened.push(x); provider.reopen(x); } }, id, r) : null),
  });
  return { manager, provider, shown, released, asked, reopened, free: () => { held = false; }, release: (id) => { for (const e of [...released]) if (e.id === id) e.fn(); } };
}

test('an opening the host refused as leaseHeld carries the earlier host that has the conversation open', async () => {
  const s = setup();
  const r = await s.manager.open(A);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'leaseHeld');
  assert.deepStrictEqual(r.held, { instanceId: '0a1b2c3d4e5f6071', pid: 4242, conversations: [{ engine: 'claude', id: A }, { engine: 'claude', id: B }] });
  assert.deepStrictEqual(heldHost.heldOf(r), r.held);
  assert.strictEqual(heldHost.heldOf({ code: 'notFound' }), null);
});

test('the tab says which earlier background process has it, and opens it once that process lets it go', async () => {
  const s = setup();
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.match(panel.webview.html, /could not be opened: it is still open in an earlier Agent Tower background process \(process 4242\), which has stopped answering\./);
  assert.match(panel.webview.html, /When that process answers again it hands the conversation over, and this tab opens it then\. Or end that process\./);
  assert.match(panel.webview.html, /<p class="at-fail-wait">Waiting for process 4242 to answer…<\/p>/, 'a line says the tab waits, and for what');
  assert.match(panel.webview.html, /\.at-fail-wait \{[^}]*animation: at-fail-wait 2\.4s ease-in-out infinite alternate;/, 'fading in and out as the opening block does');
  assert.match(panel.webview.html, /<button id="failAction" class="at-try-again" type="button">End the Earlier Background Process<\/button>/,
    'the button that ends the process, which costs what it had not saved, is a secondary one like Try again, not the one to go for first');
  /* An id selector outranks the class's rule, so the primary colours may only be given to a button without it. */
  const style = panel.webview.html.slice(panel.webview.html.indexOf('<style>'), panel.webview.html.indexOf('</style>'));
  assert.deepStrictEqual(style.match(/#failAction[^{]*\{/g).filter((r) => !r.startsWith('#failAction:not(.at-try-again)')), [],
    'no rule with the primary colours reaches the button that is drawn as Try again is');
  assert.strictEqual(s.released.size, 1, 'the tab waits for that process to let the conversation go');
  s.free();
  s.release(A);
  for (let i = 0; i < 10 && !s.shown.length; i++) await tick();
  assert.strictEqual(s.shown.length, 1, 'and opens it then');
  assert.strictEqual(s.released.size, 0);
});

test('the button asks first, naming the process and its conversations, and ends it only once the user confirms', async () => {
  const s = setup();
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  state.said.length = 0;
  state.answers.length = 0;
  panel.fromPage({ type: 'failAction' });
  for (let i = 0; i < 5; i++) await tick();
  const dialog = state.said.find((x) => x.kind === 'warning');
  assert.ok(dialog, 'a dialog is shown');
  assert.strictEqual(dialog.message, 'End the earlier Agent Tower background process (process 4242)?');
  assert.strictEqual(dialog.options && dialog.options.modal, true);
  assert.match(dialog.options.detail, /still has 2 conversations open: "Fix the parser", "Write the notes"\./);
  assert.match(dialog.options.detail, /takes them over as after a crash: each goes on from what its agent last saved/);
  assert.deepStrictEqual(dialog.buttons, ['End Process']);
  assert.deepStrictEqual(s.asked, [], 'dismissed, nothing is ended');
  state.answers.push(['End the earlier Agent Tower background process', 'End Process']);
  panel.fromPage({ type: 'failAction' });
  for (let i = 0; i < 10 && !s.shown.length; i++) await tick();
  assert.deepStrictEqual(s.asked, [{ instanceId: '0a1b2c3d4e5f6071', pid: 4242 }], 'confirmed, the host is asked to end that process');
  assert.deepStrictEqual(s.reopened, [A]);
  assert.strictEqual(s.shown.length, 1, 'and the tab opens the conversation');
  state.answers.length = 0;
});

test('a process the host cannot tell to be the earlier background process is left to the user, by its number', async () => {
  const s = setup({ ends: { ended: false, pid: 4242, reason: 'unknown' } });
  const panel = control.panel();
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  state.said.length = 0;
  state.answers.push(['End the earlier Agent Tower background process', 'End Process']);
  panel.fromPage({ type: 'failAction' });
  for (let i = 0; i < 10; i++) await tick();
  const told = state.said.filter((x) => x.kind === 'warning').map((x) => x.message);
  assert.strictEqual(told.length, 2);
  assert.match(told[1], /^Agent Tower did not end process 4242: it cannot tell that this process is its earlier background process\. If it is the earlier background process, end it yourself/);
  assert.deepStrictEqual(s.reopened, []);
  assert.strictEqual(s.shown.length, 0);
  state.answers.length = 0;
});
