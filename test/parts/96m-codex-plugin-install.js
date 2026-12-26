// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin for Codex (src/engines/codex/plugin.js and plugin-plans.js): staging it and fitting it to the
 * Node launcher, telling whether Codex holds this copy, installing it through the engine into a CODEX_HOME that has nothing of
 * it and reading config.toml back, trusting its hooks, following the token mode, the settings its hooks read, holding
 * back while Codex loads the same plugin from another marketplace, copying the plans aside and removing it. Against a
 * plugin tree made here and the stand-in app-server with the answers for plugins (test/fake-codex/plugin.js), which
 * keeps a config.toml and a cache as Codex does.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const ID = (n) => `01a20000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/* The script the plugin starts its hooks with on Linux and macOS, as the plugin carries it. */
const RUN_PYTHON = fs.readFileSync(path.join(__dirname, '..', '..', 'chat', 'src', 'claude-workplan', 'run-python.sh'), 'utf8');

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
  for (const n of ['inject', 'run-event', 'plan-mcp']) w(`agent-work-plan/hooks/${n}.js`, `'use strict';\n${line ? `// ${line}` : ''}`);
  w('agent-work-plan/hooks/run-python.sh', RUN_PYTHON);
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
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { zoneFile } = require(path.join(root, 'chat', 'src', 'shared', 'hook-settings.js'));
  const { machineName } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const OTHER = { launcher: ['py', '-3'], executable: 'C:/Python/python.exe', version: '3.12' };

  /* ── staging and fitting to the Node launcher ── */
  const tree = makeTree(path.join(tmp('codex-plugin-tree'), 'codex-plugin'));
  {
    const wrong = makeTree(path.join(tmp('codex-plugin-wrong'), 'codex-plugin'), { marketplace: 'elsewhere' });
    const stage = path.join(tmp('codex-stage-wrong'), 'codex');
    let said = '';
    try { plugin.stageMarketplace(stage, { source: wrong }); } catch (e) { said = e.message; }
    eq([/named "elsewhere", not agent-tower/.test(said), fs.existsSync(stage)], [true, false],
      'a plugin tree whose marketplace is not agent-tower is refused before anything is staged');

    /* Every hook and the MCP server start the Node form of their script through the launcher in the Agent Tower folder,
       whatever the Python found here, and the copy holds the files the plugin ships but its Python files, which come only
       from the copy in Codex's cache it replaces (96zf3-codex-old-python), and nothing else (no launcher.json). */
    const aph = path.join(tmp('codex-stage-aph'), 'u s', '.agent-tower');
    const copyFor = (platform, python) => {
      const at = path.join(tmp(`codex-stage-${platform}`), 'codex');
      plugin.stageMarketplace(at, { source: tree, python, platform, agentTowerHome: aph });
      const p = path.join(at, 'agent-work-plan');
      return { at, hooks: read(path.join(p, 'hooks', 'hooks.json')), mcp: read(path.join(p, '.mcp.json')), digest: read(path.join(p, plugin.DIGEST_FILE)).split('\n'),
        files: listing(p).map((l) => l.split('=')[0]).filter((f) => f !== plugin.DIGEST_FILE) };
    };
    const shippedFiles = listing(path.join(tree, 'agent-work-plan')).map((l) => l.split('=')[0]).filter((f) => !/^hooks\/(.*\.py|run-python\.sh)$/.test(f));
    for (const platform of ['win32', 'linux']) {
      const launcher = plugin.launcherFor({ agentTowerHome: aph, platform });
      const c3 = copyFor(platform, plugin.SHIPPED_PYTHON), cOther = copyFor(platform, OTHER), cNone = copyFor(platform, null);
      const h3 = JSON.parse(c3.hooks).hooks;
      const word = plugin.programWord(launcher, platform);
      eq([c3.digest[0] === plugin.sourceDigest(tree), c3.digest[1], h3.UserPromptSubmit[0].hooks[0].command, h3.Stop[0].hooks[0].command,
        JSON.parse(c3.mcp).mcpServers.work_plan, c3.files, fs.existsSync(path.join(c3.at, '.agents', 'plugins', 'marketplace.json'))],
      [true, `node ${launcher}`, `${word} "\${PLUGIN_ROOT}/hooks/inject.js" "\${PLUGIN_DATA}"`, `${word} "\${PLUGIN_ROOT}/hooks/run-event.js" "\${PLUGIN_DATA}"`,
        { command: launcher, args: ['./hooks/plan-mcp.js'], cwd: '.' }, shippedFiles, true],
      `on ${platform} each hook starts the launcher with the Node form of its script and the MCP server is the launcher with its script; the digest is that of the shipped files and the fit names the launcher`);
      eq([cOther.hooks === c3.hooks, cOther.mcp === c3.mcp, cOther.digest[1], cNone.hooks === c3.hooks, cNone.files], [true, true, `node ${launcher}`, true, shippedFiles],
        `on ${platform} another Python, or none, gives the very same copy, with its hooks, MCP server and skills`);
    }
    eq([plugin.programWord('C:\\Users\\a b\\.agent-tower\\bin\\run-node.cmd', 'win32'), plugin.programWord('C:\\Users\\ab\\.agent-tower\\bin\\run-node.cmd', 'win32'),
      plugin.programWord("/home/o'b/.agent-tower/bin/run-node", 'linux'), plugin.programWord('/home/ob/.agent-tower/bin/run-node', 'darwin')],
    ['C":\\Users\\a b\\.agent-tower\\bin\\run-node.cmd"', 'C:\\Users\\ab\\.agent-tower\\bin\\run-node.cmd', "'/home/o'\"'\"'b/.agent-tower/bin/run-node'", '/home/ob/.agent-tower/bin/run-node'],
    'a launcher path of plain characters is written bare; on Windows another is quoted from its second character, which PowerShell and cmd.exe both run, and elsewhere in single quotes');

    const noNode = makeTree(path.join(tmp('codex-plugin-no-node'), 'codex-plugin'));
    fs.unlinkSync(path.join(noNode, 'agent-work-plan', 'hooks', 'inject.js'));
    let unstaged = '';
    try { plugin.stageMarketplace(path.join(tmp('codex-stage-no-node'), 'codex'), { source: noNode, agentTowerHome: aph }); } catch (e) { unstaged = e.message; }
    eq(/no Node form of the scripts its hooks start: hooks\/inject\.js/.test(unstaged), true, 'a hook whose script has no Node form stops the staging rather than registering a script that is not there');

    const odd = makeTree(path.join(tmp('codex-plugin-odd'), 'codex-plugin'));
    const f = path.join(odd, 'agent-work-plan', 'hooks', 'hooks.json');
    fs.writeFileSync(f, read(f).replace('python3 \\"${PLUGIN_ROOT}/hooks/inject.py', 'env python3 \\"${PLUGIN_ROOT}/hooks/inject.py'));
    let thrown = '';
    try { plugin.stageMarketplace(path.join(tmp('codex-stage-odd'), 'codex'), { source: odd, python: OTHER }); } catch (e) { thrown = e.message; }
    if (/not in the form/.test(thrown)) ok('a hook command of another shape stops the fitting rather than leaving it naming a program the launcher does not replace');
    else bad(`a hook command of another shape was fitted anyway: ${thrown}`);

    fs.mkdirSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__'), { recursive: true });
    fs.writeFileSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__', 'x.pyc'), 'bytes');
    const again = path.join(tmp('codex-stage-pyc'), 'codex');
    plugin.stageMarketplace(again, { source: tree });
    eq([plugin.sourceDigest(tree), fs.existsSync(path.join(again, 'agent-work-plan', 'hooks', '__pycache__'))], [read(path.join(again, 'agent-work-plan', plugin.DIGEST_FILE)).split('\n')[0], false],
      'Python\'s bytecode beside the scripts is neither staged nor counted in the digest');
    fs.rmSync(path.join(tree, 'agent-work-plan', 'hooks', '__pycache__'), { recursive: true, force: true });
  }

  /* ── whether Codex holds this copy ── */
  for (const platform of ['win32', 'linux']) {
    const home = tmp(`codex-home-state-${platform}`);
    const stage = path.join(tmp(`codex-stage-state-${platform}`), 'codex');
    plugin.stageMarketplace(stage, { source: tree, platform });
    const cache = (v) => path.join(names.cacheDir(home), v);
    const into = (v, from = stage) => { fs.rmSync(cache(v), { recursive: true, force: true }); fs.mkdirSync(path.dirname(cache(v)), { recursive: true }); fs.cpSync(path.join(from, 'agent-work-plan'), cache(v), { recursive: true }); };
    const why = (o) => plugin.installState(home, { source: tree, platform, ...o }).why;
    const seen = [why()];
    into('1.0.0');
    seen.push(why(), why({ python: plugin.SHIPPED_PYTHON }), why({ python: OTHER }), why({ python: null }), why({ python: null, agentTowerHome: path.join(home, 'elsewhere') }));
    const fitFile = path.join(cache('1.0.0'), plugin.DIGEST_FILE);
    const fitted = read(fitFile);
    fs.writeFileSync(fitFile, `${fitted.split('\n')[0]}\nrun-python.sh\n`);
    seen.push(why(), why({ python: plugin.SHIPPED_PYTHON }));
    fs.writeFileSync(fitFile, fitted);
    const changed = makeTree(path.join(tmp('codex-plugin-changed'), 'codex-plugin'), { line: '# one more line\n' });
    seen.push(plugin.installState(home, { source: changed, platform }).why);
    fs.unlinkSync(path.join(cache('1.0.0'), plugin.DIGEST_FILE));
    seen.push(why());
    fs.rmSync(cache('1.0.0'), { recursive: true, force: true });
    into('0.9.0');
    seen.push(why());
    eq(seen, ['not installed', 'current', 'current', 'current', 'current', 'launcher differs', 'current', 'launcher differs', 'files differ', 'no digest', 'other version'],
      `on ${platform}, Codex's copy is current with the same version and files whatever Python is found now, and not when it starts another launcher or, as an earlier build's copy, Python`);
  }

  /* ── the settings the hooks read ── */
  {
    const v = plugin.settingsValues;
    const pick = (o) => [o.enabled, o.brief, o.tellTimeZone, o.replyImages, o.skillSearch, o.unloaded];
    eq([pick(v({ mode: 'interface', skillSearch: 'on' })), pick(v({ mode: 'essential' })), pick(v({ mode: 'all', skillSearch: 'on' })),
      pick(v({ mode: 'custom', workPlan: false, conversationBrief: true, timeZone: false, skillSearch: 'nonsense' })), pick(v({}))],
    [[false, false, false, false, 'off', true], [true, false, true, true, 'auto', false], [true, true, true, true, 'on', false],
      [false, true, false, true, 'auto', false], [true, true, true, true, 'auto', false]],
    'Interface turns the plan, the brief, the time zone and the search off and marks the plugin unloaded, Essential keeps the plan and the time zone, All everything, and Custom follows each setting');
    eq([v({ mode: 'interface' }).replyImages, v({ mode: 'interface', replyImages: false }).replyImages, v({ mode: 'all', replyImages: false }).replyImages],
      [false, false, false], 'the reply images follow agentTower.chat.replyImages, and Interface features adds no note on them');
    eq(['interface', 'essential', 'all', 'custom'].map((mode) => v({ mode }).wakeUps).concat(v({ mode: 'custom', wakeUps: false }).wakeUps, v({ mode: 'all', wakeUps: false }).wakeUps),
      [false, false, true, true, false, true], 'config.json says wake-ups are sent in All features, and in Custom while agentTower.chat.codex.wakeUps is on');
    /* The MCP server leaves set_wakeup out of its list, and refuses a call of it, while config.json says none is sent. */
    {
      const cp = require('child_process');
      const wakeHome = tmp('codex-home-wakeups');
      const server = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'plan-mcp.js');
      const thread = '01a2eeee-0000-7000-8000-0000000002b7';
      const ask = (env) => {
        const lines = [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list', params: {} },
          { id: 3, method: 'tools/call', params: { name: 'set_wakeup', arguments: { thread, prompt: 'Go on with the work.' } } }];
        const r = cp.spawnSync(process.execPath, [server], { input: lines.map((l) => JSON.stringify({ jsonrpc: '2.0', ...l })).join('\n') + '\n',
          env: { ...process.env, CODEX_HOME: wakeHome, ...env }, encoding: 'utf8', timeout: 60000 });
        const answers = String(r.stdout || '').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
        const of = (id) => (answers.find((a) => a.id === id) || {}).result || {};
        return { listed: (of(2).tools || []).some((x) => x.name === 'set_wakeup'), error: of(3).isError === true, text: ((of(3).content || [])[0] || {}).text || '',
          file: fs.existsSync(path.join(names.planDir(wakeHome), `${thread}.wakeup`)) };
      };
      const wakeMarker = tmp('codex-marker-wakeups');
      plugin.writeSettings(wakeHome, v({ mode: 'essential' }), { marker: wakeMarker });
      const off = ask({});
      plugin.writeSettings(wakeHome, v({ mode: 'all' }), { marker: wakeMarker });
      const on = ask({});
      eq([off.listed, off.error, /^Not set: Agent Tower sends no wake-ups/.test(off.text), off.file, on.listed, on.error, /^Wake-up set: /.test(on.text), on.file],
        [false, true, true, false, true, false, true, true],
        "Codex's MCP server does not offer set_wakeup while config.json says no wake-up is sent, refuses a call of it saying why, and sets one once they are sent");
    }
    /* A server Codex started from an earlier copy of the plugin says so in each supervise_* answer: its own file changed,
       or Codex's cache has another version's folder made since it started. */
    {
      const cp = require('child_process');
      const cache = tmp('codex-cache-old-copy');
      const hooksOf = (v) => path.join(cache, v, 'hooks');
      const from = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
      fs.mkdirSync(hooksOf('1.0.0'), { recursive: true });
      for (const f of fs.readdirSync(from)) if (fs.statSync(path.join(from, f)).isFile()) fs.copyFileSync(path.join(from, f), path.join(hooksOf('1.0.0'), f));
      const script = `const m = require(process.argv[1]); const fs = require('fs'); const path = require('path');
