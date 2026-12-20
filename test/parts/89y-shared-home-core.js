// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core's files on a home folder that several machines share, as a home on NFS. Each machine is a separate Node
 * process given its pid domain in AGENT_WORK_PLAN_PID_DOMAIN, all on one temporary home folder, and a pid that names no
 * process here plays another machine's process. Covered: the window entries and the chat's window states keep a file
 * per machine and read the other machine's by its time; each machine keeps its own conversation host record; the
 * supervisors' file lock leaves another machine's holder alone until it is stale; OpenCode's work plan keeps each
 * machine's Python and the plugin and the scripts read their own; a message request names its sender's machine and
 * another machine takes it only late; a supervisor request claimed on another machine is not handed back while it is
 * fresh.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

const HERE = 'linux:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:pid:[4026531836]';
const THERE = 'linux:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:pid:[4026531836]';
/* Pids no process has here: a window of either machine, and the holder of a lock on the other one. */
const WINDOW_PID = fakePid(1);
const GONE = fakePid(2);
const ID = (n) => `019a6a10-0000-7000-8000-${String(n).repeat(12)}`;

module.exports = async ({ eq, note, tmp, root }) => {
  const home = tmp('core-machines-home');
  /* One machine: a Node process with that pid domain on the shared home folder. Its program prints one JSON value. */
  const node = (domain, body) => {
    const env = { ...process.env, AGENT_WORK_PLAN_HOME: home, AGENT_WORK_PLAN_PID_DOMAIN: domain };
    const r = cp.spawnSync(process.execPath, ['-e', `const path = require('path');\nconst R = (...p) => require(path.join(${JSON.stringify(root)}, ...p));\n${body}`],
      { encoding: 'utf8', env });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };
  const nameOf = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js')).nameOf;

  /* ── Window entries: windows of one pid on two machines ── */
  {
    const plan = tmp('core-machines-plan');
    const publish = (domain, name, session) => node(domain, `const W = R('chat', 'src', 'shared', 'window-entries.js');
const { ownDomain } = R('chat', 'src', 'claude-workplan', 'pythons.js');
console.log(JSON.stringify(W.publisher(${JSON.stringify(plan)}, () => ({ name: ${JSON.stringify(name)}, sessions: [${JSON.stringify(session)}] }),
  { pid: ${WINDOW_PID}, domain: ownDomain() })()));`);
    const read = (domain) => node(domain, `const W = R('chat', 'src', 'shared', 'window-entries.js');
const S = R('src', 'session-windows.js');
const { ownDomain } = R('chat', 'src', 'claude-workplan', 'pythons.js');
const others = W.others(${JSON.stringify(plan)}, { self: ${WINDOW_PID}, domain: ownDomain(), alive: () => false }).map((w) => [w.name, w.domain || '']);
const shown = S.elsewhere([{ sourceId: 'src', planDir: ${JSON.stringify(plan)} }], { self: ${WINDOW_PID}, alive: () => false });
console.log(JSON.stringify({ others, shown: [...shown.entries()].map(([k, w]) => [JSON.parse(k)[1], w.map((x) => x.domain || '')]),
  names: [...shown.names.keys()], drawn: S.drawnHere(${JSON.stringify(plan)}, { pid: ${WINDOW_PID} }) }));`);
    eq([publish(HERE, 'window here', ID(1)), publish(THERE, 'window there', ID(2))], [true, true], 'a window of each machine writes its entry');
    eq(fs.readdirSync(path.join(plan, 'windows')).sort(), [`${WINDOW_PID}-${nameOf(HERE)}.json`, `${WINDOW_PID}-${nameOf(THERE)}.json`].sort(),
      'two windows of one pid on two machines keep a file each, named for the machine');
    eq([read(HERE), read(THERE)], [
      { others: [['window there', THERE]], shown: [[ID(2), [THERE]]], names: [], drawn: true },
      { others: [['window here', HERE]], shown: [[ID(1), [HERE]]], names: [], drawn: true },
    ], 'each machine reads the other machine\'s window by its time alone, whose pid names nothing here, and never takes it for its own');
  }

  /* ── The chat's window states ── */
  {
    const dir = tmp('core-machines-states');
    const state = (domain, session) => node(domain, `const { createWindowStates } = R('chat', 'src', 'host', 'window-states.js');
const s = createWindowStates({ dir: ${JSON.stringify(dir)}, pid: ${WINDOW_PID}, alive: () => false, list: () => [{ sessionId: ${JSON.stringify(session)}, title: 't' }] });
s.write();
console.log(JSON.stringify(s.readAll().map((c) => c.sessionId)));`);
    const first = state(HERE, 'ses_herewindow000000000');
    const second = state(THERE, 'ses_therewindow00000000');
    eq([first, second, fs.readdirSync(dir).length], [['ses_herewindow000000000'], ['ses_therewindow00000000', 'ses_herewindow000000000'], 2],
      'a window state of another machine with the same pid is read and kept, not removed as a window whose process is gone');
  }

  /* ── The conversation host record ── */
  {
    const take = (domain, instanceId) => node(domain, `const owner = R('src', 'agent-host', 'owner.js');
const file = owner.fileOf();
const took = owner.take(file, { pid: ${process.pid}, instanceId: ${JSON.stringify(instanceId)} });
const h = owner.holder(file);
console.log(JSON.stringify({ took, holder: h && h.instanceId, domain: h && h.domain, file: path.relative(${JSON.stringify(home)}, file) }));`);
    const a = take(HERE, 'host-here');
    const b = take(THERE, 'host-there');
    eq([a, b, take(HERE, 'second-here').took], [
      { took: true, holder: 'host-here', domain: HERE, file: path.join('host-modules', `${nameOf(HERE)}.json`) },
      { took: true, holder: 'host-there', domain: THERE, file: path.join('host-modules', `${nameOf(THERE)}.json`) },
      false,
    ], 'the conversation host of each machine takes its own record, and a second host of a machine still finds its machine\'s taken');
  }

  /* ── The supervisors' file lock ── */
  {
    const file = path.join(tmp('core-machines-lock'), 'stewards.json');
    const hold = (domain, ageMs) => {
      const dir = `${file}.lock`;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ pid: GONE, start: '1', domain, token: 'feedfacefeedface', at: Date.now() - ageMs }));
    };
    const tryHere = () => node(HERE, `const L = R('src', 'supervisors', 'lock.js');
const r = L.tryLock(${JSON.stringify(file)});
if (r) r();
console.log(JSON.stringify(!!r));`);
    hold(THERE, 0);
    const fresh = tryHere();
    hold(THERE, 31000);
    const stale = tryHere();
    hold(HERE, 0);
    const local = tryHere();
    eq([fresh, stale, local], [false, true, true],
      'a holder on another machine, whose pid names nothing here, keeps the lock until it is stale; one of this machine whose process is gone does not');
    const written = node(THERE, `const L = R('src', 'supervisors', 'lock.js');
const fs = require('fs');
console.log(JSON.stringify(L.withLock(${JSON.stringify(file)}, () => { L.writeLocked(${JSON.stringify(file)}, 'x'); return JSON.parse(fs.readFileSync(${JSON.stringify(file)} + '.lock/owner.json', 'utf8')).domain; })));`);
    eq(written, THERE, 'a holder writes its machine into the lock');
  }

  /* ── OpenCode's Python on each machine ── */
  {
    const scripts = tmp('core-machines-scripts');
    const shipped = path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'hooks');
    for (const f of fs.readdirSync(shipped).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shipped, f), path.join(scripts, f));
    /* What findPython gives: python3 on one machine, only another Python on the second, none on the third. */
    const PY3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.12' };
    const ONLY_PYTHON = { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' };
    const C = 'linux:cccccccccccccccccccccccccccccccc:pid:[4026531836]', D = 'linux:dddddddddddddddddddddddddddddddd:pid:[4026531836]';
    /* A window's pass on one machine: the record written, or marked as rewritten when it is the same. */
    const pass = (domain, python) => node(domain, `const workplan = R('chat', 'src', 'workplan', 'index.js');
console.log(JSON.stringify(workplan.writeLauncher(${JSON.stringify(python)}, ${JSON.stringify(scripts)})));`);
    /* The plugin is one file OpenCode loads; its launcher() is read here with a line added that hands it out. */
    const plugin = path.join(tmp('core-machines-plugin'), 'index.js');
    fs.writeFileSync(plugin, `${fs.readFileSync(path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'index.js'), 'utf8')}\nmodule.exports.launcherFor = launcher;\n`);
    const started = (domain) => node(domain, `console.log(JSON.stringify(require(${JSON.stringify(plugin)}).launcherFor(${JSON.stringify(scripts)})));`);
    const first = [pass(HERE, PY3), pass(THERE, ONLY_PYTHON), pass(C, null)];
    const mine = path.join(scripts, 'pythons', nameOf(HERE));
    const old = new Date(Date.now() - 40 * 86400e3);
    fs.utimesSync(mine, old, old);
    const again = [pass(HERE, PY3), pass(THERE, ONLY_PYTHON), pass(C, null)];
    eq([first, again, fs.readdirSync(path.join(scripts, 'pythons')).sort(), Date.now() - fs.statSync(mine).mtimeMs < 60e3],
      [[true, true, true], [false, false, false], [HERE, THERE, C].map(nameOf).sort(), true],
      'each machine keeps its own record, written once and then marked as rewritten on a pass once it is an hour old, so another machine never takes it for one nobody uses');
    eq([started(HERE), started(THERE), started(C), started(D)], [['python3'], ['/opt/py/bin/python'], null, ['python3']],
      'the plugin on each machine starts the first line of that machine\'s record, none on a machine whose record is empty, and python3 on one '
        + 'with no record');
    fs.writeFileSync(path.join(scripts, 'launcher.json'), JSON.stringify({ row: ['/old/build/python'] }));
    eq([started(HERE), started(D)], [['python3'], ['/old/build/python']], 'launcher.json, as earlier builds wrote it, counts only for a machine with no record');
    const python = ['python3', 'python'].find((x) => cp.spawnSync(x, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
    if (!python) note('no Python 3.7 or later here: plan_common.launcher() on each machine was not checked');
    else {
      const py = (domain) => {
        const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(scripts)})\nimport plan_common\nprint(json.dumps(plan_common.launcher()))`],
          { encoding: 'utf8', env: { ...process.env, AGENT_WORK_PLAN_PID_DOMAIN: domain, PYTHONDONTWRITEBYTECODE: '1' } });
        try { return JSON.parse(r.stdout); } catch (_) { return r.stderr.slice(-400); }
      };
      eq([py(HERE), py(THERE)], [['python3'], ['python']], 'and the scripts name each machine\'s Python in the commands they show');
    }
  }

  /* ── A message request and the machine that takes it ── */
  {
    const mail = tmp('core-machines-mail');
    const messages = require(path.join(root, 'src', 'messages.js'));
    const take = (request, age) => node(HERE, `const messages = R('src', 'messages.js');
const fs = require('fs');
const at = Date.now() - ${age};
const key = messages.writeRequest(${JSON.stringify(mail)}, ${JSON.stringify(request)}, at);
const source = { id: 'src', features: ['messages'] };
const registry = { get: (id) => (id === 'src' ? source : null), entry: () => null };
const later = () => 0;
const box = messages.createMessages({ home: ${JSON.stringify(mail)}, registry, deliver: async () => ({ outcome: 'submitted' }), showsSender: () => true, later, cancel: () => {} });
box.pump();
const taken = !fs.existsSync(path.join(${JSON.stringify(mail)}, 'messages', key + '.json'));
try { fs.unlinkSync(path.join(${JSON.stringify(mail)}, 'messages', key + '.json')); } catch (_) {}
box.dispose();
console.log(JSON.stringify(taken));`);
    const from = { sourceId: 'src', sessionId: 'ses_sender00000000000000' };
    const list = (domain) => Object.assign({ kind: 'list', from }, domain ? { domain } : {});
    eq([take(list(HERE), 0), take(list(THERE), 0), take(list(THERE), messages.ELSEWHERE_LATER_MS + 500), take(list(''), 0)], [true, false, true, true],
      'a window takes a request written on its own machine at once, one written on another machine only once that machine had the time to, and one '
        + 'without a machine as before');
    const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
    if (!python) note('no Python 3.7 or later here: the machine messaging.py writes into a request was not checked');
    else {
      const hooks = path.join(root, 'chat', 'opencode-plugin', 'agent-work-plan', 'hooks');
      const asked = tmp('core-machines-asked');
      const spy = cp.spawnSync(python, ['-B', '-c', `import json, os, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\nimport messaging as M
seen = []
real = M.write_atomic
def keep(path, text):
    seen.append(json.loads(text))
    real(path, text)
M.write_atomic = keep
M.request_message('list', 'ses_sender00000000000000', home=${JSON.stringify(asked)}, wait=0.1)
print(json.dumps(seen[0].get('domain')))`], { encoding: 'utf8', env: { ...process.env, AGENT_WORK_PLAN_PID_DOMAIN: THERE, PYTHONDONTWRITEBYTECODE: '1' } });
      let domain = null;
      try { domain = JSON.parse(spy.stdout); } catch (_) { domain = spy.stderr.slice(-400); }
      eq(domain, THERE, 'the request messaging.py writes names the machine it runs on, the sender\'s');
    }
  }

  /* ── A supervisor request claimed on another machine ── */
  {
    const table = tmp('core-machines-relay');
    const relayDir = path.join(table, 'relay');
    fs.mkdirSync(relayDir, { recursive: true });
    const claim = (n, suffix, ageMs) => {
      const id = ID(n);
      fs.writeFileSync(path.join(relayDir, `${id}.taken-${GONE}${suffix}`), JSON.stringify({ id, action: 'send', to: 'x', from: 'y', at: Date.now() - ageMs }));
      return id;
    };
    const fresh = claim(3, `-${nameOf(THERE)}`, 0);
    const old = claim(4, `-${nameOf(THERE)}`, 61000);
    const mine = claim(5, `-${nameOf(HERE)}`, 0);
    const plain = claim(6, '', 0);
    const left = node(HERE, `const relay = R('src', 'supervisors', 'relay.js');
const r = relay.create({ dir: ${JSON.stringify(table)}, pid: process.pid, showsKey: () => false, log: () => {} });
r.take().then(() => console.log(JSON.stringify(require('fs').readdirSync(${JSON.stringify(relayDir)}).sort())));`);
    eq(left, [`${fresh}.taken-${GONE}-${nameOf(THERE)}`, `${mine}.v4.json`, `${old}.result.json`, `${plain}.v4.json`].sort(),
      'a fresh claim of another machine is left to it, and only an old one is answered; a claim of this machine, or one without a machine, whose '
        + 'process is gone is handed back for another window as before');
  }
};
