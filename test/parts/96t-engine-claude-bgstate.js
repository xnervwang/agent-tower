// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's turn and status while a subagent it runs in the background goes on after the turn that
 * started it (src/engines/claude/conversation.js). The subagent's messages come after its turn's result, as Claude Code
 * 2.1.346 sends them, from a stand-in program that plays a script, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in program: answers every control request, and plays the script in FAKE_SCRIPT (a JSON array) when the first
   message comes. A step is { msg } (written as it is, "$UUID" standing for the message's uuid and "$SID" for the
   session), { wait } (milliseconds) or { ask } (a control request whose answer it waits for). */
function scriptProgram() {
  const fs = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const script = JSON.parse(fs.readFileSync(process.env.FAKE_SCRIPT, 'utf8'));
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const answers = new Map();
  let seq = 0, played = false, buf = '';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fill = (v, uuid) => JSON.parse(JSON.stringify(v).split('$UUID').join(uuid).split('$SID').join(sid));
  async function play(uuid) {
    for (const step of script) {
      if (step.wait) await sleep(step.wait);
      else if (step.ask) {
        const rid = `ask_${++seq}`;
        const answered = new Promise((r) => answers.set(rid, r));
        out({ type: 'control_request', request_id: rid, request: fill(step.ask, uuid) });
        await answered;
      } else out({ session_id: sid, ...fill(step.msg, uuid) });
    }
  }
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
      else if (m.type === 'control_response') { const r = answers.get(m.response && m.response.request_id); if (r) r(m.response); }
      else if (m.type === 'user' && !played) { played = true; play(m.uuid); }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const until = async (f, ms = 15000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const fakeDir = tmp('bgstate-fake');
  const fake = path.join(fakeDir, 'script-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${scriptProgram.toString()})();\n`);
  const write = (file, v) => { fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 2)); return file; };
  const convs = [];

  /* A conversation on the stand-in program playing `script`; its events, and the status it had at each. */
  const scripted = (name, script) => {
    const config = tmp(`bgstate-config-${name}`);
    const cwd = tmp(`bgstate-cwd-${name}`);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const file = write(path.join(fakeDir, `${name}.json`), script);
    const chan = { name: 'Script', program: process.execPath, args: [fake], env: { FAKE_SCRIPT: file } };
    const c = createConversation({ ctx: { env, channels: () => [chan] }, cwd, elsewhere: () => null });
    convs.push(c);
    const seen = [];
    c.on((ev) => seen.push({ ev, status: c.status }));
    return { c, seen };
  };

  /* What Claude Code 2.1.346 sends for an Agent call run in the background: the turn's result comes once the call has
     answered "Async agent launched", and the subagent's own messages, which carry the call's id, come after it. */
  const AGENT = 'toolu_fake_agent_1';
  const launch = [
    { msg: { type: 'system', subtype: 'init', cwd: '.', tools: ['Agent', 'Bash'], model: 'claude-fake-1', permissionMode: 'default' } },
    { msg: { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Start it in the background.' }] }, parent_tool_use_id: null, uuid: '$UUID', isReplay: true } },
    { msg: { type: 'assistant', message: { id: 'msg_fake_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: AGENT, name: 'Agent',
      input: { description: 'Sleep then report', prompt: 'Sleep, then report.', run_in_background: true } }] }, parent_tool_use_id: null } },
    { msg: { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'task_fake_1', task_type: 'local_agent', description: 'Sleep then report' }] } },
    { msg: { type: 'system', subtype: 'task_started', task_id: 'task_fake_1', tool_use_id: AGENT, is_backgrounded: true, task_type: 'local_agent', description: 'Sleep then report' } },
    { msg: { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: AGENT, content: [{ type: 'text', text: 'Async agent launched successfully.' }] }] },
      parent_tool_use_id: null, tool_use_result: { isAsync: true, status: 'async_launched' } } },
    { msg: { type: 'assistant', message: { id: 'msg_fake_2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'STARTED' }] }, parent_tool_use_id: null } },
    { msg: { type: 'result', subtype: 'success', is_error: false, num_turns: 2, stop_reason: 'end_turn', total_cost_usd: 0.05, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: {} } },
  ];
  const subagentSteps = [
    { msg: { type: 'assistant', message: { id: 'msg_fake_s1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_sub_1', name: 'Bash', input: { command: 'sleep 1' } }] }, parent_tool_use_id: AGENT } },
    { msg: { type: 'system', subtype: 'task_progress', task_id: 'task_fake_1', tool_use_id: AGENT, description: 'Sleep then report' } },
    { msg: { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_sub_1', content: 'done' }] }, parent_tool_use_id: AGENT } },
    { msg: { type: 'assistant', message: { id: 'msg_fake_s2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'thinking', thinking: 'It ran.' }, { type: 'text', text: 'SUB-DONE' }] }, parent_tool_use_id: AGENT } },
  ];
  const handBack = [
    { msg: { type: 'system', subtype: 'task_notification', task_id: 'task_fake_1', tool_use_id: AGENT, status: 'completed', summary: 'This agent\'s report was delivered to you as a message.' } },
    { msg: { type: 'system', subtype: 'background_tasks_changed', tasks: [] } },
    { msg: { type: 'system', subtype: 'init', cwd: '.', tools: ['Agent', 'Bash'], model: 'claude-fake-1', permissionMode: 'default' } },
    { msg: { type: 'user', message: { role: 'user', content: '[Subagent hand-back] SUB-DONE' }, parent_tool_use_id: null, isReplay: true, isSynthetic: true,
      origin: { kind: 'peer', handback: true, senderTaskId: 'task_fake_1', handbackReportText: 'SUB-DONE' } } },
    { msg: { type: 'assistant', message: { id: 'msg_fake_3', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'The subagent reported SUB-DONE.' }] }, parent_tool_use_id: null } },
    { msg: { type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.08, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: {} } },
  ];
  const kinds = (list) => list.map((x) => x.ev.type);

  try {
    /* ---------- a subagent in the background after its turn's result ---------- */
    {
      const { c, seen } = scripted('agent', [...launch, { wait: 300 }, ...subagentSteps, { wait: 300 }, ...handBack]);
      const done = c.send('Start it in the background.');
      const ends = () => seen.filter((x) => x.ev.type === 'turnEnd');
      await until(() => ends().length >= 2);
      await done;
      const firstEnd = seen.findIndex((x) => x.ev.type === 'turnEnd');
      const starts = seen.filter((x) => x.ev.type === 'turnStart');
      const between = seen.slice(firstEnd + 1, seen.indexOf(starts[1]));
      const lastStep = seen.map((x) => x.ev.type === 'subagent' && !!x.ev.event).lastIndexOf(true);
      eq([starts.length, ends().length, ends().map((x) => x.ev.turnId), starts[1].ev.origin, lastStep < seen.indexOf(starts[1])],
        [2, 2, starts.map((x) => x.ev.turnId), 'subagent-report', true],
        'a background subagent\'s messages after its turn\'s result begin no turn: there are the user\'s turn and the turn of its report, each ended');
      const sub = between.filter((x) => x.ev.type === 'subagent');
      eq([sub.map((x) => x.ev.event && x.ev.event.type).filter(Boolean), sub.every((x) => x.ev.childId === AGENT), [...new Set(between.map((x) => x.status))]],
        [['toolCall', 'toolResult', 'reasoning', 'text'], true, ['idle']],
        'its steps come as events of its subagent while the conversation is idle');
      eq([starts[1].ev.unsolicited, starts[1].ev.origin], [true, 'subagent-report'], 'its report begins a turn of the program\'s own, as before');
      const costs = seen.filter((x) => x.ev.type === 'usage' && typeof x.ev.costUsd === 'number').map((x) => Number(x.ev.costUsd.toFixed(4)));
      eq([costs, c.status], [[0.05, 0.03], 'idle'], 'the turns\' costs are as the program counts them, and the conversation is idle at the end');
      const pend = seen.filter((x) => x.ev.type === 'pending').map((x) => x.ev.items.map((i) => `${i.kind}:${i.label}`));
      eq([pend.some((p) => p.includes('subagent:Sleep then report')), pend[pend.length - 1]], [true, []],
        'meanwhile the subagent is work left running, and nothing is left once it has handed back');
    }

    /* ---------- a permission the background subagent asks while no turn runs ---------- */
    {
      const { c, seen } = scripted('ask', [...launch, { wait: 200 },
        { ask: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' }, tool_use_id: 'toolu_fake_sub_2', agent_id: 'task_fake_1' } },
        { wait: 200 }, ...subagentSteps, { wait: 200 }, ...handBack]);
      const statuses = [];
      c.on((ev) => {
        if (ev.type !== 'permission') return;
        statuses.push(c.status);
        setTimeout(() => { c.respondPermission(ev.requestId, 'allowOnce'); statuses.push(c.status); }, 50);
      });
      const done = c.send('Start it in the background.');
      await until(() => seen.filter((x) => x.ev.type === 'turnEnd').length >= 2);
      await done;
      eq([statuses, seen.filter((x) => x.ev.type === 'turnStart').length], [['waiting', 'idle'], 2],
        'a permission the subagent asks after its turn makes the conversation wait, and once answered it is idle again, not at work');
    }

  } finally {
    for (const c of convs) { try { c.dispose(); } catch (_) { /* gone */ } }
  }
};
