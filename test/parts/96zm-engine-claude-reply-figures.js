// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures under a Claude Code conversation's replies: those of each turn run here, kept per conversation
 * (src/engines/claude/reply-figures.js) as the turn ends (conversation.js), and a replay (history.js) that gives
 * figures to the replies kept and to the newest one only; what the chat page then writes
 * under each reply (chat/src/ui/view-model.js); and a deleted conversation's file going with it. From transcripts of
 * the check's own and the stand-in program of 96b-engine-claude.js, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const RF = require(path.join(root, 'src', 'engines', 'claude', 'reply-figures.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { withEarlier } = require(path.join(root, 'chat', 'src', 'host', 'history.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-5a5a-4b6b-8c7c-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const sum6 = (evs) => Math.round(evs.reduce((n, e) => n + (e.type === 'usage' && typeof e.costUsd === 'number' ? e.costUsd : 0), 0) * 1e6) / 1e6;
  /* What the chat page writes under each reply, in order, with the time it took left out. */
  const tails = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-14T12:00:00.000Z')).items
    .filter((it) => it.kind === 'figures').map((it) => it.text.replace(/^\d+s · /, ''));

  /* ---------- the store ---------- */
  {
    const dir = path.join(tmp('figures-store'), RF.DIR);
    const store = RF.create({ dir });
    const S1 = ID(1);
    const round = RF.create({ dir: path.join(tmp('figures-round'), RF.DIR) });
    eq([store.keep(S1, { id: ID(11), contextUsed: 5000, contextWindow: 200000, costUsd: 0.2, turnCostUsd: 0.05 }),
      store.keep(S1, { id: ID(12), contextUsed: 6000, contextWindow: 0, costUsd: 0.25, turnCostUsd: 0.05 }),
      store.keep(S1, { id: ID(13), contextUsed: 7000 }), store.keep(S1, { id: 'not-a-uuid', costUsd: 1 }), store.keep('not-a-session', { id: ID(14), costUsd: 1 }),
      round.keep(ID(6), { id: ID(15), costUsd: 0.1 + 0.2, turnCostUsd: 0.06155059999999998 }) && RF.read(round.fileOf(ID(6)))[0].slice(3)],
    [true, true, false, false, false, [0.3, 0.061551]],
    'a reply is kept with its figures, a cost to a millionth of a dollar; a context without its window is not a figure, so a reply with nothing else is not kept, nor one or a conversation whose id is not a uuid');
    eq([...store.of([S1]).entries()], [[ID(11), { contextUsed: 5000, contextWindow: 200000, costUsd: 0.2, turnCostUsd: 0.05 }],
      [ID(12), { contextUsed: null, contextWindow: null, costUsd: 0.25, turnCostUsd: 0.05 }]],
    'the replies kept read back by uuid, a figure not kept being null');
    eq([store.keep(S1, { id: ID(11), contextUsed: 5000, contextWindow: 200000, costUsd: 0.2, turnCostUsd: 0.05 }),
      store.keep(S1, { id: ID(11), contextUsed: 5000, contextWindow: 200000, costUsd: 0.3, turnCostUsd: 0.05 }), RF.read(store.fileOf(S1)).map((r) => r[0])],
    [false, true, [ID(12), ID(11)]], 'the same figures again change nothing; new ones replace the reply\'s and make it the newest');
    for (let n = 0; n < 5; n++) RF.keep(dir, S1, { id: ID(20 + n), costUsd: n }, { max: 3 });
    eq(RF.read(store.fileOf(S1)).map((r) => r[0]), [ID(22), ID(23), ID(24)], 'a file keeps the newest replies, dropping the oldest first');
    const old = Date.now() / 1000 - 1000;
    for (let n = 2; n <= 4; n++) { store.keep(ID(n), { id: ID(30 + n), costUsd: 1 }); fs.utimesSync(store.fileOf(ID(n)), old + n, old + n); }
    fs.utimesSync(store.fileOf(S1), old + 9, old + 9);
    RF.keep(dir, ID(5), { id: ID(35), costUsd: 1 }, { maxFiles: 3 });
    eq(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(), [`${ID(1)}.json`, `${ID(4)}.json`, `${ID(5)}.json`].sort(),
      'a new file past the most files deletes the files changed longest ago, never the new one');
    fs.writeFileSync(store.fileOf(ID(4)), '{"v":1,"replies":[["');
    const size = store.measure(S1).bytes;
    store.forget(S1);
    eq([store.of([ID(4)]).size, size > 0, fs.existsSync(path.join(dir, `${S1}.json`)), store.measure(S1)], [0, true, false, null],
      'a file cut short reads as empty, and forget() deletes a conversation\'s file');
  }

  /* ---------- a file of a newer format, as a later build would write it ---------- */
  {
    const dir = path.join(tmp('figures-newer'), RF.DIR);
    const store = RF.create({ dir });
    const S = ID(7);
    fs.mkdirSync(dir, { recursive: true });
    const body = JSON.stringify({ v: 2, replies: [[ID(71), 100, 1000, 0.5, 0.1]], times: [[ID(71), 1797000000000]], more: 'what the later build keeps besides' });
    const file = store.fileOf(S);
    fs.writeFileSync(file, body);
    eq([...store.of([S]).entries()], [[ID(71), { contextUsed: 100, contextWindow: 1000, costUsd: 0.5, turnCostUsd: 0.1, at: 1797000000000 }]],
      'a newer file is read, not taken as empty');
    store.keep(ID(8), { id: ID(81), costUsd: 1 });
    eq([store.keep(S, { id: ID(72), costUsd: 1 }), store.copy(ID(8), S, new Map([[ID(81), ID(73)]]), new Map([[ID(73), 1797000000001]])), fs.readFileSync(file, 'utf8')],
      [false, false, body], 'keeping a reply in it, or copying replies into it, writes nothing: it is left byte for byte');
    eq([store.copy(S, ID(9), new Map([[ID(71), ID(91)]])), RF.read(store.fileOf(ID(9))).map((r) => r[0])], [true, [ID(91)]], 'a copy of its conversation reads it as a file of its own');
    const old = Date.now() / 1000 - 1000;
    fs.utimesSync(file, old, old);
    RF.keep(dir, ID(10), { id: ID(101), costUsd: 1 }, { maxFiles: 1 });
    eq([fs.existsSync(file), fs.readFileSync(file, 'utf8') === body], [true, true], 'a new file past the most files does not delete it, though it changed longest ago');
    store.forget(S);
    eq([fs.existsSync(file), store.measure(S)], [true, null], 'nor does forget(), and the confirmation counts nothing for it');
  }

  /* ---------- the replay ---------- */
  const tdir = tmp('figures-replay');
  let at = Date.parse('2026-12-14T10:00:00.000Z');
  const SID = ID(100);
  const rec = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: SID, timestamp: new Date(at += 1000).toISOString(), ...o });
  /* Priced in input tokens (history.js WEIGHTS), a call is 10 + 5 * 20 + 0.1 * 1000 + 1.25 * 100 = 335, $0.00067 at the
     price the cost-state records give; its context is 1130. */
  const use = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 };
  const said = (uuid, content, stop, o = {}) => rec({ type: 'assistant', uuid, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', content, usage: use, stop_reason: stop }, ...o });
  const costState = (total) => rec({ type: 'cost-state', sessionId: SID, totalCostUSD: total,
    modelUsage: { 'claude-fake-1': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 } } });
  /* A turn: the typed message n0, a Bash call n1 and its result n2, and the answer n3. */
  const turn = (n, words, o = {}) => [
    rec({ type: 'user', uuid: ID(n), message: { role: 'user', content: [{ type: 'text', text: words }] } }),
    said(ID(n + 1), [{ type: 'tool_use', id: `toolu_${n}`, name: 'Bash', input: { command: 'ls' } }], 'tool_use'),
    rec({ type: 'user', uuid: ID(n + 2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${n}`, content: 'a.txt' }] } }),
    ...(o.working ? [] : [said(ID(n + 3), [{ type: 'text', text: `Answer ${n}.` }], 'end_turn', o.answer || {})]),
  ];
  const write = (name, lines) => { const f = path.join(tdir, `${name}.jsonl`); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
  const usages = (evs) => evs.filter((e) => e.type === 'usage').map((e) => [e.contextUsed, e.contextWindow || 0, e.costUsd === undefined ? 'no cost' : e.costUsd]);
  const three = write('three', [...turn(110, 'One'), costState(0.004), ...turn(120, 'Two'), costState(0.007), ...turn(130, 'Three'), costState(0.01)]);

  {
    const handed = [];
    const evs = await H.historyOf(three, { onNewest: (f) => handed.push(f) });
    eq(usages(evs), [[0, 0, 0.00866], [1130, 0, 0.00134]],
      'with nothing kept only the newest turn has figures: its own cost, after the rest of the session\'s total in an event of its own');
    const lead = evs.findIndex((e) => e.type === 'usage');
    eq([evs[lead + 1].type, evs.slice(0, lead).filter((e) => e.type === 'turnEnd').length, sum6(evs)], ['turnStart', 2, 0.01],
      'that event comes just before the newest turn begins, once the turns before it have ended, and the costs add up to the session\'s total');
    eq(tails(evs), ['fake-1', 'fake-1', 'ctx 1.1k · cost $0.010 · fake-1'],
      'so the page writes no context and no cost under the older replies, and the session\'s cost under the newest');
    eq(handed, [{ id: ID(133), contextUsed: 1130, contextWindow: null, costUsd: 0.01, turnCostUsd: 0.00134, model: 'claude-fake-1' }],
      'the newest reply\'s figures are handed over for keeping, keyed by its last message, with no window where none is known and the model whose window it is');
  }

  {
    const kept = new Map([[ID(123), { contextUsed: 1130, contextWindow: 200000, costUsd: 0.006, turnCostUsd: 0.0015 }]]);
    const handed = [];
    const evs = await H.historyOf(three, { figures: kept, onNewest: (f) => handed.push(f) });
    eq(usages(evs), [[0, 0, 0.0045], [1130, 200000, 0.0015], [0, 0, 0.00266], [1130, 0, 0.00134]],
      'a turn kept here has the figures it was kept with, its cost so far coming before it and its own cost in its usage event');
    eq([tails(evs), sum6(evs), handed.length], [['fake-1', 'ctx 1% · cost $0.006 · fake-1', 'ctx 1% · cost $0.010 · fake-1'], 0.01, 1],
      'the page writes the kept turn\'s share and cost, nothing under the turn before it, and the session\'s total under the newest, its share out of the window the kept turn reported');
    const byFirst = await H.historyOf(three, { figures: new Map([[ID(121), kept.get(ID(123))]]) });
    eq(usages(byFirst), usages(evs), 'a turn is kept by the uuid of any of its replies, not only its last');
  }

  {
    const handed = [];
    const kept = new Map([[ID(133), { contextUsed: 1100, contextWindow: 1000000, costUsd: 0.0098, turnCostUsd: 0.0012 }]]);
    const evs = await H.historyOf(three, { figures: kept, onNewest: (f) => handed.push(f) });
    eq([usages(evs), tails(evs).pop(), handed], [[[0, 0, 0.0086], [1100, 1000000, 0.0012]], 'ctx 0% · cost $0.010 · fake-1', []],
      'the newest turn kept here shows what it was kept with, not what is worked out now, and is not handed over again');
    const costOnly = await H.historyOf(three, { figures: new Map([[ID(133), { contextUsed: null, contextWindow: null, costUsd: 0.0098, turnCostUsd: null }]]) });
    eq(usages(costOnly), [[0, 0, 0.00846], [1130, 0, 0.00134]], 'what it was not kept with is worked out now: its context, and what its turn cost');
  }

  {
    const onNewest = async (lines) => { const got = []; await H.historyOf(write(`n${got.length}${lines.length}`, lines), { onNewest: (f) => got.push(f) }); return got; };
    eq((await onNewest([...turn(110, 'One'), costState(0.004), ...turn(120, 'Two', { answer: { requestedModel: 'claude-fake-1[1m]' } }), costState(0.007)]))
      .map((f) => [f.id, f.contextUsed, f.contextWindow]), [[ID(123), 1130, 1000000]], 'a context out of a window the model\'s name gives is handed over with it');
    eq([await onNewest([...turn(110, 'One'), costState(0.004), ...turn(120, 'Two', { working: true }), costState(0.006)]),
      await onNewest([...turn(110, 'One'), costState(0.004), ...turn(120, 'Two')])], [[], []],
    'the newest turn is not handed over while its last call waits for a tool, nor before a cost-state record follows it');
    const big = { ...use, cache_read_input_tokens: 250000 };
    const guessed = await onNewest([rec({ type: 'user', uuid: ID(140), message: { role: 'user', content: [{ type: 'text', text: 'Big' }] } }),
      rec({ type: 'assistant', uuid: ID(141), message: { id: 'msg_big', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'ok' }], usage: big, stop_reason: 'end_turn' } }), costState(0.5)]);
    eq(guessed.map((f) => [f.contextUsed, f.contextWindow, f.costUsd]), [[250130, null, 0.5]], 'nor a window taken for a million from the size of the context');
    const windows = async (o) => usages(await H.historyOf(write(`w${Object.keys(o).join('')}`, [...turn(150, 'One', { answer: o }), costState(0.002)])))
      .filter((u) => u[0] > 0).map((u) => u[1]);
    eq([await windows({ requestedModel: 'claude-fake-1[1m]' }), await windows({ message: { id: 'msg_w', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'ok' }], usage: big, stop_reason: 'end_turn' } }),
      await windows({})], [[1000000], [1000000], [0]],
    'the newest turn\'s window is a million for a model named [1m] or a context past 200k, and not known otherwise');
  }

  {
    /* The replay of a long transcript's last turns, and the turns before them put in front */
    const kept = new Map([[ID(113), { contextUsed: 1130, contextWindow: 200000, costUsd: 0.0036, turnCostUsd: 0.0013 }]]);
    const last = await H.historyOf(three, { turns: 2, figures: kept });
    eq([last[0].type, last[1].type, last[1].contextUsed, last[1].costUsd, sum6(last)], ['earlierHistory', 'usage', 0, 0.004, 0.01],
      'the last turns of a longer transcript begin, after the earlierHistory event, with the cost so far that the cost-state record before them gives');
    const older = await H.historyOf(three, { before: last[0].before, figures: kept });
    const both = withEarlier(older, last);
    const pageTails = tails(both);
    eq([usages(older), sum6(both), both.filter((e) => e.type === 'usage').length, pageTails[0], pageTails[2]],
      [[[0, 0, 0.0023], [1130, 200000, 0.0013], [0, 0, 0.0004]], 0.01, 5, 'ctx 1% · cost $0.004 · fake-1', 'ctx 1% · cost $0.010 · fake-1'],
      'the turns before them end with the rest of the cost so far where they end, so that with them put in front a kept turn shows its cost and the costs add up to the session\'s total');
  }

  /* ---------- a conversation run here ---------- */
  {
    const fakeDir = tmp('figures-fake');
    const fake = path.join(fakeDir, 'fake-claude.js');
    fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
    const config = tmp('figures-config');
    const storageDir = tmp('figures-storage');
    const cwd = tmp('figures-cwd');
    /* The program's messages, as they come from its output. */
    const said = [];
    const spawn = (command, args, o) => {
      const child = require('child_process').spawn(command, args, o);
      let rest = '';
      child.stdout.on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop(); for (const l of lines) { try { said.push(JSON.parse(l)); } catch (_) { /* not a message */ } } });
      return child;
    };
    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir, log: () => {}, spawn,
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: {} }] });
    const c = await engine.createSession(cwd, {});
    const events = [];
    c.on((ev) => events.push(ev));
    try {
      await withTimeout(c.send('step'), 20000, 'the first turn');
      await withTimeout(c.send('hello'), 20000, 'the second turn');
      const replies = said.filter((m) => m.type === 'assistant' && !m.parent_tool_use_id).map((m) => m.uuid);
      const live = events.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number');
      const file = path.join(storageDir, RF.DIR, `${c.id}.json`);
      const rows = RF.read(file);
      eq([replies.length, rows.map((r) => r[0]), rows.map((r) => r.slice(1))],
        [3, [replies[1], replies[2]], [[live[0].contextUsed, 200000, 0.01, 0.01], [live[1].contextUsed, 200000, 0.02, 0.01]]],
        'each turn run here keeps its last reply\'s figures as it ends: its context and window, the conversation\'s cost so far and what the turn cost');

      /* The transcript, as Claude Code writes it, with a turn a terminal ran before those two. */
      const tx = path.join(config, 'projects', 'p', `${c.id}.jsonl`);
      fs.mkdirSync(path.dirname(tx), { recursive: true });
      const line = (o) => JSON.stringify({ isSidechain: false, cwd, sessionId: c.id, timestamp: new Date(at += 1000).toISOString(), ...o });
      const ask = (uuid, text) => line({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] } });
      const answer = (uuid, text) => line({ type: 'assistant', uuid, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], usage: use, stop_reason: 'end_turn' } });
      fs.writeFileSync(tx, [ask(ID(201), 'From the terminal'), answer(ID(202), 'Hi.'), line({ type: 'cost-state', totalCostUSD: 0.003 }),
        ask(ID(203), 'step'), answer(replies[0], 'stepping'), answer(replies[1], 'stepped'), ask(ID(204), 'hello'), answer(replies[2], 'echo: hello'),
        line({ type: 'cost-state', totalCostUSD: 0.02 }), ask(ID(205), 'Again from the terminal'), answer(ID(206), 'Again.'),
        line({ type: 'cost-state', totalCostUSD: 0.025, modelUsage: { 'claude-fake-1': { inputTokens: 1000, costUSD: 0.002 } } })].join('\n') + '\n');
      const shown = await c.history();
      eq(tails(shown), ['fake-1', `ctx ${Math.round(live[0].contextUsed / 2000)}% · cost $0.010 · fake-1`, `ctx ${Math.round(live[1].contextUsed / 2000)}% · cost $0.020 · fake-1`,
        'ctx 1% · cost $0.025 · fake-1'],
        'its history shows the terminal\'s turns without figures but the newest, and each turn run here with the figures it ended with');
      eq(RF.read(file).pop(), [ID(206), 1130, 200000, 0.025, 0.00067],
        'the newest reply, a terminal\'s, is kept as shown, out of the window kept for its model from the turns run here');
      const what = (await engine.describeDeletion([c.id]))[0].what;
      const bytes = fs.statSync(file).size + fs.statSync(tx).size;
      eq(what, `1 transcript (${bytes >= 1024 ? `${Math.round(bytes / 102.4) / 10} KB` : `${bytes} B`})`, 'the size the confirmation gives counts the file of figures');
      await engine.deleteSession(c.id);
      eq([fs.existsSync(file), fs.existsSync(tx)], [false, false], 'deleting the conversation deletes its file of figures with its transcript');
    } finally {
      await engine.dispose();
    }
  }
};
