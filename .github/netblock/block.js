// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Keeps the tests on a GitHub Actions runner from reaching the host names in .github/netblock/hosts.txt: --set puts
 * the block in place, --remove lifts it.
 *
 *   node .github/netblock/block.js --set|--remove [--list <file>] [--hosts-file <file>] [--no-firewall]
 *     [--allow-bedrock]
 *
 * It changes the system's hosts file and firewall only where GITHUB_ACTIONS is true, as on a GitHub runner. Anywhere
 * else it refuses before it reads a file or calls sudo, and only --hosts-file <file> works. Without --set or --remove
 * it does nothing. It lives outside test/ so that `node --test` with no file names does not find it, and when the Node
 * test runner runs it anyway (NODE_TEST_CONTEXT is set) it exits at once.
 *
 * The hosts file (/etc/hosts; %SystemRoot%\System32\drivers\etc\hosts on Windows) gets a block between two marker
 * lines that maps each name of the groups openai, anthropic and provider, and bedrock's too unless AT_ALLOW_BEDROCK=1
 * or --allow-bedrock, to 127.0.0.1 and ::1. A run replaces the block an earlier run wrote; --remove takes it out. Once
 * the block is written, each of those names is looked up through the system's resolver (dns.lookup), and the run fails
 * unless every one resolves to 127.0.0.1 or ::1 alone.
 *
 * The firewall (not with --no-firewall): the addresses DNS gives for the openai and anthropic names, less any a keep
 * name gets, are refused, on Linux by chain AT-MODEL-BLOCK of iptables and ip6tables, which OUTPUT and DOCKER-USER
 * (where Docker made it) jump to, and on Windows by outbound rule agent-test-model-block. macOS gets the hosts file
 * alone. The addresses come from the DNS servers directly, not from the system's resolver, which answers from the
 * hosts file. Bedrock and the other providers are left to the hosts file: their addresses are AWS's and those of the
 * CDNs most providers are on, which the runs need for other hosts. A firewall that could not be set is reported and
 * does not fail the run; --remove takes the chain or the rule away as well.
 *
 * On Linux and macOS the hosts file and the firewall are root's: run by another user, the script runs itself again
 * through sudo -n, with GITHUB_ACTIONS passed on. --hosts-file writes that file instead, with no lookups, firewall or
 * sudo (the unit checks use it). It prints one line on what it did, and under GitHub Actions a failure is also an error
 * annotation. Exits 0 when the block is in place (with --remove, out) and when the test runner runs it, 1 when the
 * block is not in place or the system's files were refused, 2 on a bad or missing argument or a list with no names.
 */
const cp = require('child_process');
const dns = require('dns');
const fs = require('fs');
const net = require('net');
const path = require('path');

/* Names of their own: a test machine may also have a block that other scripts set up, and the two leave each other
   alone. */
const BEGIN = '# BEGIN agent-test-model-block (.github/netblock/block.js; rewritten on each run)';
const END = '# END agent-test-model-block';
const RULE = 'agent-test-model-block';
const CHAIN = 'AT-MODEL-BLOCK';
const LIST = path.join(__dirname, 'hosts.txt');
const NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/* The list's names by group: { openai: [...], ... }. A line that is not "<group> <host name>" is left out, so a stray
   line cannot put anything else into the hosts file. */
function parseList(text) {
  const groups = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([a-z]+)\s+(\S+)\s*$/.exec(line);
    if (!m || !NAME.test(m[2])) continue;
    (groups[m[1]] = groups[m[1]] || []).push(m[2]);
  }
  return groups;
}

/* The names the hosts file points at this machine, without duplicates. */
function blockedNames(groups, allowBedrock) {
  const want = ['openai', 'anthropic', 'provider', ...(allowBedrock ? [] : ['bedrock'])];
  return [...new Set(want.flatMap((g) => groups[g] || []))];
}

/* `text` with no block of ours in it, and whether it had one. A BEGIN line with no END line after it is left as it
   is, with what follows it. */
function withoutBlock(text) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let had = false;
  for (let i = 0; i < lines.length; i++) {
    const end = lines[i] === BEGIN ? lines.indexOf(END, i + 1) : -1;
    if (end < 0) { out.push(lines[i]); continue; }
    had = true;
    i = end;
  }
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  return { text: out.join(eol), had };
}

/* `text` with our block for `names` at its end, in place of any block it had; the file's line ends are kept. */
function withBlock(text, names, note) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  let base = withoutBlock(text).text;
  if (base && !base.endsWith(eol)) base += eol;
  const lines = [BEGIN, `# ${note}`, ...names.flatMap((n) => [`127.0.0.1 ${n}`, `::1 ${n}`]), END];
  return base + lines.join(eol) + eol;
}