const said = () => m.respond({ method: 'tools/call', params: { name: 'supervise_list', arguments: {} } }).content[0].text;
const plain = () => m.respond({ method: 'tools/call', params: { name: 'clear_wakeup', arguments: {} } }).content[0].text;
const out = [m.old_copy(), said().endsWith(m.OLD_COPY)];
/* The file system's clock is coarser than Date.now(): the later version comes a moment after the server started. */
const until = Date.now() + 200; while (Date.now() < until) { /* wait */ }
const next = path.join(process.argv[2], '1.0.1', 'hooks');
fs.mkdirSync(next, { recursive: true });
fs.copyFileSync(process.argv[1], path.join(next, 'plan-mcp.js'));
out.push(m.old_copy(), said().endsWith('\\n\\n' + m.OLD_COPY), plain().includes(m.OLD_COPY));
fs.rmSync(path.join(process.argv[2], '1.0.1'), { recursive: true });
out.push(m.old_copy());
fs.appendFileSync(process.argv[1], '\\n// changed\\n');
out.push(m.old_copy());
process.stdout.write(JSON.stringify(out));`;
      const r = cp.spawnSync(process.execPath, ['-e', script, path.join(hooksOf('1.0.0'), 'plan-mcp.js'), cache],
        { encoding: 'utf8', env: { ...process.env, CODEX_HOME: tmp('codex-home-old-copy'), CODEX_THREAD_ID: '' }, timeout: 60000 });
      let got;
      try { got = JSON.parse(r.stdout); } catch (_) { got = { unparsed: r.stdout, err: (r.stderr || '').slice(-400) }; }
      eq(got, [false, false, true, true, false, false, true],
        "Codex's MCP server notes in a supervise_* answer, and no other, that it runs an earlier copy than Codex holds: once another version's folder is made in the cache, or its own file changed");
    }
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

  /* ── plans copied between folders ── */
  {
    const base = tmp('codex-plans-merge');
    const [a, b, c, target] = ['a', 'b', 'c', 'target'].map((n) => path.join(base, n));
    const [A, B, C, D, E, F] = [1, 2, 3, 4, 5, 6].map(ID);
    put(path.join(a, `${A}.json`), '{"nodes":[{"title":"a"}]}', 1000);
    put(path.join(a, `${A}.wakeup`), 'at 9', 1000);
    put(path.join(a, `${A}.title.json`), '{"title":"A"}', 1001);
    put(path.join(a, 'closed', `${A}.json`), '{"nodes":[]}', 999);
    put(path.join(a, `${B}.json`), '{', 2000);
    put(path.join(a, `${C}.json`), '{"nodes":[{"title":"c old"}]}', 3000);
    put(path.join(a, `${F}.json`), 'not json', 3000);
    put(path.join(a, 'config.json'), '{"enabled":true}', 3000);
    put(path.join(b, `${B}.json`), '{"nodes":[{"title":"b"}]}', 1500);
    put(path.join(b, `${D}.json`), '{"nodes":[{"title":"d"}]}', 500);
    put(path.join(b, 'WHAT-THIS-IS.txt'), 'note', 500);
    put(path.join(c, `${C}.json`), '{"nodes":[{"title":"c newer"}]}', 2500);
    put(path.join(c, `${E}.json`), '{"nodes":[{"title":"e"}]}', 4000);
    put(path.join(target, `${C}.json`), '{"nodes":[{"title":"c here"}]}', 5000);
    const sources = [listing(a), listing(b), listing(c)];

    const r = plans.mergePlans(target, [a, b, c]);
    eq([r.copied.sort(), r.kept, r.skipped.map((x) => x.id)], [[A, B, D, E].sort(), [C], [F]],
      'each conversation\'s newest plan that parses is copied, a newer one already there is kept, and one that parses nowhere is reported');
    const at = (rel) => fs.statSync(path.join(target, rel)).mtimeMs;
    eq([read(path.join(target, `${A}.wakeup`)), read(path.join(target, 'closed', `${A}.json`)), read(path.join(target, `${B}.json`)),
      read(path.join(target, `${C}.json`)), read(path.join(target, `${E}.json`)), at(`${A}.json`) === fs.statSync(path.join(a, `${A}.json`)).mtimeMs,
      fs.existsSync(path.join(target, 'config.json')), fs.existsSync(path.join(target, 'WHAT-THIS-IS.txt'))],
    ['at 9', '{"nodes":[]}', '{"nodes":[{"title":"b"}]}', '{"nodes":[{"title":"c here"}]}', '{"nodes":[{"title":"e"}]}', true, false, false],
    'a conversation moves with its side files and closed rows and keeps its times; a plan that does not parse gives way to an older copy that does; settings stay behind');
    eq([listing(a), listing(b), listing(c)], sources, 'and the sources are left exactly as they were');
    eq(fs.readdirSync(base).filter((n) => n.startsWith('.')), [], 'no temporary folder is left beside the target');
    const twice = plans.mergePlans(target, [a, b, c]);
    eq([twice.copied, twice.files], [[], 0], 'copying again finds everything in place and copies nothing');
    put(path.join(a, `${A}.json`), '{"nodes":[{"title":"a later"}]}', 6000);
    const third = plans.mergePlans(target, [a, b, c]);
    eq([third.copied, read(path.join(target, `${A}.json`)), read(path.join(target, `${A}.wakeup`))], [[A], '{"nodes":[{"title":"a later"}]}', 'at 9'],
      'a plan written after the copy is copied by the next run, with its side files');
  }

  /* ── through the engine, against the stand-in app-server ── */
  const home = tmp('codex-home-engine');
  const aph = tmp('agent-tower-engine');
  const log = path.join(tmp('codex-fake-log'), 'requests.jsonl');
  const env = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home, FAKE_CODEX_LOG: log };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }], env: process.env,
    agentTowerHome: aph, storageDir: tmp('codex-storage') });
  const requests = () => readJsonLines(log).map((r) => r.method);
  const config = () => read(path.join(home, 'config.toml')) || '';
  const raw = (fn, e = {}) => plugin.withAppServer({ program: process.execPath, args: [fakeServer, 'app-server'], env: { ...process.env, ...env, ...e }, home }, fn);
  const S = plugin.SHIPPED_PYTHON;
  try {
    /* A CODEX_HOME with nothing of the plugin. The plan folder another copy's plugin would have, with a window's entry
       in it, is no copy that Codex loads. */
    const otherPlans = path.join(names.dataRoot(home), 'agent-work-plan-elsewhere', 'windows');
    fs.mkdirSync(otherPlans, { recursive: true });
    fs.writeFileSync(path.join(otherPlans, `${process.pid}.json`), '{}');
    /* Codex Plus's copy left in Codex's cache by its last release, which took the registration out. */
    const leftCache = path.join(home, 'plugins', 'cache', 'codex-plus', 'agent-work-plan', '1.0.0');
    fs.mkdirSync(leftCache, { recursive: true });
    const fresh = await engine.pluginStatus({ source: tree, python: S });
    eq([fresh.installed.why, fresh.load, fresh.others, fresh.stagedBy, Object.keys(fresh).sort()],
      ['not installed', 'no entry', [], null, ['home', 'installed', 'load', 'others', 'pluginsOff', 'stagedBy', 'unloadedByTokenMode']],
      'before the install the status says what Codex holds, that it loads no other copy, and that no build staged it');
    const done = await engine.installPlugin({ source: tree, python: S });
    const st = await engine.pluginStatus({ source: tree, python: S });
    eq([done.version, done.loaded, done.stage === names.stageDir(aph), config().includes('[marketplaces.agent-tower]'),
      config().includes('[plugins."agent-work-plan@agent-tower"]'), st.installed.why, st.load, st.others, fs.readdirSync(aph)],
    ['1.0.0', true, true, true, true, 'current', 'loaded', [], ['marketplace']],
    'installed through the engine: the marketplace is staged in the Agent Tower folder, registered, the plugin listed and loaded, Codex\'s copy is this one, and nothing else is written there');
    eq([path.basename(names.planDir(home)), path.dirname(names.planDir(home)) === names.dataRoot(home)], ['agent-work-plan-agent-tower', true],
      'its plan folder is the one Codex gives this plugin of the agent-tower marketplace');
    eq([fs.existsSync(path.join(names.planDir(home), 'cache-left-codex-plus.json')), fs.existsSync(leftCache)], [true, true],
      'the install records when it first found Codex Plus\'s cached copy unnamed in config.toml, and leaves that cache for a later install');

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

    /* A note beside the staged marketplace names the build that staged it; an older build's install leaves a newer
       build's copy in place. */
    const stage = names.stageDir(aph);
    const ownStamp = (await engine.pluginStatus({ source: tree })).stagedBy;
    const later = { version: '999.0.0', installed: 0 };
    const laterTree = makeTree(path.join(tmp('codex-plugin-later'), 'codex-plugin'), { line: '# a later build\n' });
    await engine.installPlugin({ source: laterTree, python: S, build: later });
    await engine.setPluginLoaded({ enabled: false });
    const left = await engine.installPlugin({ source: tree, python: S, load: 'keep' });
    const loadedAgain = await engine.installPlugin({ source: tree, python: S, load: true });
    eq([ownStamp && ownStamp.version, plugin.stagedBy(stage), left.newer, left.loaded, loadedAgain.newer, loadedAgain.loaded,
      plugin.installedDigest(home, '1.0.0') === plugin.sourceDigest(laterTree), fs.existsSync(path.join(names.cacheDir(home), '1.0.0', plugin.STAGED_BY))],
    [JSON.parse(read(path.join(root, 'package.json'))).version, later, later, false, later, true, true, false],
    'the stage notes the build that staged it, outside the plugin Codex copies; the install an older build runs at start-up leaves the newer build\'s copy as it is, and the older build\'s Install command only has Codex load that copy');
    /* Leave the stage as a build that writes no note leaves it. */
    fs.rmSync(path.join(stage, plugin.STAGED_BY));
    await engine.installPlugin({ source: tree, python: S });
    eq([plugin.installedDigest(home, '1.0.0') === plugin.sourceDigest(tree), (plugin.stagedBy(stage) || {}).version],
      [true, JSON.parse(read(path.join(root, 'package.json'))).version], 'a copy no build noted is replaced, and the stage notes this build');

    /* The trust in the hooks. */
    const first = await engine.pluginHooks();
    const stale = await engine.trustPluginHooks({ shown: first.review.slice(1), source: tree });
    const trusted = await engine.trustPluginHooks({ shown: first.review, source: tree });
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
    await engine.trustPluginHooks({ shown: modified.review, source: changed });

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
    eq([cj.enabled, cj.brief, cj.offerMinTurns, cj.compactTokenLimit, cj.extensionMarkers, JSON.parse(read(zoneFile(names.planDir(home), machineName())))],
      [true, true, 4, 180000, [gs], { timeZone: 'America/Los_Angeles' }], 'the hooks\' settings and the reader\'s time zone, in this machine\'s file, go into the plan directory');

    /* With no Python. */
    await engine.installPlugin({ source: tree, python: null });
    const v = path.join(names.cacheDir(home), '1.0.0');
    eq([Object.keys(JSON.parse(read(path.join(v, 'hooks', 'hooks.json'))).hooks), fs.existsSync(path.join(v, 'skills')), (await engine.pluginHooks()).total,
      (await engine.pluginStatus({ source: tree, python: null })).installed.why, (await engine.pluginStatus({ source: tree, python: S })).installed.why],
    [['UserPromptSubmit', 'Stop'], true, 3, 'current', 'current'], 'with no Python Codex holds the plugin with its hooks and skills, which start Node, and a Python found later changes nothing');
    await engine.installPlugin({ source: tree, python: S });
    await engine.trustPluginHooks({ shown: (await engine.pluginHooks()).review });

    /* The same plugin from another marketplace, loaded: this one is not loaded beside it. */
    const otherTree = makeTree(path.join(tmp('codex-other-tree'), 'codex-plugin'), { marketplace: 'elsewhere' });
    await raw(async (s) => {
      await s.request('marketplace/add', { source: otherTree });
      await s.request('plugin/install', { marketplacePath: path.join(otherTree, '.agents', 'plugins', 'marketplace.json'), pluginName: 'agent-work-plan' });
    });
    const both = await engine.pluginStatus({ source: tree });
    eq([both.others, both.load], [['agent-work-plan@elsewhere'], 'loaded'], 'the status names the other copy Codex loads');
    eq(await engine.setPluginLoaded({ enabled: false }), { enabled: false }, 'this one can still be stopped');
    const stepped = await engine.pluginStatus({ source: tree });
    const loadsOf = (id) => /enabled = (true|false)/.exec(config().split(`[plugins."${id}"]`)[1] || '');
    eq([stepped.load, stepped.others, (loadsOf('agent-work-plan@agent-tower') || [])[1], (loadsOf('agent-work-plan@elsewhere') || [])[1]],
      ['not loaded', ['agent-work-plan@elsewhere'], 'false', 'true'],
      'with both copies loaded, stopping this one is written for this one alone, without the other being stopped first');
    /* Both loaded again, as the user may set them by hand: Interface features unloads this one, and the other stays. */
    await raw((s) => s.request('config/batchWrite', { edits: [{ keyPath: 'plugins."agent-work-plan@agent-tower".enabled', value: true, mergeStrategy: 'upsert' }],
      filePath: null, expectedVersion: null, reloadUserConfig: true }));
    const asInterface = await engine.pluginTokenMode({ unload: true, source: tree });
    const afterInterface = await engine.pluginStatus({ source: tree });
    eq([asInterface, afterInterface.load, afterInterface.unloadedByTokenMode, afterInterface.others, (loadsOf('agent-work-plan@elsewhere') || [])[1]],
      ['unloaded', 'not loaded', true, ['agent-work-plan@elsewhere'], 'true'],
      'and Interface features unloads this one beside a loaded other copy, which stays loaded');
    const unloaded = path.join(names.planDir(home), plugin.UNLOADED_MARKER);
    const r1 = await engine.pluginTokenMode({ unload: false, source: tree, python: S });
    const after1 = await engine.pluginStatus({ source: tree });
    eq([r1, fs.existsSync(unloaded), after1.load, after1.others], ['loaded', false, 'loaded', ['agent-work-plan@elsewhere']],
      'switching mode loads this plugin again even though the other copy is loaded, and the status still lists that copy');
    const installedBeside = await engine.installPlugin({ source: tree, python: S, load: true });
    const loadedBeside = await engine.setPluginLoaded({ enabled: true });
    eq([installedBeside.skipped || '', installedBeside.loaded, loadedBeside], ['', true, { enabled: true }],
      'with the other copy loaded, installing or loading this one still goes ahead');
    await raw((s) => s.request('config/batchWrite', { edits: [{ keyPath: 'plugins."agent-work-plan@elsewhere".enabled', value: false, mergeStrategy: 'upsert' }],
      filePath: null, expectedVersion: null, reloadUserConfig: true }));
    const after2 = await engine.pluginStatus({ source: tree });
    eq([after2.load, after2.others], ['loaded', []], 'once Codex no longer loads the other copy, the status lists no other copy');
    await engine.trustPluginHooks({ shown: (await engine.pluginHooks()).review });
    const [A] = [11].map(ID);
    put(path.join(names.planDir(home), `${A}.json`), '{"nodes":[{"title":"a"}]}', 1000);

    /* Agent Tower's own removal. */
    await engine.setPluginLoaded({ enabled: true });
    await engine.trustPluginHooks({ shown: (await engine.pluginHooks()).review });
    const un = await engine.uninstallPlugin({ source: tree });
    const saved = fs.readdirSync(home).filter((n) => n.startsWith('agent-work-plan-plans-'));
    eq([path.dirname(un.kept) === home, /^agent-work-plan-plans-\d{4}-\d\d-\d\dT/.test(path.basename(un.kept)), saved.length, fs.existsSync(path.join(un.kept, `${A}.json`)),
      fs.existsSync(path.join(un.kept, 'WHAT-THIS-IS.txt')), fs.existsSync(names.backupRoot(aph)),
      /agent-tower/.test(config()), fs.existsSync(names.cacheDir(home)), fs.existsSync(path.join(names.planDir(home), `${A}.json`))],
    [true, true, 1, true, true, false, false, false, true],
    'removing the plugin copies the plans into a folder of their own in CODEX_HOME first, each named by its thread id beside WHAT-THIS-IS.txt, then leaves nothing of the plugin in config.toml or the cache');
  } finally {
    await engine.dispose();
  }

  /* ── a copy of the plugin from another marketplace that the user stopped, and the way back from Interface features ── */
  {
    const h3 = tmp('codex-home-other-off');
    const a3 = tmp('agent-tower-other-off');
    const log3 = path.join(tmp('codex-fake-log-off'), 'requests.jsonl');
    const env3 = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: h3, FAKE_CODEX_LOG: log3 };
    const e3 = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: env3 }], env: process.env, agentTowerHome: a3 });
    try {
      fs.writeFileSync(path.join(h3, 'config.toml'), '[plugins."agent-work-plan@codex-plus"]\nenabled = false\n');
      const first = await e3.installPlugin({ source: tree, python: plugin.SHIPPED_PYTHON, load: 'keep' });
      const st3 = await e3.pluginStatus({ source: tree });
      eq([first.loaded, st3.load, st3.installed.why], [false, 'not loaded', 'current'],
        'the start-up install that takes the place of a copy the user had Codex stop loading installs this one not loaded');
      await e3.installPlugin({ source: tree, python: plugin.SHIPPED_PYTHON, load: true });
      eq((await e3.pluginStatus({ source: tree })).load, 'loaded', 'and the install command loads it');

      await e3.installPlugin({ source: tree, python: null, load: true });
      const cache3 = path.join(names.cacheDir(h3), '1.0.0');
      const hooksNow = () => JSON.parse(read(path.join(cache3, 'hooks', 'hooks.json'))).hooks;
      /* As an earlier build fitted its copy, to start Python. */
      const fit3 = path.join(cache3, plugin.DIGEST_FILE);
      fs.writeFileSync(fit3, `${read(fit3).split('\n')[0]}\nrun-python.sh\n`);
      const before3 = [(await e3.pluginStatus({ source: tree, python: null })).installed.why, await e3.pluginTokenMode({ unload: true, source: tree })];
      const asked3 = readJsonLines(log3).length;
      const back = await e3.pluginTokenMode({ unload: false, source: tree, python: plugin.SHIPPED_PYTHON });
      const sent3 = readJsonLines(log3).slice(asked3).map((r) => r.method);
      eq([before3, back, sent3.includes('plugin/install'), Object.keys(hooksNow()).length > 0, (await e3.pluginStatus({ source: tree, python: plugin.SHIPPED_PYTHON })).installed.why,
        (await e3.pluginStatus({ source: tree })).load],
      [['launcher differs', 'unloaded'], 'loaded', true, true, 'current', 'loaded'],
      'a copy that starts another program, unloaded by Interface features: the way back installs this build\'s copy again with its hooks and loads it');
      const asked4 = readJsonLines(log3).length;
      await e3.pluginTokenMode({ unload: true, source: tree });
      const again = await e3.pluginTokenMode({ unload: false, source: tree, python: plugin.SHIPPED_PYTHON });
      eq([again, readJsonLines(log3).slice(asked4).map((r) => r.method).includes('plugin/install')], ['loaded', false],
        'with Codex\'s copy current, the way back only loads it again');
    } finally { await e3.dispose(); }
  }

  /* ── when Codex keeps what it was asked to remove ── */
  {
    const h2 = tmp('codex-home-keeps');
    const a2 = tmp('agent-tower-keeps');
    const env2 = { FAKE_CODEX_EXTRA: extra, CODEX_HOME: h2 };
    const plain = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: env2 }], env: process.env, agentTowerHome: a2 });
    const stubborn = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { ...env2, FAKE_CODEX_WRITES_IGNORED: '1' } }],
      env: process.env, agentTowerHome: a2 });
    const overridden = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { ...env2, FAKE_CODEX_OVERRIDDEN: '1' } }],
      env: process.env, agentTowerHome: a2 });
    try {
      await plain.installPlugin({ source: tree, python: plugin.SHIPPED_PYTHON });
      await plain.trustPluginHooks({ shown: (await plain.pluginHooks()).review, source: tree });
      let said = '';
      try { await stubborn.uninstallPlugin({ source: tree }); } catch (e) { said = e.message; }
      if (/still holds the trust given to its hooks/.test(said)) ok('what Codex keeps after the removal is read back and reported');
      else bad(`the removal did not report what Codex kept: ${said}`);
      let over = '';
      try { await overridden.setPluginLoaded({ enabled: false }); } catch (e) { over = e.message; }
      if (/overrides these settings/.test(over)) ok('a setting another configuration layer overrides is reported rather than taken as written');
      else bad(`an overridden write was taken as written: ${over}`);
    } finally {
      await plain.dispose();
      await stubborn.dispose();
      await overridden.dispose();
    }
  }
};
