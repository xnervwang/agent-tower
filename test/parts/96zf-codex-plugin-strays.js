// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Another copy of the work plan plugin that an uninstalled extension left registered in Codex
 * (src/engines/codex/plugin-strays.js): while the extension whose global storage holds its marketplace is installed the
 * copy is left alone and this one holds back; once it is not, the copy's [plugins."<id>"] entry and its marketplace's
 * entry go, through Codex's config/batchWrite, with the trust given to its hooks and its files in Codex's cache left
 * where they are, and this extension's copy is then installed. A copy from a marketplace in no extension's folder goes
 * only once that folder is gone. Against the stand-in app-server with the answers for plugins (test/fake-codex/plugin.js).
 */
const fs = require('fs');
const path = require('path');

function makeTree(dir, marketplace) {
  const w = (rel, text) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('.agents/plugins/marketplace.json', JSON.stringify({ name: marketplace, owner: { name: 'test' }, plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version: '1.0.0' }] }));
  w('agent-work-plan/.codex-plugin/plugin.json', JSON.stringify({ name: 'agent-work-plan', version: '1.0.0', hooks: './hooks/hooks.json' }));
  w('agent-work-plan/hooks/hooks.json', JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py"', timeout: 30 }] }] } }));
  w('agent-work-plan/hooks/run-event.py', 'import sys\n');
  return dir;
}

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const strays = require(path.join(dir, 'plugin-strays.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { startAppServer } = require(path.join(dir, 'app-server.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  eq([strays.ownerOf('/h/.vscode-server/data/User/globalStorage/xnervwang.Codex-Plus/marketplace'), strays.ownerOf('/h/plugins/mine')],
    ['xnervwang.codex-plus', ''], 'a marketplace folder in an extension\'s global storage names that extension, and one elsewhere none');

  await section('a copy an uninstalled extension left registered', async () => {
    const home = tmp('codex-strays-home');
    const aph = tmp('codex-strays-aph');
    const log = path.join(tmp('codex-strays-log'), 'requests.jsonl');
    const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, CODEX_HOME: home };
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }], env: process.env, agentTowerHome: aph });
    const requests = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
    const config = () => { try { return fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return ''; } };
    try {
      const storage = path.join(tmp('codex-strays-user'), 'User', 'globalStorage', 'xnervwang.codex-plus', 'marketplace');
      const left = makeTree(storage, 'codex-plus');
      /* As the other extension installed its copy: through an app-server of its own. */
      const other = () => startAppServer({ program: process.execPath, args: [fakeServer], env: { ...process.env, ...env } }, { clientInfo: { name: 't', title: 't', version: '0' } });
      const raw = await other();
      await raw.request('marketplace/add', { source: left });
      await raw.request('plugin/install', { marketplacePath: path.join(left, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      await raw.request('config/batchWrite', { edits: [{ keyPath: 'hooks.state."agent-work-plan@codex-plus:hooks/hooks.json:stop:0:0".trusted_hash', value: 'sha256:x', mergeStrategy: 'upsert' }],
        filePath: null, expectedVersion: null, reloadUserConfig: true });
      await raw.stop();
      const cache = path.join(home, 'plugins', 'cache', 'codex-plus', 'agent-work-plan');

      const kept = await engine.dropStrayPlugins({ installed: (id) => id === 'xnervwang.codex-plus' });
      const held = await engine.pluginStatus({});
      eq([kept, held.others, /\[plugins\."agent-work-plan@codex-plus"\]/.test(config())], [{ dropped: [], left: [] }, ['agent-work-plan@codex-plus'], true],
        'while the extension whose storage holds its marketplace is installed, the copy is left registered and this one holds back');

      const asked = requests().length;
      const r = await engine.dropStrayPlugins({ installed: () => false });
      const after = await engine.pluginStatus({});
      eq([r, after.others, /\[plugins\."agent-work-plan@codex-plus"\]/.test(config()), /\[marketplaces\.codex-plus\]/.test(config()),
        /hooks\.state\."agent-work-plan@codex-plus:/.test(config()), fs.existsSync(cache)],
      [{ dropped: ['agent-work-plan@codex-plus'], left: [] }, [], false, false, true, true],
      'once no installed extension keeps it, its plugin and marketplace entries go, and the trust in its hooks and its files in the cache stay');
      eq(requests().slice(asked).map((q) => q.method).filter((m) => m !== 'initialize'), ['config/read', 'config/batchWrite', 'config/read', 'config/read'],
        'it is written with Codex\'s config/batchWrite and read back, with no plugin/uninstall or marketplace/remove');
      const tree = makeTree(path.join(tmp('codex-strays-tree'), 'codex-plugin'), 'agent-tower');
      const installed = await engine.installPlugin({ source: tree, python: null, load: true });
      eq([installed.skipped || '', installed.loaded], ['', true], 'and this extension\'s copy is then installed and loaded');

      const mine = makeTree(path.join(tmp('codex-strays-mine'), 'm'), 'mine');
      const raw2 = await other();
      await raw2.request('marketplace/add', { source: mine });
      await raw2.request('plugin/install', { marketplacePath: path.join(mine, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      await raw2.stop();
      const own = await engine.dropStrayPlugins({ installed: () => false });
      fs.renameSync(mine, `${mine}.moved`);
      const gone = await engine.dropStrayPlugins({ installed: () => false });
      eq([own, gone], [{ dropped: [], left: [] }, { dropped: ['agent-work-plan@mine'], left: [] }],
        'a copy from a marketplace in no extension\'s folder stays while that folder is there, and goes once it is not');
    } finally { await engine.dispose(); }
  });
};
