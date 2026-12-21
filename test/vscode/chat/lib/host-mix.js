// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Installs a newer build of Agent Tower (the same version number or a higher one) over a release whose conversation
 * host has work going, for test/vscode/chat/run.js (step host-mix) on the fake backend, the stand-in claude program and
 * the stand-in Codex app-server. A window of its own, with agentTower.chat.runInBackground on, has the released package
 * (oldPackage()). Its host runs three Claude Code conversations (one still running a command, one waiting for a
 * permission, one idle), an OpenCode conversation waiting for a permission, and an idle OpenCode and an idle Codex
 * conversation.
 *
 * The package under test is installed over it with --force, in the same extensions and user data folders, and the
 * window is only reloaded. Every chat tab then opens its page with its history, loading the installed package's
 * own files (judged by each file's size in the page's resource timing and what the webview's cache holds for its
 * address) at addresses that carry this install's stamp (src/page-mark.js); the older host goes on with the
 * conversations' work while a window has claimed the host for the new build (run/<host>/build.json,
 * src/agent-host/handoff.js), and the idle Claude Code, Codex and OpenCode conversations each answer a message through
 * the older host. Putting the released package back the same way leaves every page whole. Installing the package under
 * test once more, at the same version, makes each page load its files at addresses that differ from the first install's
 * and carry the new install's stamp.
 *
 * The released package is AGENT_TOWER_OLD_VSIX when that names a file, else Agent Tower OLD_VERSION (a release whose
 * host keeps its work going after a newer build claims it), downloaded into the run's folder (oldPackage()).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const OLD_VERSION = '1.1.0';
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const ASKS = 'Hello there, please fix the failing test';
const EDITOR = '#workbench\\.parts\\.editor';
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';

/* The released package: AGENT_TOWER_OLD_VSIX, or OLD_VERSION downloaded into `dir` once, from the Visual Studio
   Marketplace, which keeps every release, or else from Open VSX, which keeps only the latest few. */
async function oldPackage(dir) {
  const given = process.env.AGENT_TOWER_OLD_VSIX;
  if (given && fs.existsSync(given)) return given;
  const version = process.env.AGENT_TOWER_OLD_VERSION || OLD_VERSION;
  const file = path.join(dir, `agent-tower-${version}.vsix`);
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const urls = [
    `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/xnervwang/vsextensions/agent-tower/${version}/vspackage`,
    `https://open-vsx.org/api/xnervwang/agent-tower/${version}/file/xnervwang.agent-tower-${version}.vsix`,
  ];
  const failed = [];
  let body = null;
  for (const url of urls) {
    const r = await fetch(url, { redirect: 'follow' }).catch((e) => ({ ok: false, status: e.message }));
    const b = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    if (b && b.subarray(0, 2).toString() === 'PK') { body = b; break; }
    failed.push(`${url}: ${b ? 'not a .vsix' : `HTTP ${r.status}`}`);
  }
  if (!body) throw new Error(`downloading Agent Tower ${version}: ${failed.join('; ')}`);
  fs.writeFileSync(`${file}.part`, body);
  fs.renameSync(`${file}.part`, file);
  return file;
}

/* The build id in the path a host process runs from: src/agent-host/install.js names each copy of the host after its
   build. */
const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* In a chat page: reads its state and, for each script and style sheet it loaded, the address, the body size its
   resource timing gives, and what the webview's caches hold for that address (the SHA-256 of the body). */
async function loaded() {
  const urls = [...document.querySelectorAll('script[src]')].map((s) => s.src).concat([...document.querySelectorAll('link[rel="stylesheet"][href]')].map((l) => l.href));
  const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
  let names = [];
  try { names = await caches.keys(); } catch (_) { names = []; }
  const files = [];
  for (const u of urls) {
    const t = performance.getEntriesByName(u)[0];
    const x = { u, decoded: t ? t.decodedBodySize : -1, cached: [] };
    for (const n of names) {
      try { const r = await (await caches.open(n)).match(u); if (r) x.cached.push(await hex(await r.arrayBuffer())); } catch (_) { /* not readable */ }
    }
    files.push(x);
  }
  const log = document.getElementById('log');
  return { status: document.body.dataset.status || '', agent: document.body.dataset.agent || '', input: !!document.getElementById('input'),
    rows: log ? log.children.length : -1, text: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 400), files };
}

