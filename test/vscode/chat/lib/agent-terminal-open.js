// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open in Terminal on an OpenCode and on a Codex conversation's page, for test/vscode/chat/run.js on the fake backend,
 * as t1-menu-session walks Claude Code's: the row of the page's command menu ("/"), in its Customize section and in its
 * agent's words, with its tooltip saying the session is a new one and not this conversation; clicked, it opens one
 * terminal that runs the user's shell and in it the program the settings name, in the conversation's folder, with the
 * environment the settings give, and closes once that ends with exit code 0.
 *
 *   OpenCode (runOpenCode)  agentTower.chat.opencode.path names the stand-in (helper/terminal-stand-in.js, behind a
 *                           launcher of this step's) and agentTower.chat.opencode.environment a variable of the step's.
 *                           The terminal is named opencode and opens beside the editor with OpenCode's extension's
 *                           button icons, as that extension opens opencode; the stand-in gets --standalone (the fake
 *                           backend reports OpenCode 2), OPENCODE_CALLER=vscode and the variable.
 *   Codex (runCodex)        agentTower.chat.codex.channels has one channel whose program is the stand-in, which is the
 *                           fake app-server for the page; the channel's environment has a variable of the step's. The
 *                           terminal is named Codex and opens in the panel with Codex's logo, black and white; the
 *                           stand-in's help lists --no-daemon, which it gets, and it gets the variable.
 *
 * Each stand-in run waits HOLD_MS before it ends, for a picture of the terminal. The settings, the tabs and the
 * terminals are put back.
 */
const fs = require('fs');
const path = require('path');
const { shellKind, commandLine } = require('../../../../chat/src/host/agent-terminal');
const { helpers } = require('./window');
const { ownTabsClosed } = require('./own-tabs');

const STAND_IN = path.join(__dirname, '..', 'helper', 'terminal-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const PANEL = '#workbench\\.parts\\.panel';
const HOLD_MS = 6000;
const OC_ROW = 'Open new opencode session in Terminal';
const CX_ROW = 'Open new Codex session in Terminal';
const OC_TIP = 'Start a new opencode session in a terminal. This conversation stays here';
const CX_TIP = 'Start a new Codex session in a terminal. This chat stays here';

/* What the page shows of its command menu: each row under the section whose heading comes before it, with its name, the
   words at its right, its tooltip, its height, and the size of the terminal's prompt it draws (null when it draws none). */
function readRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const menu = document.getElementById('menu');
  const out = { open: !!menu && !menu.hidden && menu.getClientRects().length > 0, rows: [] };
  let section = '';
  for (const n of menu ? menu.children : []) {
    if (n.classList.contains('panel-section')) { section = text(n); continue; }
    if (!n.classList.contains('menu-item')) continue;
    const icon = n.querySelector('.menu-prompt-icon');
    const box = icon ? icon.getBoundingClientRect() : null;
    out.rows.push({ section, name: text(n.querySelector('.menu-name')), note: text(n.querySelector('.menu-desc')), title: n.title || '',
      height: Math.round(n.getBoundingClientRect().height), prompt: box ? { width: Math.round(box.width), height: Math.round(box.height) } : null });
  }
  return out;
}

/* From now on, the terminals the window opens: their name, the options they were made with, the command lines that
   ended in them with their exit codes, and whether they closed. */
const WATCH = `globalThis.__atTerminals = [];
  globalThis.__atTerminalObjects = [];
  const mine = (x) => globalThis.__atTerminals[globalThis.__atTerminalObjects.indexOf(x)];
  const file = (u) => (u && u.fsPath ? u.fsPath : "");
  globalThis.__atTerminalsSub = vscode.Disposable.from(vscode.window.onDidOpenTerminal((x) => {
    const o = x.creationOptions || {};
    const icon = o.iconPath && o.iconPath.light ? { light: file(o.iconPath.light), dark: file(o.iconPath.dark) } : { light: file(o.iconPath), dark: file(o.iconPath) };
    globalThis.__atTerminalObjects.push(x);
    globalThis.__atTerminals.push({ name: x.name, shellPath: o.shellPath || "", shellArgs: Array.isArray(o.shellArgs) ? o.shellArgs : o.shellArgs ? [String(o.shellArgs)] : [],
      cwd: o.cwd ? (typeof o.cwd === "string" ? o.cwd : o.cwd.fsPath) : "", location: o.location === undefined ? null : o.location, icon, ended: [], closed: false });
  }), vscode.window.onDidEndTerminalShellExecution((ev) => {
    const r = mine(ev.terminal);
    if (r) r.ended.push({ line: ev.execution && ev.execution.commandLine ? String(ev.execution.commandLine.value || "") : "", exitCode: ev.exitCode === undefined ? null : ev.exitCode });
  }), vscode.window.onDidCloseTerminal((x) => { const r = mine(x); if (r) r.closed = true; }));
  return true;`;
const UNWATCH = (name) => `if (globalThis.__atTerminalsSub) globalThis.__atTerminalsSub.dispose();
  for (const x of vscode.window.terminals) if (x.name === ${JSON.stringify(name)}) x.dispose();
  delete globalThis.__atTerminalsSub; delete globalThis.__atTerminals; delete globalThis.__atTerminalObjects; return true;`;

/* Windows names a folder whatever the case of its letters, and VS Code gives a folder's drive letter in lower case. */
const key = (p) => (process.platform === 'win32' ? String(p).toLowerCase() : String(p));
const real = (p) => { try { return key(fs.realpathSync(p)); } catch (_) { return key(path.resolve(p)); } };
const linesOf = (log) => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

/* A launcher the settings can name as opencode: the stand-in run by this Node, a shell script or, on Windows, a .cmd. */
function launcher(dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    const f = path.join(dir, 'opencode.cmd');
    fs.writeFileSync(f, `@"${process.execPath}" "${STAND_IN}" %*\r\n`);
    return f;
  }
  const f = path.join(dir, 'opencode');
  fs.writeFileSync(f, `#!/bin/sh\nexec '${process.execPath.replace(/'/g, `'"'"'`)}' '${STAND_IN.replace(/'/g, `'"'"'`)}' "$@"\n`);
  fs.chmodSync(f, 0o755);
  return f;
}

