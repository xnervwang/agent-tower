// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cost on the time line of a Claude Code call row, as Claude Code Plus writes it there: the conversation's cost so
 * far while the call's reply is the newest. The program's count read as a request of the turn is answered becomes a
 * usage event with only a cost (src/engines/claude/mapper.js costReport(), conversation.js readCost()), which the
 * result's usage then leaves out; and the chat page puts it, and the turn's own cost when the turn ends at the calls,
 * on the calls of the newest reply (chat/src/ui/view-model.js). From the mapper and the view model directly, and from a
 * conversation on a stand-in program that answers get_usage, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in program: one turn of a reply with two Edit calls that each ask for permission, then a reply of text.
   Its count grows by 0.04 with the reply that made the calls and by 0.006 with the last one; get_usage answers with the
   count. With FAKE_HOLD it goes on after an answer only once a get_usage request came after that call was asked. With
   FAKE_CHAIN the second call comes in a reply of its own, sent the moment the first call's result is, which adds 0.004.
   A denied call ends the turn as Claude Code ends one the user declined. FAKE_ACCOUNT is the account its answer to
   initialize gives. */
function costProgram() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const account = JSON.parse(process.env.FAKE_ACCOUNT || '{}');
  const hold = process.env.FAKE_HOLD === '1';
  const chain = process.env.FAKE_CHAIN === '1';
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  let seq = 0, cost = 0, reads = 0, buf = '', played = false;
  const base = () => ({ session_id: sid, uuid: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` });
  const answers = new Map(), readWaits = [];
  const ask = (request) => {
    const rid = `perm_fake_${++seq}`;
    out({ type: 'control_request', request_id: rid, request });
    return new Promise((r) => answers.set(rid, r));
  };
  const readAfter = (n) => (reads > n ? Promise.resolve() : new Promise((r) => readWaits.push({ n, r })));
  const se = (event, mid) => out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: mid, ...base() });
  const reply = (mid, block, usage) => {
    se({ type: 'message_start', message: { model: 'claude-fake-1', id: mid, role: 'assistant', content: [] } }, mid);
    for (const b of block) out({ type: 'assistant', message: { model: 'claude-fake-1', id: mid, role: 'assistant', content: [b] }, parent_tool_use_id: null, ...base() });
    se({ type: 'message_delta', delta: { stop_reason: block[0].type === 'tool_use' ? 'tool_use' : 'end_turn' }, usage }, mid);
    se({ type: 'message_stop' }, mid);
  };
  const result = (fields) => out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 2,
    total_cost_usd: Number(cost.toFixed(6)), usage: { input_tokens: 20, output_tokens: 45, cache_read_input_tokens: 20000, cache_creation_input_tokens: 20000 },
    modelUsage: { 'claude-fake-1': { contextWindow: 200000, costUSD: cost } }, result: '', ...base(), ...fields });
  async function play(m) {
    out({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Edit'], model: 'claude-fake-1', permissionMode: 'default', ...base() });
    out({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: sid, uuid: m.uuid, isReplay: true });
    const calls = [['toolu_fake_a', 'a.toml'], ['toolu_fake_b', 'b.toml']].map(([id, f]) => ({ id, input: { file_path: `${process.cwd()}/${f}`, old_string: 'x', new_string: 'y' } }));
    const made = (list, mid) => reply(mid, list.map((c) => ({ type: 'tool_use', id: c.id, name: 'Edit', input: c.input })),
      { input_tokens: 10, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 20000 });
    made(chain ? calls.slice(0, 1) : calls, 'msg_fake_1');
    cost += 0.04;
    for (const [n, c] of calls.entries()) {
      if (chain && n === 1) { made([c], 'msg_fake_1b'); cost += 0.004; }
      const before = reads;
      const r = await ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input: c.input, description: path(c.input.file_path), tool_use_id: c.id });
      if (hold) await readAfter(before);
      if (!r || r.behavior !== 'allow') {
        out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: c.id, content: 'The user doesn\'t want to proceed with this tool use.', is_error: true }] },
          parent_tool_use_id: null, ...base() });
        out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }, parent_tool_use_id: null, ...base() });
        result({ subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_tools' });
        return;
      }
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: c.id, content: 'The file has been updated.', is_error: false }] }, parent_tool_use_id: null, ...base() });
    }
    reply('msg_fake_2', [{ type: 'text', text: 'EDITED' }], { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 20000, cache_creation_input_tokens: 40 });
    cost += 0.006;
    result({});
  }
  function path(p) { return String(p).split('/').pop(); }
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      if (m.type === 'control_request') {
        const sub = m.request && m.request.subtype;
        if (sub === 'initialize') ok({ commands: [], models: [], account, claude_code_version: '2.1.347', pid: process.pid });
        else if (sub === 'get_usage') {
          reads++;
          ok({ session: { total_cost_usd: Number(cost.toFixed(6)), total_api_duration_ms: 1000, total_duration_ms: 2000, total_lines_added: 0, total_lines_removed: 0, model_usage: {} } });
          for (const w of readWaits.splice(0)) { if (reads > w.n) w.r(); else readWaits.push(w); }
        } else ok({});
      } else if (m.type === 'control_response') {
        const r = answers.get(m.response && m.response.request_id);
        if (r) { answers.delete(m.response.request_id); r(m.response.response); }
      } else if (m.type === 'user' && !played) { played = true; play(m); }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { createConversation } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const S = '5b1f2c3d-4e5f-4a6b-8c7d-0a0b0c0d0e0f';
  const T = '2026-12-14T10:00:00.000Z', AT = Date.parse(T);

  /* ---------- the program's count read during a turn ---------- */
  {
    const se = (event, msgId) => ({ type: 'stream_event', event, session_id: S, parent_tool_use_id: null, api_message_id: msgId });
    const m = M.createMapper({ now: () => AT });
    m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Edit'] });
    m.startTurn('t1');
    const before = [
      se({ type: 'message_start', message: { model: 'claude-x', id: 'm1' } }, 'm1'),
      { type: 'assistant', message: { model: 'claude-x', id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu1', name: 'Edit', input: { file_path: '/w/a.toml', old_string: 'x', new_string: 'y' } }] },
        parent_tool_use_id: null, session_id: S, timestamp: T },
      se({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 50, output_tokens: 8 } }, 'm1'),
    ].flatMap((x) => m.feed(x));
    const read = m.costReport(0.0432, 't1');
    eq([read.length, read[0] && read[0].costUsd, read[0] && read[0].contextUsed, read[0] && [read[0].input, read[0].output, read[0].cacheRead, read[0].cacheWrite], read[0] && 'model' in read[0]],
      [1, 0.0432, before.filter((e) => e.type === 'usage').pop().contextUsed, [0, 0, 0, 0], false],
      'a count read during the turn is a usage event of what the turn has cost so far, with no tokens, no model (it is no reply of its own) and the context of its newest reply');
    eq([m.costReport(0.0432, 't1'), m.costReport(0.03, 't1'), m.costReport(0.05, 'another turn'), m.costReport('0.05', 't1'), m.costReport(NaN, 't1')],
      [[], [], [], [], []], 'the same count again adds nothing; a lower one is an older reading; a count read in another turn, or not a number, is dropped');
    const end = m.feed({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0.049, session_id: S,
      usage: { input_tokens: 5, output_tokens: 14, cache_read_input_tokens: 2100, cache_creation_input_tokens: 50 }, modelUsage: { 'claude-x': { contextWindow: 200000 } } });
    eq([r6(end.find((e) => e.type === 'usage').costUsd), m.costReport(0.06, 't1')], [0.0058, []],
      'the result\'s usage has the rest of what the turn cost, and once the turn has ended a count read for it is dropped');
    const fresh = M.createMapper({ now: () => AT });
    fresh.startTurn('t9');
    eq(fresh.costReport(0.02, 't9').map((e) => e.costUsd), [0.02], 'a program that has given no result yet counts from nothing');
  }

  /* ---------- the call rows of the chat page ---------- */
  const clock = () => AT;
  const rows = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, clock).items;
  const calls = (items) => items.filter((it) => it.kind === 'tool').map((it) => `${it.name}: ${it.callFigures}`);
  const use = (contextUsed, more = {}) => ({ type: 'usage', input: 10, output: 5, cacheRead: contextUsed - 15, cacheWrite: 0, contextUsed, contextWindow: 1000000, model: 'claude-opus-5-5', ...more });
  const costOnly = (costUsd, contextUsed) => ({ type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed, contextWindow: 1000000, costUsd });
  const head = [{ type: 'turnStart', turnId: 'T1', modelId: 'claude/claude-opus-5-5' },
    { type: 'toolCall', id: 'tu1', name: 'Read', input: { file_path: '/w/a.toml' } }, use(20000), { type: 'toolResult', id: 'tu1', content: 'x', isError: false },
    { type: 'toolCall', id: 'tu2', name: 'Edit', input: { file_path: '/w/a.toml', old_string: 'x', new_string: 'y' } },
    { type: 'toolCall', id: 'tu3', name: 'Write', input: { file_path: '/w/b.toml', content: 'z\n' } }, use(20100)];
  {
    const done = rows([...head, costOnly(0.0432, 20100), { type: 'toolResult', id: 'tu2', content: 'ok', isError: false }, { type: 'toolResult', id: 'tu3', content: 'ok', isError: false },
      { type: 'text', delta: 'DONE' }, use(20150), use(20150, { costUsd: 0.0058 }), { type: 'turnEnd', turnId: 'T1', reason: 'endTurn' }]);
    eq([calls(done), done.filter((it) => it.kind === 'figures').map((it) => it.text)],
      [['Read: ctx 2% · opus-5-5', 'Edit: ctx 2% · cost $0.043 · opus-5-5', 'Write: ctx 2% · cost $0.043 · opus-5-5'], ['ctx 2% · cost $0.049 · opus-5-5']],
      'a cost that comes after a reply\'s usage goes on that reply\'s calls while it is the newest; the reply that came before it, and the reply of text after it, keep theirs, and the turn\'s end has the whole');
    const declined = rows([...head, use(20100, { costUsd: 0.119 }), { type: 'turnEnd', turnId: 'T1', reason: 'aborted' }]);
    eq(calls(declined), ['Read: ctx 2% · opus-5-5', 'Edit: ctx 2% · cost $0.119 · opus-5-5', 'Write: ctx 2% · cost $0.119 · opus-5-5'],
      'a turn that ends at its calls, as when one is declined, puts its cost on the calls of its newest reply');
    const late = rows([...head, { type: 'reasoning', delta: 'next' }, costOnly(0.0432, 20100)]);
    eq(calls(late).slice(1), ['Edit: ctx 2% · opus-5-5', 'Write: ctx 2% · opus-5-5'], 'once the model has written again after the calls, a cost that comes later is not theirs');
    /* A cost alone is no reply: the model the newest reply came from, and its count, stay as they were. */
    const served = (evs) => VM.head(VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, clock)).served;
    eq(served([...head, costOnly(0.0432, 20100)]), served(head), 'a cost alone leaves the newest reply\'s model and its count as they were');
    const codex = VM.reduceAll([{ type: 'ui.agent', engine: 'codex' }, ...head, use(20100, { costUsd: 0.5 })], null, clock).items;
    eq(codex.filter((it) => it.kind === 'tool').map((it) => /cost/.test(it.callFigures || '')), [false, false, false], 'a Codex page\'s calls are left as they were');
  }

  /* ---------- a conversation on the stand-in program ---------- */
  const fakeDir = tmp('call-cost-fake');
  const fake = path.join(fakeDir, 'cost-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${costProgram.toString()})();\n`);
  /* A conversation whose program's answer to initialize gives `account`, with what the engine writes to the program, its
     events and the replies' figures it keeps. */
  const run = async (name, account, decide, hold, more = {}) => {
    const config = tmp(`call-cost-config-${name}`);
    const cwd = tmp(`call-cost-cwd-${name}`);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const written = [];
    const spawn = (command, a, o) => {
      const child = require('child_process').spawn(command, a, o);
      const write = child.stdin.write.bind(child.stdin);
      child.stdin.write = (chunk, ...rest) => { for (const l of String(chunk).split('\n')) { try { written.push(JSON.parse(l)); } catch (_) { /* not a message */ } } return write(chunk, ...rest); };
      return child;
    };
    const kept = [];
    const chan = { name: 'Cost', program: process.execPath, args: [fake], env: { FAKE_ACCOUNT: JSON.stringify(account), ...(hold ? { FAKE_HOLD: '1' } : {}), ...more } };
    const c = createConversation({ ctx: { env, channels: () => [chan] }, cwd, spawn, elsewhere: () => null, figures: { of: () => null, keep: (f) => kept.push(f) } });
    const events = [];
    /* What the engine wrote to the program in the same tick as each answer, which is when an answer asks for the count. */
    const atAnswer = [];
    c.on((ev) => {
      events.push(ev);
      if (ev.type !== 'permission') return;
      const from = written.length;
      c.respondPermission(ev.requestId, decide(ev));
      atAnswer.push(written.slice(from).map((w) => (w.request && w.request.subtype) || w.type));
    });
    try { await withTimeout(c.send('edit both files'), 20000, `the ${name} turn`); } finally { c.dispose(); }
    return { events, atAnswer, kept, written };
  };
  const costs = (evs) => evs.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number').map((e) => [r6(e.costUsd), e.input + e.output + e.cacheRead + e.cacheWrite > 0]);
  const page = (evs) => rows(evs.map((e) => ({ ...e })));
  {
    const bedrock = await run('bedrock', { apiProvider: 'bedrock' }, () => 'allowOnce', true);
    eq(bedrock.atAnswer, [['get_usage'], ['get_usage']], 'with Amazon Bedrock each answer asks the program for its figures, so that the calls of the reply that asked can show its count');
    eq(costs(bedrock.events), [[0.04, false], [0.006, true]],
      'the count read at the first answer comes as a usage event with only the cost; the second answer\'s finds nothing added, and the result\'s usage has the rest');
    const shown = page(bedrock.events);
    eq([calls(shown), shown.filter((it) => it.kind === 'figures').map((it) => it.text.replace(/^\d+s · /, ''))],
      [['Edit: ctx 10% · cost $0.040 · fake-1', 'Edit: ctx 10% · cost $0.040 · fake-1'], ['ctx 10% · cost $0.046 · fake-1']],
      'the page writes the cost on the calls that asked, and the turn\'s whole cost under its reply');
    eq(bedrock.kept.map((k) => [k.costUsd, k.turnCostUsd]), [[0.046, 0.046]], 'the reply kept for the conversation has the cost so far and what the whole turn cost');

    /* The program's answer to get_usage comes before the reply it sends next, in the same read or not: the count is the
       answered call's. */
    const chained = await run('chain', { apiProvider: 'bedrock' }, () => 'allowOnce', false, { FAKE_CHAIN: '1' });
    eq([costs(chained.events), calls(page(chained.events))],
      [[[0.04, false], [0.004, false], [0.006, true]], ['Edit: ctx 10% · cost $0.040 · fake-1', 'Edit: ctx 10% · cost $0.044 · fake-1']],
      'a call answered just before the program sends its next reply takes the count read then, and the next reply\'s call the count once it is answered');

    const claudeAi = await run('claude-ai', { tokenSource: 'claude.ai', subscriptionType: 'max' }, () => 'allowOnce', false);
    eq([claudeAi.atAnswer, claudeAi.written.filter((w) => w.request && w.request.subtype === 'get_usage').length, costs(claudeAi.events)],
      [[[], []], 0, [[0.046, true]]], 'with a claude.ai account no answer asks for the figures, as Claude Code\'s host does not read them for one: the cost comes with the result');
    eq(calls(page(claudeAi.events)), ['Edit: ctx 10% · fake-1', 'Edit: ctx 10% · fake-1'], 'and its calls show no cost while the reply after them is the newest');

    const declined = await run('declined', { apiProvider: 'bedrock' }, () => 'deny', true);
    const after = page(declined.events);
    eq([r6(costs(declined.events).reduce((n, [v]) => n + v, 0)), calls(after)], [0.04, ['Edit: ctx 10% · cost $0.040 · fake-1', 'Edit: ctx 10% · cost $0.040 · fake-1']],
      'a declined call ends the turn at its reply, whose calls show what the turn cost, counted once');
  }
};
