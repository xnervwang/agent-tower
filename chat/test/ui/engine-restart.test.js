// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner of an OpenCode or Antigravity page while its agent's program waits to start again with new settings:
 * src/host/engine-restart.js reads the engine's restartState() and tells the pages of that engine when it changes; the
 * page (media/engine-restart.js) draws the words and Restart now on top of the message box and takes the banner down
 * when it no longer waits; the panel (src/ui/chat-panel.js) sends it as the page loads, again after it reloads, and
 * calls the engine's restartNow() for the button. Other engines' pages get no banner.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createEngineRestart, textOf, ACTION } = require('../../src/host/engine-restart');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { Doc } = require('./home-dom');
const banner = require('../../media/engine-restart');

const ROOT = path.join(__dirname, '..', '..');
const tick = () => new Promise((r) => setTimeout(r, 0));

/* An engine whose wait is set by hand, as chat/src/opencode's restartState() and onDidChangeRestart() give it. */
function fakeEngine() {
  const fns = new Set();
  let pending = false;
  const e = {
    restarted: 0,
    restartState: () => ({ pending }),
    onDidChangeRestart: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; },
    restartNow: async () => { e.restarted += 1; e.set(false); return true; },
    set: (v) => { pending = v; for (const fn of [...fns]) fn({ pending }); },
  };
  return e;
}

test('the state of an OpenCode or Antigravity engine, its words, and a change told for the pages of that engine', async () => {
  const oc = fakeEngine();
  const told = [];
  const er = createEngineRestart({ engine: (id) => (id === 'opencode' ? oc : null), onChange: (id) => told.push(id) });
  assert.deepEqual(er.stateOf('opencode'), { pending: false, text: '', action: '' });
  oc.set(true);
  assert.deepEqual(told, ['opencode'], 'a change of the engine it read is told');
  assert.deepEqual(er.stateOf('opencode'), { pending: true, text: textOf('opencode'), action: ACTION });
  assert.deepEqual(er.stateOf('antigravity'), { pending: false, text: '', action: '' }, 'an engine the window cannot reach yet waits for nothing');
  assert.deepEqual(er.stateOf('claude'), { pending: false, text: '', action: '' }, 'an engine with no such wait gets no banner');
  assert.deepEqual(er.stateOf('nobody'), { pending: false, text: '', action: '' }, 'nor an id no engine has');
  assert.equal(await er.now('opencode'), true);
  assert.equal(oc.restarted, 1);
  assert.equal(await er.now('codex'), false);
  er.dispose();
  oc.set(true);
  assert.deepEqual(told, ['opencode', 'opencode'], 'nothing is told once it was disposed');
});

test('the notice says what changed, what the program waits for, and that Restart now stops that work beyond this tab', () => {
  const oc = textOf('opencode');
  const ag = textOf('antigravity');
  assert.match(oc, /\bsettings\b/, 'OpenCode restarts for its settings');
  assert.match(oc, /\benvironment\b/, 'and for the environment a window gave it, as another AWS_PROFILE');
  assert.match(oc, /\bbackground command\b/, 'it waits for the background commands too');
  assert.match(oc, /\bsubagent\b/, 'and for the subagents');
  assert.match(ag, /\bchannels\b/, 'agy restarts for the channels');
  assert.match(ag, /\bagy\b/, 'the notice names the program it restarts');
  for (const t of [oc, ag]) {
    assert.ok(t.includes(ACTION), 'the notice names its button');
    assert.doesNotMatch(t, /your changes|across its chats/, 'no words that leave out what changed or which conversations stop');
    assert.match(t, /\bnot only this one\b/, 'Restart now reaches the conversations beyond this tab');
  }
});

test('the page draws the banner with Restart now on top of the message box, and takes it down', () => {
  const doc = new Doc();
  const saved = global.document;
  global.document = doc;
  try {
    const el = (tag, cls, text) => { const x = doc.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
    const icon = (name) => el('i', `codicon codicon-${name}`);
    const form = el('form', 'composer');
    form.append(el('textarea', 'box'));
    doc.body.append(form);
    const posted = [];
    const b = banner.create({ el, icon, form, post: (m) => posted.push(m) });
    const bar = () => doc.querySelector('.engine-restart-banner');
    b.take({ pending: false });
    const before = bar();
    b.take({ pending: true, text: 'OpenCode settings changed.', action: 'Restart now' });
    const drawn = bar();
    const words = drawn && drawn.textContent.replace(/\s+/g, ' ').trim();
    const first = form.children[0] === drawn;
    b.take({ pending: true, text: 'OpenCode settings changed.', action: 'Restart now' });
    const same = bar() === drawn;
    const button = drawn && drawn.querySelector('button');
    if (button) button.click();
    const disabled = !!(button && button.disabled);
    b.take({ pending: false });
    assert.deepEqual([before, words, first, same, posted, disabled, bar(), b.shown()],
      [null, 'OpenCode settings changed. \u00b7 Restart now', true, true, [{ type: 'engineRestartNow' }], true, null, false]);
  } finally {
    global.document = saved;
  }
});

test('the panel sends the banner as the page loads and as it changes, and Restart now calls the engine', async () => {
  const oc = fakeEngine();
  let chats = [];
  const er = createEngineRestart({ engine: () => oc, onChange: () => { for (const c of chats) c.postEngineRestart(); } });
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'opencode';
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => 1, engineRestart: er });
  chats = [chat];
  const sent = () => panel.posted.filter((m) => m.type === 'engineRestart').map(({ type, now, ...rest }) => rest);
  try {
    oc.set(true);
    panel.fromPage({ type: 'ready' });
    await tick();
    const loaded = sent();
    oc.set(false);
    oc.set(true);
    panel.fromPage({ type: 'engineRestartNow' });
    await tick();
    await tick();
    assert.deepEqual([loaded, sent(), oc.restarted], [
      [{ pending: true, text: textOf('opencode'), action: ACTION }],
      [{ pending: true, text: textOf('opencode'), action: ACTION }, { pending: false, text: '', action: '' }, { pending: true, text: textOf('opencode'), action: ACTION },
        { pending: false, text: '', action: '' }, { pending: false, text: '', action: '' }],
      1], 'after Restart now the page is told again where it stands, whatever came meanwhile');
    panel.fromPage({ type: 'ready' });
    await tick();
    assert.deepEqual(sent().slice(-1), [{ pending: false, text: '', action: '' }], 'a page loaded again is told where it stands');
  } finally { panel.dispose(); er.dispose(); }
});
