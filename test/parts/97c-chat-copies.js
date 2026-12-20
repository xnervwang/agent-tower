// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages ship copies of Agent Tower's shared files: the work plan plugin's Python, the page fragments and a few
 * host modules, because shared/ is not packed and the plugin is copied into the agent's folder as one directory.
 * shared/copies.json lists them and build/copies.js writes them; a change goes into the source, then node
 * build/copies.js copies it over. Here: the OpenCode plugin's copies and the copies outside the plugins are what it
 * writes, and build/copies.js itself, on a made-up repository, makes and reports what the list says.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const copies = require(path.join(root, 'build', 'copies.js'));
  const ours = copies.list(root).filter((c) => !/^chat\/(claude|codex)-plugin\//.test(c.path));
  const off = copies.check(root).filter((p) => !/^chat\/(claude|codex)-plugin\//.test(p));
  eq([ours.length > 0, off], [true, []], `the chat's ${ours.length} copies outside the Claude Code and Codex plugins are what node build/copies.js writes`);
  eq(fs.readdirSync(path.join(root, 'chat', 'opencode-plugin', 'skills')).sort(),
    ours.filter((c) => c.fill && c.path.startsWith('chat/opencode-plugin/skills/')).map((c) => c.path.split('/').slice(-2)[0]).sort(),
    'the OpenCode plugin has no skill the list does not fill');

  /* A made-up repository: two shared hooks, an agent's own script and fills, a vendored folder and one plain copy. */
  const dir = tmp('copies');
  const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  put('shared/plugin/hooks/a.py', 'a\n');
  put('shared/plugin/hooks/b.py', 'b\n');
  put('shared/plugin/x/plan_agent.py', 'x\n');
  put('shared/plugin/x/s-skill.txt', '# a comment\n=== who\nX conversations.\n');
  put('shared/plugin/skills/s/SKILL.md', 'Use it.\n{{who}}\n');
  put('shared/vendor/v/LICENSE', 'MIT\n');
  put('shared/vendor/v/v/core.py', 'core\n');
  put('shared/page/p.js', 'p\n');
  put('shared/copies.json', JSON.stringify({
    plugins: { x: { to: 'out/x', hooks: ['*'], except: ['b.py'], own: ['x/*'], skills: ['s'], vendor: ['v'] } },
    files: [['shared/page/p.js', 'out/p.js']],
  }));
  const paths = copies.list(dir).map((c) => c.path);
  const before = copies.check(dir);
  const wrote = copies.write(dir);
  const skill = fs.readFileSync(path.join(dir, 'out/x/skills/s/SKILL.md'), 'utf8');
  const after = copies.check(dir);
  put('out/x/hooks/a.py', 'edited in place\n');
  put('out/x/skills/s/SKILL.md', 'Use it.\nY conversations.\n');
  eq([paths, before.length, wrote, skill, after, copies.check(dir)],
    [['out/p.js', 'out/x/hooks/a.py', 'out/x/hooks/plan_agent.py', 'out/x/skills/s/SKILL.md', 'out/x/vendor/v/LICENSE.txt', 'out/x/vendor/v/v/core.py'],
      6, ['out/p.js', 'out/x/hooks/a.py', 'out/x/hooks/plan_agent.py', 'out/x/skills/s/SKILL.md', 'out/x/vendor/v/LICENSE.txt', 'out/x/vendor/v/v/core.py'],
      'Use it.\nX conversations.\n', [],
      ['out/x/hooks/a.py: differs from shared/plugin/hooks/a.py', 'out/x/skills/s/SKILL.md: differs from shared/plugin/skills/s/SKILL.md filled from shared/plugin/x/s-skill.txt']],
    'build/copies.js lists "*" less the excepted hooks, the agent\'s own scripts without its fills, its filled skills and the vendored folder with '
      + 'LICENSE as LICENSE.txt; it reports each missing copy, writes them, and then reports a copy edited in place and a skill whose text is not its fill');

  put('shared/copies.json', JSON.stringify({ plugins: { x: { to: 'out/x', hooks: ['a.py'] } }, files: [['shared/page/p.js', 'out/x/hooks/a.py']] }));
  let twice = '';
  try { copies.list(dir); } catch (e) { twice = e.message; }
  eq(twice, 'shared/copies.json makes out/x/hooks/a.py twice', 'and a list that makes one copy from two entries is refused');
};
