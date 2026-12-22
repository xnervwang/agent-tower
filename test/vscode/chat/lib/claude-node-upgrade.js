// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's work plan plugin across the update from the release whose hooks ran Python (FROM) to the package under
 * test, whose hooks run Node, for test/vscode/chat/run.js (step claude-node-upgrade), in a window of its own (run.js
 * ownWindow) on a home of its own.
 *
 * The window test's claude program is a stand-in that runs no hooks, so the step plays Claude Code's part itself. A
 * conversation reads the plugin's hooks once, as it starts: the step reads hooks.json of the marketplace copy then, and
 * notes a running conversation as Claude Code does, <config>/sessions/<pid>.json for a process of the step's own. It
 * runs a hook as Claude Code does: the command a hook names, its ${CLAUDE_PLUGIN_ROOT} and ${CLAUDE_PLUGIN_DATA} filled
 * in, as a line for sh -c on Linux and macOS, and on Windows for Git Bash and, where it is installed, PowerShell (Claude
 * Code's hooks documentation, "Exec form and shell form"), the hook's JSON on standard input.
 *
 *   U1  The release in the window stages a copy whose hooks run Python; a conversation starts and its hooks run.
 *   U2  The window closes, the package under test is installed over the release, and the window opens again: the copy
 *       registers the Node launcher with a .js for every hook and none with Python, keeps the release's Python files and
 *       notes when it took the old copy's place, and the conversation's hooks, read before the update, still run as
 *       they did. The hooks of a conversation starting now run through the launcher.
 *   U3  The conversation ends; the window opens once more, and its activation removes the Python files from the copy.
 *
 * Its picture (cnu1-python-kept) is the window's Output panel on the chat pages' log, filtered to the line that says the
 * copy keeps the release's Python files while a conversation that started with it runs.
 *
 * What it writes into <out>: claude-node-upgrade.json, with every hook run and what it gave.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { oldPackage } = require('./host-mix');
const { withLogFilter, chatLogs } = require('./version-side-by-side');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
/* The release whose hooks ran Python. */
const FROM = '2.0.0';
const NAME = 'claude-node-upgrade';
const PLUGIN = 'agent-work-plan';
/* What a shell or an interpreter says when a hook's script is not there. */
const MISSING = /No such file|can't open file|cannot find|MODULE_NOT_FOUND|not recognized as|is not recognized|ENOENT/i;

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* Every hook of hooks file `file` once: [{ event, command, args }]. */
function hooksIn(file) {
  const cfg = readJson(file);
  const out = [];
  const seen = new Set();
  for (const [event, groups] of Object.entries((cfg && cfg.hooks) || {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of (g && Array.isArray(g.hooks)) ? g.hooks : []) {
        const key = `${h.command}\u0000${JSON.stringify(h.args || null)}`;
        if (!h || typeof h.command !== 'string' || seen.has(key)) continue;
        seen.add(key);
        out.push({ event, command: h.command, args: Array.isArray(h.args) ? h.args : null });
      }
    }
  }
  return out;
}
const namesPy = (h) => /\.py(?![A-Za-z0-9_])|run-python\.sh/.test(`${h.command} ${(h.args || []).join(' ')}`);

/* Git Bash, as Claude Code looks for it: CLAUDE_CODE_GIT_BASH_PATH, else beside a git.exe on PATH (Git's cmd\ and bin\
   folders are the ones its installer puts there), else where Git for Windows installs; '' for none. WSL's bash.exe in
   System32 is not Git Bash. */
function gitBash(env = process.env) {
  const named = env.CLAUDE_CODE_GIT_BASH_PATH;
  if (named && fs.existsSync(named)) return named;
  const found = [];
  for (const dir of String(env.PATH || env.Path || '').split(';').filter(Boolean)) {
    if (/\\system32\\?$/i.test(dir)) continue;
    if (fs.existsSync(path.join(dir, 'git.exe'))) found.push(path.join(dir, '..', 'bin', 'bash.exe'), path.join(dir, 'bash.exe'));
  }
  const pf = env.ProgramFiles || 'C:\\Program Files';
  found.push(path.join(pf, 'Git', 'bin', 'bash.exe'), path.join(env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'));
  return found.find((f) => f && fs.existsSync(f)) || '';
}

/* The shells Claude Code runs a hook's line in here: [{ name, program, args(line) }]. */
function shells() {
  if (process.platform !== 'win32') return [{ name: 'sh', program: '/bin/sh', args: (line) => ['-c', line] }];
  const out = [];
  const bash = gitBash();
  if (bash) out.push({ name: 'Git Bash', program: bash, args: (line) => ['-c', line] });
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (fs.existsSync(ps)) out.push({ name: 'PowerShell', program: ps, args: (line) => ['-NoProfile', '-NonInteractive', '-Command', line] });
  return out;
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root, OUT }) */
async function run(t) {
  const { check, shot, until, sleep, ownWindow, root, OUT } = t;
  const report = { from: FROM, runs: [] };
  let older = '';
  try { older = await oldPackage(path.join(root, 'old-package'), { env: { ...process.env, AGENT_TOWER_OLD_VERSION: process.env.AGENT_TOWER_OLD_VERSION || FROM } }); } catch (e) {
    check(false, `${NAME}: the released package ${FROM} is available`, e.message);
    return;
  }
  const prof = ownWindow(NAME, { vsix: older });
  const market = path.join(prof.base, 'marketplace', 'claude');
  const plugin = path.join(market, PLUGIN);
  const hooksFile = path.join(plugin, 'hooks', 'hooks.json');
  const pythons = require(path.join(ROOT, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const procStart = require(path.join(ROOT, 'src', 'supervisors', 'proc-start.js'));
  const old = require(path.join(ROOT, 'chat', 'src', 'claude-workplan', 'old-python.js'));
  const domain = prof.env[pythons.DOMAIN_ENV] || pythons.ownDomain({});
  const shellList = shells();
  report.shells = shellList.map((s) => s.name);
  if (process.platform === 'win32' && !report.shells.includes('Git Bash')) console.log(`  note  ${NAME}: no Git Bash here, so the hooks' lines run in PowerShell alone, as Claude Code runs them without it`);
  let w = null, kid = null;
  try {
    // U1. The release stages a copy whose hooks run Python; a conversation starts with it, and its hooks run.
    w = await prof.start();
    const config = await w.call('return process.env.CLAUDE_CONFIG_DIR || require("path").join(require("os").homedir(), ".claude");');
    const data = path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower');
    fs.mkdirSync(data, { recursive: true });
    const transcript = path.join(root, `${NAME}-transcript.jsonl`);
    fs.writeFileSync(transcript, '');
    const SESSION = '00000000-0000-4000-8000-00000000c0de';
    const runHook = (h, label) => {
      const fill = (s) => s.split('${CLAUDE_PLUGIN_ROOT}').join(plugin).split('${CLAUDE_PLUGIN_DATA}').join(data);
      const input = JSON.stringify({ session_id: SESSION, transcript_path: transcript, cwd: prof.folder, hook_event_name: h.event, prompt: 'Hello from the update step', source: 'startup' });
      const env = { ...prof.env, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: prof.folder };
      const ways = h.args ? [{ name: 'exec', program: fill(h.command), argv: h.args.map(fill) }] : shellList.map((s) => ({ name: s.name, program: s.program, argv: s.args(fill(h.command)) }));
      return ways.map((x) => {
        const r = cp.spawnSync(x.program, x.argv, { input, env, encoding: 'utf8', timeout: 60000, windowsHide: true });
        const got = { label, event: h.event, command: h.command, shell: x.name, status: r.status, stderr: String(r.stderr || '').slice(-800), error: r.error ? r.error.message : '' };
        report.runs.push(got);
        return got;
      });
    };
    const ok = (runs) => runs.length > 0 && runs.every((r) => r.status === 0 && !MISSING.test(r.stderr) && !r.error);
    check(!!(await until(() => (hooksIn(hooksFile).length ? true : null), 120000)), `${NAME}: the release ${FROM} stages the plugin with its hooks in the window's home`);
    const oldHooks = hooksIn(hooksFile);
    report.oldHooks = oldHooks;
    const pythonHere = oldHooks.some(namesPy);
    if (!pythonHere) console.log(`  note  ${NAME}: the release staged no hook that runs Python here (no Python 3 on this machine), so nothing of it is kept to check`);
    kid = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 3600000)'], { stdio: 'ignore', windowsHide: true });
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(config, 'sessions', `${kid.pid}.json`), JSON.stringify({ pid: kid.pid, sessionId: SESSION, cwd: prof.folder, startedAt: Date.now(),
      procStart: procStart.startOf(kid.pid) || undefined, kind: 'interactive', pidDomain: domain }));
    const before = oldHooks.flatMap((h) => runHook(h, 'before the update'));
    if (pythonHere) check(ok(before), `${NAME}: the hooks of a conversation that started with the release run, each exiting 0`, before.filter((r) => r.status !== 0));

    // U2. The package under test over the release, the window opened again.
    await w.close();
    w = null;
    prof.install();
    w = await prof.start();
    const nodeCopy = await until(() => { const hs = hooksIn(hooksFile); return hs.length && !hs.some(namesPy) ? hs : null; }, 120000);
    report.newHooks = nodeCopy || hooksIn(hooksFile);
    check(!!nodeCopy, `${NAME}: after the update the staged copy registers no hook that runs Python`, hooksIn(hooksFile).filter(namesPy));
    const launcher = path.join(prof.base, 'bin', process.platform === 'win32' ? 'run-node.cmd' : 'run-node');
    const launched = (nodeCopy || []).filter((h) => h.args === null && h.command.includes(process.platform === 'win32' ? 'run-node.cmd' : 'run-node') && /\/hooks\/[A-Za-z0-9_.-]+\.js"/.test(h.command));
    check(!!nodeCopy && launched.length === nodeCopy.length && nodeCopy.length >= oldHooks.length && fs.existsSync(launcher),
      `${NAME}: every hook starts Agent Tower's Node launcher, which the window wrote, with a .js of the plugin`, { launcher, hooks: (nodeCopy || []).map((h) => h.command) });
    if (pythonHere) {
      const kept = old.leftovers(market);
      check(kept.some((r) => r.endsWith('.py')) && fs.existsSync(path.join(market, old.SINCE_FILE)),
        `${NAME}: while the conversation that started with the release runs, the copy keeps the release's Python files and notes when it took that copy's place`, kept.slice(0, 20));
      const keptLine = await until(() => Object.values(chatLogs(prof.user)).flat().find((l) => l.includes('the copy keeps the Python files of the copy it replaced while a Claude Code conversation of this machine')) || null, 60000);
      check(!!keptLine, `${NAME}: the window's chat log says the copy keeps the release's Python files while that conversation runs`, keptLine);
      await withLogFilter(w, 'Python files', () => shot('cnu1-python-kept', { on: w.page, part: '#workbench\\.parts\\.panel', features: ['claude plugin node'],
        expect: 'The Output panel at the bottom shows the channel "Agent Tower Chat", its filter box holding "Python files", and a line ending "Claude Code work plan: the copy keeps the Python files of the copy it replaced while a Claude Code conversation of this machine that started with that copy runs".' }), sleep);
      const after = oldHooks.flatMap((h) => runHook(h, 'after the update, read before it'));
      check(ok(after) && after.length === before.length, `${NAME}: that conversation's hooks, read before the update, still run, each exiting 0`, after.filter((r) => r.status !== 0 || MISSING.test(r.stderr)));
    }
    const fresh = (nodeCopy || []).flatMap((h) => runHook(h, 'a conversation started after the update'));
    check(ok(fresh), `${NAME}: the hooks of a conversation started after the update run through the launcher, each exiting 0${process.platform === 'win32' ? ` (${report.shells.join(' and ')})` : ''}`,
      fresh.filter((r) => r.status !== 0 || MISSING.test(r.stderr) || r.error));

    // U3. The conversation ends; the next activation removes the Python files.
    kid.kill();
    await until(() => (procStart.alive(kid.pid, null) ? null : true), 20000);
    try { fs.unlinkSync(path.join(config, 'sessions', `${kid.pid}.json`)); } catch (_) { /* gone */ }
    kid = null;
    await w.close();
    w = null;
    w = await prof.start();
    const cleared = await until(() => (old.leftovers(market).length === 0 && !fs.existsSync(path.join(market, old.SINCE_FILE)) ? true : null), 120000);
    report.leftAfter = old.leftovers(market);
    check(!!cleared, `${NAME}: once no conversation that started with the release runs, the next activation removes every Python file from the copy`, report.leftAfter.slice(0, 20));
    if (pythonHere) {
      const goneLine = await until(() => Object.values(chatLogs(prof.user)).flat().find((l) => /the Python files of an earlier copy, \d+, were removed from the staged copy/.test(l)) || null, 60000);
      check(!!goneLine, `${NAME}: and its chat log says how many Python files went`, goneLine);
    }
    const last = hooksIn(hooksFile).flatMap((h) => runHook(h, 'after the Python files went'));
    check(ok(last), `${NAME}: and the hooks still run through the launcher`, last.filter((r) => r.status !== 0 || MISSING.test(r.stderr) || r.error));
  } finally {
    try { fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify(report, null, 2)); } catch (_) { /* not kept */ }
    if (kid) { try { kid.kill(); } catch (_) { /* gone */ } }
    prof.logs();
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run, FROM, hooksIn, shells, gitBash };
