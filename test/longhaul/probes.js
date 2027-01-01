// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What one sample of the long run (test/longhaul/run.js) reads, every few minutes:
 *
 *   processes  the conversation host (src/agent-host/main.js for the window's home), the window's extension host (the
 *              pid a call() gives) and VS Code's renderer processes (the workbench's and the pages'), each with its
 *              resident memory, CPU time, open file handles and threads; the host's and the extension host's
 *              descendants, with the zombies among them (procs.js)
 *   heaps      V8's heap statistics of the conversation host (inspector.js) and of the extension host (a call())
 *   loop       the conversation host's event loop delay since the regular sample before (inspector.js LOOP_DELAY): its
 *              99th percentile, longest and mean, in ms; setup() starts recording it, and the samples around a reload
 *              do not read it, so that each regular sample's covers the time since the one before
 *   typing     30 letters typed into the message box of a Claude Code page given a 600-row log, the way
 *              test/vscode/chat/lib/typing-lag.js times a key (key down to the end of the frame that shows it): the
 *              median and the 95th percentile
 *   openLong   a Claude Code conversation of 300 turns opened in a tab for the first time, until its page shows the
 *              last reply (test/vscode/chat/lib/claude-long-open.js), and the two moments on the way: its tab in the
 *              window, and its history reaching its page (openLong() below); each sample opens a new copy, then
 *              closes it
 *   relay      the lead passes a message to an idle Claude Code conversation with supervise_relay, until the stand-in
 *              program reads it
 *   counts     the DOM nodes of the 600-row page and of the largest chat page, and the rows of the session list
 *   pages      for each chat page, through the DevTools protocol session of its frame's renderer (the window's own
 *              connection, the nearest frame of the page that has a session of its own): that renderer's JavaScript
 *              heap (Runtime.getHeapUsage, the whole isolate's) and its DOM counters (Memory.getDOMCounters:
 *              documents, nodes, attached or not, and event listeners, the whole process's); and the largest of each
 *              over the pages, which is the busiest renderer's
 *
 * Each part that fails gives { error } in its place, and the sample goes on.
 *
 * At the moments the run asks for them: a heap snapshot of the conversation host (snapshot), a CPU profile of it
 * (profile), and a heap snapshot and a CPU profile of the renderer of one chat page (pageSnapshot, pageProfile),
 * through the same sessions. With t.steady, the 300-turn copy each sample opens is deleted once its tab is closed, so
 * that the session list does not gain a row with each sample (load.js says what steady does to the rest of the load).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const P = require('./procs');
const inspector = require('./inspector');
const TL = require('../vscode/chat/lib/typing-lag');
const longOpen = require('../vscode/chat/lib/claude-long-open');
const data = require('../vscode/chat/lib/cc-compare-data');
const { CHAT } = require('../vscode/chat/lib/window');

const KEYS = 'the quick brown fox jumps over';
const KEY_GAP_MS = 30;
const HOST_MAIN = /agent-host[\\/]+main\.js/;

const err = (e) => ({ error: String((e && e.message) || e).slice(0, 300) });

/* For a call(): opens conversation `arg` in a tab and resolves to { tabAt }, the extension host's Date.now() when the
   window first had a tab of it, from a listener put before the command runs; 0 when no tab came within 30 s of the
   command's end. */
const OPEN_TIMED = [
  'const mine = (x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg;',
  'const there = () => vscode.window.tabGroups.all.some((g) => g.tabs.some(mine));',
  'let tabAt = 0;',
  'const sub = vscode.window.tabGroups.onDidChangeTabs(() => { if (!tabAt && there()) tabAt = Date.now(); });',
  'try {',
  '  await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg });',
  '  for (let i = 0; !tabAt && i < 300; i++) { if (there()) { tabAt = Date.now(); break; } await new Promise((ok) => setTimeout(ok, 100)); }',
  '} finally { sub.dispose(); }',
  'return { tabAt };',
].join(' ');

/* In a frame: the rows the log of a chat page keeps, each item of its view an element whose data-id is the item's id
   (i<n>, chat/media/chat.js), about as the page's cap counts them (chat/src/host/turn-pages.js rowsOf); null in a frame that
   is no chat page. */
function pageRows() {
  const log = document.body && document.body.dataset.agent ? document.getElementById('log') : null;
  if (!log) return null;
  let n = 0;
  for (const e of log.querySelectorAll('[data-id]')) if (/^i\d+$/.test(e.dataset.id)) n++;
  return n;
}

/* In a frame: the chat page it is, its agent and its conversation's id ("Codex 019…"), as the report names the page
   that keeps the most rows; null in a frame that is no chat page. */
function pageName() {
  const d = document.body && document.body.dataset;
  if (!d || !d.agent || !document.getElementById('log')) return null;
  return `${d.agent} ${d.conversation || '(no conversation)'}`;
}

/*
 * Put in every frame the window loads until `cfg.until` (Playwright's addInitScript, before any script of the page
 * runs): once the frame is the chat page of conversation `cfg.id`, keeps in window.__longOpenHistory[cfg.id] the
 * page's Date.now() as it takes the first message of the host's with rows ('reset' or 'update' with items), that is,
 * as the conversation's history reaches the page and before the page draws any of it. VS Code writes a webview's page
 * into a frame that first holds an empty document (document.open), which drops what was listening there, so the
 * listener goes on when the page's scripts add their first listener for messages, ahead of theirs, as
 * test/vscode/chat/lib/open-flash.js earlyRead() does. A frame that is not that page takes its listener off once the
 * time is up.
 */
function historyWatch(cfg) {
  if (typeof window === 'undefined' || location.protocol === 'vscode-file:' || Date.now() > cfg.until) return false;
  const hooked = window.__longOpenHooks || (window.__longOpenHooks = new Set());
  if (hooked.has(cfg.id)) return false;
  hooked.add(cfg.id);
  const add = EventTarget.prototype.addEventListener;
  const take = (e) => {
    const late = Date.now() > cfg.until;
    const b = document.body;
    const mine = !!b && b.dataset.conversation === cfg.id;
    const m = e && e.data;
    if (mine && m && (m.type === 'reset' || m.type === 'update') && Array.isArray(m.items) && m.items.length) {
      (window.__longOpenHistory || (window.__longOpenHistory = {}))[cfg.id] = Date.now();
      window.removeEventListener('message', take, true);
    } else if (late) window.removeEventListener('message', take, true);
  };
  let put = false;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (!put && this === window && type === 'message') { put = true; add.call(window, 'message', take, true); }
    return add.call(this, type, fn, opts);
  };
  return true;
}

