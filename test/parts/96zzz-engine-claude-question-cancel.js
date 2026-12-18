// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question (AskUserQuestion) the user cancels or declines on its card (src/engines/claude/conversation.js
 * respondQuestion): the program gets the answer Claude Code's own panel gives, a denial with the panel's words,
 * `interrupt: true` and the user's rejection as its classification, and no separate interrupt request is sent; the
 * program decides how the turn then ends, so a program that goes on after the denial ends the turn normally, with no
 * Interrupted row, and one that stops there ends it once as stopped. A page redrawn from the transcript shows the
 * turn's end as it was shown while the conversation ran. The checks run with one question and with two, each cancelled
 * and declined. The program is a stand-in in this process, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'c0ffee00-0000-4000-8000-00000000c6a2';
/* The panel's words for a call the user denied without a reason. */
const PANEL_DENIED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
const STOPPED_MARK = '[Request interrupted by user for tool use]';

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start: api.next(pred) resolves
   with the next message from the conversation that `pred` accepts, api.out(msg) writes a line to the conversation, and
   api.interrupts counts the interrupt requests the conversation sent. A control request the script does not take is
   answered with success. */
function scripted(script) {
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51200;
    const seen = [], waiting = [];
    const api = {
      interrupts: 0,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub === 'interrupt') api.interrupts++;
        if (sub) answer(m.request_id, {});
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-16T12:00:00.000Z'));
  /* What a page drawn from `evs` ends the turn with: the reason on its figures row (the page adds an Interrupted row
     for 'aborted'), the decision on the question's row, and the words of the replies. */
  const drawn = (evs) => {
    const s = page(evs);
    const figures = s.items.filter((it) => it.kind === 'figures');
    const q = s.items.find((it) => it.kind === 'question');
    const replies = s.items.filter((it) => it.kind === 'text' && !it.hidden).map((it) => String(it.text || '').trim()).filter(Boolean);
    return { ends: figures.map((it) => it.reason), question: q ? q.decision : null, replies };
  };

  const one = [{ question: 'Which branch?', header: 'Branch', multiSelect: false, options: [{ label: 'main', description: 'The default one' }, { label: 'release' }] }];
  const two = [...one, { question: 'Which checks?', header: 'Checks', multiSelect: true, options: [{ label: 'lint' }, { label: 'tests' }] }];

  const config = tmp('claude-qc-config');
  const cwd = tmp('claude-qc-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /*
   * One turn whose only call is AskUserQuestion with `questions`, answered with `answer`. After a denial the program
   * either goes on, giving the model's reply and ending the turn normally (`ending` 'goes on'), or stops there as
   * Claude Code does when told to interrupt: the stopped mark and a result whose terminal reason is aborted_tools
   * ('stops'). Its events, what the program was told, the interrupt requests it was sent, and the transcript lines of
   * the turn as the program would keep them.
   */
  const askTurn = async (questions, answer, ending) => {
    let response = null, interrupts = 0;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-c1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-c1', name: 'AskUserQuestion', input: { questions } }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'control_request', request_id: 'cr-c1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 'tu-c1' } });
      const got = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-c1');
      response = got.response.response;
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-c1', content: String(response.message || ''), is_error: true }] }, parent_tool_use_id: null, session_id: SID });
      if (ending === 'stops') {
        api.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: STOPPED_MARK }] }, parent_tool_use_id: null, session_id: SID });
        api.out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      } else {
        api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-c2', role: 'assistant', content: [{ type: 'text', text: 'No answer, so I stopped.' }] }, parent_tool_use_id: null, session_id: SID });
        api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      }
      interrupts = api.interrupts;
    });
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'question') c.respondQuestion(ev.requestId, answer); });
    await withTimeout(c.send('Ask me first.'), 10000, 'the question turn');
    c.dispose();
    return { evs, response, interrupts };
  };

  /* The transcript the program keeps of such a turn, replayed (history.js) as when the conversation is opened again. */
  const replayed = async (questions, message, ending, name) => {
    let at = Date.parse('2026-12-16T10:00:00.000Z');
    let n = 0;
    const rec = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: SID, timestamp: new Date(at += 1000).toISOString(), uuid: `${String(++n).padStart(8, '0')}-7c7c-4d4d-8e8e-${String(n).padStart(12, '0')}`, ...o });
    const lines = [
      rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Ask me first.' }] } }),
      rec({ type: 'assistant', message: { id: 'msg_c1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'tu-c1', name: 'AskUserQuestion', input: { questions } }], stop_reason: 'tool_use' } }),
      rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-c1', content: message, is_error: true }] }, toolUseResult: `Error: ${message}` }),
      ending === 'stops' ? rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: STOPPED_MARK }] } })
        : rec({ type: 'assistant', message: { id: 'msg_c2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'No answer, so I stopped.' }], stop_reason: 'end_turn' } }),
    ];
    const file = path.join(tmp(`claude-qc-replay-${name}`), `${SID}.jsonl`);
    fs.writeFileSync(file, `${lines.join('\n')}\n`);
    return H.historyOf(file);
  };

  const told = { behavior: 'deny', message: PANEL_DENIED, interrupt: true, decisionClassification: 'user_reject' };
  for (const [qname, questions] of [['one question', one], ['two questions', two]]) {
    for (const action of ['cancel', 'decline']) {
      const goes = await askTurn(questions, { action }, 'goes on');
      const stops = await askTurn(questions, { action }, 'stops');
      eq([goes.response, stops.response], [told, told],
        `${qname}, ${action}: the program gets the panel's answer: a denial in the panel's words, an interrupt, and the user's rejection`);
      eq([goes.interrupts, stops.interrupts], [0, 0], `${qname}, ${action}: no separate interrupt request is sent, as the panel sends none`);
      eq([goes.evs.filter((e) => e.type === 'questionSettled').map((e) => e.action), stops.evs.filter((e) => e.type === 'questionSettled').map((e) => e.action)],
        [[action], [action]], `${qname}, ${action}: the question settles as the page answered it`);
      eq(goes.evs.filter((e) => e.type === 'turnEnd').map((e) => e.reason), ['endTurn'],
        `${qname}, ${action}: a program that goes on after the denial ends the turn normally, not as stopped`);
      eq(drawn(goes.evs), { ends: ['endTurn'], question: 'dismissed', replies: ['No answer, so I stopped.'] },
        `${qname}, ${action}: the page then shows the question as dismissed and the reply after it, with no Interrupted row`);
      eq(stops.evs.filter((e) => e.type === 'turnEnd').map((e) => e.reason), ['aborted'],
        `${qname}, ${action}: a program that stops at the denial ends the turn once, as stopped`);
      eq(drawn(stops.evs).ends, ['aborted'], `${qname}, ${action}: the page draws one Interrupted row under that turn`);
      const goesAgain = await replayed(questions, goes.response.message, 'goes on', `${qname.replace(/ /g, '-')}-${action}-goes`);
      const stopsAgain = await replayed(questions, stops.response.message, 'stops', `${qname.replace(/ /g, '-')}-${action}-stops`);
      eq([drawn(goesAgain), drawn(stopsAgain).ends, drawn(stopsAgain).question], [drawn(goes.evs), drawn(stops.evs).ends, 'dismissed'],
        `${qname}, ${action}: the conversation opened again shows the turn's end and the question as the page showed them while it ran`);
    }
  }
};
