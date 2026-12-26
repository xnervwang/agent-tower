// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context ring of a Claude Code conversation that switches between a model and its [1m] version, whose windows
 * differ: once the program runs the new model, the engine reads the window it counts in and where it compacts
 * (src/engines/claude/conversation.js readWindow()), and the ring, its name for a screen reader, the box over it and
 * the Context usage dialog's head line count in that window at once, before a turn on the new model reports it. The
 * engine's part runs over a stand-in program in this process; the page's over the view model. Ids and figures are
 * made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const vm = require('../../src/ui/view-model.js');
const U = require('../../media/context-usage.js');
const Cmp = require('../../media/composer.js');
const kit = require('../../media/kit.js');
const C = require('../../../src/engines/claude/conversation.js');

const BASE = 'claude-fake-1';
const LONG = `${BASE}[1m]`;
const windowOf = (m) => (/\[1m\]$/.test(m) ? 1000000 : 200000);
/* The program's account in brief for model `m`, shaped as Claude Code 2.1.347 answers get_context_usage. */
const accountOf = (m) => {
  const w = windowOf(m);
  return {
    categories: [
      { id: 'system_prompt', name: 'System prompt', tokens: 2400, kind: 'used' },
      { id: 'messages', name: 'Messages', tokens: 17500, kind: 'used' },
      { id: 'free_space', name: 'Free space', tokens: w - 19900 - 33000, kind: 'free' },
      { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 33000, kind: 'buffer' },
    ],
    totalTokens: 19900, maxTokens: w, rawMaxTokens: w, percentage: Math.round((19900 / w) * 100),
    autoCompactThreshold: w - 33000, isAutoCompactEnabled: true, model: m, memoryFiles: [], agents: [],
  };
};

const SID = '7c6b5a49-3827-4615-a4b3-c2d1e0f9a8b7';
/* A stand-in program that runs the model set_model or a `/model <name>` message last named; a /model message is run as
   Claude Code 2.1.347 runs its local command, a turn with no model call. Each get_context_usage is answered for the model
   it ran when it was asked, at once or, while hold() is on, when release() lets the answers held back go in order;
   `refuse` answers each with an error, as an older program does. */
