// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-switch of test/vscode/chat/run.js: the way a user comes to Agent Tower from the extensions it replaces,
 * on a copy of the corpus of its own (test/vscode/lib/corpus.js) in a VS Code of its own with two windows, S-A on the
 * corpus folder and S-B on the same folder through a workspace file (lib/window.js openWindow()). The folder is trusted
 * in Claude Code's own record, as it is for a user who has worked in it:
 *
 *   1  install   Agent Plus, Claude Code Plus, Codex Plus and OpenCode Agent Plus at their last full release
 *                (lib/old-extensions.js full(); AGENT_TOWER_OLD_VERSIONS gives others), with the official Claude Code
 *                and Codex they depend on; no Agent Tower. Both windows open and are reloaded once, as after the Plus
 *                extensions patch the official ones, once Codex has built its state database from the corpus, as it
 *                has on the machine of a user who ran Codex before.
 *   2  old data  each writes its own: Agent Plus's session store, through its own module in S-A's extension host, gets
 *                a group with conversations in it, a pinned one and coloured ones (src/session-store.js of Agent Plus);
 *                Recently closed gets conversations opened in the official Claude Code and Codex panels and closed
 *                there, which Agent Plus's list records itself.
 *   3  tabs      a Claude Code and a Codex conversation stay open in the official panels; S-A is reloaded and they come
 *                back as tabs.
 *   4  Tower     Agent Tower is installed into the running VS Code from its .vsix, as Install from VSIX does, and its
 *                first start gathers the old extensions' data (~/.agent-tower/switchover.json).
 *   5  remove    the old extensions are uninstalled with the button of Agent Tower's notice, or, when that does not
 *                come, with workbench.extensions.uninstallExtension in old-extensions.js's order. A dialog over the
 *                window is answered first and what it said is kept: Agent Tower's question about the conversations
 *                open in the official panels with Move to Agent Tower, any other one with Escape.
 *   6  reload    both windows are reloaded.
 *   7  cache     with Codex Plus's copy of the work plan plugin in Codex's cache (put there by its release with the
 *                plugin, or by the step when that does not come within a minute), the copy goes once no codex program
 *                started before Agent Tower found its registration gone (src/engines/codex/plugin-strays.js
 *                dropOldCaches): after the reload of part 6, or else after one more of both windows.
 *
 * Part 2 also puts the model of one conversation as Claude Code Plus keeps it, and Agent Plus's entry for another, in
 * their storage folders of the profile; once Agent Tower has gathered they must be in the Claude engine's folder for
 * the machine, ~/.agent-tower/engines/claude, which the engine reads as it runs (src/switchover/gather.js
 * gatherChoices), and not in Agent Tower's storage folder of the profile.
 *
 * After each part the state is read and written to <out>/corpus-switch.json under that part's name: the extensions
 * installed and active, Agent Plus's list and its Recently closed, the official tabs, the switchover record, Agent Tower's
 * list. Checks are made only where a part could not be done, and for the model, the entry and the cache above; what
 * else came over is for corpus-closed-carry.
 *
 * run(t, { shells: true }) is the step corpus-switch-shells, the way of a user whose old extensions the marketplaces
 * updated to their newest releases, the shells that depend on Agent Tower and keep only their settings, after they had
 * written their data. On a copy of its own (home-switch-shells, <out>/corpus-switch-shells.json), parts 1 and 2 as
 * above, then:
 *   3  update    Agent Tower from its .vsix and the newest release of each old extension (latest(), from Open VSX, which
 *                has them all) installed with VS Code's command line, Agent Tower first as the newest releases depend
 *                on it; both windows reloaded. Passes when each is at its newest release and Agent Tower starts and
 *                gathers their data, and when the two windows then say once between them, in one notice, that they
 *                are installed beside Agent Tower, which replaces them, with its button to uninstall them: the window
 *                whose start gathers asks, and the other, kept off by the migration's lock, does not (which of the two
 *                that is depends on which starts first).
 *   4, 5, 6 as parts 5, 6 and 7 above, with the model, the entry and the cache checked as above: here the newest
 *   release of Codex Plus takes its copy's registration out of config.toml itself and leaves the cache. What came
 *   over is for corpus-closed-carry, run after it on these windows.
 *
 * run() resolves with { a, b, home, folder, old, close() } (old: what part 2 wrote, by agent), or null without a corpus.
 */
const fs = require('fs');
const path = require('path');
const corpusHome = require('../../lib/corpus');
const oldExt = require('./old-extensions');
const { CHAT } = require('./window');

const TOWER = 'xnervwang.agent-tower';
const REPO = path.join(__dirname, '..', '..', '..', '..');
const GROUP = 'Corpus group';
const COLORS = ['purple', 'green'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* The model part 2 gives each of the two conversations, which no corpus conversation has. */
const PLUS_MODEL = 'claude-sonnet-corpus-switch-plus';
const AP_MODEL = 'claude-haiku-corpus-switch-agent-plus';
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const writeJson = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d)); };

