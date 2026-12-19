// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The guard that every codex a test starts goes through (test/vscode/lib/codex-net-guard.js), on made-up configurations
 * and programs. checkConfig() refuses a model provider whose address is not on this machine, wherever config.toml or
 * the command line selects it, and accepts 127.0.0.1, localhost and ::1. writeLocalConfig() writes a configuration it
 * accepts and keeps what was already there. The proxy refuses and records a connection to another host and forwards one
 * to this machine; on Windows a connection to another host from a program that is neither a codex nor started by one
 * is recorded as another program's. refuseIfFar() records a refusal before a window starts. As on Windows, codex.exe
 * and a codex on Path are left as they are. On Linux and macOS the program put in place of codex refuses to start it on
 * a configuration checkConfig() refuses, and otherwise runs it under its own name with the proxy's variables.
 */
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  const G = require(path.join(root, 'test', 'vscode', 'lib', 'codex-net-guard.js'));
  const home = (name, toml) => { const d = tmp(name); if (toml !== undefined) fs.writeFileSync(path.join(d, 'config.toml'), toml); return d; };
  const check = (codexHome, more = {}) => G.checkConfig({ codexHome, cwd: tmp('cwd'), env: {}, ...more });
  const local = (url) => `model_provider = "t"\n\n[model_providers.t]\nname = "T"\nbase_url = "${url}"\n`;

  /* checkConfig */
  const none = check(home('guard-none'));
  eq([none.ok, /model_provider \(not set, so openai\)/.test(none.problems[0] || ''), /api\.openai\.com/.test(none.problems[0] || '')], [false, true, true],
    'no config.toml: the built-in openai provider, at api.openai.com, is refused');
  eq(['http://127.0.0.1:9/v1', 'http://localhost:4000/v1', 'http://[::1]:4000/v1'].map((u) => check(home('guard-local', local(u))).ok), [true, true, true],
    'a provider at 127.0.0.1, localhost or ::1 is accepted');
  const far = check(home('guard-far', local('https://api.example.invalid/v1')));
  eq([far.ok, /model_providers\.t\.base_url/.test(far.problems[0] || ''), /api\.example\.invalid/.test(far.problems[0] || ''), /config\.toml/.test(far.problems[0] || '')],
    [false, true, true, true], 'a provider elsewhere is refused, naming the key, the address and the file');
  const prof = check(home('guard-profile', `${local('http://127.0.0.1:9/v1')}\n[profiles.away]\nmodel_provider = "openai"\n`));
  eq([prof.ok, prof.problems.some((p) => /profiles\.away\.model_provider/.test(p))], [false, true], 'a profile that selects a provider elsewhere is refused though it is not in use');
  const inUse = check(home('guard-profile-use', `profile = "here"\n\n[profiles.here]\nmodel_provider = "openai"\nopenai_base_url = "http://127.0.0.1:5/v1"\n`));
  eq([inUse.ok, inUse.providers[0].where, inUse.providers[0].url], [true, 'profiles.here.model_provider (the profile in use)', 'http://127.0.0.1:5/v1'],
    'openai with an openai_base_url on this machine is accepted, in the profile in use');
  const cli = check(home('guard-cli', local('http://127.0.0.1:9/v1')), { args: ['-c', 'model_provider="openai"', 'app-server'] });
  eq(cli.ok, false, 'a -c on the command line that selects openai is refused');
  eq(check(home('guard-cli-p', local('http://127.0.0.1:9/v1')), { args: ['--profile', 'gone', 'app-server'] }).problems.some((p) => /"gone"/.test(p)), true,
    'a --profile that config.toml does not have is refused');
  eq(check(home('guard-bedrock', 'model_provider = "amazon-bedrock"\n')).ok, false, 'a built-in provider elsewhere (Amazon Bedrock) is refused');
  const proj = tmp('guard-project');
  fs.mkdirSync(path.join(proj, 'sub', '.codex'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'sub', 'deeper'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'sub', '.codex', 'config.toml'), 'model_provider = "openai"\n');
  const projHome = home('guard-proj-home', local('http://127.0.0.1:9/v1'));
  const inProject = () => G.checkConfig({ codexHome: projHome, cwd: path.join(proj, 'sub', 'deeper'), env: {} });
  eq(inProject().ok, true, 'outside a project (no .git above), a .codex above the folder is not read, matching Codex');
  fs.mkdirSync(path.join(proj, '.git'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const projected = inProject();
  eq([projected.ok, projected.problems.some((p) => p.includes(path.join(proj, 'sub', '.codex', 'config.toml')))], [false, true],
    'in a project, a .codex/config.toml between its root and the folder that selects openai is refused, naming that file');
  eq(check(home('guard-bad-toml', 'model_provider = \n')).ok, false, 'a config.toml that is not TOML is refused');

  /* writeLocalConfig */
  const fresh = home('guard-write');
  G.writeLocalConfig(fresh);
  const wrote = G.parseToml(fs.readFileSync(path.join(fresh, 'config.toml'), 'utf8'));
  eq([wrote.model_provider, wrote.model_providers[G.PROVIDER].base_url, wrote.analytics.enabled, wrote.otel.metrics_exporter, wrote.features.plugins, check(fresh).ok],
    [G.PROVIDER, G.NOWHERE, false, 'none', false, true], 'writeLocalConfig writes a configuration checkConfig accepts: a provider on this machine, with analytics, metrics and plugins off');
  const kept = home('guard-keep', `${local('http://127.0.0.1:7/v1')}\n[features]\nhooks = true\n\n[projects."/w"]\ntrust_level = "trusted"\n`);
  G.writeLocalConfig(kept);
  const once = fs.readFileSync(path.join(kept, 'config.toml'), 'utf8');
  const k = G.parseToml(once);
  eq([k.model_provider, k.model_providers.t.base_url, k.model_providers[G.PROVIDER], k.features.hooks, k.features.plugins, k.projects['/w'].trust_level],
    ['t', 'http://127.0.0.1:7/v1', undefined, true, false, 'trusted'], 'writeLocalConfig keeps the provider and tables there, adding plugins = false under [features]');
  G.writeLocalConfig(kept);
  eq(fs.readFileSync(path.join(kept, 'config.toml'), 'utf8'), once, 'writing it again changes nothing');
  /* A conversation recorded with the built-in openai provider goes on with it, whatever config.toml selects. */
  eq([wrote.openai_base_url, k.openai_base_url], [G.NOWHERE, G.NOWHERE],
    'writeLocalConfig points the built-in openai provider at this machine too, for conversations recorded with it');
  const ownBase = home('guard-own-base', `openai_base_url = "http://127.0.0.1:7/v1"\n${local('http://127.0.0.1:7/v1')}\n`);
  G.writeLocalConfig(ownBase);
  eq(G.parseToml(fs.readFileSync(path.join(ownBase, 'config.toml'), 'utf8')).openai_base_url, 'http://127.0.0.1:7/v1',
    'writeLocalConfig keeps an openai_base_url already there');

  /* The proxy */
  const guard = await G.start({ dir: tmp('guard-proxy') });
  const seen = [];
  const stopWatch = G.watch(guard, (e) => seen.push(e), 50);
  const env = guard.env();
  eq([env.HTTPS_PROXY, env.https_proxy, env.ALL_PROXY, env.NO_PROXY.split(',').sort().join(','), env.CODEX_INTERNAL_APP_SERVER_REMOTE_CONTROL_DISABLED],
    [guard.url, guard.url, guard.url, '127.0.0.1,::1,localhost', '1'],
    'env() sends HTTPS, HTTP and every other proxied connection to the guard, all but this machine\'s, and keeps remote control off');
  const connect = (target, agent = '') => new Promise((resolve) => {
    const s = net.connect(guard.port, '127.0.0.1', () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${agent ? `User-Agent: ${agent}\r\n` : ''}\r\n`));
    let got = '';
    s.on('data', (d) => { got += d.toString('latin1'); if (got.includes('\r\n\r\n')) resolve({ status: Number((/^HTTP\/1\.1 (\d+)/.exec(got) || [])[1]), s }); });
    s.on('error', (e) => resolve({ status: 0, error: e.message, s }));
  });
  const refused = await connect('api.example.invalid:443');
  refused.s.destroy();
  const plain = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: guard.port, method: 'GET', path: 'http://telemetry.example.invalid/v1/x', headers: { host: 'telemetry.example.invalid' } }, (res) => { res.resume(); resolve(res.statusCode); });
    r.on('error', () => resolve(0));
    r.end();
  });
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await wait(25); } };
  await until(() => seen.length >= 2);
  eq([refused.status, plain], [403, 403], 'a CONNECT to another host and a plain request for one are answered 403');
  eq(seen.map((e) => [e.kind, e.host, e.port]), [['connect', 'api.example.invalid', 443], ['http', 'telemetry.example.invalid', 80]],
    'each is recorded with the host and port asked for, and watch() hands it on at once');
  eq(/api\.example\.invalid:443/.test(G.describe(seen[0])), true, 'describe() names where it tried to go');
  /* This machine: passed on. */
  const server = http.createServer((req, res) => res.end('here')).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const tunnel = await connect(`127.0.0.1:${server.address().port}`);
  const through = tunnel.status === 200 ? await new Promise((resolve) => {
    let body = '';
    tunnel.s.on('data', (d) => { body += d.toString('latin1'); if (/here$/.test(body)) resolve('here'); });
    tunnel.s.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
    setTimeout(() => resolve(body.slice(-40)), 3000);
  }) : '';
  tunnel.s.destroy();
  /* VS Code's own (Chromium's user agent with VS Code's name): passed on, and not a failure. */
  const own = await connect(`127.0.0.1:${server.address().port}`, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Code/1.147.0 Chrome/150.0.7871.250 Electron/43.8.9 Safari/537.36');
  own.s.destroy();
  server.close();
  await wait(300);
  eq([tunnel.status, through, own.status, seen.length, guard.events().map((e) => e.kind).filter((k) => k === 'local' || k === 'window')], [200, 'here', 200, 2, ['local', 'window']],
    'a CONNECT to 127.0.0.1 and one VS Code itself makes are forwarded and not reported as failures');
  /* refuseIfFar: the check a window gets before it starts where codex is not replaced by the stand-in (Windows). */
  const beforeIt = guard.events().length;
  const farWin = G.refuseIfFar({ codexHome: home('guard-far-window'), cwd: tmp('guard-far-cwd'), env: {} }, guard);
  const nearWin = G.refuseIfFar({ codexHome: home('guard-near-window', local('http://127.0.0.1:9/v1')), cwd: tmp('guard-near-cwd'), env: {} }, guard);
  await until(() => seen.length >= 3);
  const farEvents = guard.events().slice(beforeIt);
  eq([farWin.ok, nearWin.ok, farEvents.map((e) => [e.kind, !!e.before]), seen.length, /checked before the window started/.test(G.describe(farEvents[0] || {}))], [false, true, [['refused', true]], 3, true],
    'refuseIfFar refuses only the configuration that reaches beyond this machine, and watch() passes the refusal on');
  stopWatch();

  /* On Windows the proxy reads which program made a connection to another host and which programs started it. Every
     such connection is refused. One with no codex among those programs is recorded as 'other' rather than as codex's;
     one from a codex, or from a program a codex started, is recorded as codex's, and so is one whose program could not
     be read, unless it asked for an Anthropic host. */
  {
    const dir = tmp('guard-who');
    const chains = [[{ pid: 41, name: 'claude.exe' }, { pid: 7, name: 'Code.exe' }], [{ pid: 52, name: 'git.exe' }, { pid: 51, name: 'codex.exe' }, { pid: 7, name: 'Code.exe' }], [], []];
    const asked = [];
    const server = G.serve(dir, { programOf: async (from, to) => { asked.push([from > 0, to]); return chains[asked.length - 1]; } });
    const port = await until(() => { try { return Number(fs.readFileSync(path.join(dir, 'port'), 'utf8')) || 0; } catch (_) { return 0; } });
    const ask = (target) => new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1', () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
      let got = '';
      s.on('data', (d) => { got += d.toString('latin1'); if (got.includes('\r\n\r\n')) { s.destroy(); resolve(Number((/^HTTP\/1\.1 (\d+)/.exec(got) || [])[1])); } });
      s.on('error', () => resolve(0));
    });
    const statuses = [await ask('api.anthropic.com:443'), await ask('api.github.com:443'), await ask('chatgpt.com:443'), await ask('api.anthropic.com:443')];
    const events = G.readEvents(dir);
    server.close();
    eq([statuses, asked.map((a) => a[0] && a[1] === port), events.map((e) => [e.kind, e.was || '', e.by || '', e.host, (e.program || []).map((x) => x.name).join('<')])],
      [[403, 403, 403, 403], [true, true, true, true], [['other', 'connect', '', 'api.anthropic.com', 'claude.exe<Code.exe'], ['connect', '', '', 'api.github.com', 'git.exe<codex.exe<Code.exe'],
        ['connect', '', '', 'chatgpt.com', ''], ['other', 'connect', 'host', 'api.anthropic.com', '']]],
      'each connection to another host is refused; one from a program with no codex among those that started it is recorded as other, and so is one whose program could not be read that asked for an Anthropic host; one from a codex, and another whose program could not be read, are recorded as codex\'s');
    const seenWho = [];
    const stop = G.watch({ events: () => G.readEvents(dir) }, (e) => seenWho.push(e.kind), 10);
    stop();
    eq(seenWho, ['other', 'connect', 'connect', 'other'], 'watch() also passes on the other program\'s connections, for the run to note');
    eq(G.attribute({ kind: 'connect', host: 'api.anthropic.com', port: 443 }, null).kind, 'connect', 'where no program is read (not Windows), a connection to an Anthropic host counts as codex\'s like any other');
    const netstat = ['', 'Active Connections', '', '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    127.0.0.1:52499        0.0.0.0:0              LISTENING       2400', '  TCP    127.0.0.1:52532        127.0.0.1:52499        ESTABLISHED     5120',
      '  TCP    127.0.0.1:52499        127.0.0.1:52532        ESTABLISHED     2400', '  TCP    127.0.0.1:52533        127.0.0.1:52499        TIME_WAIT       0'].join('\r\n');
    eq([G.pidIn(netstat, 52532, 52499), G.pidIn(netstat, 52533, 52499), G.pidIn(netstat, 52534, 52499)], [5120, 0, 0],
      "netstat's line of the connection from the port to the proxy gives its program's id; one closed (TIME_WAIT, id 0) or missing gives none");
    eq([/^claude\.exe \(41\) started by Code\.exe \(7\), not a codex, tried to connect to api\.anthropic\.com:443/.test(G.describe(events[0])), /not counted against codex/.test(G.describe(events[0])),
      /^a codex tried to connect to api\.github\.com:443: git\.exe \(52\) started by codex\.exe \(51\)/.test(G.describe(events[1])),
      /^a program whose name could not be read, not a codex as it asked for a host of Anthropic's, tried to connect to api\.anthropic\.com:443/.test(G.describe(events[3]))], [true, true, true, true],
      'describe() names the program and the programs that started it');
  }

  /* On Windows: codex.exe and the codex found on PATH are both left as they are. */
  const winExts = tmp('guard-win-exts');
  const winBin = path.join(winExts, 'openai.chatgpt-26.1215.22330-win32-x64', 'bin', 'windows-x86_64');
  fs.mkdirSync(winBin, { recursive: true });
  fs.writeFileSync(path.join(winBin, 'codex.exe'), 'MZ shipped');
  const winG = G.guardExtensions(winExts, guard, 'win32');
  eq([winG.wrapped.length, winG.skipped.map((x) => path.basename(x.program)), fs.readFileSync(path.join(winBin, 'codex.exe'), 'utf8'), fs.existsSync(path.join(winBin, G.HIDDEN))],
    [0, ['codex.exe'], 'MZ shipped', false], 'for Windows, guardExtensions leaves codex.exe as it is and says so');
  const winTools = tmp('guard-win-tools');
  fs.writeFileSync(path.join(winTools, 'codex.cmd'), '@echo off\r\n');
  const winEnv = { Path: [tmp('guard-win-empty'), winTools].join(';') };
  const winPath = winEnv.Path;
  eq([G.guardPath(winEnv, guard, 'win32'), winEnv.Path], [path.join(winTools, 'codex.cmd'), winPath], 'for Windows, guardPath finds the codex.cmd on Path and leaves Path as it is');
  const beforeNamed = guard.events().length;
  eq([G.guardProgram('C:\\tools\\codex.exe', guard, { codexHome: home('guard-win-named'), cwd: tmp('guard-win-named-cwd'), env: {}, platform: 'win32' }),
    guard.events().slice(beforeNamed).map((e) => e.kind)], ['C:\\tools\\codex.exe', ['refused']],
    'for Windows, guardProgram returns the program unchanged and checks its configuration at once');

  /* The program in place of codex */
  if (process.platform === 'win32') note('codex-net-guard: the program in place of codex is a bash script, not made on Windows');
  else {
    /* Node itself stands for codex: it prints the name it was started by, its arguments and its proxy variables, and
       marks that it ran. A script would not do, as the system starts a script's interpreter under its own name. */
    const ran = path.join(tmp('guard-real'), 'ran');
    const probe = `console.log(JSON.stringify([process.argv0, process.argv.slice(1), process.env.HTTPS_PROXY, process.env.no_proxy])); require("fs").writeFileSync(${JSON.stringify(ran)}, "")`;
    const at = path.join(tmp('guard-wrap'), 'codex');
    G.wrap(process.execPath, at, guard);
    const good = home('guard-wrap-good', local('http://127.0.0.1:9/v1'));
    const r = cp.spawnSync(at, ['-e', probe, 'app-server'], { env: { ...process.env, CODEX_HOME: good }, encoding: 'utf8', cwd: tmp('guard-wrap-cwd') });
    let said = null;
    try { said = JSON.parse(r.stdout.trim()); } catch (_) { said = r.stdout + r.stderr; }
    eq([r.status, said], [0, [at, ['app-server'], guard.url, G.NO_PROXY]], 'on a configuration on this machine it runs codex under its own name, with its arguments and the proxy');
    fs.rmSync(ran, { force: true });
    const before = guard.events().length;
    const no = cp.spawnSync(at, ['-e', probe, 'app-server'], { env: { ...process.env, CODEX_HOME: home('guard-wrap-bad') }, encoding: 'utf8', cwd: tmp('guard-wrap-cwd') });
    const after = guard.events().slice(before);
    eq([no.status, fs.existsSync(ran), /api\.openai\.com/.test(no.stderr), no.stdout, after.map((e) => e.kind)], [1, false, true, '', ['refused']],
      'on the default openai provider it does not start codex, says why on stderr only, and records the refusal');

    /* guardExtensions: a made-up openai.chatgpt folder. */
    const exts = tmp('guard-exts');
    const plat = path.join(exts, 'openai.chatgpt-26.1215.22330-linux-x64', 'bin', 'linux-x86_64');
    fs.mkdirSync(path.join(plat, 'codex-resources'), { recursive: true });
    fs.writeFileSync(path.join(plat, 'codex'), '#!/bin/bash\necho shipped\n', { mode: 0o755 });
    fs.writeFileSync(path.join(plat, 'rg'), '', { mode: 0o755 });
    fs.mkdirSync(path.join(exts, 'other.ext-1.0.0', 'bin', 'x'), { recursive: true });
    fs.writeFileSync(path.join(exts, 'other.ext-1.0.0', 'bin', 'x', 'codex'), 'not touched');
    const g1 = G.guardExtensions(exts, guard);
    const g2 = G.guardExtensions(exts, guard);
    const hidden = path.join(plat, G.HIDDEN);
    eq([g1.wrapped, g2.wrapped].map((w) => w.map((f) => path.relative(exts, f))), [[path.join('openai.chatgpt-26.1215.22330-linux-x64', 'bin', 'linux-x86_64', 'codex')],
      [path.join('openai.chatgpt-26.1215.22330-linux-x64', 'bin', 'linux-x86_64', 'codex')]], 'guardExtensions stands in for the codex Codex\'s extension ships, and only that one');
    eq([fs.readFileSync(path.join(hidden, 'codex'), 'utf8'), fs.readlinkSync(path.join(hidden, 'rg')), fs.readlinkSync(path.join(hidden, 'codex-resources')),
      fs.readFileSync(path.join(plat, 'codex'), 'utf8').includes(G.MARK), fs.readFileSync(path.join(exts, 'other.ext-1.0.0', 'bin', 'x', 'codex'), 'utf8')],
      ['#!/bin/bash\necho shipped\n', path.join('..', 'rg'), path.join('..', 'codex-resources'), true, 'not touched'],
      'the shipped codex moves into a hidden folder with links to the files that sat beside it, and a second pass leaves it there');
    const sh = cp.spawnSync(path.join(plat, 'codex'), ['--version'], { env: { ...process.env, CODEX_HOME: good }, encoding: 'utf8', cwd: tmp('guard-ext-cwd') });
    eq([sh.status, sh.stdout.trim()], [0, 'shipped'], 'and the program in its place runs it');

    /* guardProgram: a codex a test names itself, such as a channel's program. */
    const named = G.guardProgram(process.execPath, guard);
    const viaNamed = cp.spawnSync(named, ['-e', 'console.log(process.env.HTTPS_PROXY)'], { env: { ...process.env, CODEX_HOME: good }, encoding: 'utf8', cwd: tmp('guard-named-cwd') });
    eq([path.dirname(path.dirname(named)), fs.readFileSync(named, 'utf8').includes(G.MARK), viaNamed.status, viaNamed.stdout.trim(), G.guardProgram(named, guard)],
      [path.join(guard.dir, 'programs'), true, 0, guard.url, named], 'guardProgram wraps a codex a test names itself so that it runs with the proxy, and leaves an existing wrapper as it is');

    /* guardPath */
    const tools = tmp('guard-tools');
    fs.writeFileSync(path.join(tools, 'codex'), '#!/bin/bash\necho on-path\n', { mode: 0o755 });
    const penv = { PATH: [tmp('guard-empty'), tools, '/usr/bin', '/bin'].join(path.delimiter) };
    const found = G.guardPath(penv, guard);
    const first = penv.PATH.split(path.delimiter)[0];
    eq([found, first, fs.readFileSync(path.join(first, 'codex'), 'utf8').includes(G.MARK)], [fs.realpathSync(path.join(tools, 'codex')), path.join(guard.dir, 'path'), true],
      'guardPath puts the program first on PATH in place of the first codex there');
    eq(G.guardPath({ PATH: [tmp('guard-nothing'), '/nonexistent'].join(path.delimiter) }, guard), '', 'and does nothing where PATH has no codex');
  }
  guard.stop();
  if (seen.length !== 3) bad(`the guard handed on ${seen.length} events, not 3: ${JSON.stringify(seen)}`);
  else ok('while it watched, the guard handed on only the two refused connections and the refused window');
};
