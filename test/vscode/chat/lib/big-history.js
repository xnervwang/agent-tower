// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation of each agent opened in a chat page, for test/vscode/chat/run.js on the fake backend: about 4000
 * rows of Claude Code's, Codex's and OpenCode's (lib/big-history-events.js), replayed by Agent Tower's own chat panel
 * (chat/src/ui/chat-panel.js) in a tab of this window, on a conversation of the test's that keeps what it is sent. The
 * page has loaded and its message box holds the start of a message when the view arrives; while the page draws it, the
 * box is clicked, the rest of the message typed and sent with Enter, and forty more keys typed. The message reaches the
 * conversation, and every row of the view ends up in the log.
 *
 * What it measures is written to <out>/big-history-<agent>.json and printed as notes: how long the panel took to
 * replay the events, from the view's arrival until the first rows and all rows were in the log, the longest frame and
 * the longest of the page's long animation frames while they were drawn, how long the click took, and the longest wait
 * of a key, as the page saw it (keydown's timeStamp to its handler) and as sent from here. The file also has a hash of
 * each row as drawn, so that two runs can be compared row by row. AGENT_TOWER_CHAT_BIG_LOAD=<n> runs n busy programs
 * meanwhile, and AGENT_TOWER_CHAT_BIG_NICE=<n> lowers the window's programs to that niceness: with the run started
 * under `taskset -c <a few cores>`, the busy programs and the window share those cores, as on a machine under load.
 * AGENT_TOWER_CHAT_BIG_PROFILE=1 also keeps a CPU profile of the program that draws the chat page meanwhile, through the
 * window's DevTools port, <out>/big-history-<agent>.cpuprofile, and prints the functions that took the most of it.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { history } = require('./big-history-events');

const AGENTS = ['claude', 'codex', 'opencode'];
const ROWS = 4000;
const FIRST = 'Long history ';
const REST = 'message sent while it is drawn';
const MORE = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmn';

/* In the extension host: a chat page of a conversation of `engine` in a tab, its view the replay of `events`. What the
   panel posts from its first reset on is held until go(). */
const OPEN = `
  const path = require('path');
  const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
  const chatDir = path.join(ext.extensionPath, 'chat');
  const { ChatPanel } = require(path.join(chatDir, 'src', 'ui', 'chat-panel.js'));
  const vm = require(path.join(chatDir, 'src', 'ui', 'view-model.js'));
  const listeners = new Set();
  const sent = [];
  const conversation = { id: arg.id, engine: arg.engine, cwd: arg.cwd, title: 'Long history',
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    send: async (text) => { sent.push({ text, at: Date.now() }); return { type: 'turnEnd', reason: 'endTurn' }; },
    abort: async () => {}, setModel: async () => {}, dispose: () => {} };
  const panel = vscode.window.createWebviewPanel('agentTowerTestLongHistory', 'Long history ' + arg.engine, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const real = panel.webview;
  const held = [];
  let holding = true;
  const webview = new Proxy(real, {
    get(t, k) {
      if (k === 'postMessage') return (m) => { if (holding && (held.length || (m && m.type === 'reset'))) { held.push(m); return Promise.resolve(true); } return t.postMessage(m); };
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  const shown = new Proxy(panel, {
    get(t, k) { if (k === 'webview') return webview; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; },
    set(t, k, v) { t[k] = v; return true; },
  });
  const chat = new ChatPanel({ vscode, panel: shown, extensionUri: vscode.Uri.file(chatDir), conversation, listModels: async () => [], respond: () => {}, history: [] });
  const t0 = Date.now();
  chat.replay(arg.events);
  const replayMs = Date.now() - t0;
  const view = vm.toView(chat.state);
  globalThis.__agentTowerLongHistory = { chat, panel, sent,
    go: () => { holding = false; const at = Date.now(); for (const m of held.splice(0)) real.postMessage(m); return at; } };
  return { replayMs, items: view.items.length, rows: view.items.filter((i) => i.kind !== 'figures').length, bytes: JSON.stringify(view).length };
`;

/* In the page: from now on, each frame's time and gap, each keydown's wait as the page saw it, the page's long
   animation frames, and when a reset came. */
function probe() {
  const p = { frames: [], keys: [], loaf: [], long: [], resets: [], origin: performance.timeOrigin,
    types: typeof PerformanceObserver === 'function' ? (PerformanceObserver.supportedEntryTypes || []).slice() : [] };
  window.__longHistory = p;
  let last = performance.now();
  /* When the log first had more than it has now, and when what it has last changed, read each frame. */
  const log = document.getElementById('log');
  p.base = log ? log.childElementCount : 0;
  p.count = p.base;
  p.firstRow = 0;
  p.lastChange = 0;
  const tick = (t) => {
    p.frames.push([t, t - last]);
    last = t;
    const c = log ? log.childElementCount : 0;
    if (c !== p.count) { const now = performance.now(); p.count = c; if (!p.firstRow && c > p.base) p.firstRow = now; p.lastChange = now; }
    if (!p.stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  document.addEventListener('keydown', (e) => p.keys.push({ key: e.key, at: performance.now(), wait: performance.now() - e.timeStamp }), true);
  try {
    new PerformanceObserver((list) => { for (const x of list.getEntries()) p.loaf.push([x.startTime, x.duration, x.blockingDuration || 0]); })
      .observe({ type: 'long-animation-frame', buffered: false });
  } catch (_) { p.noLoaf = true; }
  try {
    new PerformanceObserver((list) => { for (const x of list.getEntries()) p.long.push([x.startTime, x.duration]); }).observe({ type: 'longtask', buffered: false });
  } catch (_) { p.noLong = true; }
  window.addEventListener('message', (e) => { if (e.data && e.data.type === 'reset') p.resets.push([e.timeStamp, performance.now()]); });
  return true;
}

/* In the page: how many rows of the view's first `items` items (ids i1 to i<items>) the log has, leaving out the row
   of a message sent since. */
function rowCount(items) {
  const own = (n) => !!(n.dataset && /^i\d+$/.test(n.dataset.id || '') && Number(n.dataset.id.slice(1)) <= items);
  const log = document.getElementById('log');
  let n = 0;
  for (let r = log ? log.firstElementChild : null; r; r = r.nextElementSibling) if (own(r)) n++;
  return n;
}

/* In the page: each of those rows as a hash of its id, class and words, read once the measuring is over. */
function rowHashes(items) {
  const own = (n) => !!(n.dataset && /^i\d+$/.test(n.dataset.id || '') && Number(n.dataset.id.slice(1)) <= items);
  const log = document.getElementById('log');
  const rows = log ? [...log.children].filter(own) : [];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
  return rows.map((n) => hash(`${n.dataset.id}|${n.className}|${n.hidden ? 'h' : ''}|${n.textContent.replace(/\s+/g, ' ').trim()}`));
}

/* The programs of the window: those below `pid`, from /proc. */
function below(pid) {
  const kids = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(Number(d));
    } catch (_) { /* gone */ }
  }
  const out = [];
  const walk = (p) => { for (const k of kids.get(p) || []) { out.push(k); walk(k); } };
  walk(pid);
  return out;
}

/* A DevTools connection to the program that draws the chat page of conversation `id`, of the window whose user data
   folder is `user`: the target of the page's frame, found by its body's data-conversation. { send(method, params),
   close() }, or null. */
async function pageTarget(user, id) {
  const port = Number(String(fs.readFileSync(path.join(user, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  for (const t of list) {
    if (!t.webSocketDebuggerUrl || !['iframe', 'page', 'webview', 'other'].includes(t.type)) continue;
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let n = 0;
    const waiting = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
    const opened = await new Promise((resolve) => { ws.onopen = () => resolve(true); ws.onerror = () => resolve(false); setTimeout(() => resolve(false), 5000); });
    if (!opened) continue;
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const at = ++n;
      waiting.set(at, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: at, method, params }));
    });
    const r = await Promise.race([send('Runtime.evaluate', { expression: 'document.body ? document.body.dataset.conversation || "" : ""', returnByValue: true }).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), 5000))]);
    if (r && r.result && r.result.value === id) return { send, close: () => ws.close() };
    ws.close();
  }
  return null;
}

