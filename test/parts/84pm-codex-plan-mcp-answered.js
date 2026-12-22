// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tools of the Codex plugin's MCP server whose call waits for a VS Code window or the conversation host to answer
 * (list_conversations, message_conversation, set_title, the supervise_* requests and the schedule_* tools), answered by
 * a stand-in that writes the result file beside each request as it appears: test/py-js/compare.js runs a script with
 * its input and nothing beside it, so its cases reach these tools only as far as a refusal. The server runs as Codex
 * starts it, plan-mcp.js, and, where a Python is at hand, as plan-mcp.py, whose answers must be the same. The Python
 * form answers these calls on threads of their own, so the two are compared by request id, not in the order written.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const T = '019a0000-0000-7000-8000-00000000a0d1';
const T2 = '019a0000-0000-7000-8000-00000000a0d2';
const OBSERVED = '44444444-0000-4000-8000-4444444444a4';
const DATA = ['codexhome', 'plugins', 'data', 'agent-work-plan-agent-tower'];

/* The folders the server's requests go to, under a root, and the answer each request there gets. */
const FOLDERS = [
  { dir: ['shared', 'messages'], suffix: '.json', answer: (req) => (req.kind === 'list'
    ? { outcome: 'listed', conversations: [{ key: `codex:${T2}`, title: 'Port the parser', agent: 'Codex', channel: 'agent-tower', open: true }] }
    : { outcome: 'submitted', to: req.to, title: 'Port the parser' }) },
  { dir: [...DATA, 'retitle'], suffix: '.json', answer: (req) => ({ outcome: 'done', title: req.title }) },
  { dir: ['sup', 'relay'], suffix: '.v4.json', answer: (req) => {
    const tool = req.call && req.call.tool;
    if (tool === 'supervise_take_lead') return { outcome: 'ask', question: 'Take over "Fix the build" from nobody?' };
    if (tool === 'supervise_model') return { outcome: 'set', model: 'gpt-5', from: { model: 'gpt-4.1' } };
    return { outcome: 'submitted' };
  } },
  { dir: ['host', 'schedules', 'requests'], suffix: '.json', answer: (req) => {
    const op = req.op;
    if (op === 'list') return { outcome: 'listed', tasks: [] };
    if (op === 'delete') return { outcome: 'stopped', id: 'a1b2c3d4e5f6' };
    return { outcome: 'submitted', name: 'Queue check', id: 'a1b2c3d4e5f6', revision: op === 'create' ? 1 : 2 };
  } },
];

/* Answers every request under `root` that has none yet, until stop() is called. */
function answerer(root) {
  const done = new Set();
  const tick = () => {
    for (const f of FOLDERS) {
      const dir = path.join(root, ...f.dir);
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { continue; }
      for (const name of names) {
        if (!name.endsWith(f.suffix) || name.endsWith('.result.json') || done.has(`${dir}/${name}`)) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (_) { continue; }
        done.add(`${dir}/${name}`);
        const id = name.slice(0, -f.suffix.length);
        const tmpFile = path.join(dir, `${id}.answer.tmp`);
        fs.writeFileSync(tmpFile, JSON.stringify(f.answer(req)));
        fs.renameSync(tmpFile, path.join(dir, `${id}.result.json`));
      }
    }
  };
  const timer = setInterval(tick, 20);
  return { stop: () => clearInterval(timer) };
}

const call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