function standIn({ refuse = false } = {}) {
  const st = { asked: [], held: [], holding: false, current: BASE };
  st.hold = () => { st.holding = true; };
  st.release = () => { st.holding = false; for (const go of st.held.splice(0)) go(); };
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 65200;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const ok = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const modelCommand = (m, name) => {
      out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started', session_id: SID });
      out({ type: 'system', subtype: 'init', session_id: SID, model: st.current, permissionMode: 'default', tools: [], cwd: '/w' });
      st.current = name;
      const said = `Set model to \`${name}\` for this session only`;
      out({ type: 'assistant', message: { model: '<synthetic>', id: 'syn-1', role: 'assistant', content: [{ type: 'text', text: said }] }, parent_tool_use_id: null,
        local_command_source: `<local-command-stdout>${said}</local-command-stdout>`, local_command_run: { command: 'model', args: name }, session_id: SID, uuid: 'out-1' });
      out({ type: 'user', message: { role: 'user', content: `<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>${name}</command-args>` },
        session_id: SID, uuid: m.uuid, isReplay: true });
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 0, result: said, total_cost_usd: 0, usage: {}, session_id: SID });
      out({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'completed', session_id: SID });
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const typed = m.type === 'user' ? /^\/model\s+(\S+)$/.exec(String(m.message.content[0].text || '')) : null;
        if (typed) modelCommand(m, typed[1]);
        if (m.type !== 'control_request') continue;
        const req = m.request;
        if (req.subtype === 'initialize') {
          ok(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: BASE }, { value: BASE }, { value: LONG }], current_permission_mode: 'default' });
        } else if (req.subtype === 'set_model') {
          st.current = req.model;
          ok(m.request_id, {});
        } else if (req.subtype === 'get_settings') {
          ok(m.request_id, { applied: { model: BASE, effort: 'medium' }, effective: { model: st.current } });
        } else if (req.subtype === 'get_context_usage') {
          st.asked.push({ detail: req.detail, model: st.current });
          const answer = accountOf(st.current);
          const go = () => (refuse
            ? out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'get_context_usage is not supported' } })
            : ok(m.request_id, answer));
          if (st.holding) st.held.push(go); else go();
        } else ok(m.request_id, {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return st;
}

/* A conversation over the stand-in, the events it gives, and until(pred), which resolves once they satisfy `pred`. */
function open(t, fake) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-ring-switch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(root, 'config') };
  const c = C.createConversation({
    ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
    cwd: root, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, planCategory: async () => null,
  });
  const events = [];
  const waiting = [];
  c.on((ev) => { events.push(ev); for (const w of waiting.splice(0)) w(); });
  t.after(() => c.dispose());
  const until = (pred, what) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what}: not within 10 s`)), 10000);
    const check = () => { if (pred(events)) { clearTimeout(timer); resolve(); } else waiting.push(check); };
    check();
  });
  return { c, events, until };
}
const accounts = (events) => events.filter((e) => e.type === 'context');

test('a switch of model reads the window the program now counts in, in brief, and gives it as an account that counts nothing', async (t) => {
  const fake = standIn();
  const { c, events, until } = open(t, fake);
  await c.start();
  assert.deepEqual(fake.asked, [], 'starting asks nothing of the context');
  await c.setModel(`claude/${LONG}`);
  await until((evs) => accounts(evs).length === 1, 'the window of the [1m] version');
  assert.deepEqual(fake.asked, [{ detail: 'summary', model: LONG }], 'once, in brief, after the program runs the new model');
  assert.deepEqual(accounts(events)[0], { type: 'context', window: 1000000, autoCompactAt: 967000, model: LONG, modelId: `claude/${LONG}` },
    'the window and the point where it compacts, for the model picked, and nothing counted');
  await c.setModel(`claude/${BASE}`);
  await until((evs) => accounts(evs).length === 2, 'the window of the model without its mark');
  assert.deepEqual(accounts(events)[1], { type: 'context', window: 200000, autoCompactAt: 167000, model: BASE, modelId: `claude/${BASE}` });
});

test('a /model message that switches to the [1m] version reads the window once its turn has ended', async (t) => {
  const fake = standIn();
  const { c, events, until } = open(t, fake);
  await c.start();
  await c.send(`/model ${LONG}`);
  await until((evs) => accounts(evs).length === 1, 'the window after the /model turn');
  assert.deepEqual(fake.asked, [{ detail: 'summary', model: LONG }]);
  assert.deepEqual(accounts(events)[0], { type: 'context', window: 1000000, autoCompactAt: 967000, model: LONG, modelId: `claude/${LONG}` });
  assert.equal(c.getModel(), `claude/${LONG}`, 'the conversation runs the model it named');
});

test('an answer that comes after the next switch is let go; a program that does not answer, or none running, gives nothing', async (t) => {
  {
    const fake = standIn();
    const { c, events, until } = open(t, fake);
    await c.start();
    fake.hold();
    await c.setModel(`claude/${LONG}`);
    await c.setModel(`claude/${BASE}`);
    assert.deepEqual(fake.asked.map((a) => a.model), [LONG, BASE], 'each switch asks');
    fake.release();
    await until((evs) => accounts(evs).length >= 1, 'the answer for the last switch');
    /* The program answers in order: the [1m] version's answer was read before the one given. */
    assert.deepEqual(accounts(events).map((e) => e.window), [200000], 'only the window of the model picked last');
  }
  {
    const fake = standIn({ refuse: true });
    const { c, events } = open(t, fake);
    await c.start();
    await c.setModel(`claude/${LONG}`);
    /* The conversation's own request goes after the switch's, so once it is answered the refusal has been read. */
    assert.equal(await c.contextUsage({ estimate: true }), null);
    assert.equal(fake.asked.length, 2);
    assert.deepEqual(accounts(events), [], 'a refusal says nothing to the page');
  }
  {
    const fake = standIn();
    const { c } = open(t, fake);
    await c.setModel(`claude/${LONG}`);
    assert.deepEqual(fake.asked, [], 'no program runs: the next turn counts the new window');
  }
});

/* ---------- the page ---------- */

/* The model list names both versions with a window of 200,000, which the program's accounts then put right. */
const PLAIN = { type: 'ui.model', model: { id: `claude/${BASE}`, name: 'Fake 1', contextWindow: 200000 } };
const MARKED = { type: 'ui.model', model: { id: `claude/${LONG}`, name: 'Fake 1 (1M context)', contextWindow: 200000 } };
const USED = { type: 'usage', input: 3, cacheRead: 18000, cacheWrite: 1885, output: 12, contextUsed: 19900 };
/* The page's whole account of the model without its mark, as chat-panel.js gives it from the program's answer. */
const ACCOUNT = {
  type: 'context', used: 19900, window: 200000, autoCompactAt: 167000, model: BASE,
  categories: [{ label: 'System prompt', tokens: 2400 }, { label: 'Messages', tokens: 17500 }, { label: 'Free space', tokens: 147100, free: true },
    { label: 'Autocompact buffer', tokens: 33000 }],
};
/* The engine's accounts after a switch. */
const TO_LONG = { type: 'context', window: 1000000, autoCompactAt: 967000, model: LONG, modelId: `claude/${LONG}` };
const TO_BASE = { type: 'context', window: 200000, autoCompactAt: 167000, model: BASE, modelId: `claude/${BASE}` };
const fmt = { kfmt: kit.kfmt, pct: kit.pct };
/* What the ring, its name, the first line and head line of the box over it and the dialog's head line say. */
const said = (h) => [U.ringShare(h), U.ringName(U.ringShare(h)), U.remainingLine(h), Cmp.contextBox(h, fmt).figures, U.usageView(h).figures];

test("switched to the [1m] version, the ring, its name, the box over it and the dialog's head count in the new window at once", () => {
  let s = vm.reduceAll([PLAIN, USED, ACCOUNT], vm.initialState(), 1);
  /* The ring and the first line count to the 167k where the program compacts, the head lines in its window. */
  const before = ['12% context used. Opens the context breakdown', '88% of context remaining until auto-compact.', '19.9k / 200.0k tokens (10%)', '19.9k / 200k tokens (10%)'];
  assert.deepEqual(said(vm.head(s)), [12, ...before]);
  s = vm.reduce(s, MARKED, 2);
  assert.deepEqual(said(vm.head(s)), [12, ...before], 'the pick alone says nothing of the window: the list does not know it');
  s = vm.reduce(s, TO_LONG, 3);
  const h = vm.head(s);
  assert.deepEqual(said(h), [2, '2% context used. Opens the context breakdown', '98% of context remaining until auto-compact.', '19.9k / 1.0M tokens (2%)', '19.9k / 1M tokens (2%)'],
    'all four count in the 1M window the program counts in now');
  assert.equal(h.contextUsed, 19900, 'the count stays the last one');
  assert.deepEqual([h.contextDetail.categories, U.usageView(h).rows, U.usageView(h).bar.map((b) => b.label)], [[], [], ['In use: 19.9k']],
    'what filled the window before is not shown in the new one, until the account is read again');
  assert.equal(U.usageView(h).model, 'Fake 1', 'the dialog names the model as the list does, its window apart');
  s = vm.reduceAll([PLAIN, TO_BASE], s, 4);
  assert.deepEqual(said(vm.head(s)), [12, ...before], 'and back');
});

test("an account that counts nothing leaves a whole one of the same window as it is, whichever came first", () => {
  const whole = { ...ACCOUNT, window: 1000000, autoCompactAt: 967000, model: LONG, categories: [{ label: 'System prompt', tokens: 2400 },
    { label: 'Messages', tokens: 17500 }, { label: 'Free space', tokens: 947100, free: true }, { label: 'Autocompact buffer', tokens: 33000 }] };
  const after = vm.head(vm.reduceAll([MARKED, USED, whole, TO_LONG], vm.initialState(), 1));
  assert.deepEqual([after.contextDetail.categories.length, after.contextDetail.used, after.contextDetail.modelId, U.ringShare(after)], [4, 19900, `claude/${LONG}`, 2],
    'the page asked for the whole account meanwhile: it stays, named for the model picked');
  const first = vm.head(vm.reduceAll([MARKED, USED, TO_LONG, whole], vm.initialState(), 1));
  assert.deepEqual([first.contextDetail.categories.length, U.ringShare(first)], [4, 2], 'the whole one after it replaces it');
});

test('for another model, the account the engine gives for it stays whether it comes before the pick or after, and goes with the next one', () => {
  const OTHER = { type: 'ui.model', model: { id: 'claude/claude-other-2[1m]', name: 'Other 2 (1M context)', contextWindow: 200000 } };
  const FOR_OTHER = { type: 'context', window: 1000000, autoCompactAt: 967000, model: 'claude-other-2[1m]', modelId: 'claude/claude-other-2[1m]' };
  const start = vm.reduceAll([PLAIN, USED, ACCOUNT], vm.initialState(), 1);
  const picked = vm.reduce(start, OTHER, 2);
  assert.deepEqual([picked.contextDetail, U.ringShare(vm.head(picked))], [null, 10], 'another model: the account goes, the list\'s window stands in');
  const pickFirst = vm.reduce(picked, FOR_OTHER, 3);
  const answerFirst = vm.reduceAll([FOR_OTHER, OTHER], start, 2);
  for (const s of [pickFirst, answerFirst]) assert.deepEqual([vm.head(s).contextDetail.window, U.ringShare(vm.head(s))], [1000000, 2]);
  const third = vm.reduce(answerFirst, { type: 'ui.model', model: { id: 'claude/claude-third-3', name: 'Third 3', contextWindow: 200000 } }, 4);
  assert.equal(third.contextDetail, null, 'the account named the model before');
});

test("the next reply's figures are of the window the engine gave at the switch, as the ring is", () => {
  const s = vm.reduceAll([PLAIN, USED, ACCOUNT, MARKED, TO_LONG, { type: 'turnStart', turnId: 't1', modelId: `claude/${LONG}`, at: 10 },
    /* The program reports the window of the call before, from the model it ran then. */
    { type: 'usage', input: 3, cacheRead: 38000, cacheWrite: 1985, output: 12, contextUsed: 40000, contextWindow: 200000 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 }], vm.initialState(), 20);
  const figs = s.items.filter((it) => it.kind === 'figures').pop();
  assert.deepEqual([figs.contextPct, /ctx 4%/.test(figs.text), U.ringShare(vm.head(s))], [4, true, 4]);
});