/* A Playwright CDPSession as inspector.js takes a session: send() with a time limit, on() returning its off(). */
function adapt(cdp) {
  return {
    send: (method, params = {}, ms = 30000) => new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error(`${method}: no answer in ${ms / 1000} s`)), ms);
      cdp.send(method, params).then((r) => { clearTimeout(timer); ok(r); }, (e) => { clearTimeout(timer); no(e); });
    }),
    on: (method, fn) => { cdp.on(method, fn); return () => cdp.off(method, fn); },
    close: () => { cdp.detach().catch(() => {}); },
  };
}

/*
 * The probes of one window. t: { page, call, until, sleep, frameWith, folder, home, out, check, windowPid, load }
 * (load: load.js create()'s). setup() opens the 600-row page; sample(kind) resolves to one sample's parts.
 */
function create(t) {
  const { call, until, sleep } = t;
  const ext = (body, arg, ms) => call(`${CHAT} ${body}`, arg, ms);
  const base = path.join(t.home, '.agent-tower');
  let probe = null;
  let insp = null;
  let opened = 0;

  /* The workbench's renderer process: the pid its preload gives (vscode.process.pid), or else the renderer VS Code
     made first, the one with the lowest --renderer-client-id; every other renderer holds pages (the chat pages, the
     session list and the other webviews share them). */
  const clientId = (args) => { const m = /--renderer-client-id=(\d+)/.exec(args || ''); return m ? Number(m[1]) : Infinity; };
  const workbenchPid = async (procs, renderers) => {
    const pid = Number(await t.page.evaluate(() => (globalThis.vscode && globalThis.vscode.process && globalThis.vscode.process.pid) || 0).catch(() => 0));
    if (pid && renderers.includes(pid)) return pid;
    return renderers.slice().sort((a, b) => clientId(procs.get(a).args) - clientId(procs.get(b).args))[0] || 0;
  };
  /* The host for the window's home: the process that runs src/agent-host/main.js with --home <home>/.agent-tower. */
  const hostPid = (procs) => {
    const hosts = [...procs.values()].filter((p) => HOST_MAIN.test(p.args) && p.args.includes(base));
    return hosts.length ? hosts.sort((a, b) => (b.startTicks || 0) - (a.startTicks || 0))[0].pid : 0;
  };

  async function processes() {
    const extPid = Number(await call('return process.pid;', undefined, 15000).catch(() => 0));
    const procs = P.table();
    const host = hostPid(procs);
    const windowAll = P.descendants(procs, t.windowPid());
    const renderers = windowAll.filter((p) => /--type=renderer/.test(p.args)).map((p) => p.pid);
    const wb = await workbenchPid(procs, renderers);
    return {
      host: host ? P.figuresOf(procs, host) : null,
      extHost: extPid ? P.figuresOf(procs, extPid) : null,
      renderers: P.groupOf(procs, renderers, { kindOf: (args, pid) => (pid === wb ? 'workbench' : 'pages') }),
      window: { count: windowAll.length, rssKb: windowAll.reduce((a, p) => a + (p.rssKb || 0), 0) },
      hostCount: [...procs.values()].filter((p) => HOST_MAIN.test(p.args) && p.args.includes(base)).length,
    };
  }

  async function heaps(hostPidNow) {
    const out = {};
    try {
      if (hostPidNow && (!insp || insp.pid !== hostPidNow || insp.error)) {
        if (insp && insp.close) insp.close();
        insp = await inspector.attach(hostPidNow);
      }
      out.host = !hostPidNow ? { error: 'no conversation host is running' } : insp.error ? { error: insp.error } : await insp.heap();
    } catch (e) { out.host = err(e); if (insp && insp.close) insp.close(); insp = null; }
    out.extHost = await call('const h = require("v8").getHeapStatistics(); return { pid: process.pid, used: h.used_heap_size, total: h.total_heap_size, limit: h.heap_size_limit };', undefined, 15000).catch(err);
    return out;
  }

  /* The chat page of conversation `id` in a frame, once it is there. */
  const pageOf = (id, ms = 30000) => until(async () => {
    for (const fr of t.page.frames()) {
      try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
    }
    return null;
  }, ms, 300);

  /* The Claude Code conversation the typing is timed on: started once, given a word so that it has a session. */
  async function setup() {
    const before = (await call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => x.input.uri.path.split("/")[1]);`)) || [];
    await call('await vscode.commands.executeCommand("agentTower.chat.newClaudeConversation"); return true;', undefined, 60000);
    const id = await until(async () => {
      const now = await call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
      return now && !before.includes(now) ? now : null;
    }, 60000, 500);
    if (!id) throw new Error('the typing probe\'s conversation did not open');
    const f = await pageOf(id, 60000);
    if (!f) throw new Error('the typing probe\'s page did not come');
    /* A word sent, so that it is a conversation of its own that the window opens again after a reload. */
    await f.fill('#input', 'Please answer with the single word ready.');
    await f.press('#input', 'Enter');
    await until(async () => { const s = await ext('return api.test.snapshot(arg);', id).catch(() => null); return s && s.lastReplyAt && s.activity === 'stopped' ? s : null; }, 60000, 1000);
    await ext('return api.test.rename(arg.id, arg.title);', { id, title: 'Typing probe' }).catch(() => {});
    probe = { id };
    /* The host's event loop delay is recorded from here on, so that the first sample has it too. */
    await loopDelay();
    return id;
  }

  /* 30 letters typed on the probe's page after it is sent the 600-row log: { median, p95, max, n, landed, dom }. */
  async function typing() {
    if (!probe) return { error: 'no probe page' };
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', probe.id, 30000).catch(() => {});
    const f = await pageOf(probe.id);
    if (!f) return { error: 'the probe page is not there' };
    const o = { id: probe.id, f };
    const quiet = { ...t, check: (cond, what, detail) => { if (!cond) t.note(`typing probe: ${what} ${JSON.stringify(detail || '').slice(0, 200)}`); return !!cond; } };
    if (!await TL.longLog(quiet, o, 'Claude Code')) return { error: 'the 600-row log was not drawn' };
    if (!await f.evaluate(TL.markBox).catch(() => null)) return { error: 'no message box' };
    if (!await TL.clearBox(quiet, f)) return { error: 'the box could not be emptied and focused' };
    await f.evaluate(TL.startLag);
    await t.page.keyboard.type(KEYS, { delay: KEY_GAP_MS });
    await sleep(600);
    const rec = await f.evaluate(TL.stopLag).catch(() => null);
    const box = await f.evaluate(TL.boxState).catch(() => null);
    const s = TL.summarize(rec, { text: box ? box.text : '', typed: KEYS });
    const dom = await f.evaluate(() => document.getElementsByTagName('*').length).catch(() => null);
    await TL.clearBox(quiet, f);
    return { median: s.drawn.median, p95: s.drawn.p95, max: s.drawn.max, n: s.keys, landed: s.landed, dom };
  }

  /* A new copy of the 300-turn conversation opened in a tab: { ms, tabMs, historyMs }, each from the command: until its
     last reply shows (ms), until its tab is in the window (tabMs, by the extension host's clock, from a listener put
     before the command runs), and until its page takes the host's first message with rows of the conversation
     (historyMs, by the page's clock, from historyWatch()), so that a slower open says which of the three parts grew.
     tabMs or historyMs is null when that moment was not seen. With t.steady the copy's transcript is deleted after its
     tab is closed. */
  async function openLong() {
    const id = crypto.randomUUID();
    const file = data.write(t.home, t.folder, id, data.long(id, t.folder, Date.now() - 2 * 3600e3, longOpen.TURNS));
    await t.page.addInitScript(historyWatch, { id, until: Date.now() + 60000 }).catch(() => {});
    const t0 = Date.now();
    const tab = await call(OPEN_TIMED, id, 60000).catch(() => null);
    let page = null;
    const seen = await until(async () => {
      for (const fr of t.page.frames()) { try { if (await fr.evaluate(longOpen.showing, { id, last: longOpen.LAST })) { page = fr; return true; } } catch (_) { /* not that frame */ } }
      return null;
    }, 60000, 100);
    const ms = seen ? Date.now() - t0 : null;
    const historyAt = page ? await page.evaluate((x) => (window.__longOpenHistory && window.__longOpenHistory[x]) || 0, id).catch(() => 0) : 0;
    const since = (at) => (at > 0 ? at - t0 : null);
    const parts = { tabMs: since(tab && tab.tabAt), historyMs: since(historyAt) };
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    opened++;
    let deleted;
    if (t.steady) { try { fs.rmSync(file, { force: true }); deleted = true; } catch (_) { deleted = false; } }
    return seen ? { ms, ...parts, opened, ...(deleted === undefined ? {} : { deleted }) } : { error: 'the last reply did not show in 60 s', ...parts, opened };
  }

  /* The DevTools protocol session of chat page frame `f`'s renderer: the nearest of the frame and its parents that has
     a session of its own (a webview's frame in a renderer apart from the workbench's) and whose document is a
     webview's, as { send(method, params, ms), on(method, fn), close() }; null when there is none. */
  async function sessionOf(f) {
    const ctx = t.page.context();
    for (let x = f; x; x = x.parentFrame()) {
      let cdp = null;
      try { cdp = await ctx.newCDPSession(x); } catch (_) { continue; }
      const s = adapt(cdp);
      const r = await s.send('Runtime.evaluate', { expression: 'location.protocol', returnByValue: true }, 10000).catch(() => null);
      if (r && r.result && r.result.value === 'vscode-webview:') return s;
      s.close();
      return null;
    }
    return null;
  }

  /* The chat pages' frames: [{ f, conversation, dom }]. */
  async function chatFrames() {
    const out = [];
    for (const fr of t.page.frames()) {
      const v = await fr.evaluate(() => (document.body && document.body.dataset.agent && document.getElementById('log')
        ? { conversation: document.body.dataset.conversation || '', dom: document.getElementsByTagName('*').length } : null)).catch(() => null);
      if (v) out.push({ f: fr, ...v });
    }
    return out;
  }

  /* Each chat page's renderer heap and DOM counters, and the largest of each. */
  async function pages() {
    const list = [];
    for (const p of await chatFrames()) {
      const s = await sessionOf(p.f);
      if (!s) { list.push({ conversation: p.conversation, error: 'no session of its own' }); continue; }
      try {
        const h = await s.send('Runtime.getHeapUsage', {}, 10000);
        const c = await s.send('Memory.getDOMCounters', {}, 10000);
        list.push({ conversation: p.conversation, dom: p.dom, used: h.usedSize, total: h.totalSize, documents: c.documents, nodes: c.nodes, listeners: c.jsEventListeners });
      } catch (e) { list.push({ conversation: p.conversation, ...err(e) }); } finally { s.close(); }
    }
    const max = (k) => list.reduce((a, x) => (Number.isFinite(x[k]) ? Math.max(a === null ? -Infinity : a, x[k]) : a), null);
    /* Pages whose figures are all the same are taken as one renderer's: the counters are a whole process's. */
    const renderers = new Set(list.filter((x) => Number.isFinite(x.used)).map((x) => `${x.total}/${x.documents}/${x.nodes}/${x.listeners}`)).size;
    return { list, heapUsedMax: max('used'), heapTotalMax: max('total'), nodesMax: max('nodes'), listenersMax: max('listeners'), documentsMax: max('documents'), renderers };
  }

  /* The chat page whose renderer the page snapshot and profile are taken of: `conversation`'s while it is open (run.js
     gives the typing probe's), else the one with the most DOM nodes. */
  async function pageTarget(conversation) {
    const all = await chatFrames();
    const p = all.find((x) => conversation && x.conversation === conversation) || all.sort((a, b) => b.dom - a.dom)[0];
    if (!p) return { error: 'no chat page is open' };
    const s = await sessionOf(p.f);
    return s ? { s, conversation: p.conversation, dom: p.dom } : { error: `the page of ${p.conversation} has no session of its own` };
  }

  /* A heap snapshot of a chat page's renderer, gzipped into `file`: { bytes, conversation } or { error }. */
  async function pageSnapshot(file, conversation) {
    const p = await pageTarget(conversation);
    if (p.error) return p;
    try { return { bytes: await inspector.heapSnapshotTo(p.s, file, 900000), conversation: p.conversation, dom: p.dom }; } catch (e) { return { ...err(e), conversation: p.conversation }; } finally { p.s.close(); }
  }

  /* A CPU profile of a chat page's renderer (inspector.js cpuProfileTo) into `file`: { bytes, samples, ms,
     conversation } or { error }. */
  async function pageProfile(file, opts, conversation) {
    const p = await pageTarget(conversation);
    if (p.error) return p;
    try { return { ...(await inspector.cpuProfileTo(p.s, file, opts)), conversation: p.conversation }; } catch (e) { return { ...err(e), conversation: p.conversation }; } finally { p.s.close(); }
  }

  /* The stand-in claude program's lines that read `nonce`, from its log. */
  const readBy = (nonce) => {
    let text = '';
    try { text = fs.readFileSync(t.claudeLog, 'utf8'); } catch (_) { return null; }
    for (const l of text.split('\n')) {
      if (!l.includes(nonce)) continue;
      try { const x = JSON.parse(l); if (typeof x.received === 'string' && x.received.includes(nonce)) return x; } catch (_) { /* cut short */ }
    }
    return null;
  };

  /* The lead relays a message to an idle Claude Code conversation: { ms, to }, from the lead's message to the moment
     the program read it. The conversation gets no other turn meanwhile. */
  async function relay() {
    const L = t.load;
    if (!L.lead) return { error: 'no lead' };
    const free = L.conversations.filter((c) => c.engine === 'claude' && !c.held);
    let c = null;
    for (const x of free) { if (L.idle(await L.ready(x))) { c = x; break; } }
    if (!c) return { error: 'no idle Claude Code conversation' };
    c.held = true;
    try {
      const nonce = `relay-${crypto.randomBytes(4).toString('hex')}`;
      const t0 = await L.relay(c, `Probe ${nonce}: answer with the single word checked.\nReply with only the word checked.`);
      const got = await until(() => readBy(nonce), 120000, 250);
      if (!got) return { error: 'the conversation did not read the message in 2 minutes', to: c.name };
      const at = Number(got.at);
      return { ms: Number.isFinite(at) ? at - t0 : null, to: c.name };
    } finally {
      c.held = false;
      c.nextAt = Math.max(c.nextAt, Date.now() + 60000);
    }
  }

  /* The DOM nodes of the chat pages, the most rows one of them keeps (pageRows()) and that page (pageName()), and the
     rows of the session list. */
  async function counts() {
    let pages = 0, max = 0, sum = 0, rowsMax = null, rowsPage = null;
    for (const fr of t.page.frames()) {
      const n = await fr.evaluate(() => (document.body && document.body.dataset.agent && document.getElementById('log') ? document.getElementsByTagName('*').length : null)).catch(() => null);
      if (Number.isFinite(n)) { pages++; max = Math.max(max, n); sum += n; }
      const r = await fr.evaluate(pageRows).catch(() => null);
      if (Number.isFinite(r) && (rowsMax === null || r > rowsMax)) { rowsMax = r; rowsPage = await fr.evaluate(pageName).catch(() => null); }
    }
    let rows = null;
    try {
      const sl = require('../vscode/chat/lib/session-list').create({ page: t.page, call, until, sleep });
      if (await sl.show()) rows = await sl.sl.evaluate(() => document.querySelectorAll('.sl-row').length);
      await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
    } catch (_) { rows = null; }
    return { chatPages: pages, chatDomMax: max, chatDomSum: sum, chatRowsMax: rowsMax, chatRowsMaxPage: rowsPage, listRows: rows };
  }

  /* One sample: each part in turn, a failed one as { error }. */
  async function sample() {
    const out = {};
    try { out.procs = await processes(); } catch (e) { out.procs = err(e); }
    try { out.heap = await heaps(out.procs && out.procs.host ? out.procs.host.pid : 0); } catch (e) { out.heap = err(e); }
    out.loop = { host: await loopDelay() };
    out.latency = {};
    try { out.latency.typing = await typing(); } catch (e) { out.latency.typing = err(e); }
    try { out.latency.openLong = await openLong(); } catch (e) { out.latency.openLong = err(e); }
    try { out.latency.relay = await relay(); } catch (e) { out.latency.relay = err(e); }
    try { out.counts = await counts(); } catch (e) { out.counts = err(e); }
    if (out.latency.typing && Number.isFinite(out.latency.typing.dom)) out.counts.probeDom = out.latency.typing.dom;
    try { out.pages = await pages(); } catch (e) { out.pages = err(e); }
    return out;
  }

  /* Only the process figures and heaps, for the samples just before and after a reload. */
  async function quick() {
    const out = {};
    try { out.procs = await processes(); } catch (e) { out.procs = err(e); }
    try { out.heap = await heaps(out.procs && out.procs.host ? out.procs.host.pid : 0); } catch (e) { out.heap = err(e); }
    return out;
  }

  /* The inspector of the conversation host running now: { insp, pid } or { error }. */
  async function hostInspector() {
    const pid = hostPid(P.table());
    if (!pid) return { error: 'no conversation host is running' };
    if (!insp || insp.pid !== pid || insp.error) { if (insp && insp.close) insp.close(); insp = await inspector.attach(pid); }
    if (insp.error) return { error: insp.error };
    return { insp, pid };
  }

  /* The conversation host's event loop delay since the regular sample before (inspector.js LOOP_DELAY): { pid, count,
     p99, max, mean, min, ms }, { pid, started: true } from a host this asks for the first time, or { error }. */
  async function loopDelay() {
    try {
      const h = await hostInspector();
      return h.error ? h : await h.insp.loopDelay();
    } catch (e) { return err(e); }
  }

  /* A heap snapshot of the conversation host, gzipped into `file`: { bytes } or { error }. */
  async function snapshot(file) {
    const h = await hostInspector();
    if (h.error) return h;
    try { return { bytes: await h.insp.snapshot(file), pid: h.pid }; } catch (e) { return err(e); }
  }

  /* A CPU profile of the conversation host (inspector.js cpuProfileTo), gzipped into `file`: { bytes, samples, ms, pid }
     or { error }. */
  async function profile(file, opts) {
    const h = await hostInspector();
    if (h.error) return h;
    try { return { ...(await h.insp.profile(file, opts)), pid: h.pid }; } catch (e) { return err(e); }
  }

  const close = () => { if (insp && insp.close) insp.close(); };

  return { setup, sample, quick, snapshot, profile, pageSnapshot, pageProfile, pages, close, processes, get probeId() { return probe && probe.id; } };
}

module.exports = { create, adapt, KEYS, OPEN_TIMED, historyWatch, pageRows, pageName };
