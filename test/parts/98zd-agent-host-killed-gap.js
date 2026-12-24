// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host killed in the middle of a turn, as in a crash, in the two cases the window cannot count on the
 * next host at once. Real hosts, each a process of its own (src/agent-host/main.js), running the OpenCode module on
 * test/fake-opencode.js through runners, and one window through remote.js, each case with its own set of folders:
 *
 *   - no host starts for a while (the window's start() starts none): when the window sends a message whose turn waits
 *     on a permission request, the send settles as sent, since the host had said its conversation took it, and does not
 *     wait for a host that is not coming; the program goes on in its runner with no host; once start() starts hosts
 *     again, the window starts the next one by itself when it connects again (every reconnectMs); the window, reading
 *     the conversation as a page does when it is looked at again, has the request open with its id; allowing it ends
 *     the turn, and the same OpenCode program had the prompt once and the permission answer once;
 *   - its program is killed with the host: the next host, started by the window, gives the window the conversation with
 *     nothing left waiting on the request that died with the program, and the conversation answers its next message;
 *     the prompt of the turn that was cut off is not given to the next program;
 *   - the same, with the host killed the moment the window has the request: OpenCode gives the tool call and its
 *     permission request in one write, which the host reads as one piece, and the window reaches the hosts through a
 *     stand-in entry that kills the host as it passes that request on, so that nothing the host wrote after it reaches
 *     the window. The window has heard by then that the conversation took its message, and the next host does not
 *     give that message to its program.
 *
 * The kill comes once the window has the permission request, start() starts the next host only once the check sets
 * `starting` again, and each wait is a bounded poll of a condition the hosts and the window reach on their own.
 */
const cp = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

module.exports = async ({ ok, eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the killed-host checks use real hosts and runners, which run on Linux and macOS here'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, socketAt } = H('dirs.js');
  const remote = H('remote.js');
  /* Polls f until it gives a truthy value, or gives its last value after `ms`; even on a busy machine the bound only
     ends a run that hangs. */
  const until = async (f, ms = 30000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

  /* One case's folders, stand-in OpenCode, window and hosts. While `starting` is false, the window's start() starts no
     host. With `cut`, the window reaches the hosts through an entry of its own that passes on what a host writes line
     by line; at the first event of a permission request it passes that line on, kills the host that holds the lock
     (`cutHost`) and closes the window's end, dropping the rest. */
  const setup = (name, connectMs, { cut = false } = {}) => {
    const rb = tmp(name);
    const rd = dirs(path.join(rb, 'agent-tower'));
    const chatHome = path.join(rb, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    const agentLog = path.join(rb, 'agent.log');
    const agentSessions = path.join(rb, 'sessions.json');
    const exe = path.join(rb, 'opencode');
    /* An empty module per case that each stand-in loads, so that its command line names only this case. */
    const mark = path.join(rb, 'this-run.js');
    fs.writeFileSync(mark, '');
    fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" --require "${mark}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
    const env = { ...process.env, FAKE_OPENCODE_LOG: agentLog, FAKE_OPENCODE_SESSIONS: agentSessions };
    delete env.AGENT_TOWER_CHAT_TEST_BACKEND;
    const s = { rd, chatHome, agentLog, started: [], startCalls: 0, starting: true, resets: [], seen: [] };
    s.start = () => {
      s.startCalls += 1;
      if (!s.starting) return;
      const c = cp.spawn(process.execPath, [path.join(root, 'src', 'agent-host', 'main.js'), '--home', rd.base], { detached: true, stdio: 'ignore', env, cwd: rb });
      c.unref();
      s.started.push(c.pid);
    };
    /* The pid of the host that holds the lock if this case started it, else 0. */
    s.holder = () => { try { const pid = JSON.parse(fs.readFileSync(path.join(rd.lock, 'instance.json'), 'utf8')).pid; return s.started.includes(pid) && alive(pid) ? pid : 0; } catch (_) { return 0; } };
    s.agents = () => String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n')
      .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-opencode.js acp') && m[2].includes(mark)).map((m) => Number(m[1]));
    /* What OpenCode read: its prompts' texts and the answers to its permission requests. */
    s.read = () => { let lines = []; try { lines = fs.readFileSync(agentLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { /* none yet */ } return lines; };
    s.prompts = () => s.read().filter((m) => m.method === 'session/prompt').map((m) => ((m.params && m.params.prompt) || []).map((x) => x.text || '').join(''));
    s.answers = () => s.read().filter((m) => m.result && m.result.outcome);
    let wd = rd;
    s.ready = Promise.resolve();
    if (cut) {
      s.cutHost = 0;
      const links = new Set();
      s.entry = net.createServer((win) => {
        const host = net.connect(rd.socket);
        links.add(win);
        links.add(host);
        const drop = () => { win.destroy(); host.destroy(); };
        win.on('error', drop);
        host.on('error', drop);
        win.on('close', () => { links.delete(win); host.destroy(); });
        host.on('close', () => { links.delete(host); win.end(); });
        win.pipe(host);
        let part = '';
        host.setEncoding('utf8');
        host.on('data', (chunk) => {
          part += chunk;
          for (let i = part.indexOf('\n'); i >= 0; i = part.indexOf('\n')) {
            const line = part.slice(0, i + 1);
            part = part.slice(i + 1);
            let m = null;
            try { m = JSON.parse(line); } catch (_) { /* not a message */ }
            if (!s.cutHost && m && m.method === 'event' && m.params && m.params.ev && m.params.ev.type === 'permission') {
              s.cutHost = s.holder();
              if (s.cutHost) process.kill(s.cutHost, 'SIGKILL');
              host.destroy();
              win.end(line);
              return;
            }
            win.write(line);
          }
        });
      });
      s.closeEntry = () => { for (const x of links) x.destroy(); return new Promise((r) => s.entry.close(() => r())); };
      const entry = socketAt(path.join(rb, 'window.sock'), 'window');
      s.ready = new Promise((resolve, reject) => { s.entry.once('error', reject); s.entry.listen(entry, resolve); });
      wd = { ...rd, socket: entry };
    }
    s.w = remote.createBackend({ dirs: wd, version: 't', build: '', start: s.start, reconnectMs: 100, connectMs, env,
      engines: { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ binaryPath: exe, root: chatHome, permissions: true }) } } });
    s.w.onDidReset((e) => s.resets.push({ ...e, at: s.seen.length }));
    /* The conversation as the window has it now: the events of its last full read, then those that came after it. */
    s.now = (id) => { const r = s.resets.filter((x) => x.id === id).pop(); return r ? [...r.events, ...s.seen.slice(r.at)] : s.seen.slice(); };
    s.end = async () => {
      s.starting = false;
      await s.w.dispose();
      /* A host asked to stop while still starting is asked again once it answers. */
      await until(async () => { await remote.askHost('stop', { d: rd }).catch(() => null); return s.started.every((pid) => !alive(pid)); }, 20000, 500);
      const mine = s.agents();
      for (const pid of mine) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } }
      await until(() => s.started.every((pid) => !alive(pid)) && !s.agents().length, 15000);
      if (s.closeEntry) await s.closeEntry();
      eq([s.started.filter(alive), s.agents()], [[], []], `${name}: at the end no host and no stand-in OpenCode of the case is left`);
    };
    return s;
  };

  /* ── Killed, and no host for a while ── */
  {
    /* The window's connection timeout, 15 s: longer than a host takes to start after a kill (it waits LOCK_WAIT_MS, 10
       s, for the killed one to answer before it takes the lock), so that the window's own attempt reaches the next host
       once one may start. */
    const s = setup('killed-no-host', 15000);
    try {
      const c = await s.w.createSession(s.chatHome, {});
      await c.history();
      c.on((ev) => s.seen.push(ev));
      let settled = null;
      c.send('ask').then((end) => { settled = { end }; }, (e) => { settled = { error: (e && e.code) || String(e) }; });
      const perm = await until(() => s.seen.find((e) => e.type === 'permission'));
      const program = s.agents();
      const h1 = await until(s.holder);
      eq([!!perm, program.length, !!h1], [true, 1, true], 'a turn waits on a permission request, its OpenCode in a runner, under one host');
      s.starting = false;
      const callsBefore = s.startCalls;
      process.kill(h1, 'SIGKILL');
      await until(() => !alive(h1));
      /* The window tries to start a host and gets none: the send it has in flight settles, once its attempt to connect
         has had its connectMs. */
      const gaveUp = await until(() => settled);
      eq([!!gaveUp, s.startCalls > callsBefore, s.holder()], [true, true, 0],
        'with the host killed and no host starting, the window\'s send settles instead of waiting for one, and no host runs');
      /* A message the host said the conversation took (`taken`) goes on in its program: once no host answers, its send
         settles with `end` undefined, which the window counts as sent (null would mean not sent; remote.js send()). */
      const tookIt = s.seen.some((e) => e.type === 'userMessageTaken');
      eq([tookIt, !!gaveUp && 'end' in gaveUp && gaveUp.end === undefined], [true, true],
        `once no host answers, a message the conversation took settles as sent, with no end: ${JSON.stringify(gaveUp)}`);
      eq(s.agents(), program, 'the program goes on in its runner with no host');
      const resetsBefore = s.resets.length;
      s.starting = true;
      /* The window, which connects again every reconnectMs while it shows a conversation, starting a host when none
         answers, starts the next host by itself. */
      const byItself = await until(() => s.started.length >= 2, 15000, 50);
      /* The reconnect timer that comes while the send's own attempt is under way waits for that attempt, and schedules
         the next one once it fails (client.js schedule()). */
      eq(!!byItself, true, `once a host can start, the window connects again by itself and starts the next host (hosts started in this case: ${s.started.length})`);
      /* A page looked at again reads its history, and reading it connects (starting a host when none answers); it draws
         the conversation again from that history; a window that connected by itself has its events caught up already,
         or read again whole (onDidReset). */
      /* The next host has the lock once the killed one's has waited LOCK_WAIT_MS (host.js takeLock()): from then on a
         window's attempt to connect reaches it, whether the one under way or a new one if that one has given up. */
      await until(() => { const h = s.holder(); return h && h !== h1 ? h : 0; });
      let redrawn = s.resets.slice(resetsBefore).find((r) => r.id === c.id);
      if (!redrawn) {
        const events = await c.history();
        redrawn = { id: c.id, events, at: s.seen.length };
        s.resets.push(redrawn);
      }
      eq([redrawn.events.length > 0, s.started.length >= 2], [true, true], 'the window reaches the next host and reads the conversation again');
      const again = redrawn ? await until(() => s.now(c.id).find((e) => e.type === 'permission')) : null;
      if (again) await until(() => c.status === 'waiting', 5000);
      eq([again && again.requestId, c.status], [perm && perm.requestId, 'waiting'], 'the waiting request is open again with the same id');
      eq(c.respondPermission(perm.requestId, 'allowOnce'), true, 'and the window answers it');
      const ended = await until(() => { const all = s.now(c.id); return all.slice(all.indexOf(again) + 1).find((e) => e.type === 'turnEnd'); });
      const said = s.now(c.id).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq([!!ended, said.includes('allowed'), s.prompts().filter((t) => t === 'ask').length, s.answers().length, s.agents()],
        [true, true, 1, 1, program],
        'the turn ends allowed; OpenCode had the prompt once and the answer once, from the program that ran from the start');
    } catch (e) {
      ok(`(the killed-no-host check stopped: ${(e && e.stack) || e})`);
      eq(true, false, 'the killed-no-host check ran to its end');
    }
    await s.end();
  }

  /* ── Killed with its program ── */
  {
    const s = setup('killed-with-program', 20000);
    try {
      const c = await s.w.createSession(s.chatHome, {});
      await c.history();
      c.on((ev) => s.seen.push(ev));
      let settled = null;
      c.send('ask').then((end) => { settled = { end }; }, (e) => { settled = { error: (e && e.code) || String(e) }; });
      const perm = await until(() => s.seen.find((e) => e.type === 'permission'));
      const program = s.agents();
      const h1 = await until(s.holder);
      eq([!!perm, program.length, !!h1], [true, 1, true], 'a turn waits on a permission request, its OpenCode in a runner, under one host');
      const resetsBefore = s.resets.length;
      /* The host first, so that it hears nothing of the program's end, then the program, while no host runs. */
      process.kill(h1, 'SIGKILL');
      await until(() => !alive(h1));
      for (const pid of program) process.kill(pid, 'SIGKILL');
      await until(() => program.every((pid) => !alive(pid)));
      const redrawn = await until(() => s.resets.slice(resetsBefore).find((r) => r.id === c.id));
      const gaveUp = await until(() => settled, 20000);
      eq([!!redrawn, s.started.length >= 2, !!gaveUp], [true, true, true], 'the window starts the next host, reads the conversation again, and its send settles');
      ok(`the send settled as ${JSON.stringify(gaveUp)}`);
      /* The conversation's status comes in a snapshot of its own after the events read again. */
      await until(() => c.status !== 'waiting', 5000);
      const shown = s.now(c.id);
      const open = shown.filter((e) => e.type === 'permission' && !shown.some((x) => x.type === 'permissionSettled' && x.requestId === e.requestId));
      eq([c.status === 'waiting', open.map((e) => e.requestId)], [false, []],
        'nothing waits on the request that died with the program: the conversation does not say it waits, and no request is left open');
      eq(c.respondPermission(perm.requestId, 'allowOnce'), false, 'and that request cannot be answered');
      const reply = await c.send('hello');
      const said = s.now(c.id).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq([reply && reply.type, said.includes('you said hello'), s.prompts().filter((t) => t === 'ask').length, s.answers().length],
        ['turnEnd', true, 1, 0],
        'the conversation answers its next message; the prompt of the turn that was cut off went to no other program, and no answer went to any');
    } catch (e) {
      ok(`(the killed-with-program check stopped: ${(e && e.stack) || e})`);
      eq(true, false, 'the killed-with-program check ran to its end');
    }
    await s.end();
  }

  /* ── Killed with its program the moment the window has the request ── */
  {
    const s = setup('killed-at-request', 20000, { cut: true });
    const TEXT = 'ask at once';
    try {
      await s.ready;
      const c = await s.w.createSession(s.chatHome, {});
      await c.history();
      c.on((ev) => s.seen.push(ev));
      const resetsBefore = s.resets.length;
      let settled = null;
      /* The stand-in OpenCode writes the tool call and its permission request at once; the host reads both in one piece,
         so that the request goes out to the window in the same pass as the event by which the conversation took the
         message. */
      c.send(TEXT).then((end) => { settled = { end }; }, (e) => { settled = { error: (e && e.code) || String(e) }; });
      const perm = await until(() => s.seen.find((e) => e.type === 'permission'));
      const h1 = s.cutHost;
      const program = s.agents();
      eq([!!perm, !!h1 && s.started.includes(h1), program.length], [true, true, 1],
        'the window\'s entry kills the host as it passes the permission request on, its OpenCode in a runner');
      await until(() => !alive(h1));
      for (const pid of program) process.kill(pid, 'SIGKILL');
      await until(() => program.every((pid) => !alive(pid)));
      const redrawn = await until(() => s.resets.slice(resetsBefore).find((r) => r.id === c.id));
      const gaveUp = await until(() => settled, 20000);
      eq([!!redrawn, s.started.length >= 2, !!gaveUp], [true, true, true], 'the window starts the next host, reads the conversation again, and its send settles');
      ok(`the send settled as ${JSON.stringify(gaveUp)}`);
      await until(() => c.status !== 'waiting', 5000);
      const shown = s.now(c.id);
      const open = shown.filter((e) => e.type === 'permission' && !shown.some((x) => x.type === 'permissionSettled' && x.requestId === e.requestId));
      eq([c.status === 'waiting', open.map((e) => e.requestId)], [false, []],
        'nothing waits on a request of the turn that was cut off: the conversation does not say it waits, and no request is left open');
      /* Answered, a request of a turn that a next program ran again would let that turn end, and the next message after it. */
      eq(c.respondPermission(perm.requestId, 'allowOnce'), false, 'and the request of the turn that was cut off cannot be answered');
      const reply = await Promise.race([c.send('hello'), wait(30000).then(() => null)]);
      const said = s.now(c.id).filter((e) => e.type === 'text').map((e) => e.delta).join('');
      eq([reply && reply.type, said.includes('you said hello'), s.prompts().filter((t) => t === TEXT).length, s.answers().length],
        ['turnEnd', true, 1, 0],
        'the conversation answers its next message; the message of the turn that was cut off went to no other program, and no answer went to any');
    } catch (e) {
      ok(`(the killed-at-request check stopped: ${(e && e.stack) || e})`);
      eq(true, false, 'the killed-at-request check ran to its end');
    }
    await s.end();
  }
};
