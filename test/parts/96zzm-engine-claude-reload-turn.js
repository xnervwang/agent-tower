// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation let go while its program runs a turn (src/engines/claude/conversation.js dispose()), as a
 * window that reloads or closes lets it go: the program's input closes and it is not killed, so that it finishes the
 * turn; an idle program, one whose turn was stopped, and one stop() ends are killed after the exit wait as before.
 * Against a stand-in program with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in: answers every control request (interrupt too, without stopping its turn) and begins a turn for a
   message that it ends only once its input closes, FAKE_AFTER_END_MS later; with FAKE_LINGER=1 an idle one does not
   exit when its input closes. What it sees goes to FAKE_LOG. */
function holdingProgram() {
  const fsx = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const note = (s) => fsx.appendFileSync(process.env.FAKE_LOG, `${s}\n`);
  const out = (m) => { try { process.stdout.write(`${JSON.stringify({ session_id: sid, ...m })}\n`); } catch (_) { /* gone */ } };
  let turn = false;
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
      } else if (m.type === 'user') {
        note('message');
        turn = true;
        out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
        out({ type: 'assistant', message: { id: 'msg_fake_h1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Working on it.' }] }, parent_tool_use_id: null });
      }
    }
  });
  process.stdin.on('end', () => {
    note('end of input');
    if (turn) {
      setTimeout(() => {
        out({ type: 'assistant', message: { id: 'msg_fake_h2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }] }, parent_tool_use_id: null });
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
        note('finished');
        process.exit(0);
      }, Number(process.env.FAKE_AFTER_END_MS || 0));
    } else if (process.env.FAKE_LINGER === '1') setInterval(() => {}, 1000);
    else process.exit(0);
  });
}

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const fake = path.join(tmp('reload-turn-fake'), 'holding-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${holdingProgram.toString()})();\n`);
  const started = [];
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };

  /* A conversation on the stand-in; `fake` sets its FAKE_ variables, `exitWaitMs` the exit wait. */
  const open = (name, fakeEnv, exitWaitMs) => {
    const dir = tmp(`reload-turn-${name}`);
    const cwd = path.join(dir, 'cwd');
    fs.mkdirSync(cwd);
    const logFile = path.join(dir, 'program.log');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'config') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const chan = { name: 'Holding', program: process.execPath, args: [fake], env: { FAKE_LOG: logFile, ...fakeEnv } };
    const lines = [];
    const c = createConversation({ ctx: { env, channels: () => [chan], log: (l) => lines.push(l) }, cwd, elsewhere: () => null, ...(exitWaitMs ? { exitWaitMs } : {}) });
    const said = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
    return { c, lines, said };
  };
  /* Sends a message and resolves once its turn runs (the stand-in's first reply), with { ended }, the promise of the
     turn's end: returned bare, the async function would wait for that end. */
  const turnRuns = async (c) => {
    let off = null;
    const running = new Promise((resolve) => { off = c.on((ev) => { if (ev.type === 'text') resolve(); }); });
    const ended = c.send('Write the report.');
    await Promise.race([running, wait(15000)]);
    off();
    if (c.pid()) started.push(c.pid());
    return { ended };
  };
  const exited = (c, ms) => new Promise((resolve) => { const t = setTimeout(() => resolve(false), ms); c.stopped().then(() => { clearTimeout(t); resolve(true); }); });
  const settled = (p, ms) => Promise.race([p, wait(ms).then(() => null)]);

  try {
    /* ---------- a turn that runs: its input closes and it finishes, with the engine's own 3 s exit wait ---------- */
    {
      const { c, lines, said } = open('running', { FAKE_AFTER_END_MS: '4500' });
      const { ended } = await turnRuns(c);
      const pid = c.pid();
      c.dispose();
      /* The engine disposes its conversations again as the window goes. */
      c.dispose();
      await wait(3600);
      eq([pid > 0, alive(pid), c.running(), said().includes('end of input'), lines.some((l) => /killed, since/.test(l))], [true, true, true, true, false],
        'a conversation let go while its turn runs closes the program\'s input and has not killed it once the 3 s exit wait is over, a second dispose() included');
      const out = await exited(c, 8000);
      const end = await settled(ended, 2000);
      eq([out, said().includes('finished'), lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed; not killed: it finishes the turn it runs, then exits`),
        lines.includes(`claude (pid ${pid}) exited with code 0, stopped by the engine: the conversation was closed`), lines.some((l) => /killed, since/.test(l)), end && end.reason],
      [true, true, true, true, false, 'endTurn'],
      'the program finishes that turn and exits by itself: the log says it was let go to finish, its exit is code 0, and the message\'s send() resolves with the turn\'s end');
    }

    /* ---------- an idle program: killed after the exit wait, as before ---------- */
    {
      const { c, lines, said } = open('idle', { FAKE_LINGER: '1' }, 400);
      await c.start();
      const pid = c.pid();
      started.push(pid);
      c.dispose();
      const out = await exited(c, 5000);
      eq([out, said().includes('end of input'), lines.includes(`claude (pid ${pid}): the engine stops it: the conversation was closed`),
        lines.includes(`claude (pid ${pid}): killed, since it had not exited 0.4 s after its input closed`), lines.some((l) => l === `claude (pid ${pid}) exited on SIGTERM, stopped by the engine: the conversation was closed`)],
      [true, true, true, true, true], 'an idle conversation let go has its program\'s input closed and the program killed when it has not exited after the exit wait');
    }

    /* ---------- a turn stopped (abort()) before the conversation is let go: killed after the exit wait, as before ---------- */
    {
      const { c, lines, said } = open('aborted', { FAKE_AFTER_END_MS: '30000' }, 400);
      const { ended } = await turnRuns(c);
      const pid = c.pid();
      c.abort();
      c.dispose();
      const out = await exited(c, 5000);
      const end = await settled(ended, 2000);
      eq([out, said().includes('request interrupt'), said().includes('end of input'), said().includes('finished'),
        lines.includes(`claude (pid ${pid}): killed, since it had not exited 0.4 s after its input closed`), end && end.reason],
      [true, true, true, false, true, 'aborted'], 'a conversation let go after its turn was stopped has the program killed when it has not exited after the exit wait, and the turn ends as stopped');
    }

    /* ---------- stop() while a turn runs: killed after the exit wait, as before ---------- */
    {
      const { c, lines } = open('stopped', { FAKE_AFTER_END_MS: '30000' }, 400);
      const { ended } = await turnRuns(c);
      const pid = c.pid();
      c.stop('a check asked for it');
      const out = await exited(c, 5000);
      const end = await settled(ended, 2000);
      c.dispose();
      eq([out, lines.includes(`claude (pid ${pid}): the engine stops it: a check asked for it`), lines.includes(`claude (pid ${pid}): killed, since it had not exited 0.4 s after its input closed`),
        end && end.reason], [true, true, true, 'error'], 'stop() while a turn runs kills the program when it has not exited after the exit wait');
    }
  } finally {
    for (const pid of started) { if (pid && alive(pid)) { bad(`the stand-in program ${pid} was still running at the end of the part`); try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } } }
  }
};