/*
 * The part both pages share: with the page `f` open, the command menu's row `row` in Customize, then a click on it,
 * done through `open(click)`; the terminal `name` it opens, what the stand-in writing to `log` got, and the terminal
 * closing.
 * `want` is { args, env, location(o), icon(o), line }, what the stand-in, the terminal's place and icon and its command
 * line must be; `shots` takes the two pictures: of the menu, and of the terminal while the program runs.
 */
async function walk(t, { f, row, tip, open, name, log, want, shots }) {
  const { call, check, until, folder } = t;
  const menu = await until(async () => {
    await f.fill('#input', '');
    await f.fill('#input', '/');
    const m = await f.evaluate(readRows);
    return m.open && m.rows.some((r) => r.name === row) ? m : null;
  }, 15000, 500);
  const it = menu ? menu.rows.find((r) => r.name === row) : null;
  check(!!it && it.section === 'Customize' && !!it.prompt && !it.note,
    `"${row}" is a row of the command menu's Customize section, with the terminal's prompt at its right and no words beside it`, menu || await f.evaluate(readRows));
  /* The tallest of the other rows of the menu: a row with the prompt is no taller, and the prompt is an icon's size. */
  const others = menu ? menu.rows.filter((r) => r.name !== row).map((r) => r.height) : [];
  check(!!it && !!it.prompt && it.prompt.width <= 20 && it.prompt.height <= 20 && others.length > 0 && it.height <= Math.max(...others),
    'the prompt is drawn at an icon\'s size and the row is no taller than the menu\'s other rows', { row: it, others });
  check(!!it && it.title === tip, `its tooltip says it starts a new session, not this conversation: "${tip}"`, it);
  if (!it) return;
  await f.evaluate((w) => {
    const r = [...document.querySelectorAll('#menu .menu-item')].find((n) => (n.querySelector('.menu-name') || {}).textContent === w);
    if (r) r.scrollIntoView({ block: 'center' });
  }, row);
  await shots.menu();
  await open(() => f.locator('#menu .menu-item', { hasText: row }).first().click({ timeout: 5000 }));
  const term = await until(async () => ((await call('return globalThis.__atTerminals;')) || []).find((x) => x.name === name) || null, 15000);
  check(!!term && term.shellPath === '' && term.shellArgs.length === 0 && real(term.cwd) === real(folder),
    `it opens a terminal named ${name} in the conversation's folder that runs the user's shell, not the program as the terminal's own`, { term, folder });
  check(!!term && want.location(term.location), `the terminal opens ${want.where}`, term && term.location);
  check(!!term && want.icon(term.icon), `its tab has ${want.iconWords}`, term && term.icon);
  const got = await until(() => linesOf(log).find((l) => JSON.stringify(l.args) === JSON.stringify(want.args)) || null, 20000);
  check(!!got && real(got.cwd) === real(folder) && Object.entries(want.env).every(([k, v]) => got.env[k] === v),
    `the shell runs the program the settings name with ${want.args.join(' ') || 'no arguments'} and the settings' environment, in the folder: a new session`, got || linesOf(log));
  if (got) await shots.terminal();
  const done = await until(async () => { const x = ((await call('return globalThis.__atTerminals;')) || []).find((y) => y.name === name); return x && x.closed ? x : null; }, 30000)
    || ((await call('return globalThis.__atTerminals;')) || []).find((y) => y.name === name);
  check(!!done && done.ended.some((e) => e.line.trim() === want.line && e.exitCode === 0) && done.closed,
    'once the program ends with exit code 0 the terminal closes', { line: want.line, done });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, out } */
