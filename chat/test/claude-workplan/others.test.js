// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cw = require('../../src/claude-workplan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-others-')));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* A stand-in claude program that keeps settings.json as enable and disable do, and fails to disable `stuck`. */
function fakeClaude(dir, config, { stuck = '' } = {}) {
  const log = path.join(dir, 'calls.log');
  const body = `const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), c = ${JSON.stringify(config)};
fs.appendFileSync(${JSON.stringify(log)}, a.join(' ') + '\\n');
if (${JSON.stringify(stuck)} && a[2] === ${JSON.stringify(stuck)}) { console.error('it failed'); process.exit(1); }
const f = path.join(c, 'settings.json');
let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { s = {}; }
if (a[1] === 'disable' || a[1] === 'enable') { s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [a[2]]: a[1] === 'enable' }); fs.mkdirSync(c, { recursive: true }); fs.writeFileSync(f, JSON.stringify(s)); }
`;
  let file;
  if (process.platform !== 'win32') {
    file = path.join(dir, 'claude');
    fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
  } else {
    fs.writeFileSync(path.join(dir, 'claude.js'), body);
    file = path.join(dir, 'claude.cmd');
    fs.writeFileSync(file, `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);
  }
  return { file, calls: () => (read(log) || '').split('\n').filter(Boolean) };
}

/* Claude Code's records for `copies`: { ref: folder | null }, each listed as installed, its marketplace at the folder. */
function records(config, copies, { extra = {} } = {}) {
  const plugins = {}, known = {};
  for (const [ref, dir] of Object.entries(copies)) {
    plugins[ref] = [{ scope: 'user' }];
    if (dir) known[ref.split('@')[1]] = { source: { source: 'directory', path: dir }, installLocation: dir };
  }
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  write(path.join(config, 'plugins', 'known_marketplaces.json'), JSON.stringify(known));
  const marketplaces = {};
  for (const [market, dir] of Object.entries(extra)) marketplaces[market] = { source: { source: 'directory', path: dir } };
  write(path.join(config, 'settings.json'), JSON.stringify(Object.keys(marketplaces).length ? { extraKnownMarketplaces: marketplaces } : {}));
}

test('ownerOf names the extension whose global storage a folder is in', () => {
  assert.equal(cw.ownerOf('/home/u/.vscode-server/data/User/globalStorage/pub.some-ext/work-plan-plugin'), 'pub.some-ext');
  assert.equal(cw.ownerOf('/Users/u/Library/Application Support/Code/User/globalStorage/Pub.Other/claude-plugin'), 'pub.other');
  assert.equal(cw.ownerOf('C:\\Users\\u\\AppData\\Roaming\\Code\\User\\globalStorage\\pub.win\\plugin'), 'pub.win');
  assert.equal(cw.ownerOf('/home/u/.some-tool/marketplace/claude'), '');
  assert.equal(cw.ownerOf('/home/u/globalStorage'), '', 'no extension folder after it');
});

test('a copy whose marketplace is in the global storage of an uninstalled extension is a stray; one an installed extension keeps is not', () => {
  const config = tmp(), root = tmp();
  const storage = (id) => path.join(root, 'User', 'globalStorage', id, 'work-plan-plugin');
  const plain = path.join(root, 'tool', 'marketplace');
  fs.mkdirSync(storage('pub.kept'), { recursive: true });
  fs.mkdirSync(storage('pub.gone'), { recursive: true });
  fs.mkdirSync(plain, { recursive: true });
  records(config, {
    'agent-work-plan@kept-market': storage('pub.kept'),
    'agent-work-plan@gone-market': storage('pub.gone'),
    'agent-work-plan@folder-gone-market': storage('pub.gone-too'),
    'agent-work-plan@plain-market': plain,
    'agent-work-plan@plain-gone-market': path.join(root, 'nowhere'),
    'agent-work-plan@unrecorded-market': null,
    [cw.REF]: null,
  });
  const installed = (id) => id === 'pub.kept';
  assert.deepEqual(cw.others({ config, installed }), ['agent-work-plan@kept-market', 'agent-work-plan@plain-market', 'agent-work-plan@unrecorded-market']);
  assert.deepEqual(cw.strays({ config, installed }), ['agent-work-plan@folder-gone-market', 'agent-work-plan@gone-market', 'agent-work-plan@plain-gone-market']);
  assert.deepEqual(cw.copiesLoaded(config).length, 6, 'this copy is not among them');
});

test('the marketplace Claude Code keeps only in settings.json counts as well', () => {
  const config = tmp(), root = tmp();
  const dir = path.join(root, 'User', 'globalStorage', 'pub.listed', 'plugin');
  records(config, { 'agent-work-plan@extra-market': null }, { extra: { 'extra-market': dir } });
  assert.deepEqual(cw.marketFolders(config, 'extra-market'), [dir]);
  assert.deepEqual(cw.strays({ config, installed: () => false }), ['agent-work-plan@extra-market']);
  assert.deepEqual(cw.others({ config, installed: (id) => id === 'pub.listed' }), ['agent-work-plan@extra-market']);
});

test('installedHere looks for an unmarked copy of the extension in every editor\'s extensions folder', () => {
  const home = tmp();
  const exts = path.join(home, '.vscode-server', 'extensions');
  fs.mkdirSync(path.join(exts, 'pub.some-ext-2.1.0'), { recursive: true });
  fs.mkdirSync(path.join(exts, 'pub.some-ext-extra-1.0.0'), { recursive: true });
  assert.equal(cw.installedHere('pub.some-ext', home), true);
  assert.equal(cw.installedHere('pub.some', home), false, 'a longer name is not a copy of it');
  write(path.join(exts, '.obsolete'), JSON.stringify({ 'pub.some-ext-2.1.0': true }));
  assert.equal(cw.installedHere('pub.some-ext', home), false, 'a copy the editor is deleting is not installed');
  fs.mkdirSync(path.join(home, '.vscode', 'extensions', 'pub.some-ext-2.2.0'), { recursive: true });
  assert.equal(cw.installedHere('pub.some-ext', home), true);
});

test('dropStrays disables each stray and leaves the kept copies and the plans alone', async () => {
  const config = tmp(), root = tmp(), bin = tmp();
  const gone = path.join(root, 'User', 'globalStorage', 'pub.gone', 'plugin');
  const kept = path.join(root, 'User', 'globalStorage', 'pub.kept', 'plugin');
  records(config, { 'agent-work-plan@gone-market': gone, 'agent-work-plan@kept-market': kept, 'agent-work-plan@stuck-market': path.join(root, 'x') });
  write(path.join(config, 'plugins', 'data', 'agent-work-plan-gone-market', 'aaaa.json'), '{"nodes":[]}');
  const claude = fakeClaude(bin, config, { stuck: 'agent-work-plan@stuck-market' });
  const installed = (id) => id === 'pub.kept';
  const r = await cw.dropStrays({ claude: claude.file, config, installed });
  assert.deepEqual(r.dropped, ['agent-work-plan@gone-market']);
  assert.deepEqual(r.left.map((l) => [l.ref, l.said]), [['agent-work-plan@stuck-market', 'it failed']]);
  assert.deepEqual(json(path.join(config, 'settings.json')).enabledPlugins, { 'agent-work-plan@gone-market': false });
  assert.equal(read(path.join(config, 'plugins', 'data', 'agent-work-plan-gone-market', 'aaaa.json')), '{"nodes":[]}');
  assert.deepEqual(cw.strays({ config, installed }), ['agent-work-plan@stuck-market'], 'a disabled stray is not loaded any more');
  const again = await cw.dropStrays({ claude: claude.file, config, installed: (id) => id === 'pub.kept' });
  assert.deepEqual(again.dropped, []);
  assert.deepEqual(claude.calls().filter((c) => c.includes('gone-market')), ['plugin disable agent-work-plan@gone-market'], 'disabled once');
});

test('follow keeps this copy off while another kept copy is loaded, and loads it again once that one is gone', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  const other = ['agent-work-plan@kept-market'];
  const mark = (m) => fs.existsSync(path.join(cw.planDir(config), m));
  const steps = [];
  steps.push(await cw.follow({ unload: false, others: other, claude: claude.file, config }));
  steps.push(await cw.follow({ unload: false, others: other, claude: claude.file, config }));
  assert.deepEqual([mark(cw.YIELDED_MARKER), cw.enabledIn(config, cw.REF)], [true, false]);
  steps.push(await cw.follow({ unload: false, others: [], claude: claude.file, config }));
  assert.deepEqual([mark(cw.YIELDED_MARKER), cw.enabledIn(config, cw.REF)], [false, true]);
  assert.deepEqual(steps, ['yielded', 'yielded', 'loaded']);
  assert.deepEqual(claude.calls(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`]);
});

