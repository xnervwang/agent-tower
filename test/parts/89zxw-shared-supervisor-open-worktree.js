// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's open in a new worktree on the plugin's side: steward-relay.js --open <folder> --worktree <name>
 * [--base <ref>] and supervise_open's `worktree` and `base` (shared/plugin/hooks/supervising.js request_open), against
 * a stand-in window:
 *   - the request and its call carry `worktree` and `base`, each only when given, and the answer's worktree is named;
 *   - a name that is not one folder and branch name, a start without a worktree and a start that cannot name a commit
 *     are refused before anything is written, and --worktree or --base outside --open is a usage error;
 *   - the reading of a supervisor's command (chat/src/host/shell-calls.js relayRequest), by which Agent Tower confirms
 *     the call, gives the same fields.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), M = S(4);
const CX = 'codex:019a-Thread1';

/* The stand-in window of 89zx, a thread of its own while the call waits: it answers the first request with `answer`. */
const WINDOW = `
const fs = require('fs'), path = require('path');
const { workerData: w } = require('worker_threads');
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const end = Date.now() + 20000;
let seen = null;
while (!seen && Date.now() < end) {
  let names = [];
  try { names = fs.readdirSync(w.relay); } catch (_) { names = []; }
  const n = names.find((x) => /\\.v4\\.json$/.test(x));
  if (n) {
    const id = n.slice(0, -'.v4.json'.length);
    const taken = path.join(w.relay, id + '.taken-123');
    fs.renameSync(path.join(w.relay, n), taken);
    seen = JSON.parse(fs.readFileSync(taken, 'utf8'));
    fs.writeFileSync(path.join(w.relay, id + '.result.json.tmp'), JSON.stringify(w.answer));
    fs.renameSync(path.join(w.relay, id + '.result.json.tmp'), path.join(w.relay, id + '.result.json'));
    fs.unlinkSync(taken);
  } else nap(20);
}
fs.writeFileSync(w.seenFile, JSON.stringify(seen));
`;

