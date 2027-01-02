// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows the Claude Code engine gives Agent Tower's session list (src/engines/claude/index.js listSessions), as the
 * list draws them, for test/vscode/chat/run.js. Each step writes made-up transcripts where Claude Code keeps them for
 * the window's folder, makes the list read again by writing a record in Claude Code's sessions folder, which the
 * engine watches, and reads the rows:
 *
 *   claude-list-worktree     a conversation from another working tree of the folder's repository, in a folder beside
 *                            it, is listed with the tree's name as its badge
 *   claude-list-sent-old     a conversation made in Agent Tower, ahead of 2000 newer ones in the engine's record of
 *                            those (claude-sent.json), is still the user's after a message in a new conversation
 *                            rewrites that record
 *   claude-list-long-tail    a conversation whose last message carries a large image, longer than the tail the engine
 *                            reads first, has the time of that message, not of its start
 *   claude-list-bg-parent    a `claude --bg` session started by one of the window's conversations is indented below
 *                            that conversation, with background runs shown
 *   claude-list-other-panel  a conversation that Claude Code's panel has open in another window shows as open in
 *                            another VS Code window, named by that window's folder, with the window icon
 *   claude-list-data-dir     (runDataDir, in a window of its own) what the engine's storage folders of two VS Code
 *                            profiles kept before the engine first started is merged into the engine's folder for the
 *                            machine, both profiles' conversations made in Agent Tower listed as the user's; once
 *                            merged, a storage folder is not merged again, and after a window reload the list is the
 *                            same
 *
 * The transcripts, records and ids are made up; each step removes what it writes and puts back the settings it
 * changes.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const common = require('./t3-replies-common');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { TURN } = require('../helper/claude-stand-in');
const SOURCE = 'claude-code';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const EXT = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const P = require("path");';
/* The extension's folder in VS Code's global storage, and its Claude Code engine's folder there. */
const STORAGE = path.join('globalStorage', 'xnervwang.agent-tower', 'claude');
const line = (o) => `${JSON.stringify(o)}\n`;
const iso = (ms) => new Date(ms).toISOString();
const ID = (n, w = 'abcd') => `${String(n).padStart(8, '0')}-${w}-4ccc-8ddd-${String(n).padStart(12, '0')}`;

/* A conversation's transcript of a message and its reply, as Claude Code 2.1.346 writes it: `head` is what its records
   carry besides (an entry point, a session kind), `last` more records after the reply. */
function transcript(id, cwd, { at, text = 'Hello', head = { entrypoint: 'cli', origin: { kind: 'human' } }, last = '' }) {
  const u = `${id.slice(0, 8)}-1111-4111-8111-000000000001`, a = `${id.slice(0, 8)}-1111-4111-8111-000000000002`;
  return line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', type: 'user', message: { role: 'user', content: text }, uuid: u, timestamp: iso(at), ...head })
    + line({ parentUuid: u, isSidechain: false, cwd, sessionId: id, version: '2.1.346', type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' },
      uuid: a, timestamp: iso(at + 1000), ...(head.entrypoint ? { entrypoint: head.entrypoint } : {}) })
    + last;
}

