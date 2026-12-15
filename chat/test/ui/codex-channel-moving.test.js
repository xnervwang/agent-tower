// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation that changes channel waits, up to about a minute, for Codex on the old channel to let go of
 * it. Meanwhile the options the host gives the page carry `moving` (src/ui/chat-panel.js), also those an option
 * change of the engine's sends then, and Codex's page names the channel it goes to Moving… and takes no pick
 * (media/codex-chrome.js channelMoving) until the move has ended, when the options paint the select again. Another
 * agent's channel change carries no `moving`.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const MODELS = [{ id: 'gpt-5.5', name: 'GPT-5.5', vendor: 'OpenAI', contextWindow: 200000 }];
const CHANNELS = (value) => [{ id: 'channel', name: 'Channel', value, values: [{ value: 'First', name: 'First' }, { value: 'Second', name: 'Second' }] }];

/* A conversation of `engine` whose setOption('channel') waits until the test settles it. */
function setup(engine) {
  const vscode = createFakeVscode();
  const errors = [];
  vscode.window.showErrorMessage = async (text) => { errors.push(text); };
  const panel = createFakePanel();
  const waiters = [];
  panel.webview.postMessage = async (m) => {
    panel.posted.push(m);
    for (const w of waiters.splice(0)) if (w.want(m)) w.resolve(m); else waiters.push(w);
    return true;
  };
  /* The next options message `want` takes. */
  const next = (want) => new Promise((resolve) => waiters.push({ want: (m) => m.type === 'options' && want(m), resolve }));
  const listeners = new Set();
  let channel = 'First';
  let settle = null;
  let called = null;
  const calledOnce = new Promise((r) => { called = r; });
  const conversation = {
    id: 'thr_moving', engine, on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send() {}, abort() {}, setModel: async () => {},
    options: () => CHANNELS(channel),
    setOption(id, value) { called([id, value]); return new Promise((resolve, reject) => { settle = { ok: () => { channel = value; resolve(); }, fail: reject }; }); },
  };
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => MODELS, respond() {}, model: MODELS[0] });
  panel.fromPage({ type: 'ready' });
  return { chat, panel, next, fire, calledOnce, settle: () => settle, errors };
}

test('while a Codex conversation moves to another channel its options say where it goes, until the move has ended', { timeout: 5000 }, async () => {
  const { chat, panel, next, fire, calledOnce, settle } = setup('codex');
  try {
    const marked = next((m) => !!m.moving);
    panel.fromPage({ type: 'setOption', id: 'channel', value: 'Second' });
    assert.deepEqual(await calledOnce, ['channel', 'Second']);
    assert.deepEqual((await marked).moving, { id: 'channel', value: 'Second' }, 'the options say the channel it goes to');
    const during = next(() => true);
    fire({ type: 'options', options: CHANNELS('First') });
    assert.deepEqual((await during).moving, { id: 'channel', value: 'Second' }, 'options the engine sends meanwhile say it too');
    const after = next(() => true);
    settle().ok();
    const done = await after;
    assert.equal(done.moving, undefined, 'once moved the options say no move');
    assert.equal(done.options[0].value, 'Second');
  } finally { chat.dispose(); }
});

test('a move that fails says why and leaves the options with no move', { timeout: 5000 }, async () => {
  const { chat, panel, next, calledOnce, settle, errors } = setup('codex');
  try {
    const marked = next((m) => !!m.moving);
    panel.fromPage({ type: 'setOption', id: 'channel', value: 'Second' });
    await calledOnce;
    await marked;
    const after = next(() => true);
    settle().fail(new Error('Not moved to channel Second: its Codex program did not answer within 30 seconds.'));
    const done = await after;
    assert.equal(done.moving, undefined);
    assert.equal(done.options[0].value, 'First', 'the conversation stays on its channel');
    assert.deepEqual(errors.map((t) => t.replace(/^\[[^\]]*\] /, '')), ['Not moved to channel Second: its Codex program did not answer within 30 seconds.'], 'the reason is said once');
  } finally { chat.dispose(); }
});

test("another agent's channel change carries no move", { timeout: 5000 }, async () => {
  const { chat, panel, next, calledOnce, settle } = setup('claude');
  try {
    panel.fromPage({ type: 'setOption', id: 'channel', value: 'Second' });
    await calledOnce;
    const after = next(() => true);
    settle().ok();
    await after;
    assert.equal(panel.posted.filter((m) => m.type === 'options' && m.moving).length, 0);
  } finally { chat.dispose(); }
});

/* A select of the two channels, as the page paints it from the options. */
function select(value) {
  const opts = ['First', 'Second'].map((v) => ({ value: v, textContent: v }));
  const cls = new Set();
  return { options: opts, value, disabled: false, title: `Channel: ${value}`, classList: { toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); } }, cls };
}

test("Codex's page names the channel a conversation moves to Moving… and takes no pick until the move has ended", () => {
  const sel = select('First');
  CH.channelMoving(sel, { id: 'channel', value: 'Second' });
  assert.deepEqual([sel.value, sel.options[1].textContent, sel.disabled, sel.cls.has('cx-moving'), sel.title],
    ['Second', CH.MOVING_WORD, true, true, 'Moving this conversation to channel Second']);
  assert.equal(CH.MOVING_WORD, 'Moving…');
  const painted = select('Second');
  painted.disabled = true;
  CH.channelMoving(painted, undefined);
  assert.deepEqual([painted.disabled, painted.options[1].textContent], [false, 'Second'], 'options with no move leave the select to be picked from');
  const other = select('First');
  CH.channelMoving(other, { id: 'channel', value: 'Gone' });
  assert.equal(other.disabled, false, 'a channel the select does not list is no move to show');
});

test('the page hands each options message to Codex\'s page after it painted the selects', () => {
  const src = require('fs').readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  const at = src.indexOf("} else if (m.type === 'options') {");
  const block = src.slice(at, src.indexOf('} else if', at + 10));
  assert.ok(block.indexOf('applyOptions(') >= 0 && block.indexOf('CH.channelMoving(m.moving)') > block.indexOf('applyOptions('));
});
