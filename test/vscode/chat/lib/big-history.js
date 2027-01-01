// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * Codex's conversation opens as Codex's engine replays a long one, read from its end as Codex's own page reads it: its
 * newest PAGE turns after an earlierHistory event, the conversation's history({ before }) giving PAGE turns more each
 * time. Its log shows nothing at its top; each time it is scrolled to the top the next turns come in above the rows, the
 * row read staying where it was on the screen, OLDER_LOADS times, and the log is pictured at its top after the last.
 *
 * Claude Code's and OpenCode's conversations are replayed whole, and the panel draws them as Claude Code's panel draws a
 * long one (src/host/turn-pages.js), under Show older messages at the log's top: the latest turns whose messages and
 * replies make SHOWN_ROWS - OVER_ROWS rows at most, the earliest calls and thoughts of those left out down to OVER_ROWS
 * under their line (stepLine), the line "Older steps are not shown" where they were.
 * Scrolled to the top, nothing more comes by itself; each press, OLDER_LOADS times, brings about OLDER_ROWS rows in
 * above, with the button's words Loading older messages… meanwhile and its height the same, and the row that was read
 * then half the log's height below the button's bottom, as Claude Code's panel puts it. The log is pictured at its top
 * after the last.
 *
 * What it measures is written to <out>/big-history-<agent>.json and printed as notes: how long the panel took to
 * replay the events, when the view reached the page and when the page's handling of that message was over, from then
 * until the first rows and all rows were in the log, the longest frame and the longest task while they were drawn and
 * how many frames took over 100 ms, how long the click took, and the longest wait of a key, as the page saw it
 * (keydown's timeStamp to its handler) and as sent from here. The file also has a hash of
 * each row as drawn, so that two runs can be compared row by row. AGENT_TOWER_CHAT_BIG_LOAD=<n> runs n busy programs
 * meanwhile, and AGENT_TOWER_CHAT_BIG_NICE=<n> lowers the window's programs to that niceness: with the run started
 * under `taskset -c <a few cores>`, the busy programs and the window share those cores, as on a machine under load.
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
/* Turns a page of Codex's conversation holds (src/engines/codex/history-read.js LATEST_TURNS), and the pages read
   before the picture. */
const PAGE = 5;
const OLDER_LOADS = 3;
/* The rows of messages and replies past which Claude Code's and OpenCode's pages draw a long conversation from its
   latest turns, those of steps under their line (stepLine), how far under each line they are brought, and about how
   many rows each Show older messages adds (chat/src/host/turn-pages.js), with the room a turn that does not fit whole
   may take; and how soon the first ones are all in the log. */
const SHOWN_ROWS = 600;
const STEP_ROWS = 300;
const OVER_ROWS = 100;
const stepLine = (prompts) => Math.max(STEP_ROWS, SHOWN_ROWS - prompts);
const OLDER_ROWS = 200;
const TURN_ROOM = 20;
const SHOWN_MS = 6000;

/* `events` as turns: each from its turnStart to the next one's. */
function turnsOf(events) {
  const out = [];
  for (const ev of events) {
    if (ev.type === 'turnStart' || !out.length) out.push([]);
    out[out.length - 1].push(ev);
  }
  return out;
}

/* In the extension host: a chat page of a conversation of `engine` in a tab, its view the replay of `events`. What the
   panel posts from its first reset on is held until go(). */
const OPEN = `
  const path = require('path');
  const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
  const chatDir = path.join(ext.extensionPath, 'chat');
  const { ChatPanel } = require(path.join(chatDir, 'src', 'ui', 'chat-panel.js'));
  const vm = require(path.join(chatDir, 'src', 'ui', 'view-model.js'));
  const turnPages = require(path.join(chatDir, 'src', 'host', 'turn-pages.js'));
  const listeners = new Set();
  const sent = [];
  /* With arg.turns, history({ before }) gives the arg.page turns before each place an earlierHistory event names. */
  const asked = [];
  const pages = Array.isArray(arg.turns) ? arg.turns : null;
  const older = async (o) => {
    asked.push(o && o.before);
    const end = o && Number.isInteger(o.before) ? o.before : pages.length;
    const from = Math.max(0, end - arg.page);
    return [...(from > 0 ? [{ type: 'earlierHistory', before: from }] : []), ...pages.slice(from, end).flat()];
  };
  const conversation = { id: arg.id, engine: arg.engine, cwd: arg.cwd, title: 'Long history',
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    send: async (text) => { sent.push({ text, at: Date.now() }); return { type: 'turnEnd', reason: 'endTurn' }; },
    abort: async () => {}, setModel: async () => {}, dispose: () => {}, ...(pages ? { history: older } : {}) };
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
  globalThis.__agentTowerLongHistory = { chat, panel, sent, asked,
    items: () => ({ all: chat.state.items.length, rows: vm.toView(chat.state).items.filter((i) => i.kind !== 'figures').length }),
    go: () => { holding = false; const at = Date.now(); for (const m of held.splice(0)) real.postMessage(m); return at; } };
  const kinds = turnPages.kindsOf(chat.events || [], chat.state.engine);
  return { replayMs, items: view.items.length, rows: view.items.filter((i) => i.kind !== 'figures').length, bytes: JSON.stringify(view).length,
    prompts: kinds.prompts, steps: kinds.steps, olderSteps: view.items.filter((i) => i.olderSteps === true).length };
`;

/* In the page: from now on, each frame's time and gap, when the log's rows first came and last changed, each keydown's
   wait as the page saw it, the page's long tasks, and when a reset came. */
function probe() {
  const p = { frames: [], keys: [], long: [], resets: [], origin: performance.timeOrigin,
    types: typeof PerformanceObserver === 'function' ? (PerformanceObserver.supportedEntryTypes || []).slice() : [] };
  window.__longHistory = p;
  let last = performance.now();
  /* When the log first had more rows than it has now, and when what it has last changed, read each frame. A long
     conversation's rows are in blocks (chat.js P.logBlocks), each block's counted by its rows. */
  const log = document.getElementById('log');
  const rows = (l) => { let k = 0; for (const n of l.children) k += n.classList.contains('log-block') ? n.childElementCount : 1; return k; };
  p.base = log ? rows(log) : 0;
  p.count = p.base;
  p.firstRow = 0;
  p.lastChange = 0;
  const tick = (t) => {
    p.frames.push([t, t - last]);
    last = t;
    const c = log ? rows(log) : 0;
    if (c !== p.count) { const now = performance.now(); p.count = c; if (!p.firstRow && c > p.base) p.firstRow = now; p.lastChange = now; }
    if (!p.stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  document.addEventListener('keydown', (e) => p.keys.push({ key: e.key, at: performance.now(), wait: performance.now() - e.timeStamp }), true);
  try {
    new PerformanceObserver((list) => { for (const x of list.getEntries()) p.long.push([x.startTime, x.duration]); }).observe({ type: 'longtask', buffered: false });
  } catch (_) { p.noLong = true; }
  window.addEventListener('message', (e) => { if (e.data && e.data.type === 'reset') p.resets.push([e.timeStamp, performance.now()]); });
  return true;
}

/* In the page: how many rows of the view's first `items` items (ids i1 to i<items>) the log has, leaving out the row
   of a message sent since; those in the log's blocks (chat.js P.logBlocks) too. */
function rowCount(items) {
  const own = (n) => !!(n.dataset && /^i\d+$/.test(n.dataset.id || '') && Number(n.dataset.id.slice(1)) <= items);
  const log = document.getElementById('log');
  let n = 0;
  for (const r of log ? [...log.children].flatMap((x) => (x.classList.contains('log-block') ? [...x.children] : [x])) : []) if (own(r)) n++;
  return n;
}

/* In the page: each of those rows as a hash of its id, class and words, read once the measuring is over. */
function rowHashes(items) {
  const own = (n) => !!(n.dataset && /^i\d+$/.test(n.dataset.id || '') && Number(n.dataset.id.slice(1)) <= items);
  const log = document.getElementById('log');
  const rows = log ? [...log.children].flatMap((x) => (x.classList.contains('log-block') ? [...x.children] : [x])).filter(own) : [];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
  return rows.map((n) => hash(`${n.dataset.id}|${n.className}|${n.hidden ? 'h' : ''}|${n.textContent.replace(/\s+/g, ' ').trim()}`));
}

/* In the page: the ids of the reply rows of the log that are hidden, the rows in its blocks too. */
function hiddenReplies() {
  const log = document.getElementById('log');
  return [...log.querySelectorAll(':scope > .msg.reply, :scope > .log-block > .msg.reply')].filter((n) => n.hidden).map((n) => n.dataset.id);
}

/* In the page: the parts of a row's time line or a thought's head shown next to each other with no room between them
   (a time running into its delay, the model or the label), as { row, a, b }, at most five. A part whose words start
   with its own space (a "·" the sheet puts before it) has its room. */
function touchingParts() {
  const out = [];
  for (const line of document.querySelectorAll('#log .meta, #log details.reasoning > summary')) {
    const parts = [...line.children].filter((n) => n.getClientRects().length && getComputedStyle(n).display !== 'none' && n.textContent.trim());
    for (let i = 1; i < parts.length && out.length < 5; i++) {
      const a = parts[i - 1].getBoundingClientRect(), b = parts[i].getBoundingClientRect();
      if (Math.abs(a.top - b.top) > 4 || b.left - a.right >= 2) continue;
      if (/^"\s/.test(getComputedStyle(parts[i], '::before').content || '')) continue;
      const row = line.closest('[data-id]');
      out.push({ row: row ? row.dataset.id : '', a: `${parts[i - 1].className}: ${parts[i - 1].textContent.slice(0, 24)}`, b: `${parts[i].className}: ${parts[i].textContent.slice(0, 24)}` });
    }
  }
  return out;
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

const max = (list) => list.reduce((a, b) => Math.max(a, b), 0);
const round = (n) => Math.round(n * 10) / 10;

/* t: { page, call, check, shot, until, sleep, frameWith, out, folder, proc } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out, folder, proc } = t;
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
      const whole = history(engine, { rows: ROWS });
      /* Codex's conversation is replayed from its end, its newest turns first. */
      const turns = engine === 'codex' ? turnsOf(whole) : null;
      const events = turns ? [{ type: 'earlierHistory', before: turns.length - PAGE }, ...turns.slice(-PAGE).flat()] : whole;
      const opened = await call(OPEN, { id, engine, cwd: folder, events, turns, page: PAGE }, 120000);
      const chat = await frameWith(page, '#input', 60000, id);
      if (!check(!!chat, `the chat page of a long ${engine} conversation opens`)) continue;
      await chat.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
      await chat.evaluate(probe);
      await chat.click('#input', { timeout: 30000 });
      await page.keyboard.type(FIRST);
      await chat.evaluate(() => document.activeElement && document.activeElement.blur());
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
      fs.writeFileSync(path.join(out, `big-history-${engine}.json`), JSON.stringify({ ...metrics, rowHashes: hashes }, null, 1));
      console.log(`  note  big-history ${engine}: ${JSON.stringify(metrics)}`);
      if (turns) check(drawn === opened.rows, `every row of a long ${engine} conversation is drawn in its log`, { drawn: drawn || last, rows: opened.rows });
      else {
        const cap = SHOWN_ROWS - OVER_ROWS;
        check(drawn === opened.rows && opened.prompts <= cap && opened.prompts >= cap - TURN_ROOM && opened.steps === stepLine(opened.prompts) - OVER_ROWS && opened.olderSteps === 1,
          `a long ${engine} conversation opens with the latest turns whose messages and replies make about ${cap} rows, their earliest steps left out down to ${OVER_ROWS} under their line, all of them drawn in its log`,
          { drawn: drawn || last, rows: opened.rows, items: opened.items, prompts: opened.prompts, steps: opened.steps, olderSteps: opened.olderSteps });
        check(metrics.allRowsMs !== null && metrics.allRowsMs < SHOWN_MS, `and they are in within ${SHOWN_MS / 1000} s`, { allRowsMs: metrics.allRowsMs });
      }
      check(clicked && sent.length === 1 && sent[0].text === FIRST + REST, `a message typed and sent while a long ${engine} conversation is drawn reaches the conversation`, { clicked, sent });
      if (turns) await olderTurns({ chat, call, check, until, sleep, shot, turns });
      else {
        await olderPages({ chat, call, check, until, sleep, shot, engine });
        /* The rows Show older messages brought in were made while the message sent was still going, the page's turn
           running: every reply among them shows, the one the turn before that message ended with too. */
        const hidden = await chat.evaluate(hiddenReplies);
        check(!hidden.length, `after Show older messages, every reply in the log of a long ${engine} conversation shows, while the message sent is still going`, hidden.slice(0, 5));
        const touching = await chat.evaluate(touchingParts);
        check(!touching.length, `no row of a long ${engine} conversation has two parts of its time line run into each other`, touching);
        await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
        const picture = (o) => (engine === 'claude' ? shot('long-history-claude', o) : shot('long-history-opencode', o));
        /* The step's conversation takes the message and never answers it: a Claude Code page shows a message as it
           sends it, as the Claude Code panel does, an OpenCode page once the agent gives it back. */
        await picture({ features: ['long replay'], part: '#workbench\\.parts\\.editor',
          expect: `A chat page of a long made-up ${engine === 'claude' ? 'Claude Code' : 'OpenCode'} conversation, at the end of its log: the last turn's calls of the agent's tools, each a row with its dot on the line down the left, then its reply with a heading, a list of files, a code block, a small table and a picture's reference, its figures under it${engine === 'claude'
            ? '; under that a date line, the message sent ("Long history message sent while it is drawn") and under it the line of the agent at work with its time'
            : '; the message sent is not in the log, as an OpenCode page shows a message once the agent gives it back'}; the message box below holds the letters typed after the message was sent.` });
      }
      await call('globalThis.__agentTowerLongHistory.panel.dispose(); return true;');
      await sleep(500);
    }
  } finally {
    for (const b of busy) { try { b.kill('SIGKILL'); } catch (_) { /* gone */ } }
  }
}

/* In the page: how far below the log's top the row `id` starts, or null when it is not drawn. */
function offsetOf(id) {
  const log = document.getElementById('log');
  const n = log.querySelector(`:scope > [data-id="${id}"], :scope > .log-block > [data-id="${id}"]`);
  return n && n.getClientRects().length ? Math.round(n.getBoundingClientRect().top - log.getBoundingClientRect().top) : null;
}

/* In the page: what the top of the log shows for the older turns, and the row at the log's top with how far below it
   that row starts. With `toTop` the log is first scrolled to its top in the same task, so that the row is read before
   the scroll event can ask for the older turns: in a second call it can already be the row of the turns come in. */
function topOfLog(toTop) {
  const log = document.getElementById('log');
  if (toTop) log.scrollTop = 0;
  const e = log.querySelector('.earlier');
  const top = log.getBoundingClientRect().top;
  let row = null;
  for (let n = log.firstElementChild; n; n = n.nextElementSibling) {
    if (!/^i\d+$/.test((n.dataset && n.dataset.id) || '') || !n.getClientRects().length) continue;
    const r = n.getBoundingClientRect();
    if (r.bottom > top) { row = { id: n.dataset.id, offset: Math.round(r.top - top) }; break; }
  }
  const b = e && e.querySelector('button');
  const box = b && !b.hidden && b.getClientRects().length ? b.getBoundingClientRect() : null;
  return { earlier: !!e, shown: !!e && !e.hidden && e.getClientRects().length > 0, words: e ? e.textContent.trim() : '', row, scrollTop: log.scrollTop,
    button: box ? { bottom: Math.round(e.getBoundingClientRect().bottom - top), height: Math.round(box.height) } : null, view: log.clientHeight };
}

/* Claude Code's and OpenCode's older rows: at the top nothing comes by itself; each press of Show older messages
   brings rows in above, OLDER_LOADS times, as described at the top of this file. */
async function olderPages({ chat, call, check, until, sleep, shot, engine }) {
  const L = 'globalThis.__agentTowerLongHistory';
  const name = engine === 'claude' ? 'Claude Code' : 'OpenCode';
  const idle = await call(`return ${L}.items();`);
  await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });
  await sleep(1500);
  const first = await chat.evaluate(topOfLog);
  const still = await call(`return ${L}.items();`);
  check(first.shown && first.words === 'Show older messages' && !!first.button, `a long ${name} conversation's log starts with Show older messages, as Claude Code's panel`, first);
  check(still.all === idle.all, 'scrolled to its top, no older rows come by themselves', { idle, still });
  for (let k = 1; k <= OLDER_LOADS; k++) {
    const had = await call(`return ${L}.items();`);
    const at = await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; return true; }).then(() => chat.evaluate(topOfLog));
    const from = Date.now();
    await chat.click('#log > .earlier > button', { timeout: 10000 });
    /* What the button said and how tall it was while they were read. */
    const seen = [];
    const got = await until(async () => {
      const top = await chat.evaluate(topOfLog);
      if (top.button) seen.push({ words: top.words, height: top.button.height });
      const n = await call(`return ${L}.items();`);
      return n.all > had.all ? n : null;
    }, 60000, 50);
    const loadMs = Date.now() - from;
    let steady = 0;
    let last = -1;
    const end = Date.now() + 60000;
    while (got && Date.now() < end) {
      const n = await chat.evaluate(() => document.querySelectorAll('#log > [data-id], #log > .log-block > [data-id]').length);
      if (n === last) { if (Date.now() - steady >= 1500) break; } else { last = n; steady = Date.now(); }
      await sleep(150);
    }
    const shift = got ? got.all - had.all : 0;
    const now = at.row ? `i${Number(at.row.id.slice(1)) + shift}` : '';
    const offset = now ? await chat.evaluate(offsetOf, now) : null;
    /* chat.js olderReveal: half the log's height below the button's bottom, when the button was on the screen. */
    const want = at.row && at.button ? at.row.offset + Math.max(0, at.view / 2 - at.button.bottom) : null;
    const placed = want !== null && offset !== null && Math.abs(offset - want) <= 4;
    const loading = seen.filter((x) => x.words !== 'Show older messages');
    const steadyButton = seen.every((x) => x.height === at.button.height) && loading.every((x) => x.words === 'Loading older messages\u2026');
    console.log(`  note  big-history ${engine} older rows ${k}: ${JSON.stringify({ k, loadMs, shift, at: at.row, button: at.button, now, offset, want, seen: seen.length, loading: loading.length })}`);
    check(!!got && shift > 0 && shift <= OLDER_ROWS + TURN_ROOM, `Show older messages brings about ${OLDER_ROWS} older rows in above the ones shown (press ${k})`, { had, got, shift, loadMs });
    check(placed, `the row that was read is then half the log's height below the button, as Claude Code's panel puts it (press ${k})`, { at: at.row, button: at.button, view: at.view, now, offset, want });
    check(steadyButton, `the button says Loading older messages… while they are read, its height the same (press ${k})`, { before: at.button, seen });
  }
  await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });
  await sleep(500);
  const picture = (o) => (engine === 'claude' ? shot('long-history-claude-older', o) : shot('long-history-opencode-older', o));
  await picture({ features: ['long replay', 'older turns'], part: '#workbench\\.parts\\.editor',
    expect: `A chat page of a long made-up ${name} conversation scrolled to the top of its log after three presses of Show older messages: the button Show older messages centred at the top, a plain button with the input's background and a faint edge, and under it the older turns read so far, a user's message, a thought, the turn's calls with their dots on the line down the left and a reply.` });
}

