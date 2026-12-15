// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation that no window shows and that has nothing to do stops its program after a while
 * (conversation.js setShown, IDLE_STOP_MS; here the engine's idleStopMs makes it short), and its list row says whether
 * its program runs (`live`). A turn that runs, a prompt that waits, work left running and a window that shows it keep
 * the program going; once stopped, the next message resumes the conversation in a program started anew. dispose()
 * logs the reason it is given. Against the stand-in program of 96b-engine-claude.js.
 */
const fs = require('fs');
const path = require('path');

const IDLE = 2000;

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('claude-idle-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const startsLog = path.join(tmp('claude-idle-log'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: startsLog, FAKE_CHANNEL: 'Fake' } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('claude-idle-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('claude-idle-cwd');
  const logs = [];
  const engine = createEngine({ env, storageDir: tmp('claude-idle-store'), channels: () => [chan], log: (l) => logs.push(l), idleStopMs: IDLE });
  const starts = () => (fs.existsSync(startsLog) ? fs.readFileSync(startsLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.args) : []);
  const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const rowOf = async (id) => (await engine.listSessions({ folders: [cwd] })).find((r) => r.id === id) || null;
  const stopLine = (pid) => logs.find((l) => l.startsWith(`claude (pid ${pid}): the engine stops it:`)) || '';
  const IDLE_WORDS = /: the engine stops it: no window showed it for \d+ (s|min) and it had nothing to do$/;
  const changes = [];
  const sub = engine.onDidChangeSessions((x) => changes.push(x.sessionId || ''));
  /* What the conversation host does on each change of state (src/agent-host/host.js noteState). */
  const shown = (c, on) => { if (typeof c.setShown === 'function') c.setShown(on); };
  const made = [];
  const open = async () => { const c = await engine.createSession(cwd, {}); made.push(c); return c; };
  /* The stand-in keeps no transcript; one is written as Claude Code's would be, so that the conversation is listed
     whether its program runs or not. */
  const proj = path.join(env.CLAUDE_CONFIG_DIR, 'projects', require(path.join(root, 'src', 'engines', 'claude', 'sessions.js')).projectName(cwd));
  const transcribe = (sid) => {
    fs.mkdirSync(proj, { recursive: true });
    const u = (n) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
    fs.writeFileSync(path.join(proj, `${sid}.jsonl`), [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, uuid: u(1), parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: sid }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'echo: hello' }] }, uuid: u(2), parentUuid: u(1), timestamp: new Date().toISOString(), cwd, sessionId: sid }),
    ].join('\n') + '\n');
  };

  try {
    eq(typeof (await open()).setShown, 'function', 'a Claude Code conversation hears from the conversation host whether a window shows it (setShown)');

    /* Idle with no window: stopped after the idle time, said as such; the row loses `live`; the next message resumes. */
    {
      const c = await open();
      const end = await withTimeout(c.send('hello'), 20000, 'the first turn');
      transcribe(c.id);
      const pid = c.pid();
      const before = await rowOf(c.id);
      shown(c, false);
      const n = changes.length;
      const hidden = Date.now();
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      const took = Date.now() - hidden;
      const after = await rowOf(c.id);
      eq([end.reason, !!pid, before && before.live, !!stopped, took >= IDLE - 50, IDLE_WORDS.test(stopLine(pid)), c.running(), after ? after.live : 'no row',
        changes.slice(n).includes(c.id)],
      ['endTurn', true, true, true, true, true, false, undefined, true],
      'with no window and nothing to do, the program stops once the idle time is over, its log line says why, the row is no longer live, and the list hears of it');
      const was = starts().length;
      const again = await withTimeout(c.send('again'), 20000, 'the turn after the idle stop');
      const s = starts().slice(was).pop() || { args: [] };
      const row = await rowOf(c.id);
      eq([again.reason, s.args[s.args.indexOf('--resume') + 1] === c.id, c.running(), row && row.live],
        ['endTurn', true, true, true],
        'the next message resumes the conversation in a program started anew (--resume), and its row is live again');
      shown(c, true);
    }

    /* A window that shows it before the time is over keeps the program; hidden again, the time starts over. */
    {
      const c = await open();
      await withTimeout(c.send('hello'), 20000, 'the turn before the window comes back');
      const pid = c.pid();
      shown(c, false);
      await wait(Math.round(IDLE / 4));
      shown(c, true);
      await wait(IDLE + 600);
      const kept = alive(pid) && c.running();
      shown(c, false);
      const hidden = Date.now();
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      eq([kept, !!stopped, Date.now() - hidden >= IDLE - 50], [true, true, true],
        'a window attached before the idle time is over keeps the program; once none is again, the time counts from then');
    }

    /* Never told (as in a window rather than the conversation host): not stopped. */
    {
      const c = await open();
      await withTimeout(c.send('hello'), 20000, 'the turn of a conversation never told');
      const pid = c.pid();
      await wait(IDLE + 600);
      eq([alive(pid), c.running()], [true, true], 'a conversation never told whether a window shows it is taken as shown: its idle program is not stopped');
      shown(c, true);
    }

    /* A turn that runs with no window is not stopped; the idle time counts from its end. */
    {
      const c = await open();
      const turn = c.send('pause long');
      await until(() => c.status === 'working' && c.pid(), 10000);
      const pid = c.pid();
      shown(c, false);
      const end = await withTimeout(turn, 20000, 'the long turn');
      const ended = Date.now();
      const through = alive(pid);
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      eq([end.reason, through, !!stopped, Date.now() - ended >= IDLE - 50], ['endTurn', true, true, true],
        'a turn that runs when no window shows the conversation goes on to its end, and the idle time counts from there');
    }

    /* A prompt that waits with no window keeps the program. */
    {
      const c = await open();
      const evs = [];
      c.on((ev) => evs.push(ev));
      const turn = c.send('tool: echo hi');
      const ask = await until(() => evs.find((e) => e.type === 'permission'), 10000);
      const pid = c.pid();
      shown(c, false);
      await wait(IDLE + 600);
      const kept = alive(pid);
      if (ask) c.respondPermission(ask.requestId, 'allowOnce');
      const end = await withTimeout(turn, 20000, 'the turn that waited for a permission');
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      eq([!!ask, kept, end.reason, !!stopped], [true, true, 'endTurn', true],
        'a permission prompt that waits with no window keeps the program; once answered and the turn over, it stops after the idle time');
    }

    /* Work left running (a command moved to the background) keeps the program until it ends. */
    {
      const c = await open();
      const evs = [];
      c.on((ev) => evs.push(ev));
      const turn = c.send('fgkeep');
      const fg = await until(() => evs.find((e) => e.type === 'foreground'), 10000);
      const moved = fg ? await c.runInBackground(fg.toolId) : 'no foreground call';
      await withTimeout(turn, 20000, 'the turn that left a command running');
      const left = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'), 10000);
      const pending = await until(() => { const p = evs.filter((e) => e.type === 'pending').pop(); return p && p.items.length ? p : null; }, 5000);
      const pid = c.pid();
      shown(c, false);
      await wait(IDLE + 600);
      const kept = alive(pid);
      const stop = left ? await c.stopBackground(left.id) : null;
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      eq([moved, !!pending, kept, !!stop && stop.ok, !!stopped], ['moved', true, true, true, true],
        'what the conversation left running keeps its program while no window shows it; once that has ended, the program stops after the idle time');
    }

    /* A message sent with no window, before the time is over, keeps the program: the time counts from its turn's end. */
    {
      const c = await open();
      await withTimeout(c.send('hello'), 20000, 'the turn before');
      const pid = c.pid();
      shown(c, false);
      await wait(Math.round(IDLE / 4));
      const was = starts().length;
      const end = await withTimeout(c.send('from another conversation'), 20000, 'the turn of a message with no window');
      const ended = Date.now();
      const same = alive(pid) && c.pid() === pid && starts().length === was;
      const stopped = await until(() => !alive(pid), IDLE + 8000);
      eq([end.reason, same, !!stopped, Date.now() - ended >= IDLE - 50], ['endTurn', true, true, true],
        'a message that comes with no window before the idle time is over goes to the same program, and the time counts again from its turn\'s end');
    }

    /* dispose() logs the reason the conversation host gives, else that the conversation was closed. */
    {
      const c = await open();
      await withTimeout(c.send('hello'), 20000, 'the turn before the host lets it go');
      const pid = c.pid();
      c.dispose({ why: 'the conversation host stopped' });
      /* As the engine's own dispose() does next, for every conversation open in it. */
      c.dispose();
      const c2 = await open();
      await withTimeout(c2.send('hello'), 20000, 'the turn before a tab lets it go');
      const pid2 = c2.pid();
      c2.dispose();
      await until(() => !alive(pid) && !alive(pid2), 8000);
      const stopLines = (p) => logs.filter((l) => l.startsWith(`claude (pid ${p}): the engine stops it:`) || l.startsWith(`claude (pid ${p}) exited`));
      eq([stopLines(pid), stopLine(pid2)],
        [[`claude (pid ${pid}): the engine stops it: the conversation host stopped`, `claude (pid ${pid}) exited with code 0, stopped by the engine: the conversation host stopped`],
          `claude (pid ${pid2}): the engine stops it: the conversation was closed`],
        'dispose({ why }) logs the reason it is given, and a second dispose() while its program stops logs nothing more; dispose() with none says the conversation was closed');
    }
  } catch (e) {
    bad(`a Claude Code conversation that no window shows: ${(e && e.stack) || e}; log: ${logs.slice(-8).join(' | ').slice(0, 1500)}`);
  } finally {
    sub.dispose();
    for (const c of made) { try { shown(c, true); } catch (_) { /* gone */ } }
    await engine.dispose();
  }
};