module.exports = async ({ eq, tmp, root }) => {
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const folder = tmp('open-wt-folder');
  const tree = path.join(folder, '.claude', 'worktrees', 'reader');
  const answer = { outcome: 'submitted', reason: '', sessionId: 'Thread9', key: 'codex:Thread9', shown: 'none', ticked: true, worktree: { path: tree, branch: 'reader' } };
  const IN = ` It works in the new worktree ${tree}, on the new branch reader; the worktree is registered as its own, so deleting the conversation offers to remove it.`;

  /* ── supervise_open (the shared request function) ── */
  {
    const sup = require(path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'supervising.js'));
    const data = tmp('open-wt-table');
    const relay = path.join(data, 'relay');
    const windowFile = path.join(tmp('open-wt-window'), 'window.js');
    fs.writeFileSync(windowFile, WINDOW);
    fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5, stewards: { [CX]: { manages: [M], at: 3, title: 'Codex supervisor', names: { [M]: 'Fix the build' } } },
      leads: { [M]: { lead: CX, term: 3, at: 1, why: 'first' } }, tickets: {} }));
    const was = process.env.AGENT_TOWER_SUPERVISORS;
    process.env.AGENT_TOWER_SUPERVISORS = data;
    let n = 0;
    const ask = async (reply, args) => {
      const seenFile = path.join(path.dirname(windowFile), `seen-${++n}.json`);
      const worker = reply === false ? null : new Worker(WINDOW, { eval: true, workerData: { relay, answer: reply, seenFile } });
      const result = sup.request_open(...args);
      if (worker) await new Promise((r) => worker.on('exit', r));
      const seen = worker ? JSON.parse(fs.readFileSync(seenFile, 'utf8')) : null;
      try { for (const f of fs.readdirSync(relay)) fs.unlinkSync(path.join(relay, f)); } catch (_) { /* none */ }
      return [result, seen];
    };
    const quick = { wait: 5, claimed_wait: 5 };
    try {
      const [opened, req] = await ask(answer, [CX, folder, 'Port the reader.', Object.assign({ worktree: 'reader', base: 'main' }, quick)]);
      eq([req && req.worktree, req && req.base, req && req.call], ['reader', 'main', { tool: 'supervise_open', text: 'Port the reader.', folder, temp: false, worktree: 'reader', base: 'main' }],
        'supervise_open writes an open request with the worktree and its start, and the call as the tool got it');
      eq([sup.describe(opened, 'open').split('\n')[0].includes(IN), sup.succeeded(opened, 'open')], [true, true], 'and its answer names the worktree and its branch');
      const [, bare] = await ask(Object.assign({}, answer, { worktree: undefined }), [CX, folder, 'Port the reader.', quick]);
      eq([bare && 'worktree' in bare, bare && 'base' in bare, bare && 'worktree' in bare.call], [false, false, false], 'without a worktree the request and its call name none');
      const refusals = [];
      for (const [why, extra] of [['name', { worktree: 'a b' }], ['dots', { worktree: 'x..y' }], ['lock', { worktree: 'x.lock' }], ['start alone', { base: 'main' }],
        ['option', { worktree: 'ok', base: '--orphan' }], ['space', { worktree: 'ok', base: 'main two' }]]) {
        const [r, seen] = await ask(false, [CX, folder, 'Go.', extra]);
        refusals.push([why, r.outcome, r.local.check, seen, /^Not done: /.test(sup.describe(r, 'open'))]);
      }
      eq(refusals, [['name', 'refused', 'worktree', null, true], ['dots', 'refused', 'worktree', null, true], ['lock', 'refused', 'worktree', null, true],
        ['start alone', 'refused', 'worktree', null, true], ['option', 'refused', 'worktree', null, true], ['space', 'refused', 'worktree', null, true]],
      'a name that is not one folder and branch name, a start without a worktree and a start that cannot name a commit are refused before anything is written');
    } finally {
      if (was === undefined) delete process.env.AGENT_TOWER_SUPERVISORS; else process.env.AGENT_TOWER_SUPERVISORS = was;
    }
  }

  /* ── steward-relay.js --open --worktree ── */
  {
    const shared = path.join(root, 'shared', 'plugin');
    const hooks = path.join(tmp('open-wt-plugin'), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('open-wt-config') };
    const d = tmp('open-wt-data');
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 4, stewards: { [LEAD]: { manages: [M], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build' }, since: { [M]: Date.now() } } },
      leads: { [M]: { lead: LEAD, term: 3, at: 1, why: 'first' } } }));
    fs.mkdirSync(path.join(d, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(d, 'windows', `${process.pid}.json`), JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [folder], sessions: [LEAD] }));
    fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
    const run = async (args, reply) => {
      const f = path.join(tmp('open-wt-input'), 'input.txt');
      fs.writeFileSync(f, 'Port the reader.');
      const fd = fs.openSync(f, 'r');
      const kid = cp.spawn(process.execPath, [path.join(hooks, 'steward-relay.js'), ...args, d],
        { env: { ...env, CLAUDE_CODE_SESSION_ID: LEAD, AGENT_TOWER_SUPERVISORS: d }, stdio: [fd, 'pipe', 'pipe'] });
      fs.closeSync(fd);
      let out = '';
      kid.stdout.on('data', (x) => { out += x; });
      kid.stderr.on('data', (x) => { out += x; });
      const asked = [];
      const timer = setInterval(() => {
        let names = [];
        try { names = fs.readdirSync(path.join(d, 'relay')); } catch (_) { return; }
        for (const nm of names) {
          const m = /^([0-9a-f-]{36})\.v4\.json$/.exec(nm);
          if (!m) continue;
          let req;
          try { req = JSON.parse(fs.readFileSync(path.join(d, 'relay', nm), 'utf8')); } catch (_) { continue; }
          fs.unlinkSync(path.join(d, 'relay', nm));
          asked.push(req);
          fs.writeFileSync(path.join(d, 'relay', `${m[1]}.result.json`), JSON.stringify(reply));
        }
      }, 40);
      const code = await new Promise((r) => kid.on('close', r));
      clearInterval(timer);
      return { code, out: lf(out), asked };
    };
    const made = await run(['--open', folder, '--worktree', 'reader', '--base', 'main'], Object.assign({}, answer, { sessionId: S(6), key: undefined }));
    eq([made.code, made.asked.map((r) => [r.worktree, r.base, r.call.worktree, r.call.base, r.call.folder]), made.out.split('\n')[0].includes(IN)],
      [0, [['reader', 'main', 'reader', 'main', folder]], true], 'the script writes the worktree and its start into the request and its call, and says where the conversation works');
    const refused = [];
    for (const args of [['--open', folder, '--worktree', 'a b'], ['--open', folder, '--base', 'main'], ['--open', folder, '--worktree', 'ok', '--base', '-x']]) {
      const r = await run(args, answer);
      refused.push([r.code, r.asked.length, /^Not done: /.test(r.out)]);
    }
    const usage = await run(['--close', M, '--worktree', 'reader'], answer);
    eq([refused, usage.code, usage.asked.length], [[[1, 0, true], [1, 0, true], [1, 0, true]], 2, 0],
      'a bad name, a start alone and a start that cannot name a commit are refused before a request is written; --worktree outside --open is a usage error');
  }

  /* ── the reading of the command ── */
  const { relayRequest } = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
  const abs = path.join(path.sep, 'w');
  eq([relayRequest(['--open', abs, '--worktree', 'reader', '--base', 'main'], 'Start.\n'), relayRequest(['--open', abs, '--worktree', ''], 'Start.\n'),
    relayRequest(['--open', abs, '--worktree'], 'Start.\n'), relayRequest(['--open', abs, '--worktree', 'a', '--worktree', 'b'], 'Start.\n')],
  [{ kind: 'open', text: 'Start.', fields: { folder: abs, temp: false, worktree: 'reader', base: 'main' } }, { kind: 'open', text: 'Start.', fields: { folder: abs, temp: false } }, null, null],
  'Agent Tower reads --worktree and --base of an --open command, each once and with a value, as the call names them');
};