module.exports = async ({ eq, note, tmp, root }) => {
  const hooks = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const run = (script) => new Promise((resolve) => {
    const base = fs.realpathSync(tmp(`plan-mcp-answered-${script}`));
    const data = path.join(base, ...DATA);
    fs.mkdirSync(data, { recursive: true });
    fs.mkdirSync(path.join(base, 'sup'), { recursive: true });
    fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ scheduleTools: true }));
    const plan = path.join(data, `${T}.json`);
    fs.writeFileSync(plan, JSON.stringify({ format: 1, nodes: [{ title: 'First', state: 'todo', since: '2020-01-01T00:00:00+00:00' }] }));
    fs.writeFileSync(path.join(data, `${T2}.json`), JSON.stringify({ format: 1, nodes: [{ title: 'parse', state: 'doing', since: '2020-01-01T00:00:00+00:00' }] }));
    fs.writeFileSync(path.join(base, 'sup', 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [`codex:${T}`]: { manages: [OBSERVED, `codex:${T2}`], at: 1, title: 'Codex supervisor',
        names: { [OBSERVED]: 'Fix the build', [`codex:${T2}`]: 'Port the parser' }, paths: { [`codex:${T2}`]: path.join(data, `${T2}.json`) } } },
      leads: { [`codex:${T2}`]: { lead: `codex:${T}`, term: 1, at: 1, why: 'first' } } }));
    const requests = [
      call(1, 'list_conversations', { thread: T }),
      call(2, 'message_conversation', { thread: T, to: `codex:${T2}`, text: 'Check the build.' }),
      call(3, 'set_title', { plan, title: 'Port the parser' }),
      call(4, 'supervise_relay', { thread: T, to: `codex:${T2}`, text: 'Run the tests.' }),
      call(5, 'supervise_manage', { thread: T, op: 'drop', key: OBSERVED }),
      call(6, 'supervise_take_lead', { thread: T, key: OBSERVED, ask: true }),
      call(7, 'supervise_hand_over', { thread: T, key: `codex:${T2}`, text: 'Over to you.' }),
      call(8, 'supervise_model', { thread: T, key: `codex:${T2}`, model: 'gpt-5' }),
      call(9, 'schedule_create', { thread: T, name: 'Queue check', prompt: 'Look at the queue.', every_minutes: 30, tz: 'UTC' }),
      call(10, 'schedule_list', { thread: T }),
      call(11, 'schedule_update', { thread: T, id: 'a1b2c3d4e5f6', prompt: 'Look at the queue again.' }),
      call(12, 'schedule_delete', { thread: T, id: 'a1b2c3d4e5f6' }),
    ];
    const stand = answerer(base);
    const program = script.endsWith('.js') ? process.execPath : python;
    const child = cp.spawn(program, [path.join(hooks, script)], { cwd: base, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env,
      HOME: path.join(base, 'home'), CODEX_HOME: path.join(base, 'codexhome'), CODEX_THREAD_ID: '', CLAUDE_CONFIG_DIR: path.join(base, 'config'),
      AGENT_WORK_PLAN_HOME: path.join(base, 'shared'), AGENT_TOWER_SUPERVISORS: path.join(base, 'sup'), AGENT_TOWER_HOST_HOME: path.join(base, 'host'),
      AGENT_TOWER_CHAT_HOME: path.join(base, 'chat'), CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '', CLAUDE_CODE_SESSION_ID: '',
      PYTHONDONTWRITEBYTECODE: '1', ELECTRON_RUN_AS_NODE: '1' } });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { err += b; });
    const timer = setTimeout(() => child.kill(), 120000);
    child.on('close', (code) => {
      clearTimeout(timer);
      stand.stop();
      const answers = {};
      for (const l of out.split('\n').filter(Boolean)) {
        let a = null;
        try { a = JSON.parse(l); } catch (_) { continue; }
        const r = a.result || {};
        answers[a.id] = [r.isError === true, (((r.content || [])[0] || {}).text || '').split(base).join('{ROOT}')];
      }
      resolve({ code, err, answers });
    });
    child.stdin.end(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
  });

  const js = await run('plan-mcp.js');
  const refused = Object.entries(js.answers).filter(([, [error]]) => error).map(([id, [, text]]) => `${id}: ${text}`);
  eq([js.code, Object.keys(js.answers).length, refused], [0, 12, []],
    'plan-mcp.js answers each waiting tool once the window or host it waits for answers: the conversations listed, the message '
    + 'sent, the rename done, the supervisor\'s five requests carried out, and the four scheduled-task calls');
  const said = (id, start) => js.answers[id][1].startsWith(start);
  eq([said(1, 'Other conversations on this machine (1):'), said(2, 'Sent: '), js.answers[3][1], said(4, 'Sent: '), said(5, 'Done: '),
    said(6, 'Ask the user this, word for word'), said(7, 'Handed over: '), said(8, 'Not done') || said(8, 'Already'),
    said(9, 'Submitted: the task "Queue check" (id a1b2c3d4e5f6).'), said(10, 'No scheduled task'), said(11, 'Submitted: the change'), said(12, 'Stopped: ')],
  [true, true, 'Renamed to "Port the parser".', true, true, true, true, false, true, true, true, true], 'and says each outcome in the words the model is given');
  if (!python) { note('no Python 3.7 or later here: plan-mcp.py\'s answers were not compared'); return; }
  const py = await run('plan-mcp.py');
  eq([py.code, py.answers], [0, js.answers], 'plan-mcp.py gives the same answers to the same requests and window answers');
};
