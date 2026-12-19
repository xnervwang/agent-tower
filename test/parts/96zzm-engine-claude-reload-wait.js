// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation let go (src/engines/claude/conversation.js dispose()), as a window that reloads or closes
 * lets it go, while something other than its turn's permission prompt waits on the user:
 *   - an MCP server's form (the program's elicitation request) in a turn: the program takes its input closing as the
 *     form cancelled, the call gets its result and the model goes on, so the program is killed once a call has its
 *     result, as for a permission prompt;
 *   - no turn runs, and a background subagent's permission prompt waits: the program refuses the call, the subagent
 *     goes on, and the subagent's end starts a turn of its own, so the program is killed once it has refused the call,
 *     and the engine's dispose() waits for it, which the stop of a program with nothing to do did not;
 *   - Claude Code's own dialogs (auto mode's classifier notice, Session paused): the program ends the turn by itself,
 *     so it is let go to finish as before;
 *   - no turn runs and nothing waits, but a background subagent runs a command it was allowed: the program does not
 *     exit while the command runs, and goes on with it, the subagent's reply and a turn of the main agent for its end,
 *     so it is killed if it has not exited 2 s after its input closed, and the engine's dispose() waits for that. A
 *     window's extension host exits once that dispose() resolves, which a host process here does as well.
 * Against a stand-in program that does what the real one does then, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

/* The stand-in, by FAKE_SCENE: answers every control request; for a message it begins a turn and
     form      calls an MCP tool, whose server asks for a form (elicitation)
     subagent  starts a subagent in the background and ends the turn; FAKE_SUB_MS later the subagent asks for a Bash
               call's permission
     dialog    asks its own dialog (request_user_dialog, FAKE_DIALOG the kind) before a Bash call
     running   as subagent; once the call is allowed, its command runs for FAKE_RUN_MS, then makes the file FAKE_MARK,
               gets its result, and the program goes on as below and exits; its input closing changes none of that. A
               message while the command runs begins a turn that says one line and waits, which an interrupt does not end
   An answer goes on as the real program does. Unanswered when the input closes: the form is cancelled and its call gets
   its result, and the subagent's call is refused ("Tool permission stream closed"), FAKE_REFUSE_MS after; FAKE_AFTER_END_MS
   later the model goes on (the turn ends; for the subagent, its reply and a turn of the main agent for its end) and the
   program exits; a dialog it cancels at once and ends the turn as interrupted. It notes SIGTERM and exits. What it sees
   goes to FAKE_LOG. */
