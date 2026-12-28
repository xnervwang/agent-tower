// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plans of the work plan plugin for Codex that no registration points to, brought into this extension's plan
 * directory once its copy is installed or found installed (src/engines/codex/plugin.js takeLeftPlans): the folders
 * uninstalls copy the plans into, <CODEX_HOME>/agent-work-plan-plans-<time>/, each taken once, a conversation coming
 * whole from the newest copy with a plan and only where the plan directory has no plan of it; and the data folder of the
 * copy the extension this one replaces installed under an earlier name, taken over as plugin-strays.js takeOverPlans
 * does once neither config.toml nor an installed extension keeps it. Against the stand-in app-server with the answers
 * for plugins (test/fake-codex/plugin.js).
 */
const fs = require('fs');
const path = require('path');

function makeTree(dir) {
  const w = (rel, text) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('.agents/plugins/marketplace.json', JSON.stringify({ name: 'agent-tower', owner: { name: 'test' }, plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version: '1.0.0' }] }));
  w('agent-work-plan/.codex-plugin/plugin.json', JSON.stringify({ name: 'agent-work-plan', version: '1.0.0', hooks: './hooks/hooks.json' }));
  w('agent-work-plan/hooks/hooks.json', JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py"', timeout: 30 }] }] } }));
  w('agent-work-plan/hooks/run-event.py', 'import sys\n');
  w('agent-work-plan/hooks/run-event.js', '\n');
  return dir;
}

const BASE = Math.floor(Date.now() / 1000) - 100000;
function put(file, text, sec) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const t = new Date((BASE + sec) * 1000);
  fs.utimesSync(file, t, t);
}
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
/* Every file under `d` with its content and modification time, so that a run that changes nothing is told apart; the
   machines' Python files, which every install marks as rewritten, are left out, and so are the files of the wait for
   the old Python files to go (src/engines/codex/plugin-python.js lookAtOldPython), which follow this machine's codex
   processes: on a machine with none the second install marks that wait done. test/parts/96zf3-codex-old-python.js
   checks the wait with stand-in process lists. */
