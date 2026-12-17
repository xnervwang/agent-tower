// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code command running in the foreground has printed so far (src/engines/claude/conversation.js
 * commandOutput), which a chat page shows under the call's card while it runs, as Claude Code's own panel does: the
 * program's get_task_output for the task the call became, named by its task_started. Against a stand-in program whose
 * messages are shaped like those of Claude Code 2.1.347, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: a turn runs one Bash command in the foreground, which becomes task FAKE_TASK; get_task_output for that
 * task answers what it printed, FAKE_PRINTED, and the command ends once that answer is given. A program run with
 * FAKE_NO_OUTPUT does not know the request.
 */
function commandProgram() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  const model = 'claude-fake-9';
  const TASK = process.env.FAKE_TASK;
  let seq = 0;
  let running = null;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const base = () => ({ session_id: sessionId, uuid: `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}` });
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const said = (id, content, stop) => out({ type: 'assistant', message: { model, id, type: 'message', role: 'assistant', content, usage, stop_reason: stop }, parent_tool_use_id: null, ...base() });
  const end = () => {
    if (!running) return;
    const toolId = running;
    running = null;
    out({ type: 'system', subtype: 'task_notification', task_id: TASK, tool_use_id: toolId, status: 'completed', summary: 'done', ...base() });
    out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: process.env.FAKE_PRINTED, is_error: false }] }, parent_tool_use_id: null, ...base() });
    said(`msg_${++seq}`, [{ type: 'text', text: 'it ran' }], 'end_turn');
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage, num_turns: 1, result: '', ...base() });
  };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    const fail = (error) => out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default' }], current_permission_mode: 'default', account: { apiProvider: 'bedrock' },
        claude_code_version: '2.1.347', pid: process.pid });
    } else if (req.subtype === 'get_task_output' && !process.env.FAKE_NO_OUTPUT) {
      if (req.task_id !== TASK || !running) { fail(`No task found with ID: ${req.task_id}`); return; }
      ok({ output: process.env.FAKE_PRINTED, total_bytes: Buffer.byteLength(process.env.FAKE_PRINTED), truncated: false });
      end();
    } else if (req.subtype === 'get_task_output') {
      fail(`Unsupported control request subtype: ${req.subtype}`);
      end();
    } else fail(`Unsupported control request subtype: ${req.subtype}`);
  };
  const turn = (m) => {
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), ...base() });
    out({ type: 'user', message: m.message, parent_tool_use_id: null, ...base(), uuid: m.uuid, isReplay: true });
    running = `toolu_fake_${++seq}`;
    said(`msg_${++seq}`, [{ type: 'tool_use', id: running, name: 'Bash', input: { command: 'seq 3; sleep 40', description: 'Count, then wait' } }], 'tool_use');
    out({ type: 'system', subtype: 'task_started', task_id: TASK, tool_use_id: running, description: 'Count, then wait', is_backgrounded: false, task_type: 'local_bash', ...base() });
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') turn(m);
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const fake = path.join(tmp('command-output-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${commandProgram.toString()})();\n`);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const TASK = 'bfake01';
  const PRINTED = '1\n2\n3\n';

  /* The engine on the stand-in, the conversation's first turn sent; resolves once the call is named a foreground one,
     with its id, the turn's end still to come. */
  const running = async (name, env) => {
    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: tmp(`${name}-config`) }, storageDir: tmp(`${name}-storage`), log: () => {},
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_TASK: TASK, FAKE_PRINTED: PRINTED, ...env } }] });
    const c = await engine.createSession(tmp(`${name}-cwd`), {});
    let named;
    const fg = new Promise((resolve) => { named = resolve; });
    const off = c.on((ev) => { if (ev.type === 'foreground') named(ev.toolId); });
    const turn = c.send('Count');
    const toolId = await withTimeout(fg, 20000, 'the foreground command');
    off();
    return { engine, c, turn, toolId };
  };

  {
    const { engine, c, turn, toolId } = await running('command-output', {});
    try {
      const before = [await c.commandOutput('toolu_never_named'), await c.commandOutput('')];
      const printed = await withTimeout(c.commandOutput(toolId), 10000, 'its output');
      await withTimeout(turn, 20000, 'the turn');
      const after = await withTimeout(c.commandOutput(toolId), 10000, 'its output once it ended');
      eq([before, printed, after], [[null, null], { output: PRINTED, totalBytes: 6, truncated: false }, null],
        'a call running in the foreground says what it printed so far, from the task its task_started named; a call never named, or one that ended, has nothing to say');
    } finally {
      await engine.dispose();
    }
  }
  {
    const { engine, c, turn, toolId } = await running('command-output-old', { FAKE_NO_OUTPUT: '1' });
    try {
      const printed = await withTimeout(c.commandOutput(toolId), 10000, 'its output');
      await withTimeout(turn, 20000, 'the turn');
      eq(printed, null, 'a program that does not know the request answers nothing, and the call runs on as before');
    } finally {
      await engine.dispose();
    }
  }
};
