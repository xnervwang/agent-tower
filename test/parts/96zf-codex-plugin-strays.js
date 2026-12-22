// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Another copy of the work plan plugin that an uninstalled extension left registered in Codex
 * (src/engines/codex/plugin-strays.js): while the extension whose global storage holds its marketplace is installed the
 * copy is kept, unless that extension is one Agent Tower replaces: its copies count as strays even while it is
 * installed. Once the extension is gone, the copy's [plugins."<id>"] entry and its marketplace's entry go, through
 * Codex's config/batchWrite, with the trust given to its hooks and its files in Codex's cache left where they are, and
 * this extension's copy is then installed. Its plans move into this copy's data folder, its own folder becomes a link
 * to that one, and the link goes a week later. A copy config.toml sets not to be loaded whose extension is gone has its
 * plans taken over by the next install, and a folder config.toml names no copy of is left alone. A copy from a
 * marketplace in no extension's folder goes only once that folder is gone. Against the stand-in app-server with the
 * answers for plugins (test/fake-codex/plugin.js).
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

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
    const requests = () => { try { return readJsonLines(log); } catch (_) { return []; } };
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

      const held = await engine.pluginStatus({});
      const cfgOf = (market, source) => ({ marketplaces: { [market]: { source } }, plugins: { [`agent-work-plan@${market}`]: { enabled: true } } });
      const otherStore = path.join(path.dirname(path.dirname(storage)), 'someone.other-plans', 'marketplace');
      eq([held.others, strays.strays(cfgOf('codex-plus', storage), ['agent-work-plan@codex-plus'], () => true),
        strays.strays(cfgOf('other-plans', otherStore), ['agent-work-plan@other-plans'], (id) => id === 'someone.other-plans'),
        strays.strays(cfgOf('other-plans', otherStore), ['agent-work-plan@other-plans'], () => false)],
      [['agent-work-plan@codex-plus'], ['agent-work-plan@codex-plus'], [], ['agent-work-plan@other-plans']],
      'Codex loads the copy Codex Plus left; as one of an extension Agent Tower replaces it is a stray even while Codex Plus is installed, '
        + 'while another extension\'s copy is kept as long as that extension is installed');

      /* The plans that copy's hooks wrote, in its own data folder. */
      const T1 = '01a2f000-0000-7000-8000-000000000001';
      const oldData = path.join(home, 'plugins', 'data', 'agent-work-plan-codex-plus');
      const ours = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
      fs.mkdirSync(oldData, { recursive: true });
      fs.writeFileSync(path.join(oldData, `${T1}.json`), '{"nodes":[{"title":"from the other copy"}]}');
      fs.writeFileSync(path.join(oldData, `${T1}.title.json`), '{"title":"Old"}');
      fs.writeFileSync(path.join(oldData, 'config.json'), '{"enabled":true}');

      const asked = requests().length;
      const r = await engine.dropStrayPlugins({ installed: () => false });
      const after = await engine.pluginStatus({});
      const dropAsked = requests().slice(asked).map((q) => q.method).filter((m) => m !== 'initialize');
      eq([r.dropped, r.left, after.others, /\[plugins\."agent-work-plan@codex-plus"\]/.test(config()), /\[marketplaces\.codex-plus\]/.test(config()),
        /hooks\.state\."agent-work-plan@codex-plus:/.test(config()), fs.existsSync(cache)],
      [['agent-work-plan@codex-plus'], [], [], false, false, true, true],
      'once no installed extension keeps it, its plugin and marketplace entries go, and the trust in its hooks and its files in the cache stay');
      const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
      eq([r.moved, read(path.join(ours, `${T1}.json`)), read(path.join(ours, `${T1}.title.json`)), fs.existsSync(path.join(ours, 'config.json')),
        fs.lstatSync(oldData).isSymbolicLink(), fs.realpathSync(oldData) === fs.realpathSync(ours)],
      [[{ id: 'agent-work-plan@codex-plus', copied: [T1], linked: true }], '{"nodes":[{"title":"from the other copy"}]}', '{"title":"Old"}', false, true, true],
      'its plans move into this copy\'s data folder with their side files, its settings stay behind, and its folder becomes a link to this one');
      const readCfg = async () => { const p = require(path.join(dir, 'plugin.js')); return p.withAppServer({ program: process.execPath, args: [fakeServer, 'app-server'], env: { ...process.env, ...env }, home }, (s) => p.readConfig(s)); };
      const cfgNow = await readCfg();
      const weekOn = Date.now() + strays.LINK_MS + 60e3;
      eq([strays.dropOldLinks(home, cfgNow), fs.existsSync(oldData), strays.dropOldLinks(home, cfgNow, { now: weekOn }), fs.existsSync(oldData),
        fs.existsSync(path.join(ours, strays.movedFile('codex-plus'))), read(path.join(ours, `${T1}.json`)) !== null],
      [[], true, ['agent-work-plan@codex-plus'], false, false, true], 'the link stays for a week after the move and then goes, the plans staying');
      eq(dropAsked, ['config/read', 'config/batchWrite', 'config/read', 'config/read'],
        'it is written with Codex\'s config/batchWrite and read back, with no plugin/uninstall or marketplace/remove');
      /* A copy an uninstalled extension installed and the user had Codex stop loading, with its plans; and a folder
         config.toml names no copy of, with a window's entry and a plan in it. */
      const T2 = '01a2f000-0000-7000-8000-000000000002', T3 = '01a2f000-0000-7000-8000-000000000003';
      const extras = makeTree(path.join(tmp('codex-strays-user2'), 'User', 'globalStorage', 'xnervwang.codex-extras', 'marketplace'), 'codex-extras');
      const raw3 = await other();
      await raw3.request('marketplace/add', { source: extras });
      await raw3.request('plugin/install', { marketplacePath: path.join(extras, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      await raw3.request('config/batchWrite', { edits: [{ keyPath: 'plugins."agent-work-plan@codex-extras".enabled', value: false, mergeStrategy: 'upsert' }],
        filePath: null, expectedVersion: null, reloadUserConfig: true });
      await raw3.stop();
      const left2 = path.join(home, 'plugins', 'data', 'agent-work-plan-codex-extras');
      fs.mkdirSync(path.join(left2, 'closed'), { recursive: true });
      fs.writeFileSync(path.join(left2, `${T2}.json`), '{"nodes":[{"title":"older still"}]}');
      fs.writeFileSync(path.join(left2, 'closed', `${T2}.json`), '{"nodes":[]}');
      const unnamed = path.join(home, 'plugins', 'data', 'agent-work-plan-elsewhere');
      fs.mkdirSync(path.join(unnamed, 'windows'), { recursive: true });
      fs.writeFileSync(path.join(unnamed, 'windows', '123.json'), '{}');
      fs.writeFileSync(path.join(unnamed, `${T3}.json`), '{"nodes":[{"title":"someone else\'s"}]}');
      const tree = makeTree(path.join(tmp('codex-strays-tree'), 'codex-plugin'), 'agent-tower');
      const installed = await engine.installPlugin({ source: tree, python: null, load: true });
      eq([installed.skipped || '', installed.loaded], ['', true], 'and this extension\'s copy is then installed and loaded');
      eq([read(path.join(ours, `${T2}.json`)), read(path.join(ours, 'closed', `${T2}.json`)), fs.lstatSync(left2).isSymbolicLink(),
        fs.lstatSync(unnamed).isSymbolicLink(), fs.existsSync(path.join(unnamed, 'windows', '123.json')), read(path.join(ours, `${T3}.json`))],
      ['{"nodes":[{"title":"older still"}]}', '{"nodes":[]}', true, false, true, null],
      'the install takes over the plans of a copy set not to be loaded whose extension is gone, and leaves a folder config.toml names no copy of as it is');

      const mine = makeTree(path.join(tmp('codex-strays-mine'), 'm'), 'mine');
      const raw2 = await other();
      await raw2.request('marketplace/add', { source: mine });
      await raw2.request('plugin/install', { marketplacePath: path.join(mine, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      await raw2.stop();
      const own = await engine.dropStrayPlugins({ installed: () => false });
      fs.renameSync(mine, `${mine}.moved`);
      const gone = await engine.dropStrayPlugins({ installed: () => false });
      eq([own, gone], [{ dropped: [], left: [], moved: [] }, { dropped: ['agent-work-plan@mine'], left: [], moved: [] }],
        'a copy from a marketplace in no extension\'s folder stays while that folder is there, and goes once it is not');
    } finally { await engine.dispose(); }
  });
};
