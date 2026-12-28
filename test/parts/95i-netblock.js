// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The block that keeps the tests from public model endpoints (.github/netblock/block.js and its list hosts.txt), run on
 * a hosts file of its own. It leaves the system's hosts file alone without GITHUB_ACTIONS, without --set or --remove,
 * and under the Node test runner, and `node --test` with no file names does not run it. Each GitHub workflow sets the
 * block before any of its steps runs tests, and the release workflow takes the block out before it packs and uploads.
 * Both window tests give VS Code the proxy AGENT_TOWER_UI_PROXY_SERVER names (test/vscode/lib/proxy-flags.js).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const script = path.join(root, '.github', 'netblock', 'block.js');
  const B = require(script);
  const listText = fs.readFileSync(B.LIST, 'utf8');
  const groups = B.parseList(listText);
  const lines = listText.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
  const counted = Object.values(groups).reduce((a, g) => a + g.length, 0);
  const blocked = B.blockedNames(groups, false);
  const keep = new Set(groups.keep || []);
  eq([Object.keys(groups).sort(), counted === lines.length, blocked.filter((n) => keep.has(n))],
    [['anthropic', 'bedrock', 'keep', 'openai', 'provider'], true, []],
    'the list has the five groups, each line is a group and a host name, and no blocked name is also kept');
  eq([groups.openai.includes('api.openai.com'), groups.openai.includes('chatgpt.com'), groups.anthropic.includes('api.anthropic.com'),
    groups.bedrock.includes('bedrock-runtime.us-east-1.amazonaws.com'), groups.provider.includes('openrouter.ai'),
    ['registry.npmjs.org', 'github.com', 'update.code.visualstudio.com', 'marketplace.visualstudio.com', 'open-vsx.org'].every((n) => keep.has(n))],
  [true, true, true, true, true, true], 'it blocks the OpenAI, Anthropic, Bedrock and other providers\' endpoints, and keeps the package, GitHub and VS Code hosts the runs need');

  /* The script on a hosts file of its own: no lookups, no firewall, no sudo. */
  const dir = tmp('netblock');
  const hosts = path.join(dir, 'hosts');
  const env = { ...process.env };
  delete env.AT_ALLOW_BEDROCK;
  delete env.GITHUB_ACTIONS;
  delete env.NODE_TEST_CONTEXT;
  const run = (args, more = {}) => cp.spawnSync(process.execPath, [script, '--hosts-file', hosts, ...args], { encoding: 'utf8', env: { ...env, ...more } });
  const original = '127.0.0.1 localhost\n::1 localhost\n10.0.0.5 build-box\n';
  fs.writeFileSync(hosts, original);
  const first = run(['--set']);
  const once = fs.readFileSync(hosts, 'utf8');
  const second = run(['--set']);
  const twice = fs.readFileSync(hosts, 'utf8');
  const mapped = (text) => text.split('\n').filter((l) => /^(127\.0\.0\.1|::1) /.test(l) && !/ (localhost|build-box)$/.test(l));
  eq([first.status, once.startsWith(original), B.namesInBlock(once), mapped(once).length, twice.split(B.BEGIN).length - 1, B.namesInBlock(twice).length],
    [0, true, blocked, blocked.length * 2, 1, blocked.length],
    'it keeps what the hosts file held and adds a block that sends each blocked name to 127.0.0.1 and to ::1; a second run replaces the block');
  eq([second.status, /^netblock: \d+ names to 127\.0\.0\.1 and ::1 in .+ \(bedrock blocked\)/.test(second.stdout)], [0, true], 'and the second run says how many names it blocked');
  const allowed = run(['--set'], { AT_ALLOW_BEDROCK: '1' });
  const names = B.namesInBlock(fs.readFileSync(hosts, 'utf8'));
  eq([allowed.status, names.some((n) => groups.bedrock.includes(n)), names.includes('api.openai.com'), names.length, /\(bedrock allowed\)/.test(allowed.stdout)],
    [0, false, true, B.blockedNames(groups, true).length, true], 'AT_ALLOW_BEDROCK=1 leaves Bedrock\'s names out and blocks the rest');
  const removed = run(['--remove']);
  eq([removed.status, fs.readFileSync(hosts, 'utf8')], [0, original], '--remove takes the block out and leaves the file as it was');
  const crlf = original.replace(/\n/g, '\r\n');
  fs.writeFileSync(hosts, crlf);
  run(['--set']);
  const windowsText = fs.readFileSync(hosts, 'utf8');
  run(['--remove']);
  eq([windowsText.split('\r\n').length > blocked.length * 2, /[^\r]\n/.test(windowsText), fs.readFileSync(hosts, 'utf8')], [true, false, crlf],
    'a hosts file with Windows line ends keeps them, the block\'s lines too');
  const lone = `${original}${B.BEGIN}\n10.0.0.6 kept\n`;
  fs.writeFileSync(hosts, lone);
  eq([run(['--remove']).status, fs.readFileSync(hosts, 'utf8')], [0, lone], 'a BEGIN line with no END after it is not taken for a block, and what follows it stays');

  const empty = path.join(dir, 'empty.txt');
  fs.writeFileSync(empty, '# nothing\nkeep github.com\nbogus line here\n');
  const missing = path.join(dir, 'no-such-dir', 'hosts');
  const noDir = cp.spawnSync(process.execPath, [script, '--set', '--hosts-file', missing], { encoding: 'utf8', env: { ...env, GITHUB_ACTIONS: 'true' } });
  eq([run(['--set', '--list', empty]).status, run(['--set', '--bogus']).status, noDir.status, /^::error title=network block::netblock: cannot read /m.test(noDir.stdout)],
    [2, 2, 1, true], 'a list with nothing to block and an unknown argument exit 2; an unwritable hosts file exits 1 and, under GitHub Actions, is reported as an error annotation');

  /* What keeps it off a machine that is not a GitHub runner. A sudo of our own comes first on PATH and leaves a mark if
     anything calls it; the system's hosts file is only read, before and after. */
  const systemHosts = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts') : '/etc/hosts';
  const readSystem = () => { try { return fs.readFileSync(systemHosts, 'utf8'); } catch (e) { return `unreadable: ${e.code}`; } };
  const fakeBin = path.join(dir, 'bin');
  const sudoMark = path.join(dir, 'sudo-called');
  fs.mkdirSync(fakeBin);
  fs.writeFileSync(path.join(fakeBin, 'sudo'), `#!/bin/sh\necho "$@" >> '${sudoMark}'\nexit 1\n`, { mode: 0o755 });
  const guarded = { ...env, PATH: `${fakeBin}${path.delimiter}${env.PATH || env.Path || ''}` };
  delete guarded.Path;
  const systemBefore = readSystem();
  const bare = (args, more = {}) => cp.spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...guarded, ...more } });
  const outside = [bare(['--set']), bare(['--remove'])];
  eq([...outside.map((r) => [r.status, /only on a GitHub Actions runner \(GITHUB_ACTIONS is not true here\)/.test(r.stderr)]),
    fs.existsSync(sudoMark), readSystem() === systemBefore],
  [[1, true], [1, true], false, true], 'without GITHUB_ACTIONS it refuses to set or remove the block in the system\'s hosts file, before it calls sudo, and the file stays as it was');
  fs.writeFileSync(hosts, original);
  const noAction = [bare([]), run([])];
  const tested = [bare(['--set'], { GITHUB_ACTIONS: 'true', NODE_TEST_CONTEXT: 'child-v8' }),
    run(['--set'], { NODE_TEST_CONTEXT: 'child' })];
  eq([...noAction.map((r) => [r.status, /give one of --set and --remove/.test(r.stderr)]),
    ...tested.map((r) => [r.status, /not run under the Node test runner/.test(r.stderr)]),
    fs.existsSync(sudoMark), readSystem() === systemBefore, fs.readFileSync(hosts, 'utf8')],
  [[2, true], [2, true], [0, true], [0, true], false, true, original],
  'with neither --set nor --remove it exits 2, and under the Node test runner, even on a GitHub runner, it exits 0; neither changes anything');

  /* A folder laid out like the repository, with a stand-in at the script's path and one at test/netblock/block.js,
     each noting that it ran. The runner finds test files by their path alone. */
  const layout = path.join(dir, 'layout');
  const ranLog = path.join(dir, 'ran.txt');
  const standIn = (rel) => {
    fs.mkdirSync(path.join(layout, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(layout, rel), `require('fs').appendFileSync(process.env.NETBLOCK_RAN, ${JSON.stringify(`${rel}\n`)});\n`);
  };
  const here = path.relative(root, script).split(path.sep).join('/');
  standIn(here);
  standIn('test/netblock/block.js');
  const found = cp.spawnSync(process.execPath, ['--test'], { cwd: layout, encoding: 'utf8', timeout: 120000, env: { ...env, NETBLOCK_RAN: ranLog } });
  const ran = fs.existsSync(ranLog) ? fs.readFileSync(ranLog, 'utf8').split('\n').filter(Boolean).sort() : [];
  eq([here, found.status, ran], ['.github/netblock/block.js', 0, ['test/netblock/block.js']],
    '`node --test` with no file names runs the file in test/netblock/ but not the script in .github/netblock/');

  /* The workflows: in each job that runs tests, the block comes after Node is set up and before the first such step,
     with no condition and no continue-on-error, so a block not in place fails the job before any test runs; a test
     step that runs after a failed one (always(), !cancelled()) also requires the block's step to have succeeded. */
  const workflow = (name) => fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8');
  const job = (yml, name) => (yml.split(/\n  (?=[\w-]+:\n)/).find((j) => j.startsWith(`${name}:\n`)) || '');
  const steps = (j) => j.split(/\n {6}- /).slice(1);
  const TEST = /node test\/check\.js|bash build\/pack\.sh|node test\/vscode\/(?:chat\/)?run\.js/;
  const isBlock = (s) => /^name: Block the model endpoints\n/.test(s);
  const shape = (yml, name) => {
    const st = steps(job(yml, name));
    const node = st.findIndex((s) => /uses: actions\/setup-node@/.test(s));
    const block = st.findIndex(isBlock);
    const tests = st.map((s, i) => (TEST.test(s) && !isBlock(s) ? i : -1)).filter((i) => i >= 0);
    const b = st[block] || '';
    const late = tests.map((i) => st[i]).filter((s) => /\n {8}if: [^\n]*(always\(\)|cancelled\(\))/.test(s));
    return {
      order: node >= 0 && block > node && tests.length > 0 && tests.every((i) => i > block),
      run: (/\n {8}run: ([^\n]+)/.exec(b) || [])[1] || '',
      unconditional: !/\n {8}(if|continue-on-error):/.test(b),
      late: late.every((s) => /steps\.netblock\.outcome == 'success'/.test(s)) && (!late.length || /\n {8}id: netblock\n/.test(b)),
    };
  };
  const want = { order: true, run: 'node .github/netblock/block.js --set', unconditional: true, late: true };
  const jobs = [['check.yml', 'check'], ['vscode.yml', 'package'], ['vscode.yml', 'run'], ['vscode.yml', 'chat'], ['vscode.yml', 'segment'], ['release.yml', 'publish']];
  eq(jobs.map(([f, j]) => [`${f} ${j}`, shape(workflow(f), j)]), jobs.map(([f, j]) => [`${f} ${j}`, want]),
    'check.yml, vscode.yml\'s four jobs that run tests and release.yml block the model endpoints before their tests run, and a test step run after a failure still needs the block');
  /* A job of a workflow that runs tests is one of those above: one added later is either listed there or runs none. */
  const testJobs = ['check.yml', 'vscode.yml', 'release.yml'].flatMap((f) => workflow(f).split(/\n(?=jobs:\n)/)[1].split(/\n  (?=[\w-]+:\n)/).slice(1)
    .filter((j) => steps(j).some((s) => TEST.test(s) && !isBlock(s))).map((j) => `${f} ${j.split(':')[0]}`));
  eq(testJobs.sort(), jobs.map(([f, j]) => `${f} ${j}`).sort(), 'and every job of those workflows that runs tests is one of them');
  const pub = steps(job(workflow('release.yml'), 'publish'));
  const at = (re) => pub.findIndex((s) => re.test(s));
  const out = at(/^name: Take the block out\n/);
  const unblock = pub[out] || '';
  eq([/\n {8}if: always\(\)\n/.test(unblock), (/\n {8}run: ([^\n]+)/.exec(unblock) || [])[1], out > at(/node test\/check\.js/),
    [/^name: Package\n/, /^name: Publish to the Visual Studio Marketplace\n/, /^name: Publish to Open VSX\n/].every((re) => at(re) > out)],
  [true, 'node .github/netblock/block.js --remove', true, true], 'release.yml takes the block out after its checks, whether or not they passed, before it packs and uploads');

  /* AGENT_TOWER_UI_PROXY_SERVER: both window tests' flags, read in a process of their own. */
  const { proxyFlags } = require(path.join(root, 'test', 'vscode', 'lib', 'proxy-flags.js'));
  eq([proxyFlags({}), proxyFlags({ AGENT_TOWER_UI_PROXY_SERVER: ' ' }), proxyFlags({ AGENT_TOWER_UI_PROXY_SERVER: 'http://127.0.0.1:9' }),
    proxyFlags({ AGENT_TOWER_UI_PROXY_SERVER: 'http://127.0.0.1:9', no_proxy: 'localhost, ::1,.vscode-cdn.net,10.0.0.0/8' })],
  [[], [], ['--proxy-server=http://127.0.0.1:9'], ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=localhost;[::1];*.vscode-cdn.net;10.0.0.0/8']],
  'with AGENT_TOWER_UI_PROXY_SERVER set, VS Code gets --proxy-server, and NO_PROXY\'s hosts as Chromium writes them in --proxy-bypass-list; unset or blank, nothing');
  const flagsOf = (more) => {
    const e = { ...env, ...more };
    if (!more.AGENT_TOWER_UI_PROXY_SERVER) delete e.AGENT_TOWER_UI_PROXY_SERVER;
    const r = cp.spawnSync(process.execPath, ['-e', [
      `const chat = require(${JSON.stringify(path.join(root, 'test', 'vscode', 'chat', 'lib', 'window.js'))}).FLAGS;`,
      `const core = require(${JSON.stringify(path.join(root, 'test', 'vscode', 'lib', 'window.js'))}).FLAGS;`,
      'process.stdout.write(JSON.stringify([chat, core].map((f) => f.filter((x) => /proxy/.test(x)))));'].join('\n')], { encoding: 'utf8', env: e });
    return r.status === 0 ? JSON.parse(r.stdout) : r.stderr;
  };
  const on = ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=localhost;127.0.0.1;*.visualstudio.com'];
  eq([flagsOf({ AGENT_TOWER_UI_PROXY_SERVER: 'http://127.0.0.1:9', NO_PROXY: 'localhost,127.0.0.1,.visualstudio.com' }), flagsOf({ NO_PROXY: 'localhost' })],
    [[on, on], [[], []]], 'the chat window test and the core one start VS Code with those flags when the variable is set, and with no proxy flag when it is not');
};