/* The handles of one window: { page, call }, and the folders the steps write in. */
function kit(t) {
  const { page, call, until, sleep } = t;
  const claudeDir = path.join(t.home, '.claude');
  const written = [];
  const kids = [];
  const k = {
    /* The project folder where Claude Code keeps the conversations of `cwd`. */
    async projectOf(cwd) {
      const name = await call(`${EXT} return require(P.join(e.extensionPath, "src", "engines", "claude", "sessions.js")).projectName(arg);`, cwd);
      const dir = path.join(claudeDir, 'projects', name);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    },
    /* Writes the transcript of session `id` for folder `cwd`, with modification time `o.mtime`, and returns its
       path. */
    async write(cwd, id, o) {
      const file = path.join(await k.projectOf(cwd), `${id}.jsonl`);
      fs.writeFileSync(file, transcript(id, cwd, o));
      if (o.mtime) fs.utimesSync(file, new Date(o.mtime), new Date(o.mtime));
      written.push(file);
      return file;
    },
    /* The engine's folders that may hold its files: the folder for the machine (core src/engines/data-dir.js), and the
       storage folder of the window's profile, where engines older than the machine's folder keep them. */
    async engineDirs() {
      const data = await call(`${EXT} try { return require(P.join(e.extensionPath, "src", "engines", "data-dir.js")).dataDirOf("claude"); } catch (_) { return ""; }`).catch(() => '');
      return [data, path.join(t.user, 'User', STORAGE)].filter(Boolean);
    },
    /* Writes a record in Claude Code's sessions folder, which the engine watches, so that the list reads its rows
       again. The record names a process that does not run. */
    poke() {
      const dir = path.join(claudeDir, 'sessions');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${2000000000 + Math.floor(Math.random() * 1e8)}.json`);
      fs.writeFileSync(file, JSON.stringify({ pid: Number(path.basename(file, '.json')), sessionId: ID(99, 'ffff'), kind: 'interactive', entrypoint: 'cli', cwd: t.folder, status: 'idle' }));
      written.push(file);
    },
    idle() { const c = cp.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e9);'], { stdio: 'ignore' }); kids.push(c); return c; },
    sl: null,
    async show() {
      await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
      await sleep(500);
      k.sl = await until(async () => {
        for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not that frame */ } }
        return null;
      }, 30000);
      return k.sl;
    },
    /* The list's rows in order, outside Recently closed: { id, title, section, away, depth, badges, time }. */
    rows: () => k.sl.evaluate((src) => [...document.querySelectorAll('.sl-row')].map((r) => {
      let key = [];
      try { key = JSON.parse(r.dataset.key || '[]'); } catch (_) { key = []; }
      const s = r.closest('.sl-section');
      return { source: key[0] || '', id: key[1] || '', title: (r.querySelector('.sl-title') || {}).textContent || '', section: s ? s.dataset.key : '', away: r.dataset.away || '',
        depth: r.style.paddingLeft || '', badges: [...r.querySelectorAll('.sl-badge')].map((b) => b.textContent), time: (r.querySelector('.sl-time') || {}).textContent || '' };
    }).filter((x) => x.source === src && x.section !== 'closed'), SOURCE),
    /* Waits up to `ms` for `fn(rows)` to hold and returns those rows, or the last rows read. Meanwhile the list is
       asked to read again every 12 s, since the engine caches a repository's working trees for 10 s. */
    async wait(fn, ms = 70000) {
      let poked = Date.now();
      const got = await until(async () => {
        if (Date.now() - poked > 12000) { poked = Date.now(); k.poke(); }
        const r = await k.rows().catch(() => null);
        return r && fn(r) ? r : null;
      }, ms, 500);
      return got || await k.rows().catch(() => []);
    },
    /* The text of row `id`'s hover box: opens the row's section if it is folded and moves the pointer onto the row. */
    async hover(id) {
      const row = k.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify([SOURCE, id])}']`).first();
      const folded = await row.evaluate((r) => { const s = r.closest('.sl-section'); return s && !s.classList.contains('sl-open') ? s.dataset.key : ''; }).catch(() => '');
      if (folded) await k.sl.locator(`.sl-section[data-key="${folded}"] > .sl-head`).first().click();
      await row.hover().catch(() => {});
      const text = await until(() => k.sl.evaluate(() => { const x = document.querySelector('.sl-hover'); return x && !x.classList.contains('sl-hidden') && x.textContent ? x.textContent : null; }), 10000, 250);
      await page.mouse.move(2, 2).catch(() => {});
      return text || '';
    },
    /* What the end of row `id` shows while the pointer is on it: whether it has a reply not read (its bell), whether
       the list keeps a bell's room on rows like it (sl-away-unread), and whether its bell and its buttons show. */
    async hoverEnd(id) {
      const row = k.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify([SOURCE, id])}']`).first();
      await row.hover().catch(() => {});
      const read = () => row.evaluate((r) => {
        const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
        return { hovered: r.matches(':hover'), unread: !!r.querySelector('.sl-mail .sl-unread'), kept: !!r.closest('.sl-away-unread'),
          bell: shown(r.querySelector('.sl-mail')), buttons: shown(r.querySelector('.sl-actions')) };
      }).catch(() => null);
      const end = await until(async () => { const x = await read(); return x && x.hovered && x.buttons ? x : null; }, 5000, 100) || await read();
      await page.mouse.move(2, 2).catch(() => {});
      return end;
    },
    setting: (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value }),
    globalOf: (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key),
    /* Removes what the step wrote and stops its processes. */
    done() {
      for (const c of kids) { try { c.kill(); } catch (_) { /* gone */ } }
      for (const f of written.reverse()) { try { fs.rmSync(f, { force: true }); } catch (_) { /* left */ } }
    },
  };
  return k;
}

