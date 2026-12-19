// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Steps window-route and window-route-host of test/vscode/chat/run.js: a Claude Code conversation of another project,
 * opened from a window that does not show it, opens in the window of its project (src/views.js openAnywhere), with the
 * conversation host off (window-route) and on (window-route-host, a user's default).
 *
 *   A   the run's window, on its folder, with conversation Y open in a tab
 *   B   a second window of the same VS Code on another folder, where conversation X was started
 *
 * From A, with X in no tab of A, a link to X under Claude Code Plus's id is clicked on Y's page:
 *   shown        X open in B: B brings it to the front
 *   project      B open, X in no tab (with the host on, X working in the host): X opens in B, and A's status bar says
 *                "Opened in <B's project>"
 *   none         B closed: A shows the notification naming X's project, X does not open; Open Here opens it in A, and
 *                Open Its Folder in a New Window opens a window on B's folder that opens it
 * Each time B or the new window comes to the front, no second VS Code starts: the command line that brings it forward is
 * given the run's user data folder (src/window-open.js bringToFront).
 * window-route also opens, from A's Find Conversation, a conversation of a worktree of A's folder (.claude/worktrees/wt)
 * whose own window is open: it opens in that window (src/session-list.js opening).
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const kit = require('./t7-bg-kit');
const { CHAT } = require('./window');
const { WAIT } = require('../helper/stand-in-turns/corpus-wait');

const STAND_IN = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };

/* t: { page, call, check, shot, until, sleep, openWindow, reload, browser, folder, root, exe, user, host } */
async function run(t) {
  const { page, call, check, shot, until, sleep, openWindow, folder, root, exe } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const name = t.host ? 'window-route-host' : 'window-route';
  const text = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); return require(require("path").join(e.extensionPath, "src", "open-route-text.js"));`)
    .catch(() => null);
  const textOf = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const r = require(require("path").join(e.extensionPath, "src", "open-route-text.js"));
    return { noWindow: r.noWindow("\\u0001", "\\u0002"), openedIn: r.openedIn("\\u0002") };`).catch(() => null);
  if (!check(!!text && !!textOf, `${name}: Agent Tower's words for opening a conversation of another project can be read`, text)) return;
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
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')].map((d) => ({
    text: d.innerText.replace(/\s+/g, ' ').trim(), buttons: [...d.querySelectorAll('.monaco-button')].map((x) => x.innerText.trim()).filter(Boolean) }))).catch(() => []);
  const statusBar = () => page.evaluate(() => { const s = document.querySelector('.part.statusbar'); return s ? s.innerText.replace(/\s+/g, ' ') : ''; }).catch(() => '');
  const clickOnY = (href) => y.f.evaluate((h) => {
    const el = document.createElement('a');
    el.href = h; el.textContent = 'route link';
    (document.getElementById('log') || document.body).appendChild(el);
    el.click(); el.remove();
    return true;
  }, href).catch((e) => String(e.message));
  /* Claude Code's window entries (<plan dir>/windows), as A's Agent Tower reads them: each window's folders and the
     conversations it shows. */
  const entries = () => call(`const fs = require("fs"), path = require("path");
    const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const es = require(path.join(e.extensionPath, "chat", "src", "host", "engine-source.js"));
    const d = path.join(es.planDirFor(es.AGENTS.find((q) => q.engine === "claude")), "windows");
    try { return fs.readdirSync(d).map((n) => { try { const v = JSON.parse(fs.readFileSync(path.join(d, n), "utf8")); return { pid: v.pid, at: v.at, folders: v.folders || [], sessions: v.sessions || [] }; } catch (_) { return {}; } }); } catch (_) { return []; }`).catch(() => []);
  const shownNowhere = (id) => until(async () => { const e = await entries(); return Array.isArray(e) && !e.some((r) => r.sessions.includes(id) && Date.now() - r.at < 120000) ? true : null; }, 30000, 1000);
  /* Whether the session list of window `pid` lists conversation `id`, from the shared folder. */
  const listedBy = (pid, id) => until(() => call(`const fs = require("fs"), path = require("path"), os = require("os");
    const home = process.env.AGENT_WORK_PLAN_HOME || path.join(os.homedir(), ".agent-work-plan");
    try { const v = JSON.parse(fs.readFileSync(path.join(home, "session-list", "windows", arg.pid + ".json"), "utf8")); return v.keys.some((k) => k[1] === arg.id) ? v.label : null; } catch (_) { return null; }`, { pid, id }).catch(() => null), 120000, 2000);
  /* The VS Code main processes running now: a command line that brought a window forward without the run's user data
     folder would start another one, with the default folder. */
  const mains = () => {
    try {
      if (process.platform === 'win32') {
        return execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch \'--type=\' -and $_.Name -match \'^Code\' } | ForEach-Object { $_.ProcessId }"', { encoding: 'utf8' })
          .split(/\s+/).filter(Boolean).length;
      }
      const exeName = path.basename(exe);
      return execSync('ps -eo pid,args', { encoding: 'utf8' }).split('\n').filter((l) => l.includes(exeName) && !/--type=/.test(l) && !/ --open-url | ps -eo/.test(l)).length;
    } catch (_) { return -1; }
  };
  const pidOf = (w) => w.call('return process.pid;').catch(() => 0);
  const front = async (label, before) => {
    await sleep(4000);
    const after = mains();
    check(before < 0 || after <= before, `${name}: bringing ${label} to the front starts no second VS Code (the command line is given the run's user data folder)`, { before, after });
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
    await until(() => y.f.evaluate(() => /READY/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
    b = await openWindow({ name: `${name}-b`, folder: folderB });
    const up = await until(() => ext(b, 'return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, `${name}: window B opens on another folder with Agent Tower in it`, up)) return;
    const pidB = await pidOf(b);
    x = await kit.conversation({ page: b.page, call: b.call, check, until, sleep, folder: folderB, root }, `${name}-x`, STAND_IN);
    if (!check(!!x, `${name}: a Claude Code conversation opens in window B`, !!x)) return;
    await x.send('Say the single word READY');
    await until(() => x.f.evaluate(() => /READY/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
    const href = `vscode://xnervwang.claude-code-plus/open?session=${x.id}`;
    const title = await until(() => b.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)?.label || null;', x.id).catch(() => null), 15000);
    await sleep(2000);

    // Shown in B.
    await clearToasts();
    let before = mains();
    await clickOnY(href);
    const shownB = await until(async () => (await tabsIn(b)).some((e) => e.id === x.id && e.active) || null, 15000);
    check(!!shownB && !(await hasIn(a, x.id)), `${name}: a link to a conversation another window shows brings it to the front there, not here`, { A: await tabsIn(a), B: await tabsIn(b) });
    await front('window B', before);

    // B open, X in no tab: B's session list lists it.
    if (t.host) {
      await x.send('[turn:corpus-wait] work on the folder');
      await until(() => x.f.evaluate((w) => document.getElementById('log').textContent.includes(w), WAIT.opening).catch(() => false), 30000);
    }
    await closeIn(b, x.id);
    const label = await listedBy(pidB, x.id);
    check(!!label && !!(await shownNowhere(x.id)), `${name}: with its tab closed, B's session list lists X and no window shows it`, label);
    await clearToasts();
    before = mains();
    await clickOnY(href);
    const inB = await until(() => hasIn(b, x.id), 20000);
    const said = await until(async () => ((await statusBar()).includes(fill(textOf.openedIn, '', label)) ? statusBar() : null), 5000, 200);
    check(!!inB && !(await hasIn(a, x.id)), `${name}: a link to a conversation of another project whose window is open opens it in that window, not here`, { A: await tabsIn(a), B: await tabsIn(b) });
    check(!!said, `${name}: window A's status bar says where it opened: "${fill(textOf.openedIn, '', label)}"`, await statusBar());
    if (said) {
      const look = { part: '.part.statusbar', settle: 0, features: ['open-in-its-window'],
        expect: `Window A's status bar with the words "${fill(textOf.openedIn, '', label)}" at its left, among its other items, none of them cut off.` };
      if (t.host) await shot('window-route-host-1-opened-in', look); else await shot('window-route-1-opened-in', look);
    }
    check((await toasts()).length === 0, `${name}: and no notification shows in window A`, await toasts());
    await front('window B', before);

    // No window of X's project.
    await closeIn(b, x.id);
    await sleep(1000);
    await b.close().catch(() => {});
    b = null;
    await until(async () => { const e = await entries(); return Array.isArray(e) && e.every((r) => r.pid !== pidB) ? true : null; }, 30000, 1000);
    await clearToasts();
    const want = fill(textOf.noWindow, title || x.id, path.basename(folderB));
    const toast = async () => (await toasts()).find((q) => q.text.includes(want)) || null;
    await clickOnY(href);
    const got = await until(toast, 20000);
    check(!!got && got.buttons.join('|') === [text.OPEN_HERE, text.OPEN_NEW].join('|') && !(await hasIn(a, x.id)),
      `${name}: with no window of its project open, window A says which project it belongs to and offers ${text.OPEN_HERE} and ${text.OPEN_NEW}, opening nothing`, got || await toasts());
    if (got) {
      const look = { part: '.notifications-toasts', features: ['open-in-its-window'],
        expect: `A notification at the bottom right of window A: "${want}", with the buttons "${text.OPEN_HERE}" and "${text.OPEN_NEW}" under it, both whole and readable; no tab of the conversation opened.` };
      if (t.host) await shot('window-route-host-2-no-window', look); else await shot('window-route-2-no-window', look);
    }
    await page.locator('.notifications-toasts .notification-toast .monaco-button', { hasText: text.OPEN_HERE }).first().click().catch(() => {});
    check(!!await until(() => hasIn(a, x.id), 20000), `${name}: ${text.OPEN_HERE} opens it in window A`, await tabsIn(a));
    await closeIn(a, x.id);
    await shownNowhere(x.id);
    await clearToasts();
    await clickOnY(href);
    await until(toast, 20000);
    const had = new Set(t.browser.contexts().flatMap((c) => c.pages()));
    await page.locator('.notifications-toasts .notification-toast .monaco-button', { hasText: text.OPEN_NEW }).first().click().catch(() => {});
    fresh = await until(() => t.browser.contexts().flatMap((c) => c.pages()).find((p) => !had.has(p) && !p.isClosed() && /workbench\.html/.test(p.url())), 60000);
    const opened = fresh ? await until(async () => { const e = await entries(); return (e || []).find((r) => r.folders.some((f) => path.resolve(f) === path.resolve(folderB)) && r.sessions.includes(x.id)) || null; }, 180000, 2000) : null;
    check(!!fresh && !!opened && !(await hasIn(a, x.id)), `${name}: ${text.OPEN_NEW} opens a window on its folder, which opens the conversation`, { window: !!fresh, entry: opened });
    if (fresh) { await fresh.close({ runBeforeUnload: true }).catch(() => {}); await until(() => fresh.isClosed(), 20000); fresh = null; }

    if (!t.host) await worktree(t, { name, entries, tabsIn, hasIn, closeIn, listedBy, pidOf, ext });
  } catch (e) {
    check(false, `${name}: the step ran to its end`, String((e && e.stack) || e).slice(0, 1500));
  } finally {
    if (x) { try { x.open(WAIT.gate, 'go'); } catch (_) { /* gone */ } }
    if (fresh) await fresh.close().catch(() => {});
    if (b) await b.close().catch(() => {});
    if (x) await closeIn(a, x.id);
    if (y) await y.close().catch(() => {});
    if (t.host) await setting('agentTower.chat.runInBackground', false).catch(() => {});
  }
}

/* A conversation of a worktree of A's folder, .claude/worktrees/wt, which A's session list lists too, opened from A's
   Find Conversation while a window on that worktree is open: it opens there. */
async function worktree(t, { name, entries, tabsIn, hasIn, closeIn, listedBy, pidOf, ext }) {
  const { page, call, check, until, sleep, openWindow, folder, root } = t;
  const tree = path.join(folder, '.claude', 'worktrees', 'wt');
  fs.mkdirSync(tree, { recursive: true });
  const w = await openWindow({ name: `${name}-wt`, folder: tree });
  let z = null;
  try {
    const up = await until(() => ext(w, 'return !!(api && api.test);').catch(() => false), 60000);
    if (!check(!!up, `${name}: a window opens on the worktree ${path.relative(folder, tree)} of A's folder`, up)) return;
    z = await kit.conversation({ page: w.page, call: w.call, check, until, sleep, folder: tree, root }, `${name}-z`, STAND_IN);
    if (!check(!!z, `${name}: a Claude Code conversation opens in the worktree's window`, !!z)) return;
    await z.send('Say the single word READY');
    await until(() => z.f.evaluate(() => /READY/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
    await closeIn(w, z.id);
    const pidA = await pidOf({ call }), pidW = await pidOf(w);
    const both = (await listedBy(pidW, z.id)) && (await listedBy(pidA, z.id));
    await until(async () => { const e = await entries(); return Array.isArray(e) && !e.some((r) => r.sessions.includes(z.id)) ? true : null; }, 30000, 1000);
    check(!!both, `${name}: the session lists of A and of the worktree's window both list the worktree's conversation`, both);
    await call('vscode.commands.executeCommand("agentTower.findConversation"); return true;');
    await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => {});
    await page.keyboard.type(z.id.slice(0, 13));
    await until(async () => (await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((x) => x.offsetParent).length)) === 1 || null, 10000);
    await page.keyboard.press('Enter');
    const there = await until(() => hasIn(w, z.id), 20000);
    check(!!there && !(await hasIn({ call }, z.id)),
      `${name}: Find Conversation in A opens a conversation of the worktree whose window is open in that window, not in A`, { A: await tabsIn({ call }), W: await tabsIn(w) });
  } finally {
    if (z) await closeIn(w, z.id);
    if (z) await closeIn({ call }, z.id);
    await w.close().catch(() => {});
    if (z) await z.close().catch(() => {});
  }
}

module.exports = { run };