/* The room each child of the log that clips what it holds, a drawn row or a block of older rows (chat.css #log > *),
   keeps beside it to paint what stands out of it, against the log's left padding: `blocks` and `rows` count the log's
   blocks and its rows, theirs too, `clipping` the children that clip, and `short` names those that keep less room than
   the padding, with what they keep. `from` is the page's own count of rows past which it packs the log's older rows
   into blocks (chat.js LOG_BLOCK.from). */
function clipRoom() {
  const log = document.getElementById('log');
  if (!log) return null;
  const P = window.ChatPage;
  const from = P && P.LOG_BLOCK ? P.LOG_BLOCK.from : null;
  const px = (v) => { const m = /(-?[\d.]+)px/.exec(String(v || '')); return m ? Number(m[1]) : 0; };
  const side = px(getComputedStyle(log).paddingLeft);
  const short = [];
  let blocks = 0, rows = 0, clipping = 0;
  for (const n of log.children) {
    const block = n.classList.contains('log-block');
    if (block) blocks++;
    rows += block ? n.childElementCount : 1;
    const s = getComputedStyle(n);
    if ((s.contentVisibility || 'visible') === 'visible') continue;
    clipping++;
    if (px(s.overflowClipMargin) < side) short.push(`${n.tagName.toLowerCase()}.${[...n.classList].join('.')} keeps ${s.overflowClipMargin}`);
  }
  return { side, from, blocks, rows, clipping, short: [...new Set(short)].slice(0, 10) };
}

