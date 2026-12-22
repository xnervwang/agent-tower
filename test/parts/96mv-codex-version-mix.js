// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two writers of one piece of Codex's shared state, taking turns for twenty rounds, as two windows of different builds
 * of Agent Tower (or two windows of different settings) would on one machine: what each writes must not undo what the
 * other wrote, and nothing may swap back and forth. Against the stand-in app-server (test/fake-codex-app-server.js with
 * test/fake-codex/plugin.js), which keeps a config.toml and a cache as Codex does.
 *
 *   ties       two builds of one version with no install time each carry another plugin: the copy in place stays
 *              while the build that staged it runs, and is replaced once it does not
 *   AGENTS.md  two windows save Codex's instructions in turn while <CODEX_HOME>/AGENTS.md is a symbolic link to a file
 *              of the user's: the link stays, and the file it points to holds what was saved last
 *   skills     two engines (the host and a window, or two hosts during a handover) apply the skill settings to one
 *              Codex home at the same time, each reading the record of what it wrote before the other has saved: every
 *              skill Codex has off from them stays in the record, so that each can be turned on again
 *   token mode two editors whose token modes differ, one Interface features, share one Codex home: the latest choice
 *              decides whether Codex loads the plugin, and their windows' passes and reloads change nothing after it
 *   trust      a build that writes no note puts its copy back again and again: this build trusts the hooks only while
 *              Codex holds its own copy, so the trust Codex keeps for each hook does not swap between the two copies
 *   elsewhere  a newer build installed its copy into a Codex home of its own: an older build's install into another
 *              Codex home that holds no copy puts the staged copy in as it is, without staging its own, for its Install
 *              command and its start-up pass alike, and then installs nothing more
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { readJsonLines } = require('../lib/jsonl');

