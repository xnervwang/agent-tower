// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-cx-list of test/vscode/chat/run.js: the Codex rows of the conversation list, in a VS Code of its own
 * on a conversation corpus, with OpenAI's Codex extension installed and Agent Tower's Codex channel set to its codex
 * program through test/vscode/chat/helper/codex-log-proxy.js, which writes down each request Agent Tower sends and keeps
 * back the reading of some conversations' turns. Its Codex home is the corpus's Codex conversations and those of
 * test/corpus/codex-list-shapes.js. Linux only: where a conversation is open is read from /proc/locks, and the processes
 * holding one are made with script, flock and python3. The engines run in the window (agentTower.chat.runInBackground
 * off), and background runs and sub-agents are shown (agentTower.sessions.hideBackground off).
 *
 *   rows not read yet    the conversations of the window's folder beyond the newest ones the list reads before it
 *                        answers are listed while their reading is held back: with no dot, already in the place they
 *                        take once read, and with the time Codex last wrote them (within a few minutes of the time they
 *                        get once read); once the reading goes on, the list reads again
 *   goals on the screen  the first listing reads the goal (thread/goal/get) of the Codex rows inside the list's view
 *                        only, each once; scrolled a screen down, the rows that came into view are read, and those read
 *                        before are not (the top rows of the list are the step's own newest Codex conversations, so
 *                        that both screens hold Codex rows whatever the corpus and the steps before wrote into the
 *                        folder); a goal set by another codex on a conversation whose row is out of view is not
 *                        read until the row is scrolled into view, and again only once Codex lists the conversation
 *                        with a new time; its badge then comes without the row moving or the list changing its order
 *   other folders        the machine's newest conversations from other folders, which Codex returns along with the
 *                        window's, are not read any further: every request about one conversation is about a row the
 *                        window lists, and none of them is listed
 *   sub-agents           a sub-agent whose parent conversation is not in the list is listed unindented in its section,
 *                        and one whose parent is listed sits right under it, indented
 *   held elsewhere       a conversation a terminal holds is dimmed, its hover naming the terminal, with no process
 *                        count; held by two processes, its row says "2 processes" and its hover names each; then held by
 *                        one while a second window's Agent Tower page asks for it, neither window counts two processes
 *
 * Each check's name starts with corpus-cx-list. What it read is in <out>/corpus-cx-list.json, and the requests in
 * <out>/corpus-cx-list-requests.jsonl. run() resolves with { close() }, or null when it does not run.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const shapes = require(path.join(ROOT, 'test', 'corpus', 'codex-list-shapes.js'));
