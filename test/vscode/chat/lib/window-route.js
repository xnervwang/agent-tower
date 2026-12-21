// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Steps window-route and window-route-host of test/vscode/chat/run.js: a Claude Code conversation of another project,
 * opened from a window that does not show it, opens in that project's window (src/views.js openAnywhere), with the
 * conversation host off (window-route) and on (window-route-host, a user's default).
 *
 *   A   the run's window, on its folder, with conversation Y open in a tab
 *   B   a second window of the same VS Code on another folder, where conversation X was started
 *
 * In A, where X is in no tab, the step clicks a link to X with Claude Code Plus's id
 * (vscode://xnervwang.claude-code-plus) on Y's page:
 *   shown        X open in B: B brings it to the front
 *   project      B open, X in no tab (with the host on, X working in the host): X opens in B, and A's status bar says
 *                "Opened in <B's project>"
 *   none         B closed: A shows the notification naming X's project, X does not open; Open Here opens it in A, and
 *                Open Its Folder in a New Window opens a window on B's folder, and X opens there
 * Each time B or the new window comes to the front, no second VS Code starts: the command line that brings it forward is
 * given the run's user data folder (src/window-open.js bringToFront).
 * From A's Find Conversation, window-route also opens a conversation of a worktree of A's folder (.claude/worktrees/wt)
 * while a window on that worktree is open; it opens in that window (src/session-list.js opening).
 * Before it closes a window it saw brought to the front, the step waits for the command lines that did so to end: on
 * macOS that command line reaches the running VS Code through `open`, seconds later, and when the window has closed by
 * then VS Code opens it again, without the run's flags; with no keychain in the run's home folder, macOS then asks for
 * one in a dialog that holds VS Code until someone answers it. The step checks that no window comes back.
 * The window that Open Its Folder in a New Window opens is started from A's extension host with A's arguments, so it
 * loads A's copy of the test's helper with A's control folder; on its own folder that copy leaves A's requests alone
 * (helper/extension.js forThisWindow). The step checks that A's calls are still answered by A while that window is
 * open: answered by another window, they would open and close tabs there, and every step after this one would look for
 * pages that are not in A.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const kit = require('./t7-bg-kit');
const { CHAT } = require('./window');
const { WAIT } = require('../helper/stand-in-turns/corpus-wait');
const { forThisWindow } = require('../helper/extension');

const STAND_IN = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
/* Paths as VS Code writes them: on Windows with the drive letter in either case. */
const same = (a, b) => (process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
const holds = (text, part) => (process.platform === 'win32' ? String(text).toLowerCase().includes(String(part).toLowerCase()) : String(text).includes(part));

/* Resolves as `p` does, or, once `ms` ms have gone by, rejects with an error naming `what`: a page or a window that
   stops answering ends the wait instead of holding the run, since Playwright's evaluate and keyboard calls have no time
   limit. */
function within(p, ms, what) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what}: not done in ${ms / 1000} s`)), ms); });
  return Promise.race([Promise.resolve(p), late]).finally(() => clearTimeout(timer));
}
/* Closes the windows and tabs a case opened, each within its own time limit: tidy(what, fn, ms) runs `fn`, which
   resolves to whether the thing is closed, and report() fails a check naming each one that did not close in time. */
function tidier(check, what) {
  const stuck = [];
  const tidy = async (thing, fn, ms) => {
    try { if (!await within(Promise.resolve().then(fn), ms, thing)) stuck.push(`${thing}: still open`); } catch (e) { stuck.push(String((e && e.message) || e)); }
  };
  return { tidy, report: () => check(!stuck.length, what, stuck) };
}

/* t: { page, call, check, shot, until, sleep, openWindow, reload, browser, folder, root, exe, user, control, host } */
async function run(t) {
  const { page, call, check, shot, until, sleep, openWindow, folder, root, exe } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const name = t.host ? 'window-route-host' : 'window-route';
  const text = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); return require(require("path").join(e.extensionPath, "src", "open-route-text.js"));`)
    .catch(() => null);
  const textOf = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const r = require(require("path").join(e.extensionPath, "src", "open-route-text.js"));
    return { noWindow: r.noWindow("\\u0001", "\\u0002"), openedIn: r.openedIn("\\u0002") };`).catch(() => null);
  if (!check(!!text && !!textOf, `${name}: the step can read Agent Tower's texts for opening another project's conversation`, text)) return;
  const fill = (tpl, title, project) => tpl.replace('\u0001', title).replace('\u0002', project);
  if (typeof openWindow !== 'function') { check(false, `${name}: this run can open a second window`); return; }
  const ext = (w, body, arg, ms) => w.call(`${CHAT} ${body}`, arg, ms);
  const folderB = fs.mkdtempSync(path.join(root, 'route-b-'));
  const a = { name: 'A', page, call };
  let b = null, x = null, y = null, fresh = null;
  const tabsIn = (w) => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).catch(() => []);
  const hasIn = async (w, id) => ((await tabsIn(w)) || []).some((e) => e.id === id);
  const closeIn = (w, id) => w.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const clearToasts = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);
  const toasts = () => within(page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')].map((d) => ({
    text: d.innerText.replace(/\s+/g, ' ').trim(), buttons: [...d.querySelectorAll('.monaco-button')].map((x) => x.innerText.trim()).filter(Boolean) }))), 15000, "window A's notifications").catch(() => []);
  const statusBar = () => within(page.evaluate(() => { const s = document.querySelector('.part.statusbar'); return s ? s.innerText.replace(/\s+/g, ' ') : ''; }), 15000, "window A's status bar").catch(() => '');
  const clickOnY = (href) => within(y.f.evaluate((h) => {
    const el = document.createElement('a');
    el.href = h; el.textContent = 'route link';
    (document.getElementById('log') || document.body).appendChild(el);
    el.click(); el.remove();
    return true;
  }, href), 15000, "the link on Y's page").catch((e) => String(e.message));
  /* Whether the log of conversation `c`'s page holds `words`, read within 10 s. */
  const logHas = (c, words) => within(c.f.evaluate((w) => document.getElementById('log').textContent.includes(w), words), 10000, `the log of ${c.id}`).catch(() => false);
  /* Claude Code's window entries (<plan dir>/windows), as A's Agent Tower reads them: each window's folders and the
     conversations it shows. */
  const entries = () => call(`const fs = require("fs"), path = require("path");
    const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const es = require(path.join(e.extensionPath, "chat", "src", "host", "engine-source.js"));
    const d = path.join(es.planDirFor(es.AGENTS.find((q) => q.engine === "claude")), "windows");
    try { return fs.readdirSync(d).map((n) => { try { const v = JSON.parse(fs.readFileSync(path.join(d, n), "utf8")); return { pid: v.pid, at: v.at, folders: v.folders || [], sessions: v.sessions || [] }; } catch (_) { return {}; } }); } catch (_) { return []; }`).catch(() => []);
  const shownNowhere = (id) => until(async () => { const e = await entries(); return Array.isArray(e) && !e.some((r) => r.sessions.includes(id) && Date.now() - r.at < 120000) ? true : null; }, 30000, 1000);
  /* Whether window `pid`'s session list shows conversation `id`, read from its entry in session-list/windows/ in
     AGENT_WORK_PLAN_HOME (by default ~/.agent-work-plan): <pid>-<machine>.json, or <pid>.json from an earlier build. */
  const listedBy = (pid, id) => until(() => call(`const fs = require("fs"), path = require("path"), os = require("os");
    const home = process.env.AGENT_WORK_PLAN_HOME || path.join(os.homedir(), ".agent-work-plan");
    const d = path.join(home, "session-list", "windows");
    try { const n = fs.readdirSync(d).find((x) => x === arg.pid + ".json" || (x.startsWith(arg.pid + "-") && x.endsWith(".json")));
      const v = JSON.parse(fs.readFileSync(path.join(d, n), "utf8")); return v.keys.some((k) => k[1] === arg.id) ? v.label : null; } catch (_) { return null; }`, { pid, id }).catch(() => null), 120000, 2000);
  /* Every process of the machine as { pid, ppid, cmd }, or null when they cannot be read. */
  const processes = () => {
    try {
      if (process.platform === 'win32') {
        return execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process | ForEach-Object { [string]$_.ProcessId + [char]9 + [string]$_.ParentProcessId + [char]9 + $_.CommandLine }"',
          { encoding: 'utf8', maxBuffer: 1 << 24 }).split(/\r?\n/).filter(Boolean)
          .map((l) => { const [pid, ppid, ...cmd] = l.split('\t'); return { pid: Number(pid), ppid: Number(ppid), cmd: cmd.join('\t') }; });
      }
      return execSync('ps -eo pid=,ppid=,args=', { encoding: 'utf8', maxBuffer: 1 << 24 }).split('\n')
        .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
    } catch (_) { return null; }
  };
  /* The ids of this run's processes: this one and those under it, the run's VS Code and what it started among them. */
  const ours = (list) => {
    const kids = new Map();
    for (const q of list) kids.set(q.ppid, [...(kids.get(q.ppid) || []), q.pid]);
    const seen = new Set([process.pid]);
    for (const todo = [process.pid]; todo.length;) for (const k of kids.get(todo.pop()) || []) if (!seen.has(k)) { seen.add(k); todo.push(k); }
    return seen;
  };
  /* VS Code main processes (no --type= in the command line, which every one of its helper processes has) on B's folder
     that are not this run's: a command line that brings B forward and does not reach the run's VS Code starts another
     one on that folder, whatever user data folder it was given, and the command line ends, which leaves it outside the
     run's process tree. On Windows a user data folder with its drive letter in the other case names another pipe, and
     so another VS Code. One that ends within 15 s was a command line handing its arguments to the run's VS Code. On
     Linux each comes with its whole argv and its XDG_RUNTIME_DIR, by which VS Code finds the running instance. */
  const strays = async () => {
    const main = (list) => { const mine = ours(list); return list.filter((q) => !mine.has(q.pid) && holds(q.cmd, folderB) && !/(^|\s)"?--type=/.test(q.cmd)); };
    const first = processes();
    if (!first) return null;
    let left = main(first);
    const pids = new Set(left.map((q) => q.pid));
    for (const end = Date.now() + 15000; left.length && Date.now() < end;) {
      await sleep(1000);
      const now = processes();
      if (!now) return null;
      left = main(now).filter((q) => pids.has(q.pid));
    }
    return left.map((q) => {
      if (process.platform !== 'linux') return { pid: q.pid, ppid: q.ppid, cmd: q.cmd.slice(0, 300) };
      const read = (f) => { try { return fs.readFileSync(`/proc/${q.pid}/${f}`, 'utf8'); } catch (_) { return ''; } };
      const xdg = (read('environ').split('\0').find((e) => e.startsWith('XDG_RUNTIME_DIR=')) || '').slice(16);
      return { pid: q.pid, ppid: q.ppid, argv: read('cmdline').split('\0').filter(Boolean).map((a) => a.slice(0, 200)), xdg };
    });
  };
  /* The lines Agent Tower's output wrote, in this run's windows, when bringing the window on `folder` to the front. */
  const frontLines = (folder) => {
    const out = [];
    const walk = (d, depth) => {
      let names = [];
      try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const n of names) {
        const p = path.join(d, n.name);
        if (n.isDirectory() && depth < 6) walk(p, depth + 1);
        else if (/Agent Tower\.log$/.test(n.name)) {
          let text = '';
          try { text = fs.readFileSync(p, 'utf8'); } catch (_) { continue; }
          for (const l of text.split('\n')) if (l.includes('open: bringing this window to the front: ') && holds(l, folder)) out.push(l.slice(l.indexOf('open: ')));
        }
      }
    };
    walk(path.join(t.user, 'logs'), 0);
    return out;
  };
  /* The command lines still running that bring a window on `folder` to the front with the run's user data folder
     (src/window-open.js bringToFront), or null when they cannot be read. */
  const bringing = (folder) => {
    try {
      if (process.platform === 'win32') {
        return execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }"', { encoding: 'utf8', maxBuffer: 1 << 24 })
          .split(/\r?\n/).filter((l) => holds(l, folder) && holds(l, t.user) && !/Get-CimInstance/.test(l));
      }
      return execSync('ps -eo args=', { encoding: 'utf8', maxBuffer: 1 << 24 }).split('\n')
        .filter((l) => l.includes(folder) && l.includes(t.user) && !/ps -eo/.test(l));
    } catch (_) { return null; }
  };
  /* Waits for the window on `folder` to have been brought to the front since its log had `before` such lines (at most
     10 s), then for those command lines to end: none seen for 2 s, within 30 s. Resolves to whether they ended. */
  const settled = async (folder, before = -1) => {
    if (before >= 0) await until(() => frontLines(folder).length > before || null, 10000, 250);
    const end = Date.now() + 30000;
    let quiet = Date.now();
    while (Date.now() < end) {
      const got = bringing(folder);
      if (got === null) return false;
      if (got.length) quiet = Date.now();
      else if (Date.now() - quiet >= 2000) return true;
      await sleep(250);
    }
    return false;
  };
  /* The run's VS Code windows, as pages that are not closed. */
  const workbenches = () => t.browser.contexts().flatMap((c) => c.pages()).filter((p) => !p.isClosed() && /workbench\.html/.test(p.url()));
  const pidOf = (w) => w.call('return process.pid;').catch(() => 0);
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  /* The extension hosts that announced themselves in A's control folder from a window on another folder, and those
     that found themselves on one and stood aside (helper/extension.js): { others, strays }. */
  const helpersIn = () => {
    const read = (n) => { try { return JSON.parse(fs.readFileSync(path.join(t.control, n), 'utf8')); } catch (_) { return null; } };
    let names = [];
    try { names = fs.readdirSync(t.control); } catch (_) { names = []; }
    const mine = (h) => forThisWindow({ folder }, h.folders, h.workspaceFile);
    return { others: names.filter((n) => /^host-\d+\.json$/.test(n)).map(read).filter((h) => h && !mine(h) && alive(h.pid)).map((h) => ({ pid: h.pid, folders: h.folders })),
      strays: names.filter((n) => /^stray-\d+\.json$/.test(n)).map(read).filter(Boolean).map((h) => ({ pid: h.pid, folders: h.folders })) };
  };
  /* The row of conversation `id` in window A's session list, with the text of its badges, or null. */
  const listRow = async (id) => {
    await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;').catch(() => {});
    const key = JSON.stringify(['claude-code', id]);
    return until(async () => {
      for (const f of page.frames()) {
        try {
          const got = await within(f.evaluate((k) => {
            if (!document.querySelector('.sl-root')) return undefined;
            const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.dataset.key === k);
            return r ? { title: (r.querySelector('.sl-title') || {}).textContent || '', badges: [...r.querySelectorAll('.sl-badge')].map((b) => b.textContent) } : null;
          }, key), 5000, 'a frame of window A');
          if (got) return got;
        } catch (_) { /* not that frame */ }
      }
      return null;
    }, 30000, 500);
  };
  const front = async (label, folder) => {
    const said = await until(() => { const l = frontLines(folder); return l.length ? l : null; }, 10000, 500);
    check(!!said && said.every((l) => holds(l, `--user-data-dir ${t.user}`) || holds(l, `--user-data-dir "${t.user}"`)),
      `${name}: a VS Code command line given the run's user data folder brings ${label} to the front`, said || []);
    await sleep(4000);
    const got = await strays();
    if (Array.isArray(got) && got.length) {
      const hosts = await call('return { pid: process.pid, ppid: process.ppid, xdg: process.env.XDG_RUNTIME_DIR || "" };').catch(() => null);
      let main = '';
      try { main = (fs.readFileSync(`/proc/${hosts && hosts.ppid}/environ`, 'utf8').split('\0').find((e) => e.startsWith('XDG_RUNTIME_DIR=')) || '').slice(16); } catch (_) { main = '(unreadable)'; }
      console.log(`  note  ${name}: a process on ${label}'s folder without the run's user data folder: ${JSON.stringify({ got, extensionHost: hosts, mainXdg: main }).slice(0, 2000)}`);
    }
    check(Array.isArray(got) && !got.length, `${name}: bringing ${label} to the front does not start a second VS Code on its folder`, got);
  };
  try {
    if (t.host) {
      await setting('agentTower.chat.runInBackground', true);
      await t.reload();
      await until(() => ext(a, 'return !!(api && api.test);').catch(() => false), 60000);
    }
    y = await kit.conversation({ page, call, check, until, sleep, folder, root }, `${name}-y`, STAND_IN);
    if (!check(!!y, `${name}: a Claude Code conversation opens in window A`, !!y)) return;
    await y.send('Say the single word READY');
    await until(() => logHas(y, 'READY'), 30000);
    b = await openWindow({ name: `${name}-b`, folder: folderB });
    const up = await until(() => ext(b, 'return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, `${name}: window B opens on another folder with Agent Tower in it`, up)) return;
    const pidB = await pidOf(b), pidA = await pidOf(a);
    x = await kit.conversation({ page: b.page, call: b.call, check, until, sleep, folder: folderB, root }, `${name}-x`, STAND_IN);
    if (!check(!!x, `${name}: a Claude Code conversation opens in window B`, !!x)) return;
    await x.send('Say the single word READY');
    await until(() => logHas(x, 'READY'), 30000);
    const href = `vscode://xnervwang.claude-code-plus/open?session=${x.id}`;
    const title = await until(() => b.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)?.label || null;', x.id).catch(() => null), 15000);
    await sleep(2000);

    // Shown in B.
    await clearToasts();
    await clickOnY(href);
    const shownB = await until(async () => (await tabsIn(b)).some((e) => e.id === x.id && e.active) || null, 15000);
    check(!!shownB && !(await hasIn(a, x.id)), `${name}: a link to a conversation another window shows brings it to the front there, not here`, { A: await tabsIn(a), B: await tabsIn(b) });
    await front('window B', folderB);

    // B open, X in no tab: X is in B's session list.
    if (t.host) {
      await x.send('[turn:corpus-wait] work on the folder');
      await until(() => logHas(x, WAIT.opening), 30000);
    }
    await closeIn(b, x.id);
    const label = await listedBy(pidB, x.id);
    check(!!label && !!(await shownNowhere(x.id)), `${name}: with its tab closed, B's session list lists X and no window shows it`, label);
    await clearToasts();
    await clickOnY(href);
    const inB = await until(() => hasIn(b, x.id), 20000);
    const said = await until(async () => ((await statusBar()).includes(fill(textOf.openedIn, '', label)) ? statusBar() : null), 5000, 200);
    check(!!inB && !(await hasIn(a, x.id)), `${name}: a link to another project's conversation, when that project's window is open, opens it in that window, not here`, { A: await tabsIn(a), B: await tabsIn(b) });
    check(!!said, `${name}: window A's status bar says where it opened: "${fill(textOf.openedIn, '', label)}"`, await statusBar());
    if (said) {
      const look = { part: '.part.statusbar', settle: 0, features: ['open-in-its-window'],
        expect: `Window A's status bar with the words "${fill(textOf.openedIn, '', label)}" at its left, among its other items, none of them cut off.` };
      if (t.host) await shot('window-route-host-1-opened-in', look); else await shot('window-route-1-opened-in', look);
    }
    check((await toasts()).length === 0, `${name}: and no notification shows in window A`, await toasts());
    await front('window B', folderB);

    // The worktree case, while window B is still open.
    if (!t.host) await worktree(t, { name, entries, tabsIn, hasIn, closeIn, listedBy, pidOf, ext, logHas, frontLines, settled, workbenches });

    // No window of X's project.
    await closeIn(b, x.id);
    await sleep(1000);
    await settled(folderB);
    await b.close().catch(() => {});
    b = null;
    await until(async () => { const e = await entries(); return Array.isArray(e) && e.every((r) => r.pid !== pidB) ? true : null; }, 30000, 1000);
    await sleep(3000);
    if (!check(workbenches().length === 1, `${name}: with window B closed, window A is the run's only window: no window comes back on a folder whose window closed`,
      workbenches().map((p) => p.url().slice(-60)))) return;
    await clearToasts();
    /* The words after the title: the link gives no title, and window A's lists may not know one either. */
    const want = fill(textOf.noWindow.slice(textOf.noWindow.indexOf('\u0001') + 1), '', path.basename(folderB));
    const toast = async () => (await toasts()).find((q) => q.text.includes(want)) || null;
    await clickOnY(href);
    const got = await until(toast, 20000);
    check(!!got && got.buttons.join('|') === [text.OPEN_HERE, text.OPEN_NEW].join('|') && !(await hasIn(a, x.id)),
      `${name}: with no window of X's project open, window A says which project X belongs to and offers ${text.OPEN_HERE} and ${text.OPEN_NEW}, opening nothing`, got || await toasts());
    if (got) {
      const look = { part: '.notifications-toasts', features: ['open-in-its-window'],
        expect: `A notification at the bottom right of window A: "${want}", with the buttons "${text.OPEN_HERE}" and "${text.OPEN_NEW}" under it, both whole and readable; no tab of the conversation opened.` };
      if (t.host) await shot('window-route-host-2-no-window', look); else await shot('window-route-2-no-window', look);
    }
    await page.locator('.notifications-toasts .notification-toast .monaco-button', { hasText: text.OPEN_HERE }).first().click().catch(() => {});
    check(!!await until(() => hasIn(a, x.id), 20000), `${name}: ${text.OPEN_HERE} opens it in window A`, await tabsIn(a));
    await sleep(3000);
    await closeIn(a, x.id);
    check(!!await until(async () => !(await hasIn(a, x.id)) || null, 15000), `${name}: its tab in window A closes again`, await tabsIn(a));
    await shownNowhere(x.id);
    await clearToasts();
    await clickOnY(href);
    await until(toast, 20000);
    const had = new Set(t.browser.contexts().flatMap((c) => c.pages()));
    const frontB = frontLines(folderB).length;
    await page.locator('.notifications-toasts .notification-toast .monaco-button', { hasText: text.OPEN_NEW }).first().click().catch(() => {});
    fresh = await until(() => t.browser.contexts().flatMap((c) => c.pages()).find((p) => !had.has(p) && !p.isClosed() && /workbench\.html/.test(p.url())), 60000);
    const opened = fresh ? await until(async () => { const e = await entries(); return (e || []).find((r) => r.folders.some((f) => same(path.resolve(f), path.resolve(folderB))) && r.sessions.includes(x.id)) || null; }, 180000, 2000) : null;
    check(!!fresh && !!opened, `${name}: ${text.OPEN_NEW} opens a window on its folder, which opens the conversation`, { window: !!fresh, entry: opened });
    if (fresh) {
      const answers = [];
      for (let i = 0; i < 8; i++) answers.push(await pidOf(a));
      const seen = helpersIn();
      check(!seen.others.length && answers.every((x) => x === pidA),
        `${name}: while the window that ${text.OPEN_NEW} opened is still open, window A's calls are answered by A's extension host alone, and no host on another folder takes them`,
        { pidA, answers: [...new Set(answers)], ...seen });
    }
    const inA = (await entries()).find((r) => r.pid === pidA) || null;
    check(!!inA && !inA.sessions.includes(x.id), `${name}: and window A does not open it too`, inA);
    if (fresh) {
      await settled(folderB, frontB);
      await fresh.close({ runBeforeUnload: true }).catch(() => {});
      const gone = opened ? await until(async () => !(await entries()).some((r) => r.pid === opened.pid && Date.now() - r.at < 120000) || null, 30000, 1000) : true;
      if (!gone) console.log(`  note  ${name}: the window ${text.OPEN_NEW} opened still has its entry after its page closed`);
      if (opened && !await until(() => !alive(opened.pid) || null, 30000, 500)) console.log(`  note  ${name}: the extension host of the window ${text.OPEN_NEW} opened (${opened.pid}) still runs 30 s after its page closed`);
      fresh = null;
      await sleep(3000);
      if (!check(workbenches().length === 1, `${name}: once the window that ${text.OPEN_NEW} opened has closed, window A is the run's only window again`,
        workbenches().map((p) => p.url().slice(-60)))) return;
    }
    if (!t.host) {
      /* Open here from the notification, X's tab is in window A: A's list has its row with the name of its project, and
         after A reloads its tab comes back there, and the row with it. */
      await clearToasts();
      await clickOnY(href);
      await until(toast, 20000);
      await page.locator('.notifications-toasts .notification-toast .monaco-button', { hasText: text.OPEN_HERE }).first().click().catch(() => {});
      const here = await until(() => hasIn(a, x.id), 20000);
      const row = here ? await listRow(x.id) : null;
      check(!!row && row.badges.includes(path.basename(folderB)), `${name}: a conversation of another project open in window A has a row in A's list, with the name of its project`, row);
      if (row) {
        await shot('window-route-3-other-project-row', { part: '#workbench\\.parts\\.sidebar', features: ['open-in-its-window'],
          expect: `Agent Tower's session list in the side bar of window A with a row for the conversation of the other project, a label "${path.basename(folderB)}" after its title, whole and readable.` });
      }
      await t.reload();
      await until(() => ext(a, 'return !!(api && api.test);').catch(() => false), 60000);
      const back = await until(() => hasIn(a, x.id), 30000);
      const after = back ? await listRow(x.id) : null;
      check(!!back && !!after && after.badges.includes(path.basename(folderB)), `${name}: after window A reloads, the tab of the other project's conversation is back in A and so is its row with the project's name`,
        { tabs: await tabsIn(a), row: after });
    }
  } catch (e) {
    check(false, `${name}: the step ran to its end`, String((e && e.stack) || e).slice(0, 1500));
  } finally {
    const { tidy, report } = tidier(check, `${name}: the windows and tabs the step opened close at its end, each in its time`);
    if (x) { try { x.open(WAIT.gate, 'go'); } catch (_) { /* gone */ } }
    if (fresh) await tidy(`the window ${text.OPEN_NEW} opened`, async () => { await fresh.close(); return fresh.isClosed(); }, 30000);
    if (b) await tidy('window B', async () => { await b.close(); return b.page.isClosed(); }, 120000);
    if (x) await tidy("X's tab in window A", () => closeIn(a, x.id), 90000);
    if (y) await tidy("Y's tab in window A, and Claude Code's channels put back", async () => { await y.close(); return !(await hasIn(a, y.id)); }, 150000);
    if (t.host) await tidy('agentTower.chat.runInBackground put back', () => setting('agentTower.chat.runInBackground', false), 90000);
    report();
  }
}

/* A conversation of a worktree of A's folder (.claude/worktrees/wt), which also shows in A's session list, opened from
   A's Find Conversation while a window on that worktree is open: it opens there. */
async function worktree(t, { name, entries, tabsIn, hasIn, closeIn, listedBy, pidOf, ext, logHas, frontLines, settled, workbenches }) {
  const { page, call, check, until, sleep, openWindow, folder, root } = t;
  const tree = path.join(folder, '.claude', 'worktrees', 'wt');
  fs.mkdirSync(tree, { recursive: true });
  const windows = workbenches().length;
  const w = await openWindow({ name: `${name}-wt`, folder: tree });
  let z = null;
  try {
    const up = await until(() => ext(w, 'return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, `${name}: a window opens on the worktree ${path.relative(folder, tree)} of A's folder`, up)) return;
    z = await kit.conversation({ page: w.page, call: w.call, check, until, sleep, folder: tree, root }, `${name}-z`, STAND_IN);
    if (!check(!!z, `${name}: a Claude Code conversation opens in the worktree's window`, !!z)) return;
    await z.send('Say the single word READY');
    await until(() => logHas(z, 'READY'), 30000);
    await closeIn(w, z.id);
    const pidA = await pidOf({ call }), pidW = await pidOf(w);
    const both = (await listedBy(pidW, z.id)) && (await listedBy(pidA, z.id));
    await until(async () => { const e = await entries(); return Array.isArray(e) && !e.some((r) => r.sessions.includes(z.id)) ? true : null; }, 30000, 1000);
    check(!!both, `${name}: the worktree's conversation shows in the session lists of both A and the worktree's window`, both);
    const fronts = frontLines(tree).length;
    await call('vscode.commands.executeCommand("agentTower.findConversation"); return true;');
    await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => {});
    await within(page.keyboard.type(z.id.slice(0, 13)), 15000, "typing in window A's Find Conversation");
    await until(async () => (await within(page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((x) => x.offsetParent).length), 5000, "window A's Find Conversation")) === 1 || null, 10000);
    await within(page.keyboard.press('Enter'), 15000, "Enter in window A's Find Conversation");
    const there = await until(() => hasIn(w, z.id), 20000);
    check(!!there && !(await hasIn({ call }, z.id)),
      `${name}: Find Conversation in A opens a conversation of the worktree whose window is open in that window, not in A`, { A: await tabsIn({ call }), W: await tabsIn(w) });
    if (there) await settled(tree, fronts);
  } finally {
    /* Z's own close() goes through the worktree's window, so it comes before that window closes. */
    const { tidy, report } = tidier(check, `${name}: the worktree's window and its conversation's tabs close at the end of that case, each in its time`);
    if (z) await tidy("Z's tab in the worktree's window, and Claude Code's channels put back", async () => { await z.close(); return !(await hasIn(w, z.id)); }, 150000);
    if (z) await tidy("Z's tab in window A", () => closeIn({ call }, z.id), 90000);
    await tidy("the worktree's window", async () => { await w.close(); return w.page.isClosed(); }, 120000);
    report();
    await sleep(3000);
    check(workbenches().length === windows, `${name}: once the worktree's window has closed, no window opens on it again`, workbenches().map((p) => p.url().slice(-60)));
  }
}

module.exports = { run };