function waitingProgram() {
  const fsx = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const note = (s) => fsx.appendFileSync(process.env.FAKE_LOG, `${s}\n`);
  const out = (m) => { try { process.stdout.write(`${JSON.stringify({ session_id: sid, ...m })}\n`); } catch (_) { /* gone */ } };
  const scene = process.env.FAKE_SCENE || 'form';
  const after = Number(process.env.FAKE_AFTER_END_MS || 0);
  const formCall = 'toolu_fake_form_0001';
  const agentCall = 'toolu_fake_agent_0001';
  const subCall = 'toolu_fake_sub_0001';
  const bashCall = 'toolu_fake_bash_0001';
  const sub = scene === 'subagent' || scene === 'running';
  const waitId = scene === 'form' ? 'req-fake-form-0001' : sub ? 'req-fake-sub-0001' : 'req-fake-dialog-0001';
  let turn = false;
  let waiting = false;
  let running = null;
  /* Its output goes on once no one reads it, as the real program's does. */
  process.stdout.on('error', () => {});
  const result = () => out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
  const goOn = (code) => {
    if (sub) {
      out({ type: 'assistant', message: { id: 'msg_fake_wait_3', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'The command did not run.' }] }, parent_tool_use_id: agentCall });
      out({ type: 'system', subtype: 'task_notification', task_id: 'a0fake0sub0001', tool_use_id: agentCall, status: 'completed' });
      out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
    }
    out({ type: 'assistant', message: { id: 'msg_fake_wait_4', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'It did not go as asked.' }] }, parent_tool_use_id: null });
    result();
    note('went on');
    process.exit(code);
  };
  process.on('SIGTERM', () => { note('SIGTERM'); process.exit(143); });
  note(`started ${process.pid}`);
  const begin = () => {
    turn = true;
    out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
    if (scene === 'form') {
      out({ type: 'assistant', message: { id: 'msg_fake_wait_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: formCall, name: 'mcp__form__ask_color', input: {} }] }, parent_tool_use_id: null });
      waiting = true;
      out({ type: 'control_request', request_id: waitId, request: { subtype: 'elicitation', mcp_server_name: 'form', message: 'Which color do you like best?', mode: 'form',
        requested_schema: { type: 'object', properties: { color: { type: 'string', title: 'Color' } }, required: ['color'] }, property_order: ['color'] } });
    } else if (sub) {
      out({ type: 'assistant', message: { id: 'msg_fake_wait_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: agentCall, name: 'Agent', input: { description: 'Make the file', prompt: 'Make the file.', run_in_background: true } }] }, parent_tool_use_id: null });
      out({ type: 'system', subtype: 'task_started', task_id: 'a0fake0sub0001', tool_use_id: agentCall, description: 'Make the file', is_backgrounded: true, task_type: 'local_agent' });
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: agentCall, content: [{ type: 'text', text: 'Async agent launched successfully.' }] }] }, parent_tool_use_id: null });
      out({ type: 'assistant', message: { id: 'msg_fake_wait_2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'STARTED' }] }, parent_tool_use_id: null });
      result();
      turn = false;
      setTimeout(() => {
        const input = { command: scene === 'running' ? 'sleep 4 && touch made-up.txt' : 'touch made-up.txt' };
        out({ type: 'assistant', message: { id: 'msg_fake_sub_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: subCall, name: 'Bash', input }] }, parent_tool_use_id: agentCall });
        waiting = true;
        out({ type: 'control_request', request_id: waitId, request: { subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: subCall, agent_id: 'a0fake0sub0001' } });
      }, Number(process.env.FAKE_SUB_MS || 100));
    } else {
      const input = { command: 'curl -sS https://example.invalid' };
      out({ type: 'assistant', message: { id: 'msg_fake_wait_1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: bashCall, name: 'Bash', input }] }, parent_tool_use_id: null });
      waiting = true;
      const kind = process.env.FAKE_DIALOG || 'auto_mode_server_fallback';
      const payload = kind === 'refusal_fallback_prompt' ? { originalModel: 'claude-fake-1', fallbackModel: 'claude-fake-0', apiRefusalCategory: 'cyber', retractedMessageUuids: [] }
        : { title: 'A made-up notice.', paragraphs: ['Made-up words.'] };
      out({ type: 'control_request', request_id: waitId, request: { subtype: 'request_user_dialog', dialog_kind: kind, payload, tool_use_id: bashCall } });
    }
  };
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
      } else if (m.type === 'control_response' && m.response && m.response.request_id === waitId) {
        waiting = false;
        const r = m.response.response || {};
        note(`answered ${r.behavior || r.action || ''}`);
        if (scene === 'form') out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: formCall, content: [{ type: 'text', text: `elicitation answered: ${JSON.stringify(r)}` }] }] }, parent_tool_use_id: null });
        else if (scene === 'subagent') out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: subCall, content: 'made', is_error: false }] }, parent_tool_use_id: agentCall });
        else if (scene === 'running') {
          running = setTimeout(() => {
            fsx.writeFileSync(process.env.FAKE_MARK, 'made');
            note('ran');
            out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: subCall, content: 'made', is_error: false }] }, parent_tool_use_id: agentCall });
            goOn(0);
          }, Number(process.env.FAKE_RUN_MS || 0));
        }
      } else if (m.type === 'user' && running) {
        note('message');
        turn = true;
        out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
        out({ type: 'assistant', message: { id: 'msg_fake_wait_5', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Working on it.' }] }, parent_tool_use_id: null });
      } else if (m.type === 'user') {
        note('message');
        begin();
      }
    }
  });
  process.stdin.on('end', () => {
    note('end of input');
    if (running) return;
    if (!waiting) { if (turn || scene === 'subagent') setTimeout(() => goOn(0), after); else process.exit(0); return; }
    if (scene === 'dialog') {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: bashCall, content: 'The user doesn\'t want to proceed with this tool use.', is_error: true }] }, parent_tool_use_id: null });
      out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }, parent_tool_use_id: null });
      note('interrupted itself');
      process.exit(1);
      return;
    }
    setTimeout(() => {
      if (scene === 'form') out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: formCall, content: [{ type: 'text', text: 'elicitation answered: {"action":"cancel"}' }] }] }, parent_tool_use_id: null });
      else out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: subCall, content: 'Tool permission request failed: AbortError: Tool permission stream closed before response received', is_error: true }] }, parent_tool_use_id: agentCall });
      note('refused');
      setTimeout(() => goOn(0), after);
    }, Number(process.env.FAKE_REFUSE_MS || 0));
  });
}