/* Adds a linked working tree at `tree`, beside `folder`, of the repository of `folder`, first making `folder` a
   repository with one commit if it is not one, and returns a function that undoes all of it. */
function linkTree(folder, tree) {
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: folder, stdio: 'pipe', encoding: 'utf8' });
  const dot = path.join(folder, '.git');
  const made = !fs.existsSync(dot);
  if (made) {
    git('init', '-q');
    fs.writeFileSync(path.join(folder, 'list-tree.txt'), 'one line\n');
    git('add', 'list-tree.txt');
    git('commit', '-q', '-m', 'Start');
  }
  git('worktree', 'add', '-q', '-b', 'list-beside-branch', tree);
  return () => {
    try { git('worktree', 'remove', '--force', tree); } catch (_) { /* left */ }
    try { git('branch', '-q', '-D', 'list-beside-branch'); } catch (_) { /* left */ }
    if (made) for (const p of [dot, path.join(folder, 'list-tree.txt')]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* left */ } }
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root, home, user }; `which` the step. */
async function run(t, which) {
  const { check, shot } = t;
  const k = kit(t);
  const now = Date.now();
  const cleanups = [];
  try {
    if (!await k.show()) { check(false, `${which}: the session list is drawn`, null); return; }

    if (which === 'claude-list-worktree') {
      const tree = path.join(path.dirname(t.folder), `${path.basename(t.folder)}-beside`);
      let undo = null;
      try { undo = linkTree(t.folder, tree); } catch (e) { check(false, `${which}: the window's folder is a repository with a linked working tree beside it`, String(e && e.message)); return; }
      cleanups.push(undo);
      const id = ID(1);
      await k.write(tree, id, { at: now - 60000, text: 'Work in the tree beside' });
      k.poke();
      const rows = await k.wait((r) => r.some((x) => x.id === id));
      const row = rows.find((x) => x.id === id);
      check(!!row && row.badges.includes(path.basename(tree)),
        `${which}: a conversation from another working tree of the same repository is in the folder's list with the tree's name ${path.basename(tree)}`,
        { row, ids: rows.map((x) => x.id).slice(0, 20) });
      await shot('claude-list-worktree-01', { features: [which], part: SIDEBAR,
        expect: `Agent Tower's session list with a Claude Code row "Work in the tree beside" carrying the badge "${path.basename(tree)}".` });
    }

    if (which === 'claude-list-sent-old') {
      const dirs = await k.engineDirs();
      const old = ID(2);
      await k.write(t.folder, old, { at: now - 3 * 3600e3, text: 'Made in a chat page long ago', head: { entrypoint: 'sdk-cli', turnOrigin: 'sdk' } });
      /* The engine's record of the conversations made here, with that one and 2000 named after it. */
      const before = new Map();
      for (const dir of dirs) {
        const file = path.join(dir, 'claude-sent.json');
        let had = null;
        try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = null; }
        before.set(file, had);
        let data = {};
        try { data = had ? JSON.parse(had) : {}; } catch (_) { data = {}; }
        data[old] = now - 3 * 3600e3;
        for (let i = 0; i < 2000; i++) data[ID(100000 + i, 'eeee')] = now - 3600e3 + i;
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(data));
      }
      cleanups.push(() => { for (const [file, had] of before) { try { if (had === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, had); } catch (_) { /* left */ } } });
      /* A message sent in a new conversation, which the engine adds to that record. */
      const c = await common.open(t, 'list-sent-old');
      if (!c) return;
      cleanups.push(() => c.close());
      await c.send('Hello');
      check(!!(await c.ended(TURN.closing)), `${which}: the stand-in's turn runs for a message sent in a new Claude Code conversation`, await c.state().catch(() => null));
      k.poke();
      const rows = await k.wait((r) => r.some((x) => x.id === old), 30000);
      check(rows.some((x) => x.id === old),
        `${which}: a conversation made in Agent Tower, ahead of 2000 newer ones in the engine's record, is still listed as the user's after a message in a new conversation rewrites that record`,
        { listed: rows.length, kept: dirs.map((d) => { try { return !!JSON.parse(fs.readFileSync(path.join(d, 'claude-sent.json'), 'utf8'))[old]; } catch (_) { return null; } }) });
      await shot('claude-list-sent-old-01', { features: [which], part: SIDEBAR,
        expect: 'Agent Tower\'s session list with a Claude Code row "Made in a chat page long ago" among the conversations, not hidden as a background run.' });
    }

    if (which === 'claude-list-long-tail') {
      const id = ID(3);
      const last = now - 2 * 60000;
      /* A pasted image of about 600 KB in the last message, more than the 256 KB tail the engine reads first. */
      const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(600 * 1024) } };
      const big = line({ parentUuid: `${id.slice(0, 8)}-1111-4111-8111-000000000002`, isSidechain: false, cwd: t.folder, sessionId: id, version: '2.1.346', type: 'user', entrypoint: 'cli',
        origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text: 'And this screen?' }, image] }, uuid: `${id.slice(0, 8)}-1111-4111-8111-000000000003`, timestamp: iso(last) });
      await k.write(t.folder, id, { at: now - 3 * 86400e3, text: 'Started three days ago', last: big });
      k.poke();
      const rows = await k.wait((r) => r.some((x) => x.id === id));
      const row = rows.find((x) => x.id === id);
      check(!!row && !!row.time.trim() && !/\d+d$/.test(row.time.trim()),
        `${which}: a conversation whose last message carries a large image shows the time of that message, minutes ago, rather than its start three days ago`, row);
      await shot('claude-list-long-tail-01', { features: [which], part: SIDEBAR,
        expect: 'Agent Tower\'s session list with a Claude Code row "Started three days ago" whose time at the right is a few minutes ("2m" or "3m"), not "3d".' });
    }

    if (which === 'claude-list-bg-parent') {
      const dirs = await k.engineDirs();
      const lead = ID(4), job = ID(5);
      await k.write(t.folder, lead, { at: now - 20 * 60000, text: 'Start the nightly job' });
      await k.write(t.folder, job, { at: now - 10 * 60000, text: 'Run the nightly job', head: { entrypoint: 'sdk-cli', sessionKind: 'bg' } });
      /* The engine's record of the claude --bg jobs its conversations started, holding this job and the session its
         process ran. */
      const jobId = '0a1b2c3d';
      const before = new Map();
      for (const dir of dirs) {
        const file = path.join(dir, 'claude-bg-launches.json');
        let had = null;
        try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = null; }
        before.set(file, had);
        let data = {};
        try { data = had ? JSON.parse(had) : {}; } catch (_) { data = {}; }
        data[jobId] = { session: lead, at: now - 15 * 60000, pid: 4242, procStart: '77', sessionId: job };
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(data));
      }
      cleanups.push(() => { for (const [file, had] of before) { try { if (had === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, had); } catch (_) { /* left */ } } });
      const hidden = await k.globalOf('agentTower.sessions.hideBackground');
      await k.setting('agentTower.sessions.hideBackground', false);
      cleanups.push(() => k.setting('agentTower.sessions.hideBackground', hidden === undefined ? null : hidden).catch(() => {}));
      k.poke();
      const rows = await k.wait((r) => r.some((x) => x.id === job) && r.some((x) => x.id === lead));
      const at = rows.findIndex((x) => x.id === lead), child = rows.find((x) => x.id === job);
      check(!!child && !!child.depth && rows[at + 1] && rows[at + 1].id === job,
        `${which}: with background runs shown, a claude --bg session started by one of the window's conversations is indented directly below that conversation`,
        { lead: rows[at], next: rows[at + 1], child });
      await shot('claude-list-bg-parent-01', { features: [which], part: SIDEBAR,
        expect: 'Agent Tower\'s session list with the Claude Code row "Start the nightly job" and the row "Run the nightly job" indented directly below it. Not: the second row at the left edge, or elsewhere in the list.' });
    }

    if (which === 'claude-list-other-panel') {
      const { startOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'processes.js'));
      const { pidDomain } = require(path.join(ROOT, 'src', 'engines', 'claude', 'machine.js'));
      const id = ID(6);
      await k.write(t.folder, id, { at: now - 5 * 60000, text: 'Open in the other window', head: { entrypoint: 'claude-vscode', origin: { kind: 'human' } } });
      /* Claude Code's panel in another window: a claude process whose session record names an extension host other
         than this window's. */
      const panel = k.idle();
      await t.until(() => (panel.pid ? true : null), 5000, 50);
      const start = startOf(panel.pid);
      const dir = path.join(t.home, '.claude', 'sessions');
      fs.mkdirSync(dir, { recursive: true });
      const record = path.join(dir, `${panel.pid}.json`);
      fs.writeFileSync(record, JSON.stringify({ pid: panel.pid, sessionId: id, cwd: t.folder, startedAt: Date.now(), kind: 'interactive', entrypoint: 'claude-vscode',
        status: 'idle', version: '2.1.347', pidDomain: pidDomain(), ...(start ? { procStart: start } : {}) }));
      cleanups.push(() => { try { fs.rmSync(record, { force: true }); } catch (_) { /* left */ } });
      const rows = await k.wait((r) => r.some((x) => x.id === id && x.away));
      const row = rows.find((x) => x.id === id);
      check(!!row && row.away === 'window', `${which}: a conversation open in Claude Code's panel in another window has the window icon at its end`, row);
      const hover = row ? await k.hover(id) : '';
      check(/Open in another VS Code window/.test(hover) && (`another VS Code window in ${t.folder}`.length > 80 || hover.includes(`another VS Code window in ${t.folder}`)),
        `${which}: its hover says it is open in another VS Code window and names that window's folder`, { hover });
      /* Its reply was never read, and a row open elsewhere with a bell makes the list keep a bell's room on such rows;
         under the pointer its buttons take the bell's place all the same (session-row.css). */
      const end = row ? await k.hoverEnd(id) : null;
      check(!!end && end.unread && end.kept && end.buttons && !end.bell,
        `${which}: with the pointer on it, the row's buttons show in place of its bell, also while the list keeps a bell's room on rows open elsewhere`, end);
      await shot('claude-list-other-panel-01', { features: [which], part: SIDEBAR,
        expect: 'Agent Tower\'s session list with the Claude Code row "Open in the other window" dimmed, with a hollow stripe and a window icon at its end. Not: a terminal icon in its place.' });
    }
  } finally {
    for (const undo of cleanups.reverse()) { try { await undo(); } catch (_) { /* left */ } }
    k.done();
  }
}

