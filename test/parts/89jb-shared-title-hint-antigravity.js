// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The injection's reminder to keep the title up to date (inject-work-plan.py TITLE_HINT) is not given to an Antigravity
 * conversation: Antigravity cannot rename one over ACP, so its plugin has no retitle skill for the reminder to name
 * (plan_agent.RENAMES). With Codex's plan_agent.py the same plan brings it, as 89j-shared-title-hint checks in full.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const HINT = /Rename this conversation|retitle skill/;

module.exports = async ({ eq, note, tmp, root }) => {
  const shared = path.join(root, 'shared', 'plugin');
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the title reminder of an Antigravity conversation was not checked'); return; }
  const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, '+00:00');
  const nodes = [{ title: 'Ship it', state: 'doing', note: 'Building' }, { title: 'Later', state: 'todo' }];
  const seen = {};
  for (const agent of ['codex', 'antigravity']) {
    const hooks = path.join(tmp(`agy-hint-hooks-${agent}`), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
    const data = tmp(`agy-hint-${agent}`);
    const file = path.join(data, `${SID}.json`);
    fs.writeFileSync(file, JSON.stringify({ nodes }));
    let n = 0;
    const inject = () => {
      const r = cp.spawnSync(python, ['-B', path.join(hooks, 'inject-work-plan.py'), data],
        { input: JSON.stringify({ session_id: SID, turn_id: `t${++n}`, hook_event_name: 'UserPromptSubmit' }), encoding: 'utf8',
          env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', AGENT_TOWER_SUPERVISORS: tmp(`agy-hint-sup-${agent}`) } });
      if (r.status !== 0) return `exit ${r.status}: ${r.stderr.slice(-300)}`;
      try { return JSON.parse(r.stdout).hookSpecificOutput.additionalContext; } catch (_) { return r.stdout.trim() ? 'not JSON' : ''; }
    };
    const first = inject();
    fs.writeFileSync(file.replace(/\.json$/, '.compacted'), iso(Date.now() / 1000));
    const compacted = inject();
    fs.writeFileSync(file, JSON.stringify({ nodes: nodes.concat([{ title: 'Port the parser', state: 'todo' }]) }));
    const grown = inject();
    seen[agent] = [first, compacted, grown].map((t) => [t.length > 0, HINT.test(t)]);
  }
  eq(seen.codex, [[true, false], [true, true], [true, true]],
    'with Codex\'s plan_agent.py the injection after a compaction and after a new top-level row reminds the conversation of its title');
  eq(seen.antigravity, [[true, false], [true, false], [true, false]],
    'with Antigravity\'s, the same injections show the plan with no reminder to rename the conversation');
};
