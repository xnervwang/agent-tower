// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The injection's reminder to keep the title up to date (inject-work-plan.js TITLE_HINT) is not given to an Antigravity
 * conversation: Antigravity cannot rename one over ACP, so its plugin has no retitle skill for the reminder to name
 * (plan_agent.RENAMES). With Codex's plan_agent.js the same plan brings it, as 89j-shared-title-hint checks in full. Each
 * runs in a copy of that agent's plugin (which node build/copies.js makes from shared/plugin/).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const HINT = /Rename this conversation|retitle skill/;

module.exports = async ({ eq, tmp, root }) => {
  const iso = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, '+00:00');
  const nodes = [{ title: 'Ship it', state: 'doing', note: 'Building' }, { title: 'Later', state: 'todo' }];
  const seen = {};
  for (const agent of ['codex', 'antigravity']) {
    const plugin = tmp(`agy-hint-plugin-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), plugin, { recursive: true });
    const hooks = path.join(plugin, 'hooks');
    const data = tmp(`agy-hint-${agent}`);
    const file = path.join(data, `${SID}.json`);
    fs.writeFileSync(file, JSON.stringify({ nodes }));
    let n = 0;
    const inject = () => {
      const r = cp.spawnSync(process.execPath, [path.join(hooks, 'inject-work-plan.js'), data],
        { input: JSON.stringify({ session_id: SID, turn_id: `t${++n}`, hook_event_name: 'UserPromptSubmit' }), encoding: 'utf8',
          env: { ...process.env, AGENT_TOWER_SUPERVISORS: tmp(`agy-hint-sup-${agent}`) } });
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
    'with Codex\'s plan_agent.js the injection after a compaction and after a new top-level row reminds the conversation of its title');
  eq(seen.antigravity, [[true, false], [true, false], [true, false]],
    'with Antigravity\'s, the same injections show the plan with no reminder to rename the conversation');
};