const isLoopback = (a) => a === '::1' || /^127\./.test(a);
const systemHosts = () => (process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts') : '/etc/hosts');

function parseArgs(argv) {
  const o = { set: false, remove: false, list: LIST, hostsFile: '', firewall: true, allowBedrock: process.env.AT_ALLOW_BEDROCK === '1',
    annotate: process.env.GITHUB_ACTIONS === 'true' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--set') o.set = true;
    else if (a === '--remove') o.remove = true;
    else if (a === '--no-firewall') o.firewall = false;
    else if (a === '--allow-bedrock') o.allowBedrock = true;
    else if (a === '--annotate') o.annotate = true;
    else if ((a === '--list' || a === '--hosts-file') && argv[i + 1]) o[a === '--list' ? 'list' : 'hostsFile'] = argv[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  if (o.set === o.remove) throw new Error('give one of --set and --remove');
  return o;
}

/* Writes `file` in one piece: to a new file renamed over it where that works, otherwise in place, which a container's
   bind-mounted hosts file and Windows need; when another program holds the file open for a moment, it tries again. */
function writeHosts(file, text) {
  if (process.platform !== 'win32') {
    const tmp = `${file}.netblock-${process.pid}`;
    try {
      fs.writeFileSync(tmp, text, { mode: 0o644 });
      fs.renameSync(tmp, file);
      return;
    } catch (_) { try { fs.rmSync(tmp, { force: true }); } catch (__) { /* gone */ } }
  }
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(file, text); return; } catch (e) {
      if (i >= 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
      cp.spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 1000)']);
    }
  }
}

function flushCaches() {
  const run = (cmd, args) => cp.spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true, timeout: 20000 });
  if (process.platform === 'darwin') { run('dscacheutil', ['-flushcache']); run('killall', ['-HUP', 'mDNSResponder']); }
  else if (process.platform === 'win32') run('ipconfig', ['/flushdns']);
  else run('resolvectl', ['flush-caches']);
}

/* A resolver that asks the DNS servers themselves: on Linux under systemd-resolved, the servers it forwards to
   (its stub at 127.0.0.53 answers from /etc/hosts too). */
function upstreamResolver() {
  const r = new dns.promises.Resolver({ timeout: 3000, tries: 2 });
  if (process.platform === 'linux') {
    try {
      const servers = fs.readFileSync('/run/systemd/resolve/resolv.conf', 'utf8').split('\n')
        .map((l) => /^\s*nameserver\s+(\S+)/.exec(l)).filter(Boolean).map((m) => m[1]).filter((a) => net.isIP(a) && !isLoopback(a));
      if (servers.length) r.setServers(servers);
    } catch (_) { /* no systemd-resolved: /etc/resolv.conf's servers */ }
  }
  return r;
}

async function addressesOf(names, resolver) {
  const got = await Promise.all(names.flatMap((n) => [resolver.resolve4(n), resolver.resolve6(n)].map((p) => p.catch(() => []))));
  return [...new Set(got.flat())].filter((a) => net.isIP(a) && !isLoopback(a) && a !== '0.0.0.0' && a !== '::').sort();
}

/* The firewall's addresses: those of the openai and anthropic names, minus any a keep name also resolves to. */
async function firewallAddresses(groups) {
  const resolver = upstreamResolver();
  const [block, keep] = await Promise.all([addressesOf([...(groups.openai || []), ...(groups.anthropic || [])], resolver),
    addressesOf(groups.keep || [], resolver)]);
  const kept = new Set(keep);
  return { addresses: block.filter((a) => !kept.has(a)), shared: block.filter((a) => kept.has(a)).length };
}

function linuxFirewall(addresses) {
  const sh = (cmd, args, input) => cp.spawnSync(cmd, args, { input, encoding: 'utf8', timeout: 60000 });
  const load = (tool, ips) => {
    if (sh(tool, ['-w', '-L', 'OUTPUT', '-n']).status !== 0) return false;
    const rules = ['*filter', `:${CHAIN} - [0:0]`, ...ips.map((a) => `-A ${CHAIN} -d ${a} -j REJECT`), 'COMMIT', ''].join('\n');
    if (sh(`${tool}-restore`, ['-w', '--noflush'], rules).status !== 0) return false;
    for (const c of ['OUTPUT', 'DOCKER-USER']) {
      if (sh(tool, ['-w', '-L', c, '-n']).status !== 0) continue;
      if (sh(tool, ['-w', '-C', c, '-j', CHAIN]).status !== 0 && sh(tool, ['-w', '-I', c, '1', '-j', CHAIN]).status !== 0) return false;
    }
    return true;
  };
  const v4 = addresses.filter((a) => net.isIPv4(a)), v6 = addresses.filter((a) => net.isIPv6(a));
  const ok4 = load('iptables', v4), ok6 = load('ip6tables', v6);
  return `${v4.length} IPv4 (iptables ${ok4 ? 'set' : 'not set'}) and ${v6.length} IPv6 (ip6tables ${ok6 ? 'set' : 'not set'}) addresses refused`;
}