const { SYNC_READS } = require(path.join(ROOT, 'src', 'engines', 'codex', 'session-list.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'codex', 'holders.js'));
const sessionList = require('./session-list');
const { CHAT } = require('./window');

const PROXY = path.join(__dirname, '..', 'helper', 'codex-log-proxy.js');
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const PER_ROW = ['thread/items/list', 'thread/goal/get', 'thread/turns/list'];
const LIST_MS = 180000;
const GOAL_OBJECTIVE = 'Keep the corpus tidy';
/* The step's own newest conversations of the window's folder (codex-list-shapes.js `newest`): more rows than the list's
   first screen holds, so that the screen under it starts with some of them too, and fewer than SYNC_READS, so that the
   list reads them all before it answers and the rows it reads after are the older ones. */
const NEWEST = Math.min(40, SYNC_READS - 10);

/* The codex program of the newest openai.chatgpt-* folder under `exts`, as helper/codex-log-proxy.js finds it. */
function codexIn(exts) {
  let dirs = [];
  try { dirs = fs.readdirSync(exts).filter((n) => n.startsWith('openai.chatgpt-')).sort().reverse(); } catch (_) { dirs = []; }
  for (const d of dirs) {
    let subs = [];
    try { subs = fs.readdirSync(path.join(exts, d, 'bin')); } catch (_) { subs = []; }
    for (const x of subs) {
      const f = path.join(exts, d, 'bin', x, process.platform === 'win32' ? 'codex.exe' : 'codex');
      if (fs.existsSync(f)) return f;
    }
  }
  return '';
}

/* The rows inside the list's scrolled view, as its page tells the host (session-list-page.js inView): the ids of the
   Codex ones, and how many there are of every agent. */
const inViewOf = (sl) => sl.evaluate(() => {
  const root = document.querySelector('.sl-root');
  if (!root) return { codex: [], all: 0 };
  const box = root.getBoundingClientRect();
  const keys = [...document.querySelectorAll('.sl-row')].filter((r) => {
    if (r.closest('.sl-hidden, .sl-section:not(.sl-open)')) return false;
    const b = r.getBoundingClientRect();
    return b.height > 0 && b.bottom > box.top && b.top < box.bottom;
  }).map((r) => { try { return JSON.parse(r.dataset.key || '[]'); } catch (_) { return []; } });
  return { codex: keys.filter((k) => k[0] === 'codex').map((k) => k[1]), all: keys.length };
});

/* Conversation `id`'s row outside Recently closed: its top in the list's content, its height, the text of its badges, and
   the keys of its section's rows in their order. With `scroll`, scrolled to the middle of the view first, in the same
   moment, so that what is read is the row as it first comes into view. */
const rowPlace = (sl, id, scroll = false) => sl.evaluate(([x, s]) => {
  const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((e) => { try { return JSON.parse(e.dataset.key || '[]')[1] === x; } catch (_) { return false; } });
  const root = document.querySelector('.sl-root');
  if (!r || !root) return null;
  if (s) r.scrollIntoView({ block: 'center' });
  const b = r.getBoundingClientRect();
  const sec = r.closest('.sl-section');
  return { top: Math.round(b.top - root.getBoundingClientRect().top + root.scrollTop), height: Math.round(b.height * 10) / 10,
    badges: [...r.querySelectorAll('.sl-badge')].map((e) => e.textContent).join(' '), order: [...sec.querySelectorAll('.sl-row')].map((e) => e.dataset.key) };
}, [id, scroll]);

const has = (program) => { try { cp.execFileSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }); return true; } catch (_) { return false; } };

/* The rows of the list's page, with what each draws: its dot ('' for none), whether it is dimmed, the marks after its
   title, the red count of the processes that have it open ('' when hidden), its indent. */
const rowsOf = (sl) => sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => {
  let key = [];
  try { key = JSON.parse(r.dataset.key || '[]'); } catch (_) { /* none */ }
  const sec = r.closest('.sl-section');
  const procs = r.querySelector('.sl-procs');
  return { source: key[0] || '', id: key[1] || '', section: sec ? sec.dataset.key : '', dot: r.dataset.dot && r.dataset.dot !== 'none' ? r.dataset.dot : '', dim: r.classList.contains('sl-elsewhere'),
    procs: procs && !procs.classList.contains('sl-hidden') ? procs.textContent : '',
    marks: (r.querySelector('.sl-marks') || {}).textContent || '', indent: r.style.paddingLeft || '', title: (r.querySelector('.sl-title') || {}).textContent || '',
    time: (r.querySelector('.sl-time') || {}).textContent || '' };
}));

