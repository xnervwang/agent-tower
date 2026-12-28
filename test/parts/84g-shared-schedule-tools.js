// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled-task tools as the plugins ship them, against the conversation host's schedules module run in this
 * process: Claude Code's schedule-task.js, the Codex plugin's MCP server (schedule_* tools) and the OpenCode plugin's
 * schedule_* tools each write a request through the shared scheduling.js, which the module confirms from the calling
 * conversation's events and carries out; the answer the model gets says the task waits for the user's approval, and
 * that the list, not the user, says whether they gave it: the list names each task approved, waiting for approval or
 * rejected, and Claude Code's schedules skill and the Codex and OpenCode schedule_create tools say so too. The
 * tools are there, and run, only while the plugin's config.json says scheduleTools is true; a request no host takes
 * is withdrawn.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const CLAUDE = '5e000000-0000-4000-8000-0000000000e1';
const THREAD = '5e000000-0000-7000-8000-0000000000e2';
const SES = 'ses_df3c20000ffeFakeSession0e3';

module.exports = async ({ eq, tmp, root, wait }) => {
  const base = fs.realpathSync(tmp('schedule-tools'));
  const hostHome = path.join(base, 'host');
  const chatHome = path.join(base, 'chat-home');
  const run = (args, { input = '', env = {} } = {}) => new Promise((resolve) => {
    const child = cp.execFile(process.execPath, args, { cwd: base, env: { ...process.env, AGENT_TOWER_HOST_HOME: hostHome, AGENT_TOWER_CHAT_HOME: chatHome, ELECTRON_RUN_AS_NODE: '1', ...env },
      encoding: 'utf8', timeout: 90000 }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') }));
    child.stdin.end(input);
  });

  /* The host's module, with the conversations' events fed by the checks. */
  const listeners = new Set();
  const api = {
    log: () => {},
    handle: () => ({ dispose() {} }),
    emit: () => {},
    onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    conversations: () => [{ id: CLAUDE, engine: 'claude' }, { id: THREAD, engine: 'codex' }, { id: SES, engine: 'opencode' }],
    record: (key) => ({ key, id: key.slice(key.indexOf(':') + 1), engine: key.slice(0, key.indexOf(':')), title: 'A conversation', cwd: '/work/project' }),
    sessions: () => [],
    hostKeyOf: (s, i) => `${s}:${i}`,
  };
  const feed = (id, engine, name, input) => { for (const fn of [...listeners]) fn({ id, engine, ev: { type: 'toolCall', id: `call-${Math.random()}`, name, input } }); };
  const part = require(path.join(root, 'src', 'agent-host', 'schedules.js')).create({ base: hostHome, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 },
    log: () => {}, requestPollMs: 50, trustOf: () => ({ state: 'trusted', of: '/work/project' }) })(api);
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  fs.mkdirSync(path.join(hostHome, 'schedules'), { recursive: true, mode: 0o700 });
  writeJson(path.join(hostHome, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
  const tasks = () => part.scheduler.list({}).tasks.map((x) => x.task);
  const on = (dir, value = true) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ scheduleTools: value })); };

  try {
    /* ── Claude Code ── */
    {
      const script = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'schedule-task.js');
      const data = path.join(base, 'claude-data');
      const params = { name: 'Build check', prompt: 'Check the nightly build.', cron: '0 9 * * 1-5' };
      const env = { CLAUDE_CODE_SESSION_ID: CLAUDE };
      const off = await run([script, 'create', data], { input: JSON.stringify(params), env });
      eq([off.code, /scheduled-task tools are off/.test(off.stdout), fs.existsSync(path.join(hostHome, 'schedules', 'requests'))], [1, true, false],
        'Claude Code\'s schedule-task.js refuses, writing nothing, while config.json does not switch the tools on');
      on(data);
      fs.writeFileSync(path.join(data, 'client-time-zone.json'), JSON.stringify({ timeZone: 'Europe/Paris' }));
      const body = JSON.stringify(params);
      feed(CLAUDE, 'claude', 'Bash', { command: `node "${script}" create ${data} <<'EOF'\n${body}\nEOF` });
      const r = await run([script, 'create', data], { input: `${body}\n`, env });
      const t = tasks().find((x) => x.name === 'Build check');
      eq([r.code, /^Submitted: the task "Build check" \(id [0-9a-f]{12}\)\. It does not run until the user approves it/.test(r.stdout.trim())], [0, true],
        'with them on, its create is confirmed by the host and answered as submitted for the user\'s approval');
      eq(t && [t.target.key, t.createdBy.kind, t.approval.state, t.tz, t.schedule], [`claude:${CLAUDE}`, 'model', 'pending', 'Europe/Paris', { type: 'cron', cron: '0 9 * * 1-5' }],
        'the task sends to that conversation, waits for approval, and takes the reader\'s zone the extension wrote');
      const forged = await run([script, 'create', data], { input: `${body}\n`, env: { CLAUDE_CODE_SESSION_ID: '5e000000-0000-4000-8000-0000000000ff' } });
      eq([forged.code, /Not done: unconfirmed/.test(forged.stdout)], [1, true], 'run in another conversation\'s name, with no such call there, it is refused');
      feed(CLAUDE, 'claude', 'Bash', { command: `node "${script}" list ${data}` });
      const listed = await run([script, 'list', data], { env });
      eq([listed.code, /Build check \(id [0-9a-f]{12}, revision 1\); waiting for the user's approval; cron "0 9 \* \* 1-5" in Europe\/Paris/.test(listed.stdout)], [0, true],
        'its list gives the task, waiting for approval');
      eq(/list them to find out, and do not ask the user\.$/.test(r.stdout.trim()), true, 'the answer to a create says the list tells whether the user approved it, and not to ask the user');
      const skill = fs.readFileSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'skills', 'schedules', 'SKILL.md'), 'utf8');
      eq([/To learn whether the user has approved it, list the tasks/.test(skill), /Do not ask the user, and do not put it to them as a question in your work plan\./.test(skill)], [true, true],
        'Claude Code\'s schedules skill says to list the tasks to learn whether the user approved one, not to ask the user');
      /* The user's answers in the Scheduled tasks view: the first approved, a second rejected. */
      await part.scheduler.approve({ id: t.id, revision: t.revision });
      const second = JSON.stringify({ name: 'Weekly notes', prompt: 'Write the weekly notes.', cron: '0 17 * * 5' });
      feed(CLAUDE, 'claude', 'Bash', { command: `node "${script}" create ${data} <<'EOF'\n${second}\nEOF` });
      await run([script, 'create', data], { input: `${second}\n`, env });
      const u = tasks().find((x) => x.name === 'Weekly notes');
      if (u) await part.scheduler.reject({ id: u.id, revision: u.revision });
      feed(CLAUDE, 'claude', 'Bash', { command: `node "${script}" list ${data}` });
      const answered = await run([script, 'list', data], { env });
      eq([/Build check \(id [0-9a-f]{12}, revision 1\); approved, active; cron/.test(answered.stdout), /Weekly notes \(id [0-9a-f]{12}, revision 1\); cancelled, rejected; cron/.test(answered.stdout)],
        [true, true], 'once the user answers, the list says the one approved is approved and the one rejected is rejected');
    }

    /* ── Codex: its server, which Agent Tower's launcher starts ── */
    for (const form of ['plan-mcp.js']) {
      const home = path.join(base, `codex-home-${form}`);
      const data = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
      const server = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', form);
      const ask = async (calls) => {
        const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} }, ...calls];
        const r = await run([server], { input: lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
          env: { CODEX_HOME: home } });
        const answers = r.stdout.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
        const of = (id) => (answers.find((a) => a.id === id) || {}).result || {};
        return { names: (of(2).tools || []).map((x) => x.name), tools: of(2).tools || [], text: (id) => ((of(id).content || [])[0] || {}).text || '', error: (id) => of(id).isError === true };
      };
      const SCHEDULE = ['schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete'];
      const params = { thread: THREAD, name: `Codex check ${form}`, prompt: 'Look at the queue.', every_minutes: 30, tz: 'UTC' };
      const off = await ask([{ id: 3, method: 'tools/call', params: { name: 'schedule_create', arguments: params } }]);
      eq([SCHEDULE.filter((n) => off.names.includes(n)), off.error(3), /scheduled-task tools are off/.test(off.text(3))], [[], true, true],
        `the Codex plugin's server (${form}) lists no schedule tool while config.json does not switch them on, and refuses a call of one`);
      on(data);
      feed(THREAD, 'codex', 'work_plan_schedule_create', params);
      const r = await ask([{ id: 3, method: 'tools/call', params: { name: 'schedule_create', arguments: params } }]);
      eq([SCHEDULE.filter((n) => r.names.includes(n)), r.error(3), /^Submitted: the task "Codex check/.test(r.text(3))], [SCHEDULE, false, true],
        `with them on it (${form}) lists the four, and a create its conversation made is submitted`);
      const t = tasks().find((x) => x.name === params.name);
      eq(t && [t.target.key, t.approval.state], [`codex:${THREAD}`, 'pending'], `for that thread, waiting for approval (${form})`);
      eq(/schedule_list says whether the user has approved it; do not ask the user\./.test((r.tools.find((x) => x.name === 'schedule_create') || {}).description || ''), true,
        `its schedule_create says schedule_list tells whether the user approved the task, not to ask the user (${form})`);
    }

    /* ── OpenCode ── */
    {
      /* The plugin starts schedule-tool.js with Agent Tower's Node launcher in the home folder, written here for this Node. */
      const home = path.join(base, 'opencode-home');
      const keys = ['AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_CHAT_HOOKS_DIR', 'AGENT_TOWER_OPENCODE_ID', 'AGENT_TOWER_HOST_HOME', 'HOME', 'USERPROFILE'];
      const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
      Object.assign(process.env, { AGENT_TOWER_CHAT_HOME: chatHome, AGENT_TOWER_CHAT_HOOKS_DIR: path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'hooks'),
        AGENT_TOWER_OPENCODE_ID: 'opencode', AGENT_TOWER_HOST_HOME: hostHome, HOME: home, USERPROFILE: home });
      require(path.join(root, 'src', 'node-launcher.js')).write({ home, execPath: process.execPath, electron: false });
      const file = path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'index.js');
      const start = async () => {
        delete require.cache[require.resolve(file)];
        const plugin = require(file);
        const added = [];
        const ctx = {
          session: { hook: async () => ({ dispose: async () => {} }) },
          tool: { transform: async (fn) => { const mine = []; fn({ add: (x) => mine.push(x) }); added.push(...mine); return { dispose: async () => { added.length = 0; } }; } },
          event: { subscribe: ({ signal }) => ({ [Symbol.asyncIterator]: () => ({ next: () => new Promise((res) => signal.addEventListener('abort', () => res({ done: true }), { once: true })) }) }) },
        };
        const stop = await plugin.setup(ctx);
        return { added, stop };
      };
      try {
        const off = await start();
        const offNames = off.added.map((x) => x.name);
        await off.stop();
        eq([offNames.includes('schedule_create'), offNames.includes('set_title')], [false, true], 'the OpenCode plugin registers no schedule tool while config.json does not switch them on');
        on(path.join(chatHome, 'plans'));
        const got = await start();
        const tool = got.added.find((x) => x.name === 'schedule_create');
        const input = { name: 'OpenCode check', prompt: 'Read the log.', at: '2027-01-04T09:00', tz: 'UTC' };
        feed(SES, 'opencode', 'agent-work-plan_schedule_create', input);
        const said = tool ? (await tool.execute(input, { sessionID: SES })).content : '';
        const names = got.added.filter((x) => x.name.startsWith('schedule_')).map((x) => x.name);
        await got.stop();
        eq([names, /^Submitted: the task "OpenCode check"/.test(said)],
          [['schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete'], true], 'with them on it registers the four, and a create runs schedule-tool.js and is submitted');
        const t = tasks().find((x) => x.name === 'OpenCode check');
        eq(t && [t.target.key, t.schedule], [`opencode:${SES}`, { type: 'at', at: '2027-01-04T09:00' }], 'for the session it was called in');
        eq(/schedule_list says whether the user has approved it; do not ask the user\./.test((tool && tool.description) || ''), true,
          'its schedule_create says schedule_list tells whether the user approved the task, not to ask the user');
      } finally {
        for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
        delete require.cache[require.resolve(file)];
      }
    }

    /* ── No host ── */
    {
      const hooks = path.join(root, 'shared', 'plugin', 'hooks');
      const lone = path.join(base, 'no-host');
      const r = await run(['-e', `const scheduling = require(${JSON.stringify(path.join(hooks, 'scheduling.js'))}); process.stdout.write(JSON.stringify(scheduling.request("list", "claude:${CLAUDE}", {}, { via: "command", wait: 0.4 })) + "\\n");`],
        { env: { AGENT_TOWER_HOST_HOME: lone } });
      let got = {};
      try { got = JSON.parse(r.stdout.trim()); } catch (_) { got = {}; }
      eq([got.outcome, fs.readdirSync(path.join(lone, 'schedules', 'requests')).length], ['untaken', 0], 'a request no host takes is withdrawn, its file removed');
    }
  } finally {
    part.dispose();
    await wait(10);
  }
};