function linuxFirewallOff() {
  for (const tool of ['iptables', 'ip6tables']) {
    for (const c of ['OUTPUT', 'DOCKER-USER']) {
      for (let i = 0; i < 10 && cp.spawnSync(tool, ['-w', '-D', c, '-j', CHAIN], { stdio: 'ignore' }).status === 0; i++);
    }
    cp.spawnSync(tool, ['-w', '-F', CHAIN], { stdio: 'ignore' });
    cp.spawnSync(tool, ['-w', '-X', CHAIN], { stdio: 'ignore' });
  }
}

function powershell(script) {
  return cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { encoding: 'utf8', windowsHide: true, timeout: 120000 });
}

function windowsFirewall(addresses) {
  const list = addresses.map((a) => `'${a}'`).join(',');
  const r = powershell([
    "$ErrorActionPreference = 'Stop'",
    `Remove-NetFirewallRule -DisplayName '${RULE}' -ErrorAction SilentlyContinue`,
    ...(addresses.length ? [`New-NetFirewallRule -DisplayName '${RULE}' -Direction Outbound -Action Block -Profile Any -RemoteAddress @(${list}) | Out-Null`] : []),
    "$on = @(Get-NetFirewallProfile | Where-Object { $_.Enabled } | ForEach-Object { $_.Name }) -join ','",
    "Write-Output \"profiles on: $(if ($on) { $on } else { 'none' })\"",
  ].join('; '));
  const said = String(r.stdout || '').trim().split(/\r?\n/).pop() || '';
  return r.status === 0 ? `rule ${RULE} refuses ${addresses.length} addresses, ${said}`
    : `rule ${RULE} not set (${String(r.stderr || r.error || '').trim().split(/\r?\n/)[0] || `exit ${r.status}`})`;
}

/* Every name that, looked up through the system's resolver, does not resolve to this machine alone. A name the
   resolver has no answer for is among them: the hosts file should have answered. */
async function notBlocked(names) {
  const bad = [];
  let next = 0;
  const one = async () => {
    while (next < names.length) {
      const n = names[next++];
      try {
        const got = await dns.promises.lookup(n, { all: true });
        if (!got.length || got.some((x) => !isLoopback(x.address))) bad.push(`${n} ${got.map((x) => x.address).join(' ')}`);
      } catch (e) { bad.push(`${n} (${e.code || e.message})`); }
    }
  };
  await Promise.all(Array.from({ length: 16 }, one));
  return bad;
}