/* In a chat page, for frame.evaluate(idleCount, text): how many times `text` is in the page once it is idle, -1 while it
   is not. The page skips drawing the log's rows out of sight (chat.css content-visibility: auto), and a skipped row has
   no innerText, so each row is drawn while the page is read and then gets its own content-visibility back: a reply that
   scrolled out of sight is counted as one in sight is. */
function idleCount(text) {
  if (document.body.dataset.status !== 'idle') return -1;
  const log = document.getElementById('log');
  const kept = log ? [...log.children].map((r) => [r, r.style.contentVisibility]) : [];
  for (const [r] of kept) r.style.contentVisibility = 'visible';
  const all = document.body.innerText || '';
  for (const [r, v] of kept) r.style.contentVisibility = v;
  return all.split(text).length - 1;
}

/* The addresses each page loaded its files from after the two installs of the package under test, into
   <out>/host-mix-addresses.json. */
function report(out, data) {
  try { fs.writeFileSync(path.join(out, 'host-mix-addresses.json'), JSON.stringify(data, null, 2)); } catch (_) { /* not kept */ }
}

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, vsix, code, env, out } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const { buildOrder } = require(path.join(ROOT, 'src', 'build-order.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  /* No host of an earlier step on this home, nor a build.json in d.run, the record of the build an earlier window asked
     the host to run. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }

  let older = '';
  try { older = await oldPackage(path.join(t.root, 'old-package')); } catch (e) { check(false, `host-mix: the released package ${OLD_VERSION} is available`, e.message); return; }
  const exts = path.join(t.root, 'exts-hm');
  const user = path.join(t.root, 'user-hm');
  const codexLog = path.join(t.root, 'host-mix-codex.jsonl');
  const w = await t.second({ 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_LOG: codexLog } }] }, 'hm', { vsix: older });
  /* The folder of the installed Agent Tower, as VS Code's extensions.json names it now. When the released
     package is of another version than the package under test, both folders are there until VS Code clears the one it
     lists in .obsolete; without extensions.json, the most recently changed folder not listed in .obsolete. */
  const installed = () => {
    try {
      const list = JSON.parse(fs.readFileSync(path.join(exts, 'extensions.json'), 'utf8'));
      const e = (Array.isArray(list) ? list : []).find((x) => x && x.identifier && String(x.identifier.id).toLowerCase() === 'xnervwang.agent-tower');
      const rel = e && (e.relativeLocation || (e.location && path.basename(e.location.path || e.location.fsPath || '')));
      if (rel && fs.existsSync(path.join(exts, rel))) return path.join(exts, rel);
    } catch (_) { /* no list yet: by the folders */ }
    let gone = {};
    try { gone = JSON.parse(fs.readFileSync(path.join(exts, '.obsolete'), 'utf8')) || {}; } catch (_) { gone = {}; }
    return fs.readdirSync(exts).filter((n) => /^xnervwang\.agent-tower-/.test(n) && !gone[n]).map((n) => path.join(exts, n))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || '';
  };
  const install = (pkg) => t.code(['--install-extension', pkg, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], t.env);
  /* Reloads the window and waits for its chat tabs to settle: the dropped ones opened again and the restored ones
     named after their titles (api.test.startTabs; the released package has no such call, and is taken as settled once
     api.test is there). Naming a restored tab opens a tab under its title before it closes the old one
     (chat/src/host/restored-names.js), so a read in between finds that conversation's tab twice, and a page opened
     from the old tab goes when the old tab is closed. */
  const reloaded = async () => {
    await w.reload();
    await until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000);
    return w.ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
  };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  /* The ids a conversation's tab can be under. A Codex tab opened before its first message keeps the id it opened with
     in its resource after that message starts the conversation, which the extension takes as the new id
     (chat/src/host/chat-editor.js, heirs in agenttower-source.js): a restored tab is put under the new id only when it
     is replaced (chat/src/host/restored-front.js). */
  const under = new Map();
  const namesOf = (id) => under.get(id) || [id];
  /* The tab of `id` in front, and its page once its message box is there. */
  const front = async (id, ms = 30000) => {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]));
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, namesOf(id)).catch(() => {});
    return t.frameWith(w.page, '#input', ms, id);
  };
  /* Types `words` into the page of `id` once its box accepts input, and sends them. */
  const say = async (id, words) => {
    for (let n = 0; n < 2; n++) {
      const f = await front(id);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return !!i && !i.disabled && !i.readOnly || null; }).catch(() => null), 20000) : null;
      if (!ready) continue;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { await sleep(1000); }
    }
    return null;
  };
  const answered = (id, text, times = 1, ms = 60000) => until(async () => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    const n = f ? await f.evaluate(idleCount, text).catch(() => -1) : -1;
    return n >= times ? n : null;
  }, ms);
  const fileOf = (dir, u) => {
    let p = '';
    try { p = decodeURIComponent(new URL(u).pathname); } catch (_) { p = ''; }
    const at = p.indexOf('/xnervwang.agent-tower-');
    const rel = at >= 0 ? p.slice(p.indexOf('/', at + 1) + 1) : '';
    try { const b = fs.readFileSync(path.join(dir, ...rel.split('/'))); return { size: b.length, h: crypto.createHash('sha256').update(b).digest('hex') }; } catch (_) { return null; }
  };
  /* Checks every tab's page after a swap: it opens with its history and loads the installed package's own files, and,
     when `marked`, requests them at addresses with this install's stamp. */
  const pagesWhole = async (label, ids, marked) => {
    const dir = installed();
    const urls = {};
    const stamp = String(buildOrder(dir).installed || '');
    const open = (await tabs()) || [];
    const count = (id) => open.filter((x) => namesOf(id).includes(x)).length;
    check(ids.every((id) => count(id) === 1), `host-mix: ${label}, every conversation's tab is there, once`, { ids: ids.map(namesOf), open });
    for (const id of ids) {
      const f = await front(id);
      const s = f ? await f.evaluate(loaded).catch((e) => ({ error: String(e) })) : null;
      const files = s && Array.isArray(s.files) ? s.files : [];
      for (const x of files) {
        x.disk = fileOf(dir, x.u);
        x.own = !!x.disk && (x.decoded <= 0 || x.decoded === x.disk.size) && x.cached.every((h) => h === x.disk.h);
        x.marked = decodeURIComponent(x.u).includes(`b=${stamp}`);
      }
      urls[id] = files.map((x) => x.u);
      check(!!f && !!s && s.input && s.rows > 0, `host-mix: ${label}, the page of ${id} is drawn with its history`, s && { rows: s.rows, status: s.status, text: s.text, error: s.error });
      check(files.length > 0 && files.every((x) => x.own), `host-mix: ${label}, every script and style sheet the page of ${id} loaded comes from the installed package`,
        files.filter((x) => !x.own).map((x) => ({ u: x.u, decoded: x.decoded, disk: x.disk && x.disk.size })));
      if (marked) check(!!stamp && files.length > 0 && files.every((x) => x.marked), `host-mix: ${label}, the page of ${id} requests its files at addresses with this install's stamp`, { stamp, urls: files.map((x) => x.u) });
    }
    return { stamp, urls };
  };
  const opened = [];
  try {
    // M1. In the released package's host: a command running, a permission waiting, idle conversations of each agent.
    check(await w.ext('return api.test.usesHost();') === true, 'host-mix: the window of the released package runs its conversations in the conversation host');
    const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
    const hold = path.join(t.root, 'host-mix-release');
    const busy = await common.open(tOf, 'hm');
    if (busy) { opened.push(busy); await busy.send(`[turn:host-mix] hold ${hold}`); }
    check(!!busy && !!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null), 30000)),
      'host-mix: in the released host a Claude Code conversation is still running a command');
    const ask = await common.open(tOf, 'hm');
    if (ask) { opened.push(ask); await ask.send('[turn:host-mix] ask'); }
    check(!!ask && !!(await until(() => ask.f.$(ALLOW), 30000)), 'host-mix: another waits for a permission');
    const idle = await common.open(tOf, 'hm');
    if (idle) { opened.push(idle); await idle.send('Say the single word idlebefore'); }
    check(!!idle && !!(await idle.ended('idlebefore')), 'host-mix: a third answers and is idle');
    const fresh = async (command) => {
      const known = (await tabs()) || [];
      await w.call(`await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand(${JSON.stringify(command)});`).catch(() => {});
      return until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    };
    const ocWait = await fresh('agentTower.chat.newConversation');
    const fw = ocWait ? await say(ocWait, ASKS) : null;
    check(!!fw && !!(await until(() => fw.$(ALLOW), 30000)), 'host-mix: an OpenCode conversation waits for a permission');
    const oc = await fresh('agentTower.chat.newConversation');
    check(!!oc && !!(await say(oc, 'Say: before the swap')) && !!(await answered(oc, 'before the swap', 2)), 'host-mix: another OpenCode conversation answers and is idle');
    const cxStart = await fresh('agentTower.chat.newCodexConversation');
    const fc = cxStart ? await say(cxStart, 'Hello from the host-mix step') : null;
    /* The first message starts a conversation on the page it was typed on, and the page's data-conversation then holds
       the new conversation's id. */
    const cx = fc ? await until(async () => { const id = await fc.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return id && id !== cxStart ? id : null; }, 30000) || cxStart : '';
    check(!!cx && !!(await answered(cx, 'Running it.')), 'host-mix: a Codex conversation answers and is idle');
    if (cx && cxStart && cx !== cxStart) under.set(cx, [cx, cxStart]);
    const ids = [busy && busy.id, ask && ask.id, idle && idle.id, ocWait, oc, cx].filter(Boolean);
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    check(first.length === 1 && !!oldBuild, 'host-mix: one host runs, from the released package\'s copy', first);

    // M2. Install the package under test over it and only reload the window.
    const r1 = install(t.vsix);
    check(r1.status === 0, 'host-mix: the package under test installs over the released one, in the same folders', r1.out);
    await reloaded();
    const firstInstall = await pagesWhole('the package under test installed over the released one and the window reloaded', ids, true);
    const claim = readClaim(d);
    const still = hostProcesses(base);
    check(!!claim && !!claim.build && claim.build !== oldBuild && still.length === 1 && buildOfProc(still[0]) === oldBuild,
      'host-mix: the new build is claimed while the released host goes on with the conversations\' work', { claim, still });
    const fb = await front(busy.id);
    const fa = await front(ask.id);
    check(!!fb && !!(await fb.evaluate(() => document.body.dataset.status === 'working').catch(() => false)) && !!fa && !!(await fa.$(ALLOW)),
      'host-mix: on their pages, the command is still running and the Claude Code permission request is still open');
    check(!!(await say(idle.id, 'Say the single word idleswapped')) && !!(await answered(idle.id, 'idleswapped', 2)), 'host-mix: the idle Claude Code conversation answers a message through the released host');
    check(!!(await say(cx, 'Hello again after the swap')) && !!(await answered(cx, 'Running it.', 2)), 'host-mix: so does the Codex one');
    check(!!(await say(oc, 'Say: after the swap')) && !!(await answered(oc, 'after the swap', 2)), 'host-mix: and the OpenCode one');
    await front(idle.id);
    await w.page.mouse.move(2, 450);
    await shot('hm1-after-swap', { on: w.page, part: EDITOR, features: ['host upgrade swap'],
      expect: 'A Claude Code chat tab in front, among the tabs of six conversations: its page has "Say the single word idlebefore" with the reply "idlebefore", then "Say the single word idleswapped" with the reply "idleswapped"; its message box at the foot is empty and idle. No blank page, no error notice.' });

    // M3. Put the released package back over it and only reload the window; then install the package under test once
    // more.
    const r2 = install(older);
    check(r2.status === 0, 'host-mix: the released package installs back over it', r2.out);
    await reloaded();
    await pagesWhole('the released package put back and the window reloaded', ids, false);
    const r3 = install(t.vsix);
    check(r3.status === 0, 'host-mix: the package under test installs once more, at the same version', r3.out);
    await reloaded();
    const again = await pagesWhole('the package under test installed again and the window reloaded', ids, true);
    /* With the same version installed twice, each page requests the same files at different addresses the second
       time. */
    const moved = ids.map((id) => ({ id, first: firstInstall.urls[id] || [], again: again.urls[id] || [] }));
    check(!!firstInstall.stamp && !!again.stamp && firstInstall.stamp !== again.stamp && moved.every((m) => m.first.length > 0 && m.first.length === m.again.length && m.first.every((u, i) => u !== m.again[i])),
      'host-mix: with the same version installed twice, the pages load their files at different addresses for each install, each carrying that install\'s stamp',
      { stamps: [firstInstall.stamp, again.stamp], pages: moved.slice(0, 2) });
    report(t.out, { firstInstall, again });
  } finally {
    /* Releases the command the stand-in holds, so that its program has no work left when the host stops. */
    try { fs.writeFileSync(path.join(t.root, 'host-mix-release'), 'go'); } catch (_) { /* gone */ }
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, 'host-mix-last.png') }).catch(() => {});
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, 'host-mix-host.log')); } catch (_) { /* none */ }
    /* The window's own VS Code logs, its extension's among them: the run's root, where they are, is removed after it. */
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, 'vscode-logs-hm'), { recursive: true }); } catch (_) { /* none */ }
    for (const c of opened) await c.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  }
}

module.exports = { run, oldPackage, OLD_VERSION, idleCount };