/* A window's extension host, in a process of its own: opens a conversation on the stand-in (scene running) through the
   engine, sends a message, allows the subagent's call once the turn has ended, lets the conversation and then the engine
   go once the command runs, and exits as soon as the engine's dispose() resolves. It prints one line of JSON: the
   program's pid, how long that dispose() took, whether the turn had ended and the program still ran then, and the
   engine's log. The HOST_ variables say where things are. */
function hostProgram() {
  const fsx = require('fs');
  const pathx = require('path');
  const e = process.env;
  const { createEngine } = require(pathx.join(e.HOST_ROOT, 'src', 'engines', 'claude', 'index.js'));
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };
  const said = () => { try { return fsx.readFileSync(e.HOST_LOG, 'utf8').split('\n'); } catch (_) { return []; } };
  (async () => {
    const cwd = pathx.join(e.HOST_DIR, 'cwd');
    fsx.mkdirSync(cwd, { recursive: true });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: pathx.join(e.HOST_DIR, 'config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const chan = { name: 'Waiting', program: process.execPath, args: [e.HOST_FAKE], env: { FAKE_LOG: e.HOST_LOG, FAKE_SCENE: 'running', FAKE_RUN_MS: e.HOST_RUN_MS, FAKE_MARK: e.HOST_MARK } };
    const lines = [];
    const engine = createEngine({ env, storageDir: pathx.join(e.HOST_DIR, 'store'), channels: () => [chan], log: (l) => lines.push(l) });
    const c = await engine.createSession(cwd, {});
    const asked = new Promise((resolve) => c.on((ev) => { if (ev.type === 'permission') resolve(ev); }));
    let ended = false;
    const turn = c.send('Make the file.').then((r) => { ended = !!r; });
    const ev = await Promise.race([asked, pause(15000).then(() => null)]);
    await Promise.race([turn, pause(5000)]);
    if (ev) c.respondPermission(ev.requestId, 'allowOnce');
    for (let i = 0; i < 200 && !said().includes('answered allow'); i++) await pause(25);
    const pid = c.pid();
    c.dispose();
    const t0 = Date.now();
    await engine.dispose();
    const took = Date.now() - t0;
    process.stdout.write(`${JSON.stringify({ pid, took, asked: !!ev, ended, alive: alive(pid), lines })}\n`);
    process.exit(0);
  })().catch((err) => { process.stdout.write(`${JSON.stringify({ error: String(err && err.stack || err) })}\n`); process.exit(1); });
}

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createEngine } = require(path.join(C, 'index.js'));
  const fake = path.join(tmp('reload-wait-fake'), 'waiting-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${waitingProgram.toString()})();\n`);
  const started = [];
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };

  /* An engine whose window draws `dialogs`, on the stand-in with its FAKE_ variables `fakeEnv`. */
  const open = async (name, fakeEnv, dialogs) => {
    const dir = tmp(`reload-wait-${name}`);
    const cwd = path.join(dir, 'cwd');
    fs.mkdirSync(cwd);
    const logFile = path.join(dir, 'program.log');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const chan = { name: 'Waiting', program: process.execPath, args: [fake], env: { FAKE_LOG: logFile, ...fakeEnv } };
    const lines = [];
    const engine = createEngine({ env, storageDir: path.join(dir, 'store'), channels: () => [chan], log: (l) => lines.push(l) });
    if (dialogs) await engine.setUserDialogs(dialogs);
    const c = await engine.createSession(cwd, {});
    const said = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
    return { engine, c, lines, said };
  };
  /* Sends a message and resolves once an event `type` comes, with { ended, ev }. */
  const waitsFor = async (c, type) => {
    let off = null;
    const comes = new Promise((resolve) => { off = c.on((ev) => { if (ev.type === type) resolve(ev); }); });
    const ended = c.send('Make the file.');
    const ev = await Promise.race([comes, wait(15000).then(() => null)]);
    off();
    if (c.pid()) started.push(c.pid());
    return { ended, ev };
  };
  /* Lets the conversation and then the engine go, as the window does; resolves with { done, took, pid }. */
  const letGo = async (engine, c) => {
    const pid = c.pid();
    c.dispose();
    const t0 = Date.now();
    const done = await Promise.race([engine.dispose().then(() => true), wait(8000).then(() => false)]);
    return { done, took: Date.now() - t0, pid };
  };

  try {
    /* ---------- an MCP server's form waits in the turn: killed once the call has its result ---------- */
    {
      const { engine, c, lines, said } = await open('form', { FAKE_SCENE: 'form', FAKE_REFUSE_MS: '300', FAKE_AFTER_END_MS: '1500' }, ['mcp_form']);
      const { ev } = await waitsFor(c, 'dialog');
      const { done, took, pid } = await letGo(engine, c);
      eq([!!ev && ev.kind, done, took >= 250, alive(pid), said().includes('refused'), said().includes('SIGTERM'), said().includes('went on')],
        ['mcpForm', true, true, false, true, true, false],
        'a conversation let go while an MCP server\'s form waits in its turn has its program killed once the call has its result, before the model goes on, and the engine\'s dispose() waits for that');
      eq([lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; an MCP server's form waited, so it is killed once a call it runs has its result`),
        lines.includes(`claude (pid ${pid}): killed, since it gave a call its result`), lines.some((l) => /not killed: it finishes the turn/.test(l))],
      [true, true, false], 'the log says the program was stopped for the form that waited and killed once a call had its result, not let go to finish the turn');
    }

    /* ---------- no turn runs, a background subagent's permission prompt waits: killed once it refused the call ---------- */
    {
      const { engine, c, lines, said } = await open('subagent', { FAKE_SCENE: 'subagent', FAKE_REFUSE_MS: '300', FAKE_AFTER_END_MS: '600' });
      const { ended, ev } = await waitsFor(c, 'permission');
      const end = await Promise.race([ended, wait(3000).then(() => null)]);
      const { done, took, pid } = await letGo(engine, c);
      eq([!!ev && ev.type, end && end.reason, done, took >= 250, alive(pid), said().includes('refused'), said().includes('SIGTERM'), said().includes('went on')],
        ['permission', 'endTurn', true, true, false, true, true, false],
        'a conversation let go with no turn running while a background subagent\'s permission prompt waits has its program killed once it refused the call, before the subagent and a turn of the main agent go on, and the engine\'s dispose() waits for that');
      eq([lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; a permission prompt waited, so it is killed once it has refused the call`),
        lines.includes(`claude (pid ${pid}): killed, since it gave the call that waited its result`)],
      [true, true], 'the log says the program was stopped for the subagent\'s prompt and killed once it refused the call');
    }

    /* ---------- the subagent's prompt was answered and it goes on: ended for its work, not for a prompt ---------- */
    {
      const { engine, c, lines, said } = await open('subagent-answered', { FAKE_SCENE: 'subagent', FAKE_AFTER_END_MS: '300' });
      const { ev } = await waitsFor(c, 'permission');
      const pid = c.pid();
      c.respondPermission(ev.requestId, 'allowOnce');
      for (let i = 0; i < 100 && !said().some((l) => l.startsWith('answered')); i++) await wait(50);
      const { done, took } = await letGo(engine, c);
      eq([said().includes('answered allow'), done, took >= 250, alive(pid), said().includes('went on'), said().includes('SIGTERM'),
        lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; it has a subagent in the background going, so it is killed if it has not exited 2 s after its input closed`),
        lines.some((l) => /a permission prompt waited|form waited/.test(l))],
      [true, true, true, false, true, false, true, false], 'a conversation let go after the subagent\'s prompt was answered ends its program for the subagent that goes on, not as for a prompt that waits; one that exits by itself before the wait is not killed, and the engine\'s dispose() waits for its exit');
    }

    /* ---------- a turn was stopped while a background subagent's command runs: killed 2 s after its input closed ---------- */
    {
      const { engine, c, lines, said } = await open('stopped-running', { FAKE_SCENE: 'running', FAKE_RUN_MS: '6000', FAKE_MARK: path.join(tmp('reload-wait-stopped-mark'), 'made-up.txt') });
      const { ended, ev } = await waitsFor(c, 'permission');
      await Promise.race([ended, wait(3000)]);
      c.respondPermission(ev.requestId, 'allowOnce');
      for (let i = 0; i < 100 && !said().includes('answered allow'); i++) await wait(50);
      let off = null;
      const says = new Promise((resolve) => { off = c.on((e) => { if (e.type === 'text') resolve(); }); });
      const second = c.send('Look at the notes too.');
      await Promise.race([says, wait(5000)]);
      off();
      c.abort();
      const { done, took, pid } = await letGo(engine, c);
      await Promise.race([second, wait(2000)]);
      eq([said().includes('message'), said().includes('request interrupt'), done, took >= 1500, alive(pid), said().includes('SIGTERM'), said().includes('ran'), said().includes('went on'),
        lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; it has a subagent in the background going, so it is killed if it has not exited 2 s after its input closed`)],
      [true, true, true, true, false, true, false, false, true],
      'a conversation let go after its turn was stopped while a background subagent\'s command runs has its program killed when it has not exited 2 s after its input closed, and the engine\'s dispose() waits for that');
    }

    /* ---------- no turn runs, nothing waits, a background subagent's command runs: killed 2 s after its input closed ---------- */
    {
      const dir = tmp('reload-wait-running');
      const host = path.join(dir, 'host.js');
      fs.writeFileSync(host, `'use strict';\n(${hostProgram.toString()})();\n`);
      const logFile = path.join(dir, 'program.log');
      const mark = path.join(dir, 'made-up.txt');
      const said = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
      const env = { ...process.env, HOST_ROOT: root, HOST_FAKE: fake, HOST_DIR: dir, HOST_LOG: logFile, HOST_MARK: mark, HOST_RUN_MS: '4000' };
      const out = await new Promise((resolve) => {
        const p = childProcess.spawn(process.execPath, [host], { env, stdio: ['ignore', 'pipe', 'inherit'] });
        let text = '';
        p.stdout.on('data', (d) => { text += d; });
        const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch (_) { /* gone */ } }, 30000);
        p.on('close', () => { clearTimeout(t); let r = null; try { r = JSON.parse(text.trim().split('\n').pop()); } catch (_) { r = { error: text }; } resolve(r); });
      });
      const pid = out && out.pid;
      if (pid) started.push(pid);
      /* What the program does once the host is gone: it is waited for until it exits, whichever way. */
      for (let i = 0; i < 200 && pid && alive(pid); i++) await wait(50);
      const lines = (out && out.lines) || [];
      eq([!!out && !out.error && out.asked, out && out.ended, out && out.took >= 1500, out && out.alive, alive(pid), said().includes('end of input'),
        said().includes('SIGTERM'), said().includes('ran'), fs.existsSync(mark), said().includes('went on')],
      [true, true, true, false, false, true, true, false, false, false],
      'a conversation let go with no turn running and nothing waiting while a background subagent\'s allowed command runs has its program killed before the command, the subagent\'s reply and a turn of the main agent go on, and the engine\'s dispose() resolves once it is gone, so that a host that exits then leaves nothing running');
      eq([lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; it has a subagent in the background going, so it is killed if it has not exited 2 s after its input closed`),
        lines.includes(`claude (pid ${pid}): killed, since it had not exited 2 s after its input closed`), lines.some((l) => /a permission prompt waited|form waited/.test(l))],
      [true, true, false], 'the log says the program was stopped for the subagent it had going and killed when it had not exited 2 s after its input closed');
    }

    /* ---------- Claude Code's own dialogs: the program ends the turn by itself, not killed ---------- */
    for (const kind of ['auto_mode_server_fallback', 'refusal_fallback_prompt']) {
      const { engine, c, lines, said } = await open(`dialog-${kind}`, { FAKE_SCENE: 'dialog', FAKE_DIALOG: kind }, [kind]);
      const { ev } = await waitsFor(c, 'dialog');
      const { done, pid } = await letGo(engine, c);
      for (let i = 0; i < 100 && alive(pid); i++) await wait(50);
      eq([!!ev, done, alive(pid), said().includes('interrupted itself'), said().includes('SIGTERM'),
        lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; not killed: it finishes the turn it runs, then exits`)],
      [true, true, false, true, false, true], `a conversation let go while Claude Code's own ${kind} dialog waits is let go to finish, which the program ends as interrupted by itself, as before`);
    }
  } finally {
    for (const pid of started) { if (pid && alive(pid)) { bad(`the stand-in program ${pid} was still running at the end of the part`); try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } } }
  }
};