async function main(argv) {
  let o;
  try { o = parseArgs(argv); } catch (e) { return { code: 2, line: `netblock: ${e.message}` }; }
  const own = Boolean(o.hostsFile);
  const file = o.hostsFile || systemHosts();
  if (!own && process.env.GITHUB_ACTIONS !== 'true') {
    return { code: 1, line: `netblock: ${file} and the firewall are changed only on a GitHub Actions runner (GITHUB_ACTIONS is not true here); --hosts-file <file> writes a file of your own`, o };
  }
  if (!own && process.platform !== 'win32' && process.getuid() !== 0) {
    const args = [__filename, ...argv, ...(o.allowBedrock && !argv.includes('--allow-bedrock') ? ['--allow-bedrock'] : []),
      ...(o.annotate && !argv.includes('--annotate') ? ['--annotate'] : [])];
    /* Tell sudo's own refusal apart from a failure of the block run as root, which prints its own reason. */
    const may = cp.spawnSync('sudo', ['-n', 'true'], { encoding: 'utf8' });
    if (may.status !== 0) {
      const why = may.error ? may.error.message : String(may.stderr || '').trim().split('\n')[0] || `exit ${may.status}`;
      return { code: 1, line: `netblock: ${file} is owned by root, and sudo -n cannot run here (${why})`, o };
    }
    /* sudo leaves the caller's environment behind; env hands GITHUB_ACTIONS to the run as root. */
    const r = cp.spawnSync('sudo', ['-n', 'env', 'GITHUB_ACTIONS=true', process.execPath, ...args], { stdio: 'inherit' });
    return { code: r.status === null || r.error ? 1 : r.status, line: r.status === null || r.error ? `netblock: the block run through sudo did not finish (${r.error ? r.error.message : r.signal})` : '', o };
  }
  let groups;
  try { groups = parseList(fs.readFileSync(o.list, 'utf8')); } catch (e) { return { code: 2, line: `netblock: cannot read the list ${o.list}: ${e.message}`, o }; }
  const names = blockedNames(groups, o.allowBedrock);
  if (!names.length) return { code: 2, line: `netblock: the list ${o.list} has no names`, o };
  const firewall = o.firewall && !own && (process.platform === 'linux' || process.platform === 'win32');
  let before;
  try { before = fs.readFileSync(file, 'utf8'); } catch (e) { return { code: 1, line: `netblock: cannot read ${file}: ${e.message}`, o }; }

  if (o.remove) {
    try { writeHosts(file, withoutBlock(before).text); } catch (e) { return { code: 1, line: `netblock: ${file} not written: ${e.message}`, o }; }
    if (!own) flushCaches();
    if (firewall && process.platform === 'linux') linuxFirewallOff();
    if (firewall && process.platform === 'win32') powershell(`Remove-NetFirewallRule -DisplayName '${RULE}' -ErrorAction SilentlyContinue`);
    const left = withoutBlock(fs.readFileSync(file, 'utf8')).had;
    return left ? { code: 1, line: `netblock: the block is still in ${file}`, o }
      : { code: 0, line: `netblock: removed from ${file}${firewall ? ', and the firewall\'s' : ''}`, o };
  }

  const fw = firewall ? await firewallAddresses(groups) : null;
  const bedrock = o.allowBedrock ? 'allowed' : 'blocked';
  try {
    writeHosts(file, withBlock(before, names, `Model endpoints that tests must not reach; bedrock ${bedrock}; written ${new Date().toISOString()}`));
  } catch (e) { return { code: 1, line: `netblock: ${file} not written: ${e.message}`, o }; }
  const back = new Set(namesInBlock(fs.readFileSync(file, 'utf8')));
  const missing = names.filter((n) => !back.has(n));
  if (missing.length) return { code: 1, line: `netblock: ${file} lacks ${missing.length} of the names on reading it back (${missing.slice(0, 5).join(', ')})`, o };
  let fwText = !o.firewall ? 'firewall: not asked for' : own ? 'firewall: not with --hosts-file'
    : `firewall: none on ${process.platform === 'darwin' ? 'macOS' : process.platform}, the hosts file alone`;
  if (firewall) {
    const how = process.platform === 'linux' ? linuxFirewall(fw.addresses) : windowsFirewall(fw.addresses);
    fwText = `firewall: ${how}, ${fw.shared} left out as shared with kept hosts`;
  }
  let check = 'not looked up';
  if (!own) {
    flushCaches();
    let bad = await notBlocked(names);
    for (let i = 0; bad.length && i < 10; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      flushCaches();
      bad = await notBlocked(names);
    }
    if (bad.length) {
      return { code: 1, line: `netblock: ${bad.length} of the ${names.length} names in ${file} do not resolve to 127.0.0.1 or ::1 alone: ${bad.slice(0, 5).join('; ')}`, o };
    }
    check = names.length === 1 ? 'it resolves there' : `all ${names.length} resolve there`;
  }
  return { code: 0, line: `netblock: ${names.length} name${names.length === 1 ? '' : 's'} to 127.0.0.1 and ::1 in ${file} (bedrock ${bedrock}), ${check}; ${fwText}`, o };
}

/* The host names our block in `text` points at this machine, without duplicates. */
function namesInBlock(text) {
  const lines = String(text).split(/\r?\n/);
  const a = lines.indexOf(BEGIN), b = lines.indexOf(END, a + 1);
  if (a < 0 || b < 0) return [];
  return [...new Set(lines.slice(a + 1, b).map((l) => /^(?:127\.0\.0\.1|::1)\s+(\S+)$/.exec(l)).filter(Boolean).map((m) => m[1]))];
}

/* The Node test runner sets NODE_TEST_CONTEXT in each file it runs, and --test is among its own options. */
const underTestRunner = () => Boolean(process.env.NODE_TEST_CONTEXT) || process.execArgv.some((a) => /^--test(?:$|=|-)/.test(a));

if (require.main === module && underTestRunner()) {
  console.error('netblock: not run under the Node test runner; nothing changed');
} else if (require.main === module) {
  main(process.argv.slice(2)).then((r) => {
    if (r.line) (r.code ? console.error : console.log)(r.line);
    if (r.code && r.line && r.o && r.o.annotate) console.log(`::error title=network block::${r.line.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
    process.exitCode = r.code;
  }, (e) => { console.error(`netblock: ${e.stack || e}`); process.exitCode = 1; });
}

module.exports = { parseList, blockedNames, withBlock, withoutBlock, namesInBlock, isLoopback, BEGIN, END, LIST };