/* t: the fields run.js gives its corpus steps (corpusT). */
async function run(t) {
  const { check, until, sleep, corpus, root } = t;
  if (!corpus) { t.note('corpus-cx-list: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return null; }
  if (process.platform !== 'linux' || !['script', 'flock', 'python3'].every(has)) {
    t.note(`corpus-cx-list: holders are read from /proc/locks and made with script, flock and python3, which ${process.platform === 'linux' ? 'this machine lacks' : 'only Linux has'}; not run`);
    return null;
  }
  const folderA = t.folder;
  const folderB = corpus.folders[1] || path.join(path.dirname(folderA), `${path.basename(folderA)}-other`);
  fs.mkdirSync(folderB, { recursive: true });
  /* In /dev/shm where there is one: on an overlay file system /proc/locks names a lock by a device stat() does not give. */
  const codexHome = fs.mkdtempSync(path.join(fs.existsSync('/dev/shm') ? '/dev/shm' : root, 'corpus-cx-list-'));
  for (const sub of ['sessions', 'archived_sessions']) {
    const from = path.join(t.home, '.codex', sub);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(codexHome, sub), { recursive: true, preserveTimestamps: true });
  }
  /* What keeps the codex this step starts on this machine (test/vscode/lib/codex-net-guard.js, which refuses one that
     could reach beyond it): a model provider on 127.0.0.1, which the step never asks, and analytics, the metrics
     exporter and the plugins feature off. */
  require(path.join(ROOT, 'test', 'vscode', 'lib', 'codex-net-guard.js')).writeLocalConfig(codexHome);
  /* The second folder's conversations in the last half hour, so that they stay among the newest of the machine whatever
     the corpus holds; the first folder's on a day of their own, whose times do not tick over while the step runs, but
     for `newest`, which end now, after every conversation the steps before wrote. */
  const made = shapes.write({ codexHome, folders: [folderA, folderB], syncReads: SYNC_READS, otherAt: Date.now() - 32 * 60000, newest: NEWEST, newestAt: Date.now() });
  const log = path.join(t.out, 'corpus-cx-list-requests.jsonl');
  const gate = path.join(root, 'corpus-cx-list-gate');
  const requests = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* The conversations whose goal Agent Tower asked Codex for, one entry for each request, in their order. */
  const goalReads = () => requests().filter((r) => r.dir === 'in' && r.method === 'thread/goal/get').map((r) => r.threadId);
  const seen = {};
  const holders = [];
  const letGo = () => { for (const h of holders.splice(0)) { try { process.kill(h.pid, 'SIGKILL'); } catch (_) { /* gone */ } } };
  let b = null;
  const a = await t.instance('cx-list', { install: ['openai.chatgpt'], settings: {
    'agentTower.chat.engine': 'auto', 'agentTower.chat.runInBackground': false, 'agentTower.sessions.hideBackground': false,
    'agentTower.chat.codex.channels': [{ name: 'Codex', program: process.execPath, args: [PROXY],
      env: { CODEX_HOME: codexHome, CODEX_PROXY_EXTS: path.join(root, 'exts-cx-list'), CODEX_PROXY_LOG: log, CODEX_PROXY_HOLD_AFTER: String(SYNC_READS), CODEX_PROXY_GATE: gate } }] } });
  const done = { close: async () => {
    letGo();
    if (b) await b.close().catch(() => {});
    await a.close().catch(() => {});
    try { fs.rmSync(codexHome, { recursive: true, force: true }); } catch (_) { /* left */ }
  } };
  const save = () => {
    if (seen.goals) seen.goals.total = { reads: goalReads().length, distinct: new Set(goalReads()).size };
    fs.writeFileSync(path.join(t.out, 'corpus-cx-list.json'), JSON.stringify({ made, seen }, null, 2));
  };
  try {
    const list = sessionList.create({ page: a.page, call: a.call, until, sleep });
    if (!check(!!await list.show(), 'corpus-cx-list: the conversation list is drawn in the window')) return done;
    const rows = () => rowsOf(list.sl).catch(() => []);
    /* A Codex row by its id: lib/session-list.js finds OpenCode's. */
    const rowAt = (id) => list.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key*='${id}']`).first();
    const waitRows = (fn, ms) => until(async () => { const r = await rows(); return fn(r) ? r : null; }, ms);
    const byId = (rs) => new Map((rs || []).filter((r) => r.section !== 'closed' && r.section !== 'archived').map((r) => [r.id, r]));

    /* ── rows not read yet ── */
    const listed = await waitRows((r) => [...made.newest, ...made.many].every((x) => byId(r).has(x)), LIST_MS);
    check(!!listed, 'corpus-cx-list: the window\'s Codex conversations are listed', { listed: listed ? listed.length : null });

    /* ── goals on the screen ── */
    /* Once the view holds still, the page reports that each Codex row inside it has had its goal asked for. */
    let rowsInView = 0;
    const allRead = async () => {
      const v = await inViewOf(list.sl).catch(() => ({ codex: [], all: 0 }));
      const r = new Set(goalReads());
      rowsInView = v.all;
      return v.codex.length && v.codex.every((x) => r.has(x)) ? v.codex : null;
    };
    const firstView = await until(allRead, 30000) || [];
    const first = goalReads();
    const listedCodex = (listed || []).filter((r) => r.source === 'codex' && r.section !== 'closed').length;
    seen.goals = { listedCodex, first: { rowsInView, inView: firstView.length, reads: first.length, distinct: new Set(first).size,
      newestInView: firstView.filter((x) => made.newest.includes(x)).length } };
    check(firstView.length > 0 && first.length === new Set(first).size && first.length <= 2 * firstView.length && first.length < listedCodex / 2,
      'corpus-cx-list: the first listing reads the goals of the Codex rows inside the list\'s view, once each, and of no other listed row', seen.goals.first);
    await list.sl.evaluate(() => { const r = document.querySelector('.sl-root'); r.scrollTop += r.clientHeight; });
    const scrolledView = await until(async () => { const v = await allRead(); return v && v.some((x) => !firstView.includes(x)) ? v : null; }, 30000) || [];
    const afterScroll = goalReads();
    const added = afterScroll.slice(first.length);
    seen.goals.scrolled = { rowsInView, inView: scrolledView.length, reads: afterScroll.length, distinct: new Set(afterScroll).size, added: added.length,
      addedInView: added.filter((x) => scrolledView.includes(x)).length };
    check(scrolledView.length > 0 && afterScroll.length === new Set(afterScroll).size && added.length > 0 && added.length <= 2 * scrolledView.length,
      'corpus-cx-list: scrolled a screen down, the rows that came into view have their goals read, once each, and the rows read before are not read again', seen.goals.scrolled);
    await list.sl.evaluate(() => { document.querySelector('.sl-root').scrollTop = 0; });
    const heldNow = [...new Set(requests().filter((r) => r.dir === 'held').map((r) => r.threadId))];
    const whileHeld = await rows();
    const shown = byId(whileHeld);
    /* Each held row's time, and the held rows in the order the list has them. */
    const heldView = (rs) => { const m = byId(rs); return { times: heldNow.map((x) => (m.get(x) || {}).time), order: rs.map((r) => r.id).filter((x) => heldNow.includes(x)) }; };
    seen.held = { ids: heldNow, before: heldView(whileHeld), rows: heldNow.map((x) => shown.get(x)) };
    /* Each held row's last activity as its hover gives it, to the minute. */
    const lastActive = async (id) => {
      await rowAt(id).hover().catch(() => {});
      const x = await until(async () => { const h = await list.hover().catch(() => ''); return h.includes(id) ? h : null; }, 5000);
      const m = /Last active (\d{4}-\d\d-\d\d \d\d:\d\d)/.exec(x || '');
      return m ? m[1] : '';
    };
    const lastBefore = {};
    for (const x of heldNow) lastBefore[x] = await lastActive(x);
    await list.away();
    check(heldNow.length > 0 && heldNow.every((x) => shown.has(x) && !shown.get(x).dot),
      'corpus-cx-list: rows whose turns the list reads after answering are listed with no dot while that reading is held back', seen.held);
    const releasedAt = Date.now();
    fs.writeFileSync(gate, '');
    /* Every held-back read has been answered, and the list has asked Codex again since the last answer. */
    const again = await until(() => {
      const rs = requests();
      const ids = new Set(rs.filter((r) => r.dir === 'held').map((r) => String(r.id)));
      const answered = rs.filter((r) => r.dir === 'out' && ids.has(String(r.id)));
      if (!ids.size || answered.length < ids.size) return null;
      const last = Math.max(...answered.map((r) => r.at));
      return rs.some((r) => r.dir === 'in' && r.method === 'thread/list' && r.at > last) ? { answered: answered.length, last } : null;
    }, 90000);
    check(!!again, 'corpus-cx-list: once that reading goes on, the list reads Codex again', { since: releasedAt, again });
    const afterRead = await waitRows((r) => { const v = heldView(r); return v.times.every((x, k) => x === seen.held.before.times[k]) ? r : null; }, 30000) || await rows();
    seen.held.after = heldView(afterRead);
    /* Unread, a row has the time Codex last wrote it; read, the time of its last turn. The two differ by what Codex
       wrote after the last message (an interrupted turn's end, say), which shows only where it crosses a unit of the
       list's time: such a row's last activity, to the minute, moves by no more than LAG_MS. */
    const LAG_MS = 5 * 60000;
    const minuteOf = (s) => (s ? Date.parse(s.replace(' ', 'T') + ':00') : NaN);
    seen.held.shifted = [];
    for (const [k, x] of heldNow.entries()) {
      if (seen.held.after.times[k] === seen.held.before.times[k]) continue;
      const after = await lastActive(x);
      seen.held.shifted.push({ id: x, before: [seen.held.before.times[k], lastBefore[x]], after: [seen.held.after.times[k], after] });
    }
    await list.away();
    const lagOk = seen.held.shifted.every((s) => Math.abs(minuteOf(s.before[1]) - minuteOf(s.after[1])) <= LAG_MS);
    check(JSON.stringify(seen.held.after.order) === JSON.stringify(seen.held.before.order) && seen.held.after.times.every(Boolean) && lagOk,
      'corpus-cx-list: before their turns are read, those rows already have their final place, and the time Codex last wrote them, which changes by a few minutes at most after the read', seen.held);

    /* ── other folders ── */
    const listedNow = await rows();
    const mine = new Set(listedNow.map((r) => r.id));
    const rs = requests();
    const givenIds = new Set(rs.filter((r) => r.dir === 'out' && Array.isArray(r.threads)).flatMap((r) => r.threads));
    const notMine = [...givenIds].filter((x) => !mine.has(x));
    const askedAbout = [...new Set(rs.filter((r) => r.dir === 'in' && PER_ROW.includes(r.method)).map((r) => r.threadId))];
    const strays = askedAbout.filter((x) => !mine.has(x));
    seen.other = { given: givenIds.size, notListed: notMine.length, madeOtherGiven: made.other.filter((x) => givenIds.has(x)).length, askedAbout: askedAbout.length, strays: strays.slice(0, 20) };
    check(notMine.length > 0 && made.other.some((x) => givenIds.has(x)),
      'corpus-cx-list: Codex gives conversations of other folders with the window\'s, as the newest of the machine', seen.other);
    check(notMine.length > 0 && askedAbout.length > 0 && !strays.length,
      'corpus-cx-list: no request is about another folder\'s conversation', seen.other);
    check(!made.other.some((x) => mine.has(x)), 'corpus-cx-list: no conversation of another folder is listed', made.other.filter((x) => mine.has(x)));

    /* ── sub-agents ── */
    /* The corpus's own, when its generator wrote one (test/corpus/generate.js, shape subagent-orphan). */
    const orphans = [made.orphan, ...(((corpus.manifest.shapes || {})['subagent-orphan'] || {}).codex || [])];
    const subs = await waitRows((r) => orphans.every((x) => byId(r).has(x)) && byId(r).has(made.kid), 30000);
    const subOrder = (subs || []).filter((r) => r.section !== 'closed' && r.section !== 'archived').map((r) => r.id);
    const kid = subs && byId(subs).get(made.kid), orphan = subs && byId(subs).get(made.orphan);
    seen.subagents = { kid, orphan, orphans: orphans.map((x) => subs && byId(subs).get(x)), parentAt: subOrder.indexOf(made.parent), kidAt: subOrder.indexOf(made.kid) };
    check(!!orphan && orphans.every((x) => byId(subs).get(x) && !byId(subs).get(x).indent),
      'corpus-cx-list: a sub-agent whose parent conversation is not in the list is listed, unindented', seen.subagents);
    check(!!kid && !!kid.indent && subOrder.indexOf(made.kid) === subOrder.indexOf(made.parent) + 1,
      'corpus-cx-list: a sub-agent whose parent is listed sits right under it, indented', seen.subagents);
    await rowAt(made.orphan).scrollIntoViewIfNeeded().catch(() => {});
    await t.shot('corpus-cx-list-01-subagents', { on: a.page, part: SIDEBAR, features: ['corpus-cx-list'],
      expect: 'The conversation list in the side bar with background runs and sub-agents shown: "Kepler" indented right under "Split the parser into two passes.", and "Hubble" at the left edge like any other row. Not: a row cut off or two rows drawn over each other.' });

    /* ── a goal read once its row comes into view ── */
    {
      const target = made.many[made.many.length - 1];
      /* From the top of the list, as the first listing had it: the picture of the sub-agents scrolled the view down to
         them, and below them the list may end within a screen. */
      await list.sl.evaluate(() => { document.querySelector('.sl-root').scrollTop = 0; }).catch(() => {});
      await list.away();
      /* A Codex row more than a screen below the view, with its goal not read yet. */
      const far = await list.sl.evaluate(([read, not]) => {
        const root = document.querySelector('.sl-root');
        const box = root.getBoundingClientRect();
        for (const r of document.querySelectorAll('.sl-section.sl-open:not([data-key="closed"]):not([data-key="archived"]) .sl-row')) {
          let k = [];
          try { k = JSON.parse(r.dataset.key || '[]'); } catch (_) { k = []; }
          if (k[0] !== 'codex' || read.includes(k[1]) || k[1] === not || r.closest('.sl-hidden')) continue;
          if (r.getBoundingClientRect().top > box.bottom + box.height) return k[1];
        }
        return '';
      }, [[...new Set(goalReads())], target]).catch(() => '');
      seen.goals.badge = { far };
      if (far) {
        /* Another codex on the same CODEX_HOME sets the goal, as `codex exec` or a terminal would: this window hears of it
           only from Codex's files (src/engines/codex/outside-changes.js), and reads the list again. */
        const setAt = Date.now();
        const { startAppServer } = require(path.join(ROOT, 'src', 'engines', 'codex', 'app-server.js'));
        seen.goals.badge.set = await (async () => {
          const h = await startAppServer({ program: codexIn(path.join(root, 'exts-cx-list')), args: ['app-server'], env: { ...process.env, CODEX_HOME: codexHome } },
            { clientInfo: { name: 'corpus_cx_list', title: 'corpus-cx-list', version: '0' }, log: () => {} });
          try { const r = await h.request('thread/goal/set', { threadId: far, objective: GOAL_OBJECTIVE, status: 'paused', origin: 'user' }); return r && r.goal ? r.goal.status : ''; }
          finally { await Promise.resolve(h.stop()).catch(() => {}); }
        })().catch((e) => `failed: ${e.message}`);
        seen.goals.badge.relisted = !!await until(() => requests().some((r) => r.dir === 'in' && r.method === 'thread/list' && r.at > setAt) || null, 30000);
        const out = await rowPlace(list.sl, far).catch(() => null);
        seen.goals.badge.outOfView = { reads: goalReads().filter((x) => x === far).length, badges: out ? out.badges : null };
        check(seen.goals.badge.set === 'paused' && seen.goals.badge.relisted && seen.goals.badge.outOfView.reads === 0 && out && !out.badges,
          'corpus-cx-list: when another codex sets a goal on a conversation whose row is out of view, the list is read again but that goal is not, and the row has no badge', seen.goals.badge);
        const before = await rowPlace(list.sl, far, true).catch(() => null);
        const after = await until(async () => { const g = await rowPlace(list.sl, far).catch(() => null); return g && /goal paused/.test(g.badges) ? g : null; }, 30000);
        /* Its goal is read again only once its conversation changed: Codex listed it with another time since the read
           before (goals.js isDue). */
        const farReads = requests().filter((r) => r.dir === 'in' && r.method === 'thread/goal/get' && r.threadId === far).map((r) => r.at);
        const listedTimes = requests().filter((r) => r.dir === 'out' && Array.isArray(r.threads) && Array.isArray(r.times) && r.threads.includes(far))
          .map((r) => ({ at: r.at, time: r.times[r.threads.indexOf(far)] }));
        const changedBefore = farReads.slice(1).map((at, k) => {
          const was = (listedTimes.filter((x) => x.at < farReads[k]).pop() || {}).time;
          return listedTimes.some((x) => x.at > farReads[k] && x.at < at && x.time !== was);
        });
        seen.goals.badge.inView = { before: before && { top: before.top, height: before.height, badges: before.badges }, after: after && { top: after.top, height: after.height, badges: after.badges },
          sameOrder: !!before && !!after && JSON.stringify(before.order) === JSON.stringify(after.order), reads: farReads.length, changedBefore,
          times: [...new Set(listedTimes.map((x) => x.time))] };
        check(!!before && !before.badges && !!after && farReads.length >= 1 && changedBefore.every(Boolean),
          'corpus-cx-list: scrolled into view, that row has no badge at first, and gets "goal paused" once its goal is read; it is read again only after Codex lists its conversation with a new time', seen.goals.badge.inView);
        check(!!before && !!after && before.top === after.top && before.height === after.height && seen.goals.badge.inView.sameOrder,
          'corpus-cx-list: the badge comes without the row moving or growing, and the list keeps its order', seen.goals.badge.inView);
      } else {
        check(false, 'corpus-cx-list: there is a Codex row more than a screen below the view whose goal has not been read', seen.goals.badge);
      }
      await list.sl.evaluate(() => { document.querySelector('.sl-root').scrollTop = 0; }).catch(() => {});
      await list.away();
    }

    /* ── held elsewhere ── */
    const target = made.many[made.many.length - 1];
    const locks = path.join(codexHome, 'thread-writer-locks');
    fs.mkdirSync(locks, { recursive: true });
    const lockFile = path.join(locks, `${target}.lock`);
    fs.writeFileSync(lockFile, '');
    const env = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: process.env.HOME || '/tmp', TERM: 'xterm' };
    /* A process on a terminal holding the lock as `codex resume` does: `script` gives it the terminal. */
    const onTerminal = (command) => {
      const h = cp.spawn('script', ['-qfc', command, '/dev/null'], { cwd: folderA, stdio: ['pipe', 'ignore', 'ignore'], env });
      holders.push(h);
      return h;
    };
    const held = (n) => until(() => {
      let text = '';
      try { text = fs.readFileSync('/proc/locks', 'utf8'); } catch (_) { return null; }
      const pids = H.heldLocks(text).get(H.keyOf(fs.statSync(lockFile, { bigint: true }))) || [];
      return pids.length >= n ? pids : null;
    }, 15000);
    const hoverOf = async (id) => { await rowAt(id).scrollIntoViewIfNeeded().catch(() => {}); await rowAt(id).hover().catch(() => {}); return until(async () => (await list.hover()) || null, 5000); };
    onTerminal(`exec flock ${JSON.stringify(lockFile)} sleep 600`);
    seen.oneLock = await held(1);
    const one = await waitRows((r) => { const x = byId(r).get(target); return x && x.dim; }, 40000);
    const oneRow = one && byId(one).get(target);
    const oneTip = one ? await hoverOf(target) : '';
    await list.away();
    seen.one = { row: oneRow, hover: oneTip };
    check(!!seen.oneLock && !!oneRow && oneRow.dim && /terminal pts\/\d+/.test(oneTip) && !oneRow.procs,
      'corpus-cx-list: a conversation a terminal holds is dimmed, its hover names the terminal, and its row counts no processes', seen.one);
    /* Two processes on terminals, each holding a part of the lock file (POSIX locks of their own bytes). */
    letGo();
    const lockf = (start) => onTerminal(`exec python3 -c ${JSON.stringify(`import fcntl, os, time; fd = os.open(${JSON.stringify(lockFile)}, os.O_RDWR); fcntl.lockf(fd, fcntl.LOCK_EX, 1, ${start}); time.sleep(600)`)}`);
    lockf(0);
    lockf(1);
    seen.twoLocks = await held(2);
    const two = await waitRows((r) => { const x = byId(r).get(target); return x && /2 processes/.test(x.procs); }, 40000);
    const twoRow = two && byId(two).get(target);
    const twoTip = two ? await hoverOf(target) : '';
    seen.two = { row: twoRow, hover: twoTip };
    check(!!seen.twoLocks && !!twoRow && twoRow.dim && /2 processes/.test(twoRow.procs),
      'corpus-cx-list: held by two processes, its row says "2 processes" in red after its title', seen.two);
    check(/runs this conversation in 2 processes at once/.test(twoTip) && (twoTip.match(/pid \d+, started [^,]+, in terminal pts\/\d+/g) || []).length === 2,
      'corpus-cx-list: the row\'s hover names each process with its pid, start time and terminal', twoTip);
    await t.shot('corpus-cx-list-02-processes', { on: a.page, part: SIDEBAR, features: ['corpus-cx-list'],
      expect: 'The conversation list in the side bar, one dimmed row with "· 2 processes" in red after its title and its hover box open: a line saying Codex runs this conversation in 2 processes at once, then one line for each process with its pid, when it started and "in terminal pts/<number>"; above it an "Open in terminal pts/<number> …" line for each place, with no process, start or command lines of its own under it. Not: the red words cut off or over the time, a process listed twice.' });
    await list.away();
    /* One terminal holds it while a second window's Agent Tower page asks for it. */
    try { process.kill(holders.pop().pid, 'SIGKILL'); } catch (_) { /* gone */ }
    seen.backToOne = await until(() => {
      const pids = H.heldLocks(fs.readFileSync('/proc/locks', 'utf8')).get(H.keyOf(fs.statSync(lockFile, { bigint: true }))) || [];
      return pids.length === 1 ? pids : null;
    }, 15000);
    b = await a.openWindow({ name: 'cx-list-b', folder: folderA });
    b.ext = (body, arg, ms) => b.call(`${CHAT} ${body}`, arg, ms);
    await until(() => b.ext('return !!(api && api.test);').catch(() => false), 60000);
    await b.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', target).catch(() => {});
    const listB = sessionList.create({ page: b.page, call: b.call, until, sleep });
    await listB.show();
    const bRows = await until(async () => { const r = listB.sl ? await rowsOf(listB.sl).catch(() => null) : null; const x = r && byId(r).get(target); return x ? r : null; }, 60000);
    const inA = await waitRows((r) => { const x = byId(r).get(target); return x && !x.procs; }, 40000);
    seen.askedHere = { a: inA && byId(inA).get(target), b: bRows && byId(bRows).get(target) };
    check(!!inA && byId(inA).get(target).dim, 'corpus-cx-list: with one terminal holding it again, the first window shows it dimmed with no process count', seen.askedHere.a);
    check(!!bRows && !byId(bRows).get(target).procs,
      'corpus-cx-list: the second window counts no second process either, while its Agent Tower page waits for the terminal to release the conversation', seen.askedHere.b);
    await t.shot('corpus-cx-list-03-asked-here', { on: b.page, features: ['corpus-cx-list'],
      expect: 'The second window: an Agent Tower Codex page in the editor saying the conversation is open in a terminal, and the conversation list in the side bar with that conversation\'s row. Not: "2 processes" on that row.' });
  } finally {
    save();
  }
  return done;
}

module.exports = { run };
