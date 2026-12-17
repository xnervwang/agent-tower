// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The life of a Claude Code conversation around its chat tab (src/engines/claude/): when a list row counts as answered,
 * what its hover says of a process that has it open elsewhere and how many have it open, the watch on the sessions
 * folder, the turns another process added once it is let go, the model and effort a conversation keeps from when it was
 * first shown, a `/model` message, the settings a pick goes to when it is not kept for the conversation, and what
 * deleting a conversation removes. Against the stand-in program of 96b-engine-claude.js, with made-up ids, in a Claude
 * Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

module.exports = async ({ eq, tmp, wait, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-5555-4666-8777-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const kids = [];
  const kid = () => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' }); kids.push(k); return k; };
  /* A transcript's records as Claude Code 2.1.346 writes them: a typed prompt, then replies. */
  const user = (id, uuid, text, at, cwd) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: text }, uuid, timestamp: at, origin: { kind: 'human' } });
  const reply = (id, uuid, parent, content, stop, at, cwd) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content, stop_reason: stop }, uuid, timestamp: at });
  const result = (id, uuid, parent, toolId, at, cwd) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: 'ok' }] }, uuid, timestamp: at });

  /* The conversation host runs the engine from a copy of the folders src/agent-host/install.js names: whatever the
     engine loads has to be among them. */
  {
    const { COPIED } = require(path.join(root, 'src', 'agent-host', 'install.js'));
    const dir = path.join(root, 'src', 'engines', 'claude');
    const outside = [];
    for (const n of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
      for (const m of fs.readFileSync(path.join(dir, n), 'utf8').matchAll(/require\('(\.[^']+)'\)/g)) {
        const rel = path.relative(root, require.resolve(path.resolve(dir, m[1]))).split(path.sep).join('/');
        if (!COPIED.some((c) => rel === c || rel.startsWith(`${c}/`))) outside.push(`${n}: ${m[1]}`);
      }
    }
    eq(outside, [], 'the Claude Code engine loads nothing the conversation host\'s copy leaves out');
  }

  try {
    /* ---------- when a row counts as answered ---------- */
    {
      const dir = tmp('sess-reply');
      const a = ID(1);
      const file = path.join(dir, `${a}.jsonl`);
      fs.writeFileSync(file, user(a, `${ID(101)}`, 'first', '2026-12-05T10:00:00.000Z', '/w')
        + reply(a, ID(102), ID(101), [{ type: 'text', text: 'Done.' }], 'end_turn', '2026-12-05T10:00:05.000Z', '/w')
        + user(a, ID(103), 'second', '2026-12-05T10:01:00.000Z', '/w')
        + reply(a, ID(104), ID(103), [{ type: 'text', text: 'Running it.' }, { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'make' } }], 'tool_use', '2026-12-05T10:01:03.000Z', '/w')
        + result(a, ID(105), ID(104), 'toolu_1', '2026-12-05T10:01:09.000Z', '/w'));
      const s = S.summarize(file);
      eq([new Date(s.lastReplyAt).toISOString(), new Date(s.lastUserAt).toISOString(), new Date(s.lastActiveAt).toISOString()],
        ['2026-12-05T10:00:05.000Z', '2026-12-05T10:01:00.000Z', '2026-12-05T10:01:09.000Z'],
        'a reply that asks for tools is a turn still at work: the row\'s last reply is the one that ended the turn before');
      fs.appendFileSync(file, reply(a, ID(106), ID(105), [{ type: 'text', text: 'Built.' }], 'end_turn', '2026-12-05T10:01:20.000Z', '/w'));
      eq(new Date(S.summarize(file).lastReplyAt).toISOString(), '2026-12-05T10:01:20.000Z', 'the reply that ends the turn counts');
    }

    /* ---------- where a process has it open ---------- */
    {
      const home = path.join(path.sep, 'home', 'u');
      const now = () => Date.parse('2026-12-05T10:00:10.000Z');
      const startedAt = Date.parse('2026-12-05T10:00:06.000Z');
      const p = { pid: 7, entrypoint: 'cli', kind: 'interactive', cwd: path.join(home, 'proj'), status: 'idle', startedAt };
      const term = (info) => () => ({ program: '', pane: '', tmux: '', screen: '', ...info });
      eq(S.placeOf(p, { home, now, tty: () => 'pts/28', terminal: term({ program: 'tmux', pane: '%0', tmux: 'c58' }) }),
        { kind: 'terminal', label: `tmux session "c58" in ~${path.sep}proj`, detail: ['tmux pane %0', 'Device: /dev/pts/28', 'pid 7, running for 4s', `in ~${path.sep}proj`], running: false, startedAt },
        'claude in a tmux pane is named by its tmux session, and the hover says its pane, its device and how long it has run, from the start it also has');
      eq([S.placeOf(p, { home, now, tty: () => 'pts/3', terminal: term({ screen: 'work' }) }).label, S.placeOf(p, { home, now, tty: () => 'pts/3', terminal: term({ program: 'vscode' }) }).label,
        S.placeOf(p, { home, now, tty: () => 'pts/3', terminal: term({ program: 'iTerm.app' }) }).detail],
      [`screen session "work" in ~${path.sep}proj`, `a VS Code terminal in ~${path.sep}proj`, ['Terminal program: iTerm.app', 'pid 7, running for 4s', `in ~${path.sep}proj`]],
      'a screen session and VS Code\'s terminal are named; another terminal program is said in the hover, and its terminal named by its device');
      const root2 = tmp('sess-jobs');
      fs.mkdirSync(path.join(root2, 'jobs', 'a1b2c3d4'), { recursive: true });
      fs.writeFileSync(path.join(root2, 'jobs', 'a1b2c3d4', 'state.json'), JSON.stringify({ name: 'nightly  build' }));
      eq(S.placeOf({ pid: 9, kind: 'bg', entrypoint: 'cli', jobId: 'a1b2c3d4', startedAt: startedAt - 3 * 3600e3 }, { root: root2, now }),
        { kind: 'exec', label: 'claude --bg job "nightly build"', detail: ['pid 9, running for 3h 0m', 'Job a1b2c3d4'], running: false, startedAt: startedAt - 3 * 3600e3 },
        'a claude --bg session is named by its job\'s name, with its job id');
      eq([S.lasted(59e3), S.lasted(61e3), S.lasted(2 * 86400e3 + 5 * 3600e3)], ['59s', '1m 1s', '2d 5h'], 'how long a process has run');
      const proc = tmp('sess-proc');
      fs.mkdirSync(path.join(proc, '41'));
      fs.writeFileSync(path.join(proc, '41', 'environ'), ['HOME=/h', 'TMUX=/tmp/tmux-1/default,123,0', 'TMUX_PANE=%3', 'TERM_PROGRAM=tmux', 'X=1'].join('\0') + '\0');
      eq(S.terminalEnvOf(41, { platform: 'linux', proc }), { TMUX: '/tmp/tmux-1/default,123,0', TMUX_PANE: '%3', TERM_PROGRAM: 'tmux' }, 'the terminal variables of a process\'s environment');
      const asked = [];
      eq(S.tmuxSessionOf('/tmp/tmux-1/default,123,0', '%3', { exec: (cmd, args) => { asked.push([cmd, ...args]); return 'build\n'; } }), 'build', 'tmux names the pane\'s session');
      eq(asked, [['tmux', '-S', '/tmp/tmux-1/default', 'display-message', '-p', '-t', '%3', '#S']], 'asked through the socket TMUX names');
    }

    /* ---------- the watch on the sessions folder ---------- */
    {
      const config = tmp('sess-watch');
      fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
      let heard = 0;
      const live = new Set([4242]);
      const w = S.watchOpen({ env: { CLAUDE_CONFIG_DIR: config }, onChange: () => { heard += 1; }, everyMs: 100, alive: (pid) => live.has(pid) });
      try {
        fs.writeFileSync(path.join(config, 'sessions', '4242.json'), JSON.stringify({ pid: 4242, sessionId: ID(2), status: 'idle' }));
        eq(await until(() => heard >= 1, 5000), true, 'a record written is heard');
        const before = heard;
        live.delete(4242);
        eq(await until(() => heard > before, 5000), true, 'a process that stopped without removing its record is heard');
        const after = heard;
        await wait(400);
        eq(heard, after, 'nothing more while nothing changes');
      } finally { w.dispose(); }
    }

    /* ---------- the engine ---------- */
    const fakeDir = tmp('sess-fake');
    const fake = path.join(fakeDir, 'fake-claude.js');
    /* The stand-in, which also takes a `/model <name>` message as Claude Code's own model command. */
    /* With FAKE_WINDOW its settings name the model with that context-window suffix, as get_settings' `effective` does. */
    const source = fakeProgram.toString().replace('streamText(msgId, 0, `echo: ${text}`);', 'if (text.startsWith(\'/model \')) model = text.slice(7).trim();\n    streamText(msgId, 0, `echo: ${text}`);')
      .replace("ok({ effective: {}, sources: [], applied:", "ok({ effective: process.env.FAKE_WINDOW ? { model: model + process.env.FAKE_WINDOW } : {}, sources: [], applied:");
    eq([source.includes('model = text.slice(7)'), source.includes('FAKE_WINDOW ?')], [true, true], 'the stand-in takes /model and names a window');
    fs.writeFileSync(fake, `'use strict';\n(${source})();\n`);
    const config = tmp('sess-config');
    const sdir = path.join(config, 'sessions');
    fs.mkdirSync(sdir, { recursive: true });
    const cwd = tmp('sess-cwd');
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const storageDir = tmp('sess-storage');
    const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const engine = createEngine({ env, storageDir, channels: () => [chan], log: () => {} });
    const choices = () => { try { return JSON.parse(fs.readFileSync(path.join(storageDir, 'claude-choices.json'), 'utf8')); } catch (_) { return {}; } };
    const settings = () => { try { return JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8')); } catch (_) { return {}; } };
    const transcript = (id, at) => {
      const file = path.join(pdir, `${id}.jsonl`);
      fs.writeFileSync(file, user(id, ID(900 + Number(id.slice(0, 8))), 'Open me', at, cwd) + reply(id, ID(950 + Number(id.slice(0, 8))), ID(900 + Number(id.slice(0, 8))), [{ type: 'text', text: 'Yes.' }], 'end_turn', at, cwd));
      return file;
    };
    try {
      /* A turn that runs has not answered yet; its end has. */
      {
        const id = ID(3);
        transcript(id, '2026-12-05T10:00:02.000Z');
        const c = await engine.session(id, { cwd });
        const row = async () => (await engine.listSessions({ folders: [cwd] })).find((r) => r.id === id);
        /* `slow` writes its reply a word at a time until it is stopped. */
        const done = c.send('slow');
        await until(() => c.status === 'working' && c.lastReplyAt > Date.parse('2026-12-05T10:00:02.000Z'), 10000, 50);
        const during = await row();
        eq([c.status, c.lastReplyAt > Date.parse('2026-12-05T10:00:02.000Z'), new Date(during.lastReplyAt).toISOString()], ['working', true, '2026-12-05T10:00:02.000Z'],
          'while a turn runs and writes its reply, the row\'s last reply is the end of the turn before');
        c.abort();
        await withTimeout(done, 20000, 'the turn');
        const after = await row();
        eq(after.lastReplyAt > Date.parse('2026-12-05T10:00:02.000Z'), true, 'once the turn has ended, the row\'s last reply is its end');
        /* A terminal that has it open too: two processes. */
        const k = kid();
        fs.writeFileSync(path.join(sdir, `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: id, kind: 'interactive', entrypoint: 'cli', cwd, status: 'idle', startedAt: Date.now() - 2000 }));
        const both = await row();
        eq([both.processes, (both.elsewhere || []).length, ((both.elsewhere || [])[0] || {}).kind], [2, 1, 'terminal'], 'a conversation this engine runs and a terminal has open counts two processes');
        fs.unlinkSync(path.join(sdir, `${k.pid}.json`));
        k.kill();
        eq((await row()).processes, undefined, 'one process alone is not counted');
        const shown = choices()[id] || {};
        eq([shown.model, shown.effort], ['claude-fake-1', 'medium'], 'a conversation opened with nothing chosen for it keeps the model and effort the program first applied');
        c.dispose();
      }

      /* The turns another process added once none has it open. */
      {
        const id = ID(4);
        const file = transcript(id, '2026-12-05T11:00:02.000Z');
        const c = await engine.session(id, { cwd });
        const base = await c.history();
        const events = [];
        c.on((ev) => events.push(ev));
        eq(await c.catchUp(), 0, 'nothing to give while the transcript is as it was');
        const k = kid();
        fs.writeFileSync(path.join(sdir, `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: id, kind: 'interactive', entrypoint: 'cli', cwd, status: 'idle' }));
        fs.appendFileSync(file, user(id, ID(401), 'from the terminal', '2026-12-05T11:05:00.000Z', cwd)
          + reply(id, ID(402), ID(401), [{ type: 'text', text: 'TERMINAL-B' }], 'end_turn', '2026-12-05T11:05:02.000Z', cwd));
        eq(await c.catchUp(), 0, 'nothing while the terminal still has it open');
        fs.unlinkSync(path.join(sdir, `${k.pid}.json`));
        k.kill();
        eq(await c.catchUp(), 1, 'once the terminal let it go, its turn is given');
        const typed = events.filter((e) => e.type === 'userMessage').map((e) => e.text);
        const text = events.filter((e) => e.type === 'text').map((e) => e.delta || e.text || '').join('');
        eq([typed, /TERMINAL-B/.test(text), events.filter((e) => e.type === 'turnStart').length, events.filter((e) => e.type === 'turnEnd').length, c.status],
          [['from the terminal'], true, 1, 1, 'idle'], 'the turn comes as the replay gives it, after the ones the conversation had shown');
        eq(base.filter((e) => e.type === 'turnStart').length, 1, 'the replay it opened with had the first turn alone');
        eq(await c.catchUp(), 0, 'a turn is given once');
        c.dispose();
      }

      /* A `/model` message, and picks that are not kept for the conversation. */
      {
        const c = await engine.createSession(cwd, {});
        await withTimeout(c.send('hi'), 20000, 'the first message');
        await withTimeout(c.send('/model claude-fake-2'), 20000, 'the model command');
        await until(() => c.getModel() === 'claude/claude-fake-2', 5000);
        eq([c.getModel(), (choices()[c.id] || {}).model, settings().model], ['claude/claude-fake-2', 'claude-fake-2', 'claude-fake-2'],
          'after a /model message the conversation uses that model, keeps it, and it is the default of the conversations started after it');
        await c.setOption('effort', '');
        eq((choices()[c.id] || {}).effort, '', 'the program\'s own effort, picked as such, is kept as that');
        await engine.setRemember({ model: false, effort: false });
        await c.setModel('claude/claude-fake-1');
        await c.setOption('effort', 'high');
        eq([settings().model, settings().effortLevel, (choices()[c.id] || {}).model, (choices()[c.id] || {}).effort], ['claude-fake-1', 'high', 'claude-fake-2', ''],
          'with the model and effort not kept per conversation, a pick is Claude Code\'s own default and the conversation\'s choice stays');
        await c.setOption('effort', 'max');
        eq(settings().effortLevel, 'high', 'Max is not made the default');
        await engine.setRemember({ model: true, effort: true });
        c.dispose();
      }

      /* The model a conversation is first shown with keeps the context window its settings name. */
      {
        const windowStore = tmp('sess-storage-window');
        const e2 = createEngine({ env, storageDir: windowStore, channels: () => [{ ...chan, env: { ...chan.env, FAKE_WINDOW: '[1m]' } }], log: () => {} });
        const c = await e2.createSession(cwd, {});
        await withTimeout(c.send('hi'), 20000, 'the first message');
        const file = path.join(windowStore, 'claude-choices.json');
        eq(JSON.parse(fs.readFileSync(file, 'utf8'))[c.id].model, 'claude-fake-1[1m]', 'the model kept is the settings\' one, with its [1m]');
        await e2.dispose();
      }

      /* What deleting a conversation removes. */
      {
        const id = ID(5), other = ID(6);
        const file = transcript(id, '2026-12-05T12:00:00.000Z');
        const beside = file.replace(/\.jsonl$/, '');
        fs.mkdirSync(path.join(beside, 'subagents'), { recursive: true });
        fs.writeFileSync(path.join(beside, 'subagents', 'agent-1.jsonl'), '{}\n');
        fs.mkdirSync(path.join(beside, 'tool-results'), { recursive: true });
        fs.writeFileSync(path.join(beside, 'tool-results', 'out.txt'), 'x'.repeat(2048));
        fs.mkdirSync(path.join(config, 'file-history', id), { recursive: true });
        fs.writeFileSync(path.join(config, 'file-history', id, 'a@v1'), 'a');
        fs.mkdirSync(path.join(config, 'debug'), { recursive: true });
        fs.writeFileSync(path.join(config, 'debug', `${id}.txt`), 'log');
        const plans = S.planDirOf(path.resolve(config));
        fs.mkdirSync(path.join(plans, 'closed'), { recursive: true });
        for (const n of [`${id}.json`, `${id}.reply.json`, `${id}.skills`, path.join('closed', `${id}.json`), `${other}.json`]) fs.writeFileSync(path.join(plans, n), '{}');
        const said = await engine.describeDeletion([id]);
        eq([said.length, said[0].sessionId, said[0].what.replace(/\(\d+(?:\.\d)? KB\)$/, '(n KB)')],
          [1, id, '1 transcript, 1 sub-agent conversation, 1 saved tool output, 1 file checkpoint, the work plan, the debug log (n KB)'],
          'the confirmation says what deleting the conversation removes and how much');
        await engine.deleteSession(id);
        eq([fs.existsSync(file), fs.existsSync(beside), fs.existsSync(path.join(config, 'file-history', id)), fs.existsSync(path.join(config, 'debug', `${id}.txt`)),
          fs.readdirSync(plans).sort(), fs.readdirSync(path.join(plans, 'closed'))],
        [false, false, false, false, [`${other}.json`, 'closed'].sort(), []],
        'deleting it removes its transcript, what Claude Code keeps for it, and the work plan\'s files for it, and leaves another conversation\'s');
      }
    } finally {
      await engine.dispose();
    }
  } finally {
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};
