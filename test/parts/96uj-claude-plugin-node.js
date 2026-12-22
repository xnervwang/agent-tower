// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The registration chat/src/claude-workplan/index.js gives the work plan plugin for Claude Code starts Node, and only
 * Node: the plugin ships every hook as node with a .js, and a staged copy starts each through Agent Tower's Node
 * launcher by its full path, with no `args`, on Linux, macOS and Windows, and holds no .py, run-python.sh or
 * launcher.json; on Windows the launcher is written as the one word Git Bash and PowerShell both read. Staging stops,
 * rather than fall back to Python, while a hook's script or any Python file of the plugin has no Node form. And every
 * script the plugin's hooks.json names, run-event runs for an event, and its skills have the model run, has its Node
 * form beside it in chat/claude-plugin/agent-work-plan/hooks/, so that the plugin as it ships can be staged.
 */
const fs = require('fs');
const path = require('path');

/* The scripts the plugin's skills have the model run, by name. */
const MODEL_RUNS = ['plan-row', 'message', 'resources', 'retitle', 'schedule-task', 'skill-search', 'steward-relay', 'steward-peek'];

module.exports = async ({ eq, tmp, root }) => {
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
  const shipped = path.join(root, 'chat', 'claude-plugin');
  const hooksDir = path.join(shipped, 'agent-work-plan', 'hooks');
  const commandsOf = (dir) => Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'agent-work-plan', 'hooks', 'hooks.json'), 'utf8')).hooks || {})
    .flatMap((groups) => groups.flatMap((g) => g.hooks || []));
  const NAMES_PY = /\.py(?![A-Za-z0-9_])|run-python\.sh|python3/;

  const shippedHooks = commandsOf(shipped);
  eq(shippedHooks.filter((h) => !/^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/[A-Za-z0-9_.-]+\.js"( "[^"]*")*$/.test(h.command) || h.args !== undefined), [],
    'every hook the plugin ships is node with a .js of its hooks folder');

  /* The scripts the plugin registers and runs. */
  const scripts = [...new Set([
    ...shippedHooks.map((h) => (/\/hooks\/([A-Za-z0-9_.-]+)\.js"/.exec(h.command) || [])[1] || `(a command of another form: ${h.command})`),
    ...MODEL_RUNS,
  ])].sort();
  eq(scripts.filter((n) => !fs.existsSync(path.join(hooksDir, `${n}.js`))), [],
    `every script the plugin registers or has the model run has its Node form beside it (${scripts.length} scripts: ${scripts.join(', ')})`);
  let table = [];
  try { table = [...new Set([...fs.readFileSync(path.join(hooksDir, 'run-event.js'), 'utf8').matchAll(/\['([A-Za-z0-9_.-]+)\.js', \d+\]/g)].map((m) => m[1]))].sort(); } catch (_) { table = ['(no run-event.js)']; }
  eq(table.filter((n) => !fs.existsSync(path.join(hooksDir, `${n}.js`))), [], `every script run-event runs has its Node form beside it (${table.join(', ')})`);
  eq(cw.withoutNode(shipped), [], 'every Python file of the plugin has its Node form beside it, so the plugin as it ships can be staged');

  /* A copy of the plugin with a placeholder beside each Python file that has no Node form yet. */
  const tree = path.join(tmp('claude-node-tree'), 'claude-plugin');
  fs.cpSync(shipped, tree, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
  const walk = (d, f) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, f); else f(p); } };
  walk(tree, (p) => { if (p.endsWith('.py') && !fs.existsSync(`${p.slice(0, -3)}.js`)) fs.writeFileSync(`${p.slice(0, -3)}.js`, '\n'); });

  for (const platform of ['linux', 'darwin', 'win32']) {
    const home = path.join(tmp(`claude-node-${platform}`), 'u s', '.agent-tower');
    const r = cw.stage({ from: tree, home, platform, configs: [] });
    const launcher = cw.launcherFor({ home, platform });
    const word = cw.programWord(launcher, platform);
    const got = commandsOf(cw.marketDir(home));
    eq([r.changed, got.length, got.filter((h) => h.args !== undefined || NAMES_PY.test(h.command))], [true, shippedHooks.length, []],
      `on ${platform} the staged copy has every hook, none in the exec form and none naming Python`);
    eq(got.filter((h) => !h.command.startsWith(`${word} "\${CLAUDE_PLUGIN_ROOT}/hooks/`) || !/\.js"/.test(h.command)), [],
      `on ${platform} each hook starts the launcher in the Agent Tower folder with a .js of the plugin`);
    const py = [];
    walk(cw.marketDir(home), (p) => { if (/\.py$|run-python\.sh$|launcher\.json$/.test(p)) py.push(path.relative(cw.marketDir(home), p)); });
    eq(py, [], `on ${platform} the staged copy holds no Python file`);
    const skills = [];
    walk(path.join(cw.marketDir(home), 'agent-work-plan', 'skills'), (p) => { if (NAMES_PY.test(fs.readFileSync(p, 'utf8'))) skills.push(path.relative(cw.marketDir(home), p)); });
    eq(skills, [], `on ${platform} no skill of the staged copy names Python or a .py`);
    const maintain = fs.readFileSync(path.join(cw.marketDir(home), 'agent-work-plan', 'skills', 'maintain', 'SKILL.md'), 'utf8');
    eq([maintain.includes(cw.SKILL_RUN), maintain.includes(cw.skillRun(launcher, platform))], [false, true],
      `on ${platform} the maintain skill says how to start the row command before a plan exists`);
  }

  /* The launcher's word on Windows: the path quoted from its second character on, which Git Bash and PowerShell both
     read as the one path, and a path neither reads alike is refused. */
  eq(cw.programWord('C:\\Users\\Ann Lee\\.agent-tower\\bin\\run-node.cmd', 'win32'), 'C":\\Users\\Ann Lee\\.agent-tower\\bin\\run-node.cmd"', 'a Windows path with a space');
  let refused = '';
  try { cw.programWord('C:\\Users\\a$b\\.agent-tower\\bin\\run-node.cmd', 'win32'); } catch (e) { refused = e.message; }
  eq(/reads? differently/.test(refused), true, 'a Windows path holding $ is refused');
  eq([cw.programWord('/home/ann/.agent-tower/bin/run-node', 'linux'), cw.programWord('/home/Ann Lee/.agent-tower/bin/run-node', 'linux')],
    ['/home/ann/.agent-tower/bin/run-node', "'/home/Ann Lee/.agent-tower/bin/run-node'"], 'on Linux a plain path is bare and one with a space is in single quotes');

  /* Staging stops while a registered script has no Node form, and while any Python file of the plugin has none: here a
     .py put in place of a hook script's .js. */
  const lacking = path.join(tmp('claude-node-lacking'), 'claude-plugin');
  fs.cpSync(tree, lacking, { recursive: true });
  const first = (/\/hooks\/([A-Za-z0-9_.-]+)\.js"/.exec(shippedHooks[0].command) || [])[1];
  fs.unlinkSync(path.join(lacking, 'agent-work-plan', 'hooks', `${first}.js`));
  fs.writeFileSync(path.join(lacking, 'agent-work-plan', 'hooks', `${first}.py`), '# its Python form\n');
  let stopped = '';
  try { cw.stage({ from: lacking, home: path.join(tmp('claude-node-stop'), '.agent-tower'), platform: 'linux', configs: [] }); } catch (e) { stopped = e.message; }
  eq(stopped.includes(`agent-work-plan/hooks/${first}.py`), true, 'a Python file with no Node form beside it stops the staging, which names it');
  const unregistered = path.join(tmp('claude-node-unreg'), 'claude-plugin');
  fs.cpSync(tree, unregistered, { recursive: true });
  fs.unlinkSync(path.join(unregistered, 'agent-work-plan', 'hooks', `${first}.js`));
  stopped = '';
  try { cw.stage({ from: unregistered, home: path.join(tmp('claude-node-stop2'), '.agent-tower'), platform: 'linux', configs: [] }); } catch (e) { stopped = e.message; }
  eq(stopped.includes(`hooks/${first}.js`) && /no Node form of the scripts its hooks start/.test(stopped), true, 'a hook whose script has no .js stops the staging, which names it');
};