/* Codex's older turns: the log scrolled to its top OLDER_LOADS times, each bringing the PAGE turns before in above the
   rows, with nothing shown at the top meanwhile and the row read staying where it was. Then every drawn row, which
   clips what it holds, keeps the log's side room beside it (codex-timeline.css), where a reply's buttons and Hook
   feedback reach past its box. The page packs the log's older rows into blocks only once it holds more rows than
   LOG_BLOCK.from; where it does, each block, which clips its rows to its own box, keeps that room as well. */
async function olderTurns({ chat, call, check, until, sleep, shot, turns }) {
  const L = 'globalThis.__agentTowerLongHistory';
  const first = await chat.evaluate(topOfLog);
  check(first.earlier && !first.shown && !first.words, 'a long Codex conversation\'s log shows nothing at its top while it has older turns, as Codex\'s own page', first);
  const tops = [];
  for (let k = 1; k <= OLDER_LOADS; k++) {
    const had = await call(`return ${L}.items();`);
    const at = await chat.evaluate(topOfLog, true);
    const from = Date.now();
    /* Whether the top of the log said anything while they were read, looked at as they are waited for. */
    let said = at.shown && at.words ? at.words : '';
    const got = await until(async () => {
      const top = await chat.evaluate(topOfLog);
      if (top.shown && top.words && !said) said = top.words;
      const n = await call(`return ${L}.items();`);
      return n.all > had.all ? n : null;
    }, 60000, 100);
    const loadMs = Date.now() - from;
    /* Drawn once every row the panel has is in the log and stays so. */
    let steady = 0;
    let last = -1;
    const end = Date.now() + 60000;
    while (got && Date.now() < end) {
      const n = await chat.evaluate(() => document.querySelectorAll('#log > [data-id], #log > .log-block > [data-id]').length);
      if (n === last) { if (Date.now() - steady >= 1500) break; } else { last = n; steady = Date.now(); }
      await sleep(150);
    }
    const after = await chat.evaluate(topOfLog);
    const shift = got ? got.all - had.all : 0;
    /* The row that was read, its id now `shift` on, as the page holds it (chat.js holdRow). */
    const now = at.row ? `i${Number(at.row.id.slice(1)) + shift}` : '';
    const offset = now ? await chat.evaluate(offsetOf, now) : null;
    const moved = !!at.row && offset !== null && Math.abs(offset - at.row.offset) <= 4;
    tops.push({ k, loadMs, shift, rows: got && got.rows, at: at.row, now, offset, top: after.row, shown: after.shown });
    console.log(`  note  big-history codex older turns ${k}: ${JSON.stringify(tops[tops.length - 1])}`);
    check(!!got && got.rows > had.rows, `scrolled to its top, a long Codex conversation gets the turns before the ones it shows (page ${k})`, { had, got, loadMs });
    check(moved, `the row read stays where it was on the screen as they come in above it (page ${k})`, { at: at.row, now, offset, shift });
    check(!said && !after.shown && !after.words, `and the top of the log shows nothing while they are read or after (page ${k})`, { said, after });
  }
  /* Past the count the page packs at, the blocks come a moment after the rows (chat.js packLater). */
  const packs = (r) => !!r && Number.isInteger(r.from) && r.rows > r.from;
  const room = await until(async () => { const r = await chat.evaluate(clipRoom); return r && (!packs(r) || r.blocks > 0) ? r : null; }, 10000, 300)
    || await chat.evaluate(clipRoom);
  check(!!room && Number.isInteger(room.from) && room.side > 0 && room.clipping > 0 && !room.short.length,
    "a long Codex conversation's log keeps the log's side room beside each drawn row that clips what it holds, to paint what stands out of it", room);
  if (packs(room)) {
    check(room.blocks > 0, "and with more rows than the page packs at, it holds blocks of older rows, each keeping that room too", room);
  } else {
    console.log(`  note  big-history codex older turns: ${room ? room.rows : '?'} rows, not more than the ${room ? room.from : '?'} the page packs into blocks at, so the log has no blocks to check`);
  }
  const asked = await call(`return ${L}.asked;`);
  const want = Array.from({ length: OLDER_LOADS }, (_, i) => turns.length - PAGE * (i + 1));
  check(JSON.stringify(asked) === JSON.stringify(want), 'each page is asked for from the place of the earliest turn shown', { asked, want });
  const touching = await chat.evaluate(touchingParts);
  check(!touching.length, "no row of a long Codex conversation has two parts of its time line run into each other: a thought's time and its label have room between them", touching);
  /* Just past the distance that would ask for more, so that the picture is of the turns read. */
  await chat.evaluate(() => { document.getElementById('log').scrollTop = 80; });
  await shot('long-history-codex', { features: ['long replay', 'older turns'], part: '#workbench\\.parts\\.editor',
    expect: 'A chat page of a long made-up Codex conversation scrolled up to near the oldest turn it has read so far, after three pages of older turns came in above the newest: the end of a user\'s message, a thought and the turn\'s calls with their dots on the line down the left, then the reply with a heading, a list of files and a code block; each thought\'s time and its word Thought apart, as "01/05 17:10:37 Thought"; nothing at the top of the log says older messages are loading or can be shown, as on Codex\'s own page.' });
}

module.exports = { run, AGENTS, ROWS, PAGE, turnsOf };