async function runOpenCode(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting, viaUi } = helpers(call);
  const dir = path.join(out, 'opencode-terminal');
  const log = path.join(dir, 'stand-in.jsonl');
  const program = launcher(dir);
  const mark = 'from-opencode-environment';
  const env = { TERMINAL_STAND_IN_LOG: log, TERMINAL_STAND_IN_KEYS: 'TERMINAL_STAND_IN_MARK,OPENCODE_CALLER', TERMINAL_STAND_IN_MARK: mark, TERMINAL_STAND_IN_HOLD_MS: String(HOLD_MS) };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  await setting('agentTower.chat.opencode.path', program);
  await setting('agentTower.chat.opencode.environment', env);
  /* The settings restart OpenCode, which then is found at the path they name. */
  await sleep(2000);
  await call(WATCH);
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => (await activeId()) || null, 30000);
    if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
    const f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'its page loads')) return;
    const shell = await call('return vscode.env.shell || "";').catch(() => '');
    await walk(t, { f, row: OC_ROW, tip: OC_TIP, open: (click) => viaUi('agentTower.chat.openOpenCodeInTerminal', click), name: 'opencode', log,
      want: { args: ['--standalone'], env: { TERMINAL_STAND_IN_MARK: mark, OPENCODE_CALLER: 'vscode' },
        where: 'beside the editor, as OpenCode\'s extension opens opencode', location: (l) => !!l && typeof l === 'object' && l.viewColumn === -2,
        iconWords: 'OpenCode\'s extension\'s button-dark.svg in a light theme and button-light.svg in a dark one',
        icon: (i) => !!i && path.basename(i.light) === 'opencode-button-dark.svg' && path.basename(i.dark) === 'opencode-button-light.svg',
        line: commandLine(shellKind(process.platform, shell), program, ['--standalone']) },
      shots: { menu: () => shot('opencode-terminal-01-menu', { features: ['opencode-terminal'], part: EDITOR,
        expect: `An OpenCode chat tab with the command menu open over the message box ("/"), its rows in sections under grey headings with a line above each after the first; in the section "Customize" the row "${OC_ROW}" with a terminal's prompt (a ">" and a short line) at its right and no words beside its name.` }),
      terminal: () => shot('opencode-terminal-02-terminal', { features: ['opencode-terminal'], part: EDITOR, settle: 1500,
        expect: 'The editor area split in two: at the left the OpenCode chat tab, at the right a terminal tab named "opencode" whose icon is OpenCode\'s square mark (a white open rectangle with a grey block in its lower half, on a near-black square in a light theme, the colours reversed in a dark one), the terminal showing the shell\'s prompt and the line "terminal stand-in: --standalone".' }) } });
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
  } finally {
    await call(UNWATCH('opencode')).catch(() => {});
    await setting('agentTower.chat.opencode.environment', undefined).catch(() => {});
    await setting('agentTower.chat.opencode.path', undefined).catch(() => {});
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, out } */
async function runCodex(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting, viaUi } = helpers(call);
  const dir = path.join(out, 'cx-terminal');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'stand-in.jsonl');
  const mark = 'from-codex-channel';
  const home = path.join(dir, 'codex-home');
  const channel = { name: 'Terminal stand-in', program: process.execPath, args: [STAND_IN],
    env: { CODEX_HOME: home, TERMINAL_STAND_IN_LOG: log, TERMINAL_STAND_IN_KEYS: 'TERMINAL_STAND_IN_MARK,CODEX_HOME', TERMINAL_STAND_IN_MARK: mark, TERMINAL_STAND_IN_HOLD_MS: String(HOLD_MS) } };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  await setting('agentTower.chat.codex.channels', [channel]);
  await call(WATCH);
  try {
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1000);
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 45000);
    if (!check(!!f, 'a new Codex conversation on the stand-in opens in a tab')) return;
    const shell = await call('return vscode.env.shell || "";').catch(() => '');
    await walk(t, { f, row: CX_ROW, tip: CX_TIP, open: (click) => viaUi('agentTower.chat.openCodexInTerminal', click), name: 'Codex', log,
      want: { args: ['--no-daemon'], env: { TERMINAL_STAND_IN_MARK: mark, CODEX_HOME: home },
        where: 'in the panel, as Open Claude in Terminal opens claude', location: (l) => l === 1,
        iconWords: 'Codex\'s logo, blossom-black.svg in a light theme and blossom-white.svg in a dark one',
        icon: (i) => !!i && path.basename(i.light) === 'codex.svg' && path.basename(i.dark) === 'codex-white.svg',
        line: commandLine(shellKind(process.platform, shell), process.execPath, [STAND_IN, '--no-daemon']) },
      shots: { menu: () => shot('cx-terminal-01-menu', { features: ['codex-terminal'], part: EDITOR,
        expect: `A Codex chat tab with the command menu open over the message box ("/"); in the section "Customize" the row "${CX_ROW}" with a terminal's prompt (a ">" and a short line) at its right and no words beside its name.` }),
      terminal: () => shot('cx-terminal-02-terminal', { features: ['codex-terminal'], part: PANEL, settle: 1500,
        expect: 'The panel at the bottom of the window showing a terminal named "Codex" in its tab list or title, with Codex\'s round knot logo as its icon, black in a light theme and white in a dark one, the terminal showing the shell\'s prompt and the line "terminal stand-in: --no-daemon".' }) } });
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  } finally {
    await call(UNWATCH('Codex')).catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
  }
}

module.exports = { runOpenCode: ownTabsClosed(runOpenCode), runCodex: ownTabsClosed(runCodex), readRows, launcher, STAND_IN };
