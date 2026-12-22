// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of the work plan plugin that an uninstalled extension left registered in Codex with enabled = false
 * (src/engines/codex/plugin-strays.js dropOffStrays): the first install of this extension's copy keeps it from loading
 * too, takes over the plans, and takes the old copy's [plugins."<id>"] entry and its marketplace's entry out of
 * config.toml, so that only the setting outlives it. Against the stand-in app-server with the answers for plugins
 * (test/fake-codex/plugin.js).
 */
const fs = require('fs');
const path = require('path');

function makeTree(dir, marketplace) {
  const w = (rel, text) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('.agents/plugins/marketplace.json', JSON.stringify({ name: marketplace, owner: { name: 'test' }, plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version: '1.0.0' }] }));
  w('agent-work-plan/.codex-plugin/plugin.json', JSON.stringify({ name: 'agent-work-plan', version: '1.0.0', hooks: './hooks/hooks.json' }));
  w('agent-work-plan/hooks/hooks.json', JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py"', timeout: 30 }] }] } }));
  w('agent-work-plan/hooks/run-event.py', 'import sys\n');
  w('agent-work-plan/hooks/run-event.js', '\n');
  return dir;
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { startAppServer } = require(path.join(dir, 'app-server.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const home = tmp('cxstrays-off-home');
  const aph = tmp('cxstrays-off-aph');
  const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: path.join(tmp('cxstrays-off-log'), 'requests.jsonl'), CODEX_HOME: home };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }], env: process.env, agentTowerHome: aph });
  const config = () => { try { return fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return ''; } };
  try {
    const extras = makeTree(path.join(tmp('cxstrays-off-user'), 'User', 'globalStorage', 'xnervwang.codex-extras', 'marketplace'), 'codex-extras');
    const raw = await startAppServer({ program: process.execPath, args: [fakeServer], env: { ...process.env, ...env } }, { clientInfo: { name: 't', title: 't', version: '0' } });
    await raw.request('marketplace/add', { source: extras });
    await raw.request('plugin/install', { marketplacePath: path.join(extras, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
    await raw.request('config/batchWrite', { edits: [{ keyPath: 'plugins."agent-work-plan@codex-extras".enabled', value: false, mergeStrategy: 'upsert' }],
      filePath: null, expectedVersion: null, reloadUserConfig: true });
    await raw.stop();
    const T = '01a2f000-0000-7000-8000-0000000000c1';
    const left = path.join(home, 'plugins', 'data', 'agent-work-plan-codex-extras');
    fs.mkdirSync(left, { recursive: true });
    fs.writeFileSync(path.join(left, `${T}.json`), '{"nodes":[{"title":"carried over"}]}');
    const seeded = config();
    eq([/\[plugins\."agent-work-plan@codex-extras"\]/.test(seeded), /\[marketplaces\.codex-extras\]/.test(seeded)], [true, true],
      'the seeded config.toml registers the old copy, set not to be loaded, and its marketplace');

    const tree = makeTree(path.join(tmp('cxstrays-off-tree'), 'codex-plugin'), 'agent-tower');
    const r = await engine.installPlugin({ source: tree, python: null, load: 'keep' });
    eq([r.skipped || '', r.loaded], ['', false], 'the first install of this copy keeps it from loading, as the old copy was');
    const after = config();
    eq([/\[plugins\."agent-work-plan@codex-extras"\]/.test(after), /\[marketplaces\.codex-extras\]/.test(after)], [false, false],
      'the old copy\'s [plugins."agent-work-plan@codex-extras"] and [marketplaces.codex-extras] entries are gone from config.toml');
    const mine = /\[plugins\."agent-work-plan@agent-tower"\]\s*\n([^[]*)/.exec(after);
    eq(mine && /enabled\s*=\s*false/.test(mine[1]), true, 'this copy is registered with enabled = false');
    eq(fs.lstatSync(left).isSymbolicLink(), true, 'the old copy\'s plans were taken over, its folder left as a link');
  } catch (e) { bad(`an old copy set not to be loaded threw: ${(e && e.stack) || e}`); }
  finally { await engine.dispose(); }
};