const listing = (d) => {
  const out = [];
  const walk = (x, rel) => {
    let list = [];
    try { list = fs.readdirSync(x, { withFileTypes: true }); } catch (_) { return; }
    for (const e of list) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(x, e.name), r);
      else out.push(`${r}=${fs.readFileSync(path.join(x, e.name), 'utf8')}@${fs.statSync(path.join(x, e.name)).mtimeMs}`);
    }
  };
  walk(d, '');
  const old = require(path.join(__dirname, '..', '..', 'src', 'engines', 'codex', 'plugin-python.js'));
  const waits = (f) => f.startsWith(`${old.LEFT_FILE}=`) || f.startsWith(old.CLEAR_PREFIX) || f.startsWith(`${old.PYCACHE}/`);
  return out.filter((f) => !f.startsWith('pythons/') && !waits(f)).sort();
};

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const tree = makeTree(path.join(tmp('codex-copies-tree'), 'codex-plugin'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const engineFor = (home) => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer],
    env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home } }], env: process.env, agentTowerHome: tmp('codex-copies-aph') });
  const [A, B, C, D] = ['a1', 'b2', 'c3', 'd4'].map((s) => `01a2f000-0000-7000-8000-0000000000${s}`);

  await section('the folders uninstalls copied the plans into', async () => {
    const home = tmp('codex-copies-home');
    const ours = names.planDir(home);
    const older = path.join(home, 'agent-work-plan-plans-2020-01-05T10-00-00-000Z');
    const newer = path.join(home, 'agent-work-plan-plans-2020-02-07T09-30-15-250Z');
    /* The older copy, as the extension this one replaces leaves it: the plan directory's JSON files at its top. */
    put(path.join(older, `${A}.json`), '{"nodes":[{"title":"a, older"}]}', 1000);
    put(path.join(older, `${A}.title.json`), '{"title":"A older"}', 1000);
    put(path.join(older, `${B}.json`), '{"nodes":[{"title":"b, from the copy"}]}', 1000);
    put(path.join(older, `${C}.json`), '{"nodes":[{"title":"c"}]}', 1000);
    put(path.join(older, `${C}.title.json`), '{"title":"C older"}', 1000);
    put(path.join(older, 'WHAT-THIS-IS.txt'), 'note', 1000);
    /* The newer one, as this extension's own uninstall leaves it: whole groups, side files and closed rows with them. */
    put(path.join(newer, `${A}.json`), '{"nodes":[{"title":"a, newer"}]}', 2000);
    put(path.join(newer, `${A}.title.json`), '{"title":"A newer"}', 2000);
    put(path.join(newer, `${A}.wakeup`), 'at 9', 2000);
    put(path.join(newer, 'closed', `${A}.json`), '{"nodes":[]}', 2000);
    put(path.join(newer, `${C}.title.json`), '{"title":"C newer, no plan"}', 2000);
    put(path.join(newer, `${D}.json`), '{"nodes":[{"title":"d"}]}', 2000);
    put(path.join(newer, `${D}.reply.json`), '{"from":"the copy"}', 2000);
    put(path.join(newer, 'WHAT-THIS-IS.txt'), 'note', 2000);
    /* The plan directory already has B's plan, and of D only a file this extension writes beside a plan. */
    put(path.join(ours, `${B}.json`), '{"nodes":[{"title":"b, here"}]}', 500);
    put(path.join(ours, `${D}.reply.json`), '{"from":"here"}', 500);
    const copiesBefore = [listing(older), listing(newer)];
    const engine = engineFor(home);
    try {
      const done = await engine.installPlugin({ source: tree, python: null, load: true });
      const rec = JSON.parse(read(path.join(ours, 'taken-plan-copies.json')) || '{}');
      eq([done.loaded, done.took && done.took.copies, (rec.taken || []).map((t) => t.name), (rec.taken || []).map((t) => t.files)],
        [true, [path.basename(older), path.basename(newer)], [path.basename(older), path.basename(newer)], [2, 5]],
        'the install takes from both copies, oldest first, and names them with the files each gave in the plan directory');
      eq([read(path.join(ours, `${A}.json`)), read(path.join(ours, `${A}.title.json`)), read(path.join(ours, `${A}.wakeup`)), read(path.join(ours, 'closed', `${A}.json`)),
        fs.statSync(path.join(ours, `${A}.json`)).mtimeMs === fs.statSync(path.join(newer, `${A}.json`)).mtimeMs],
      ['{"nodes":[{"title":"a, newer"}]}', '{"title":"A newer"}', 'at 9', '{"nodes":[]}', true],
      'a conversation in both copies comes whole from the newer one, with its side files, closed rows and times');
      eq([read(path.join(ours, `${B}.json`)), read(path.join(ours, `${C}.json`)), read(path.join(ours, `${C}.title.json`)),
        read(path.join(ours, `${D}.json`)), read(path.join(ours, `${D}.reply.json`))],
      ['{"nodes":[{"title":"b, here"}]}', '{"nodes":[{"title":"c"}]}', '{"title":"C older"}', '{"nodes":[{"title":"d"}]}', '{"from":"here"}'],
      'a plan the directory has is not replaced, a conversation comes from the newest copy that has its plan, and a file already there stays');
      eq([listing(older), listing(newer), fs.existsSync(path.join(ours, 'WHAT-THIS-IS.txt'))], [...copiesBefore, false], 'the copies are left as they were');

      const after = listing(ours);
      const again = await engine.installPlugin({ source: tree, python: null, load: true });
      const st = await engine.pluginStatus({ source: tree });
      eq([listing(ours), 'took' in again, 'took' in st, st.installed.why], [after, false, false, 'current'],
        'installing again, or finding it installed, takes from neither copy again and changes no file');

      /* This extension's own uninstall, then Codex deleting the plan directory with the plugin, then an install. */
      const kept = (await engine.uninstallPlugin({ source: tree })).kept;
      fs.rmSync(ours, { recursive: true, force: true });
      const back = await engine.installPlugin({ source: tree, python: null, load: true });
      eq([path.dirname(kept) === home, (back.took && back.took.copies) || [], read(path.join(ours, `${A}.json`)), read(path.join(ours, `${B}.json`)), read(path.join(ours, `${D}.reply.json`))],
        [true, [path.basename(older), path.basename(newer), path.basename(kept)], '{"nodes":[{"title":"a, newer"}]}', '{"nodes":[{"title":"b, here"}]}', '{"from":"here"}'],
        'the copy this extension\'s own uninstall made is taken back by the next install, and wins as the newest');

      /* A copy that appears while this copy stays installed, as the replaced extension's uninstall leaves one. */
      const E = '01a2f000-0000-7000-8000-0000000000e7';
      const later = path.join(home, 'agent-work-plan-plans-2020-03-01T00-00-00-000Z');
      put(path.join(later, `${E}.json`), '{"nodes":[{"title":"e"}]}', 3000);
      const seen = await engine.pluginStatus({ source: tree });
      eq([seen.installed.why, seen.took && seen.took.copies, seen.took && seen.took.conversations, read(path.join(ours, `${E}.json`))],
        ['current', [path.basename(later)], [E], '{"nodes":[{"title":"e"}]}'], 'a copy that appears while the plugin is installed is taken when the status finds it installed');
    } finally { await engine.dispose(); }
  });

  await section('the data folder of the copy under the earlier name, registered nowhere', async () => {
    const strays = require(path.join(dir, 'plugin-strays.js'));
    const home = tmp('codex-earlier-home');
    const ours = names.planDir(home);
    const left = path.join(names.dataRoot(home), 'agent-work-plan-codex-extras');
    const T = '01a2f000-0000-7000-8000-0000000000e5';
    put(path.join(left, `${T}.json`), '{"nodes":[{"title":"under the earlier name"}]}', 1000);
    put(path.join(left, `${T}.title.json`), '{"title":"Earlier"}', 1000);
    put(path.join(left, 'closed', `${T}.json`), '{"nodes":[]}', 1000);
    put(path.join(left, 'config.json'), '{"enabled":true}', 1000);
    const home2 = tmp('codex-earlier-home2');
    const left2 = path.join(names.dataRoot(home2), 'agent-work-plan-codex-extras');
    put(path.join(names.dataRoot(home2), 'agent-work-plan-elsewhere', `${T}.json`), '{"nodes":[]}', 1000);
    const unnamed = path.join(names.dataRoot(home), 'agent-work-plan-elsewhere');
    put(path.join(unnamed, `${T.replace('e5', 'f6')}.json`), '{"nodes":[]}', 1000);
    const leftBefore = listing(left);
    const isIt = (id) => id === 'xnervwang.codex-extras';
    const engine = engineFor(home);
    try {
      const held = await engine.installPlugin({ source: tree, python: null, load: true, installed: isIt });
      const st = await engine.pluginStatus({ source: tree, installed: isIt });
      eq([held.loaded, 'moved' in held, 'moved' in st, fs.lstatSync(left).isDirectory(), listing(left), fs.existsSync(path.join(ours, `${T}.json`))],
        [true, false, false, true, leftBefore, false], 'while its extension is installed, nothing of it moves');
      const took = await engine.pluginStatus({ source: tree, installed: () => false });
      eq([took.moved, read(path.join(ours, `${T}.json`)), read(path.join(ours, `${T}.title.json`)), read(path.join(ours, 'closed', `${T}.json`)),
        fs.existsSync(path.join(ours, 'config.json')), fs.lstatSync(left).isSymbolicLink(), fs.realpathSync(left) === fs.realpathSync(ours),
        fs.existsSync(path.join(ours, strays.movedFile('codex-extras'))), fs.lstatSync(unnamed).isDirectory()],
      [[{ id: 'agent-work-plan@codex-extras', copied: [T], linked: true }], '{"nodes":[{"title":"under the earlier name"}]}', '{"title":"Earlier"}', '{"nodes":[]}',
        false, true, true, true, true],
      'once it is not, its plans move into this copy\'s plan directory, its folder becomes a link to this one, and a folder of no known copy stays');
      const again = await engine.pluginStatus({ source: tree, installed: () => false });
      eq('moved' in again, false, 'and the next look finds nothing more to move');
    } finally { await engine.dispose(); }
    /* Which folders count, on a fresh one. */
    put(path.join(left2, `${T}.json`), '{"nodes":[]}', 1000);
    eq([strays.leftStrays(home2, { plugins: {}, marketplaces: {} }, () => false),
      strays.leftStrays(home2, { plugins: { 'agent-work-plan@codex-extras': { enabled: false } }, marketplaces: {} }, () => false),
      strays.leftStrays(home2, { plugins: {}, marketplaces: {} }, isIt)],
    [['agent-work-plan@codex-extras'], [], []],
    'it is left only while config.toml does not register it and its extension is not installed, and no other folder counts');
  });
};