/* The session list of extension `extId` in window `page` (Agent Plus's and Agent Tower's draw the same rows):
   { sections: { <key>: [[source, id]] }, rows, labels, warnings } or null when it is not drawn; `warnings` the lines the
   list shows over its rows, as "<agent> did not list its conversations in time". */
async function listOf(page, extId) {
  for (const f of page.frames()) {
    const owner = [f.url(), f.parentFrame() ? f.parentFrame().url() : ''].join(' ');
    if (!owner.toLowerCase().includes(`extensionid=${extId}`)) continue;
    try {
      const got = await f.evaluate(() => {
        if (!document.querySelector('.sl-root')) return null;
        const sections = {};
        for (const s of document.querySelectorAll('.sl-section')) {
          sections[s.dataset.key] = [...s.querySelectorAll('.sl-row')].map((r) => { try { return JSON.parse(r.dataset.key); } catch (_) { return null; } }).filter(Boolean);
        }
        return { sections, rows: document.querySelectorAll('.sl-row').length, labels: [...document.querySelectorAll('.sl-section')].map((s) => [s.dataset.key, (s.querySelector('.sl-head-label') || {}).textContent || '']),
          warnings: [...document.querySelectorAll('.sl-note.sl-warn')].map((n) => n.textContent.trim()) };
      });
      if (got) return got;
    } catch (_) { /* not that frame */ }
  }
  return null;
}

