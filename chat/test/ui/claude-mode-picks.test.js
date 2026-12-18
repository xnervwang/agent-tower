// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Shift+Tab pressed several times in a row on a Claude Code page, faster than the conversation takes each mode: the
 * page goes on from its own latest pick and sends each press, a press back to the mode the host named last included
 * (media/claude-mode-picks.js, media/chat.js); the chat tab shows the latest pick until it is answered, numbers the
 * page's picks it has had in each 'options' message, and the page keeps its latest pick over options sent before the
 * tab had it (src/host/claude-mode-picks.js, src/ui/chat-panel.js). Each press tells when its run began, which the tab
 * passes to the conversation's setOption. A Codex or OpenCode conversation's options go to the page as they are.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MP = require('../../media/claude-mode-picks.js');
const { createModePicks } = require('../../src/host/claude-mode-picks');
const { ChatPanel } = require('../../src/ui/chat-panel');
const pageFiles = require('../../src/ui/page-files');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const flush = () => new Promise((r) => setImmediate(r));
const MODES = () => [{ value: 'default', name: 'Manual' }, { value: 'acceptEdits', name: 'Accept edits' }, { value: 'plan', name: 'Plan' }];
const modeOption = (value) => ({ id: 'mode', name: 'Permission mode', value, values: MODES() });

test('the page\'s runs of presses and the mode it keeps over options older than its latest pick', () => {
  const a = MP.cycleOf(null, 1000);
  assert.deepEqual(a, { startedAt: 1000, lastAt: 1000 });
  const b = MP.cycleOf(a, 1000 + MP.CYCLE_MS - 1);
  assert.deepEqual(b, { startedAt: 1000, lastAt: 1000 + MP.CYCLE_MS - 1 }, 'a press soon after the last is in its run');
  assert.deepEqual(MP.cycleOf(b, b.lastAt + MP.CYCLE_MS), { startedAt: b.lastAt + MP.CYCLE_MS, lastAt: b.lastAt + MP.CYCLE_MS }, 'one later begins a run');

  const stale = [modeOption('acceptEdits'), { id: 'effort', value: 'high', values: [] }];
  const kept = MP.keptPick(stale, { heard: 1, sent: 2, picked: 'plan', age: 50 });
  assert.deepEqual(kept.map((o) => [o.id, o.value]), [['mode', 'plan'], ['effort', 'high']], 'options sent before the host had pick 2 keep the page\'s Plan');
  assert.equal(MP.keptPick(stale, { heard: 2, sent: 2, picked: 'plan', age: 50 }), stale, 'options sent once it had it are the host\'s');
  assert.equal(MP.keptPick(stale, { heard: undefined, sent: 2, picked: 'plan', age: 50 }), stale, 'and so are options that do not number the picks');
  assert.equal(MP.keptPick(stale, { heard: 1, sent: 2, picked: 'plan', age: MP.KEEP_MS }), stale, 'a pick the host has not had for KEEP_MS no longer holds');
  assert.equal(MP.keptPick([{ ...modeOption('default'), pending: true }], { heard: 0, sent: 1, picked: 'plan', age: 0 })[0].pending, undefined, 'a kept pick is not pending');
});

test('the tab shows the latest pick until it is answered and numbers the page\'s picks it has had', () => {
  const picks = createModePicks();
  const options = [modeOption('default')];
  assert.equal(picks.shown(options), options, 'no pick: the options as they are');
  const first = picks.pick('acceptEdits', 1);
  const second = picks.pick('plan', 2);
  assert.deepEqual([picks.shown(options)[0].value, picks.heard()], ['plan', 2]);
  picks.answered(first);
  assert.equal(picks.shown(options)[0].value, 'plan', 'the answer to an earlier pick leaves the latest one shown');
  picks.answered(second);
  assert.equal(picks.shown(options), options, 'once the latest is answered the conversation\'s own mode shows');
  picks.pick('nap', 1);
  assert.equal(picks.heard(), 2, 'a lower number does not lower the count heard');
  assert.deepEqual(picks.shown(options), options, 'nor is a mode the conversation does not offer shown');
});

/* A Claude Code conversation whose setOption('mode') waits until the test answers it, as its program does. */
function claudeConversation(engine = 'claude') {
  const listeners = new Set();
  let mode = 'default';
  const waiting = [];
  const c = {
    id: 'ses_mode_picks', engine, calls: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {}, dispose() {},
    options: () => [modeOption(mode)],
    setOption(id, value, o) {
      c.calls.push(o === undefined ? [id, value] : [id, value, o]);
      return new Promise((resolve, reject) => waiting.push({ resolve, reject, value }));
    },
    /* Answers the oldest pick waiting: the conversation takes it, or refuses it. */
    answer(ok = true) {
      const w = waiting.shift();
      if (ok) { mode = w.value; c.fire({ type: 'options', options: c.options() }); w.resolve(); } else w.reject(new Error('refused'));
    },
  };
  return c;
}

