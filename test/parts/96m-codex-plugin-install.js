// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin for Codex (src/engines/codex/plugin.js and plugin-plans.js): staging it and fitting it to a
 * Python, telling whether Codex holds this copy, installing it through the engine and reading config.toml back, trusting
 * its hooks, following the token mode, the settings its hooks read, and taking Codex Plus's plugin over: its plans
 * copied, its registrations removed, the take-over run twice. Against a plugin tree made here and the stand-in
 * app-server with the answers for plugins (test/fake-codex/plugin.js), which keeps a config.toml and a cache as Codex
 * does.
 */
const fs = require('fs');
const path = require('path');

const ID = (n) => `01a20000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/* A plugin tree shaped like chat/codex-plugin/. */
function makeTree(dir, { marketplace = 'agent-tower', version = '1.0.0', line = '' } = {}) {
  fs.rmSync(dir, { recursive: true, force: true });
  const w = (rel, text) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('.agents/plugins/marketplace.json', JSON.stringify({ name: marketplace, owner: { name: 'test' },
    plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version }] }, null, 2) + '\n');
  w('agent-work-plan/.codex-plugin/plugin.json', JSON.stringify({ name: 'agent-work-plan', version, skills: './skills/',
    mcpServers: './.mcp.json', hooks: './hooks/hooks.json' }, null, 2) + '\n');
  w('agent-work-plan/hooks/hooks.json', JSON.stringify({ hooks: {
    UserPromptSubmit: [{ hooks: [
      { type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/inject.py" "${PLUGIN_DATA}"', timeout: 30 },
      { type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py" "${PLUGIN_DATA}"', timeout: 30 }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py" "${PLUGIN_DATA}"', timeout: 30 }] }],
  } }, null, 2) + '\n');
  w('agent-work-plan/hooks/inject.py', `import sys\n${line}`);
  w('agent-work-plan/hooks/run-event.py', 'import sys\n');
  w('agent-work-plan/hooks/plan-mcp.py', 'import sys\n');
  w('agent-work-plan/.mcp.json', JSON.stringify({ mcpServers: { work_plan: { command: 'python3', args: ['./hooks/plan-mcp.py'], cwd: '.' } } }, null, 2) + '\n');
  w('agent-work-plan/skills/maintain/SKILL.md', '---\nname: maintain\ndescription: test\n---\nBody.\n');
  return dir;
}

/* Writes `text` to `file` and dates it `sec` seconds after a fixed moment. */
const BASE = Math.floor(Date.now() / 1000) - 100000;
function put(file, text, sec) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const t = new Date((BASE + sec) * 1000);
  fs.utimesSync(file, t, t);
}
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
const listing = (d) => {
  const out = [];
  const walk = (x, rel) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(x, e.name), r); else out.push(`${r}=${fs.readFileSync(path.join(x, e.name), 'utf8')}@${fs.statSync(path.join(x, e.name)).mtimeMs}`); } };
  walk(d, '');
  return out.sort();
};

module.exports = async ({ eq, ok, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const plugin = require(path.join(dir, 'plugin.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const plans = require(path.join(dir, 'plugin-plans.js'));
  const switchRecord = require(path.join(root, 'src', 'switch-record.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const OTHER = { launcher: ['py', '-3'], executable: 'C:/Python/python.exe', version: '3.12' };

  /* ── staging and fitting to a Python ── */
  const tree = makeTree(path.join(tmp('codex-plugin-tree'), 'codex-plugin'));
  const shippedHooks = read(path.join(tree, 'agent-work-plan', 'hooks', 'hooks.json'));
  {
    const wrong = makeTree(path.join(tmp('codex-plugin-wrong'), 'codex-plugin'), { marketplace: 'codex-plus' });
    const stage = path.join(tmp('codex-stage-wrong'), 'codex');
    let said = '';
    try { plugin.stageMarketplace(stage, { source: wrong }); } catch (e) { said = e.message; }
    eq([/named "codex-plus", not agent-tower/.test(said), fs.existsSync(stage)], [true, false],
      'a plugin tree whose marketplace is not agent-tower is refused before anything is staged');

    const shipped = path.join(tmp('codex-stage'), 'codex');
    plugin.stageMarketplace(shipped, { source: tree, python: plugin.SHIPPED_PYTHON });
    const digest = read(path.join(shipped, 'agent-work-plan', plugin.DIGEST_FILE)).split('\n');
    eq([digest[0] === plugin.sourceDigest(tree), digest[1], read(path.join(shipped, 'agent-work-plan', 'hooks', 'hooks.json')) === shippedHooks,
      fs.existsSync(path.join(shipped, '.agents', 'plugins', 'marketplace.json'))], [true, 'python3', true, true],
    'staged for python3, the copy keeps the hooks exactly as shipped and carries the digest of the plugin\'s files and the Python');

    const fitted = path.join(tmp('codex-stage-fitted'), 'codex');
    plugin.stageMarketplace(fitted, { source: tree, python: OTHER });
    const hooks = JSON.parse(read(path.join(fitted, 'agent-work-plan', 'hooks', 'hooks.json'))).hooks;
    const mcp = JSON.parse(read(path.join(fitted, 'agent-work-plan', '.mcp.json')));
    eq([hooks.UserPromptSubmit[0].hooks[0].command, hooks.Stop[0].hooks[0].command, mcp.mcpServers.work_plan.command,
      JSON.parse(read(path.join(fitted, 'agent-work-plan', 'hooks', 'launcher.json'))).row,
      read(path.join(fitted, 'agent-work-plan', plugin.DIGEST_FILE)).split('\n').slice(0, 2)],
    ['py -3 "${PLUGIN_ROOT}/hooks/inject.py" "${PLUGIN_DATA}"', 'py -3 "${PLUGIN_ROOT}/hooks/run-event.py" "${PLUGIN_DATA}"',
      'C:/Python/python.exe', ['py', '-3'], [plugin.sourceDigest(tree), 'py -3 -> C:/Python/python.exe']],
    'fitted to another Python, each hook names its launcher, the MCP server its interpreter, and the digest stays that of the shipped files');

    const none = path.join(tmp('codex-stage-none'), 'codex');
    plugin.stageMarketplace(none, { source: tree, python: null });
    eq([JSON.parse(read(path.join(none, 'agent-work-plan', 'hooks', 'hooks.json'))), JSON.parse(read(path.join(none, 'agent-work-plan', '.mcp.json'))),
      fs.existsSync(path.join(none, 'agent-work-plan', 'skills')), plugin.fitOf(null)],
    [{ hooks: {} }, { mcpServers: {} }, false, 'no python'], 'with no Python the staged plugin has no hooks, no MCP server and no skills');

    const odd = makeTree(path.join(tmp('codex-plugin-odd'), 'codex-plugin'));
    const f = path.join(odd, 'agent-work-plan', 'hooks', 'hooks.json');
    fs.writeFileSync(f, read(f).replace('python3 \\"${PLUGIN_ROOT}/hooks/inject.py', 'env python3 \\"${PLUGIN_ROOT}/hooks/inject.py'));
    let thrown = '';
    try { plugin.stageMarketplace(path.join(tmp('codex-stage-odd'), 'codex'), { source: odd, python: OTHER }); } catch (e) { thrown = e.message; }
    ok(/not in the form/.test(thrown) ? 'a hook command of another shape stops the fitting rather than leaving it naming a Python that is not there'
      : `a hook command of another shape was fitted anyway: ${thrown}`);

    fs.mkdirSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__'), { recursive: true });
    fs.writeFileSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__', 'x.pyc'), 'bytes');
    const again = path.join(tmp('codex-stage-pyc'), 'codex');
    plugin.stageMarketplace(again, { source: tree });
    eq([plugin.sourceDigest(tree), fs.existsSync(path.join(again, 'agent-work-plan', 'hooks', '__pycache__'))], [digest[0], false],
      'Python\'s bytecode beside the scripts is neither staged nor counted in the digest');
    fs.rmSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__'), { recursive: true, force: true });
  }

  /* ── whether Codex holds this copy ── */
  {
    const home = tmp('codex-home-state');
    const stage = path.join(tmp('codex-stage-state'), 'codex');
    plugin.stageMarketplace(stage, { source: tree });
    const cache = (v) => path.join(names.cacheDir(home), v);
    const into = (v, from = stage) => { fs.rmSync(cache(v), { recursive: true, force: true }); fs.mkdirSync(path.dirname(cache(v)), { recursive: true }); fs.cpSync(path.join(from, 'agent-work-plan'), cache(v), { recursive: true }); };
    const why = (o) => plugin.installState(home, { source: tree, ...o }).why;
    const seen = [why()];
    into('1.0.0');
    seen.push(why(), why({ python: plugin.SHIPPED_PYTHON }), why({ python: OTHER }), why({ python: null }));
    const changed = makeTree(path.join(tmp('codex-plugin-changed'), 'codex-plugin'), { line: '# one more line\n' });
    seen.push(plugin.installState(home, { source: changed }).why);
    fs.unlinkSync(path.join(cache('1.0.0'), plugin.DIGEST_FILE));
    seen.push(why());
    fs.rmSync(cache('1.0.0'), { recursive: true, force: true });
    into('0.9.0');
    seen.push(why());
    eq(seen, ['not installed', 'current', 'current', 'python differs', 'python differs', 'files differ', 'no digest', 'other version'],
      'Codex\'s copy is current only with the same version, the same files and the Python found now');
  }

  /* ── the settings the hooks read ── */
  {
    const v = plugin.settingsValues;
    const pick = (o) => [o.enabled, o.brief, o.tellTimeZone, o.replyImages, o.skillSearch, o.unloaded];
    eq([pick(v({ mode: 'interface', skillSearch: 'on' })), pick(v({ mode: 'essential' })), pick(v({ mode: 'all', skillSearch: 'on' })),
      pick(v({ mode: 'custom', workPlan: false, conversationBrief: true, timeZone: false, skillSearch: 'nonsense' })), pick(v({}))],
    [[false, false, false, false, 'off', true], [true, false, true, true, 'auto', false], [true, true, true, true, 'on', false],
      [false, true, false, true, 'auto', false], [true, true, true, true, 'auto', false]],
    'Interface turns everything off and marks the plugin unloaded, Essential keeps the plan and the time zone, All everything, and Custom follows each setting');
    const n = v({ offerMinTurns: 5, offerMinToolCalls: -1, quietWhenReplyMatches: '^relay', compactTokenLimit: 200000 });
    eq([n.offerMinTurns, n.offerMinToolCalls, n.quietWhenReplyMatches, n.compactTokenLimit, v({}).compactTokenLimit],
      [5, 25, '^relay', 200000, 0], 'the thresholds and the quiet pattern are passed on, an unusable one falls back to the plugin\'s default');
    const home = tmp('codex-home-settings');
    const marker = tmp('codex-marker');
    const first = plugin.writeSettings(home, v({ mode: 'essential' }), { marker });
    const second = plugin.writeSettings(home, v({ mode: 'essential' }), { marker });
    const written = JSON.parse(read(path.join(names.planDir(home), 'config.json')));
    eq([first, second, written.enabled, written.brief, written.extensionMarkers], [true, false, true, false, [marker]],
      'config.json is written into the plan directory with this editor\'s marker, and not again when nothing changed');
  }

  /* ── Codex Plus's plans, merged into the plan directory ── */
  const aphMerge = tmp('agent-tower-merge');
  {
    const home = tmp('codex-home-merge');
    const old = path.join(names.dataRoot(home), 'agent-work-plan-codex-plus');
    const backup = path.join(home, 'agent-work-plan-plans-2026-01-01T00-00-00-000Z');
    const precopy = names.precopyDir(aphMerge);
    const target = names.planDir(home);
    const [A, B, C, D, E, F] = [1, 2, 3, 4, 5, 6].map(ID);
    put(path.join(old, `${A}.json`), '{"nodes":[{"title":"a"}]}', 1000);
    put(path.join(old, `${A}.wakeup`), 'at 9', 1000);
    put(path.join(old, `${A}.title.json`), '{"title":"A"}', 1001);
    put(path.join(old, 'closed', `${A}.json`), '{"nodes":[]}', 999);
    put(path.join(old, `${B}.json`), '{', 2000);
    put(path.join(old, `${C}.json`), '{"nodes":[{"title":"c old"}]}', 3000);
    put(path.join(old, `${F}.json`), 'not json', 3000);
    put(path.join(old, 'config.json'), '{"enabled":true}', 3000);
    fs.symlinkSync(old, path.join(names.dataRoot(home), 'agent-work-plan-codex-extras'));
    put(path.join(backup, `${B}.json`), '{"nodes":[{"title":"b"}]}', 1500);
    put(path.join(backup, `${D}.json`), '{"nodes":[{"title":"d"}]}', 500);
    put(path.join(backup, 'WHAT-THIS-IS.txt'), 'note', 500);
    put(path.join(precopy, `${C}.json`), '{"nodes":[{"title":"c precopy"}]}', 2500);
    put(path.join(precopy, `${E}.json`), '{"nodes":[{"title":"e"}]}', 4000);
    put(path.join(target, `${C}.json`), '{"nodes":[{"title":"c here"}]}', 5000);
    const sources = [listing(old), listing(backup), listing(precopy)];

    eq(plugin.copyLegacyPlans({ home, agentTowerHome: aphMerge }).skipped ? 'skipped' : 'copied', 'skipped',
      'while the switch record leaves Codex to Codex Plus, no plan is copied');
    await switchRecord.advance('codex', 'migrating', { home: aphMerge });
    const r = plugin.copyLegacyPlans({ home, agentTowerHome: aphMerge });
    eq([r.copied.sort(), r.kept, r.skipped.map((s) => s.id)], [[A, B, D, E].sort(), [C], [F]],
      'each conversation\'s newest plan that parses is copied, a newer one already here is kept, and one that parses nowhere is reported');
    const at = (rel) => fs.statSync(path.join(target, rel)).mtimeMs;
    eq([read(path.join(target, `${A}.wakeup`)), read(path.join(target, 'closed', `${A}.json`)), read(path.join(target, `${B}.json`)),
      read(path.join(target, `${C}.json`)), read(path.join(target, `${E}.json`)), at(`${A}.json`) === fs.statSync(path.join(old, `${A}.json`)).mtimeMs,
      fs.existsSync(path.join(target, 'config.json')), fs.existsSync(path.join(target, 'WHAT-THIS-IS.txt'))],
    ['at 9', '{"nodes":[]}', '{"nodes":[{"title":"b"}]}', '{"nodes":[{"title":"c here"}]}', '{"nodes":[{"title":"e"}]}', true, false, false],
    'a conversation moves with its side files and closed rows and keeps its times; a plan that does not parse gives way to an older copy that does; settings stay behind');
    eq([listing(old), listing(backup), listing(precopy)], sources, 'and the sources are left exactly as they were');
    eq(fs.readdirSync(names.dataRoot(home)).filter((n) => n.startsWith('.')), [], 'no temporary folder is left beside the plan directory');
    const twice = plugin.copyLegacyPlans({ home, agentTowerHome: aphMerge });
    eq([twice.copied, twice.files], [[], 0], 'copying again finds everything in place and copies nothing');
    eq(plans.pendingIn(target, plans.liveLegacyDirs(home)), [], 'nothing in Codex Plus\'s plan directory is newer than its copy now');
    put(path.join(old, `${A}.json`), '{"nodes":[{"title":"a later"}]}', 6000);
    eq(plans.pendingIn(target, plans.liveLegacyDirs(home)), [A], 'a plan Codex Plus wrote after the copy is pending again');
    const third = plugin.copyLegacyPlans({ home, agentTowerHome: aphMerge });
    eq([third.copied, read(path.join(target, `${A}.json`)), read(path.join(target, `${A}.wakeup`))], [[A], '{"nodes":[{"title":"a later"}]}', 'at 9'],
      'and copied by the next run, with its side files');
    const pre = plugin.precopyLegacyPlans({ home, agentTowerHome: aphMerge });
    eq([pre.copied.sort(), read(path.join(precopy, `${C}.json`)), read(path.join(precopy, `${E}.json`))], [[A, C].sort(), '{"nodes":[{"title":"c old"}]}', '{"nodes":[{"title":"e"}]}'],
      'the precopy takes Codex Plus\'s plans as they are now and keeps what it had of others');
  }

  /* ── through the engine, against the stand-in app-server ── */
  const home = tmp('codex-home-engine');
  const aph = tmp('agent-tower-engine');
  const log = path.join(tmp('codex-fake-log'), 'requests.jsonl');
  const env = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home, FAKE_CODEX_LOG: log };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }], env: process.env,
    agentTowerHome: aph, storageDir: tmp('codex-storage') });
  const requests = () => (read(log) || '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).method);
  const config = () => read(path.join(home, 'config.toml')) || '';
  const raw = (fn, e = {}) => plugin.withAppServer({ program: process.execPath, args: [fakeServer, 'app-server'], env: { ...process.env, ...env, ...e }, home }, fn);
  const S = plugin.SHIPPED_PYTHON;
  try {
    const skipped = [await engine.installPlugin({ source: tree, python: S }), await engine.migratePlugin({ source: tree, python: S }),
      await engine.removeLegacyPlugin(), await engine.setPluginLoaded({ enabled: false }), await engine.pluginTokenMode({ unload: true, source: tree })];
    const writes = requests().filter((m) => /^(marketplace|plugin)\/|^config\/batchWrite$/.test(m));
    eq([skipped.map((r) => !!r.skipped), writes, fs.existsSync(names.stageDir(aph))], [[true, true, true, true, true], [], false],
      'while the switch record leaves Codex to Codex Plus, installing, taking over, removing and loading send Codex nothing and stage nothing');
    await switchRecord.advance('codex', 'migrating', { home: aph });

    const done = await engine.installPlugin({ source: tree, python: S });
    const st = await engine.pluginStatus({ source: tree, python: S });
    eq([done.version, done.loaded, done.stage === names.stageDir(aph), config().includes('[marketplaces.agent-tower]'),
      config().includes('[plugins."agent-work-plan@agent-tower"]'), st.installed.why, st.load, st.legacy, st.part],
    ['1.0.0', true, true, true, true, 'current', 'loaded', [], 'migrating'],
    'installed through the engine: the marketplace is staged in the Agent Tower folder, registered, the plugin listed and loaded, and Codex\'s copy is this one');

    /* A marketplace of the same name staged elsewhere, by another build, is pointed here again. */
    const elsewhere = path.join(tmp('codex-stage-elsewhere'), 'codex');
    await engine.installPlugin({ source: tree, python: S, stage: elsewhere });
    /* The source as a TOML basic string, whose backslashes (every one in a Windows path) are escaped. */
    const sourceNow = () => JSON.parse(/source = ("(?:[^"\\]|\\.)*")/.exec(config().split('[marketplaces.agent-tower]')[1])[1]);
    const there = sourceNow();
    await engine.installPlugin({ source: tree, python: S });
    const here = sourceNow();
    eq([there === elsewhere, here === names.stageDir(aph)], [true, true],
      'a marketplace of this name registered from another folder is registered again from the Agent Tower folder');

    /* The trust in the hooks. */
    const first = await engine.pluginHooks();
    const stale = await engine.trustPluginHooks({ shown: first.review.slice(1) });
    const trusted = await engine.trustPluginHooks({ shown: first.review });
    const after = await engine.pluginHooks();
    eq([first.total, first.review.map((h) => h.trustStatus), first.review.map((h) => h.key.split(':').slice(2).join(':')), stale.changed, stale.trusted,
      trusted.trusted, after.review.length],
    [3, ['untrusted', 'untrusted', 'untrusted'], ['user_prompt_submit:0:0', 'user_prompt_submit:0:1', 'stop:0:0'], true, 0, 3, 0],
    'its three hooks wait to be trusted; a list that is not the one needing review writes nothing; the one shown is trusted');
    const changed = makeTree(tree, { line: '# changed\n' });
    eq((await engine.pluginStatus({ source: changed })).installed.why, 'files differ', 'a change of a hook script makes Codex\'s copy out of date');
    await engine.installPlugin({ source: changed, python: S });
    const modified = await engine.pluginHooks();
    eq([(await engine.pluginStatus({ source: changed })).installed.why, modified.review.map((h) => h.trustStatus)], ['current', ['modified', 'modified', 'modified']],
      'installed again, it is current, and its hooks want the user\'s trust again');
    await engine.trustPluginHooks({ shown: modified.review });

    /* Loading it or not. */
    await engine.setPluginLoaded({ enabled: false });
    const off = (await engine.pluginStatus({ source: tree })).load;
    await engine.installPlugin({ source: tree, python: S, load: 'keep' });
    const kept = (await engine.pluginStatus({ source: tree })).load;
    await engine.installPlugin({ source: tree, python: S, load: true });
    eq([off, kept, (await engine.pluginStatus({ source: tree })).load], ['not loaded', 'not loaded', 'loaded'],
      'Stop Loading leaves it installed and not loaded, the start-up install keeps it so, and the install command loads it again');

    /* The token mode. */
    const marker = path.join(names.planDir(home), plugin.UNLOADED_MARKER);
    const u1 = await engine.pluginTokenMode({ unload: true, source: tree });
    const s1 = [fs.existsSync(marker), (await engine.pluginStatus({ source: tree })).load];
    const u2 = await engine.pluginTokenMode({ unload: true, source: tree });
    const l1 = await engine.pluginTokenMode({ unload: false, source: tree, python: S });
    const s2 = [fs.existsSync(marker), (await engine.pluginStatus({ source: tree })).load];
    await engine.setPluginLoaded({ enabled: false });
    const l2 = await engine.pluginTokenMode({ unload: false, source: tree, python: S });
    const s3 = (await engine.pluginStatus({ source: tree })).load;
    await engine.setPluginLoaded({ enabled: true });
    eq([u1, s1, u2, l1, s2, l2, s3], ['unloaded', [true, 'not loaded'], 'unloaded', 'loaded', [false, 'loaded'], 'left', 'not loaded'],
      'Interface features stops Codex loading it and marks that, another mode loads it again, and a plugin the user stopped is left stopped');

    /* The settings, with the compaction point from config.toml. */
    fs.writeFileSync(path.join(home, 'config.toml'), `model_auto_compact_token_limit = 180000\n${config()}`);
    const gs = tmp('codex-gs');
    await engine.writePluginSettings({ settings: { mode: 'all', offerMinTurns: 4 }, marker: gs });
    engine.writePluginTimeZone({ zone: 'America/Los_Angeles' });
    const cj = JSON.parse(read(path.join(names.planDir(home), 'config.json')));
    eq([cj.enabled, cj.brief, cj.offerMinTurns, cj.compactTokenLimit, cj.extensionMarkers, JSON.parse(read(path.join(names.planDir(home), 'client-time-zone.json')))],
      [true, true, 4, 180000, [gs], { timeZone: 'America/Los_Angeles' }], 'the hooks\' settings and the reader\'s time zone go into the plan directory');

    /* With no Python. */
    await engine.installPlugin({ source: tree, python: null });
    const v = path.join(names.cacheDir(home), '1.0.0');
    eq([JSON.parse(read(path.join(v, 'hooks', 'hooks.json'))), fs.existsSync(path.join(v, 'skills')), (await engine.pluginHooks()).total,
      (await engine.pluginStatus({ source: tree, python: null })).installed.why, (await engine.pluginStatus({ source: tree, python: S })).installed.why],
    [{ hooks: {} }, false, 0, 'current', 'python differs'], 'with no Python Codex holds the plugin without hooks or skills, and a Python found later makes it out of date');
    await engine.installPlugin({ source: tree, python: S });
    await engine.trustPluginHooks({ shown: (await engine.pluginHooks()).review });

    /* Codex Plus's plugin, as its install and the Codex Extras one before it left it in Codex. */
    const legacyTree = makeTree(path.join(tmp('codex-plus-tree'), 'codex-plugin'), { marketplace: 'codex-plus' });
    const legacyHome = names.dataRoot(home);
    const [A, B, D] = [11, 12, 14].map(ID);
    const setUpLegacy = (enabled = true) => raw(async (s) => {
      await s.request('marketplace/add', { source: legacyTree });
      await s.request('plugin/install', { marketplacePath: path.join(legacyTree, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      const theirs = (await s.request('hooks/list', { cwds: [] })).data[0].hooks.filter((h) => h.pluginId === 'agent-work-plan@codex-plus');
      await s.request('config/batchWrite', { edits: [
        ...theirs.map((h) => ({ keyPath: `hooks.state.${JSON.stringify(h.key)}.trusted_hash`, value: h.currentHash, mergeStrategy: 'upsert' })),
        { keyPath: 'hooks.state."agent-work-plan@codex-extras:hooks/hooks.json:stop:0:0".trusted_hash', value: 'sha256:old', mergeStrategy: 'upsert' },
        { keyPath: 'plugins."agent-work-plan@codex-extras".enabled', value: false, mergeStrategy: 'upsert' },
        { keyPath: 'marketplaces.codex-extras.source', value: '/old/storage/marketplace', mergeStrategy: 'upsert' },
        ...(enabled ? [] : [{ keyPath: 'plugins."agent-work-plan@codex-plus".enabled', value: false, mergeStrategy: 'upsert' }]),
      ], filePath: null, expectedVersion: null, reloadUserConfig: true });
      fs.mkdirSync(path.join(names.cacheDir(home, 'codex-extras'), '0.9.0', '.codex-plugin'), { recursive: true });
    });
    await setUpLegacy();
    put(path.join(legacyHome, 'agent-work-plan-codex-plus', `${A}.json`), '{"nodes":[{"title":"a"}]}', 1000);
    put(path.join(legacyHome, 'agent-work-plan-codex-plus', `${B}.reply.json`), '{"reply":"b"}', 1000);
    put(path.join(home, 'agent-work-plan-plans-2026-02-02T00-00-00-000Z', `${D}.json`), '{"nodes":[{"title":"d"}]}', 900);
    const oldDir = listing(path.join(legacyHome, 'agent-work-plan-codex-plus'));
    const seen = await engine.pluginStatus({ source: tree });
    eq([seen.legacy.length, seen.pendingPlans, seen.legacyRegistered], [8, 3, ['agent-work-plan@codex-plus', 'agent-work-plan@codex-extras']],
      'the status names what Codex holds of Codex Plus\'s plugin under both names, the ids config.toml still registers, and the plans waiting to be copied');

    const m1 = await engine.migratePlugin({ source: tree, python: S });
    const conf = config();
    eq([m1.copied.sort(), m1.removed.removed.length, m1.installed.loaded, /codex-plus|codex-extras/.test(conf), fs.existsSync(path.join(home, 'plugins', 'cache', 'codex-plus')),
      fs.existsSync(path.join(home, 'plugins', 'cache', 'codex-extras')), read(path.join(names.planDir(home), `${D}.json`)),
      listing(path.join(legacyHome, 'agent-work-plan-codex-plus')), conf.includes('[plugins."agent-work-plan@agent-tower"]'),
      (await engine.pluginHooks()).review.length],
    [[A, B, D].sort(), 8, true, false, false, false, '{"nodes":[{"title":"d"}]}', oldDir, true, 0],
    'the take-over copies the plans, removes Codex Plus\'s plugin, marketplaces, load settings, trust and cache under both names, keeps its plan directory, and leaves Agent Tower\'s plugin trusted and loaded');
    const m2 = await engine.migratePlugin({ source: tree, python: S });
    const st2 = await engine.pluginStatus({ source: tree, python: S });
    eq([m2.copied, m2.removed.removed, m2.installed.loaded, st2.legacy, st2.pendingPlans, st2.installed.why, st2.legacyRegistered], [[], [], true, [], 0, 'current', []],
      'run again, the take-over finds everything done and changes nothing');

    /* Codex Plus's plugin back again, with a plan written after the copy. */
    await setUpLegacy();
    put(path.join(legacyHome, 'agent-work-plan-codex-plus', `${A}.json`), '{"nodes":[{"title":"a later"}]}', 7000);
    let refused = null;
    try { await engine.removeLegacyPlugin(); } catch (e) { refused = e; }
    eq([!!(refused && refused.pending), refused && refused.pending, config().includes('[marketplaces.codex-plus]')], [true, [A], true],
      'Codex Plus\'s plugin is not removed while a plan of its is newer than the copy here');
    const c2 = engine.copyLegacyPlans();
    const rm = await engine.removeLegacyPlugin();
    eq([c2.copied, rm.removed.length > 0, (await engine.pluginStatus({ source: tree })).legacy], [[A], true, []],
      'once the plan is copied, removing it goes through and leaves nothing of it');

    /* A Codex Plus plugin the user had stopped: Agent Tower's is installed stopped too. */
    await engine.uninstallPlugin({ source: tree });
    await setUpLegacy(false);
    const m3 = await engine.migratePlugin({ source: tree, python: S });
    eq([m3.installed.loaded, (await engine.pluginStatus({ source: tree })).load], [false, 'not loaded'],
      'a Codex Plus plugin the user stopped by hand gives an Agent Tower plugin that is installed and not loaded');

    /* Agent Tower's own removal. */
    await engine.setPluginLoaded({ enabled: true });
    await engine.trustPluginHooks({ shown: (await engine.pluginHooks()).review });
    const un = await engine.uninstallPlugin({ source: tree });
    const backups = fs.readdirSync(names.backupRoot(aph));
    eq([path.dirname(path.dirname(un.kept)) === names.backupRoot(aph), path.basename(un.kept), backups.length, fs.existsSync(path.join(un.kept, `${A}.json`)), fs.existsSync(path.join(un.kept, 'WHAT-THIS-IS.txt')),
      /agent-tower/.test(config()), fs.existsSync(names.cacheDir(home)), fs.existsSync(path.join(names.planDir(home), `${A}.json`))],
    [true, 'codex', 2, true, true, false, false, true],
    'removing the plugin copies the plans into a folder of their own in the Agent Tower backup folder first, one for each removal, then leaves nothing of the plugin in config.toml or the cache');
  } finally {
    await engine.dispose();
  }

  /* ── when Codex keeps what it was asked to remove ── */
  {
    const h2 = tmp('codex-home-keeps');
    const a2 = tmp('agent-tower-keeps');
    await switchRecord.advance('codex', 'agent-tower', { home: a2 });
    const env2 = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: h2 };
    const legacyTree = makeTree(path.join(tmp('codex-plus-tree-2'), 'codex-plugin'), { marketplace: 'codex-plus' });
    await plugin.withAppServer({ program: process.execPath, args: [fakeServer, 'app-server'], env: { ...process.env, ...env2 }, home: h2 }, async (s) => {
      await s.request('marketplace/add', { source: legacyTree });
      await s.request('plugin/install', { marketplacePath: path.join(legacyTree, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
      await s.request('config/batchWrite', { edits: [{ keyPath: 'hooks.state."agent-work-plan@codex-plus:hooks/hooks.json:stop:0:0".trusted_hash', value: 'sha256:x', mergeStrategy: 'upsert' }] });
    });
    const stubborn = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { ...env2, FAKE_CODEX_WRITES_IGNORED: '1' } }],
      env: process.env, agentTowerHome: a2 });
    const overridden = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { ...env2, FAKE_CODEX_OVERRIDDEN: '1' } }],
      env: process.env, agentTowerHome: a2 });
    try {
      let said = '';
      try { await stubborn.removeLegacyPlugin(); } catch (e) { said = e.message; }
      ok(/still holds the trust given to 1 of agent-work-plan@codex-plus's hooks/.test(said)
        ? 'what Codex keeps after the removal is read back and reported' : `the removal did not report what Codex kept: ${said}`);
      let over = '';
      try { await overridden.setPluginLoaded({ enabled: false }); } catch (e) { over = e.message; }
      ok(/overrides these settings/.test(over) ? 'a setting another configuration layer overrides is reported rather than taken as written'
        : `an overridden write was taken as written: ${over}`);
    } finally {
      await stubborn.dispose();
      await overridden.dispose();
    }
  }
};