/* Every tab of window `call`: { label, kind, view, uri }. */
const tabsOf = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((t) => {
    const i = t.input || {};
    const kind = i instanceof vscode.TabInputWebview ? 'webview' : i instanceof vscode.TabInputCustom ? 'custom' : i instanceof vscode.TabInputText ? 'text' : 'other';
    return { label: t.label, kind, view: i.viewType || '', uri: i.uri ? i.uri.toString() : '' };
  });`).catch((e) => [{ error: String(e.message) }]);

/* What a dialog over window \`page\` says, null when there is none. It is answered with its button `pick` matches when it
   has one, else closed with Escape. */
async function dialogAway(page, pick = null) {
  const box = page.locator('.monaco-dialog-box').first();
  if (!await box.isVisible().catch(() => false)) return null;
  const text = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  const button = pick ? box.locator('.monaco-button', { hasText: pick }).first() : null;
  if (button && await button.isVisible().catch(() => false)) { await button.click().catch(() => {}); return `${text} [answered: ${pick}]`; }
  await page.keyboard.press('Escape').catch(() => {});
  return `${text} [closed]`;
}
/* Agent Tower's question, once it is installed, about the conversations open in the official panels. */
const MOVE = /^Move to Agent Tower$/;

/* What VS Code has of each extension of `ids` in window `call`: { id: { version, active } | null }. */
const extsOf = (call, ids) => call(`const out = {};
    for (const id of arg) { const e = vscode.extensions.getExtension(id); out[id] = e ? { version: e.packageJSON.version, active: e.isActive } : null; }
    return out;`, ids).catch((e) => ({ error: String(e.message) }));

/* A notice of Agent Tower that offers to uninstall the extensions it replaces: its warning that they are installed
   beside it (src/old-extensions.js wording), or the notice that their data came over, which says it instead. */
const ASKS = /^Uninstall (Them|It)$/;
/* Agent Tower's notice once the uninstalls started by its button are done (src/old-extensions.js uninstall()): "<names>
   are uninstalled. Reload the window to finish.", or a warning that names those it could not uninstall. Not VS Code's
   "Extensions have been modified on disk. Please reload the window.", which comes with Reload Window too, in the window
   that did not uninstall them, as soon as the first of them is gone: taken for the end, it had both windows reloaded
   while the uninstalls went on, and Agent Plus, the last of them, stayed. */
const UNINSTALLED = /\b(?:is|are) uninstalled\. Reload the window to finish\.|could not be uninstalled/;
/* How long window S-A's notices are watched after the newest releases come, for that notice and for a second one. */
const WARN_WATCH_MS = 60000;
/* Every notice of window `call`'s notification center, where a toast goes once it hides: [{ text, buttons }]. */
async function centerOf(page, call) {
  await call('await vscode.commands.executeCommand("notifications.showList"); return true;').catch(() => {});
  await new Promise((r) => setTimeout(r, 1000));
  const got = await page.evaluate(() => [...document.querySelectorAll('.notifications-center .notification-list-item')].map((n) => ({
    text: (n.querySelector('.notification-list-item-message') || n).innerText.replace(/\s+/g, ' ').trim(),
    buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean),
  }))).catch(() => []);
  return got;
}
/* Clicks button `label` of the first notice that has it, a toast or one of the notification center; whether it did. */
async function pressAsk(page, call) {
  for (const center of [false, true]) {
    if (center) await call('await vscode.commands.executeCommand("notifications.showList"); return true;').catch(() => {});
    const button = page.locator('.notification-list-item .monaco-button', { hasText: ASKS }).first();
    if (await button.isVisible().catch(() => false)) { await button.click().catch(() => {}); return center ? 'notification center' : 'toast'; }
  }
  return '';
}
/* The notifications on window `page`: [{ text, buttons }]. */
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].map((n) => ({
  text: (n.querySelector('.notification-list-item-message') || n).innerText.replace(/\s+/g, ' ').trim(),
  buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean),
}))).catch(() => []);

/* t: run.js's corpus steps' fields (corpusT); `shells` for the step corpus-switch-shells (see the top of this file). */
async function run(t, { shells = false } = {}) {
  const { until, sleep, corpus, root } = t;
  const STEP = shells ? 'corpus-switch-shells' : 'corpus-switch';
  /* The checks and notes are written for corpus-switch and name the step they are made in. */
  const named = (what) => String(what).replace(/^corpus-switch:/, `${STEP}:`);
  const check = (ok, what, detail) => t.check(ok, named(what), detail);
  const note = (what) => t.note(named(what));
  if (!corpus) { note('corpus-switch: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return null; }
  const record = {};
  const keep = (part, what) => { record[part] = what; fs.writeFileSync(path.join(t.out, `${STEP}.json`), JSON.stringify(record, null, 2)); };

  /* 1. The old extensions, at their last full release. */
  const found = oldExt.full();
  note(`corpus-switch: old extensions from ${found.from}: ${Object.entries(found.versions).map(([i, v]) => `${i}@${v}`).join(', ')}`);
  keep('versions', found);
  const home = path.join(root, shells ? 'home-switch-shells' : 'home-switch');
  const c = corpusHome.install(t.corpusDir, home);
  note(`corpus-switch: ${corpusHome.said(t.corpusDir, c)}`);
  const folder = c.folders[0] || path.join(home, 'work', 'switch');
  fs.mkdirSync(folder, { recursive: true });
  /* The folder is one the user has worked in with Claude Code, so Claude Code's own record trusts it already; without
     that, its panel asks first in a dialog over the whole window. */
  require(path.join(REPO, 'src', 'engines', 'claude', 'trust.js')).trustFolder(folder, { env: { HOME: home } });
  const homes = corpusHome.envOf(home);
  const extra = { ...homes.set, OPENCODE_AGENT_PLUS_TEST_BACKEND: t.env.AGENT_TOWER_CHAT_TEST_BACKEND || '' };
  for (const k of homes.unset) extra[k] = undefined;
  const install = [...oldExt.IDS.filter((id) => found.versions[id]).map((id) => `${id}@${found.versions[id]}`)];
  const name = shells ? 'switch-shells' : 'switch';
  let a;
  try {
    a = await t.instance(name, { home, folder, extra, install, tower: false, settings: { 'claudeCode.preferredLocation': 'panel' } });
  } catch (e) {
    /* VS Code could not fetch them from the Visual Studio Marketplace: the same versions from Open VSX. */
    note(`corpus-switch: installing from the Visual Studio Marketplace failed (${String(e.message).slice(0, 300)}); trying Open VSX`);
    const files = [];
    for (const id of oldExt.IDS) if (found.versions[id]) files.push(await oldExt.fetchVsix(id, found.versions[id], path.join(root, 'old-vsix')));
    a = await t.instance(name, { home, folder, extra, install: [...oldExt.OFFICIAL, ...files], tower: false, settings: { 'claudeCode.preferredLocation': 'panel' } });
  }
  const listed = a.code(['--list-extensions', '--show-versions']).out;
  keep('installed', listed.split('\n'));
  check(oldExt.IDS.every((id) => new RegExp(`^${id.replace('.', '\\.')}@`, 'im').test(listed)) && oldExt.OFFICIAL.every((id) => listed.toLowerCase().includes(id)),
    'corpus-switch: the four old extensions and the official Claude Code and Codex are installed, without Agent Tower', listed);
  let b = null;
  try {
    b = await a.openWindow({ name: `${name}-b`, folder });
  } catch (e) { check(false, 'corpus-switch: a second window of that VS Code opens on the same folder', String(e.message)); }
  const ids = [...oldExt.IDS, ...oldExt.OFFICIAL];
  await until(async () => { const x = await extsOf(a.call, ids); return ids.every((id) => x[id] && x[id].active) ? x : null; }, 60000);
  keep('active-first', await extsOf(a.call, ids));
  /* The official Codex extension's codex, started as it became active, builds Codex's state database from the corpus's
     rollouts; a reload before it is done leaves the build marked running, and no codex program on this home lists
     anything for minutes after (corpus.js codexBuild). So the windows are reloaded once it is built, or once a while
     has gone by with no database begun, when there is no build to cut short. */
  const buildFrom = Date.now();
  const built = await until(async () => { const st = await corpusHome.codexBuild(home); return st === 'complete' || (!st && Date.now() - buildFrom > 20000) ? st || 'none' : null; }, 120000);
  keep('codex-build', { status: built || await corpusHome.codexBuild(home), ms: Date.now() - buildFrom });
  check(!!built, 'corpus-switch: Codex has built its state database from the corpus before the windows are reloaded', record['codex-build']);
  await Promise.all([a.reload(), b ? b.reload() : null].filter(Boolean).map((p) => p.catch(() => null)));
  const active = await until(async () => { const x = await extsOf(a.call, ids); return ids.every((id) => x[id] && x[id].active) ? x : null; }, 90000);
  keep('active', active || await extsOf(a.call, ids));
  check(!!active, 'corpus-switch: after a reload every old extension and both official ones are active in window S-A', active || record['active']);

  /* 2. Their data, written by themselves. */
  const claude = (shape) => corpusHome.idsOf(c.manifest, shape, 'claude');
  const codex = (shape) => corpusHome.idsOf(c.manifest, shape, 'codex');
  const pool = (agent) => [...new Set(['plain', 'compacted', 'prose-tool-tail', 'stop-hook-tail', 'mid-turn'].flatMap((s) => corpusHome.idsOf(c.manifest, s, agent)))];
  const cl = pool('claude'), cx = pool('codex');
  const old = {
    group: { name: GROUP, members: (claude('grouped').length ? claude('grouped') : cl.slice(0, 3)).map((id) => ['claude-code', id]).concat(cx.slice(0, 1).map((id) => ['codex', id])) },
    pinned: (claude('pinned').length ? claude('pinned') : cl.slice(3, 5)).map((id) => ['claude-code', id]),
    colored: (claude('colored').length ? claude('colored') : cl.slice(5, 7)).map((id, i) => [['claude-code', id], COLORS[i % COLORS.length]]),
    closed: { claude: cl.slice(7, 9), codex: cx.slice(1, 2) },
    open: { claude: cl.slice(9, 10), codex: cx.slice(2, 3) },
  };
  const wrote = await a.call(`const path = require("path"), fs = require("fs");
    const ap = vscode.extensions.getExtension("xnervwang.agent-plus");
    const st = require(path.join(ap.extensionPath, "src", "session-store.js"));
    const files = require(path.join(ap.extensionPath, "src", "files.js"));
    const folders = (vscode.workspace.workspaceFolders || []).map((f) => { try { return fs.realpathSync(f.uri.fsPath); } catch (_) { return f.uri.fsPath; } });
    const wf = vscode.workspace.workspaceFile && vscode.workspace.workspaceFile.scheme === "file" ? vscode.workspace.workspaceFile.fsPath : "";
    const project = st.projectOf(folders, wf);
    const store = st.createStore({ dir: path.join(files.sharedHome(), "session-list"), key: project.key, label: project.label });
    const g = (store.groups().find((x) => x.name === arg.group.name) || {}).id || store.newGroup(arg.group.name);
    store.setGroup(arg.group.members, g);
    store.pin(arg.pinned, true);
    for (const [k, color] of arg.colored) store.color([k], color);
    store.flush();
    const file = store.file;
    store.dispose();
    return { project, group: g, file };`, old).catch((e) => ({ error: String(e.message) }));
  keep('agent-plus-store', wrote);
  check(!!wrote && !wrote.error, 'corpus-switch: Agent Plus\'s own session store takes a group, a pin and colours in window S-A', wrote);
  /* Recently closed: opened in the official panels and closed there. */
  const openClaude = (id) => a.call('await vscode.commands.executeCommand("claude-vscode.editor.open", arg); return true;', id).catch((e) => String(e.message));
  const openCodex = (id) => a.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse("openai-codex://route/local/" + arg), "chatgpt.conversationEditor"); return true;', id).catch((e) => String(e.message));
  const closeTabs = (want) => a.call(`const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs);
    const hit = all.filter((t) => arg.some((id) => String(t.label || "").includes(id) || (t.input && t.input.uri && t.input.uri.toString().includes(id))));
    await vscode.window.tabGroups.close(hit); return hit.length;`, want).catch((e) => String(e.message));
  /* Agent Plus's list has to show them before it can see them close. */
  await a.call('await vscode.commands.executeCommand("workbench.view.extension.agentPlusSessions"); return true;').catch(() => {});
  const before = await until(() => listOf(a.page, 'xnervwang.agent-plus'), 60000);
  keep('agent-plus-list-before', before);
  const opened = [];
  for (const id of [...old.closed.claude, ...old.open.claude]) opened.push(['claude', id, await openClaude(id)]);
  for (const id of [...old.closed.codex, ...old.open.codex]) opened.push(['codex', id, await openCodex(id)]);
  await sleep(5000);
  keep('opened', { opened, tabs: await tabsOf(a.call) });
  /* A Codex tab names its conversation in its address; a Claude Code panel's tab names none, so its tabs are told by
     their order: the ones opened first are closed, the ones opened last stay. */
  const closedNow = await closeTabs(old.closed.codex);
  const byOrder = await a.call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputWebview && /claudeVSCodePanel/.test(t.input.viewType || ""));
    const n = Math.max(0, tabs.length - arg); await vscode.window.tabGroups.close(tabs.slice(0, n)); return n;`, old.open.claude.length).catch((e) => String(e.message));
  old.dialogs = [await dialogAway(a.page)].filter(Boolean);
  await sleep(4000);
  const apList = await until(async () => { const l = await listOf(a.page, 'xnervwang.agent-plus'); return l && (l.sections.closed || []).length ? l : null; }, 30000)
    || await listOf(a.page, 'xnervwang.agent-plus');
  old.agentPlusClosed = ((apList && apList.sections.closed) || []);
  keep('agent-plus-list', { closedNow, byOrder, list: apList, tabs: await tabsOf(a.call) });
  check(old.agentPlusClosed.length > 0, 'corpus-switch: Agent Plus\'s list has the conversations closed in the official panels under Recently closed', apList);
  /* The model Claude Code Plus kept for one conversation, and Agent Plus's entry for another. */
  const globalStorage = path.join(a.profile.user, 'User', 'globalStorage');
  const picked = { plus: cl[10] || '', ap: cl[11] || '' };
  if (picked.plus) writeJson(path.join(globalStorage, 'xnervwang.claude-code-plus', 'models', `${picked.plus}.json`), { v: 1, model: PLUS_MODEL, at: Date.now() });
  if (picked.ap) {
    const f = path.join(globalStorage, 'xnervwang.agent-plus', 'claude', 'claude-choices.json');
    writeJson(f, { ...(readJson(f) || {}), [picked.ap]: { model: AP_MODEL, at: Date.now() } });
  }
  keep('picked', picked);
  const codexHome = path.join(home, '.codex');
  const oldCache = path.join(codexHome, 'plugins', 'cache', 'codex-plus');
  const leftRecord = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', 'cache-left-codex-plus.json');
  if (!shells) await t.shot('corpus-switch-01-old', { on: a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-switch'],
    expect: 'Window S-A with the old extensions: Agent Plus\'s conversation list in the side bar with Recently closed, a group named Corpus group, a pinned row and coloured titles. Not: Agent Tower\'s list, an error.' });

  const recordFile = path.join(home, '.agent-tower', 'switchover.json');
  /* Codex Plus installs its copy into Codex's cache after it starts, not at once; when its install does not get
     there (two windows' app-servers starting at once can fail it), a copy of the same shape stands in, as what
     Agent Tower looks at is the folder and config.toml. */
  let cacheBefore = !!await until(() => (fs.existsSync(oldCache) ? true : null), 60000, 1000);
  if (!cacheBefore) {
    writeJson(path.join(oldCache, 'agent-work-plan', '1.0.0', '.codex-plugin', 'plugin.json'), { name: 'agent-work-plan', version: '1.0.0', hooks: './hooks/hooks.json' });
    cacheBefore = fs.existsSync(oldCache);
    note(`corpus-switch: Codex Plus put no copy of the work plan plugin in Codex's cache within a minute; a copy of the same shape stands in${cacheBefore ? '' : ' (it could not be written)'}`);
  }
  if (shells) {
    /* 3. The newest releases from the marketplaces, the shells, with Agent Tower first, which they depend on. */
    let newest;
    try { newest = await oldExt.latest({}); } catch (e) { check(false, 'corpus-switch: the marketplaces give the newest release of each old extension', String(e.message)); return null; }
    const later = oldExt.IDS.filter((id) => newest.versions[id] && oldExt.newer(newest.versions[id], found.versions[id]));
    check(later.length === oldExt.IDS.length, 'corpus-switch: the marketplaces have a release of each old extension newer than its last full one', newest.versions);
    const files = [];
    for (const id of oldExt.IDS) if (newest.versions[id]) files.push(await oldExt.fetchVsix(id, newest.versions[id], path.join(root, 'old-vsix')));
    const installs = [t.vsix, ...files].map((x) => { const r = a.code(['--install-extension', x, '--force']); return { file: path.basename(x), status: r.status, out: r.out.slice(-300) }; });
    keep('updated', { newest, installs, list: a.code(['--list-extensions', '--show-versions']).out.split('\n') });
    check(installs.every((x) => x.status === 0), 'corpus-switch: Agent Tower and the newest release of each old extension install with VS Code\'s command line', installs);
    await Promise.all([a.reload(), b ? b.reload() : null].filter(Boolean).map((x) => x.catch(() => null)));
    /* Every toast of both windows from now on, read each second while Agent Tower starts and gathers: one hides into
       the notification center after a while. */
    const wins = [['S-A', a], ['S-B', b]].filter(([, w]) => w);
    const seen = new Map();
    let most = 0, watching = true;
    const watcher = (async () => {
      while (watching) {
        let now = 0;
        for (const [label, w] of wins) {
          const asking = (await toasts(w.page)).filter((x) => x.buttons.some((l) => ASKS.test(l)));
          now += asking.length;
          for (const x of asking) if (!seen.has(`${label} ${x.text}`)) seen.set(`${label} ${x.text}`, { ...x, window: label });
          const d = await dialogAway(w.page, MOVE);
          if (d) old.dialogs.push(d);
        }
        most = Math.max(most, now);
        await sleep(1000);
      }
    })();
    const at = await until(async () => {
      const x = await extsOf(a.call, [TOWER, ...oldExt.IDS]);
      return x[TOWER] && x[TOWER].active && oldExt.IDS.every((id) => x[id] && x[id].version === newest.versions[id]) ? x : null;
    }, 90000) || await extsOf(a.call, [TOWER, ...oldExt.IDS]);
    const gathered = await until(() => { try { const d = JSON.parse(fs.readFileSync(recordFile, 'utf8')); return d.gathers && d.gathers.length ? d : null; } catch (_) { return null; } }, 180000, 1000);
    /* The watch goes on a while after the gather, for a second notice; then the notification center has every one. */
    await sleep(WARN_WATCH_MS);
    watching = false;
    await watcher;
    const center = [];
    for (const [label, w] of wins) for (const x of await centerOf(w.page, w.call)) center.push({ ...x, window: label });
    const asksIn = (x) => x.buttons.some((l) => ASKS.test(l));
    const asked = [...new Map([...seen.values(), ...center.filter(asksIn)].map((x) => [`${x.window} ${x.text}`, x])).values()];
    const inCenter = center.filter(asksIn).length;
    const asker = (wins.find(([label]) => asked.some((x) => x.window === label)) || wins[0])[1];
    keep('tower', { exts: at, switchover: gathered, asked, most, inCenter, center, toasts: await toasts(a.page) });
    check(!!(at[TOWER] && at[TOWER].active) && oldExt.IDS.every((id) => at[id] && at[id].version === newest.versions[id]),
      'corpus-switch: after a reload each old extension is at its newest release and Agent Tower runs beside them', at);
    check(!!gathered, 'corpus-switch: Agent Tower\'s first start gathers the old extensions\' data (~/.agent-tower/switchover.json has a gather)', gathered);
    check(asked.length === 1 && most <= 1 && inCenter <= 1,
      'corpus-switch: the two windows offer once between them, in one notice, to uninstall the old extensions (Uninstall Them), as a toast or in the notification center', { asked, most, inCenter });
    await t.shot('corpus-switch-shells-01-warned', { on: asker.page, features: ['corpus-switch-shells'],
      expect: 'The window that asks, after the old extensions were updated to their newest releases beside Agent Tower and the windows reloaded: one warning at the bottom right that they are installed beside Agent Tower, which replaces them, with Uninstall Them. Not: two such warnings, Agent Plus\'s conversation list in the side bar, an error.' });
  } else {
    /* 3. The official panels' tabs come back after a reload. */
    await a.reload().catch(() => null);
    const back = await until(async () => {
      const x = await tabsOf(a.call);
      const cc = x.filter((y) => /claude/i.test(y.view)).length, cd = x.filter((y) => y.view === 'chatgpt.conversationEditor' || /openai-codex:/.test(y.uri)).length;
      return cc >= old.open.claude.length && cd >= old.open.codex.length ? x : null;
    }, 60000);
    keep('restored-tabs', back || await tabsOf(a.call));
    check(!!back, 'corpus-switch: after a reload of S-A the Claude Code and Codex conversations left open come back as tabs of the official panels', back || record['restored-tabs']);

    /* 4. Agent Tower, installed into the running VS Code. */
    const inst = await a.call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return true;', t.vsix, 180000).catch((e) => String(e.message));
    const tower = await until(async () => { const x = await extsOf(a.call, [TOWER]); return x[TOWER] ? x : null; }, 60000);
    let activated = await until(() => a.call(`const e = vscode.extensions.getExtension("${TOWER}"); if (!e) return false; if (!e.isActive) await e.activate(); return e.isActive;`).catch(() => false), 60000);
    if (!activated) { await a.reload().catch(() => null); activated = await until(() => a.call(`const e = vscode.extensions.getExtension("${TOWER}"); return !!e && e.isActive;`).catch(() => false), 90000); }
    const gathered = await until(() => { try { const d = JSON.parse(fs.readFileSync(recordFile, 'utf8')); return d.gathers && d.gathers.length ? d : null; } catch (_) { return null; } }, 180000, 1000);
    keep('tower', { install: inst, tower, activated, switchover: gathered });
    check(!!activated, 'corpus-switch: Agent Tower installs into the running VS Code from its .vsix and starts', { inst, tower });
    check(!!gathered, 'corpus-switch: its first start gathers the old extensions\' data (~/.agent-tower/switchover.json has a gather)', gathered);
    await t.shot('corpus-switch-02-tower', { on: a.page, features: ['corpus-switch'],
      expect: 'Window S-A just after Agent Tower was installed beside the old extensions: a notice that their data came over, with Uninstall Them and Keep Them for Now, among the notices at the bottom right; over the window there may be Agent Tower\'s question about the conversations open in the official panels, "Move this tab to Agent Tower?" or "Move these tabs to Agent Tower?" with Cancel and Move to Agent Tower, which part 5 answers. Not: an error notice.' });
  }
  /* The model and the entry of part 2, in the Claude engine's folder for the machine once Agent Tower has gathered. */
  if (picked.plus && picked.ap) {
    const machineFile = path.join(home, '.agent-tower', 'engines', 'claude', 'claude-choices.json');
    const towerFile = path.join(globalStorage, TOWER, 'claude', 'claude-choices.json');
    const got = await until(() => { const d = readJson(machineFile); return d && d[picked.plus] && d[picked.ap] ? d : null; }, 60000, 1000);
    const inTower = readJson(towerFile) || {};
    const seen = { plus: got && got[picked.plus], ap: got && got[picked.ap], towerStorage: { plus: inTower[picked.plus] || null, ap: inTower[picked.ap] || null } };
    keep('engine-choices', seen);
    check(!!got && got[picked.plus].model === PLUS_MODEL && got[picked.ap].model === AP_MODEL,
      'corpus-switch: the model Claude Code Plus kept for a conversation and Agent Plus\'s entry for another are in the Claude engine\'s folder for the machine after the gather', seen);
    check(!seen.towerStorage.plus && !seen.towerStorage.ap, 'corpus-switch: and not in Agent Tower\'s storage folder of the profile', seen);
  } else note('corpus-switch: the corpus has too few Claude Code conversations to give two of them a model; that check is not made');

  /* 5 (corpus-switch-shells: 4). The old extensions go: with the notice's button when it is there. Agent Tower's
     question about the conversations open in the official panels is answered as it asks, Move to Agent Tower. */
  const dialog = await until(() => dialogAway(a.page, MOVE), 10000, 1000);
  if (dialog) old.dialogs.push(dialog);
  /* The notice may have hidden into the notification center by now; if so, its button is clicked there. It is in the
     window whose start gathered, S-A or S-B. Agent Tower says the uninstalls are over in a notice of that window
     (UNINSTALLED); when that does not come within 90 s of a click, the click did not take, and they are uninstalled
     with the command, as when there is no button, and the step waits for that itself. */
  const both = [['S-A', a], ['S-B', b]].filter(([, x]) => x);
  const doneNotice = async (wins, words) => {
    for (const [label, w] of wins) {
      const text = await w.page.locator('.notification-list-item').filter({ hasText: words }).first().innerText({ timeout: 1000 }).catch(() => null);
      if (text) return `${label}: ${text}`;
    }
    return null;
  };
  let clicked = '', from = null;
  for (const [label, w] of both) { const where = await pressAsk(w.page, w.call); if (where) { clicked = `${where} of ${label}`; from = [label, w]; break; } }
  let said = clicked ? await until(() => doneNotice([from], UNINSTALLED), 90000, 500) : null;
  if (clicked && !said) { note(`corpus-switch: Agent Tower's notice (${clicked}) did not say within 90 s that the old extensions are uninstalled; the uninstall command is used`); clicked = ''; }
  if (!clicked) {
    await a.call(`for (const id of arg) { try { await vscode.commands.executeCommand("workbench.extensions.uninstallExtension", id); } catch (_) { /* not installed */ } } return true;`,
      ['xnervwang.claude-code-plus', 'xnervwang.codex-plus', 'xnervwang.opencode-agent-plus', 'xnervwang.agent-plus'], 120000).catch(() => {});
    said = await until(() => doneNotice(both, /uninstalled|Reload Window/i), 60000, 1000);
  }
  keep('uninstalled', { clicked, said, dialogs: old.dialogs, list: a.code(['--list-extensions', '--show-versions']).out.split('\n') });

  /* 6 (corpus-switch-shells: 5). Both windows reloaded. */
  await Promise.all([a.reload(), b ? b.reload() : null].filter(Boolean).map((p) => p.catch(() => null)));
  const left = await until(async () => { const x = await extsOf(a.call, oldExt.IDS); return oldExt.IDS.every((id) => x[id] === null) ? x : null; }, 60000) || await extsOf(a.call, oldExt.IDS);
  check(oldExt.IDS.every((id) => left[id] === null), `corpus-switch: after the reload none of the old extensions is there${clicked ? ` (uninstalled with the button of Agent Tower\'s notice, from the ${clicked})` : ' (uninstalled through the uninstall command: no button of Agent Tower\'s notice to click, or a click that did not take)'}`, { left, said, dialogs: old.dialogs });
  const up = await until(() => a.call(`${CHAT} return !!(api && api.test);`).catch(() => false), 90000);
  await a.call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;').catch(() => {});
  const towerList = await until(() => listOf(a.page, TOWER), 60000);
  keep('after', { up, exts: await extsOf(a.call, [TOWER, ...ids]), tabs: await tabsOf(a.call), towerList, switchover: (() => { try { return JSON.parse(fs.readFileSync(recordFile, 'utf8')); } catch (_) { return null; } })() });
  check(!!up && !!towerList, 'corpus-switch: after the reload Agent Tower runs alone in S-A and its conversation list is drawn', { up, towerList: !!towerList });
  if (towerList) {
    const by = {};
    for (const [k, list] of Object.entries(towerList.sections)) if (k !== 'closed') for (const [src] of list) by[src] = (by[src] || 0) + 1;
    note(`corpus-switch: Agent Tower's list in S-A after the switch has ${JSON.stringify(by)} rows by source; the corpus has ${JSON.stringify(corpusHome.listedIn(c, folder))} in that folder`);
  }
  if (shells) await t.shot('corpus-switch-shells-02-after', { on: a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-switch-shells'],
    expect: 'Window S-A after the newest releases of the old extensions were uninstalled from Agent Tower\'s warning and the window reloaded: Agent Tower\'s conversation list in the side bar. Not: Agent Plus\'s list, a warning about the old extensions, an error.' });
  else await t.shot('corpus-switch-03-after', { on: a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-switch'],
    expect: 'Window S-A after the old extensions were uninstalled and the window reloaded: Agent Tower\'s conversation list in the side bar. Not: Agent Plus\'s list, an error.' });

  /* 7 (corpus-switch-shells: 6). Codex Plus's copy in Codex's cache: a window's pass may have taken it already, once
     the uninstall changed config.toml and the reload above started every codex program anew; else it is noted, and
     goes after one more. */
  if (cacheBefore) {
    const first = await until(() => (!fs.existsSync(oldCache) ? 'gone' : fs.existsSync(leftRecord) ? 'noted' : null), 90000, 1000);
    const at = Number((readJson(leftRecord) || {}).at) || 0;
    let gone = first === 'gone';
    if (first === 'noted') {
      await Promise.all([a.reload(), b ? b.reload() : null].filter(Boolean).map((p) => p.catch(() => null)));
      await until(() => a.call(`${CHAT} return !!(api && api.test);`).catch(() => false), 90000);
      gone = !!await until(() => (!fs.existsSync(oldCache) ? true : null), 30000, 1000);
      /* A codex program of the window before the reload can still be ending when the window's first pass looks; a
         change to config.toml has the window look again at once, rather than at its next ten-minute tick. */
      if (!gone) {
        try { fs.appendFileSync(path.join(codexHome, 'config.toml'), '\n'); } catch (_) { /* no config.toml */ }
        gone = !!await until(() => (!fs.existsSync(oldCache) ? true : null), 60000, 1000);
      }
    }
    const starts = await require(path.join(REPO, 'src', 'engines', 'codex', 'codex-starts.js')).codexStarts();
    const older = Array.isArray(starts) && at ? starts.filter((ms) => !(ms > at)).length : null;
    const cache = { first, at, gone, starts, older, left: fs.existsSync(leftRecord) };
    keep('codex-cache', cache);
    check(!!first, 'corpus-switch: once Codex Plus is gone, Agent Tower notes when it first found its copy in Codex\'s cache with nothing in config.toml naming it, or has removed the copy already', cache);
    check(gone || (older !== null && older > 0), `corpus-switch: ${first === 'gone' ? 'the copy is gone from Codex\'s cache after the switch' : `after another reload the copy is gone from Codex's cache${gone ? '' : ', or a codex program started before that time still runs'}`}`, cache);
    if (!gone) note(`corpus-switch: Codex Plus's copy stays in Codex's cache: ${older === null ? 'the starts of the codex programs could not be told' : `${older} codex program(s) started before ${new Date(at).toISOString()} still run`}`);
  } else check(false, 'corpus-switch: Codex\'s cache holds a copy of Codex Plus\'s work plan plugin to look at', { oldCache });

  const ext = (w) => Object.assign(w, { ext: (body, arg, ms) => w.call(`${CHAT} ${body}`, arg, ms) });
  return { a, b: b ? ext(b) : null, home, folder, old, record, listOf,
    close: async () => { if (b) await b.close().catch(() => {}); await a.close().catch(() => {}); } };
}

module.exports = { run, listOf, tabsOf, UUID, UNINSTALLED };
