// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's mapper beginning no turn for a subagent's messages (src/engines/claude/mapper.js), as Claude
 * Code 2.1.346 sends a subagent's steps after the turn that started it in the background has ended; the repository
 * root Claude Code reads a folder's trust under (trust.js repositoryRoot()), for each kind of .git Claude Code 2.1.346
 * was seen to take; and the setting sources a conversation's program starts with in a folder Claude Code trusts and in
 * one it does not (trust.js startOf(), launch.js, conversation.js), from a stand-in program in this process
 * (scripted() below). Messages, ids and folders are made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process: each start's args and env are kept, and each message it is
 * sent is answered with a turn (init, the message's replay, a text, a result), after `hold()` when one is given.
 * Control requests are answered with success, initialize with a model, and the initialize requests are kept.
 */
function scripted({ hold = null } = {}) {
  const starts = [];
  const spawn = (command, args, o = {}) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    const start = { args, env: o.env || {}, inits: [], exited: false };
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.type === 'control_request') {
          if (m.request.subtype === 'initialize') start.inits.push(m.request);
          const r = m.request.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
            : m.request.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        } else if (m.type === 'user') {
          (async () => {
            out({ type: 'system', subtype: 'init', session_id: m.session_id, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: o.cwd });
            out({ type: 'user', message: m.message, session_id: m.session_id, uuid: m.uuid, isReplay: true });
            if (hold) await hold();
            out({ type: 'assistant', message: { id: `msg-${m.uuid}`, model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: m.session_id });
            out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: m.session_id });
          })();
        }
      }
    });
    const exit = (code, sig) => { if (start.exited) return; start.exited = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, sig)); };
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    starts.push(start);
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createMapper } = require(path.join(C, 'mapper.js'));
  const T = require(path.join(C, 'trust.js'));
  const L = require(path.join(C, 'launch.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const mk = (...p) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); return d; };
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };

  /* ---------- a subagent's messages begin no turn ---------- */
  {
    let n = 0;
    const m = createMapper({ now: () => Date.parse('2026-01-02T03:04:00.000Z'), newTurnId: () => `own-${++n}`, durable: () => [] });
    const at = (s) => `2026-01-02T03:04:${String(s).padStart(2, '0')}.000Z`;
    const AGENT = 'toolu_fake_agent_9';
    const feed = (list) => list.flatMap((msg) => m.feed(msg));
    m.startTurn('turn-user');
    const first = feed([
      { type: 'system', subtype: 'init', cwd: '/w', tools: ['Agent'], model: 'claude-fake-1', session_id: 'sid', timestamp: at(1) },
      { type: 'assistant', message: { id: 'msg_a1', model: 'claude-fake-1', content: [{ type: 'tool_use', id: AGENT, name: 'Agent', input: { description: 'Look around', run_in_background: true } }] }, parent_tool_use_id: null, timestamp: at(2) },
      { type: 'system', subtype: 'task_started', task_id: 'task_9', tool_use_id: AGENT, is_backgrounded: true, task_type: 'local_agent', description: 'Look around' },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: AGENT, content: 'Async agent launched successfully.' }] }, parent_tool_use_id: null, tool_use_result: { isAsync: true, status: 'async_launched' }, timestamp: at(3) },
      { type: 'assistant', message: { id: 'msg_a2', model: 'claude-fake-1', content: [{ type: 'text', text: 'STARTED' }] }, parent_tool_use_id: null, timestamp: at(4) },
      { type: 'result', subtype: 'success', is_error: false, num_turns: 2, stop_reason: 'end_turn', total_cost_usd: 0.05, usage: {}, modelUsage: {}, timestamp: at(5) },
    ]);
    eq([first.filter((e) => e.type === 'turnEnd').map((e) => e.turnId), m.turnId], [['turn-user'], ''], 'the user\'s turn ends at its result');
    const sub = feed([
      { type: 'assistant', message: { id: 'msg_s1', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_sub_1', name: 'Bash', input: { command: 'ls' } }] }, parent_tool_use_id: AGENT, timestamp: at(10) },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_sub_1', content: 'a b' }] }, parent_tool_use_id: AGENT, timestamp: at(11) },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'Two files.' } }, parent_tool_use_id: AGENT, api_message_id: 'msg_s2' },
      { type: 'assistant', message: { id: 'msg_s3', model: 'claude-fake-1', content: [{ type: 'thinking', thinking: 'Done.' }, { type: 'text', text: 'SUB-DONE' }] }, parent_tool_use_id: AGENT, timestamp: at(12) },
    ]);
    eq([sub.filter((e) => e.type === 'turnStart' || e.type === 'turnEnd').length, sub.filter((e) => e.type === 'subagent' && e.event).map((e) => e.event.type), sub.every((e) => e.type !== 'subagent' || e.childId === AGENT), m.turnId],
      [0, ['toolCall', 'toolResult', 'reasoning', 'reasoning', 'text'], true, ''],
      'a background subagent\'s steps after its turn begin no turn: they come as events of its subagent, with no turn running');
    /* The program says it starts its own turn, a subagent step comes, then the report it begins with. */
    const report = feed([
      { type: 'system', subtype: 'task_notification', task_id: 'task_9', tool_use_id: AGENT, status: 'completed', summary: 'This agent\'s report was delivered to you as a message.' },
      { type: 'system', subtype: 'init', cwd: '/w', tools: ['Agent'], model: 'claude-fake-1', session_id: 'sid', timestamp: at(20) },
      { type: 'assistant', message: { id: 'msg_s4', model: 'claude-fake-1', content: [{ type: 'text', text: 'one more line' }] }, parent_tool_use_id: AGENT, timestamp: at(21) },
      { type: 'user', message: { role: 'user', content: '[Subagent hand-back] SUB-DONE' }, parent_tool_use_id: null, isReplay: true, isSynthetic: true, timestamp: at(22),
        origin: { kind: 'peer', handback: true, senderTaskId: 'task_9', handbackReportText: 'SUB-DONE' } },
      { type: 'assistant', message: { id: 'msg_a3', model: 'claude-fake-1', content: [{ type: 'text', text: 'It reported SUB-DONE.' }] }, parent_tool_use_id: null, timestamp: at(23) },
      { type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.08, usage: {}, modelUsage: {}, timestamp: at(24) },
    ]);
    const starts = report.filter((e) => e.type === 'turnStart');
    const texts = report.filter((e) => e.type === 'text').map((e) => e.delta);
    const cost = report.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number').map((e) => Number(e.costUsd.toFixed(4)));
    eq([starts.length, starts[0] && starts[0].origin, starts[0] && starts[0].at, texts, cost, report.filter((e) => e.type === 'turnEnd').length],
      [1, 'subagent-report', Date.parse(at(20)), ['It reported SUB-DONE.'], [0.03], 1],
      'the turn the program begins next is the report\'s, from when the program said it starts, its text not run on from the subagent\'s, and its cost its own');
    /* A subagent in the foreground: its steps are in the turn that runs, as before. */
    m.startTurn('turn-two');
    const fore = feed([
      { type: 'assistant', message: { id: 'msg_a4', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_agent_10', name: 'Agent', input: { description: 'Check' } }] }, parent_tool_use_id: null, timestamp: at(30) },
      { type: 'assistant', message: { id: 'msg_s5', model: 'claude-fake-1', content: [{ type: 'text', text: 'checking' }] }, parent_tool_use_id: 'toolu_fake_agent_10', timestamp: at(31) },
    ]);
    eq([fore.filter((e) => e.type === 'turnStart').length, m.turnId, fore.filter((e) => e.type === 'subagent' && e.event).map((e) => e.event.type)], [0, 'turn-two', ['text']],
      'a subagent\'s steps while a turn runs are in that turn');
  }

  /* ---------- the repository root Claude Code reads a folder's trust under ---------- */
  {
    const base = fs.realpathSync(tmp('trust-roots'));
    const up = (d) => T.repositoryRoot(path.dirname(d));
    const rootOf = (d) => T.folderTrust(d, { env: { HOME: tmp('trust-roots-home') } }).root;
    const empty = mk(base, 'empty', 'proj'); mk(base, 'empty', '.git');
    const broken = mk(base, 'broken', 'proj'); put(path.join(base, 'broken', '.git'), 'not a gitdir line\n');
    eq([rootOf(empty), rootOf(broken), T.folderTrust(empty, { env: { HOME: tmp('trust-roots-home2') } }).key],
      [path.join(base, 'empty'), path.join(base, 'broken'), path.join(base, 'empty')],
      'an empty .git folder above, or a .git file git cannot read, is where Claude Code puts the root, and the key it reads trust under');
    const dangling = mk(base, 'dangling', 'proj');
    fs.symlinkSync(path.join(base, 'nowhere-at-all'), path.join(base, 'dangling', '.git'));
    eq([rootOf(dangling) === path.join(base, 'dangling'), rootOf(dangling) === up(path.join(base, 'dangling'))], [false, true],
      'a .git link to nothing is passed over, as by Claude Code: the root is the one above it');
    /* A repository's git folder with a linked work tree's entry, as git writes them. */
    const gitFolder = (git) => { mk(git, 'objects'); mk(git, 'refs', 'heads'); put(path.join(git, 'HEAD'), 'ref: refs/heads/main\n'); return git; };
    const main = mk(base, 'main');
    gitFolder(path.join(main, '.git'));
    const wt = mk(base, 'trees', 'wt');
    const entry = mk(main, '.git', 'worktrees', 'wt');
    put(path.join(entry, 'gitdir'), `${path.join(wt, '.git')}\n`); put(path.join(entry, 'commondir'), '../..\n'); put(path.join(entry, 'HEAD'), 'ref: refs/heads/wt\n');
    put(path.join(wt, '.git'), `gitdir: ${entry}\n`);
    const deep = mk(wt, 'a', 'b');
    const stray = mk(base, 'trees', 'stray');
    put(path.join(stray, '.git'), `gitdir: ${entry}\n`);
    eq([rootOf(wt), rootOf(deep), rootOf(stray)], [main, main, stray],
      'a linked work tree\'s root is its repository\'s, once the entry its .git names names it back; another folder pointing at that entry is its own');
    const bare = gitFolder(mk(base, 'store.git'));
    const bwt = mk(base, 'trees', 'bwt');
    const bentry = mk(bare, 'worktrees', 'bwt');
    put(path.join(bentry, 'gitdir'), `${path.join(bwt, '.git')}\n`); put(path.join(bentry, 'commondir'), '../..\n'); put(path.join(bentry, 'HEAD'), 'ref: refs/heads/bwt\n');
    put(path.join(bwt, '.git'), `gitdir: ${bentry}\n`);
    const sub = mk(main, 'sub');
    const subGit = gitFolder(mk(main, '.git', 'modules', 'sub'));
    put(path.join(sub, '.git'), 'gitdir: ../.git/modules/sub\n');
    const linked = mk(base, 'linked');
    fs.symlinkSync(path.join(main, '.git'), path.join(linked, '.git'));
    eq([rootOf(bwt), rootOf(sub), rootOf(linked), fs.existsSync(subGit)], [bare, sub, linked, true],
      'a bare repository\'s work tree has the git folder as its root; a submodule, a separate git folder and a .git link to a git folder are their own');
  }

  /* ---------- the setting sources a conversation's program starts with ---------- */
  {
    const a = L.argsFor({ session: { id: '00000000-0000-4000-8000-0000000000a1' }, settingSources: 'user' });
    eq([a.filter((x) => x.startsWith('--setting-sources')), a.slice(L.STREAM_ARGS.length), L.argsFor({ settingSources: 'user;rm' }).filter((x) => x.startsWith('--setting-sources'))],
      [['--setting-sources=user'], ['--session-id', '00000000-0000-4000-8000-0000000000a1', '--allow-dangerously-skip-permissions'], ['--setting-sources=user,project,local']],
      'argsFor() passes the setting sources it is given in place of all three, and the three for anything else');
    const sourcesOf = (st) => st.args.filter((x) => x.startsWith('--setting-sources')).join(' ');
    const make = (name, { hold, home } = {}) => {
      const config = tmp(`trust-gate-config-${name}`);
      const h = home || tmp(`trust-gate-home-${name}`);
      const fake = scripted({ hold });
      const engine = createEngine({ env: { PATH: '/nowhere', HOME: h, CLAUDE_CONFIG_DIR: config }, storageDir: tmp(`trust-gate-store-${name}`), log: () => {}, spawn: fake.spawn,
        channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
      return { engine, fake, config, home: h };
    };
    const g = make('plain');
    const cwd = fs.realpathSync(tmp('trust-gate-cwd'));
    const c = await g.engine.createSession(cwd, {});
    await c.send('one');
    const s1 = g.fake.starts[0];
    eq([sourcesOf(s1), s1.env[T.IGNORE_VAR], 'workspaceTrust' in (s1.inits[0] || {}), (await c.folderTrust()).trusted],
      ['--setting-sources=user', 'on', false, false],
      'in a folder Claude Code does not trust the program reads the user\'s settings alone, and is told to ignore the folder\'s recorded trust');
    const marked = await c.trustFolder();
    eq([marked.written, marked.trusted, marked.accepted, await until(() => !c.running())], [true, true, false, true],
      'once the folder is trusted the program, idle, is stopped, as it reads none of the folder\'s settings');
    await c.send('two');
    const s2 = g.fake.starts[1];
    eq([g.fake.starts.length, sourcesOf(s2), T.IGNORE_VAR in s2.env, s2.args.includes('--resume')], [2, '--setting-sources=user,project,local', false, true],
      'the next message starts it again on the conversation with the user\'s, the project\'s and the local settings');
    c.dispose(); await g.engine.dispose();

    /* Trusted while a turn runs: the program goes on with the turn, and stops once it has ended. */
    let release = null;
    const held = new Promise((r) => { release = r; });
    let holding = true;
    const h = make('turn', { hold: () => (holding ? held : null) });
    const cwd2 = fs.realpathSync(tmp('trust-gate-cwd2'));
    const c2 = await h.engine.createSession(cwd2, {});
    const done = c2.send('long');
    await until(() => c2.status === 'working' && h.fake.starts.length === 1);
    await c2.trustFolder();
    await wait(100);
    const during = [c2.running(), c2.status];
    holding = false; release();
    const end = await done;
    eq([during, end && end.reason, await until(() => !c2.running()), sourcesOf(h.fake.starts[0])], [[true, 'working'], 'endTurn', true, '--setting-sources=user'],
      'a program trusted while its turn runs finishes the turn and is stopped once it has ended');
    c2.dispose(); await h.engine.dispose();

    /* The home folder: never recorded, trusted for as long as the engine runs once a page trusted it. */
    const homeDir = fs.realpathSync(tmp('trust-gate-home-dir'));
    const hh = make('home', { home: homeDir });
    const c3 = await hh.engine.createSession(homeDir, {});
    const before = await c3.folderTrust();
    const t = await hh.engine.trustFolder(homeDir);
    await c3.send('in home');
    const s3 = hh.fake.starts[0];
    eq([before.trusted, before.home, t.written, t.reason, t.trusted, t.accepted, (await c3.folderTrust()).trusted, sourcesOf(s3), T.IGNORE_VAR in s3.env, (s3.inits[0] || {}).workspaceTrust,
      fs.existsSync(path.join(hh.config, '.claude.json'))],
    [false, true, false, 'home', true, true, true, '--setting-sources=user,project,local', false, { accepted: true, directory: homeDir }, false],
    'the home folder a page trusted is not recorded, its program reads all the settings, and initialize says it is trusted for the session');
    eq([hh.engine.remoteCalls.includes('trustFolder'), hh.engine.remoteCalls.includes('setTrustGate'), c3.remoteCalls.includes('trustFolder')], [true, false, true],
      'the engine and each conversation have folderTrust() and trustFolder(), and no switch');
    c3.dispose(); await hh.engine.dispose();

    /* Trusted while work it started still runs: the program is stopped only once that work has ended too. */
    const b = make('busy');
    const cwd4 = fs.realpathSync(tmp('trust-gate-cwd4'));
    const c4 = await b.engine.createSession(cwd4, {});
    await c4.send('starts work');
    c4.emitOwn({ type: 'pending', items: [{ id: 'task:1', kind: 'subagent', title: 'A subagent' }] });
    await c4.trustFolder();
    await wait(100);
    const whileWork = c4.running();
    c4.emitOwn({ type: 'pending', items: [] });
    eq([c4.status, whileWork, await until(() => !c4.running())], ['idle', true, true],
      'a program trusted while a subagent or command it started runs goes on until that work has ended, and is stopped then');
    c4.dispose(); await b.engine.dispose();

    /* The mode before the program starts: an untrusted folder's own settings are not read for it. */
    const m = make('mode');
    const cwd5 = fs.realpathSync(tmp('trust-gate-cwd5'));
    fs.mkdirSync(path.join(cwd5, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd5, '.claude', 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
    const c5 = await m.engine.createSession(cwd5, {});
    const modeOf = (cc) => cc.options().find((o) => o.id === 'mode').value;
    const untrustedMode = modeOf(c5);
    await c5.trustFolder();
    eq([untrustedMode, modeOf(c5)], ['default', 'plan'], 'before the program starts, the mode shown leaves an untrusted folder\'s settings unread, and reads them once it is trusted');
    c5.dispose(); await m.engine.dispose();

    /* The program's command lines of a folder (plugins, settings edits) ignore the recorded trust while it is untrusted. */
    const dir = tmp('trust-gate-cli');
    const cli = path.join(dir, 'cli.js');
    const seen = path.join(dir, 'seen.txt');
    fs.writeFileSync(cli, "'use strict';\nconst fs = require('fs');\nfs.appendFileSync(process.env.SEEN_FILE, (process.env.CLAUDE_CODE_IGNORE_PERSISTED_TRUST || '-') + '\\n');\nprocess.stdout.write(JSON.stringify({ installed: [], available: [] }));\n");
    const config6 = tmp('trust-gate-config-cli');
    const e6 = createEngine({ env: { PATH: process.env.PATH, HOME: tmp('trust-gate-home-cli'), CLAUDE_CONFIG_DIR: config6 }, storageDir: tmp('trust-gate-store-cli'), log: () => {},
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [cli], env: { SEEN_FILE: seen } }] });
    const cwd6 = fs.realpathSync(tmp('trust-gate-cwd6'));
    const lines = () => (fs.existsSync(seen) ? fs.readFileSync(seen, 'utf8').trim().split('\n').filter(Boolean) : []);
    await e6.listPlugins({ cwd: cwd6 });
    const untrustedRuns = lines();
    await e6.trustFolder(cwd6);
    await e6.listPlugins({ cwd: cwd6 });
    const trustedRuns = lines().slice(untrustedRuns.length);
    eq([untrustedRuns.length > 0 && untrustedRuns.every((x) => x === 'on'), trustedRuns.length > 0 && trustedRuns.every((x) => x === '-')], [true, true],
      'the command lines of a plugin list in an untrusted folder ignore the recorded trust, and those in a trusted folder do not');
    await e6.dispose();
  }
};