test('follow: the token mode and another copy each keep it off, and it is loaded only when neither does; a copy the user disabled stays off', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  const other = ['agent-work-plan@kept-market'];
  const go = (unload, o) => cw.follow({ unload, others: o, claude: claude.file, config });
  const steps = [];
  steps.push(await go(true, []));
  steps.push(await go(false, other), await go(true, other), await go(true, []));
  steps.push(await go(false, []));
  assert.deepEqual(steps, ['unloaded', 'yielded', 'unloaded', 'unloaded', 'loaded']);
  assert.equal(claude.calls().filter((c) => c.includes('enable') && !c.includes('disable')).length, 1, 'enabled only when nothing kept it off');
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: false } }));
  assert.deepEqual([await go(false, other), await go(false, [])], ['left', 'left'], 'disabled by the user, no mark');
  assert.equal(cw.enabledIn(config, cw.REF), false);
});

test('stopLoading drops the mark that another copy kept it off, so that the copy going does not load it again', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  await cw.follow({ unload: false, others: ['agent-work-plan@kept-market'], claude: claude.file, config });
  assert.equal((await cw.stopLoading({ claude: claude.file, config })).ok, true);
  assert.equal(fs.existsSync(path.join(cw.planDir(config), cw.YIELDED_MARKER)), false);
  assert.equal(await cw.follow({ unload: false, others: [], claude: claude.file, config }), 'left');
  assert.equal(cw.enabledIn(config, cw.REF), false);
});