const ROUNDS = 20;

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const plugin = require(path.join(dir, 'plugin.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const S = plugin.SHIPPED_PYTHON;
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  /* The plugin this extension carries, with `line` added to a hook script as a comment, so that it has a digest of its own. */
  const treeOf = (name, line) => {
    const d = path.join(tmp(name), 'codex-plugin');
    fs.cpSync(plugin.SOURCE, d, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
    fs.appendFileSync(path.join(d, 'agent-work-plan', 'hooks', 'run-event.js'), `\n// ${line}\n`);
    return d;
  };
  /* A Codex home, an Agent Tower folder and an engine against them, with the requests the app-server got. */
  const room = (name, env = {}) => {
    const home = tmp(`${name}-codex`);
    const aph = tmp(`${name}-tower`);
    const log = path.join(tmp(`${name}-log`), 'requests.jsonl');
    const channel = { name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home, FAKE_CODEX_LOG: log, ...env } };
    const engine = createEngine({ channels: () => [channel], env: process.env, agentTowerHome: aph, storageDir: tmp(`${name}-storage`) });
    const count = (method) => readJsonLines(log).filter((r) => r.method === method).length;
    return { home, aph, stage: names.stageDir(aph), engine, count, config: () => { try { return fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch (_) { return ''; } } };
  };
  /* What a window's pass does for the plugin: it installs only when Codex's copy is not this one. */
  const passOf = (r, source, build) => async () => {
    const st = await r.engine.pluginStatus({ source, python: S });
    return st.installed.current ? null : r.engine.installPlugin({ source, python: S, build, load: 'keep' });
  };

  /* ── ties ── */
  await section('ties', async () => {
    const r = room('vm-tie');
    const a = treeOf('vm-tie-a', '# build a'), b = treeOf('vm-tie-b', '# build b');
    const TIE = { version: '7.0.0', installed: 0 };
    try {
      await r.engine.installPlugin({ source: a, python: S, build: TIE });
      const first = r.count('plugin/install');
      const passA = passOf(r, a, TIE), passB = passOf(r, b, TIE);
      const answers = [];
      for (let i = 0; i < ROUNDS; i++) { answers.push(await passB()); answers.push(await passA()); }
      eq([first, r.count('plugin/install') - first, plugin.installedDigest(r.home, '1.0.0') === plugin.sourceDigest(a),
        answers.filter((x) => x && x.tied).length],
      [1, 0, true, ROUNDS],
      'two builds of one version with no install time: over twenty rounds each, the one whose copy is in place keeps it and the other installs nothing');

      /* The build that staged the copy is gone: a process that has exited stands for it. */
      const gone = cp.spawnSync(process.execPath, ['-e', '0']).pid;
      const stamp = JSON.parse(fs.readFileSync(path.join(r.stage, plugin.STAGED_BY), 'utf8'));
      fs.writeFileSync(path.join(r.stage, plugin.STAGED_BY), `${JSON.stringify({ ...stamp, pid: gone, start: 'gone' })}\n`);
      const before = r.count('plugin/install');
      for (let i = 0; i < ROUNDS; i++) { await passB(); await passA(); }
      eq([r.count('plugin/install') - before, plugin.installedDigest(r.home, '1.0.0') === plugin.sourceDigest(b)], [1, true],
        'once the process that staged a tied copy is no longer running, the other build replaces it once, and then keeps it');
    } finally { await r.engine.dispose(); }
  });

  /* ── AGENTS.md ── */
  await section('AGENTS.md', async () => {
    const one = room('vm-agents');
    const env = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: one.home };
    const two = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }], env: process.env, agentTowerHome: one.aph });
    const repo = tmp('vm-agents-repo');
    const target = path.join(repo, 'codex-AGENTS.md');
    const link = path.join(one.home, 'AGENTS.md');
    fs.writeFileSync(target, 'From the repository.\n');
    fs.chmodSync(target, 0o640);
    fs.symlinkSync(target, link);
    const state = () => {
      let isLink = false, to = '';
      try { isLink = fs.lstatSync(link).isSymbolicLink(); to = isLink ? fs.readlinkSync(link) : ''; } catch (_) { /* gone */ }
      let text = null;
      try { text = fs.readFileSync(target, 'utf8'); } catch (_) { /* gone */ }
      return { isLink, to, text };
    };
    const left = () => [...fs.readdirSync(one.home), ...fs.readdirSync(repo)].filter((n) => n.endsWith('.tmp'));
    try {
      const seen = [];
      for (let i = 0; i < ROUNDS; i++) {
        await one.engine.saveInstructions({ contents: `Round ${i}, first window.\n` });
        seen.push(state());
        await two.saveInstructions({ contents: `Round ${i}, second window.\n` });
        seen.push(state());
      }
      const wrong = seen.filter((x, i) => !x.isLink || x.to !== target || x.text !== `Round ${Math.floor(i / 2)}, ${i % 2 ? 'second' : 'first'} window.\n`);
      eq([wrong.length, left(), (fs.statSync(target).mode & 0o777).toString(8), (await one.engine.personalization()).instructions.contents],
        [0, [], '640', `Round ${ROUNDS - 1}, second window.\n`],
        'two windows saving AGENTS.md in turn, twenty rounds each: it stays a link to the file it pointed to, which holds each save as it lands and keeps its permissions');
      /* A link given relative to its folder, whose file is not there yet. */
      fs.unlinkSync(link);
      fs.unlinkSync(target);
      fs.symlinkSync(path.relative(one.home, target), link);
      await two.saveInstructions({ contents: 'Written through a relative link.\n' });
      eq([fs.lstatSync(link).isSymbolicLink(), fs.readlinkSync(link) === path.relative(one.home, target), fs.readFileSync(target, 'utf8')],
        [true, true, 'Written through a relative link.\n'], 'a relative link whose file is missing stays a link, and the save creates the file it points to');
    } finally { await one.engine.dispose(); await two.dispose(); }
  });

  /* ── skills ── */
  await section('skills', async () => {
    const skillSettings = require(path.join(dir, 'skill-settings.js'));
    const data = tmp('vm-skills-data');
    const home = tmp('vm-skills-codex');
    /* What Codex holds, for both: the skills turned off and the budget, changed one request at a time, each after the
       other engine has had a turn. */
    const codex = { off: new Set(), budget: 0 };
    const serverOf = () => ({ home, async request(method, params) {
      await new Promise((r) => setImmediate(r));
      if (method === 'skills/config/write') { if (params.enabled === false) codex.off.add(params.name); else codex.off.delete(params.name); }
      if (method === 'config/value/write') codex.budget = params.value || 0;
      await new Promise((r) => setImmediate(r));
      return { status: 'ok' };
    } });
    const engineOf = (settings) => skillSettings.create({ ctx: { dataDir: data, codexSettings: () => settings.now }, codexHomeOf: (sv) => sv.home });
    const a = { now: {} }, b = { now: {} };
    const ea = engineOf(a), eb = engineOf(b);
    const record = () => { try { return JSON.parse(fs.readFileSync(path.join(data, skillSettings.STATE_FILE), 'utf8'))[home] || null; } catch (_) { return null; } };
    const lost = [];
    for (let i = 0; i < ROUNDS; i++) {
      a.now = { disabledSkills: [`a${i}`, 'both'], skillsListBudget: 100 + i };
      b.now = { disabledSkills: [`b${i}`, 'both'], skillsListBudget: 200 + i };
      await Promise.all([ea.skillSettings.apply(serverOf()), eb.skillSettings.apply(serverOf())]);
      const kept = new Set((record() || {}).disabled || []);
      for (const n of codex.off) if (!kept.has(n)) lost.push(`${n} in round ${i}`);
    }
    a.now = {};
    b.now = {};
    await Promise.all([ea.skillSettings.apply(serverOf()), eb.skillSettings.apply(serverOf())]);
    await ea.skillSettings.apply(serverOf());
    eq([lost, [...codex.off], codex.budget, record()], [[], [], 0, null],
      'two engines applying other skill settings to one Codex home at once, twenty rounds: no skill they turned off drops out of the record, and with the settings cleared every one is on again and the budget taken out');
  });

  /* ── token mode ── */
  await section('token mode', async () => {
    const r = room('vm-mode');
    const tree = treeOf('vm-mode-tree', '# mode');
    try {
      await r.engine.installPlugin({ source: tree, python: S });
      const load = () => { const m = /\[plugins\."agent-work-plan@agent-tower"\][^[]*?enabled = (true|false)/.exec(r.config()); return m ? m[1] : 'none'; };
      const inA = (o) => r.engine.pluginTokenMode({ unload: true, source: tree, client: 'editor-a', mode: 'interface', ...o });
      const inB = (o) => r.engine.pluginTokenMode({ unload: false, source: tree, python: S, client: 'editor-b', mode: 'all', ...o });
      let t = 1000;
      const opened = [await inA({ chosen: true, now: t++ }), load(), await inB({ chosen: true, now: t++ }), load()];
      const writes = r.count('config/batchWrite');
      const seen = [];
      for (let i = 0; i < ROUNDS; i++) {
        seen.push(await inA({ now: t++ }), load(), await inB({ now: t++ }), load());
        seen.push(await inA({ chosen: true, now: t++ }), load(), await inB({ chosen: true, now: t++ }), load());
      }
      eq([opened, r.count('config/batchWrite') - writes, [...new Set(seen.filter((x) => x === 'true' || x === 'false'))]],
        [['unloaded', 'false', 'loaded', 'true'], 0, ['true']],
        'an Interface features editor, then another editor, open a window each; twenty rounds of passes and reloads in both: the later choice keeps the plugin loaded and nothing writes to config.toml');
      /* The first editor's user picks a mode again: All features, then Interface features. */
      const changed = [await inA({ unload: false, python: S, mode: 'all', picked: true, now: t++ }), await inA({ picked: true, now: t++ }), load()];
      const after = r.count('config/batchWrite');
      for (let i = 0; i < ROUNDS; i++) { await inB({ now: t++ }); await inB({ chosen: true, now: t++ }); }
      eq([changed, r.count('config/batchWrite') - after, load()], [['left', 'unloaded', 'false'], 0, 'false'],
        'a mode picked later in the first editor decides: the plugin is unloaded, and the other editor\'s passes and reloads leave it so');
      /* The other editor's window opens with Essential features, picked while it was closed: a choice of its own. */
      const essential = [await inB({ mode: 'essential', chosen: true, now: t++ }), load()];
      eq(essential, ['loaded', 'true'], 'a window that opens with another mode than the one recorded for its editor counts that mode as chosen then');
      /* The first editor's mode unloads the plugin again, then the user has Codex stop loading it: a mode picked
         afterwards in the other editor leaves it unloaded. */
      await inA({ picked: true, now: t++ });
      await r.engine.setPluginLoaded({ enabled: false });
      const stopped = [fs.existsSync(path.join(names.planDir(r.home), plugin.UNLOADED_MARKER)), await inB({ picked: true, now: t++ }), load()];
      eq(stopped, [false, 'left', 'false'], 'Stop Loading makes the plugin one the user stopped: no token mode picked later loads it again');
      await r.engine.installPlugin({ source: tree, python: S, load: true });
      /* A newer build's window makes a choice; this build's windows leave whether Codex loads the plugin to it. */
      await inB({ picked: true, now: t++, build: { version: '999.0.0', installed: 0 } });
      const byNewer = r.count('config/batchWrite');
      const held = [await inA({ unload: false, python: S, mode: 'all', picked: true, now: t++ }), await inA({ picked: true, now: t++ })];
      eq([held, r.count('config/batchWrite') - byNewer], [['held', 'held'], 0], 'once a newer build has written the choice, this build\'s choices change nothing in Codex');
    } finally { await r.engine.dispose(); }
  });

  /* ── trust ── */
  await section('trust', async () => {
    const r = room('vm-trust');
    const ours = treeOf('vm-trust-ours', '# this build');
    const older = treeOf('vm-trust-older', '# an older build');
    /* What a build that writes no note does when it finds a copy that is not its own: it stages its tree and has Codex
       install it. */
    const putBack = async () => {
      const manifest = plugin.stageMarketplace(r.stage, { source: older, python: S });
      await plugin.withAppServer({ program: process.execPath, args: [fakeServer], env: { ...process.env, FAKE_CODEX_EXTRA: extra }, home: r.home },
        (sv) => sv.request('plugin/install', { marketplacePath: manifest, pluginName: names.PLUGIN }));
    };
    const trusted = () => {
      const out = {};
      for (const m of r.config().matchAll(/\[hooks\.state\."([^"]+)"\][^[]*?trusted_hash = "([^"]+)"/g)) out[m[1]] = m[2];
      return out;
    };
    try {
      await r.engine.installPlugin({ source: ours, python: S });
      const own = await r.engine.pluginHooks({ source: ours });
      const first = await r.engine.trustPluginHooks({ shown: own.review, source: ours });
      const ownHashes = trusted();
      const wrote = [];
      const offered = [];
      for (let i = 0; i < ROUNDS; i++) {
        await putBack();
        const listed = await r.engine.pluginHooks({ source: ours });
        offered.push(listed.ours !== false);
        const before = JSON.stringify(trusted());
        await r.engine.trustPluginHooks({ shown: listed.review, source: ours });
        if (JSON.stringify(trusted()) !== before) wrote.push(i);
      }
      eq([first.trusted > 0, Object.keys(ownHashes).length, wrote, offered.filter(Boolean).length, JSON.stringify(trusted()) === JSON.stringify(ownHashes)],
        [true, own.review.length, [], 0, true],
        'an older build putting its copy back twenty times: the hooks of that copy are listed as not this build\'s to trust, and the trust given to this build\'s copy stays as it was');
      await r.engine.installPlugin({ source: ours, python: S });
      const back = await r.engine.pluginHooks({ source: ours });
      eq([back.ours, back.review.length], [true, 0], 'with this build\'s copy back in place, its hooks are this build\'s to trust, and already trusted');
    } finally { await r.engine.dispose(); }
  });

  /* ── elsewhere ── */
  await section('elsewhere', async () => {
    const OLD = { version: '7.0.0', installed: 1000 }, NEW = { version: '7.0.0', installed: 2000 };
    /* An engine of the older build against Codex home `name`, sharing the Agent Tower folder of `r`, the newer build's. */
    const besideOf = (r, name) => {
      const home = tmp(`${name}-codex`);
      const log = path.join(tmp(`${name}-log`), 'requests.jsonl');
      const channel = { name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home, FAKE_CODEX_LOG: log } };
      const engine = createEngine({ channels: () => [channel], env: process.env, agentTowerHome: r.aph, storageDir: tmp(`${name}-storage`) });
      return { home, engine, count: (method) => readJsonLines(log).filter((x) => x.method === method).length };
    };
    const stampOf = (stage) => { try { return fs.readFileSync(path.join(stage, plugin.STAGED_BY), 'utf8'); } catch (_) { return ''; } };
    const stagedDigest = (stage) => { try { return fs.readFileSync(path.join(stage, names.PLUGIN, plugin.DIGEST_FILE), 'utf8'); } catch (_) { return ''; } };

    /* Both builds carry the same files, as one version VS Code installed twice: the older build's Install command. */
    const same = room('vm-else-same');
    const older = besideOf(same, 'vm-else-same-older');
    const tree = treeOf('vm-else-same-tree', '# both builds');
    try {
      await same.engine.installPlugin({ source: tree, python: S, build: NEW });
      const stamp = stampOf(same.stage);
      const r = await older.engine.installPlugin({ source: tree, python: S, build: OLD, load: true });
      const st = await older.engine.pluginStatus({ source: tree, python: S });
      const hooks = await older.engine.pluginHooks({ source: tree });
      eq([r.newer, r.placed, r.loaded, st.installed.why, st.load, hooks.ours, hooks.review.length > 0, stampOf(same.stage) === stamp, older.count('plugin/install')],
        [NEW, true, true, 'current', 'loaded', true, true, true, 1],
        'the older build\'s Install command, into a Codex home with no copy, installs the newer build\'s copy of the same files as it was staged, leaving its note; its hooks then wait for this build\'s trust');
      const passes = [];
      for (let i = 0; i < ROUNDS; i++) { passes.push(await passOf(same, tree, NEW)()); passes.push(await passOf(older, tree, OLD)()); }
      eq([passes.filter(Boolean).length, same.count('plugin/install'), older.count('plugin/install'), stampOf(same.stage) === stamp], [0, 1, 1, true],
        'then twenty rounds of both builds\' passes install nothing in either Codex home');
    } finally { await same.engine.dispose(); await older.engine.dispose(); }

    /* The newer build carries other files: the older build's start-up pass. */
    const other = room('vm-else-other');
    const behind = besideOf(other, 'vm-else-other-older');
    const theirs = treeOf('vm-else-other-new', '# the newer build');
    const ours = treeOf('vm-else-other-old', '# the older build');
    try {
      await other.engine.installPlugin({ source: theirs, python: S, build: NEW });
      const stamp = stampOf(other.stage), staged = stagedDigest(other.stage);
      const r = await passOf(behind, ours, OLD)();
      const hooks = await behind.engine.pluginHooks({ source: ours });
      eq([!!r && r.newer, !!r && r.placed, plugin.installedDigest(behind.home, '1.0.0') === plugin.sourceDigest(theirs), hooks.ours,
        stampOf(other.stage) === stamp, stagedDigest(other.stage) === staged],
      [NEW, true, true, false, true, true],
      'the older build\'s start-up pass, into a Codex home with no copy, installs the newer build\'s copy as it was staged, not its own, and does not take those hooks for its own to trust');
      for (let i = 0; i < ROUNDS; i++) { await passOf(other, theirs, NEW)(); await passOf(behind, ours, OLD)(); }
      eq([other.count('plugin/install'), behind.count('plugin/install'), plugin.installedDigest(behind.home, '1.0.0') === plugin.sourceDigest(theirs), stampOf(other.stage) === stamp],
        [1, 1, true, true], 'then twenty rounds of both builds\' passes install nothing more, and the newer build\'s copy stays in both');
    } finally { await other.engine.dispose(); await behind.engine.dispose(); }
  });
};
