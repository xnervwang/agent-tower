// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What test/check.js compares of the real home folder before and after the suite (test/lib/real-home.js snapshot() and
 * changed()), on a made-up home folder: the files of the hosts and runners running on the machine, under
 * ~/.agent-tower/run/, the engines' state under ~/.agent-tower/engines/, and what Python compiles beside an installed
 * plugin's hooks (__pycache__ folders, .pyc files) are left out, since the user's own host, windows and conversations go
 * on writing them while the suite runs. A file changed, added or removed anywhere else under ~/.agent-tower
 * is named, including in folders called run or engines deeper down, and so is a work plan plugin's entry in Claude
 * Code's settings.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { snapshot, changed } = require(path.join(root, 'test', 'lib', 'real-home.js'));
  const home = tmp('account-home');
  const at = (...p) => path.join(home, '.agent-tower', ...p);
  const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  const out = at('run', 'machine', 'runners', 'r1', 'out-0.log');
  put(out, 'first\n');
  put(at('run', 'machine', 'instances', 'i1', 'state.json'), '{}');
  put(at('host', '1.0.0-abc', 'host.js'), 'x');
  put(at('runtime', 'n1', 'node'), 'n');
  const titles = at('engines', 'claude', 'claude-titles-back.json');
  put(titles, '{}');
  const before = snapshot(home);
  eq(changed(before, home), '', 'nothing changed: nothing named');

  fs.appendFileSync(out, 'more\n');
  put(at('run', 'machine', 'runners', 'r2', 'out-0.log'), 'a new runner');
  fs.rmSync(at('run', 'machine', 'instances', 'i1'), { recursive: true, force: true });
  put(at('run', 'other-machine', 'host.lock', 'id'), 'h');
  eq(changed(before, home), '', 'files of the hosts and runners under ~/.agent-tower/run/ written to, added and removed: not named');

  fs.writeFileSync(titles, '{"a":1}');
  put(at('engines', 'claude', 'reply-figures', 's1.json'), '{}');
  put(at('engines', 'codex', 'state.json'), '{}');
  eq(changed(before, home), '', 'engine state written or added under ~/.agent-tower/engines/: not named');

  fs.writeFileSync(at('host', '1.0.0-abc', 'host.js'), 'changed');
  eq(changed(before, home), '~/.agent-tower/host/1.0.0-abc/host.js', 'a file changed under ~/.agent-tower outside run/: named');
  fs.writeFileSync(at('host', '1.0.0-abc', 'host.js'), 'x');
  const back = snapshot(home);

  put(at('host', '1.0.0-abc', 'run', 'x.json'), '1');
  put(at('host', '1.0.0-abc', 'engines', 'y.json'), '1');
  eq(changed(back, home).split(', ').sort(), ['~/.agent-tower/host/1.0.0-abc/engines/y.json', '~/.agent-tower/host/1.0.0-abc/run/x.json'],
    'files added to run/ and engines/ folders deeper inside ~/.agent-tower: named');

  const added = snapshot(home);
  fs.rmSync(at('runtime', 'n1'), { recursive: true, force: true });
  eq(changed(added, home), '~/.agent-tower/runtime/n1/node', 'a file removed under ~/.agent-tower outside run/: named');

  const hooks = at('marketplace', 'claude', 'agent-work-plan', 'hooks');
  put(path.join(hooks, 'peeking.py'), 'x');
  const compiled = snapshot(home);
  put(path.join(hooks, '__pycache__', 'peeking.cpython-37.pyc'), 'c');
  put(path.join(hooks, 'legacy.pyc'), 'c');
  eq(changed(compiled, home), '', 'Python\'s compiled files written beside an installed plugin\'s hooks: not named');
  fs.writeFileSync(path.join(hooks, 'peeking.py'), 'changed');
  eq(changed(compiled, home), '~/.agent-tower/marketplace/claude/agent-work-plan/hooks/peeking.py', 'a hook\'s source changed beside them: named');

  const plain = snapshot(home);
  put(path.join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@agent-tower': true } }));
  eq(changed(plain, home), 'Claude Code\'s enabled plugins entries', 'a work plan plugin enabled in Claude Code\'s settings: named');
};
