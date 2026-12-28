// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation let go (src/engines/claude/conversation.js dispose()), as a window that reloads or closes
 * lets it go, while its turn waits on a permission prompt: the program takes its input closing as a refusal of the call
 * and the model would go on, so the program is killed once it has refused the call, or after askedStopMs when it does
 * not, as Claude Code's own extension ends its programs when the window closes. A plan's prompt is handled the same
 * way. A program whose question waits is killed at once with its input left open, so that it answers nothing and its
 * transcript keeps the call without a result, as Claude Code's panel leaves it; a turn whose prompt was answered goes
 * on to its end as before. The engine's dispose() waits for such a program to exit, so that its window does not close first. Against a
 * stand-in program with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in: answers every control request; for a message it begins a turn that calls FAKE_TOOL (Bash by default)
   and asks for its permission. Answered, the call runs and the turn ends once the input closes. Unanswered when the
   input closes, it refuses the call as the program does ("Tool permission stream closed"), FAKE_REFUSE_MS after, and,
   FAKE_AFTER_END_MS later, the model goes on and the turn ends; with FAKE_QUIET_AT_END=1 it says nothing and runs on; a
   question it cancels and ends the turn as interrupted. It notes SIGTERM and exits. What it sees goes to FAKE_LOG. */
function askingProgram() {
  const fsx = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const note = (s) => fsx.appendFileSync(process.env.FAKE_LOG, `${s}\n`);
  const out = (m) => { try { process.stdout.write(`${JSON.stringify({ session_id: sid, ...m })}\n`); } catch (_) { /* gone */ } };
  const tool = process.env.FAKE_TOOL || 'Bash';
  const callId = 'toolu_fake_ask_0001';
  const askId = 'req-fake-ask-0001';
  const input = tool === 'Bash' ? { command: 'touch made-up.txt' } : tool === 'ExitPlanMode' ? { plan: 'Add a line to the notes.' }
    : { questions: [{ question: 'Which one?', header: 'Pick', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }], multiSelect: false }] };
  let turn = false;
  let asked = false;
  const reply = (text, code) => {
    out({ type: 'assistant', message: { id: 'msg_fake_ask_2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }] }, parent_tool_use_id: null });
    out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
    note('went on');
    process.exit(code);
  };
  process.on('SIGTERM', () => { note('SIGTERM'); process.exit(143); });
  note(`started ${process.pid}`);
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') {
        note(`request ${m.request && m.request.subtype}`);
        out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
      } else if (m.type === 'control_response' && m.response && m.response.request_id === askId) {
        asked = false;
        note(`answered ${m.response.response && m.response.response.behavior}`);
        out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content: 'made', is_error: false }] }, parent_tool_use_id: null });
      } else if (m.type === 'user') {
        note('message');
        turn = true;
        asked = true;
        out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
        out({ type: 'assistant', message: { id: 'msg_fake_ask_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: callId, name: tool, input }] }, parent_tool_use_id: null });
        out({ type: 'control_request', request_id: askId, request: { subtype: 'can_use_tool', tool_name: tool, input, tool_use_id: callId, ...(tool === 'Bash' ? {} : { requires_user_interaction: true }) } });
      }
    }
  });
  process.stdin.on('end', () => {
    note('end of input');
    if (!turn) { process.exit(0); return; }
    if (!asked) { setTimeout(() => reply('Done.', 0), Number(process.env.FAKE_AFTER_END_MS || 0)); return; }
    if (tool === 'AskUserQuestion') {
      out({ type: 'control_cancel_request', request_id: askId });
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content: 'The user doesn\'t want to proceed with this tool use.', is_error: true }] }, parent_tool_use_id: null });
      out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }, parent_tool_use_id: null });
      note('interrupted itself');
      process.exit(1);
      return;
    }
    if (process.env.FAKE_QUIET_AT_END === '1') { setInterval(() => {}, 1000); return; }
    setTimeout(() => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content: 'Tool permission request failed: AbortError: Tool permission stream closed before response received', is_error: true }] }, parent_tool_use_id: null });
      note('refused');
      setTimeout(() => reply('The command did not run.', 0), Number(process.env.FAKE_AFTER_END_MS || 0));
    }, Number(process.env.FAKE_REFUSE_MS || 0));
  });
}

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const fake = path.join(tmp('reload-ask-fake'), 'asking-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${askingProgram.toString()})();\n`);
  const started = [];
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };

  /* A conversation on the stand-in; `fakeEnv` sets its FAKE_ variables, `askedStopMs` the wait before such a kill. */
  const open = (name, fakeEnv, askedStopMs) => {
    const dir = tmp(`reload-ask-${name}`);
    const cwd = path.join(dir, 'cwd');
    fs.mkdirSync(cwd);
    const logFile = path.join(dir, 'program.log');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const chan = { name: 'Asking', program: process.execPath, args: [fake], env: { FAKE_LOG: logFile, ...fakeEnv } };
    const lines = [];
    const c = createConversation({ ctx: { env, channels: () => [chan], log: (l) => lines.push(l) }, cwd, elsewhere: () => null, ...(askedStopMs ? { askedStopMs } : {}) });
    const said = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
    return { c, lines, said };
  };
  /* Sends a message and resolves once its prompt waits, with { ended, ask }: the promise of the turn's end and the
     prompt's event. */
  const promptWaits = async (c) => {
    let off = null;
    const waits = new Promise((resolve) => { off = c.on((ev) => { if (ev.type === 'permission' || ev.type === 'question') resolve(ev); }); });
    const ended = c.send('Make the file.');
    const ask = await Promise.race([waits, wait(15000).then(() => null)]);
    off();
    if (c.pid()) started.push(c.pid());
    return { ended, ask };
  };
  const exited = (c, ms) => new Promise((resolve) => { const t = setTimeout(() => resolve(false), ms); c.stopped().then(() => { clearTimeout(t); resolve(true); }); });

  try {
    /* ---------- a tool call's permission prompt waits: killed once the program refused the call ---------- */
    {
      const { c, lines, said } = open('permission', { FAKE_AFTER_END_MS: '1500' });
      const { ask } = await promptWaits(c);
      const pid = c.pid();
      c.dispose();
      c.dispose();
      const gone = typeof c.stopping !== 'function' ? 'no stopping()' : await Promise.race([c.stopping().then(() => !alive(pid)), wait(6000).then(() => 'timed out')]);
      eq(gone, true, 'for a conversation let go while a permission prompt waits, stopping() resolves once its program has exited');
      const out = await exited(c, 6000);
      eq([!!ask && ask.type, pid > 0, out, said().includes('refused'), said().includes('SIGTERM'), said().includes('went on')], ['permission', true, true, true, true, false],
        'a conversation let go while a tool call\'s permission prompt waits has its program killed once the program refused the call, before the model goes on, also when dispose() is called again');
      eq([lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; a permission prompt waited, so it is killed once it has refused the call`),
        lines.includes(`claude (pid ${pid}): killed, since it gave the call that waited its result`),
        lines.includes(`claude (pid ${pid}) exited with code 143, stopped by the engine: the conversation was closed`), lines.some((l) => /not killed: it finishes the turn/.test(l))],
      [true, true, true, false], 'the log says the program was stopped for the prompt that waited and killed once it refused the call, not let go to finish the turn');
    }

    /* ---------- the engine's dispose() waits for that program to exit ---------- */
    {
      const dir = tmp('reload-ask-engine');
      const cwd = path.join(dir, 'cwd');
      fs.mkdirSync(cwd);
      const logFile = path.join(dir, 'program.log');
      const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'config') };
      for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
      const chan = { name: 'Asking', program: process.execPath, args: [fake], env: { FAKE_LOG: logFile, FAKE_REFUSE_MS: '400', FAKE_AFTER_END_MS: '1500' } };
      const engine = createEngine({ env, storageDir: path.join(dir, 'store'), channels: () => [chan], log: () => {} });
      const said = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
      const c = await engine.createSession(cwd, {});
      const { ask } = await promptWaits(c);
      const pid = c.pid();
      c.dispose();
      const t0 = Date.now();
      const done = await Promise.race([engine.dispose().then(() => true), wait(8000).then(() => false)]);
      const took = Date.now() - t0;
      eq([!!ask && ask.type, done, took >= 300, alive(pid), said().includes('refused'), said().includes('SIGTERM'), said().includes('went on')],
        ['permission', true, true, false, true, true, false],
        'the engine\'s dispose() resolves only once the program, ended with its permission prompt waiting, has refused the call and exited');
    }

    /* ---------- a plan's prompt waits: ended the same way ---------- */
    {
      const { c, said } = open('plan', { FAKE_TOOL: 'ExitPlanMode', FAKE_AFTER_END_MS: '1500' });
      const { ask } = await promptWaits(c);
      c.dispose();
      const out = await exited(c, 6000);
      eq([!!ask && ask.type, out, said().includes('refused'), said().includes('SIGTERM'), said().includes('went on')], ['permission', true, true, true, false],
        'a conversation let go while the prompt to approve a plan waits has its program killed once the program refused the call');
    }

    /* ---------- a program that does not refuse the call: killed after askedStopMs ---------- */
    {
      const { c, lines, said } = open('quiet', { FAKE_QUIET_AT_END: '1' }, 400);
      await promptWaits(c);
      const pid = c.pid();
      c.dispose();
      const out = await exited(c, 5000);
      eq([out, said().includes('end of input'), said().includes('SIGTERM'),
        lines.includes(`claude (pid ${pid}): killed, since it had not refused the call 0.4 s after its input closed`)],
      [true, true, true, true], 'a program that says nothing of the call once its input closed is killed after askedStopMs');
    }

    /* ---------- a question waits: the program is killed, its input left open ---------- */
    {
      const { c, lines, said } = open('question', { FAKE_TOOL: 'AskUserQuestion' });
      const { ask } = await promptWaits(c);
      const pid = c.pid();
      c.dispose();
      const out = await exited(c, 6000);
      eq([!!ask && ask.type, out, said().includes('end of input'), said().includes('interrupted itself'), said().includes('SIGTERM'),
        lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; a question for the user waited, so it is killed now and the call keeps no result`),
        lines.includes(`claude (pid ${pid}): killed, since a question for the user waited`)],
      ['question', true, false, false, true, true, true], 'a conversation let go while a question waits has its program killed with its input open, so that the call keeps no result, as Claude Code\'s panel leaves it');
    }

    /* ---------- the prompt was answered: the turn goes on to its end ---------- */
    {
      const { c, lines, said } = open('answered', { FAKE_AFTER_END_MS: '600' });
      const { ask, ended } = await promptWaits(c);
      const pid = c.pid();
      c.respondPermission(ask.requestId, 'allowOnce');
      for (let i = 0; i < 100 && !said().some((l) => l.startsWith('answered')); i++) await wait(50);
      c.dispose();
      const out = await exited(c, 6000);
      const end = await Promise.race([ended, wait(2000).then(() => null)]);
      eq([out, said().includes('answered allow'), said().includes('went on'), said().includes('SIGTERM'), lines.some((l) => /killed, since/.test(l)), end && end.reason],
        [true, true, true, false, false, 'endTurn'], 'a conversation let go after its prompt was answered lets the program finish the turn without killing it, as before');
    }
  } finally {
    for (const pid of started) { if (pid && alive(pid)) { bad(`the stand-in program ${pid} was still running at the end of the part`); try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } } }
  }
};
