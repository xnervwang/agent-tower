// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Restart Claude (the conversation's restartProgram(), which the Plugins dialog's Restart and the memory notice's
 * Restart Claude call) as Claude Code's panel restarts a session: a turn that runs is stopped as Stop stops it, ending
 * as aborted with no error, and a new program goes on with the same session, which answers the next message. Agent
 * Tower keeps two refusals the panel does not have: while the program runs work in the background, which would end
 * with it (with a turn running too, that is the reason given), and while a message sent to it waits to be taken up,
 * which the old program would leave unanswered. Each refusal leaves the turn running. A program still starting for the
 * message just sent is let start, so that the message is the turn's own, and that turn is then stopped as Stop stops
 * it. Each new program counts once in
 * programRun(), the field a page reads to know its program was started anew. Against the stand-in program of
 * 96b-engine-claude.js.
 */
const fs = require('fs');
const path = require('path');

function setup({ tmp, root }, name, env = {}) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const dir = tmp(`restart-turn-${name}`);
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(dir, 'runs.jsonl');
  const s = { log, lines: [] };
  s.engine = createEngine({ env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: path.join(dir, 'config') }, storageDir: path.join(dir, 'store'),
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log, ...env } }], log: (l) => s.lines.push(l) });
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  s.starts = () => records().filter((x) => Array.isArray(x.args));
  s.received = (text) => records().some((x) => x.received === text);
  return s;
}
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, reject) => { const t = setTimeout(() => reject(new Error(`${what} took over ${ms} ms`)), ms); if (t.unref) t.unref(); })]);
const why = (p) => p.then(() => '', (e) => `${(e && e.code) || ''}: ${(e && e.message) || e}`);
const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta || e.text || '').join('');

module.exports = async (h) => {
  const { eq, wait } = h;
  const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };

  /* ---------- a turn running ---------- */
  {
    const s = setup(h, 'turn');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-turn-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      const runOf = () => (typeof c.programRun === 'function' ? c.programRun() : -1);
      eq(typeof c.programRun === 'function' && c.remoteFields.includes('programRun'), true, 'the conversation counts its programs for the windows (programRun)');
      let asked = null, pidThen = 0, runThen = 0;
      const off = c.on((ev) => {
        if (asked || ev.type !== 'text' || c.status !== 'working') return;
        off();
        pidThen = c.pid();
        runThen = runOf();
        asked = why(c.restartProgram());
      });
      const end = await withTimeout(c.send('slow'), 20000, 'the turn Restart stopped');
      const refused = await withTimeout(asked || Promise.resolve('never asked'), 20000, 'the restart');
      eq([refused, end.reason, 'error' in end], ['', 'aborted', false], 'Restart while a turn runs stops that turn, which ends as aborted with no error, as Stop ends one');
      eq([evs.some((e) => e.type === 'turnEnd' && e.reason === 'error'), c.pid() > 0 && c.pid() !== pidThen, runOf(), s.starts().length],
        [false, true, runThen + 1, 2], 'and a new program is started, counted once');
      eq((s.starts()[1] || { args: [] }).args.includes(c.id), true, 'the new program goes on with the same session');
      const n = evs.length;
      const next = await withTimeout(c.send('after the restart'), 20000, 'the message after the restart');
      eq([next.reason, replyOf(evs.slice(n)).endsWith('echo: after the restart')], ['endTurn', true], 'the new program answers the next message');
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- the program still starting for the message just sent ---------- */
  {
    const s = setup(h, 'starting', { FAKE_SLOW_INIT: '1500' });
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-starting-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      const turn = c.send('slow');
      const starting = await until(() => c.running() && c.status !== 'idle' && s.starts().length === 1 && !s.received('slow'));
      const refused = await why(c.restartProgram());
      const end = await withTimeout(turn, 20000, 'the turn Restart stopped as it started');
      eq([starting, refused, end.reason, 'error' in end, evs.some((e) => e.type === 'turnEnd' && e.reason === 'error'), s.starts().length],
        [true, '', 'aborted', false, false, 2], 'Restart while the program still starts for a message lets it start, then stops that turn as Stop does and starts a new program');
      const n = evs.length;
      const next = await withTimeout(c.send('after the start'), 20000, 'the message after it');
      eq([next.reason, replyOf(evs.slice(n)).endsWith('echo: after the start'), s.starts().length], ['endTurn', true, 2], 'the new program answers the next message');
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- background work, and a turn with it ---------- */
  {
    const s = setup(h, 'bg');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-bg-cwd'), {});
      const evs = [];
      c.on((ev) => { evs.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
      await withTimeout(c.send('fgkeep'), 20000, 'the command left running');
      const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
      const pid = c.pid();
      const idle = await why(c.restartProgram());
      let asked = null;
      const off = c.on((ev) => {
        if (asked || ev.type !== 'text' || c.status !== 'working') return;
        off();
        asked = why(c.restartProgram()).then((w) => ({ w, status: c.status }));
      });
      const turn = c.send('slow');
      const busy = await withTimeout(until(() => asked).then(() => asked), 20000, 'the restart during the turn');
      eq([!!bg, /^busy: /.test(idle), /in the background/.test(idle), /Restart it once that has ended/.test(idle), c.pid() === pid],
        [true, true, true, true, true], 'with a command running in the background, Restart is refused, saying why, and the program goes on');
      eq([/in the background/.test(busy.w), busy.status, c.pid() === pid], [true, 'working', true], 'with a turn running as well, it is refused for the background work and the turn goes on');
      c.abort();
      eq((await withTimeout(turn, 20000, 'the turn stopped after')).reason, 'aborted', 'the turn ends only when stopped');
      await c.stopBackground(bg.id);
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- a message waiting to be taken up ---------- */
  {
    const s = setup(h, 'queued');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-queued-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      let later = null;
      const off = c.on((ev) => { if (!later && ev.type === 'text' && c.status === 'working') { off(); later = c.send('later'); } });
      const turn = c.send('slow');
      await withTimeout(until(() => later && s.received('later')), 20000, 'the message sent during the turn');
      const pid = c.pid();
      const refused = await why(c.restartProgram());
      eq([/^busy: /.test(refused), /messages? you sent/.test(refused), c.status, c.pid() === pid], [true, true, 'working', true],
        'with a message sent during the turn and not taken up yet, Restart is refused, saying why, and the turn goes on');
      c.abort();
      const ends = await withTimeout(Promise.all([turn, later]), 20000, 'the stopped turn and the one after it');
      eq([ends.map((e) => e.reason), replyOf(evs).endsWith('echo: later')], [['aborted', 'endTurn'], true], 'the message is answered by the program it was sent to');
    } finally {
      await s.engine.dispose();
    }
  }
};