function panelOf(conv) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  const posted = () => panel.posted.filter((m) => m.type === 'options');
  const last = () => { const m = posted().pop(); return m ? { mode: m.options.find((o) => o.id === 'mode').value, heard: m.modePicks } : null; };
  return { panel, chat, posted, last };
}

test('a Claude Code tab: options the conversation reports before it took the latest pick show that pick', async () => {
  const conv = claudeConversation();
  const { panel, chat, last } = panelOf(conv);
  try {
    panel.fromPage({ type: 'ready' });
    await flush();
    assert.deepEqual(last(), { mode: 'default', heard: 0 });
    panel.fromPage({ type: 'setOption', id: 'mode', value: 'acceptEdits', pick: 1, cycle: 500 });
    panel.fromPage({ type: 'setOption', id: 'mode', value: 'plan', pick: 2, cycle: 500 });
    await flush();
    assert.deepEqual(conv.calls, [['mode', 'acceptEdits', { cycle: 500 }], ['mode', 'plan', { cycle: 500 }]], 'each press goes to the conversation with the start of its run');
    conv.answer();
    await flush();
    assert.deepEqual(last(), { mode: 'plan', heard: 2 }, 'Accept edits taken, its options say Plan, the pick still on its way');
    conv.answer();
    await flush();
    assert.deepEqual(last(), { mode: 'plan', heard: 2 }, 'Plan taken');
    panel.fromPage({ type: 'setOption', id: 'mode', value: 'acceptEdits', pick: 3 });
    await flush();
    assert.deepEqual(conv.calls.pop(), ['mode', 'acceptEdits'], 'a pick from the menu says no run');
    conv.answer(false);
    await flush();
    assert.deepEqual(last(), { mode: 'plan', heard: 3 }, 'a pick refused: the options say the mode the conversation is in');
  } finally { chat.dispose(); }
});

test('a Codex or OpenCode tab sends its options as they are, and its setOption no run', async () => {
  for (const engine of ['codex', 'opencode']) {
    const conv = claudeConversation(engine);
    const { panel, chat, posted } = panelOf(conv);
    try {
      panel.fromPage({ type: 'ready' });
      await flush();
      panel.fromPage({ type: 'setOption', id: 'mode', value: 'plan', pick: 1, cycle: 500 });
      await flush();
      assert.deepEqual(conv.calls, [['mode', 'plan']], `${engine}: no run passed on`);
      conv.fire({ type: 'options', options: [modeOption('acceptEdits')] });
      const m = posted().pop();
      assert.deepEqual([m.options[0].value, 'modePicks' in m], ['acceptEdits', false], `${engine}: the options as reported, not numbered`);
    } finally { chat.dispose(); }
  }
});

test('the Claude Code page numbers its picks, goes on from the latest, keeps it over older options and loads the module first', () => {
  assert.match(PAGE, /const MPK = AGENT === 'Claude Code' && window\.ClaudeModePicks \? window\.ClaudeModePicks : null;/);
  assert.match(PAGE, /else if \(id === 'mode' && MPK\) \{[\s\S]{0,400}?modePicksSent \+= 1;\n\s*modePickAt = Date\.now\(\);\n\s*api\.postMessage\(\{ type: 'setOption', id, value: sel\.value, pick: modePicksSent, \.\.\.\(stepCycle === undefined \? \{\} : \{ cycle: stepCycle \}\) \}\);\n\s*sel\.dataset\.current = sel\.value;/,
    'a pick is numbered, says its run, and is what the next press goes on from');
  assert.match(PAGE, /if \(MPK\) \{ modeCycle = MPK\.cycleOf\(modeCycle, Date\.now\(\)\); stepCycle = modeCycle\.startedAt; \}\n\s*try \{ sel\.dispatchEvent\(new Event\('change'\)\); \} finally \{ stepCycle = undefined; \}/,
    'Shift+Tab says the start of its run while it sends the change');
  assert.match(PAGE, /MPK \? MPK\.keptPick\(m\.options, \{ heard: m\.modePicks, sent: modePicksSent, picked: optionSels\.mode\.value, age: Date\.now\(\) - modePickAt \}\) : m\.options\);/);
  const scripts = pageFiles.SCRIPTS.map((e) => e[1]);
  assert.ok(scripts.indexOf('claude-mode-picks.js') >= 0 && scripts.indexOf('claude-mode-picks.js') < scripts.indexOf('chat.js'), 'the page loads the module before chat.js');
});
