// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Python files of an earlier copy of the work plan plugin for Claude Code (chat/src/claude-workplan/old-python.js):
 * a build whose copy registers Node, replacing a copy that registered Python while a Claude Code conversation that
 * started with it still runs, keeps that copy's .py files, run-python.sh, the machines' Python records and the vendored
 * .py beside its own, notes when it took the old copy's place, and does not stage again for them; the first staging
 * after no such conversation runs removes them all. A conversation is read from Claude Code's record of it,
 * <config>/sessions/<pid>.json: one of this machine holds the files while its process runs, one that started after the
 * switch does not, and one of another machine holds them until that machine notes it has none left or nothing has
 * written its record for a month. Copies whose only Python files are the machines' records lose them once nothing has
 * rewritten them for two hours, as an earlier build's window still open rewrites its own.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
  const old = require(path.join(root, 'chat', 'src', 'claude-workplan', 'old-python.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const procStart = require(path.join(root, 'src', 'supervisors', 'proc-start.js'));
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const exists = (p) => fs.existsSync(p);
  const own = pythons.ownDomain();

  /* The plugin as this build ships it, with a placeholder beside each Python file that has no Node form yet. */
  const tree = path.join(tmp('old-py-tree'), 'claude-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin'), tree, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
  const walk = (d, f) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, f); else f(p); } };
  walk(tree, (p) => { if (p.endsWith('.py') && !exists(`${p.slice(0, -3)}.js`)) fs.writeFileSync(`${p.slice(0, -3)}.js`, '\n'); });
  const NEW = { version: '2.1.0', installed: 2, build: 'bbbbbbbbbbbb', plugin: '2222222222222222' };

  /* The copy a build that ran Python staged, as 2.0.0 did on Linux: a .py beside each script of hooks/ and each module
     of vendor/skillfind/skillfind/, as that build carried them, and every hook run-python.sh with the script's .py. */
  function oldCopy(home) {
    const dir = cw.marketDir(home);
    fs.cpSync(tree, dir, { recursive: true });
    const hooks = path.join(dir, 'agent-work-plan', 'hooks');
    for (const n of fs.readdirSync(hooks)) {
      if (n.endsWith('.js') && !exists(path.join(hooks, `${n.slice(0, -3)}.py`))) write(path.join(hooks, `${n.slice(0, -3)}.py`), '# a script of a build that ran on Python\n');
    }
    const vendored = path.join(dir, 'agent-work-plan', 'vendor', 'skillfind', 'skillfind');
    for (const n of fs.readdirSync(vendored)) {
      if (n.endsWith('.js') && !exists(path.join(vendored, `${n.slice(0, -3)}.py`))) write(path.join(vendored, `${n.slice(0, -3)}.py`), '# a module of a build that ran on Python\n');
    }
    const file = path.join(hooks, 'hooks.json');
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const groups of Object.values(cfg.hooks)) for (const g of groups) for (const h of g.hooks) {
      h.command = h.command.replace(/^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([^"]+)\.js"/, '/bin/sh "${CLAUDE_PLUGIN_ROOT}/hooks/run-python.sh" "${CLAUDE_PLUGIN_ROOT}/hooks/$1.py"');
    }
    fs.writeFileSync(file, JSON.stringify(cfg));
    write(path.join(hooks, 'run-python.sh'), '#!/bin/sh\n');
    pythons.writeRecord(hooks, pythons.nameOf(own), { launcher: ['python3'], executable: '/usr/bin/python3' });
    fs.writeFileSync(path.join(dir, cw.STAGED_BY), JSON.stringify({ version: '2.0.0', installed: 1 }));
    return dir;
  }
  const pyFiles = (dir) => { const out = []; walk(dir, (p) => { if (old.isLeftover(path.relative(dir, p))) out.push(path.relative(dir, p).split(path.sep).join('/')); }); return out.sort(); };
  /* Claude Code's record of a running conversation in folder `config`. */
  const session = (config, pid, fields) => write(path.join(config, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: '00000000-0000-4000-8000-000000000001', ...fields }));

  /* A conversation of this machine that started with the old copy, played by a process of this check. */
  const home = path.join(tmp('old-py-home'), '.agent-tower');
  const config = tmp('old-py-config');
  const before = pyFiles(oldCopy(home));
  const kid = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  try {
    session(config, kid.pid, { startedAt: Date.now() - 60000, procStart: procStart.startOf(kid.pid) || undefined, pidDomain: own });
    const first = cw.stage({ from: tree, home, build: NEW, configs: [config] });
    const dir = cw.marketDir(home);
    eq([first.changed, first.python && first.python.state, old.registersPython(dir)], [true, 'running', false],
      'the Node copy takes the place of the Python one, and keeps its Python files while its conversation runs');
    eq(pyFiles(dir), before, 'every Python file of the old copy is kept: the .py, run-python.sh, the machine\'s Python record');
    eq(before.some((r) => r.endsWith('hooks/run-python.sh')) && before.some((r) => r.includes('/pythons/')) && before.some((r) => r.startsWith('agent-work-plan/vendor/')), true,
      'those include run-python.sh, the Python records and the vendored .py');
    const since = JSON.parse(fs.readFileSync(path.join(dir, old.SINCE_FILE), 'utf8')).at;
    eq(since > 0 && since <= Date.now(), true, 'the copy notes when it took the old one\'s place');
    const again = cw.stage({ from: tree, home, build: NEW, configs: [config] });
    eq([again.changed, again.python.state], [false, 'running'], 'the kept files are not a change of the copy: it is not staged again');

    /* A conversation that started after the switch read the Node copy and holds nothing. */
    session(config, process.pid, { startedAt: since + 1, procStart: procStart.startOf(process.pid) || undefined, pidDomain: own });
    kid.kill('SIGKILL');
    await new Promise((resolve) => kid.once('exit', resolve));
    const done = cw.stage({ from: tree, home, build: NEW, configs: [config] });
    eq([done.changed, done.python.state, done.python.removed > 0, pyFiles(dir), exists(path.join(dir, old.SINCE_FILE))], [false, 'removed', true, [], false],
      'once no conversation that started with the old copy runs, its Python files and the note go');
    eq(cw.stage({ from: tree, home, build: NEW, configs: [config] }).python.state, 'none', 'and nothing is left to do');
  } finally { try { kid.kill('SIGKILL'); } catch (_) { /* gone */ } }

  /* Another machine sharing the home folder: its processes cannot be looked at from here. */
  const OTHER = 'linux:' + 'f'.repeat(32) + ':pid:[4026531836]';
  const home2 = path.join(tmp('old-py-home2'), '.agent-tower');
  const config2 = tmp('old-py-config2');
  oldCopy(home2);
  session(config2, 4242, { startedAt: Date.now() - 60000, procStart: '1', pidDomain: OTHER });
  const held = cw.stage({ from: tree, home: home2, build: NEW, configs: [config2] });
  eq([held.changed, held.python.state], [true, 'other machines'], 'a conversation of another machine that started before the switch holds the files');
  const dir2 = cw.marketDir(home2);
  const at2 = JSON.parse(fs.readFileSync(path.join(dir2, old.SINCE_FILE), 'utf8')).at;
  eq(exists(path.join(dir2, old.clearFile(pythons.nameOf(own)))), true, 'this machine notes that none of its own such conversations runs');
  fs.writeFileSync(path.join(dir2, old.clearFile(pythons.nameOf(OTHER))), JSON.stringify({ at: at2 - 1 }));
  eq(cw.stage({ from: tree, home: home2, build: NEW, configs: [config2] }).python.state, 'other machines', 'a note of that machine for another switch does not count');
  fs.writeFileSync(path.join(dir2, old.clearFile(pythons.nameOf(OTHER))), JSON.stringify({ at: at2 }));
  eq([cw.stage({ from: tree, home: home2, build: NEW, configs: [config2] }).python.state, pyFiles(dir2)], ['removed', []],
    'once that machine notes it has none left, the files go');

  const home3 = path.join(tmp('old-py-home3'), '.agent-tower');
  const config3 = tmp('old-py-config3');
  oldCopy(home3);
  session(config3, 4243, { startedAt: Date.now() - 60000, procStart: '1', pidDomain: OTHER });
  eq(cw.stage({ from: tree, home: home3, build: NEW, configs: [config3] }).python.state, 'other machines', 'held by the other machine\'s record');
  const stale = new Date(Date.now() - old.RECORD_TTL_MS - 60000);
  fs.utimesSync(path.join(config3, 'sessions', '4243.json'), stale, stale);
  eq(cw.stage({ from: tree, home: home3, build: NEW, configs: [config3] }).python.state, 'removed', 'a record of another machine nothing wrote for a month no longer holds them');

  /* A copy whose only Python files are the machines' records, which an earlier build's window still writes into the
     copy in place, keeps those something rewrote in the last RECORD_KEEP_MS, so that window does not make its record
     again at each pass; launcher.json and a record nothing rewrote for that long go at once. */
  const home4 = path.join(tmp('old-py-home4'), '.agent-tower');
  cw.stage({ from: tree, home: home4, build: NEW, configs: [] });
  const hooks4 = path.join(cw.marketDir(home4), 'agent-work-plan', 'hooks');
  const mine4 = path.join(hooks4, pythons.DIR, pythons.nameOf(own));
  const gone4 = path.join(hooks4, pythons.DIR, 'linux-host-gone-1');
  pythons.writeRecord(hooks4, pythons.nameOf(own), { launcher: ['python3'], executable: '/usr/bin/python3' });
  write(gone4, 'python3\npython3\n');
  write(path.join(hooks4, old.LAUNCHER_JSON), '{"row": ["python3"]}\n');
  const long = new Date(Date.now() - old.RECORD_KEEP_MS - 60000);
  fs.utimesSync(gone4, long, long);
  const kept4 = cw.stage({ from: tree, home: home4, build: NEW, configs: [] }).python;
  eq([kept4.state, kept4.removed, pyFiles(cw.marketDir(home4))], ['rewritten', 2, [`agent-work-plan/hooks/${pythons.DIR}/${pythons.nameOf(own)}`]],
    'a machine\'s Python record with no .py beside it that was rewritten lately stays, and launcher.json and a record nothing rewrote for longer go');
  eq([cw.stage({ from: tree, home: home4, build: NEW, configs: [] }).python.state, exists(mine4)], ['rewritten', true], 'and it stays at the next staging');
  fs.utimesSync(mine4, long, long);
  eq([cw.stage({ from: tree, home: home4, build: NEW, configs: [] }).python, pyFiles(cw.marketDir(home4))], [{ state: 'removed', removed: 1 }, []],
    'once nothing has rewritten it for RECORD_KEEP_MS it goes');
  eq(old.RECORD_KEEP_MS, 2 * pythons.MARK_EVERY_MS, 'twice the time after which a window of a build that writes the record marks it as rewritten');
};
