// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/check.js, copied into a stand-in repository, fails a part that leaves source-ids.json in the run's shared folder
 * and takes the file away, so the part after it reads the shared folder as it was; a part that writes the file and takes
 * it away itself passes.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const repo = tmp('check-source-ids-repo');
  for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
  for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.py'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.py'));
  const file = "require('path').join(process.env.AGENT_WORK_PLAN_HOME, 'source-ids.json')";
  const write = `require('fs').mkdirSync(process.env.AGENT_WORK_PLAN_HOME, { recursive: true }); require('fs').writeFileSync(${file}, '{"format":1,"opencode":"opencode"}');`;
  const parts = {
    'a-leaves': `module.exports = ({ ok }) => { ${write} ok('a wrote it'); };`,
    'b-reads': `module.exports = ({ ok, bad }) => { if (require('fs').existsSync(${file})) bad('b finds source-ids.json'); else ok('b finds no source-ids.json'); };`,
    'c-tidies': `module.exports = ({ ok }) => { ${write} require('fs').rmSync(${file}); ok('c wrote it and took it away'); };`,
  };
  for (const [name, body] of Object.entries(parts)) fs.writeFileSync(path.join(repo, 'test', 'parts', `${name}.js`), `'use strict';\n${body}\n`);
  const env = { ...process.env };
  delete env.AGENT_TOWER_CHECK_SHARDS;
  const r = cp.spawnSync(process.execPath, [path.join(repo, 'test', 'check.js'), '--parts', 'a-leaves,b-reads,c-tidies'], { encoding: 'utf8', env, timeout: 60000 });
  const out = {};
  let at = null;
  for (const line of String(r.stdout).split('\n')) {
    const h = /^── (.+)$/.exec(line);
    if (h) { at = h[1]; out[at] = []; continue; }
    if (at && /^(ok|FAIL) /.test(line.trim())) out[at].push(line.trim());
  }
  eq([r.status, (out['a-leaves'] || []).filter((l) => l.startsWith('FAIL')).map((l) => /source-ids\.json in the run's shared folder/.test(l))], [1, [true]],
    'a part that leaves source-ids.json in the shared folder fails, under its own name');
  eq(out['b-reads'], ['ok    b finds no source-ids.json'], 'and the part after it finds the shared folder without it');
  eq(out['c-tidies'], ['ok    c wrote it and took it away'], 'a part that takes the file away itself passes');
};