/* The functions that took the most of a CPU profile's time (Profiler.stop's `profile`), as their own time: name,
   file:line and milliseconds, the top `n`. */
function hotspots(profile, n = 15) {
  const self = new Map();
  const byId = new Map(profile.nodes.map((x) => [x.id, x]));
  (profile.samples || []).forEach((id, i) => {
    const node = byId.get(id);
    const f = node && node.callFrame;
    const key = f ? `${f.functionName || '(anonymous)'} ${String(f.url || '').split('/').pop()}:${f.lineNumber + 1}` : '?';
    self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i] || 0) / 1000);
  });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => `${Math.round(ms)} ms ${k}`);
}

const max = (list) => list.reduce((a, b) => Math.max(a, b), 0);
const round = (n) => Math.round(n * 10) / 10;

/* t: { page, call, check, shot, until, sleep, frameWith, out, folder, proc, user } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out, folder, proc, user } = t;
  const load = Math.max(0, Number(process.env.AGENT_TOWER_CHAT_BIG_LOAD) || 0);
  const nice = Number(process.env.AGENT_TOWER_CHAT_BIG_NICE);
  if (Number.isInteger(nice) && nice > 0 && proc && process.platform === 'linux') {
    let n = 0;
    for (const pid of [proc.pid, ...below(proc.pid)]) { try { os.setPriority(pid, nice); n++; } catch (_) { /* gone, or not ours */ } }
    console.log(`  note  big-history: ${n} programs of the window at niceness ${nice}`);
  }
  const busy = [];
  for (let i = 0; i < load; i++) busy.push(cp.spawn(process.execPath, ['-e', 'for (;;) {}'], { stdio: 'ignore' }));
  if (load) console.log(`  note  big-history: ${load} busy programs running`);
  try {
    for (const engine of AGENTS) {
      const id = `long-history-${engine}`;
      const events = history(engine, { rows: ROWS });
      const opened = await call(OPEN, { id, engine, cwd: folder, events }, 120000);
      const chat = await frameWith(page, '#input', 60000, id);
      if (!check(!!chat, `the chat page of a long ${engine} conversation opens`)) continue;
      await chat.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
      await chat.evaluate(probe);
      await chat.click('#input', { timeout: 30000 });
      await page.keyboard.type(FIRST);
      await chat.evaluate(() => document.activeElement && document.activeElement.blur());
      /* With AGENT_TOWER_CHAT_BIG_PROFILE=1, the CPU profile of the chat page's program while it draws the view. */
      let cdp = null;
      if (process.env.AGENT_TOWER_CHAT_BIG_PROFILE === '1') {
        try {
          cdp = await pageTarget(user, id);
          if (!cdp) throw new Error('no DevTools target has the chat page');
          await cdp.send('Profiler.enable');
          await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
          await cdp.send('Profiler.start');
        } catch (e) { console.log(`  note  big-history: no profile of the page: ${e.message}`); cdp = null; }
      }
      const goAt = await call('return globalThis.__agentTowerLongHistory.go();');
      /* While the page draws the view: a click into the box, the rest of the message and Enter, then more keys. */
      const clickFrom = Date.now();
      const clicked = await chat.click('#input', { timeout: 5000 }).then(() => true, () => false);
      const clickMs = Date.now() - clickFrom;
      const sentAt = [];
      if (clicked) {
        for (const ch of REST) { sentAt.push(Date.now()); await page.keyboard.type(ch); }
        sentAt.push(Date.now());
        await page.keyboard.press('Enter');
        for (const ch of MORE) { sentAt.push(Date.now()); await page.keyboard.type(ch); await sleep(50); }
      }
      /* All rows are in once their number stays the same for two seconds. */
      let last = -1, steady = 0, drawn = 0;
      const doneBy = Date.now() + 240000;
      while (Date.now() < doneBy) {
        const count = await chat.evaluate(rowCount, opened.items);
        if (count && count === last) { if (Date.now() - steady >= 2000) { drawn = count; break; } } else { last = count; steady = Date.now(); }
        await sleep(250);
      }
      const doneAt = Date.now();
      const seen = await chat.evaluate(() => { const p = window.__longHistory; p.stop = true; return { ...p, input: document.getElementById('input').value }; });
      let hot = null;
      if (cdp) {
        try {
          const { profile } = await cdp.send('Profiler.stop');
          cdp.close();
          fs.writeFileSync(path.join(out, `big-history-${engine}.cpuprofile`), JSON.stringify(profile));
          hot = hotspots(profile);
        } catch (e) { console.log(`  note  big-history: the page's profile was not kept: ${e.message}`); }
      }
      const hashes = drawn ? await chat.evaluate(rowHashes, opened.items) : [];
      const sent = await call('return globalThis.__agentTowerLongHistory.sent;');
      const wall = (x) => seen.origin + x;
      const during = (x) => wall(x) >= goAt && wall(x) <= doneAt;
      const keysSeen = sentAt.length ? seen.keys.slice(-sentAt.length) : [];
      const metrics = {
        agent: engine, load, nice: Number.isInteger(nice) ? nice : 0, cores: os.cpus().length,
        replayMs: opened.replayMs, items: opened.items, rows: opened.rows, viewBytes: opened.bytes,
        /* From go(), as the page saw them: the first rows in the log, and its last change. */
        firstRowsMs: seen.firstRow ? Math.round(wall(seen.firstRow) - goAt) : null,
        allRowsMs: seen.lastChange ? Math.round(wall(seen.lastChange) - goAt) : null,
        longestFrameMs: round(max(seen.frames.filter(([at]) => during(at)).map(([, gap]) => gap))),
        longestAnimationFrameMs: seen.types.includes('long-animation-frame') ? round(max(seen.loaf.filter(([at]) => during(at)).map(([, d]) => d))) : null,
        longestTaskMs: seen.types.includes('longtask') ? round(max(seen.long.filter(([at]) => during(at)).map(([, d]) => d))) : null,
        /* When the view reached the page and when the page's own handling of it was over, from go(). */
        resetArrivedMs: seen.resets.length ? Math.round(wall(seen.resets[0][0]) - goAt) : null,
        resetHandledMs: seen.resets.length ? Math.round(wall(seen.resets[0][1]) - goAt) : null,
        framesOver100: seen.frames.filter(([at, gap]) => during(at) && gap > 100).length,
        clickMs, clicked,
        longestKeyWaitMs: round(max(keysSeen.map((k) => k.wait))),
        longestKeyWaitFromDriverMs: round(max(keysSeen.map((k, i) => (sentAt[i] ? wall(k.at) - sentAt[i] : 0)))),
        sent: sent.map((s) => s.text), drawnRows: drawn || last,
      };
      fs.writeFileSync(path.join(out, `big-history-${engine}.json`), JSON.stringify({ ...metrics, hot, rowHashes: hashes }, null, 1));
      console.log(`  note  big-history ${engine}: ${JSON.stringify(metrics)}`);
      if (hot) console.log(`  note  big-history ${engine} hottest: ${hot.slice(0, 8).join('; ')}`);
      check(drawn === opened.rows, `every row of a long ${engine} conversation is drawn in its log`, { drawn: drawn || last, rows: opened.rows });
      check(clicked && sent.length === 1 && sent[0].text === FIRST + REST, `a message typed and sent while a long ${engine} conversation is drawn reaches the conversation`, { clicked, sent });
      await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
      const picture = (o) => (engine === 'claude' ? shot('long-history-claude', o) : engine === 'codex' ? shot('long-history-codex', o) : shot('long-history-opencode', o));
      await picture({ features: ['long replay'], part: '#workbench\\.parts\\.editor',
        expect: `A chat page of a long made-up ${engine === 'claude' ? 'Claude Code' : engine === 'codex' ? 'Codex' : 'OpenCode'} conversation, at the end of its log: a reply with a heading, a list of files, a code block, a small table and a picture's reference, its figures under it; above it the turn's calls of the agent's tools, each a row with its dot on the line down the left; the message box below holds the letters typed after the message was sent.` });
      await call('globalThis.__agentTowerLongHistory.panel.dispose(); return true;');
      await sleep(500);
    }
  } finally {
    for (const b of busy) { try { b.kill('SIGKILL'); } catch (_) { /* gone */ } }
  }
}

module.exports = { run, AGENTS, ROWS };