/*
 * The step claude-list-data-dir, in a window of its own whose engine has not started before: t is { check, shot, until,
 * sleep, folder, home, user, open }, where `user` is that window's user data folder and `open()` opens the window
 * (lib/window.js open(), with ext()). Before the window opens, the engine's storage folders of its default profile and
 * of a second profile each name a conversation made in Agent Tower; both are then the user's in the list. A third one
 * named in the default profile's storage folder after that is not, since that folder has already been merged. After
 * the window reloads, the list shows the first two as before.
 */
async function runDataDir(t) {
  const { check, shot, until, sleep, folder, home, user } = t;
  const now = Date.now();
  const A = ID(7), B = ID(8), C = ID(9);
  const plain = path.join(user, 'User', STORAGE);
  const other = path.join(user, 'User', 'profiles', 'p1', STORAGE);
  const sdk = { entrypoint: 'sdk-cli', turnOrigin: 'sdk' };
  const project = path.join(home, '.claude', 'projects', require(path.join(ROOT, 'src', 'engines', 'claude', 'sessions.js')).projectName(folder));
  fs.mkdirSync(project, { recursive: true });
  const put = (id, words, at) => fs.writeFileSync(path.join(project, `${id}.jsonl`), transcript(id, folder, { at, text: words, head: sdk }));
  put(A, 'Made in the default profile', now - 3600e3);
  put(B, 'Made in the second profile', now - 1800e3);
  for (const [dir, ids] of [[plain, { [A]: now - 3600e3 }], [other, { [B]: now - 1800e3 }]]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'claude-sent.json'), JSON.stringify(ids));
  }
  let w = null;
  try {
    w = await t.open();
    const k = kit({ ...t, page: w.page, call: w.call });
    if (!await k.show()) { check(false, 'claude-list-data-dir: the session list is drawn', null); return; }
    const first = await k.wait((r) => r.some((x) => x.id === A) && r.some((x) => x.id === B));
    check(first.some((x) => x.id === A) && first.some((x) => x.id === B),
      'claude-list-data-dir: the two conversations made in Agent Tower, one named in each profile\'s storage folder, are both listed as the user\'s',
      { ids: first.map((x) => [x.id, x.title]) });
    await shot('claude-list-data-dir-01', { features: ['claude-list-data-dir'], part: SIDEBAR,
      expect: 'Agent Tower\'s session list with two Claude Code rows, "Made in the default profile" and "Made in the second profile".' });
    /* Named in the default profile's storage folder after it was merged: not read again. */
    put(C, 'Named after the merge', now - 600e3);
    let data = {};
    try { data = JSON.parse(fs.readFileSync(path.join(plain, 'claude-sent.json'), 'utf8')); } catch (_) { data = {}; }
    fs.writeFileSync(path.join(plain, 'claude-sent.json'), JSON.stringify({ ...data, [C]: now - 600e3 }));
    await w.reload();
    await sleep(2000);
    const k2 = kit({ ...t, page: w.page, call: w.call });
    if (!await k2.show()) { check(false, 'claude-list-data-dir: the session list is drawn after the reload', null); return; }
    k2.poke();
    const again = await k2.wait((r) => r.some((x) => x.id === A) && r.some((x) => x.id === B));
    await sleep(3000);
    const last = await k2.rows().catch(() => again);
    check(last.some((x) => x.id === A) && last.some((x) => x.id === B) && !last.some((x) => x.id === C),
      'claude-list-data-dir: after a reload both are still listed, and the one named in the storage folder after the merge is not',
      { ids: last.map((x) => [x.id, x.title]) });
    k2.done();
  } finally {
    for (const id of [A, B, C]) { try { fs.rmSync(path.join(project, `${id}.jsonl`), { force: true }); } catch (_) { /* left */ } }
    if (w) await w.close().catch(() => {});
  }
}

module.exports = { run, runDataDir, transcript, linkTree, STEPS: ['claude-list-worktree', 'claude-list-sent-old', 'claude-list-long-tail', 'claude-list-bg-parent', 'claude-list-other-panel'] };
