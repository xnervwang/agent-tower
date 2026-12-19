// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's turn and status while a subagent it runs in the background goes on after the turn that
 * started it (src/engines/claude/conversation.js), what its running program writes meanwhile not counting as another
 * process's turns (catchUp), and whether Claude Code trusts a conversation's folder and marking it trusted (trust.js,
 * index.js). The subagent's messages come after its turn's result, as Claude Code 2.1.346 sends them,
 * from a stand-in program that plays a script; the trust checks use Claude Code folders and project folders of the
 * check's own, with made-up ids.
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

module.exports = async ({ eq, note, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const S = require(path.join(C, 'sessions.js'));
  const T = require(path.join(C, 'trust.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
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
    return { c, seen, config, cwd };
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

    /* ---------- what the running program writes for its background work is not another process's ---------- */
    {
      const { c, seen, config, cwd } = scripted('catchup', launch);
      const pdir = path.join(config, 'projects', S.projectName(cwd));
      fs.mkdirSync(pdir, { recursive: true });
      const file = path.join(pdir, `${c.id}.jsonl`);
      const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: c.id, version: '2.1.346', entrypoint: 'sdk-cli', timestamp: new Date().toISOString(), ...o })}\n`;
      fs.writeFileSync(file, rec({ type: 'user', uuid: '00000000-1111-4111-8111-000000000001', message: { role: 'user', content: 'Start it in the background.' }, origin: { kind: 'human' } }));
      await c.send('Start it in the background.');
      await until(() => seen.some((x) => x.ev.type === 'turnEnd'));
      fs.appendFileSync(file, rec({ type: 'user', uuid: '00000000-1111-4111-8111-000000000002', isMeta: true, message: { role: 'user', content: '<system-reminder>tools</system-reminder>' } })
        + rec({ type: 'user', uuid: '00000000-1111-4111-8111-000000000003', promptSource: 'system', origin: { kind: 'task-notification', producer: 'session-task' },
          message: { role: 'user', content: '<task-notification><task-id>task_fake_1</task-id><status>completed</status></task-notification>' } }));
      eq([await c.catchUp(), c.running(), c.status], [0, true, 'idle'],
        'the notice the program keeps of a task that ended, with no turn, is not another process\'s: its program keeps running');
      fs.appendFileSync(file, rec({ type: 'user', uuid: '00000000-1111-4111-8111-000000000004', message: { role: 'user', content: 'from a terminal' }, origin: { kind: 'human' } })
        + rec({ type: 'assistant', uuid: '00000000-1111-4111-8111-000000000005', parentUuid: '00000000-1111-4111-8111-000000000004',
          message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'TERMINAL' }], stop_reason: 'end_turn' } }));
      await c.catchUp();
      const stopped = await until(() => !c.running());
      eq(!!stopped, true, 'the program, which does not know about a turn another process added, is stopped although its subagent still runs, since no turn runs in it and nothing waits for the user');
    }

    /* ---------- whether Claude Code trusts a folder ---------- */
    /* These need a folder outside any repository: to Claude Code a .git of any kind above the check's folders makes one. */
    const above = T.repositoryRoot(fs.realpathSync(tmp('trust-above')));
    if (above) note(`the checks of a folder outside any repository: ${above} has a .git, so to Claude Code every folder of this check is in a repository`);
    else {
      const home = tmp('trust-home');
      const env = { HOME: home };
      const plain = fs.realpathSync(tmp('trust-plain'));
      const t = T.folderTrust(plain, { env });
      eq([t.trusted, t.key, t.root, t.home, t.file, t.dialog.title, t.dialog.trust, t.dialog.dontTrust],
        [false, plain, '', false, path.join(home, '.claude.json'), 'Trust this folder in Claude Code?', 'Trust folder', 'Don\u2019t trust'],
        'a folder without a record is not trusted; the record is in the home folder\'s .claude.json, and the box has Claude Code\'s words');
      eq([t.dialog.detail.split('\n\n')[0], t.dialog.detail.includes('They can run programs on your computer'), t.dialog.detail.includes('for your home folder')], [plain, true, false],
        'the box names the folder and says what trusting it lets run');
      fs.mkdirSync(path.join(home, 'sub'));
      write(path.join(home, '.claude.json'), { numStartups: 4, projects: { '/elsewhere': { allowedTools: ['Read'], hasTrustDialogAccepted: false } }, userID: 'x' });
      fs.chmodSync(path.join(home, '.claude.json'), 0o600);
      const w = T.trustFolder(plain, { env });
      const after = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'));
      eq([w.written, w.trusted, T.folderTrust(plain, { env }).trusted, after, (fs.statSync(path.join(home, '.claude.json')).mode & 0o777).toString(8)],
        [true, true, true, { numStartups: 4, projects: { '/elsewhere': { allowedTools: ['Read'], hasTrustDialogAccepted: false }, [plain]: { hasTrustDialogAccepted: true } }, userID: 'x' }, '600'],
        'marking it trusted sets that one key, keeps the rest of the file and its mode');
      eq([T.trustFolder(plain, { env }).written, T.folderTrust(path.join(plain, 'x', '..'), { env }).trusted], [false, true], 'a trusted folder is not written again');
      const inner = path.join(plain, 'inner');
      fs.mkdirSync(inner);
      eq(T.folderTrust(inner, { env }).trusted, false, 'a folder inside a trusted one that is not a repository is not trusted');
      const link = path.join(tmp('trust-links'), 'to-plain');
      fs.symlinkSync(plain, link);
      eq([T.folderTrust(link, { env }).trusted, T.folderTrust(link, { env }).key], [true, plain], 'a folder reached through a link is its real path\'s');
      const h = T.trustFolder(home, { env });
      eq([h.home, h.trusted, h.written, h.reason, h.dialog.detail.endsWith('so it asks again in each new window.')], [true, false, false, 'home', true],
        'the home folder is never marked trusted, and the box says it asks again');
    }
    {
      const home = tmp('trust-repo-home');
      const env = { HOME: home };
      const repo = fs.realpathSync(tmp('trust-repo'));
      fs.mkdirSync(path.join(repo, '.git'));
      const deep = path.join(repo, 'a', 'b');
      fs.mkdirSync(deep, { recursive: true });
      write(path.join(home, '.claude.json'), { projects: { [deep]: { hasTrustDialogAccepted: true } } });
      const t = T.folderTrust(deep, { env });
      eq([t.trusted, t.root, t.key, t.dialog.detail.split('\n\n').slice(0, 2)],
        [false, repo, repo, [deep, `This folder is part of the repository at ${repo}. Trusting it trusts the whole repository.`]],
        'in a repository only its root\'s record counts, and the box says trusting the folder trusts the repository');
      eq([T.trustFolder(deep, { env }).written, Object.keys(JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8')).projects), T.folderTrust(path.join(repo, 'a'), { env }).trusted],
        [true, [deep, repo], true], 'marking a folder of a repository trusted records the repository\'s root, which every folder of it then is');
      const wt = fs.realpathSync(tmp('trust-worktree'));
      write(path.join(wt, '.git'), 'gitdir: /nowhere/.git/worktrees/x\n');
      eq(T.folderTrust(wt, { env }).root, wt, 'a linked worktree, whose .git is a file, is a repository of its own');
    }
    {
      const config = tmp('trust-config-dir');
      const env = { HOME: tmp('trust-config-home'), CLAUDE_CONFIG_DIR: config };
      const dir = fs.realpathSync(tmp('trust-config-cwd'));
      eq([T.trustFolder(dir, { env }).written, fs.existsSync(path.join(config, '.claude.json')), fs.existsSync(path.join(env.HOME, '.claude.json'))], [true, true, false],
        'with CLAUDE_CONFIG_DIR the record is in that folder\'s .claude.json, made when there is none');
      write(path.join(config, '.claude.json'), '{ not json');
      let code = '';
      try { T.trustFolder(fs.realpathSync(tmp('trust-config-cwd2')), { env }); } catch (e) { code = e.code; }
      eq([code, fs.readFileSync(path.join(config, '.claude.json'), 'utf8')], ['unreadable', '{ not json'], 'a file that is not JSON is left as it is, and the call says so');
    }

    /* ---------- the engine's calls ---------- */
    {
      const config = tmp('trust-engine-config');
      const cwd = fs.realpathSync(tmp('trust-engine-cwd'));
      const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
      const engine = createEngine({ env, storageDir: tmp('trust-engine-store'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }] });
      const before = await engine.folderTrust(cwd);
      const c = await engine.createSession(cwd);
      const marked = await c.trustFolder();
      eq([['folderTrust', 'trustFolder'].every((n) => engine.remoteCalls.includes(n) && c.remoteCalls.includes(n)), before.trusted, marked.written, (await c.folderTrust()).trusted, (await engine.folderTrust(cwd)).trusted],
        [true, false, true, true, true], 'the engine and each conversation say whether the folder is trusted and mark it so, which a window calls through the conversation host');
      c.dispose();
      await engine.dispose();
    }
  } finally {
    for (const c of convs) { try { c.dispose(); } catch (_) { /* gone */ } }
  }
};
